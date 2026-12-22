import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ShopModule } from '../shop/shop.module';
import { MomentsModule } from '../moments/moments.module';
import { QuestsModule } from '../quests/quests.module';
import { UsersModule } from '../users/users.module';
import { AdminController } from './admin.controller';
import { AdminRepository } from './admin.repository';
import { AdminService } from './admin.service';

// Route admin gan FirebaseAdminGuard (chi can FirebaseService @Global). QuestsModule: thong ke quest hom nay.
// MomentsModule: kiem duyet bai dang (list/xoa). AuditModule: nhat ky hanh dong admin.
// ShopModule: so luot mua o o thong ke dashboard. UsersModule: push FCM bao app khi khoa tai khoan.
@Module({
  imports: [QuestsModule, MomentsModule, AuditModule, ShopModule, UsersModule],
  controllers: [AdminController],
  providers: [AdminService, AdminRepository],
})
export class AdminModule {}
