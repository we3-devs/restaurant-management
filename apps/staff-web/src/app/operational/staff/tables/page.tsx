"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { MoreHorizontalIcon } from "lucide-react"
import { Button } from "@rms/ui/button"
import { useKitchenRealtime } from "@rms/api-client/hooks/use-kitchen-realtime"
import { useOrder } from "@rms/api-client/hooks/use-orders"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import { useDiningTables } from "@rms/api-client/hooks/use-dining-tables"
import { useDiningAreas } from "@rms/api-client/hooks/use-dining-areas"
import { useTableSessions, type TableSession } from "@rms/api-client/hooks/use-table-sessions"
import { useOrderDeepLink } from "@/features/waiter/use-order-deep-link"
import { useStartSaleDialogState } from "@/features/waiter/use-start-sale-dialog"
import { TableActionsDialog } from "@/app/operational/(operational)/floor/table-actions-dialog"
import { FloatingCart } from "@/app/operational/(operational)/pos/floating-cart"
import { FoodGrid } from "@/app/operational/(operational)/pos/food-grid"
import { LocalCartProvider } from "@/app/operational/(operational)/pos/local-cart-context"
import { StartSaleDialog } from "@/app/operational/(operational)/pos/start-sale-dialog"

const BASE_PATH = "/operational/staff/tables"

function TableEntry({ table, session, onSelect, onMore }: { table: import("@rms/api-client/hooks/use-dining-tables").DiningTable; session?: TableSession; onSelect: () => void; onMore: () => void }) {
  const guestCount = session?.guestCount ?? 0
  const customerName = session?.customer?.name ?? session?.customers?.map((customer) => customer.name).filter(Boolean).join(", ")
  // An active table session is the live source of occupancy. Keep the card
  // coherent if a dining-table status update was missed or arrived late.
  const status = session ? "occupied" : table.status
  const statusStyle = status === "occupied"
    ? "border-red-500/60 bg-red-500/10 text-red-600 dark:text-red-400"
    : status === "available"
      ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : status === "reserved"
        ? "border-amber-500/60 bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : "border-border bg-card text-foreground"

  return <div className={`relative w-fit min-w-36 max-w-56 flex-none rounded-lg border-2 ${statusStyle}`}>
    {session?.note && <span title={session.note} className="absolute -top-3 left-1/2 z-10 max-w-[calc(100%-1rem)] -translate-x-1/2 truncate rounded-md border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-foreground shadow-sm">{session.note}</span>}
    <button type="button" onClick={onSelect} className="flex h-32 w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-t-md px-3 py-3 text-center hover:bg-black/5">
      <span className="max-w-full truncate text-sm font-semibold">{table.name}</span>
      <span className="text-xs capitalize">{status}</span>
      {status === "occupied" && <span className="max-w-full truncate text-xs">{customerName || "Walk-in"}</span>}
      <span className="text-sm tabular-nums">{guestCount}/{table.capacity}</span>
    </button>
    <button type="button" aria-label={`Table actions for ${table.name}`} onClick={onMore} className="flex h-11 w-full items-center justify-center gap-2 border-t border-current/20 bg-black/5 text-sm font-medium hover:bg-black/10"><MoreHorizontalIcon className="size-4" /></button>
  </div>
}

export default function StaffTablesPage() {
  const router = useRouter()
  const params = useSearchParams()
  const deepLinkOrderId = params.get("orderId")
  const deepLinkTableId = params.get("tableId")
  const startSaleKey = params.get("startSaleKey")
  const { outletId } = useActiveOutlet()
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [actionsTableId, setActionsTableId] = useState<number | null>(null)
  const { activeOrderId, deepLinkTableOrder, effectiveOutletId, isResolvingTableDeepLink, preselectedTableId, needsOrderChooser, deepLinkSession, deepLinkTableForChooser, openOrdersForDeepLinkSession, setChooserDismissedForTableId } = useOrderDeepLink({ basePath: BASE_PATH, outletId, deepLinkOrderId, deepLinkTableId })
  const { data: activeOrder } = useOrder(activeOrderId ?? 0, deepLinkTableOrder)
  const isCancelledOrder = activeOrder?.status === "cancelled"
  const isCompletedOrder = activeOrder?.status === "completed"
  useEffect(() => { if (isCompletedOrder) router.replace(BASE_PATH) }, [isCompletedOrder, router])
  useKitchenRealtime(effectiveOutletId)
  const tables = useDiningTables({ outletId: effectiveOutletId ?? undefined, limit: 500 }, { enabled: !!effectiveOutletId && !activeOrderId })
  const diningAreas = useDiningAreas({ outletId: effectiveOutletId ?? undefined, limit: 100 }, { enabled: !!effectiveOutletId && !activeOrderId })
  const sessions = useTableSessions({ outletId: effectiveOutletId ?? undefined, status: "active", limit: 500 }, { enabled: !!effectiveOutletId && !activeOrderId })
  const activeSessionByTable = new Map((sessions.data?.data ?? []).flatMap((session) => [
    [session.diningTableId, session] as const,
    ...(session.mergedDiningTableIds ?? []).map((tableId) => [tableId, session] as const),
  ]))
  const startSale = useStartSaleDialogState(preselectedTableId, startSaleKey)

  function clearTableDeepLink() {
    if (!params.has("tableId")) return
    const nextParams = new URLSearchParams(params.toString())
    nextParams.delete("tableId")
    nextParams.delete("startSaleKey")
    const query = nextParams.toString()
    const nextUrl = query ? `${BASE_PATH}?${query}` : BASE_PATH
    window.history.replaceState(window.history.state, "", nextUrl)
  }

  function handleStartSaleOpenChange(open: boolean) {
    startSale.onOpenChange(open)
    if (!open) clearTableDeepLink()
  }

  return <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden">
    <div className="flex items-center justify-between gap-2"><h1 className="text-lg font-semibold">{activeOrderId ? "Order" : "Tables"}</h1>{activeOrderId ? <Button variant="outline" size="sm" onClick={() => router.push(BASE_PATH)}>New sale</Button> : effectiveOutletId && !isResolvingTableDeepLink && <Button size="sm" onClick={startSale.openDialog}>Start sale</Button>}</div>
    {!effectiveOutletId ? <p className="text-sm text-muted-foreground">Select an outlet to start.</p> : !activeOrderId ? <div className="flex-1 overflow-y-auto"><div className="space-y-5">{diningAreas.data?.data.map((area) => {
      const areaTables = tables.data?.data.filter((table) => table.diningAreaId === area.id) ?? []
      return <section key={area.id} className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-3 sm:p-4">
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">{area.name}</h2><span className="text-xs text-muted-foreground">{areaTables.length} tables</span></div>
        <div className="flex flex-wrap items-start gap-3">{areaTables.map((table) => <TableEntry key={table.id} table={table} session={activeSessionByTable.get(table.id)} onSelect={() => router.push(`${BASE_PATH}?tableId=${table.id}&startSaleKey=${Date.now()}`)} onMore={() => setActionsTableId(table.id)} />)}{areaTables.length === 0 && <p className="text-sm text-muted-foreground">No tables in this area.</p>}</div>
      </section>
    })}
    {tables.data?.data.some((table) => !diningAreas.data?.data.some((area) => area.id === table.diningAreaId)) && <section className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-3 sm:p-4"><h2 className="text-sm font-semibold">Other tables</h2><div className="flex flex-wrap items-start gap-3">{tables.data.data.filter((table) => !diningAreas.data?.data.some((area) => area.id === table.diningAreaId)).map((table) => <TableEntry key={table.id} table={table} session={activeSessionByTable.get(table.id)} onSelect={() => router.push(`${BASE_PATH}?tableId=${table.id}&startSaleKey=${Date.now()}`)} onMore={() => setActionsTableId(table.id)} />)}</div></section>}
    {!tables.isLoading && tables.data?.data.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No tables configured for this outlet.</p>}</div></div> : isCancelledOrder ? <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center"><p className="text-sm font-medium">This order was cancelled</p><p className="text-sm text-muted-foreground">It can no longer be edited.</p><Button onClick={() => router.push(BASE_PATH)}>Back to tables</Button></div> : <LocalCartProvider orderId={activeOrderId}><div className="flex flex-1 flex-col gap-3 overflow-hidden xl:flex-row"><div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden"><FoodGrid categoryId={categoryId} onCategoryChange={setCategoryId} /></div><FloatingCart orderId={activeOrderId} basePath={BASE_PATH} /></div></LocalCartProvider>}
    {actionsTableId !== null && tables.data?.data.find((table) => table.id === actionsTableId) && <TableActionsDialog table={tables.data.data.find((table) => table.id === actionsTableId)!} onClose={() => setActionsTableId(null)} basePath={BASE_PATH} />}
    {(startSale.mounted || needsOrderChooser) && effectiveOutletId && <StartSaleDialog open={startSale.open || needsOrderChooser} onOpenChange={(open) => { handleStartSaleOpenChange(open); if (!open && needsOrderChooser) setChooserDismissedForTableId(Number(deepLinkTableId)) }} outletId={effectiveOutletId} onSaleStarted={(orderId) => { startSale.onOpenChange(false); router.push(`${BASE_PATH}?orderId=${orderId}`) }} preselectedTableId={preselectedTableId} tables={tables.data?.data ?? []} tableSessionIdForChooser={needsOrderChooser ? deepLinkSession?.id : undefined} tableName={deepLinkTableForChooser?.name} openOrders={needsOrderChooser ? openOrdersForDeepLinkSession : undefined} />}
  </div>
}
