"use client"

import { useState } from "react"
import Link from "next/link"
import { ChevronRightIcon } from "lucide-react"
import { toast } from "sonner"

import { StatusBadge } from "@rms/ui/status-badge"
import { Button } from "@rms/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@rms/ui/card"
import { Input } from "@rms/ui/input"
import { PaymentMethodPicker } from "@rms/ui/payment-method-picker"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rms/ui/select"
import { DetailPageSkeleton, NotFoundCard } from "@rms/ui/skeletons"
import { useDelayedLoading } from "@rms/ui/use-delayed-loading"
import { useCreateOrderPayment, useOrderPayments } from "@rms/api-client/hooks/use-order-payments"
import { OrderDiscountForm } from "@rms/ui/order-discount-form"
import { BillReceiptDialog } from "@rms/ui/bill-receipt-dialog"
import { useOrder, useOrderItems, useIssueInvoice, type Order, type OrderItem } from "@rms/api-client/hooks/use-orders"
import { tableSessionName, useTableSession } from "@rms/api-client/hooks/use-table-sessions"
import { useCustomer, useCustomers } from "@rms/api-client/hooks/use-customers"
import { useCurrentUser } from "@rms/auth/current-user-context"
import { ORDER_PAYMENT_METHODS } from "@rms/validators/orders"
import { calculatePaymentTotals } from "@rms/validators/payment-totals"

function Breadcrumb({ orderNumber, basePath }: { orderNumber: string; basePath: string }) {
  return (
    <div className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
      <Link href={basePath || "/"} className="hover:text-foreground">
        Home
      </Link>
      <ChevronRightIcon className="size-3.5" />
      <Link href={`${basePath}/orders`} className="hover:text-foreground">
        Orders
      </Link>
      <ChevronRightIcon className="size-3.5" />
      <span className="text-primary">{orderNumber}</span>
    </div>
  )
}

const money = (value: number) => `Rs. ${Number(value || 0).toFixed(2)}`
const dateTime = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })

/**
 * Order detail with bill, payment, and contextual information (customer, table session).
 * Shared between (operational)/orders/[id] (desktop sidebar shell) and
 * staff/orders/[id] (mobile shell) — basePath keeps every internal link
 * (breadcrumb, receipt) inside whichever shell rendered it instead of
 * always bouncing into the desktop one.
 */
export function OrderDetail({
  orderId,
  basePath = "",
  isReadOnly = false,
  trackingOnly = false,
}: {
  orderId: number
  basePath?: string
  isReadOnly?: boolean
  trackingOnly?: boolean
}) {
  const { data: order, isLoading } = useOrder(orderId)
  const showSkeleton = useDelayedLoading(isLoading)
  const { data: session } = useTableSession(order?.tableSessionId ?? 0)
  const { data: customer } = useCustomer(order?.customerId ?? 0)
  const issueInvoice = useIssueInvoice(orderId)
  // Cashiers can record payments from this read-only staff view too — every
  // other staff-shell role (waiter, bartender, cook, host) stays view-only
  // here and settles bills through the POS checkout flow instead.
  // Gate on the actual backend permission (order-payments.manage), not the
  // literal "cashier" position slug — slugs are free-text and admin-defined.
  const { permissions } = useCurrentUser()
  const isCashier = permissions.includes("order-payments.manage")
  const canRecordPayment = !isReadOnly || isCashier

  if (showSkeleton) return <DetailPageSkeleton fields={6} />
  if (!isLoading && !order) return <NotFoundCard resource="Order" />
  if (!order) return null

  if (trackingOnly) {
    return (
      <div className="space-y-4">
        <Breadcrumb orderNumber={order.orderNumber} basePath={basePath} />
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold">Order tracking</h1>
            <p className="text-sm text-muted-foreground">
              {order.orderNumber}
              {order.orderedByName && <> &middot; Ordered by {order.orderedByName}</>}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={order.status} />
            <StatusBadge status={order.paymentStatus} />
          </div>
        </div>
        {(session || customer) && <ContextDetailsCards session={session} customer={customer} />}
        <div className="mx-auto max-w-5xl">
          <OrderItemTrackingCard orderId={orderId} />
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <Breadcrumb orderNumber={order.orderNumber} basePath={basePath} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">{order.orderNumber}</h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span className="font-medium capitalize text-foreground">
              {order.orderType === "table" ? (order.tableName ? `Table ${order.tableName}` : "Dine-in") : order.orderType === "grab_and_go" ? "Takeaway" : order.orderType.replace(/_/g, " ")}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{order.orderSource === "pos" ? "POS" : order.orderSource}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={order.createdAt}>{dateTime(order.createdAt)}</time>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={order.status} />
          <BillReceiptDialog orderId={orderId} trigger={<Button variant="outline" size="sm">POS Bill</Button>} />
          {order.invoiceNumber ? (
            <Button variant="outline" size="sm" render={<Link href={`${basePath}/invoices/${orderId}`} />}>
              View Invoice
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={issueInvoice.isPending}
              onClick={() => {
                issueInvoice.mutate(undefined, {
                  onSuccess: () => toast.success("Invoice generated successfully"),
                  onError: (error) => toast.error(`Failed to generate invoice: ${error.message}`),
                })
              }}
            >
              {issueInvoice.isPending ? "Generating..." : "Issue Invoice"}
            </Button>
          )}
        </div>
      </div>

      <div className="grid w-full items-stretch gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,13fr)_minmax(280px,7fr)]">
        <section aria-label="Order details" className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card/30 p-4 sm:p-5 lg:h-full">
          <OrderItemTrackingCard orderId={orderId} />
          {order.note && <Card><CardHeader><CardTitle className="text-sm">Notes</CardTitle></CardHeader><CardContent className="text-sm">{order.note}</CardContent></Card>}
        </section>
        <section aria-label="Payment and customer details" className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card/30 p-4 sm:p-5 lg:h-full">
          <PaymentSummaryCard orderId={orderId} order={order} canRecordPayment={canRecordPayment} />
          <OrderInfoCard order={order} session={session} guestName={customer?.name ?? order.customerName ?? "Walk-in customer"} />
        </section>
      </div>
    </div>
  )
}

function ContextDetailsCards({
  session,
  customer,
}: {
  session: ReturnType<typeof useTableSession>["data"] | undefined
  customer: ReturnType<typeof useCustomer>["data"] | undefined
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {session && customer &&  (
        <Card>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-1">
            <div>
              <CardHeader>
                <CardTitle className="text-sm mb-2">Customer Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>
                  <span className="text-muted-foreground">Name:</span> {customer.name}
                </p>
                {customer.phone && (
                  <p>
                    <span className="text-muted-foreground">Phone:</span> {customer.phone}
                  </p>
                )}
                {customer.email && (
                  <p>
                    <span className="text-muted-foreground">Email:</span> {customer.email}
                  </p>
                )}
              </CardContent>
            </div>
            <div>
              <CardHeader>
                <CardTitle className="text-sm mb-2">Table Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>
                  <span className="text-muted-foreground">Table:</span>{" "}
                  {session.diningTableName ?? "Table"}
                </p>
                <p>
                  <span className="text-muted-foreground">Guests:</span> {session.guestCount}
                </p>
                <p>
                  <span className="text-muted-foreground">Session:</span> {tableSessionName(session)}
                </p>
              </CardContent>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}

/**
 * Per-item kitchen status (sent to kitchen / preparing / ready / served /
 * cancelled) — the bill/receipt below only ever shows price lines, never
 * where an item actually is in the kitchen workflow, so this is the one
 * place on the order page a waiter/cashier can see that at a glance.
 */
function OrderItemTrackingCard({ orderId }: { orderId: number }) {
  const { data: items, isLoading } = useOrderItems(orderId)

  return (
    <Card className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
      <CardHeader>
        <CardTitle className="text-base">Order items</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {isLoading && <p className="text-sm text-muted-foreground">Loading items…</p>}
        {!isLoading && (items?.data.length ?? 0) === 0 && (
          <p className="text-sm text-muted-foreground">No items on this order yet.</p>
        )}
        {items?.data.map((item: OrderItem) => {
          const statusLabel: Record<string, string> = {
            stock_reserved: "Added",
            sent_to_kitchen: "Sent to kitchen",
            preparing: "Preparing",
            ready: "Ready",
            served: "Served",
            cancelled: "Cancelled",
          }
          const statusAt = item.status === "stock_reserved" ? item.createdAt : item.updatedAt
          return (
            <div key={item.id} className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background/40 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {item.quantity} &times; {item.foodName ?? `Item #${item.foodId}`}
                  {item.variantName && item.variantName.toLocaleLowerCase() !== (item.foodName ?? "").toLocaleLowerCase() ? ` — ${item.variantName}` : ""}
                </p>
                <p className="mt-1 text-xs text-muted-foreground"><span>Unit price {money(item.unitPrice)}</span><span className="px-2">·</span><span>Line total <span className="font-medium text-foreground">{money(item.totalAmount)}</span></span></p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Added by {item.createdByName} · {dateTime(item.createdAt)}
                </p>
                {item.isHeld && <p className="mt-1 text-xs font-medium text-amber-600">On hold · not sent to kitchen</p>}
                {item.note && <p className="mt-1 text-xs text-muted-foreground">Kitchen note: {item.note}</p>}
              </div>
              <div className="shrink-0 text-right">
                <StatusBadge status={item.status} />
                <p className="mt-1 text-[11px] text-muted-foreground">{statusLabel[item.status] ?? item.status} at {dateTime(statusAt)}</p>
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

function OrderInfoCard({ order, session, guestName }: { order: Order; session: ReturnType<typeof useTableSession>["data"] | undefined; guestName: string }) {
  const sessionStart = session ? new Date(session.startedAt ?? session.createdAt).getTime() : null
  const sessionEnd = session ? new Date(session.endedAt ?? Date.now()).getTime() : null
  const guestStayed = sessionStart !== null && sessionEnd !== null
    ? Math.max(0, Math.round((sessionEnd - sessionStart) / 60000))
    : null
  return <section aria-label="Guest info" className="flex flex-col gap-1 rounded-lg border border-border px-3.5 py-2.5 text-sm leading-5"><span className="font-semibold">Guest info</span><p className="text-[13px] font-medium leading-4">{guestName}</p><div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs">{session && <p><span className="text-muted-foreground">Guests </span><span className="font-medium">{session.guestCount}</span></p>}{order.billedByName && <p><span className="text-muted-foreground">Cashier </span><span className="font-medium">{order.billedByName}</span></p>}{guestStayed !== null && <p><span className="text-muted-foreground">Guest stayed </span><span className="font-medium">{guestStayed} min</span></p>}</div></section>
}

function PaymentSummaryCard({
  orderId,
  order,
  canRecordPayment,
}: {
  orderId: number
  order: Order
  canRecordPayment: boolean
}) {
  const createPayment = useCreateOrderPayment(orderId)
  const { data: payments } = useOrderPayments(orderId)
  const { permissions } = useCurrentUser()
  const canRefund = permissions.includes("order-payments.refund")

  const [method, setMethod] = useState<(typeof ORDER_PAYMENT_METHODS)[number]>("cash")
  const [amount, setAmount] = useState(0)
  const [refundNote, setRefundNote] = useState("")
  const [formMode, setFormMode] = useState<"none" | "payment" | "refund">("none")
  const [creditCustomerId, setCreditCustomerId] = useState<number | undefined>(undefined)
  const { data: customers, isLoading: customersLoading } = useCustomers({ limit: 50 })
  const paymentTotals = payments ? calculatePaymentTotals(order.grandTotal, payments.data) : null
  const paidAmount = paymentTotals?.paidAmount ?? order.paidAmount
  const dueAmount = paymentTotals?.dueAmount ?? order.dueAmount
  // Re-seeds the amount field to the current due whenever it changes (e.g.
  // after a payment lands), without needing an effect.
  const [seededDue, setSeededDue] = useState<number | null>(null)
  if (dueAmount !== seededDue) {
    setSeededDue(dueAmount)
    setAmount(dueAmount)
  }

  // Completed orders are locked for edits and new payments, but a refund is
  // still a legitimate special case after the fact (e.g. a guest complaint
  // discovered later) — so only Add Payment/discount editing are gated on
  // this, not the Refund action itself.
  const isLocked = order.status === "completed"

  async function handleSubmitPayment() {
    if (amount <= 0) return
    if (formMode === "payment" && method === "credit" && !creditCustomerId) {
      toast.error("Select a customer to charge this to their tab")
      return
    }
    if (formMode === "refund" && !refundNote.trim()) {
      toast.error("Describe the reason for this refund")
      return
    }
    try {
      await createPayment.mutateAsync({
        type: formMode === "refund" ? "refund" : "payment",
        method,
        amount,
        customerId: method === "credit" ? creditCustomerId : undefined,
        note: formMode === "refund" ? refundNote.trim() : undefined,
      })
      toast.success(formMode === "refund" ? "Refund recorded" : "Payment recorded")
      setFormMode("none")
      setRefundNote("")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to record payment")
    }
  }

  return (
    <Card className="lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
      <CardHeader className="flex-row w-full items-center">
        <div className=" w-full flex items-center justify-between ">
          <StatusBadge status={order.paymentStatus} />
        {((paidAmount > 0 && canRefund) || !isLocked) && (
          <div className="flex items-center justify-end gap-2">
            {paidAmount > 0 && canRefund && (
              <Button
                size="sm"
                variant="outline"
                className="bg-red-600 border-red-600 text-white hover:bg-red-700"
                onClick={() => {
                  setFormMode("refund")
                  setAmount(paidAmount)
                  setRefundNote("")
                  if (method === "credit") setMethod("cash")
                }}
              >
                Refund
              </Button>
            )}
            {!isLocked && dueAmount > 0 && (
              <Button
                size="sm"
                onClick={() => {
                  setFormMode("payment")
                  setAmount(dueAmount)
                }}
              >
                Add Payment
              </Button>
            )}
          </div>
        )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col space-y-4 lg:min-h-0 lg:flex-1">
        {!isLocked && canRecordPayment && (
          <div className="space-y-2 border-b border-input  py-4">
            <OrderDiscountForm orderId={orderId} />
          </div>
        )}

        {formMode !== "none" && canRecordPayment && (
          <div className="space-y-2">
            <p className="text-sm font-medium capitalize">{formMode}</p>
            <PaymentMethodPicker
              value={method}
              onChange={setMethod}
              // Credit is a customer's tab, not a refundable-from method — there's
              // no original credit charge to unambiguously reverse from here.
              exclude={formMode === "refund" ? ["credit"] : undefined}
            />
            <div className="space-y-1">
              <p className="text-sm font-medium">Amount</p>
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
            </div>
            {formMode === "refund" && (
              <div className="space-y-1">
                <p className="text-sm font-medium">Reason for refund</p>
                <Input
                  value={refundNote}
                  onChange={(e) => setRefundNote(e.target.value)}
                  placeholder="e.g. Guest complaint — food quality"
                />
              </div>
            )}
            {formMode === "payment" && method === "credit" && (
              <Select
                value={creditCustomerId ? String(creditCustomerId) : ""}
                onValueChange={(value) => setCreditCustomerId(value ? Number(value) : undefined)}
              >
                <SelectTrigger className="w-full" disabled={customersLoading}>
                  <SelectValue placeholder={customersLoading ? "Loading…" : "Charge to customer's tab"} />
                </SelectTrigger>
                <SelectContent>
                  {customers?.data.map((customer) => (
                    <SelectItem key={customer.id} value={String(customer.id)}>
                      {customer.name}
                      {customer.phone ? ` (${customer.phone})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <div className="flex gap-2">
              <Button
                className="flex-1"
                variant={formMode === "refund" ? "destructive" : "default"}
                onClick={handleSubmitPayment}
                disabled={
                  createPayment.isPending ||
                  amount <= 0 ||
                  (formMode === "payment" && method === "credit" && !creditCustomerId) ||
                  (formMode === "refund" && !refundNote.trim())
                }
              >
                {createPayment.isPending ? "Saving..." : formMode === "refund" ? "Record refund" : "Record payment"}
              </Button>
              <Button variant="outline" onClick={() => setFormMode("none")}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        
        {payments && payments.data.length > 0 && (
          <div aria-label="Payment history" className="min-h-20 space-y-2 overflow-y-auto overscroll-contain border-b border-t border-input py-4 pr-2 lg:max-h-none lg:min-h-0 lg:flex-1">
            {payments.data.map((payment) => (
              <div key={payment.id} className="grid grid-cols-[1fr_auto] gap-x-3 border-b border-input/60 pb-2 text-sm last:border-b-0 last:pb-0">
                <span className="text-muted-foreground capitalize">{payment.type} &middot; {payment.method}</span>
                <span className={payment.type === "refund" ? "text-destructive" : ""}>{money(payment.amount)}</span>
                <span className="col-span-2 text-xs text-muted-foreground">{payment.paidAt ? dateTime(payment.paidAt) : dateTime(payment.createdAt)}{payment.receivedBy ? ` · Received by #${payment.receivedBy}` : ""}{payment.transactionReference ? ` · Ref ${payment.transactionReference}` : ""}</span>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
          <span className="text-muted-foreground">Subtotal</span>
          <span className="text-right tabular-nums">{money(order.subtotal)}</span>
          <span className="text-muted-foreground">Discount</span>
          <span className="text-right tabular-nums">{money(order.discountAmount)}</span>
          {order.serviceChargeAmount > 0 && <><span className="text-muted-foreground">Service charge</span><span className="text-right tabular-nums">{money(order.serviceChargeAmount)}</span></>}
          {order.taxAmount > 0 && <><span className="text-muted-foreground">VAT / tax</span><span className="text-right tabular-nums">{money(order.taxAmount)}</span></>}
          <span className="border-t border-input pt-2 font-semibold">Grand total</span>
          <span className="border-t border-input pt-2 text-right font-semibold tabular-nums">{money(order.grandTotal)}</span>
          <span className="text-muted-foreground">Paid</span>
          <span className="text-right text-emerald-500 tabular-nums">{money(paidAmount)}</span>
          <span className="font-medium">Due</span>
          <span className={`text-right font-medium tabular-nums ${dueAmount > 0 ? "text-destructive" : "text-emerald-600"}`}>{money(dueAmount)}</span>
          {order.refundedAmount > 0 && <><span className="text-muted-foreground">Refunded</span><span className="text-right tabular-nums">{money(order.refundedAmount)}</span></>}
        </div>
      </CardContent>
    </Card>
  )
}
