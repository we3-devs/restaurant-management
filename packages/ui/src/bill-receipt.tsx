import { Separator } from "./separator"
import { TextSkeleton } from "./skeletons"
import { useCustomer } from "@rms/api-client/hooks/use-customers"
import { useFoods } from "@rms/api-client/hooks/use-foods"
import { useFoodVariants } from "@rms/api-client/hooks/use-food-variants"
import { useOutlet } from "@rms/api-client/hooks/use-outlets"
import { useOrder, useOrderItems, type OrderItem } from "@rms/api-client/hooks/use-orders"
import { useSettingsCategory, type PosSettings } from "@rms/api-client/hooks/use-settings"

/**
 * The one bill layout used everywhere an order's bill is shown as a
 * printable/read-only receipt — the standalone POS receipt
 * (pos/receipt/[orderId]/receipt-view.tsx) and the bill panel on the order
 * detail page (orders/[id]/order-detail.tsx) both render this, so staff and
 * guests see the same fields in the same order no matter where they look.
 * Pulls header/footer text from Settings > POS instead of hardcoding them.
 */
export function BillReceipt({ orderId, showPaymentQr = true }: { orderId: number; showPaymentQr?: boolean }) {
  const { data: order, isLoading } = useOrder(orderId)
  const { data: items } = useOrderItems(orderId)
  const { data: outlet } = useOutlet(order?.outletId ?? 0)
  const { data: foods } = useFoods({ limit: 500 })
  const { data: variants } = useFoodVariants({ limit: 500 })
  const { data: customer } = useCustomer(order?.customerId ?? 0)
  const { data: posSettings } = useSettingsCategory<PosSettings>("pos")

  const foodName = (foodId: number) => foods?.data.find((f) => f.id === foodId)?.name ?? "-"
  const variantName = (foodVariantId: number | null) =>
    foodVariantId ? (variants?.data.find((v) => v.id === foodVariantId)?.name ?? null) : null
  // Older settings can contain the uploaded image name appended to the footer.
  const receiptFooter = (posSettings?.receiptFooter || "Thank you!")
    .replace(/[\\s]*[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpe?g|png|webp|gif)$/i, "")
    .trim()

  // Six queries feed this receipt — hold the shape until the order itself
  // arrives so a blank (or "No items yet") flash never shows.
  if (isLoading) return <TextSkeleton lines={6} className="py-4" />
  if (!order) return null

  return (
    <div className="space-y-4 font-mono text-sm">
      <div className="text-center">
        <p className="text-base font-bold tracking-wide">{outlet?.name ?? `Outlet #${order.outletId}`}</p>
        {posSettings?.receiptHeader && <p className="mt-0.5 text-xs italic text-muted-foreground">{posSettings.receiptHeader}</p>}
        <dl className="mt-3 space-y-1 border-y border-border/70 py-2 text-xs">
          {customer && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Customer</dt><dd className="text-right font-medium">{customer.name}</dd></div>}
          <div className="flex justify-between gap-3"><dt className="shrink-0 text-muted-foreground">Bill No.</dt><dd className="break-all text-right font-medium">{order.billNumber || order.orderNumber}</dd></div>
          {order.tableName && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Table</dt><dd className="font-medium">{order.tableName}</dd></div>}
          <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Date</dt><dd className="text-right">{new Date(order.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</dd></div>
        </dl>
      </div>

      <div className="space-y-2">
        {(items?.data ?? []).length === 0 && (
          <p className="text-center text-xs text-muted-foreground">No items yet.</p>
        )}
        {groupBillItems(items?.data ?? []).map((item) => (
          <BillItemRow
            key={item.id}
            item={item}
            name={
              (variantName(item.foodVariantId) ? `${variantName(item.foodVariantId)}` : `${foodName(item.foodId)}`)
            }
          />
        ))}
      </div>

      <Separator />

      <div className="space-y-1">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Subtotal</span>
          <span>{order.subtotal}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Discount</span>
          <span>-{order.discountAmount}</span>
        </div>
        <div className="flex justify-between font-medium">
          <span>Grand total</span>
          <span>{order.grandTotal}</span>
        </div>
      </div>

      <Separator />

      <div className="space-y-1">
        <div className="flex justify-between font-medium">
          <span>Paid</span>
          <span>{order.paidAmount}</span>
        </div>
        {order.refundedAmount > 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">Refunded</span>
            <span>{order.refundedAmount}</span>
          </div>
        )}
        <div className="flex justify-between font-medium">
          <span>Due</span>
          <span>{order.dueAmount}</span>
        </div>
      </div>

      <p className="text-center text-xs text-muted-foreground">{receiptFooter}</p>

      {showPaymentQr && outlet?.bankQrCodeUrl && (
        <div className="space-y-1 text-center">
          <p className="text-xs font-semibold">Scan to pay</p>
          <img src={outlet.bankQrCodeUrl} alt={`Bank payment QR code for ${outlet.name}`} className="mx-auto size-36 object-contain" />
        </div>
      )}
    </div>
  )
}

/**
 * Display-only safety net: combines rows that represent the same line (same
 * food/variant/note/packaging) so a bill never prints "1 × ButterToast"
 * three times for what is really one 3-unit order.
 */
function groupBillItems(items: OrderItem[]): OrderItem[] {
  const merged: OrderItem[] = []
  const indexByKey = new Map<string, number>()

  for (const item of items) {
    const key = [item.foodId, item.foodVariantId ?? "", item.note ?? "", item.packagingType].join("|")
    const existingIndex = indexByKey.get(key)
    if (existingIndex === undefined) {
      indexByKey.set(key, merged.length)
      merged.push(item)
    } else {
      const existing = merged[existingIndex]
      merged[existingIndex] = {
        ...existing,
        quantity: existing.quantity + item.quantity,
        totalAmount: existing.totalAmount + item.totalAmount,
      }
    }
  }

  return merged
}

function BillItemRow({ item, name }: { item: OrderItem; name: string }) {
  return (
    <div>
      <div className="flex justify-between gap-2">
        <span className="min-w-0 break-words">
          {item.quantity} &times; {name}
        </span>
        <span className="shrink-0">{item.totalAmount}</span>
      </div>
      {item.note && <p className="pl-4 text-xs text-muted-foreground italic">{item.note}</p>}
    </div>
  )
}
