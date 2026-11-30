import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { FirebaseService } from '../../firebase/firebase.service';

/**
 * Guard cho luong ADMIN (React): verify Firebase ID token — CUNG loai token voi luong app
 * (thay cho JWT server tu phat truoc 2026-11-30, xem docs/bao-cao/thong-nhat-xac-thuc-admin.md).
 *
 * Claim `admin` nam TRONG ID token chi cap nhat khi token duoc cap lai (toi da 1 gio), nen
 * guard KHONG tin claim do: sau khi verify chu ky, guard doc trang thai HIEN TAI tren
 * Firebase Auth (getUser) va kiem tra:
 *   - con custom claim { admin: true }?   -> bi thu quyen thi mat hieu luc NGAY
 *   - tai khoan bi khoa (disabled)?        -> mat hieu luc NGAY
 *   - token cap truoc moc revokeRefreshTokens()? -> mat hieu luc NGAY
 * Chi 1 lan goi getUser moi request (nhu AdminJwtGuard cu) — kiem tra thu hoi tu lam bang
 * tokensValidAfterTime thay vi verifyIdToken(token, true) de khong goi getUser 2 lan.
 */
@Injectable()
export class FirebaseAdminGuard implements CanActivate {
  constructor(private readonly firebase: FirebaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException('Missing admin token.');
    }

    let decoded;
    try {
      decoded = await this.firebase.auth().verifyIdToken(token);
    } catch {
      throw new UnauthorizedException('Admin token is invalid or expired.');
    }

    // Re-check quyen hien hanh — khong tin claim "admin" nam trong token da cap.
    let userRecord;
    try {
      userRecord = await this.firebase.auth().getUser(decoded.uid);
    } catch {
      throw new UnauthorizedException('Admin account no longer exists.');
    }
    if (userRecord.customClaims?.admin !== true) {
      throw new UnauthorizedException('This account does not have admin rights.');
    }
    if (userRecord.disabled) {
      throw new UnauthorizedException('Your account has been disabled.');
    }
    // Tuong duong checkRevoked cua Admin SDK: token cap (auth_time) truoc moc thu hoi -> loai.
    const validSince = userRecord.tokensValidAfterTime
      ? Date.parse(userRecord.tokensValidAfterTime)
      : NaN;
    if (!Number.isNaN(validSince) && decoded.auth_time * 1000 < validSince) {
      throw new UnauthorizedException('Admin session has been revoked. Please sign in again.');
    }

    (request as Request & { user: unknown }).user = {
      uid: decoded.uid,
      email: userRecord.email ?? decoded.email,
      admin: true,
    };
    return true;
  }
}
