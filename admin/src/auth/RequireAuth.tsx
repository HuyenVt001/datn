import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from './AuthContext';

/** Route guard: chua co phien admin (Firebase) -> quay ve /login. */
export function RequireAuth() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}
