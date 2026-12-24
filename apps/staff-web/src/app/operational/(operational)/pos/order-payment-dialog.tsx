"use client"

import { useState } from "react"

import { Dialog, DialogContent, DialogTitle } from "@rms/ui/dialog"
import { useOrder } from "@rms/api-client/hooks/use-orders"
import { CartPanel } from "./cart-panel"

export function OrderPaymentDialog({
  orderId,
  basePath = "/operational/pos",
  customerId,
  onCompleted,
  open,
  onOpenChange,
}: {
  orderId: number
  basePath?: string
  customerId?: number
  onCompleted?: () => void
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { data: order } = useOrder(orderId)
  const [printTicket, setPrintTicket] = useState(false)
  const cartPanel = (
    <CartPanel
      orderId={orderId}
      basePath={basePath}
      view="payment"
      initialCustomerId={customerId ?? order?.customerId ?? undefined}
      onSaleCompleted={onCompleted}
      printKitchenTicket={printTicket}
      onPrintKitchenTicketChange={setPrintTicket}
      onOpenPayment={() => {}}
    />
  )

  if (order?.status === "completed") return cartPanel

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="overflow-visible sm:max-w-5xl lg:max-w-6xl"
        showCloseButton={order?.status !== "completed"}
        closeButtonClassName="rounded-xl !border-red-950 !bg-red-950 !text-white !transition-none hover:!border-red-950 hover:!bg-red-950 hover:!text-white hover:!translate-y-0 active:!translate-y-0"
      >
        <div className={order?.status === "completed" ? "max-h-[96vh] overflow-y-auto" : "max-h-[96vh] min-h-[82vh] overflow-y-auto"}>
          <DialogTitle className="sr-only">Payment</DialogTitle>
          {cartPanel}
        </div>
      </DialogContent>
    </Dialog>
  )
}
