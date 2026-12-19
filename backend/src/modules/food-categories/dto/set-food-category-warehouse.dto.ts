import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';

export class SetFoodCategoryWarehouseDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  outletId: number;

  @ApiPropertyOptional({ nullable: true, description: 'Null uses the outlet default warehouse.' })
  @IsOptional()
  @IsInt()
  warehouseId?: number | null;
}
