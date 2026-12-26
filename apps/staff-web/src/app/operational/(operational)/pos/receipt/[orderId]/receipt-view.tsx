"use client"

import Link from "next/link"
import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react"
import { Button } from "@rms/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@rms/ui/card"
import { StatusBadge } from "@rms/ui/status-badge"
import { BillReceipt } from "@rms/ui/bill-receipt"
import { ReceiptPrintButton } from "@rms/ui/receipt-print"
import { NotFoundCard, TextSkeleton } from "@rms/ui/skeletons"
import { useOrder } from "@rms/api-client/hooks/use-orders"

export function ReceiptView({ orderId, basePath = "/operational" }: { orderId: number; basePath?: string }) {
  const { data: order, isLoading } = useOrder(orderId)

  if (isLoading)
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4">
        <div className="no-print flex items-center justify-between gap-3">
          <div className="h-9 w-28 animate-pulse rounded-md bg-muted" />
          <TextSkeleton lines={1} lastLineWidth="w-24" className="w-24" />
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(320px,440px)_minmax(0,1fr)]">
          <div className="rounded-lg border p-6"><TextSkeleton lines={12} /></div>
          <div className="rounded-lg border p-6"><TextSkeleton lines={8} /></div>
        </div>
      </div>
    )

  if (!order) return <NotFoundCard resource="Receipt" />

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <nav aria-label="Breadcrumb" className="no-print text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li><Link className="hover:text-foreground" href={basePath}>Home</Link></li>
          <li className="flex items-center gap-1.5"><ChevronRightIcon aria-hidden="true" className="size-3.5" /><Link className="hover:text-foreground" href={`${basePath}/orders`}>Orders</Link></li>
          <li className="flex min-w-0 items-center gap-1.5"><ChevronRightIcon aria-hidden="true" className="size-3.5 shrink-0" /><Link className="truncate hover:text-foreground" href={`${basePath}/orders/${orderId}`}>{order.orderNumber}</Link></li>
          <li className="flex items-center gap-1.5"><ChevronRightIcon aria-hidden="true" className="size-3.5" /><span aria-current="page" className="text-primary">POS bill</span></li>
        </ol>
      </nav>

      <div className="no-print flex items-center justify-between gap-3">
        <Button variant="outline" size="sm" render={<Link href={`${basePath}/orders/${orderId}`} />}>
          <ArrowLeftIcon />Back to order
        </Button>
        <ReceiptPrintButton orderId={orderId} />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(320px,440px)_minmax(0,1fr)]">
        <div className="rounded-lg border border-input bg-card p-4 sm:p-6">
          <div className="mx-auto w-full max-w-[360px]">
            <BillReceipt orderId={orderId} />
          </div>
        </div>
        <Card className="no-print">
          <CardHeader><CardTitle>Order summary</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{order.orderNumber}</p>
                <p className="mt-1 text-sm text-muted-foreground">{order.tableName ? `Table ${order.tableName}` : order.orderType.replace(/_/g, " ")} · {new Date(order.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</p>
                {order.customerName && <p className="mt-1 text-sm text-muted-foreground">{order.customerName}</p>}
              </div>
              <div className="flex gap-2"><StatusBadge status={order.status} /><StatusBadge status={order.paymentStatus} /></div>
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 border-t pt-4 text-sm">
              <dt className="text-muted-foreground">Subtotal</dt><dd className="text-right tabular-nums">{money(order.subtotal)}</dd>
              {order.discountAmount > 0 && <><dt className="text-muted-foreground">Discount</dt><dd className="text-right tabular-nums">−{money(order.discountAmount)}</dd></>}
              {order.serviceChargeAmount > 0 && <><dt className="text-muted-foreground">Service charge</dt><dd className="text-right tabular-nums">{money(order.serviceChargeAmount)}</dd></>}
              {order.taxAmount > 0 && <><dt className="text-muted-foreground">Tax</dt><dd className="text-right tabular-nums">{money(order.taxAmount)}</dd></>}
              <dt className="border-t pt-3 font-semibold">Grand total</dt><dd className="border-t pt-3 text-right font-semibold tabular-nums">{money(order.grandTotal)}</dd>
              <dt className="text-muted-foreground">Paid</dt><dd className="text-right tabular-nums">{money(order.paidAmount)}</dd>
              <dt className="font-medium">Due</dt><dd className={`text-right font-medium tabular-nums ${order.dueAmount > 0 ? "text-destructive" : ""}`}>{money(order.dueAmount)}</dd>
              {order.refundedAmount > 0 && <><dt className="text-muted-foreground">Refunded</dt><dd className="text-right tabular-nums">{money(order.refundedAmount)}</dd></>}
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function money(value: number) {
  return `Rs. ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

