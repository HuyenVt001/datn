import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601 } from 'class-validator';

/**
 * (2026-12-01) Poll delta 1 hoi thoai: chi lay tin moi / vua bi sua sau moc `since`.
 * `since` = `cursor` cua lan poll truoc (lan dau: `updatedAt` lon nhat trong trang da tai).
 */
export class ThreadChangesDto {
  @ApiProperty({
    description: 'ISO timestamp — the `cursor` from the previous poll',
    example: '2026-12-01T10:00:00.000Z',
  })
  @IsISO8601({ strict: true }, { message: 'since must be an ISO 8601 timestamp.' })
  since!: string;
}
