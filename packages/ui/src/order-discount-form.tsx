"use client"

import { useState } from "react"
import { toast } from "sonner"

import { Button } from "./button"
import { Input } from "./input"
import { useOrder, useUpdateOrder } from "@rms/api-client/hooks/use-orders"

/**
 * The one "give this order a discount" control — self-contained (loads and
 * mutates its own order by id) so it can drop into the per-order checkout
 * panel and the combined table-checkout view alike without either one
 * having to thread order state or a mutation down to it. Flat amount only —
 * percentage discounts aren't offered here.
 */
export function OrderDiscountForm({ orderId }: { orderId: number }) {
  const { data: order } = useOrder(orderId)
  const updateOrder = useUpdateOrder(orderId)

  // Raw text, not a number: type="text" (not "number") so there's no
  // increment/decrement spinner and the field can be genuinely empty while
  // the staff member is mid-edit, without snapping back to a number.
  const [discountValue, setDiscountValue] = useState("0")
  const parsedDiscountValue = Number(discountValue)
  // Unlike a payment amount, 0 is a legitimate, submittable value here (it
  // clears an existing discount) — only a blank/invalid field blocks Apply.
  const isValidDiscountValue = discountValue.trim() !== "" && Number.isFinite(parsedDiscountValue) && parsedDiscountValue >= 0
  const projectedTotal = order
    ? Math.max(0, order.subtotal - Math.min(parsedDiscountValue, order.subtotal) - order.loyaltyDiscountAmount)
    : 0
  const paymentOverage = order ? Math.max(0, order.paidAmount - projectedTotal) : 0

  // Re-seed the editable field whenever a different order loads — without
  // an effect, per React's "adjusting state when a prop changes" pattern.
  const [seededOrderId, setSeededOrderId] = useState<number | null>(null)
  if (order && order.id !== seededOrderId) {
    setSeededOrderId(order.id)
    setDiscountValue(String(order.discountType === "flat" ? order.discountValue : 0))
  }

  if (!order) return null

  async function handleApply() {
    if (!isValidDiscountValue) return
    try {
      await updateOrder.mutateAsync({
        discountType: parsedDiscountValue > 0 ? "flat" : undefined,
        discountValue: parsedDiscountValue,
      })
      toast.success("Discount applied")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to apply discount")
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <div className="space-y-1">
          <label htmlFor={`order-discount-${orderId}`} className="text-xs font-medium">Discount amount (Rs)</label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-medium text-muted-foreground">Rs</span>
            <Input
              id={`order-discount-${orderId}`}
              className="pl-10"
              type="text"
              inputMode="decimal"
              value={discountValue}
              onChange={(e) => {
                const next = e.target.value
                if (/^\d*\.?\d*$/.test(next)) setDiscountValue(next)
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  void handleApply()
                }
              }}
              placeholder="Enter amount"
            />
          </div>
        </div>
      <Button
        variant="outline"
        size="xs"
        onClick={handleApply}
        disabled={updateOrder.isPending || !isValidDiscountValue}
      >
        {updateOrder.isPending ? "Saving..." : "Apply"}
      </Button>
      </div>
      {paymentOverage > 0 && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          Recorded payments exceed the new total by Rs {new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(paymentOverage)}. The remaining due will be recalculated.
        </p>
      )}
    </div>
  )
}
