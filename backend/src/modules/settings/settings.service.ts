import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { InjectRepository } from '@nestjs/typeorm';
import { AppConfig } from '../../config/configuration';
import type { Cache } from 'cache-manager';
import { Repository } from 'typeorm';
import { TenantContext } from '../../common/tenant/tenant-context';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OutletsService } from '../outlets/outlets.service';
import {
  AppearanceSettingsDto,
  BusinessSettingsDto,
  InventorySettingsDto,
  KitchenSettingsDto,
  LoyaltySettingsDto,
  NotificationSettingsDto,
  PosSettingsDto,
  ReservationSettingsDto,
} from './dto/settings-category.dto';
import {
  GlobalSetting,
  SettingsCategory,
} from './entities/global-setting.entity';

const CACHE_TTL_SECONDS = 3600;

function isValidTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

function hasValidLoyaltyEarningTiers(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) return true;
  let expectedMinSpend = 1;
  for (let index = 0; index < value.length; index += 1) {
    const tier = value[index] as {
      minSpend?: unknown;
      maxSpend?: unknown;
      pointsPerCurrencyUnit?: unknown;
    };
    if (
      typeof tier.minSpend !== 'number' ||
      !Number.isInteger(tier.minSpend) ||
      tier.minSpend !== expectedMinSpend ||
      typeof tier.pointsPerCurrencyUnit !== 'number' ||
      !Number.isFinite(tier.pointsPerCurrencyUnit) ||
      tier.pointsPerCurrencyUnit < 0
    ) {
      return false;
    }
    if (tier.maxSpend === null) return index === value.length - 1;
    if (
      typeof tier.maxSpend !== 'number' ||
      !Number.isInteger(tier.maxSpend) ||
      tier.maxSpend < tier.minSpend
    ) {
      return false;
    }
    expectedMinSpend = tier.maxSpend + 1;
  }
  return false;
}

const CATEGORIES: SettingsCategory[] = [
  'business',
  'pos',
  'kitchen',
  'inventory',
  'reservation',
  'loyalty',
  'notification',
  'appearance',
];

const CATEGORY_DTO_MAP: Record<SettingsCategory, new () => unknown> = {
  business: BusinessSettingsDto,
  pos: PosSettingsDto,
  kitchen: KitchenSettingsDto,
  inventory: InventorySettingsDto,
  reservation: ReservationSettingsDto,
  loyalty: LoyaltySettingsDto,
  notification: NotificationSettingsDto,
  appearance: AppearanceSettingsDto,
};

const CATEGORY_DEFAULTS: Record<SettingsCategory, Record<string, unknown>> = {
  business: {
    restaurantName: 'Restra',
    address: null,
    phone: null,
    email: null,
    website: null,
    vatNumber: null,
    businessHours: null,
    timezone: 'Asia/Kathmandu',
    currency: 'NPR',
    /** AD (Gregorian) or BS (Bikram Sambat) — which calendar period-insight rollups/reports default to. */
    calendarSystem: 'AD',
  },
  pos: {
    receiptPrefix: 'BILL',
    invoicePrefix: 'INV',
    receiptFooter: 'Thank you for dining with us!',
    receiptHeader: null,
    autoPrint: true,
    defaultPaymentMethod: 'cash',
    billNumberDigits: 4,
    billNumberResetPeriod: 'daily',
    invoiceNumberDigits: 4,
    invoiceNumberResetPeriod: 'daily',
  },
  kitchen: {
    ticketTimeoutMinutes: 20,
    defaultPriority: 'normal',
    autoRouting: true,
    recallLimit: 3,
    preparationTimerMinutes: 15,
  },
  inventory: {
    negativeStockPolicy: 'warn',
    autoReorder: false,
    lowStockThreshold: 10,
    stockCostingMethod: 'fifo',
    stockPrecision: 2,
  },
  reservation: {
    reservationDurationMinutes: 90,
    bufferMinutes: 15,
    cancellationWindowHours: 2,
    maxAdvanceBookingDays: 30,
  },
  loyalty: {
    earningTiers: [
      { minSpend: 1, maxSpend: 1000, pointsPerCurrencyUnit: 0.1 },
      { minSpend: 1001, maxSpend: 10000, pointsPerCurrencyUnit: 0.2 },
      { minSpend: 10001, maxSpend: null, pointsPerCurrencyUnit: 0.3 },
    ],
    pointsPerCurrencyUnit: 1,
    minRedemptionPoints: 100,
    maxRedemptionPercent: 50,
    pointExpiryDays: 365,
    welcomeBonusPoints: 0,
    birthdayBonusPoints: 0,
  },
  notification: {
    enableEmail: true,
    enableSms: false,
    enablePush: true,
    lowStockThreshold: 10,
    kitchenDelayThresholdMinutes: 15,
    reservationReminderMinutesBefore: 60,
    cashNotificationRoles: ['manager', 'cashier'],
    newOrderNotificationRoles: ['waiter', 'kitchen'],
    checkInNotificationRoles: ['waiter', 'kitchen'],
    enableNewOrderSound: true,
    enableCheckInSound: true,
  },
  appearance: {
    logoUrl: null,
    faviconUrl: null,
    primaryColor: '#111827',
    receiptBrandingText: null,
    qrTemplateUrl: null,
    qrTemplateQrX: 300,
    qrTemplateQrY: 515,
    qrTemplateQrSize: 600,
    qrTemplateTableWidth: 260,
    qrTemplateTableFontSize: 34,
    qrTemplateTableTextColor: '#ffffff',
    qrTemplateTableX: null,
    qrTemplateTableY: null,
  },
};

function cacheKey(category: SettingsCategory, tenantId: number | null): string {
  return `settings:${tenantId ?? 'none'}:${category}`;
}

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(GlobalSetting)
    private readonly settingsRepository: Repository<GlobalSetting>,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
    private readonly outletsService: OutletsService,
    private readonly configService: ConfigService<AppConfig>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly tenantContext: TenantContext,
  ) {}

  /**
   * Disk-hosted uploads are saved as absolute URLs built from PUBLIC_API_URL at
   * upload time, so a logo uploaded on localhost keeps pointing at localhost
   * after a deploy — and every guest phone would try to load it from its own
   * machine. The filename is the durable part; the origin is not, so it's
   * re-derived on read. Bucket-hosted URLs don't match this path and pass
   * through untouched.
   */
  private rehostUpload(url: string | null): string | null {
    if (!url) return url;
    const match = /\/api\/uploads\/([^/?#]+)$/.exec(url);
    if (!match) return url;

    const { publicUrl } = this.configService.get('app', { infer: true })!;
    return `${publicUrl}/api/uploads/${match[1]}`;
  }

  private assertKnownCategory(
    category: string,
  ): asserts category is SettingsCategory {
    if (!CATEGORIES.includes(category as SettingsCategory)) {
      throw new BadRequestException(
        `Unknown settings category "${category}" — expected one of ${CATEGORIES.join(', ')}`,
      );
    }
  }

  async get(category: SettingsCategory): Promise<Record<string, unknown>> {
    const tenantId = this.tenantContext.getTenantId();
    const cached = await this.cache.get<Record<string, unknown>>(
      cacheKey(category, tenantId),
    );
    if (cached) return cached;

    const row = tenantId === null ? null : await this.settingsRepository.findOne({ where: { category, tenantId } });
    const merged = { ...CATEGORY_DEFAULTS[category], ...(row?.data ?? {}) };
    await this.cache.set(cacheKey(category, tenantId), merged, CACHE_TTL_SECONDS * 1000);
    return merged;
  }

  async getAll(): Promise<Record<SettingsCategory, Record<string, unknown>>> {
    const entries = await Promise.all(
      CATEGORIES.map(
        async (category) => [category, await this.get(category)] as const,
      ),
    );
    return Object.fromEntries(entries) as Record<
      SettingsCategory,
      Record<string, unknown>
    >;
  }

  async update(
    category: SettingsCategory,
    dto: Record<string, unknown>,
    userId: number,
    ip?: string,
    userAgent?: string,
  ): Promise<Record<string, unknown>> {
    this.assertKnownCategory(category);
    const tenantId = this.tenantContext.getTenantId();
    if (tenantId === null) throw new BadRequestException('Tenant context is required to update settings');

    const SettingsDto = CATEGORY_DTO_MAP[category];
    const settingsDto = plainToInstance(SettingsDto, dto);
    const validationErrors = await validate(settingsDto as object, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    if (validationErrors.length > 0) {
      throw new BadRequestException(
        validationErrors.flatMap((error) => Object.values(error.constraints ?? {})),
      );
    }
    const validatedDto = Object.fromEntries(
      Object.keys(dto).map((key) => [key, Reflect.get(settingsDto as object, key)]),
    );

    if (category === 'business' && validatedDto.timezone !== undefined && validatedDto.timezone !== null) {
      if (
        typeof validatedDto.timezone !== 'string' ||
        (validatedDto.timezone !== '' && !isValidTimezone(validatedDto.timezone))
      ) {
        throw new BadRequestException('timezone must be a valid IANA timezone');
      }
    }

    if (
      category === 'loyalty' &&
      validatedDto.earningTiers !== undefined &&
      !hasValidLoyaltyEarningTiers(validatedDto.earningTiers)
    ) {
      throw new BadRequestException(
        'earningTiers must start at Rs. 1, use consecutive non-overlapping integer ranges, and end with an unlimited tier',
      );
    }

    let row = await this.settingsRepository.findOne({ where: { category, tenantId } });
    const previousData = row?.data ?? {};
    const mergedData = { ...previousData, ...validatedDto };

    if (!row) {
      row = this.settingsRepository.create({ category, tenantId, data: mergedData });
    } else {
      row.data = mergedData;
    }
    row.updatedByUserId = userId;
    await this.settingsRepository.save(row);

    await this.cache.del(cacheKey(category, tenantId));

    await this.auditLogsService.record({
      userId,
      action: 'settings_change',
      entityType: 'global_settings',
      entityId: category,
      oldValues: previousData,
      newValues: mergedData,
      ipAddress: ip,
      userAgent,
    });

    const outlets = await this.outletsService.findAll({ page: 1, limit: 1 });
    const outletId = outlets.data[0]?.id;
    if (outletId !== undefined) {
      await this.notificationsService.create({
        outletId,
        type: 'settings_changed',
        title: `Settings updated: ${category}`,
        body: `Fields changed: ${Object.keys(dto).join(', ') || 'none'}`,
        actorUserId: userId,
        data: JSON.stringify({ category, changedFields: Object.keys(dto) }),
      });
    }

    return { ...CATEGORY_DEFAULTS[category], ...mergedData };
  }

  async getBusinessSettings(): Promise<Record<string, unknown>> {
    return this.get('business');
  }

  async getPosSettings(): Promise<Record<string, unknown>> {
    return this.get('pos');
  }

  async getKitchenSettings(): Promise<Record<string, unknown>> {
    return this.get('kitchen');
  }

  async getInventorySettings(): Promise<Record<string, unknown>> {
    return this.get('inventory');
  }

  async getReservationSettings(): Promise<Record<string, unknown>> {
    return this.get('reservation');
  }

  async getLoyaltySettings(): Promise<Record<string, unknown>> {
    return this.get('loyalty');
  }

  async getNotificationSettings(): Promise<Record<string, unknown>> {
    return this.get('notification');
  }

  /**
   * Just the sound on/off toggles for guest order + check-in alerts — its own
   * door (like getPublicBranding) because every staff member's client needs
   * this to decide whether to play a sound, but GET /settings/:category is
   * gated behind settings.view, which waiter/kitchen accounts don't have.
   */
  async getNotificationAlertPreferences(): Promise<{
    enableNewOrderSound: boolean;
    enableCheckInSound: boolean;
  }> {
    const settings = await this.getNotificationSettings();
    return {
      enableNewOrderSound: (settings.enableNewOrderSound as boolean | undefined) ?? true,
      enableCheckInSound: (settings.enableCheckInSound as boolean | undefined) ?? true,
    };
  }

  async getAppearanceSettings(): Promise<Record<string, unknown>> {
    return this.get('appearance');
  }

  /**
   * The unauthenticated slice of settings — just enough for any client to
   * render the restaurant's identity. The guest app has no session at all when
   * it paints its first frame, and GET /settings requires settings.view, so
   * branding needs its own door.
   *
   * The logo comes from `appearance` only. It used to be settable in both
   * categories, which meant two inputs silently competing for one slot — the
   * business copy is gone and any leftover value in that row is ignored.
   */
  async getPublicBranding(): Promise<{
    restaurantName: string | null;
    logoUrl: string | null;
    faviconUrl: string | null;
    primaryColor: string | null;
    qrTemplateUrl: string | null;
    qrTemplateQrX: number | null;
    qrTemplateQrY: number | null;
    qrTemplateQrSize: number | null;
    qrTemplateTableWidth: number | null;
    qrTemplateTableFontSize: number | null;
    qrTemplateTableTextColor: string | null;
    qrTemplateTableX: number | null;
    qrTemplateTableY: number | null;
  }> {
    const [business, appearance] = await Promise.all([
      this.get('business'),
      this.get('appearance'),
    ]);

    const pick = (value: unknown): string | null =>
      typeof value === 'string' && value.trim() ? value.trim() : null;

    return {
      restaurantName: pick(business.restaurantName),
      logoUrl: this.rehostUpload(pick(appearance.logoUrl)),
      faviconUrl: this.rehostUpload(pick(appearance.faviconUrl)),
      primaryColor: pick(appearance.primaryColor),
      qrTemplateUrl: this.rehostUpload(pick(appearance.qrTemplateUrl)),
      qrTemplateQrX: typeof appearance.qrTemplateQrX === 'number' ? appearance.qrTemplateQrX : null,
      qrTemplateQrY: typeof appearance.qrTemplateQrY === 'number' ? appearance.qrTemplateQrY : null,
      qrTemplateQrSize: typeof appearance.qrTemplateQrSize === 'number' ? appearance.qrTemplateQrSize : null,
      qrTemplateTableWidth: typeof appearance.qrTemplateTableWidth === 'number' ? appearance.qrTemplateTableWidth : null,
      qrTemplateTableFontSize: typeof appearance.qrTemplateTableFontSize === 'number' ? appearance.qrTemplateTableFontSize : null,
      qrTemplateTableTextColor: pick(appearance.qrTemplateTableTextColor),
      qrTemplateTableX: typeof appearance.qrTemplateTableX === 'number' ? appearance.qrTemplateTableX : null,
      qrTemplateTableY: typeof appearance.qrTemplateTableY === 'number' ? appearance.qrTemplateTableY : null,
    };
  }
}

export { CATEGORIES as SETTINGS_CATEGORIES, CATEGORY_DTO_MAP };
