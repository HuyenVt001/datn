import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class ListUsersDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Search keyword (email or name)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
