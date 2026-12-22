import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FirebaseService } from '../../firebase/firebase.service';
import { ACCOUNT_DISABLED_MESSAGE, invalidateAccountStatus } from '../account-status';
import { FirebaseAuthGuard } from './firebase-auth.guard';

/**
 * FirebaseAuthGuard (luong app): ngoai verify chu ky, phai chan NGAY tai khoan bi admin
 * khoa va token cap truoc moc revokeRefreshTokens — ID token cu con han toi 1h.
 */
describe('FirebaseAuthGuard', () => {
  const AUTH_TIME = 1_700_000_000; // giay
  let verifyIdToken: jest.Mock;
  let getUser: jest.Mock;
  let guard: FirebaseAuthGuard;

  const makeContext = (authorization?: string) => {
    const request: { headers: Record<string, string | undefined>; user?: unknown } = {
      headers: { authorization },
    };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => undefined,
      getClass: () => undefined,
    } as unknown as ExecutionContext;
    return { ctx, request };
  };

  const record = (overrides: Record<string, unknown> = {}) => ({
    uid: 'u1',
    disabled: false,
    tokensValidAfterTime: new Date((AUTH_TIME - 60) * 1000).toUTCString(),
    ...overrides,
  });

  beforeEach(() => {
    invalidateAccountStatus('u1'); // cache trang thai la module-level -> reset giua cac test
    verifyIdToken = jest
      .fn()
      .mockResolvedValue({ uid: 'u1', email: 'u1@x.com', auth_time: AUTH_TIME });
    getUser = jest.fn().mockResolvedValue(record());
    const firebase = { auth: () => ({ verifyIdToken, getUser }) } as unknown as FirebaseService;
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as Reflector;
    guard = new FirebaseAuthGuard(firebase, reflector);
  });

  it('active account: passes and sets req.user', async () => {
    const { ctx, request } = makeContext('Bearer tok');
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request.user).toEqual(expect.objectContaining({ uid: 'u1', admin: false }));
  });

  it('disabled account: 401 with ACCOUNT_DISABLED message (app shows the policy popup)', async () => {
    getUser.mockResolvedValue(record({ disabled: true }));
    const { ctx } = makeContext('Bearer tok');
    await expect(guard.canActivate(ctx)).rejects.toThrow(ACCOUNT_DISABLED_MESSAGE);
  });

  it('token issued before revokeRefreshTokens: 401', async () => {
    getUser.mockResolvedValue(
      record({ tokensValidAfterTime: new Date((AUTH_TIME + 60) * 1000).toUTCString() }),
    );
    const { ctx } = makeContext('Bearer tok');
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('caches account status per uid; invalidate forces a fresh read', async () => {
    const { ctx } = makeContext('Bearer tok');
    await guard.canActivate(ctx);
    await guard.canActivate(ctx);
    expect(getUser).toHaveBeenCalledTimes(1);

    // Admin khoa tren CUNG instance -> AdminService xoa cache -> request ke tiep bi chan
    getUser.mockResolvedValue(record({ disabled: true }));
    invalidateAccountStatus('u1');
    await expect(guard.canActivate(ctx)).rejects.toThrow(ACCOUNT_DISABLED_MESSAGE);
  });

  it('missing token: 401 without calling Firebase', async () => {
    const { ctx } = makeContext();
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    expect(verifyIdToken).not.toHaveBeenCalled();
  });
});
