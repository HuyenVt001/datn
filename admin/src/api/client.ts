import axios, { AxiosError } from 'axios';
import { signOut } from 'firebase/auth';
import { firebaseAuth } from '../auth/firebase';
import type { ApiEnvelope } from '../types';

/**
 * Key localStorage cua phien JWT CU (truoc 2026-11-30). Phien admin gio do Firebase SDK giu
 * (IndexedDB) — cac key nay chi con de DON khi khoi dong (AuthContext), khong doc/ghi nua.
 */
export const LEGACY_SESSION_KEYS = [
  'snapget_admin_token',
  'snapget_admin_email',
  'snapget_admin_uid',
];

/**
 * Axios instance dung chung: tu gan Bearer Firebase ID token, boc envelope, xu ly 401/403.
 * Page/component KHONG dung axios truc tiep — di qua cac ham get/post/patch/del ben duoi.
 */
export const client = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
});

client.interceptors.request.use(async (config) => {
  // Cung co che voi app Android: getIdToken() tra token dang cache, SDK tu lam moi khi
  // sap het han (TTL 1 gio) — khong can luu token o dau ca.
  const user = firebaseAuth.currentUser;
  if (user) {
    config.headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  return config;
});

client.interceptors.response.use(
  (res) => res,
  async (error: AxiosError<ApiEnvelope<unknown>>) => {
    // Token sai/het han, mat quyen admin, bi khoa (401) hoac RolesGuard tu choi (403)
    // -> dang xuat Firebase va quay ve trang login (RULES.md muc 5).
    const status = error.response?.status;
    if (status === 401 || status === 403) {
      // PHAI signOut truoc khi reload: neu khong, Firebase khoi phuc phien cu va trang
      // login lai day nguoc vao dashboard.
      await signOut(firebaseAuth).catch(() => undefined);
      if (!window.location.pathname.startsWith('/login')) {
        window.location.assign('/login');
      }
    }
    // message cua server da la cau than thien -> dung truc tiep
    const message = error.response?.data?.message || 'Cannot connect to the server.';
    return Promise.reject(new Error(message));
  },
);

// ==== Cac ham boc data tu envelope ====

export async function get<T>(url: string, params?: object): Promise<T> {
  const res = await client.get<ApiEnvelope<T>>(url, { params });
  return res.data.data;
}

export async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await client.post<ApiEnvelope<T>>(url, body);
  return res.data.data;
}

export async function patch<T>(url: string, body?: unknown): Promise<T> {
  const res = await client.patch<ApiEnvelope<T>>(url, body);
  return res.data.data;
}

export async function del<T>(url: string): Promise<T> {
  const res = await client.delete<ApiEnvelope<T>>(url);
  return res.data.data;
}
