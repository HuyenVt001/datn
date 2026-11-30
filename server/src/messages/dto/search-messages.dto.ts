import { ApiProperty } from '@nestjs/swagger';
import { Transform, TransformFnParams } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** Tim kiem trong 1 hoi thoai (2026-11-30): khop khong phan biet hoa/thuong va dau tieng Viet. */
export class SearchMessagesDto {
  @ApiProperty({ description: 'Search text (case- and accent-insensitive)', maxLength: 100 })
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Enter something to search for.' })
  @MaxLength(100)
  q!: string;
}
