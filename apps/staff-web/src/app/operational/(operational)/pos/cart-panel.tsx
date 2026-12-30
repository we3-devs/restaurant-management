"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  FlameIcon,
  MinusIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { useCurrentUser } from "@rms/auth/current-user-context"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@rms/ui/alert-dialog"
import { Badge } from "@rms/ui/badge"
import { BillReceiptDialog } from "@rms/ui/bill-receipt-dialog"
import { Button } from "@rms/ui/button"
import { Checkbox } from "@rms/ui/checkbox"
import { CommandEmpty, CommandInput, CommandItem, CommandList } from "@rms/ui/command"
import { Input } from "@rms/ui/input"
import { Label } from "@rms/ui/label"
import { OrderDiscountForm } from "@rms/ui/order-discount-form"
import { PaymentMethodPicker } from "@rms/ui/payment-method-picker"
import { Popover, PopoverContent, PopoverTrigger } from "@rms/ui/popover"
import { Separator } from "@rms/ui/separator"
import { ListSkeleton } from "@rms/ui/skeletons"
import { useCustomerCreditAccount } from "@rms/api-client/hooks/use-customer-credit"
import { useCustomer, useCustomers } from "@rms/api-client/hooks/use-customers"
import { useMenu } from "@rms/api-client/hooks/use-menu"
import { useOnlineStatus } from "@rms/api-client/offline/online-status"
import { useOperatingHours } from "@rms/api-client/hooks/use-operating-hours"
import { ClosedHoursOverrideButton } from "@/components/closed-hours-override-button"
import { useCreateOrderPayment, useOrderPayments, type OrderPayment } from "@rms/api-client/hooks/use-order-payments"
import {
  useAddOrderItemsBatch,
  useFireHeldItems,
  useOrder,
  useOrderItems,
  useRemoveOrderItem,
  useSendOrderToKitchen,
  useTableSessionItems,
  useUpdateOrderItem,
  useUpdateOrderStatus,
  type Order,
  type OrderItem,
} from "@rms/api-client/hooks/use-orders"
import { ORDER_PAYMENT_METHODS } from "@rms/validators/orders"
import { calculatePaymentTotals } from "@rms/validators/payment-totals"
import { useLocalCartContext } from "./local-cart-context"
import type { LocalCartItem } from "./use-local-cart"
import { openKitchenTicketPrintWindow, printKitchenTicket as printKitchenTicketDocument } from "./kitchen-ticket-print"

const ITEM_STATUS_LABELS: Record<string, string> = {
  sent_to_kitchen: "Accepted",
  preparing: "Accepted",
  ready: "Prepared",
  served: "Served",
  cancelled: "Cancelled",
}

const formatRs = (amount: number) => `Rs ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(amount)}`

export type CartPanelView = "cart" | "payment"

export function CartPanel({
  orderId,
  basePath = "/operational/pos",
  view,
  compact = false,
  onViewFullCart,
  initialCustomerId,
  onSaleCompleted,
  printKitchenTicket,
  onPrintKitchenTicketChange,
  onOpenPayment,
}: {
  orderId: number
  basePath?: string
  view: CartPanelView
  compact?: boolean
  onViewFullCart?: () => void
  initialCustomerId?: number
  onSaleCompleted?: () => void
  printKitchenTicket: boolean
  onPrintKitchenTicketChange: (checked: boolean) => void
  onOpenPayment: () => void
}) {
  // The tables board is its own top-level staff-shell page (see
  // staff/nav-items.ts), not nested under basePath.
  const tablesPath = basePath.startsWith("/operational/staff") ? "/operational/staff/tables" : "/operational/floor"
  const { data: order } = useOrder(orderId)

  // Return to the tables as soon as the sale is closed out; the completed
  // order has no intermediate summary screen.
  if (order?.status === "completed") {
    return <CompletedSaleSummary tablesPath={tablesPath} />
  }

  if (compact) return <CompactCartSummary orderId={orderId} order={order} onViewFullCart={onViewFullCart} printKitchenTicket={printKitchenTicket} onPrintKitchenTicketChange={onPrintKitchenTicketChange} />

  return <EditableCart orderId={orderId} view={view} compact={false} initialCustomerId={initialCustomerId} onSaleCompleted={onSaleCompleted} printKitchenTicket={printKitchenTicket} onPrintKitchenTicketChange={onPrintKitchenTicketChange} onOpenPayment={onOpenPayment} />
}

function CompactCartSummary({
  orderId,
  order,
  onViewFullCart,
  printKitchenTicket,
  onPrintKitchenTicketChange,
}: {
  orderId: number
  order?: Order
  onViewFullCart?: () => void
  printKitchenTicket: boolean
  onPrintKitchenTicketChange: (checked: boolean) => void
}) {
  const { data: items } = useOrderItems(orderId, { poll: false })
  const menu = useMenu(order?.outletId ?? null).data
  const localCart = useLocalCartContext()
  const addItemsBatch = useAddOrderItemsBatch(orderId)
  const sendToKitchen = useSendOrderToKitchen(orderId)
  const isOnline = useOnlineStatus()
  const serverPendingItems = items?.data.filter((item) => item.status === "stock_reserved") ?? []
  const localTotal = localCart.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  const unplacedQuantity = localCart.items.reduce((sum, item) => sum + item.quantity, 0)
    + serverPendingItems.reduce((sum, item) => sum + item.quantity, 0)
  const sendableServerItemIds = serverPendingItems.filter((item) => !item.isHeld).map((item) => item.id)

  async function placeUnplacedItems() {
    if (!isOnline) {
      toast.error("You're offline — reconnect to place the order")
      return
    }
    const printWindow = printKitchenTicket ? openKitchenTicketPrintWindow() : null
    if (printKitchenTicket && !printWindow) {
      toast.error("Allow pop-ups to print the kitchen ticket")
      return
    }
    try {
      const localItemsToPlace = [...localCart.items]
      const pendingItemsToPlace = serverPendingItems.filter((item) => !item.isHeld)
      const createdItems = localCart.items.length > 0
        ? await addItemsBatch.mutateAsync({
            items: localCart.items.map((item) => ({
              foodId: item.foodId,
              foodVariantId: item.foodVariantId ?? undefined,
              quantity: item.quantity,
              note: item.note || undefined,
              packagingType: item.packagingType,
            })),
          })
        : []
      if (createdItems.length > 0) localCart.clear()
      const ids = [...createdItems.map((item) => item.id), ...sendableServerItemIds]
      if (ids.length > 0) await sendToKitchen.mutateAsync(ids)
      if (printWindow) {
        printKitchenTicketDocument(printWindow, order?.orderNumber ?? String(order?.id ?? ""), order?.tableName, [
          ...localItemsToPlace.map((item) => ({ name: item.variantName && item.variantName !== item.foodName ? `${item.foodName} — ${item.variantName}` : item.foodName, quantity: item.quantity, note: item.note, packagingType: item.packagingType })),
          ...pendingItemsToPlace.map((item) => ({ name: item.variantName && item.variantName !== item.foodName ? `${item.foodName} — ${item.variantName}` : item.foodName, quantity: item.quantity, note: item.note, packagingType: item.packagingType })),
        ])
      }
      toast.success(`Placed ${unplacedQuantity} item(s)`)
    } catch (error) {
      printWindow?.close()
      toast.error(error instanceof Error ? error.message : "Failed to place order")
    }
  }

  const estimatedBalance = Math.max(0, (order?.dueAmount ?? 0) + localTotal)

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Cart</h2>
        <span className="text-xs text-muted-foreground">{unplacedQuantity} unplaced</span>
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {localCart.items.length === 0 && serverPendingItems.length === 0 ? (
          <p className="text-xs text-muted-foreground">No unplaced items.</p>
        ) : localCart.items.map((item) => {
          const variants = menu?.foodVariants.filter((variant) => variant.foodId === item.foodId) ?? []
          const selectedVariant = variants.find((variant) => variant.id === item.foodVariantId)
            ?? variants.find((variant) => variant.isDefault)
            ?? variants[0]
          const quantityInCart = localCart.items
            .filter((cartItem) => cartItem.foodId === item.foodId && cartItem.foodVariantId === item.foodVariantId)
            .reduce((sum, cartItem) => sum + cartItem.quantity, 0)
          return (
            <LocalCartItemRow
              key={item.localId}
              item={item}
              availableQuantity={selectedVariant?.availableQuantity ?? null}
              quantityInCart={quantityInCart}
              compact
            />
          )
        })}
        {serverPendingItems.map((item) => (
          <CartItemRow
            key={item.id}
            orderId={orderId}
            item={item}
            foodName={menu?.foods.find((food) => food.id === item.foodId)?.name ?? `Food #${item.foodId}`}
            variantName={menu?.foodVariants.find((variant) => variant.id === item.foodVariantId)?.name ?? null}
            canCancelAfterServed={false}
            compact
          />
        ))}
      </div>
      <div className="space-y-1 rounded-md border border-input bg-muted/20 p-2 text-xs">
        <p className="font-semibold">Payment summary (estimate)</p>
        <div className="flex justify-between"><span className="text-muted-foreground">Subtotal before adding items</span><span>{formatRs(order?.subtotal ?? 0)}</span></div>
        {localTotal > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Items being added</span><span>{formatRs(localTotal)}</span></div>}
        <div className="flex justify-between border-t pt-1 font-semibold"><span>Estimated balance</span><span>{formatRs(estimatedBalance)}</span></div>
      </div>
      {localCart.items.length > 0 || sendableServerItemIds.length > 0 ? (
        <label className="flex items-center gap-2 text-xs">
          <Checkbox checked={printKitchenTicket} onCheckedChange={(checked) => onPrintKitchenTicketChange(checked === true)} />
          Print kitchen ticket
        </label>
      ) : null}
      <Button
        size="sm"
        disabled={unplacedQuantity === 0 || (localCart.items.length === 0 && sendableServerItemIds.length === 0) || addItemsBatch.isPending || sendToKitchen.isPending}
        onClick={() => void placeUnplacedItems()}
      >
        {addItemsBatch.isPending || sendToKitchen.isPending ? "Placing…" : `Place order${unplacedQuantity > 0 ? ` (${unplacedQuantity})` : ""}`}
      </Button>
      <Button size="sm" variant="outline" onClick={onViewFullCart}>View full cart</Button>
    </div>
  )
}

function CompletedSaleSummary({
  tablesPath,
}: {
  tablesPath: string
}) {
  const router = useRouter()

  useEffect(() => {
    router.replace(tablesPath)
  }, [router, tablesPath])

  return null
}

function EditableCart({
  orderId,
  view,
  compact,
  initialCustomerId,
  onSaleCompleted,
  printKitchenTicket,
  onPrintKitchenTicketChange,
  onOpenPayment,
}: {
  orderId: number
  view: CartPanelView
  compact: boolean
  initialCustomerId?: number
  onSaleCompleted?: () => void
  printKitchenTicket: boolean
  onPrintKitchenTicketChange: (checked: boolean) => void
  onOpenPayment: () => void
}) {
  const [placedItemsPage, setPlacedItemsPage] = useState(1)
  const { data: items, isLoading } = useOrderItems(orderId, { poll: false })
  const { data: order } = useOrder(orderId)
  // Every item ordered during this table's whole visit (across every
  // round/order), for the read-only waiter view below — a waiter tracking a
  // table cares about everything sent for it, not just this one Order row.
  const { data: tableSessionItems, isLoading: tableSessionItemsLoading } = useTableSessionItems(
    order?.tableSessionId ?? 0,
  )
  const waiterSentItems = tableSessionItems?.data.filter((item) => item.status !== "stock_reserved") ?? []
  const { data: menu } = useMenu(order?.outletId ?? null)
  const { data: payments } = useOrderPayments(orderId)
  const createPayment = useCreateOrderPayment(orderId)
  const createPaymentOverride = useCreateOrderPayment(orderId, { closedHoursOverride: true })
  const updateStatus = useUpdateOrderStatus(orderId)
  const updateStatusOverride = useUpdateOrderStatus(orderId, { closedHoursOverride: true })
  const [paymentCustomerSearch, setPaymentCustomerSearch] = useState("")
  const [paymentCustomerPickerOpen, setPaymentCustomerPickerOpen] = useState(false)
  const { data: customers, isLoading: customersLoading } = useCustomers({ search: paymentCustomerSearch || undefined, limit: 50 })
  const user = useCurrentUser()
  // Waiters take orders but don't collect payment — that's the cashier's
  // job at the table (see floor/table-actions-dialog for the same split).
  // Gate on the actual backend permission (order-payments.manage), not the
  // literal "cashier" position slug — slugs are free-text and admin-defined,
  // so a cashier-equivalent position with a different slug would otherwise
  // be denied the Pay UI despite holding the permission.
  const canRecordPayment = user.permissions.includes("order-payments.manage")
  const canRefundPayments = user.permissions.includes("order-payments.refund")
  // Matches the backend gate in OrderItemsController#update — once an item
  // is out of stock_reserved (sent to the kitchen) editing its
  // quantity/note/packaging is cashier/admin-only; a waiter's view of it is
  // read-only (see ReadOnlySentItemRow below).
  const canEditSentItems = canRecordPayment || user.permissions.includes("orders.delete")
  // Force-completing voids whatever never got served — as discretionary as
  // cancelling an order, so it rides on the same permission (see
  // OrdersController#updateStatus).
  const canForceComplete = user.permissions.includes("orders.delete")
  const localCart = useLocalCartContext()
  const addItemsBatch = useAddOrderItemsBatch(orderId)
  const addItemsBatchOverride = useAddOrderItemsBatch(orderId, { closedHoursOverride: true })
  const sendToKitchen = useSendOrderToKitchen(orderId)
  const sendToKitchenOverride = useSendOrderToKitchen(orderId, { closedHoursOverride: true })
  const fireHeld = useFireHeldItems(orderId)
  const fireHeldOverride = useFireHeldItems(orderId, { closedHoursOverride: true })
  const { data: operatingHours } = useOperatingHours(order?.outletId ?? null)
  const isOnline = useOnlineStatus()

  // Credit payments settle the order (it counts toward dueAmount same as
  // cash) but the money itself sits on the customer's tab, not in the
  // till — split it out of "Paid" so the waiter isn't misled into thinking
  // cash/card was actually collected.
  // The payment ledger is the source of truth for the screen. During the
  // short window after a payment is saved, the order detail can still contain
  // the previous paid/due totals; using the loaded ledger prevents showing a
  // payment of 250 alongside Paid 0 / Due 250.
  const ledgerTotals = payments && order ? calculatePaymentTotals(order.grandTotal, payments.data) : null
  const ledgerPaidAmount = ledgerTotals?.paidAmount ?? order?.paidAmount ?? 0
  const creditAmount = payments
    ? payments.data
        .filter((p) => p.status === "completed" && p.method === "credit")
        .reduce((sum, p) => sum + (p.type === "refund" ? -p.amount : p.amount), 0)
    : 0
  const cashPaidAmount = Math.round((ledgerPaidAmount - creditAmount) * 100) / 100
  const displayedDueAmount = ledgerTotals?.dueAmount ?? order?.dueAmount ?? 0

  const [paymentMethod, setPaymentMethod] = useState<(typeof ORDER_PAYMENT_METHODS)[number]>("cash")
  // Raw text, not a number: starts empty and is never auto-filled from the
  // due amount — mirrors CheckoutPanel's own pattern.
  const [paymentAmount, setPaymentAmount] = useState(() => displayedDueAmount > 0 ? String(displayedDueAmount) : "")
  const paymentAmountTouchedRef = useRef(false)
  const parsedPaymentAmount = Number(paymentAmount)
  const isValidPaymentAmount = paymentAmount.trim() !== "" && Number.isFinite(parsedPaymentAmount) && parsedPaymentAmount > 0
  const cashChangeDue = paymentMethod === "cash" && isValidPaymentAmount
    ? Math.max(0, Math.round((parsedPaymentAmount - displayedDueAmount) * 100) / 100)
    : 0
  const recordedPaymentAmount = isValidPaymentAmount
    ? paymentMethod === "cash" ? Math.min(parsedPaymentAmount, displayedDueAmount) : parsedPaymentAmount
    : 0
  const [paymentCustomerId, setPaymentCustomerId] = useState<number | undefined>(initialCustomerId)
  const { data: selectedCustomer } = useCustomer(paymentCustomerId ?? 0)
  const paymentSubmissionRef = useRef(false)
  const paymentIdempotencyKeysRef = useRef(new Map<string, string>())
  const completeSubmissionRef = useRef(false)
  useEffect(() => {
    if (view === "payment" && !paymentAmountTouchedRef.current && displayedDueAmount > 0) {
      setPaymentAmount(String(displayedDueAmount))
    }
  }, [displayedDueAmount, view])
  // Shown to the cashier while charging to a tab, so they can see the
  // customer's remaining headroom before it gets rejected server-side.
  const { data: creditAccount } = useCustomerCreditAccount(paymentCustomerId ?? 0)
  const remainingCredit =
    creditAccount && creditAccount.creditLimit > 0
      ? Math.round((creditAccount.creditLimit - creditAccount.outstandingBalance) * 100) / 100
      : null

  async function handleAddPayment(allowClosedHours = false) {
    if (paymentSubmissionRef.current || !isValidPaymentAmount || displayedDueAmount <= 0) return
    if (!isOnline) {
      toast.error("You're offline — reconnect to record a payment")
      return
    }
    if (paymentMethod === "credit" && !paymentCustomerId) {
      toast.error("Select a customer to charge this to their tab")
      return
    }
    const payloadKey = JSON.stringify([paymentMethod, parsedPaymentAmount, paymentCustomerId ?? null])
    const idempotencyKey = paymentIdempotencyKeysRef.current.get(payloadKey) ?? crypto.randomUUID()
    paymentIdempotencyKeysRef.current.set(payloadKey, idempotencyKey)
    paymentSubmissionRef.current = true
    paymentAmountTouchedRef.current = true
    try {
      const input = {
        type: "payment",
        method: paymentMethod,
        amount: recordedPaymentAmount,
        // Required for credit (the tab being charged); optional attribution
        // for every other method.
        customerId: paymentCustomerId,
        idempotencyKey,
      } as const
      if (allowClosedHours) await createPaymentOverride.mutateAsync(input)
      else await createPayment.mutateAsync(input)
      paymentIdempotencyKeysRef.current.delete(payloadKey)
      paymentAmountTouchedRef.current = false
      const nextDue = Math.max(0, Math.round((displayedDueAmount - recordedPaymentAmount) * 100) / 100)
      setPaymentAmount(nextDue > 0 ? String(nextDue) : "")
      toast.success("Payment recorded")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to record payment")
    } finally {
      paymentSubmissionRef.current = false
    }
  }

  async function handleUndoPayment(payment: OrderPayment) {
    try {
      await createPayment.mutateAsync({
        type: "refund",
        method: payment.method as (typeof ORDER_PAYMENT_METHODS)[number],
        amount: payment.amount,
        note: `Undo payment ${payment.paymentNumber}`,
        idempotencyKey: `undo-payment-${payment.id}`,
      })
      toast.success("Payment reversed")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to reverse payment")
    }
  }

  const foodName = (foodId: number) => menu?.foods.find((f) => f.id === foodId)?.name ?? "Loading…"
  const variantName = (foodVariantId: number | null) =>
    foodVariantId ? (menu?.foodVariants.find((v) => v.id === foodVariantId)?.name ?? null) : null
  const serverPendingItems = items?.data.filter((item) => item.status === "stock_reserved") ?? []
  const sentItems = items?.data.filter((item) => item.status !== "stock_reserved") ?? []
  const placedItems = canEditSentItems ? sentItems : waiterSentItems
  const placedItemsPageSize = 50
  const placedItemsPageCount = Math.max(1, Math.ceil(placedItems.length / placedItemsPageSize))
  const visiblePlacedItems = placedItems.slice((placedItemsPage - 1) * placedItemsPageSize, placedItemsPage * placedItemsPageSize)
  useEffect(() => {
    setPlacedItemsPage(1)
  }, [orderId])
  useEffect(() => {
    setPlacedItemsPage((page) => Math.min(page, placedItemsPageCount))
  }, [placedItemsPageCount])
  // Anything not yet 'served' (or voided) — including items still sitting in
  // the cart, never sent to kitchen. Purely informational for the main
  // Complete button (which passes autoServe, marking all of these served
  // rather than requiring the normal serve step first); still gates the
  // separate destructive "void instead" option, which needs orders.delete.
  // Mirrors CheckoutPanel's identical unservedItemCount.
  const unservedItemCount = (items?.data ?? []).filter(
    (item) => item.status !== "served" && item.status !== "cancelled",
  ).length
  const itemsToVoid = (items?.data ?? []).filter((item) => item.status !== "served" && item.status !== "cancelled")
  const voidedItemsSubtotal = itemsToVoid.reduce((sum, item) => sum + item.totalAmount, 0)
  const subtotalAfterVoid = Math.max(0, (order?.subtotal ?? 0) - voidedItemsSubtotal)
  const discountAfterVoid = order?.discountType === "percentage"
    ? Math.round((subtotalAfterVoid * (order.discountValue ?? 0)) / 100 * 100) / 100
    : Math.min(order?.discountValue ?? 0, subtotalAfterVoid)
  const totalAfterVoid = Math.max(0, Math.round((subtotalAfterVoid - discountAfterVoid - (order?.loyaltyDiscountAmount ?? 0)) * 100) / 100)
  const serverPendingCount = serverPendingItems.filter((item) => !item.isHeld).length
  const heldCount = serverPendingItems.filter((item) => item.isHeld).length
  const pendingCount = serverPendingCount + localCart.items.length
  const isPlacing = addItemsBatch.isPending || sendToKitchen.isPending
  const unsentSubtotal = localCart.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  const estimatedSubtotal = (order?.subtotal ?? 0) + unsentSubtotal
  const estimatedDiscount = order?.discountType === "percentage"
    ? Math.round(estimatedSubtotal * order.discountValue) / 100
    : Math.min(order?.discountValue ?? 0, estimatedSubtotal)
  const estimatedDue = Math.max(0, Math.round((estimatedSubtotal - estimatedDiscount - (order?.loyaltyDiscountAmount ?? 0) - (order?.paidAmount ?? 0)) * 100) / 100)

  async function handlePlaceOrder() {
    if (!isOnline) {
      toast.error("You're offline — reconnect to place the order")
      return
    }
    const printWindow = printKitchenTicket ? openKitchenTicketPrintWindow() : null
    if (printKitchenTicket && !printWindow) {
      toast.error("Allow pop-ups to print the kitchen ticket")
      return
    }
    try {
      const localItemsToPlace = [...localCart.items]
      const pendingItemsToPlace = serverPendingItems.filter((item) => !item.isHeld)
      // Local cart items only ever touch the network here, as one batch
      // request, instead of one round-trip per add — see
      // orders.service#addItemsBatch.
      if (localCart.items.length > 0) {
        const createdItems = await addItemsBatch.mutateAsync({
          items: localCart.items.map((item) => ({
            foodId: item.foodId,
            foodVariantId: item.foodVariantId ?? undefined,
            quantity: item.quantity,
            note: item.note || undefined,
            packagingType: item.packagingType,
          })),
        })
        localCart.clear()
        await sendToKitchen.mutateAsync(createdItems.map((item) => item.id))
      } else {
        await sendToKitchen.mutateAsync(serverPendingItems.filter((item) => !item.isHeld).map((item) => item.id))
      }
      if (printWindow) printKitchenTicketDocument(printWindow, order?.orderNumber ?? String(orderId), order?.tableName, [
        ...localItemsToPlace.map((item) => ({ name: item.variantName && item.variantName !== item.foodName ? `${item.foodName} — ${item.variantName}` : item.foodName, quantity: item.quantity, note: item.note, packagingType: item.packagingType })),
        ...pendingItemsToPlace.map((item) => ({ name: item.foodName, quantity: item.quantity, note: item.note, packagingType: item.packagingType })),
      ])
      toast.success(`Placed ${pendingCount} item(s) — kitchen items sent to prep, the rest go straight to the waiter`)
    } catch (error) {
      printWindow?.close()
      toast.error(error instanceof Error ? error.message : "Failed to place order")
    }
  }

  async function handlePlaceOrderOverride() {
    const printWindow = printKitchenTicket ? openKitchenTicketPrintWindow() : null
    if (printKitchenTicket && !printWindow) {
      toast.error("Allow pop-ups to print the kitchen ticket")
      return
    }
    const localItemsToPlace = [...localCart.items]
    const pendingItemsToPlace = serverPendingItems.filter((item) => !item.isHeld)
    if (localCart.items.length > 0) {
      const createdItems = await addItemsBatchOverride.mutateAsync({ items: localCart.items.map((item) => ({ foodId: item.foodId, foodVariantId: item.foodVariantId ?? undefined, quantity: item.quantity, note: item.note || undefined, packagingType: item.packagingType })) })
      localCart.clear()
      await sendToKitchenOverride.mutateAsync(createdItems.map((item) => item.id))
    } else {
      await sendToKitchenOverride.mutateAsync(serverPendingItems.filter((item) => !item.isHeld).map((item) => item.id))
    }
    if (printWindow) printKitchenTicketDocument(printWindow, order?.orderNumber ?? String(orderId), order?.tableName, [
      ...localItemsToPlace.map((item) => ({ name: item.variantName && item.variantName !== item.foodName ? `${item.foodName} — ${item.variantName}` : item.foodName, quantity: item.quantity, note: item.note, packagingType: item.packagingType })),
      ...pendingItemsToPlace.map((item) => ({ name: item.foodName, quantity: item.quantity, note: item.note, packagingType: item.packagingType })),
    ])
    toast.success(`Placed ${pendingCount} item(s)`)
  }

  async function handleFireHeld() {
    if (!isOnline) {
      toast.error("You're offline — reconnect to send items to the kitchen")
      return
    }
    try {
      await fireHeld.mutateAsync()
      toast.success(`Fired ${heldCount} held item(s) to the kitchen`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to fire held items")
    }
  }

  async function handleFireHeldOverride() {
    await fireHeldOverride.mutateAsync()
    toast.success(`Fired ${heldCount} held item(s) to the kitchen`)
  }

  async function handleCompleteSale(allowClosedHours = false) {
    if (!order || completeSubmissionRef.current) return
    if (!isOnline) {
      toast.error("You're offline — reconnect to complete the sale")
      return
    }
    completeSubmissionRef.current = true
    try {
      // autoServe: a no-op once everything's served, so "Complete sale" just
      // works instead of stalling on "N items not yet served". Unlike force
      // (below) nothing leaves the bill — unserved items are marked served,
      // so the sale still charges and consumes stock for them normally.
      // Mirrors CheckoutPanel#handleCompleteSale.
      const input = { status: "completed", autoServe: true } as const
      if (allowClosedHours) await updateStatusOverride.mutateAsync(input)
      else await updateStatus.mutateAsync(input)
      onSaleCompleted?.()
      // Stay put instead of bouncing to the receipt page — the bill can be
      // printed from the button above whenever it's needed, before or after
      // completion — mirrors CheckoutPanel's own behavior.
      toast.success(order.subtotal === 0 ? "Table closed — no sale" : "Sale complete")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to complete sale")
    } finally {
      completeSubmissionRef.current = false
    }
  }

  async function handleForceCompleteSale() {
    if (!order || completeSubmissionRef.current) return
    if (!isOnline) {
      toast.error("You're offline — reconnect to complete the sale")
      return
    }
    completeSubmissionRef.current = true
    try {
      await updateStatus.mutateAsync({
        status: "completed",
        force: true,
        note: "Force-completed without full service",
      })
      onSaleCompleted?.()
      toast.success("Sale complete — unserved items voided")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to complete sale")
    } finally {
      completeSubmissionRef.current = false
    }
  }

  return (
    <div className={`flex w-full min-h-0 flex-col gap-4 ${compact ? "h-full" : ""}`}>
      {view === "cart" && (
      <div className={`flex flex-col gap-3 ${compact ? "min-h-0 flex-1" : ""}`}>
      <h2 className="text-sm font-semibold">Cart</h2>
      <div className={`${compact ? "min-h-0 flex-1" : "max-h-[65vh]"} space-y-3 overflow-y-auto`}>
        {isLoading && <ListSkeleton count={3} />}
        {!isLoading &&
          pendingCount === 0 &&
          (canEditSentItems ? sentItems.length === 0 : waiterSentItems.length === 0) && (
          <p className="text-sm text-muted-foreground">No items yet.</p>
          )}
        {pendingCount > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase">
              In cart — not sent yet ({pendingCount})
            </h3>
            {localCart.items.map((item) => {
              const variants = menu?.foodVariants.filter((variant) => variant.foodId === item.foodId) ?? []
              const selectedVariant = item.foodVariantId !== null
                ? variants.find((variant) => variant.id === item.foodVariantId)
                : variants.find((variant) => variant.isDefault) ?? variants[0]
              return (
                <LocalCartItemRow
                  key={item.localId}
                  item={item}
                  availableQuantity={selectedVariant?.availableQuantity ?? null}
                  compact={compact}
                  quantityInCart={localCart.items
                    .filter((cartItem) => cartItem.foodId === item.foodId && cartItem.foodVariantId === item.foodVariantId)
                    .reduce((sum, cartItem) => sum + cartItem.quantity, 0)}
                />
              )
            })}
            {serverPendingItems.map((item) => (
              <CartItemRow
                key={item.id}
                orderId={orderId}
                item={item}
                foodName={foodName(item.foodId)}
                variantName={variantName(item.foodVariantId)}
                canCancelAfterServed={canRecordPayment}
                compact={compact}
              />
            ))}
          </div>
        )}
        {/* Everything already sent to the kitchen. A regular waiter sees
            every item for the table's whole visit (across every
            round/order), read-only — once an item is in the kitchen
            pipeline staff act on it from the KDS/tickets, not from here. A
            cashier/admin (matches the backend gate in
            OrderItemsController#update) instead gets the editable per-item
            rows for the current order, for correcting a mistake after the
            fact. Neither view combines repeat lines of the same food into
            one row — each order_item is its own line, with who ordered it
            and when. */}
        {canEditSentItems
          ? sentItems.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-muted-foreground uppercase">
                  Placed order ({sentItems.length})
                </h3>
                {visiblePlacedItems.map((item) => (
                  <SentItemRow
                    key={item.id}
                    orderId={orderId}
                    item={item}
                    foodName={foodName(item.foodId)}
                    variantName={variantName(item.foodVariantId)}
                    canCancelAfterServed={canRecordPayment}
                    compact={compact}
                  />
                ))}
              </div>
            )
          : waiterSentItems.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-muted-foreground uppercase">
                  Placed order ({waiterSentItems.length})
                </h3>
                {tableSessionItemsLoading && <ListSkeleton count={2} />}
                {visiblePlacedItems.map((item) => (
                  <ReadOnlySentItemRow
                    key={item.id}
                    item={item}
                    foodName={foodName(item.foodId)}
                    variantName={variantName(item.foodVariantId)}
                    compact={compact}
                  />
                ))}
              </div>
            )}
        {placedItemsPageCount > 1 && (
          <div className="flex items-center justify-between gap-3 border-t pt-3" aria-label="Placed order item pages">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={placedItemsPage <= 1}
              onClick={() => setPlacedItemsPage((page) => Math.max(1, page - 1))}
            >
              Previous
            </Button>
            <span className="text-xs text-muted-foreground">Page {Math.min(placedItemsPage, placedItemsPageCount)} of {placedItemsPageCount}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={placedItemsPage >= placedItemsPageCount}
              onClick={() => setPlacedItemsPage((page) => Math.min(placedItemsPageCount, page + 1))}
            >
              Next
            </Button>
          </div>
        )}
      </div>
      <div className="space-y-1 rounded-lg border border-input bg-muted/20 p-3 text-sm" aria-label="Estimated payment summary before placing order">
        <p className="mb-2 font-semibold">Payment summary (estimate)</p>
        <div className="flex justify-between"><span className="text-muted-foreground">Subtotal before adding these items</span><span>{formatRs(order?.subtotal ?? 0)}</span></div>
        {unsentSubtotal > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Items being added</span><span>{formatRs(unsentSubtotal)}</span></div>}
        {estimatedDiscount + (order?.loyaltyDiscountAmount ?? 0) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span>-{formatRs(estimatedDiscount + (order?.loyaltyDiscountAmount ?? 0))}</span></div>}
        {(order?.paidAmount ?? 0) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Already paid</span><span>{formatRs(order!.paidAmount)}</span></div>}
        <div className="flex justify-between border-t pt-1 font-semibold"><span>Estimated balance after placing</span><span>{formatRs(estimatedDue)}</span></div>
      </div>
      {heldCount > 0 && (
        <>
        <Button
          variant="outline"
          className="border-amber-500/50 text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
          onClick={handleFireHeld}
          disabled={fireHeld.isPending || !isOnline}
        >
          <FlameIcon />
          {fireHeld.isPending ? "Firing..." : `Fire held items (${heldCount})`}
        </Button>
        <ClosedHoursOverrideButton closed={operatingHours?.enabled === true && operatingHours.isOpen === false} label="fire held items" onConfirm={handleFireHeldOverride} />
        </>
      )}
      <Button
        variant="secondary"
        onClick={handlePlaceOrder}
        disabled={pendingCount === 0 || isPlacing || !isOnline}
      >
        {isPlacing ? "Placing..." : `Place order${pendingCount > 0 ? ` (${pendingCount})` : ""}`}
      </Button>
      {pendingCount > 0 && (
        <label className="flex items-center gap-2 text-xs">
          <Checkbox checked={printKitchenTicket} onCheckedChange={(checked) => onPrintKitchenTicketChange(checked === true)} />
          Print kitchen ticket
        </label>
      )}
      <ClosedHoursOverrideButton closed={operatingHours?.enabled === true && operatingHours.isOpen === false} label="place order" onConfirm={handlePlaceOrderOverride} />
      {order && canRecordPayment && (
        <Button
          size="lg"
          className="w-full"
          onClick={onOpenPayment}
          disabled={!isOnline || localCart.items.length > 0}
        >
          {localCart.items.length > 0
            ? "Place order before paying"
            : displayedDueAmount > 0
              ? `Pay ${formatRs(displayedDueAmount)}`
              : "Payment details"}
        </Button>
      )}
      </div>
      )}

      {view === "payment" && order && canRecordPayment && (
        <>
          <div className="flex items-center justify-between gap-3 pr-12">
            <h2 className="text-base font-semibold">Payment</h2>
            <BillReceiptDialog orderId={orderId} />
          </div>
          <div
            className="grid min-h-[72vh] items-stretch gap-4 md:grid-cols-2"
            onKeyDownCapture={(event) => {
              if (!/^[1-4]$/.test(event.key)) return
              const target = event.target
              if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)) return
              setPaymentMethod(ORDER_PAYMENT_METHODS[Number(event.key) - 1])
            }}
          >
          <div className="flex h-full flex-col gap-3 rounded-lg border border-input bg-card/40 p-3">
          <PaymentMethodPicker
            value={paymentMethod}
            onChange={(method) => {
              setPaymentMethod(method)
              if (method === "credit") setPaymentCustomerId(initialCustomerId ?? order.customerId ?? undefined)
            }}
          />
          <div className="space-y-3 rounded-lg border border-input bg-muted/15 p-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="payment-amount">{paymentMethod === "cash" ? "Cash received" : "Amount to record"}</Label>
                <span className="text-xs font-medium text-muted-foreground">
                  {displayedDueAmount > 0 ? `Due ${formatRs(displayedDueAmount)}` : "Settled"}
                </span>
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-medium text-muted-foreground">Rs</span>
                <Input
                  id="payment-amount"
                  className="h-11 pl-10 text-base font-semibold tabular-nums"
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  disabled={displayedDueAmount <= 0}
                  placeholder="Enter amount"
                  value={paymentAmount}
                  onFocus={(event) => event.currentTarget.select()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault()
                      void handleAddPayment()
                    }
                  }}
                  onChange={(e) => {
                    const next = e.target.value
                    if (/^\d*\.?\d*$/.test(next)) {
                      paymentAmountTouchedRef.current = true
                      setPaymentAmount(next)
                    }
                  }}
                />
              </div>
              {cashChangeDue > 0 && (
                <div className="flex items-center justify-between rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-2 text-sm">
                  <span className="text-emerald-700 dark:text-emerald-400">Change to return</span>
                  <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{formatRs(cashChangeDue)}</span>
                </div>
              )}
            </div>
          </div>
          <div className="space-y-1 rounded-lg border border-input bg-muted/10 p-3">
            <Label htmlFor="payment-customer">{paymentMethod === "credit" ? "Charge to" : "Customer (optional)"}</Label>
            <Popover open={paymentCustomerPickerOpen} onOpenChange={setPaymentCustomerPickerOpen}>
              <PopoverTrigger
                render={
                  <Button id="payment-customer" type="button" variant="outline" role="combobox" aria-expanded={paymentCustomerPickerOpen} className="w-full justify-between font-normal">
                    {paymentCustomerId
                      ? selectedCustomer?.name ?? customers?.data.find((customer) => customer.id === paymentCustomerId)?.name ?? "Loading customer…"
                      : paymentMethod === "credit" ? "Select a customer's tab" : "No customer"}
                    <ChevronDownIcon className="ml-2 size-4 shrink-0 opacity-50" />
                  </Button>
                }
              />
              <PopoverContent className="w-[var(--anchor-width)] p-0" align="start">
                <CommandInput value={paymentCustomerSearch} onChange={(event) => setPaymentCustomerSearch(event.target.value)} placeholder="Search name or phone…" />
                <CommandList>
                  {!customersLoading && (customers?.data.length ?? 0) === 0 && <CommandEmpty>No customer found.</CommandEmpty>}
                  {customersLoading && <div className="px-3 py-2 text-sm text-muted-foreground">Searching…</div>}
                  {paymentMethod !== "credit" && (
                    <CommandItem onClick={() => { setPaymentCustomerId(undefined); setPaymentCustomerSearch(""); setPaymentCustomerPickerOpen(false) }}>
                      No customer
                    </CommandItem>
                  )}
                  {customers?.data.map((customer) => (
                    <CommandItem
                      key={customer.id}
                      active={customer.id === paymentCustomerId}
                      onClick={() => { setPaymentCustomerId(customer.id); setPaymentCustomerSearch(""); setPaymentCustomerPickerOpen(false) }}
                    >
                      <span>{customer.name}</span>
                      {customer.phone && <span className="ml-auto text-xs text-muted-foreground">{customer.phone}</span>}
                    </CommandItem>
                  ))}
                </CommandList>
              </PopoverContent>
            </Popover>
            {paymentMethod === "credit" && paymentCustomerId && creditAccount && (
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-md bg-muted/50 p-2 text-xs">
                <span className="text-muted-foreground">Current credit owed</span>
                <span className="text-right tabular-nums">{formatRs(creditAccount.outstandingBalance)}</span>
                <span className="text-muted-foreground">Credit limit</span>
                <span className="text-right tabular-nums">{creditAccount.creditLimit > 0 ? formatRs(creditAccount.creditLimit) : "None"}</span>
                <span className="font-medium">Remaining credit</span>
                <span className={`text-right font-medium tabular-nums ${remainingCredit !== null && remainingCredit < parsedPaymentAmount ? "text-destructive" : ""}`}>
                  {remainingCredit !== null ? formatRs(remainingCredit) : "Unlimited"}
                </span>
                <span className="font-medium">Credit owed after this sale</span>
                <span className="text-right font-semibold tabular-nums">{formatRs(creditAccount.outstandingBalance + (paymentMethod === "credit" ? recordedPaymentAmount : 0))}</span>
              </div>
            )}
          </div>
          <div className="mt-auto space-y-2">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => handleAddPayment()}
              disabled={
                createPayment.isPending || createPaymentOverride.isPending ||
                !isValidPaymentAmount ||
                displayedDueAmount <= 0 ||
                !isOnline ||
                (paymentMethod === "credit" && !paymentCustomerId) ||
                (paymentMethod === "credit" && remainingCredit !== null && parsedPaymentAmount > remainingCredit)
              }
            >
              {createPayment.isPending || createPaymentOverride.isPending
                ? "Recording..."
                : displayedDueAmount <= 0
                  ? "Nothing left to pay"
                  : !isOnline
                    ? "Offline"
                    : paymentMethod === "credit" && !paymentCustomerId
                      ? "Select a customer"
                      : !isValidPaymentAmount
                        ? "Enter an amount"
                        : paymentMethod === "credit" && remainingCredit !== null && parsedPaymentAmount > remainingCredit
                          ? "Credit limit exceeded"
                          : "Pay"}
            </Button>
            <ClosedHoursOverrideButton closed={operatingHours?.enabled === true && operatingHours.isOpen === false} label="add payment" onConfirm={() => handleAddPayment(true)} />
          </div>
        </div>

          <div className="flex h-full flex-col gap-3 rounded-lg border border-input p-3">
            <div className="rounded-lg border border-input bg-muted/10 p-3">
              <OrderDiscountForm orderId={orderId} />
            </div>

            {/* Totals — Due is the one number that matters at a glance, so it's
                the only row pulled out of the muted list and colored. */}
            <div className="rounded-lg border border-input p-3">
              <div className="grid grid-cols-2 gap-y-1 text-sm text-muted-foreground">
                <span>Subtotal</span>
                <span className="text-right tabular-nums">{formatRs(order.subtotal)}</span>
                <span>Discount</span>
                <span className="text-right tabular-nums">-{formatRs(order.discountAmount)}</span>
                <span className="font-medium text-foreground">Grand total</span>
                <span className="text-right font-medium text-foreground tabular-nums">{formatRs(order.grandTotal)}</span>
                <span>Paid</span>
                <span className="text-right tabular-nums">{formatRs(cashPaidAmount)}</span>
                <span>On credit</span>
                <span className="text-right tabular-nums">{formatRs(creditAmount)}</span>
              </div>
              <Separator className="my-2" />
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{displayedDueAmount > 0 ? "Due" : "Status"}</span>
                {displayedDueAmount > 0 ? (
                  <span className="text-lg font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                    {formatRs(displayedDueAmount)}
                  </span>
                ) : creditAmount > 0 && cashPaidAmount <= 0 ? (
                  <span className="text-sm font-semibold text-muted-foreground">Charged to credit</span>
                ) : (
                  <span className="flex items-center gap-1 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2Icon className="size-4" />
                    Paid in full
                  </span>
                )}
              </div>
            </div>

            {(payments?.data.length ?? 0) > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-muted-foreground uppercase">Payment details</h4>
                {payments?.data.map((payment) => (
                  <div key={payment.id} className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 ${payment.type === "refund" ? "border-destructive/30 bg-destructive/5" : "border-input bg-muted/20"}`}>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold capitalize">{payment.method}</span>
                        <Badge variant={payment.type === "refund" ? "destructive" : "secondary"}>{payment.type}</Badge>
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">{payment.paymentNumber}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-semibold tabular-nums">{formatRs(payment.amount)}</span>
                      {canRefundPayments && payment.type === "payment" && payment.status === "completed" && payment.method !== "credit" && (
                        <AlertDialog>
                          <AlertDialogTrigger render={<Button type="button" variant="ghost" size="xs" className="text-destructive">Undo</Button>} />
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Reverse this payment?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This records a refund of {formatRs(payment.amount)} for the {payment.method} payment. You can then record it again with the correct method.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Keep payment</AlertDialogCancel>
                              <AlertDialogAction variant="destructive" disabled={createPayment.isPending} onClick={() => void handleUndoPayment(payment)}>
                                Reverse payment
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {canRecordPayment && (
              <div className="mt-auto space-y-2">
                <div className={`grid gap-2 ${displayedDueAmount <= 0 && unservedItemCount > 0 && canForceComplete && isOnline ? "grid-cols-2" : "grid-cols-1"}`}>
                <Button
                  className="w-full"
                  size="sm"
                  onClick={() => handleCompleteSale()}
                  disabled={displayedDueAmount > 0 || updateStatus.isPending || updateStatusOverride.isPending || !isOnline}
                  title={unservedItemCount > 0 ? `Complete sale; ${unservedItemCount} unserved item${unservedItemCount === 1 ? "" : "s"} will auto-serve` : undefined}
                >
                  {!isOnline ? (
                    "Offline"
                  ) : displayedDueAmount > 0 ? (
                    `Due ${formatRs(displayedDueAmount)}`
                  ) : unservedItemCount > 0 ? (
                    "Complete sale"
                  ) : (
                    <>
                      <CheckCircle2Icon />
                      Complete sale
                    </>
                  )}
                </Button>

                {displayedDueAmount <= 0 && unservedItemCount > 0 && canForceComplete && isOnline && (
                  <AlertDialog>
                    <AlertDialogTrigger
                      render={
                        <Button className="w-full" size="sm" variant="outline" disabled={updateStatus.isPending}>
                          Void {unservedItemCount} item{unservedItemCount === 1 ? "" : "s"}
                        </Button>
                      }
                    />
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Void unserved items and complete?</AlertDialogTitle>
                        <AlertDialogDescription>
                          <span>{unservedItemCount} unserved item{unservedItemCount === 1 ? "" : "s"} will be removed from the bill:</span>
                          <ul className="my-2 list-disc space-y-1 pl-5">
                            {itemsToVoid.map((item) => {
                              const name = item.foodName || foodName(item.foodId)
                              const variant = item.variantName ?? variantName(item.foodVariantId)
                              return (
                                <li key={item.id}>
                                  {item.quantity}x {name}{variant && variant !== name ? ` - ${variant}` : ""}
                                  <span className="ml-1 text-muted-foreground">({formatRs(item.totalAmount)})</span>
                                </li>
                              )
                            })}
                          </ul>
                          <span className="font-semibold text-foreground">New total: {formatRs(totalAfterVoid)}</span>
                          <span className="mt-2 block">Reserved stock will be released. This cannot be undone.</span>
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction variant="destructive" onClick={handleForceCompleteSale}>
                          Void and complete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
                </div>
                <ClosedHoursOverrideButton closed={operatingHours?.enabled === true && operatingHours.isOpen === false} label="complete sale" onConfirm={() => handleCompleteSale(true)} />
              </div>
            )}
          </div>
            </div>
        </>
      )}
    </div>
  )
}

function CartItemRow({
  orderId,
  item,
  foodName,
  variantName,
  canCancelAfterServed,
  compact,
}: {
  orderId: number
  item: OrderItem
  foodName: string
  variantName: string | null
  canCancelAfterServed: boolean
  compact: boolean
}) {
  const updateItem = useUpdateOrderItem(orderId, item.id)
  const removeItem = useRemoveOrderItem(orderId)
  const [note, setNote] = useState(item.note ?? "")
  const [removeConfirmOpen, setRemoveConfirmOpen] = useState(false)

  async function handleQuantity(delta: number) {
    const quantity = Math.max(1, item.quantity + delta)
    try {
      await updateItem.mutateAsync({ quantity })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update quantity")
    }
  }

  async function handleNoteBlur() {
    if (note === (item.note ?? "")) return
    try {
      await updateItem.mutateAsync({ note })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save note")
    }
  }

  async function handleRemove() {
    try {
      await removeItem.mutateAsync(item.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove item")
    }
  }

  const isServed = item.status === "served"

  return (
    <div className={`rounded-lg border border-input ${compact ? "space-y-1 p-1.5" : "space-y-2 p-2.5"}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-medium">
              {foodName}
              {variantName && variantName !== foodName ? ` — ${variantName}` : ""}
            </p>
            {item.status === "stock_reserved" && item.isHeld ? (
              <Badge variant="outline" className="border-amber-500/50 text-xs text-amber-700 dark:text-amber-400">
                Held
              </Badge>
            ) : item.status !== "stock_reserved" ? (
              <Badge variant="secondary" className="text-xs">
                {ITEM_STATUS_LABELS[item.status] ?? item.status}
              </Badge>
            ) : null}
            {item.packagingType === "takeaway" && (
              <Badge variant="outline" className="border-sky-500/50 text-xs text-sky-700 dark:text-sky-400">
                Takeaway
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {formatRs(item.unitPrice)} each &middot; total {formatRs(item.totalAmount)}
          </p>
        </div>
        {item.status === "stock_reserved" && (
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={updateItem.isPending}
            onClick={() =>
              updateItem.mutateAsync({ isHeld: !item.isHeld }).catch((error) => {
                toast.error(error instanceof Error ? error.message : "Failed to update item")
              })
            }
            aria-label={item.isHeld ? "Fire this item now" : "Hold this item"}
            title={item.isHeld ? "Fire now (send to kitchen)" : "Hold (don't send yet)"}
          >
            {item.isHeld ? <PlayIcon className="text-emerald-500" /> : <PauseIcon className="text-amber-500" />}
          </Button>
        )}
        {(!isServed || canCancelAfterServed) && (
          <Button variant="ghost" size="icon-sm" onClick={() => setRemoveConfirmOpen(true)} aria-label="Remove item">
            <XIcon />
          </Button>
        )}
      </div>

      {isServed ? (
        item.note && (
          <p className="text-xs text-muted-foreground">
            Qty {item.quantity} &middot; {item.note}
          </p>
        )
      ) : (
        <>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon-xs" onClick={() => handleQuantity(-1)} aria-label="Decrease quantity">
              <MinusIcon />
            </Button>
            <span className="w-6 text-center text-sm">{item.quantity}</span>
            <Button variant="outline" size="icon-xs" onClick={() => handleQuantity(1)} aria-label="Increase quantity">
              <PlusIcon />
            </Button>
          </div>

          {item.status === "stock_reserved" && (
            <div className="flex overflow-hidden rounded-md border border-input w-fit">
              <button
                type="button"
                disabled={updateItem.isPending}
                onClick={() =>
                  updateItem.mutateAsync({ packagingType: "plating" }).catch((error) => {
                    toast.error(error instanceof Error ? error.message : "Failed to update item")
                  })
                }
                className={`px-2 py-1 text-xs ${
                  item.packagingType === "plating" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                Plating
              </button>
              <button
                type="button"
                disabled={updateItem.isPending}
                onClick={() =>
                  updateItem.mutateAsync({ packagingType: "takeaway" }).catch((error) => {
                    toast.error(error instanceof Error ? error.message : "Failed to update item")
                  })
                }
                className={`px-2 py-1 text-xs ${
                  item.packagingType === "takeaway" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                Takeaway
              </button>
            </div>
          )}

          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={handleNoteBlur}
            placeholder="Special instructions..."
            className={compact ? "h-8 text-xs" : "text-xs"}
          />
        </>
      )}
      <AlertDialog open={removeConfirmOpen} onOpenChange={setRemoveConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {foodName}?</AlertDialogTitle>
            <AlertDialogDescription>This order item will be removed from the order.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep item</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={removeItem.isPending} onClick={() => void handleRemove()}>
              Remove item
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** "HH:MM" in the viewer's local time — matches the kitchen page's clock formatting. */
function formatOrderedAt(createdAt: string): string {
  return new Date(createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
}

/**
 * One order_item row, its own line — never combined with a repeat of the
 * same food, so quantity/note/remove always act on exactly the line shown.
 */
function SentItemRow({
  orderId,
  item,
  foodName,
  variantName,
  canCancelAfterServed,
  compact,
}: {
  orderId: number
  item: OrderItem
  foodName: string
  variantName: string | null
  canCancelAfterServed: boolean
  compact: boolean
}) {
  const updateItem = useUpdateOrderItem(orderId, item.id)
  const removeItem = useRemoveOrderItem(orderId)
  const [note, setNote] = useState(item.note ?? "")
  const [removeConfirmOpen, setRemoveConfirmOpen] = useState(false)

  async function handleQuantity(delta: number) {
    const quantity = Math.max(1, item.quantity + delta)
    try {
      await updateItem.mutateAsync({ quantity })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update quantity")
    }
  }

  async function handleNoteBlur() {
    if (note === (item.note ?? "")) return
    try {
      await updateItem.mutateAsync({ note })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save note")
    }
  }

  async function handleRemove() {
    try {
      await removeItem.mutateAsync(item.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove item")
    }
  }

  const isServed = item.status === "served"

  return (
    <div className={`rounded-lg border border-input ${compact ? "space-y-1 p-1.5" : "space-y-2 p-2.5"}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-medium">
              {foodName}
              {variantName && variantName !== foodName ? ` — ${variantName}` : ""}
            </p>
            <Badge variant="secondary" className="text-xs">
              {ITEM_STATUS_LABELS[item.status] ?? item.status}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {formatRs(item.unitPrice)} each &middot; total {formatRs(item.totalAmount)}
          </p>
          {!compact && <p className="text-xs text-muted-foreground">Ordered by {item.createdByName} &middot; ordered at {formatOrderedAt(item.createdAt)}</p>}
        </div>
        {(!isServed || canCancelAfterServed) && (
          <Button variant="ghost" size="icon-sm" onClick={() => setRemoveConfirmOpen(true)} aria-label="Remove item">
            <XIcon />
          </Button>
        )}
      </div>

      {isServed ? (
        item.note && (
          <p className="text-xs text-muted-foreground">
            Qty {item.quantity} &middot; {item.note}
          </p>
        )
      ) : (
        <>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon-xs" onClick={() => handleQuantity(-1)} aria-label="Decrease quantity">
              <MinusIcon />
            </Button>
            <span className="w-6 text-center text-sm">{item.quantity}</span>
            <Button variant="outline" size="icon-xs" onClick={() => handleQuantity(1)} aria-label="Increase quantity">
              <PlusIcon />
            </Button>
          </div>

          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={handleNoteBlur}
            placeholder="Special instructions..."
            className={compact ? "h-8 text-xs" : "text-xs"}
          />
        </>
      )}
      <AlertDialog open={removeConfirmOpen} onOpenChange={setRemoveConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {foodName}?</AlertDialogTitle>
            <AlertDialogDescription>This order item will be cancelled and removed from the order.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep item</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={removeItem.isPending} onClick={() => void handleRemove()}>
              Cancel item
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/**
 * Read-only counterpart to SentItemRow for a waiter tracking a table's whole
 * visit — once an item is in the kitchen pipeline it's edited from the
 * KDS/tickets screens, not from here. Same one-line-per-order_item shape as
 * the editable view, just without the quantity/note/remove controls.
 */
function ReadOnlySentItemRow({
  item,
  foodName,
  variantName,
  compact,
}: {
  item: OrderItem
  foodName: string
  variantName: string | null
  compact: boolean
}) {
  return (
    <div className={`rounded-lg border border-input ${compact ? "space-y-0.5 p-1.5" : "space-y-1 p-2.5"}`}>
      <div className="flex items-center gap-1.5">
        <p className="text-sm font-medium">
          {foodName}
          {variantName && variantName !== foodName ? ` — ${variantName}` : ""}
        </p>
        <Badge variant="secondary" className="text-xs">
          {ITEM_STATUS_LABELS[item.status] ?? item.status}
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground">
            Qty {item.quantity} &middot; {formatRs(item.unitPrice)} each
        {item.note ? ` · ${item.note}` : ""}
      </p>
      {!compact && <p className="text-xs text-muted-foreground">Ordered by {item.createdByName} &middot; ordered at {formatOrderedAt(item.createdAt)}</p>}
    </div>
  )
}

/** Not-yet-placed item — every edit here is local state, nothing hits the network until "Place order". */
function LocalCartItemRow({
  item,
  availableQuantity,
  quantityInCart,
  compact,
}: {
  item: LocalCartItem
  availableQuantity: number | null
  quantityInCart: number
  compact: boolean
}) {
  const localCart = useLocalCartContext()

  return (
    <div className={`rounded-lg border border-dashed border-input ${compact ? "space-y-1 p-1.5" : "space-y-2 p-2.5"}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-medium">
              {item.foodName}
              {item.variantName && item.variantName !== item.foodName ? ` — ${item.variantName}` : ""}
            </p>
            <Badge variant="outline" className="text-xs">
              Not sent
            </Badge>
            {availableQuantity != null && quantityInCart >= availableQuantity && (
              <Badge variant="destructive" className="text-xs">
                {availableQuantity === 0 ? "out of stock" : "stock limit reached"}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {formatRs(item.unitPrice)} each &middot; total {formatRs(item.unitPrice * item.quantity)}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => localCart.removeItem(item.localId)}
          aria-label="Remove item"
        >
          <XIcon />
        </Button>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="icon-xs"
          onClick={() => localCart.updateQuantity(item.localId, item.quantity - 1)}
          aria-label="Decrease quantity"
        >
          <MinusIcon />
        </Button>
        <span className="w-6 text-center text-sm">{item.quantity}</span>
        <Button
          variant="outline"
          size="icon-xs"
          disabled={availableQuantity != null && quantityInCart >= availableQuantity}
          onClick={() => localCart.updateQuantity(item.localId, item.quantity + 1)}
          aria-label="Increase quantity"
        >
          <PlusIcon />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex overflow-hidden rounded-md border border-input">
          <button
            type="button"
            onClick={() => localCart.updatePackagingType(item.localId, "plating")}
            className={`px-2 py-1 text-xs ${
              item.packagingType === "plating" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
            }`}
          >
            Plating
          </button>
          <button
            type="button"
            onClick={() => localCart.updatePackagingType(item.localId, "takeaway")}
            className={`px-2 py-1 text-xs ${
              item.packagingType === "takeaway" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
            }`}
          >
            Takeaway
          </button>
        </div>
        {item.quantity > 1 && (
          <button
            type="button"
            onClick={() => localCart.splitPackaging(item.localId, Math.floor(item.quantity / 2))}
            className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
            title={`Split into ${Math.floor(item.quantity / 2)} ${
              item.packagingType === "takeaway" ? "plating" : "takeaway"
            } + ${item.quantity - Math.floor(item.quantity / 2)} ${item.packagingType}`}
          >
            Split half/half
          </button>
        )}
      </div>

      <Input
        value={item.note}
        onChange={(e) => localCart.updateNote(item.localId, e.target.value)}
        placeholder="Special instructions..."
        className="text-xs"
      />
    </div>
  )
}
