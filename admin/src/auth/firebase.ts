import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

/**
 * Firebase Web SDK — CHI dung cho XAC THUC (2026-11-30, giong app Android): dang nhap
 * email/password, giu phien (IndexedDB, mac dinh browserLocalPersistence), cap + tu lam moi
 * ID token gan vao moi request (api/client.ts).
 * Du lieu nghiep vu KHONG di qua day, tat ca qua REST API cua server.
 */
const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
});

export const firebaseAuth = getAuth(app);
