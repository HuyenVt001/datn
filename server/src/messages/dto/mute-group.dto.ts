import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

/** Bat/tat thong bao nhom HOAC chat 1-1 cho RIENG minh (khong anh huong nguoi khac) — dung chung tu 2026-11-30. */
export class MuteGroupDto {
  @ApiProperty({ description: 'true = mute notifications, false = unmute' })
  @IsBoolean()
  muted!: boolean;
}
