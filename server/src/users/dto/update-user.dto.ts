import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, TransformFnParams } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, IsUrl, Matches, MaxLength } from 'class-validator';
import { AVATAR_ALLOWED_HOSTS, FULL_NAME_MAX_LENGTH } from '../../common/constants';

/** Cat khoang trang 2 dau (chuoi) truoc khi validate — "   " thanh "" va bi IsNotEmpty chan. */
const trimString = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Cap nhat ho so — cho phep doi ten hien thi, avatar va ngay sinh (theo nghiep vu). */
export class UpdateUserDto {
  /**
   * (2026-11-30) Trim + cam rong: truoc day chi @IsString nen goi API truc tiep dat duoc ten
   * "" / "   " (UI app da chan nhung server moi la chot chan that). Ten luu da duoc trim.
   */
  @ApiPropertyOptional({
    description: 'Display name (trimmed, not empty)',
    maxLength: FULL_NAME_MAX_LENGTH,
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Name cannot be empty.' })
  @MaxLength(FULL_NAME_MAX_LENGTH, {
    message: `Name must be at most ${FULL_NAME_MAX_LENGTH} characters.`,
  })
  fullName?: string;

  /**
   * (2026-11-30, SECURITY.md P8) Chi nhan URL https tu Cloudinary (anh upload qua /upload) hoac
   * Google (anh dai dien luc dang nhap Google lan dau). Truoc day nhan chuoi bat ky.
   */
  @ApiPropertyOptional({
    description: 'Avatar URL: https, uploaded via /upload (Cloudinary) or a Google profile photo',
  })
  @IsOptional()
  @IsUrl(
    { protocols: ['https'], require_protocol: true, host_whitelist: AVATAR_ALLOWED_HOSTS },
    { message: 'Avatar must be an image uploaded through Snapget.' },
  )
  avatar?: string;

  @ApiPropertyOptional({ description: 'Birthday (ISO yyyy-MM-dd)' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Birthday must be in yyyy-MM-dd format.',
  })
  birthday?: string;
}
