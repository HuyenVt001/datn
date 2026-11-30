import { useQueryClient } from '@tanstack/react-query';
import { Spin } from 'antd';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { fetchAdminMe } from '../api/auth.api';
import { LEGACY_SESSION_KEYS } from '../api/client';
import { firebaseAuth } from './firebase';

interface AdminSession {
  uid: string;
  email: string | null;
}

interface AuthState {
  /** Da co phien admin (Firebase) — RequireAuth/LoginPage dua vao day. */
  isAuthenticated: boolean;
  /** Email admin dang dang nhap (hien tren header). */
  email: string | null;
  /** uid cua admin dang dang nhap — de chan thao tac len chinh minh o trang Users. */
  uid: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/**
 * Phien admin (2026-11-30 — thong nhat voi luong app): Firebase SDK giu phien + tu lam moi
 * ID token; api/client.ts gan token vao moi request. Server (FirebaseAdminGuard) kiem tra
 * claim admin + disabled o MOI request nen phien khoi phuc luc mo lai tab KHONG can goi lai
 * server — mat quyen thi request dau tien tra 401 -> interceptor signOut + ve /login.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<AdminSession | null>(null);
  // Cho Firebase khoi phuc phien tu IndexedDB truoc khi render route (tranh nhay ve /login)
  const [initializing, setInitializing] = useState(true);
  // Trong luc login(): Firebase da co user nhung server CHUA xac nhan quyen admin ->
  // listener khong duoc set session (neu khong LoginPage se day vao dashboard qua som).
  const loggingIn = useRef(false);

  useEffect(() => {
    // Don phien JWT cu (truoc 2026-11-30) con sot trong localStorage
    LEGACY_SESSION_KEYS.forEach((key) => localStorage.removeItem(key));

    return onAuthStateChanged(firebaseAuth, (user) => {
      setInitializing(false);
      if (loggingIn.current) {
        return;
      }
      setSession(user ? { uid: user.uid, email: user.email } : null);
    });
  }, []);

  const login = useCallback(async (emailInput: string, password: string) => {
    loggingIn.current = true;
    try {
      // Buoc 1: dang nhap Firebase (email/password) — giong app Android
      const cred = await signInWithEmailAndPassword(firebaseAuth, emailInput, password);
      // Buoc 2: hoi server tai khoan nay co quyen admin khong (claim admin + chua bi khoa).
      // Fail -> signOut Firebase de khong treo phien SDK cua tai khoan khong phai admin.
      let me;
      try {
        me = await fetchAdminMe();
      } catch (err) {
        await signOut(firebaseAuth).catch(() => undefined);
        throw err;
      }
      setSession({ uid: me.uid, email: me.email ?? cred.user.email ?? emailInput });
    } finally {
      loggingIn.current = false;
    }
  }, []);

  const logout = useCallback(async () => {
    setSession(null);
    // Xoa cache react-query: admin dang nhap sau tren cung tab khong duoc thay du lieu cu
    queryClient.clear();
    await signOut(firebaseAuth).catch(() => undefined);
  }, [queryClient]);

  const value = useMemo(
    () => ({
      isAuthenticated: session !== null,
      email: session?.email ?? null,
      uid: session?.uid ?? null,
      login,
      logout,
    }),
    [session, login, logout],
  );

  if (initializing) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Spin size="large" />
      </div>
    );
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
