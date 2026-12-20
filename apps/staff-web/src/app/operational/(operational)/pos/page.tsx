"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"

import { Button } from "@rms/ui/button"
import { CardGridSkeleton } from "@rms/ui/skeletons"
import { useKitchenRealtime } from "@rms/api-client/hooks/use-kitchen-realtime"
import { useOrder } from "@rms/api-client/hooks/use-orders"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import { useDiningTables } from "@rms/api-client/hooks/use-dining-tables"
import { useOrderDeepLink } from "@/features/waiter/use-order-deep-link"
import { useStartSaleDialogState } from "@/features/waiter/use-start-sale-dialog"
import { FloorBoard } from "../floor/floor-board"
import { FloatingCart } from "./floating-cart"
import { FoodGrid } from "./food-grid"
import { LocalCartProvider } from "./local-cart-context"
import { OrderSwitcher } from "./order-switcher"
import { StartSaleDialog } from "./start-sale-dialog"

export default function PosPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const deepLinkOrderId = searchParams.get("orderId")
  const deepLinkTableId = searchParams.get("tableId")
  const startSaleKey = searchParams.get("startSaleKey")
  const { outletId } = useActiveOutlet()
  const [categoryId, setCategoryId] = useState<number | null>(null)

  const {
    activeOrderId,
    deepLinkTableOrder,
    effectiveOutletId,
    isResolvingTableDeepLink,
    preselectedTableId,
    needsOrderChooser,
    deepLinkSession,
    deepLinkTableForChooser,
    openOrdersForDeepLinkSession,
    setChooserDismissedForTableId,
  } = useOrderDeepLink({ basePath: "/operational/pos", outletId, deepLinkOrderId, deepLinkTableId })

  // A cancelled order can still be reached via a deep link (order switcher,
  // stale browser history, a notification) — treat it as gone rather than
  // rendering the live cart, which would let staff keep adding items to it.
  // deepLinkTableOrder seeds this with data already fetched while resolving
  // the table tap, skipping a redundant GET /orders/:id.
  const { data: activeOrder } = useOrder(activeOrderId ?? 0, deepLinkTableOrder)
  const isCancelledOrder = activeOrder?.status === "cancelled"

  // Same deal for a completed sale reached this way (table tapped again from
  // the floor board, deep link, or plain browser Back past the cart panel's
  // own history guard) — the table's session is closed, so bounce straight
  // back to the floor instead of resurrecting the food grid for a dead order.
  const isCompletedOrder = activeOrder?.status === "completed"
  useEffect(() => {
    if (isCompletedOrder) router.replace("/operational/pos")
  }, [isCompletedOrder, router])

  // Keep the cart's item status badges live as the kitchen advances items
  // (Sent -> Preparing -> Ready) — same KDS socket the /kitchen board uses.
  useKitchenRealtime(effectiveOutletId)

  // Tables are live operational data. They are deliberately fetched separately
  // from the IndexedDB-backed menu and are not included in that cache.
  const tables = useDiningTables(
    { outletId: effectiveOutletId ?? undefined, limit: 100 },
    { enabled: !!effectiveOutletId && !activeOrderId },
  )

  // Lazy: StartSaleDialog (and its table-sessions/customers requests) isn't
  // mounted until the button below is tapped or preselectedTableId forces it
  // open — see useStartSaleDialogState.
  const startSale = useStartSaleDialogState(preselectedTableId, startSaleKey)

  function handleStartSaleOpenChange(open: boolean) {
    startSale.onOpenChange(open)
    if (!open && searchParams.has("tableId")) {
      const nextParams = new URLSearchParams(searchParams.toString())
      nextParams.delete("tableId")
      nextParams.delete("startSaleKey")
      const query = nextParams.toString()
      const nextUrl = query ? `/operational/pos?${query}` : "/operational/pos"
      window.history.replaceState(window.history.state, "", nextUrl)
    }
    if (!open && needsOrderChooser) setChooserDismissedForTableId(Number(deepLinkTableId))
  }

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col gap-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">POS</h1>
        <div className="flex items-center gap-2">
          {effectiveOutletId && <OrderSwitcher outletId={effectiveOutletId} activeOrderId={activeOrderId} />}
          {activeOrderId ? (
            <Button variant="outline" onClick={() => router.push("/operational/pos")}>
              New sale
            </Button>
          ) : (
            effectiveOutletId &&
            !isResolvingTableDeepLink && (
              // Only needed for grab-and-go/stay/delivery, or picking a table
              // without leaving this page — starting a table sale normally
              // happens by tapping a table below.
              <Button size="lg" onClick={startSale.openDialog}>
                Start sale
              </Button>
            )
          )}
        </div>
      </div>

      {!effectiveOutletId ? (
        <p className="text-sm text-muted-foreground">Select an outlet to start.</p>
      ) : !activeOrderId ? (
        // No table/order picked yet — the floor plan doubles as the "start or
        // continue a sale" screen so there's no separate stop at /floor first.
        <div className="flex-1 overflow-y-auto">
          <FloorBoard outletId={effectiveOutletId} />
        </div>
      ) : isCancelledOrder ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <p className="text-sm font-medium">This order was cancelled</p>
          <p className="text-sm text-muted-foreground">It can no longer be edited.</p>
          <Button onClick={() => router.push("/operational/pos")}>Back to floor</Button>
        </div>
      ) : isCompletedOrder ? (
        <div className="flex flex-1 items-center justify-center">
          <CardGridSkeleton count={4} columns={2} className="w-full max-w-md" />
        </div>
      ) : (
        <LocalCartProvider orderId={activeOrderId}>
          <div className="flex flex-1 flex-col gap-3 overflow-hidden xl:flex-row">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden">
              <FoodGrid categoryId={categoryId} onCategoryChange={setCategoryId} />
            </div>
            <FloatingCart orderId={activeOrderId} />
          </div>
        </LocalCartProvider>
      )}

      {(startSale.mounted || needsOrderChooser) && effectiveOutletId && (
        <StartSaleDialog
          open={startSale.open || needsOrderChooser}
          onOpenChange={handleStartSaleOpenChange}
          outletId={effectiveOutletId}
          onSaleStarted={(orderId) => { startSale.onOpenChange(false); router.push(`/operational/pos?orderId=${orderId}`) }}
          preselectedTableId={preselectedTableId}
          tables={tables.data?.data ?? []}
          tableSessionIdForChooser={needsOrderChooser ? deepLinkSession?.id : undefined}
          tableName={deepLinkTableForChooser?.name}
          openOrders={needsOrderChooser ? openOrdersForDeepLinkSession : undefined}
        />
      )}
    </div>
  )
}
