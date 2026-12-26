"use client"

import type { ReactElement } from "react"
import { useState } from "react"
import { PrinterIcon } from "lucide-react"

import { BillReceipt } from "./bill-receipt"
import { Button } from "./button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "./dialog"
import { ReceiptPaperSizePicker, ReceiptPrintButton, useReceiptPaperSize } from "./receipt-print"
import { Switch } from "./switch"
import { useOrder } from "@rms/api-client/hooks/use-orders"
import { useOutlet } from "@rms/api-client/hooks/use-outlets"

/**
 * The "View / print bill" trigger plus the receipt itself, opened in a
 * modal instead of navigating to the standalone receipt page — used
 * wherever staff need to glance at or print a bill without leaving the
 * checkout flow they're in (POS cart, checkout panel, table checkout).
 */
export function BillReceiptDialog({
  orderId,
  trigger,
}: {
  orderId: number
  /** Override the default "View / print bill" button — e.g. an icon-only trigger for a tight row. */
  trigger?: ReactElement
}) {
  const [showPaymentQr, setShowPaymentQr] = useState(true)
  const paperSize = useReceiptPaperSize()
  const { data: order } = useOrder(orderId)
  const { data: outlet } = useOutlet(order?.outletId ?? 0)

  return (
    <Dialog disablePointerDismissal>
      <DialogTrigger
        render={
          trigger ?? (
            <Button variant="outline" size="sm">
              <PrinterIcon />
              View / print bill
            </Button>
          )
        }
      />
      <DialogContent closeButtonClassName="size-11 rounded-lg bg-red-950 text-white hover:!bg-red-950 hover:!text-white" className="flex h-[85dvh] max-h-[760px] flex-col overflow-hidden sm:max-w-[500px]">
        <DialogHeader className="no-print shrink-0 flex-row items-center justify-between pr-12">
          <DialogTitle>Bill</DialogTitle>
        </DialogHeader>
        <div className="no-print flex shrink-0 flex-col items-start gap-2">
          {outlet?.bankQrCodeUrl && <label className="flex items-center gap-2 text-xs text-muted-foreground"><span>Scan to pay</span><Switch checked={showPaymentQr} onCheckedChange={setShowPaymentQr} aria-label="Include Scan to pay QR code" /></label>}
          <div className="flex w-full items-center justify-between gap-2">
            <ReceiptPaperSizePicker />
            <ReceiptPrintButton orderId={orderId} showPaymentQr={showPaymentQr} showPaperSize={false} />
          </div>
        </div>
        <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto rounded-lg border border-input p-3">
          <div className="mx-auto w-full rounded-md border border-border/60 p-3" style={{ width: paperSize === "auto" ? "100%" : `${paperSize}mm`, maxWidth: "100%" }}>
            <BillReceipt orderId={orderId} showPaymentQr={showPaymentQr} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
