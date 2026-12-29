import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Min } from 'class-validator';

export class MergeTableSessionDto {
  @ApiProperty({ description: 'Occupied table whose active session will receive this session' })
  @IsInt()
  @Min(1)
  targetDiningTableId: number;

  @ApiPropertyOptional({ description: 'Guest count to use for the combined table session' })
  @IsOptional()
  @IsInt()
  @Min(1)
  guestCount?: number;
}
