import type { AdminMe } from '../types';
import { get } from './client';

/**
 * Xac nhan tai khoan Firebase dang dang nhap co quyen admin (claim admin + chua bi khoa).
 * Goi ngay sau signIn — server tra 401 neu khong phai admin. Thay POST /auth/admin/login cu
 * (2026-11-30): server khong phat JWT nua, moi request gui thang Firebase ID token.
 */
export function fetchAdminMe(): Promise<AdminMe> {
  return get<AdminMe>('/auth/admin/me');
}
