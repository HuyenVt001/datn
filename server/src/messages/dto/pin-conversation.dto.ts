import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** Ghim / bo ghim 1 hoi thoai len dau danh sach (2026-11-30, toi da 4 — nguoi + nhom). */
export class PinConversationDto {
  @ApiProperty({
    enum: ['USER', 'GROUP'],
    description: 'USER = 1-1 chat with a friend, GROUP = group chat',
  })
  @IsIn(['USER', 'GROUP'])
  type!: 'USER' | 'GROUP';

  @ApiProperty({ description: 'Friend uid (USER) or groupId (GROUP)', maxLength: 128 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  id!: string;

  @ApiProperty({ description: 'true = pin, false = unpin' })
  @IsBoolean()
  pinned!: boolean;
}
