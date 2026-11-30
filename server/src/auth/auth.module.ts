import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';

/**
 * Xac thuc admin (2026-11-30 — thong nhat voi luong app): admin dung CHINH Firebase ID token,
 * server khong con phat JWT rieng (bo @nestjs/jwt, JWT_SECRET). Route admin gan
 * `FirebaseAdminGuard` (common/guards) — guard chi phu thuoc FirebaseService (@Global) nen
 * cac module domain KHONG can import AuthModule nua.
 */
@Module({
  controllers: [AuthController],
})
export class AuthModule {}
