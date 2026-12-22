/**
 * Trang thai tai khoan cho luong APP (FirebaseAuthGuard) — dung chung voi AdminService.
 *
 * Van de cu: guard app chi verifyIdToken (khong checkRevoked) -> admin khoa user xong,
 * ID token cu con song toi da 1 gio -> app van goi API binh thuong suot khoang do.
 *
 * Nay guard doc trang thai HIEN TAI tren Firebase Auth (getUser), nhung cache ket qua
 * theo uid ACCOUNT_STATUS_TTL_MS de khong cong them 1 lan goi Auth vao MOI request.
 *  - Instance xu ly lenh khoa: xoa cache ngay (invalidateAccountStatus) -> chan tuc thi.
 *  - Instance Cloud Run khac: tre toi da TTL — app van bi day ra ngay nho push FCM.
 */

/** Message 401 khi tai khoan bi khoa — app (TokenAuthenticator) nhan dien bang chuoi nay. */
export const ACCOUNT_DISABLED_MESSAGE =
  'ACCOUNT_DISABLED: Your account has been suspended for violating our policies.';

/** data.type cua push FCM data-only bao app tai khoan vua bi khoa. */
export const PUSH_ACCOUNT_DISABLED = 'ACCOUNT_DISABLED';

export const ACCOUNT_STATUS_TTL_MS = 30_000;

export interface AccountStatus {
  disabled: boolean;
  /** epoch ms cua moc revokeRefreshTokens (NaN neu chua tung thu hoi). */
  validSinceMs: number;
  fetchedAt: number;
}

const cache = new Map<string, AccountStatus>();

export function getCachedAccountStatus(uid: string, now = Date.now()): AccountStatus | undefined {
  const hit = cache.get(uid);
  if (!hit) return undefined;
  if (now - hit.fetchedAt > ACCOUNT_STATUS_TTL_MS) {
    cache.delete(uid);
    return undefined;
  }
  return hit;
}

export function setCachedAccountStatus(uid: string, status: AccountStatus): void {
  // Quy mo DATN nho, nhung van chan map phinh vo han neu server song lau
  if (cache.size > 5000) cache.clear();
  cache.set(uid, status);
}

export function invalidateAccountStatus(uid: string): void {
  cache.delete(uid);
}
