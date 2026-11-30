import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Ket qua GET /auth/admin/me — thong tin admin dang dang nhap (web hien email, chan tu thao tac). */
export class AdminMeDto {
  @ApiProperty({ description: 'Firebase Auth uid of the admin' })
  uid!: string;

  @ApiPropertyOptional({ description: 'Admin email' })
  email?: string;
}
