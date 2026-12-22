import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { FirebaseService } from '../../firebase/firebase.service';
import {
  ACCOUNT_DISABLED_MESSAGE,
  AccountStatus,
  getCachedAccountStatus,
  setCachedAccountStatus,
} from '../account-status';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/**
 * Guard cho luong APP: verify Firebase ID token trong header Authorization: Bearer <token>.
 * Endpoint gan @Public() se duoc bo qua.
 * Them: chan tai khoan bi khoa / phien bi thu hoi (xem common/account-status.ts).
 */
@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException('Missing authentication token.');
    }

    let decoded;
    try {
      decoded = await this.firebase.auth().verifyIdToken(token);
    } catch {
      throw new UnauthorizedException('Token is invalid or expired.');
    }

    // Token hop le ve chu ky chua du: tai khoan co the vua bi admin khoa / thu hoi phien
    // (ID token cu con han toi 1h). Kiem tra trang thai hien tai (co cache ngan).
    const status = await this.getAccountStatus(decoded.uid);
    if (status.disabled) {
      throw new UnauthorizedException(ACCOUNT_DISABLED_MESSAGE);
    }
    if (!Number.isNaN(status.validSinceMs) && decoded.auth_time * 1000 < status.validSinceMs) {
      throw new UnauthorizedException('Session has been revoked. Please sign in again.');
    }

    (request as Request & { user: unknown }).user = {
      ...decoded,
      uid: decoded.uid,
      email: decoded.email,
      admin: decoded.admin === true,
    };
    return true;
  }

  private async getAccountStatus(uid: string): Promise<AccountStatus> {
    const cached = getCachedAccountStatus(uid);
    if (cached) return cached;
    let record;
    try {
      record = await this.firebase.auth().getUser(uid);
    } catch {
      // User da bi xoa khoi Firebase Auth
      throw new UnauthorizedException('Account no longer exists.');
    }
    const status: AccountStatus = {
      disabled: record.disabled,
      validSinceMs: record.tokensValidAfterTime ? Date.parse(record.tokensValidAfterTime) : NaN,
      fetchedAt: Date.now(),
    };
    setCachedAccountStatus(uid, status);
    return status;
  }

  private extractToken(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
