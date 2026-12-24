"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { MinusIcon, MoreHorizontalIcon, PlusIcon } from "lucide-react"
import { Button } from "@rms/ui/button"
import { useKitchenRealtime } from "@rms/api-client/hooks/use-kitchen-realtime"
import { useOrder } from "@rms/api-client/hooks/use-orders"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import { useDiningTables } from "@rms/api-client/hooks/use-dining-tables"
import { useSetTableSessionGuestCount, useTableSessions, type TableSession } from "@rms/api-client/hooks/use-table-sessions"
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
  const updateGuestCount = useSetTableSessionGuestCount(session?.id ?? 0)
  const customerName = session?.customer?.name ?? session?.customers?.map((customer) => customer.name).filter(Boolean).join(", ")
  return <div className="overflow-hidden rounded-lg border bg-card">
    <button type="button" onClick={onSelect} className="flex min-h-20 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/50">
      <span className="min-w-0"><span className="block font-medium">{table.name}</span>{table.status === "occupied" && <span className="block truncate text-sm text-muted-foreground">{customerName || "Walk-in"}</span>}</span>
      <span className="shrink-0 text-right text-sm"><span className="block capitalize">{table.status}</span><span className="text-muted-foreground">{guestCount}/{table.capacity}</span></span>
    </button>
    <div className="flex h-11 w-full items-center justify-center gap-2 border-t bg-muted/20">
      <button type="button" aria-label={`More actions for ${table.name}`} onClick={onMore} className="flex size-9 items-center justify-center rounded-md hover:bg-muted"><MoreHorizontalIcon className="size-4" /></button>
      <button type="button" aria-label={`Decrease guest count for ${table.name}`} disabled={!session || guestCount <= 1 || updateGuestCount.isPending} onClick={() => session && updateGuestCount.mutate(guestCount - 1)} className="flex size-9 items-center justify-center rounded-md hover:bg-muted disabled:opacity-40"><MinusIcon className="size-4" /></button>
      <button type="button" aria-label={`Increase guest count for ${table.name}`} disabled={!session || updateGuestCount.isPending} onClick={() => session && updateGuestCount.mutate(guestCount + 1)} className="flex size-9 items-center justify-center rounded-md hover:bg-muted disabled:opacity-40"><PlusIcon className="size-4" /></button>
    </div>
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
    {!effectiveOutletId ? <p className="text-sm text-muted-foreground">Select an outlet to start.</p> : !activeOrderId ? <div className="flex-1 overflow-y-auto"><div className="space-y-2">{tables.data?.data.map((table) => <TableEntry key={table.id} table={table} session={activeSessionByTable.get(table.id)} onSelect={() => router.push(`${BASE_PATH}?tableId=${table.id}&startSaleKey=${Date.now()}`)} onMore={() => setActionsTableId(table.id)} />)}{tables.data?.data.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No tables configured for this outlet.</p>}</div></div> : isCancelledOrder ? <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center"><p className="text-sm font-medium">This order was cancelled</p><p className="text-sm text-muted-foreground">It can no longer be edited.</p><Button onClick={() => router.push(BASE_PATH)}>Back to tables</Button></div> : <LocalCartProvider orderId={activeOrderId}><div className="flex flex-1 flex-col gap-3 overflow-hidden xl:flex-row"><div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden"><FoodGrid categoryId={categoryId} onCategoryChange={setCategoryId} /></div><FloatingCart orderId={activeOrderId} basePath={BASE_PATH} /></div></LocalCartProvider>}
    {actionsTableId !== null && tables.data?.data.find((table) => table.id === actionsTableId) && <TableActionsDialog table={tables.data.data.find((table) => table.id === actionsTableId)!} onClose={() => setActionsTableId(null)} basePath={BASE_PATH} />}
    {(startSale.mounted || needsOrderChooser) && effectiveOutletId && <StartSaleDialog open={startSale.open || needsOrderChooser} onOpenChange={(open) => { handleStartSaleOpenChange(open); if (!open && needsOrderChooser) setChooserDismissedForTableId(Number(deepLinkTableId)) }} outletId={effectiveOutletId} onSaleStarted={(orderId) => { startSale.onOpenChange(false); router.push(`${BASE_PATH}?orderId=${orderId}`) }} preselectedTableId={preselectedTableId} tables={tables.data?.data ?? []} tableSessionIdForChooser={needsOrderChooser ? deepLinkSession?.id : undefined} tableName={deepLinkTableForChooser?.name} openOrders={needsOrderChooser ? openOrdersForDeepLinkSession : undefined} />}
  </div>
}
