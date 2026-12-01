/* eslint-disable no-console */
/**
 * Kiem tra cau hinh PayOS + dang ky URL webhook (2026-12-01).
 *
 * Chay:
 *   npm run payos:check   -> chi kiem tra .env (khong goi PayOS, khong doi gi)
 *   npm run payos:setup   -> kiem tra + dang ky webhook voi PayOS
 *
 * Yeu cau .env: PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY,
 * PAYOS_RETURN_URL, PAYOS_CANCEL_URL. PAYOS_WEBHOOK_URL tuy chon — bo trong thi
 * suy ra tu PAYOS_RETURN_URL (thay `/return` bang `/webhook`).
 *
 * ⚠️ Khi dang ky, PayOS goi THU URL webhook ngay lap tuc -> server o URL do
 * phai DANG CHAY ban co endpoint `/api/topup/webhook` va DUNG bo khoa nay
 * (chu ky sai -> 401 -> PayOS bao dang ky that bai). Server tren Render ban
 * free co the dang ngu: mo `<domain>/api/health` cho no thuc day truoc.
 *
 * Script KHONG in khoa ra man hinh — chi in 4 ky tu cuoi de doi chieu.
 */
import 'dotenv/config';
import { PayOS } from '@payos/node';

const CHECK_ONLY = process.argv.includes('--check');

const env = (name: string): string => (process.env[name] ?? '').trim();
const mask = (v: string): string => (v ? `…${v.slice(-4)} (${v.length} chars)` : '(empty)');

function fail(msg: string): never {
  console.error(`\n❌ ${msg}`);
  process.exit(1);
}

function checkUrl(name: string, value: string, mustEndWith: string): string[] {
  const problems: string[] = [];
  if (!value) {
    return [`${name} is empty`];
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return [`${name} is not a valid URL: ${value}`];
  }
  if (url.protocol !== 'https:') {
    problems.push(`${name} must be https (PayOS rejects http)`);
  }
  if (['localhost', '127.0.0.1'].includes(url.hostname)) {
    problems.push(`${name} points to localhost — PayOS cannot reach it, use the deployed domain`);
  }
  if (!url.pathname.endsWith(mustEndWith)) {
    problems.push(`${name} should end with ${mustEndWith} (remember the /api prefix)`);
  }
  return problems;
}

async function main(): Promise<void> {
  const clientId = env('PAYOS_CLIENT_ID');
  const apiKey = env('PAYOS_API_KEY');
  const checksumKey = env('PAYOS_CHECKSUM_KEY');
  const returnUrl = env('PAYOS_RETURN_URL');
  const cancelUrl = env('PAYOS_CANCEL_URL');
  const webhookUrl = env('PAYOS_WEBHOOK_URL') || returnUrl.replace(/\/return$/, '/webhook');

  console.log('PayOS configuration');
  console.log(`  PAYOS_CLIENT_ID    ${mask(clientId)}`);
  console.log(`  PAYOS_API_KEY      ${mask(apiKey)}`);
  console.log(`  PAYOS_CHECKSUM_KEY ${mask(checksumKey)}`);
  console.log(`  PAYOS_RETURN_URL   ${returnUrl || '(empty)'}`);
  console.log(`  PAYOS_CANCEL_URL   ${cancelUrl || '(empty)'}`);
  console.log(`  webhook URL        ${webhookUrl || '(empty)'}`);

  const problems: string[] = [];
  if (!clientId || !apiKey || !checksumKey) {
    problems.push(
      'PAYOS_CLIENT_ID / PAYOS_API_KEY / PAYOS_CHECKSUM_KEY must all be set ' +
        '(my.payos.vn > payment channel > credentials)',
    );
  }
  problems.push(
    ...checkUrl('PAYOS_RETURN_URL', returnUrl, '/api/topup/return'),
    ...checkUrl('PAYOS_CANCEL_URL', cancelUrl, '/api/topup/cancel'),
    ...checkUrl('webhook URL', webhookUrl, '/api/topup/webhook'),
  );
  if (problems.length) {
    fail(`Configuration problems:\n  - ${problems.join('\n  - ')}`);
  }
  console.log('\n✅ .env looks good.');

  if (CHECK_ONLY) {
    console.log('(--check: not contacting PayOS.)');
    return;
  }

  const payos = new PayOS({ clientId, apiKey, checksumKey });
  console.log(`\nRegistering webhook with PayOS: ${webhookUrl}`);
  try {
    await payos.webhooks.confirm(webhookUrl);
  } catch (e) {
    // Chi in message — khong in ca object loi (co the chua header/khoa).
    fail(
      `PayOS rejected the webhook: ${e instanceof Error ? e.message : 'unknown error'}\n` +
        '   Check: server at that URL is deployed + awake, and uses THESE same keys.',
    );
  }
  console.log('✅ Webhook registered. PayOS will now report payments to this URL.');
  console.log(
    '\nNext: set the same 5 PAYOS_* variables in the Render dashboard (Environment) and redeploy.',
  );
}

void main();
