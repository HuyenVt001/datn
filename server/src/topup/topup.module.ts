import { Module } from '@nestjs/common';
import { AstriteModule } from '../astrite/astrite.module';
import { AuditModule } from '../audit/audit.module';
import { UsersModule } from '../users/users.module';
import { PayosService } from './payos.service';
import { TopupController } from './topup.controller';
import { TopupRepository } from './topup.repository';
import { TopupService } from './topup.service';

/**
 * Nap Astrite bang tien that qua PayOS (G6 — SHOP_PLAN.md phu luc PayOS).
 * - AstriteModule: cong Astrite + ghi so cai TRONG CUNG transaction voi don.
 * - UsersModule  : enrich uid -> ten o trang lich su nap cua admin.
 * - AuditModule  : ghi nhat ky moi thao tac admin (nhu cac module khac).
 */
@Module({
  imports: [AstriteModule, AuditModule, UsersModule],
  controllers: [TopupController],
  providers: [TopupService, TopupRepository, PayosService],
  exports: [TopupService, TopupRepository],
})
export class TopupModule {}
