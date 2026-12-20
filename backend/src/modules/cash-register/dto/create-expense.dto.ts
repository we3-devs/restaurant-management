import { IsDateString, IsIn, IsNotEmpty, IsNumber, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateExpenseDto {
  @IsDateString() expenseDate: string;
  @IsString() @IsNotEmpty() @MaxLength(120) category: string;
  @IsString() @IsNotEmpty() @MaxLength(500) description: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsIn(['cash', 'card', 'online', 'other']) method: 'cash' | 'card' | 'online' | 'other';
}
