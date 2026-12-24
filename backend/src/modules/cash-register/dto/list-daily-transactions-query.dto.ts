import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListDailyTransactionsQueryDto extends PaginationQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  outletId: number;

  @ApiPropertyOptional({ description: 'Business date; defaults to today with a 1:00 AM rollover' })
  @IsOptional()
  @IsDateString()
  date?: string;

  @ApiPropertyOptional({ enum: ['all', 'cash', 'card', 'online', 'credit', 'other'] })
  @IsOptional()
  @IsIn(['all', 'cash', 'card', 'online', 'credit', 'other'])
  method?: 'all' | 'cash' | 'card' | 'online' | 'credit' | 'other';
}
