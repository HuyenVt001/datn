import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { FirebaseAdminGuard } from './firebase-admin.guard';

/**
 * FirebaseAdminGuard (2026-11-30): luong admin dung Firebase ID token. Bat bien phai giu
 * (RULES.md muc 5): khong tin claim trong token — re-check claim admin, disabled va moc
 * thu hoi tren Firebase Auth MOI request.
 */
describe('FirebaseAdminGuard', () => {
  const AUTH_TIME = 1_700_000_000; // giay
  let verifyIdToken: jest.Mock;
  let getUser: jest.Mock;
  let guard: FirebaseAdminGuard;

  const makeContext = (authorization?: string) => {
    const request: { headers: Record<string, string | undefined>; user?: unknown } = {
      headers: { authorization },
    };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { ctx, request };
  };

  const adminRecord = (overrides: Record<string, unknown> = {}) => ({
    uid: 'admin-1',
    email: 'admin@example.com',
    disabled: false,
    customClaims: { admin: true },
    tokensValidAfterTime: new Date((AUTH_TIME - 60) * 1000).toUTCString(),
    ...overrides,
  });

  beforeEach(() => {
    verifyIdToken = jest.fn().mockResolvedValue({
      uid: 'admin-1',
      email: 'admin@example.com',
      auth_time: AUTH_TIME,
      admin: true,
    });
    getUser = jest.fn().mockResolvedValue(adminRecord());
    const firebase = { auth: () => ({ verifyIdToken, getUser }) } as unknown as FirebaseService;
    guard = new FirebaseAdminGuard(firebase);
  });

  it('cho qua admin hop le va gan req.user { uid, email, admin: true }', async () => {
    const { ctx, request } = makeContext('Bearer good-token');
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(verifyIdToken).toHaveBeenCalledWith('good-token');
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(request.user).toEqual({ uid: 'admin-1', email: 'admin@example.com', admin: true });
  });

  it('thieu header / sai scheme -> 401, khong goi Firebase', async () => {
    await expect(guard.canActivate(makeContext().ctx)).rejects.toThrow(UnauthorizedException);
    await expect(guard.canActivate(makeContext('Basic abc').ctx)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('token sai chu ky / het han -> 401', async () => {
    verifyIdToken.mockRejectedValue(new Error('auth/id-token-expired'));
    await expect(guard.canActivate(makeContext('Bearer bad').ctx)).rejects.toThrow(
      'Admin token is invalid or expired.',
    );
  });

  it('tai khoan khong con ton tai -> 401', async () => {
    getUser.mockRejectedValue(new Error('auth/user-not-found'));
    await expect(guard.canActivate(makeContext('Bearer t').ctx)).rejects.toThrow(
      'Admin account no longer exists.',
    );
  });

  it('claim admin trong TOKEN van con nhung da bi thu quyen tren Firebase -> 401 ngay', async () => {
    getUser.mockResolvedValue(adminRecord({ customClaims: { admin: false } }));
    await expect(guard.canActivate(makeContext('Bearer t').ctx)).rejects.toThrow(
      'This account does not have admin rights.',
    );
  });

  it('user thuong (khong co custom claim) -> 401', async () => {
    getUser.mockResolvedValue(adminRecord({ customClaims: undefined }));
    await expect(guard.canActivate(makeContext('Bearer t').ctx)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('tai khoan bi khoa -> 401', async () => {
    getUser.mockResolvedValue(adminRecord({ disabled: true }));
    await expect(guard.canActivate(makeContext('Bearer t').ctx)).rejects.toThrow(
      'Your account has been disabled.',
    );
  });

  it('token cap TRUOC moc revokeRefreshTokens -> 401', async () => {
    getUser.mockResolvedValue(
      adminRecord({ tokensValidAfterTime: new Date((AUTH_TIME + 60) * 1000).toUTCString() }),
    );
    await expect(guard.canActivate(makeContext('Bearer t').ctx)).rejects.toThrow(
      'Admin session has been revoked. Please sign in again.',
    );
  });

  it('khong co tokensValidAfterTime -> khong chan', async () => {
    getUser.mockResolvedValue(adminRecord({ tokensValidAfterTime: undefined }));
    await expect(guard.canActivate(makeContext('Bearer t').ctx)).resolves.toBe(true);
  });
});
