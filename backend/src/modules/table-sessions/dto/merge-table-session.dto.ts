import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

export class MergeTableSessionDto {
  @ApiProperty({ description: 'Occupied table whose active session will receive this session' })
  @IsInt()
  @Min(1)
  targetDiningTableId: number;
}
