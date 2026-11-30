import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { FirebaseAdminGuard } from '../common/guards/firebase-admin.guard';
import { AdminMeDto } from './dto/admin-me.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  /**
   * Trang login admin goi ngay sau khi dang nhap Firebase (thay POST /auth/admin/login cu):
   * guard xac nhan claim admin + disabled HIEN HANH; tai khoan khong phai admin -> 401 va
   * web signOut Firebase. Khong phat token nao — moi request sau van gui Firebase ID token.
   */
  @Get('admin/me')
  @ApiBearerAuth('admin')
  @UseGuards(FirebaseAdminGuard)
  @ApiOperation({ summary: 'Admin session check: verify the Firebase ID token has admin rights' })
  @ApiResponse({ status: 200, type: AdminMeDto })
  @ApiResponse({ status: 401, description: 'Missing/invalid token, not an admin, or disabled' })
  adminMe(@CurrentUser() user: AuthUser): AdminMeDto {
    return { uid: user.uid, email: user.email };
  }
}
