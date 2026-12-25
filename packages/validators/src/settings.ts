import { z } from "zod"

function isValidTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format()
    return true
  } catch {
    return false
  }
}

export const businessSettingsSchema = z.object({
  // Preserve intentional brand casing (e.g. acronyms and stylized names).
  restaurantName: z.string().trim().optional(),
  // Logo lives in appearance settings only — see appearanceSettingsSchema.
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  website: z.string().optional(),
  vatNumber: z.string().optional(),
  businessHours: z.string().optional(),
  timezone: z
    .string()
    .trim()
    .refine((value) => !value || isValidTimezone(value), "Enter a valid IANA timezone")
    .optional(),
  currency: z.string().optional(),
  calendarSystem: z.enum(["AD", "BS"]).optional(),
})

export type BusinessSettingsInput = z.infer<typeof businessSettingsSchema>

export const posSettingsSchema = z.object({
  receiptPrefix: z.string().optional(),
  receiptFooter: z.string().optional(),
  receiptHeader: z.string().optional(),
  autoPrint: z.boolean().optional(),
  defaultPaymentMethod: z.string().optional(),
  billNumberDigits: z.number().int().min(1).max(12).optional(),
  billNumberResetPeriod: z.enum(["never", "daily", "monthly", "yearly"]).optional(),
  invoicePrefix: z.string().optional(),
  invoiceNumberDigits: z.number().int().min(1).max(12).optional(),
  invoiceNumberResetPeriod: z.enum(["never", "daily", "monthly", "yearly"]).optional(),
})

export type PosSettingsInput = z.infer<typeof posSettingsSchema>

export const kitchenSettingsSchema = z.object({
  ticketTimeoutMinutes: z.number().optional(),
  defaultPriority: z.string().optional(),
  autoRouting: z.boolean().optional(),
  recallLimit: z.number().optional(),
  preparationTimerMinutes: z.number().optional(),
})

export type KitchenSettingsInput = z.infer<typeof kitchenSettingsSchema>

export const INVENTORY_NEGATIVE_STOCK_POLICIES = ["block", "warn", "allow"] as const
export const INVENTORY_STOCK_COSTING_METHODS = ["fifo", "lifo"] as const

export const inventorySettingsSchema = z.object({
  negativeStockPolicy: z.enum(INVENTORY_NEGATIVE_STOCK_POLICIES).optional(),
  autoReorder: z.boolean().optional(),
  lowStockThreshold: z.number().optional(),
  stockCostingMethod: z.enum(INVENTORY_STOCK_COSTING_METHODS).optional(),
  stockPrecision: z.number().optional(),
})

export type InventorySettingsInput = z.infer<typeof inventorySettingsSchema>

export const reservationSettingsSchema = z.object({
  reservationDurationMinutes: z.number().optional(),
  bufferMinutes: z.number().optional(),
  cancellationWindowHours: z.number().optional(),
  maxAdvanceBookingDays: z.number().optional(),
})

export type ReservationSettingsInput = z.infer<typeof reservationSettingsSchema>

export const loyaltyEarningTierSchema = z.object({
  minSpend: z.number().int().min(1),
  maxSpend: z.number().int().min(1).nullable(),
  pointsPerCurrencyUnit: z.number().min(0),
})

export const loyaltySettingsSchema = z.object({
  earningTiers: z.array(loyaltyEarningTierSchema).superRefine((tiers, context) => {
    if (tiers.length === 0) return
    if (tiers[0].minSpend !== 1) {
      context.addIssue({ code: "custom", path: [0, "minSpend"], message: "Start the first tier at Rs. 1" })
    }
    tiers.forEach((tier, index) => {
      if (tier.maxSpend !== null && tier.maxSpend < tier.minSpend) {
        context.addIssue({ code: "custom", path: [index, "maxSpend"], message: "The upper amount must be at least the lower amount" })
      }
      if (index < tiers.length - 1) {
        const next = tiers[index + 1]
        if (tier.maxSpend === null || next.minSpend !== tier.maxSpend + 1) {
          context.addIssue({ code: "custom", path: [index + 1, "minSpend"], message: "Tiers must be consecutive, without gaps or overlap" })
        }
      } else if (tier.maxSpend !== null) {
        context.addIssue({ code: "custom", path: [index, "maxSpend"], message: "Set the final tier to No limit" })
      }
    })
  }).optional(),
  pointsPerCurrencyUnit: z.number().optional(),
  minRedemptionPoints: z.number().optional(),
  maxRedemptionPercent: z.number().optional(),
  pointExpiryDays: z.number().optional(),
  welcomeBonusPoints: z.number().optional(),
  birthdayBonusPoints: z.number().optional(),
})

export type LoyaltySettingsInput = z.infer<typeof loyaltySettingsSchema>

export const notificationSettingsSchema = z.object({
  enableEmail: z.boolean().optional(),
  enableSms: z.boolean().optional(),
  enablePush: z.boolean().optional(),
  lowStockThreshold: z.number().optional(),
  kitchenDelayThresholdMinutes: z.number().optional(),
  reservationReminderMinutesBefore: z.number().optional(),
  cashNotificationRoles: z.array(z.string()).optional(),
  newOrderNotificationRoles: z.array(z.string()).optional(),
  checkInNotificationRoles: z.array(z.string()).optional(),
  enableNewOrderSound: z.boolean().optional(),
  enableCheckInSound: z.boolean().optional(),
})

export type NotificationSettingsInput = z.infer<typeof notificationSettingsSchema>

export const appearanceSettingsSchema = z.object({
  logoUrl: z.string().optional(),
  faviconUrl: z.string().optional(),
  primaryColor: z.string().optional(),
  receiptBrandingText: z.string().optional(),
  qrTemplateUrl: z.string().optional(),
  qrTemplateQrX: z.number().int().min(0).max(1200).optional(),
  qrTemplateQrY: z.number().int().min(0).max(1600).optional(),
  qrTemplateQrSize: z.number().int().min(128).max(900).optional(),
  qrTemplateTableWidth: z.number().int().min(120).max(600).optional(),
  qrTemplateTableFontSize: z.number().int().min(16).max(120).optional(),
  qrTemplateTableTextColor: z.string().optional(),
  qrTemplateTableX: z.number().int().min(0).max(1200).nullable().optional(),
  qrTemplateTableY: z.number().int().min(0).max(1600).nullable().optional(),
})

export type AppearanceSettingsInput = z.infer<typeof appearanceSettingsSchema>
