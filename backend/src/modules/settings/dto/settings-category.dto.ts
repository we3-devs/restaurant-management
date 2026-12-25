import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  Max,
  Min,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
  ValidateIf,
} from 'class-validator';

export class BusinessSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  restaurantName?: string;

  // Logo is an appearance setting — see AppearanceSettingsDto.

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  website?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vatNumber?: string;

  @ApiPropertyOptional({
    description: 'Freeform text, e.g. a JSON-encoded weekly schedule',
  })
  @IsOptional()
  @IsString()
  businessHours?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({
    enum: ['AD', 'BS'],
    description:
      'Which calendar period-insight rollups/reports default to — AD (Gregorian) or BS (Bikram Sambat).',
  })
  @IsOptional()
  @IsIn(['AD', 'BS'])
  calendarSystem?: 'AD' | 'BS';
}

const BILL_NUMBER_RESET_PERIODS = [
  'never',
  'daily',
  'monthly',
  'yearly',
] as const;

export class PosSettingsDto {
  @ApiPropertyOptional({
    description:
      "Prefix for guest-facing bill numbers, e.g. 'BILL' -> BILL-20260803-0007",
  })
  @IsOptional()
  @IsString()
  receiptPrefix?: string;

  @ApiPropertyOptional({
    description:
      'Zero-padding width for the sequence portion of the bill number, e.g. 4 -> 0007',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  billNumberDigits?: number;

  @ApiPropertyOptional({
    enum: BILL_NUMBER_RESET_PERIODS,
    description:
      'How often the bill number sequence resets back to 1 — never, or on a daily/monthly/yearly boundary',
  })
  @IsOptional()
  @IsIn(BILL_NUMBER_RESET_PERIODS)
  billNumberResetPeriod?: (typeof BILL_NUMBER_RESET_PERIODS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  invoicePrefix?: string;

  @ApiPropertyOptional({
    description: 'Zero-padding width for the invoice number sequence portion',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  invoiceNumberDigits?: number;

  @ApiPropertyOptional({
    enum: BILL_NUMBER_RESET_PERIODS,
    description: 'How often the invoice number sequence resets',
  })
  @IsOptional()
  @IsIn(BILL_NUMBER_RESET_PERIODS)
  invoiceNumberResetPeriod?: (typeof BILL_NUMBER_RESET_PERIODS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  receiptFooter?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  receiptHeader?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoPrint?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  defaultPaymentMethod?: string;
}

export class KitchenSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  ticketTimeoutMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  defaultPriority?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoRouting?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  recallLimit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  preparationTimerMinutes?: number;
}

export class InventorySettingsDto {
  @ApiPropertyOptional({ enum: ['block', 'warn', 'allow'] })
  @IsOptional()
  @IsIn(['block', 'warn', 'allow'])
  negativeStockPolicy?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoReorder?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lowStockThreshold?: number;

  @ApiPropertyOptional({ enum: ['fifo', 'lifo'] })
  @IsOptional()
  @IsIn(['fifo', 'lifo'])
  stockCostingMethod?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  stockPrecision?: number;
}

export class ReservationSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  reservationDurationMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  bufferMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  cancellationWindowHours?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxAdvanceBookingDays?: number;
}

export class LoyaltyEarningTierDto {
  @ApiPropertyOptional({ description: 'Inclusive minimum order total for this earning rate' })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minSpend!: number;

  @ApiPropertyOptional({ description: 'Inclusive maximum order total, or null for no upper limit', nullable: true })
  @ValidateIf((_object, value) => value !== null)
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxSpend!: number | null;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  pointsPerCurrencyUnit!: number;
}

export class LoyaltySettingsDto {
  @ApiPropertyOptional({ type: [LoyaltyEarningTierDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LoyaltyEarningTierDto)
  earningTiers?: LoyaltyEarningTierDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  pointsPerCurrencyUnit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  minRedemptionPoints?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  maxRedemptionPercent?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  pointExpiryDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  welcomeBonusPoints?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  birthdayBonusPoints?: number;
}

export class NotificationSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enableEmail?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enableSms?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enablePush?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  lowStockThreshold?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  kitchenDelayThresholdMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  reservationReminderMinutesBefore?: number;

  /** Role slugs (e.g. 'manager', 'cashier') that receive cash-payment notifications, in addition to superadmins. */
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  cashNotificationRoles?: string[];

  /** Position slugs (e.g. 'waiter', 'kitchen') notified, in addition to superadmins, when a guest places or adds to an order. */
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  newOrderNotificationRoles?: string[];

  /** Position slugs notified, in addition to superadmins, when a guest checks in / joins a table via QR. */
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  checkInNotificationRoles?: string[];

  /** Whether the distinct new-order sound alert plays on staff screens for guest orders. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enableNewOrderSound?: boolean;

  /** Whether a sound alert plays on staff screens when a guest checks in. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enableCheckInSound?: boolean;
}

export class AppearanceSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  logoUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  faviconUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  primaryColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  receiptBrandingText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  qrTemplateUrl?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 1200 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1200)
  qrTemplateQrX?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1600 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1600)
  qrTemplateQrY?: number;

  @ApiPropertyOptional({ minimum: 128, maximum: 900 })
  @IsOptional()
  @IsInt()
  @Min(128)
  @Max(900)
  qrTemplateQrSize?: number;

  @ApiPropertyOptional({ minimum: 120, maximum: 600 })
  @IsOptional()
  @IsInt()
  @Min(120)
  @Max(600)
  qrTemplateTableWidth?: number;

  @ApiPropertyOptional({ minimum: 16, maximum: 120 })
  @IsOptional()
  @IsInt()
  @Min(16)
  @Max(120)
  qrTemplateTableFontSize?: number;

  @ApiPropertyOptional({ description: 'Table label pill text color, e.g. "#ffffff"' })
  @IsOptional()
  @IsString()
  qrTemplateTableTextColor?: string;

  // Null means "keep the label centred under the QR" — the behaviour every
  // poster had before the label became movable.
  @ApiPropertyOptional({ minimum: 0, maximum: 1200, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(1200)
  qrTemplateTableX?: number | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 1600, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(1600)
  qrTemplateTableY?: number | null;
}
