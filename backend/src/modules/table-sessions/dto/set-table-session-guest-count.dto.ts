import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

export class SetTableSessionGuestCountDto {
  @ApiProperty({ minimum: 1, description: 'Guest count; may exceed the table capacity.' })
  @IsInt()
  @Min(1)
  guestCount: number;
}
