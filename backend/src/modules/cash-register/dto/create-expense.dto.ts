import { IsDateString, IsIn, IsNotEmpty, IsNumber, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';

export const EXPENSE_CATEGORIES = [
  'Food & Beverage Supplies', 'Kitchen & Cooking Supplies', 'Guest Room Supplies',
  'Housekeeping & Cleaning', 'Laundry', 'Salaries & Wages', 'Staff Meals',
  'Rent & Property', 'Electricity', 'Water', 'Gas & Fuel', 'Internet & Telephone',
  'Repairs & Maintenance', 'Furniture & Equipment', 'Licenses & Permits',
  'Taxes & Fees', 'Marketing & Advertising', 'Transport & Delivery',
  'Office & Administration', 'Security', 'Insurance', 'Waste Disposal', 'Other',
] as const;

export class CreateExpenseDto {
  @IsDateString() expenseDate: string;
  @IsString() @IsNotEmpty() @IsIn(EXPENSE_CATEGORIES) category: string;
  @IsString() @IsNotEmpty() @MaxLength(500) description: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsIn(['cash', 'card', 'online', 'other']) method: 'cash' | 'card' | 'online' | 'other';
}
