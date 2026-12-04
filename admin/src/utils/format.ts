import dayjs from 'dayjs';

/** Ngay gio thong nhat toan admin: "04/12/2026 15:05" (ngay truoc thang — tranh doc nham 4/12 vs 12/4). */
export function formatDateTime(value?: string | null): string {
  return value ? dayjs(value).format('DD/MM/YYYY HH:mm') : '—';
}

/** So nguyen co dau phan cach hang nghin: 12,345. */
export function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

/** Tien VND: "50,000 VND". */
export function formatVnd(n: number): string {
  return `${formatNumber(n)} VND`;
}

/** Nhan truc bieu do gon: 1200 -> "1.2k", 3500000 -> "3.5M". */
export function formatCompact(n: number): string {
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}
