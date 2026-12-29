"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useQueries, useQueryClient } from "@tanstack/react-query"
import { ArrowRightIcon, ClockIcon, PlusIcon, SearchIcon, UsersIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { useCurrentUser } from "@rms/auth/current-user-context"
import { resolveTenantHost, tenantGuestUrl } from "@rms/auth/tenant"
import { Badge } from "@rms/ui/badge"
import { Button } from "@rms/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@rms/ui/dialog"
import { Input } from "@rms/ui/input"
import { Label } from "@rms/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rms/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@rms/ui/popover"
import { apiClient } from "@rms/api-client/client"
import { queryKeys } from "@rms/api-client/query-keys"
import { toQueryString, type PaginatedResponse } from "@rms/api-client/types"
import { useCreateCustomer, useCustomers } from "@rms/api-client/hooks/use-customers"
import { useDiningTables, type DiningTable } from "@rms/api-client/hooks/use-dining-tables"
import { useOrders, type OrderItem } from "@rms/api-client/hooks/use-orders"
import { useCreateReservation, type Reservation } from "@rms/api-client/hooks/use-reservations"
import {
  useEndTableSession,
  useSetTableSessionGuestCount,
  useSetTableSessionCustomer,
  useSetTableSessionNote,
  useTableSessions,
  useMergeTableSession,
  useTransferTableSession,
} from "@rms/api-client/hooks/use-table-sessions"
import { TableQrCode } from "./table-qr-code"
import { OrderPaymentDialog } from "../pos/order-payment-dialog"
import { LocalCartProvider } from "../pos/local-cart-context"

function formatSeatedFor(startedAt: string | null): string | null {
  if (!startedAt) return null
  const minutes = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 60000))
  if (minutes < 1) return "just seated"
  if (minutes < 60) return `seated ${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return `seated ${hours}h${remainder ? ` ${remainder}m` : ""} ago`
}

export function TableActionsDialog({
  table,
  onClose,
  basePath = "/operational/pos",
}: {
  table: DiningTable
  onClose: () => void
  /** Order-taking/checkout route this dialog navigates into — desktop POS by default, staff mobile passes its own route. */
  basePath?: string
}) {
  const router = useRouter()
  const user = useCurrentUser()
  // Cashiers get everything waiters get (order-taking, transfer, end session,
  // reservations) plus cashier-only tools: customer assignment, in-dialog
  // checkout, and calling a waiter on the guest's behalf.
  // Gate on the actual backend permission (order-payments.manage), not the
  // literal "cashier" position slug — slugs are free-text and admin-defined,
  // so a cashier-equivalent position with a different slug would otherwise
  // be denied these tools despite holding the permission.
  const isCashier = user.permissions.includes("order-payments.manage")
  // Waiters take and transfer orders but don't close out a table — that's
  // the cashier's/manager's call once payment is settled.
  const isWaiter = user.positionSlugs.includes("waiter")
  const { data: sessions } = useTableSessions({
    outletId: table.outletId,
    status: "active",
    limit: 500,
  })
  const activeSession = sessions?.data.find((session) =>
    session.diningTableId === table.id || session.mergedDiningTableIds?.includes(table.id),
  )

  const updateGuestCount = useSetTableSessionGuestCount(activeSession?.id ?? 0)
  const [guestCountInput, setGuestCountInput] = useState(String(activeSession?.guestCount ?? 1))
  useEffect(() => setGuestCountInput(String(activeSession?.guestCount ?? 1)), [activeSession?.guestCount])
  const { data: orders } = useOrders({
    tableSessionId: activeSession?.id,
    limit: 50,
    excludeStatus: ["cancelled"],
  })
  const activeOrder = orders?.data[0]
  const orderItemQueries = useQueries({
    queries: (orders?.data ?? []).map((order) => ({
      queryKey: queryKeys.orders.items(order.id),
      queryFn: () => apiClient<PaginatedResponse<OrderItem>>(`/order-items${toQueryString({ orderId: order.id, limit: 100 })}`),
      enabled: Boolean(orders?.data),
    })),
  })
  const itemsByOrder = new Map<number, OrderItem[]>()
  for (const [index, order] of (orders?.data ?? []).entries()) {
    itemsByOrder.set(order.id, orderItemQueries[index]?.data?.data ?? [])
  }


  const endSession = useEndTableSession(activeSession?.id ?? 0)
  const transferSession = useTransferTableSession(activeSession?.id ?? 0)
  const mergeSession = useMergeTableSession(activeSession?.id ?? 0)
  const [showTransfer, setShowTransfer] = useState(false)
  const [transferTargetId, setTransferTargetId] = useState("")
  const [showCombine, setShowCombine] = useState(false)
  const [combineTargetId, setCombineTargetId] = useState("")
  const [combineGuestCount, setCombineGuestCount] = useState("")
  const { data: availableTables } = useDiningTables(
    { outletId: table.outletId, status: "available", limit: 100 },
    { enabled: showTransfer },
  )
  const { data: occupiedTables } = useDiningTables(
    { outletId: table.outletId, status: "occupied", limit: 100 },
    { enabled: showCombine },
  )
  const setSessionCustomer = useSetTableSessionCustomer(activeSession?.id ?? 0)
  const setSessionNote = useSetTableSessionNote(activeSession?.id ?? 0)
  const [noteValue, setNoteValue] = useState(activeSession?.note ?? "")
  const [showNoteEditor, setShowNoteEditor] = useState(false)
  useEffect(() => setNoteValue(activeSession?.note ?? ""), [activeSession?.note])
  const [showCustomerPicker, setShowCustomerPicker] = useState(false)
  const [sessionCustomerId, setSessionCustomerId] = useState("")
  const [sessionCustomerSearch, setSessionCustomerSearch] = useState("")
  const [paymentOpen, setPaymentOpen] = useState(false)
  useEffect(() => {
    if (paymentOpen && activeOrder?.status === "completed") {
      setPaymentOpen(false)
      onClose()
    }
  }, [activeOrder?.status, onClose, paymentOpen])

  const [showCreateCustomer, setShowCreateCustomer] = useState(false)
  const [newCustomerName, setNewCustomerName] = useState("")
  const [newCustomerPhone, setNewCustomerPhone] = useState("")
  const [newCustomerEmail, setNewCustomerEmail] = useState("")
  const createCustomer = useCreateCustomer()
  const { data: searchedCustomers, isLoading: isSearchingCustomers } = useCustomers(
    { search: sessionCustomerSearch || undefined, limit: 50 },
    { enabled: showCustomerPicker },
  )

  const queryClient = useQueryClient()
  const [showReserve, setShowReserve] = useState(false)
  // Reservation assignment uses this unfiltered list only while its panel is open.
  const { data: customers } = useCustomers({ limit: 100 }, { enabled: showReserve })
  const createReservation = useCreateReservation()
  const [reserveCustomerId, setReserveCustomerId] = useState("")
  const [reserveAt, setReserveAt] = useState("")
  const [reserveGuestCount, setReserveGuestCount] = useState(table.capacity)
  const [reserveDepositAmount, setReserveDepositAmount] = useState(0)
  const [reserveSpecialRequest, setReserveSpecialRequest] = useState("")
  const [reserveInternalNote, setReserveInternalNote] = useState("")

  async function handleEnd() {
    try {
      await endSession.mutateAsync()
      toast.success("Session ended")
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to end session")
    }
  }

  async function handleReserve() {
    if (!reserveCustomerId || !reserveAt) {
      toast.error("Pick a customer and a date/time")
      return
    }
    try {
      const reservation = await createReservation.mutateAsync({
        outletId: table.outletId,
        customerId: Number(reserveCustomerId),
        reservedAt: new Date(reserveAt).toISOString(),
        guestCount: reserveGuestCount,
        source: "staff",
        depositAmount: reserveDepositAmount,
        specialRequest: reserveSpecialRequest || undefined,
        internalNote: reserveInternalNote || undefined,
      })
      await apiClient<Reservation>(`/reservations/${reservation.id}/tables`, {
        method: "POST",
        body: JSON.stringify({ diningTableId: table.id }),
      })
      queryClient.invalidateQueries({ queryKey: queryKeys.reservations.lists() })
      toast.success(`${table.name} reserved`)
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to reserve table")
    }
  }

  async function handleSetCustomer() {
    if (!sessionCustomerId) return
    try {
      await setSessionCustomer.mutateAsync(Number(sessionCustomerId))
      toast.success("Customer updated")
      setShowCustomerPicker(false)
      setSessionCustomerId("")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update customer")
    }
  }

  async function handleSaveNote() {
    try {
      await setSessionNote.mutateAsync(noteValue.trim() || null)
      toast.success(noteValue.trim() ? "Table note saved" : "Table note removed")
      setShowNoteEditor(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save table note")
    }
  }

  function saveGuestCountInput() {
    const guestCount = Number(guestCountInput)
    if (Number.isInteger(guestCount) && guestCount >= 1 && guestCount !== activeSession?.guestCount) {
      updateGuestCount.mutate(guestCount)
    } else {
      setGuestCountInput(String(activeSession?.guestCount ?? 1))
    }
  }

  async function handleTransfer() {
    if (!transferTargetId) return
    try {
      await transferSession.mutateAsync({ newDiningTableId: Number(transferTargetId) })
      toast.success("Table transferred")
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to transfer table")
    }
  }

  async function handleCombine() {
    const guestCount = Number(combineGuestCount)
    if (!combineTargetId || !Number.isInteger(guestCount) || guestCount < 1) return
    try {
      await mergeSession.mutateAsync({ targetDiningTableId: Number(combineTargetId), guestCount })
      toast.success("Orders combined and source table freed")
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to combine tables")
    }
  }

  async function handleCreateAndAddCustomer() {
    if (newCustomerName.trim().length < 2) {
      toast.error("Customer name must be at least 2 characters")
      return
    }
    try {
      const customer = await createCustomer.mutateAsync({
        outletId: table.outletId,
        name: newCustomerName.trim(),
        phone: newCustomerPhone.trim() || undefined,
        email: newCustomerEmail.trim() || undefined,
      })
      await setSessionCustomer.mutateAsync(customer.id)
      toast.success(`${customer.name} added to table`)
      setShowCustomerPicker(false)
      setShowCreateCustomer(false)
      setNewCustomerName("")
      setNewCustomerPhone("")
      setNewCustomerEmail("")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create customer")
    }
  }

  const guestUrl = (() => {
    if (!table.code || typeof window === "undefined") return null
    const tenant = resolveTenantHost(window.location.host)
    return tenantGuestUrl(tenant?.slug, table.code)
  })()

  function handleViewOrder() {
    onClose()
    if (activeOrder) {
      // Waiters and cashiers share the same staff POS route; permissions still
      // control which actions are visible inside the page.
      router.push(`${basePath}?orderId=${activeOrder.id}`)
    } else {
      router.push(basePath)
    }
  }

  return (
    <>
    <Dialog open onOpenChange={(open, eventDetails) => {
      if (!open && eventDetails.reason !== "outside-press") onClose()
    }}>
      <DialogContent showCloseButton={false} className="overflow-visible sm:max-w-sm">
        <DialogClose aria-label="Close table actions" className="absolute top-3 right-3 z-[60] flex size-9 items-center justify-center rounded-xl border border-red-950 bg-red-950 text-white shadow-md">
          <XIcon className="size-4" />
        </DialogClose>
        <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto">
        <DialogHeader className="mb-2">
          <div className="flex flex-col items-start gap-0 pr-10">
            <DialogTitle className="text-lg">{table.name}</DialogTitle>
            <Badge variant={table.status === "occupied" ? "destructive" : table.status === "available" ? "success" : "secondary"} className="capitalize">{table.status}</Badge>
          </div>
        </DialogHeader>

        {table.status === "occupied" && activeSession && (
          <div className="space-y-4">
            <Popover open={showCustomerPicker} onOpenChange={setShowCustomerPicker}>
            <section className="space-y-3 rounded-xl border bg-muted/10 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">
                    {(activeSession.customer?.name ?? "W")[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-sm font-medium leading-none">{activeSession.customer?.name ?? "Walk-in guest"}</p>
                    {activeSession.customer?.phone ? (
                      <a href={`tel:${activeSession.customer.phone}`} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{activeSession.customer.phone}</a>
                    ) : (
                      <p className="text-xs text-muted-foreground">Walk-in &middot; no phone on file</p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {activeSession.customer?.loyaltyTier && <Badge variant="secondary">{activeSession.customer.loyaltyTier}</Badge>}
                  {isCashier && <PopoverTrigger render={<Button variant="ghost" size="sm" className="gap-1 px-2">{activeSession.customer ? "Change" : "Add"}<ArrowRightIcon className="size-4" /></Button>} />}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
                <div className="flex items-center gap-1 rounded-lg border bg-card px-1">
                  <UsersIcon className="ml-2 size-4 shrink-0 text-muted-foreground" />
                  <input type="number" min={1} step={1} aria-label="Guest count" value={guestCountInput} disabled={updateGuestCount.isPending} onChange={(event) => setGuestCountInput(event.target.value)} onBlur={saveGuestCountInput} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur() }} className="w-12 bg-transparent text-center text-sm tabular-nums outline-none disabled:opacity-50" />
                  <span className="pr-2 text-sm text-muted-foreground">/{table.capacity}</span>
                </div>
                {formatSeatedFor(activeSession.startedAt) && <div className="flex items-center gap-2 text-xs text-muted-foreground"><ClockIcon className="size-4 shrink-0" /><span className="capitalize">{formatSeatedFor(activeSession.startedAt)}</span></div>}
              </div>
            </section>
            {isCashier && (
                    <PopoverContent align="start" className="w-[min(22rem,calc(100vw-3rem))] space-y-2 p-2">
                      {showCreateCustomer ? (
                        <div className="space-y-2">
                          <p className="px-1 text-sm font-medium">Create customer</p>
                          <Input autoFocus value={newCustomerName} onChange={(event) => setNewCustomerName(event.target.value)} placeholder="Name" />
                          <Input type="tel" value={newCustomerPhone} onChange={(event) => setNewCustomerPhone(event.target.value)} placeholder="Phone number (optional)" />
                          <Input type="email" value={newCustomerEmail} onChange={(event) => setNewCustomerEmail(event.target.value)} placeholder="Email (optional)" />
                          <div className="flex gap-2">
                            <Button size="sm" onClick={handleCreateAndAddCustomer} disabled={createCustomer.isPending || setSessionCustomer.isPending}>{createCustomer.isPending || setSessionCustomer.isPending ? "Creating..." : "Create and add"}</Button>
                            <Button size="sm" variant="ghost" onClick={() => setShowCreateCustomer(false)}>Back to search</Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="relative"><SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" /><Input autoFocus value={sessionCustomerSearch} onChange={(event) => setSessionCustomerSearch(event.target.value)} placeholder="Search name, phone, or email..." className="pl-8" /></div>
                          <div className="max-h-52 overflow-y-auto">
                            {searchedCustomers?.data.map((customer) => <button key={customer.id} type="button" onClick={() => setSessionCustomerId(String(customer.id))} className={`flex w-full flex-col rounded-md px-2 py-2 text-left text-sm hover:bg-muted ${sessionCustomerId === String(customer.id) ? "bg-muted" : ""}`}><span>{customer.name}</span>{customer.phone && <span className="text-xs text-muted-foreground">{customer.phone}</span>}</button>)}
                            {!isSearchingCustomers && searchedCustomers?.data.length === 0 && <p className="px-2 py-4 text-center text-xs text-muted-foreground">No customers found.</p>}
                          </div>
                          <div className="flex flex-wrap gap-2 border-t pt-2">
                            <Button size="sm" onClick={handleSetCustomer} disabled={!sessionCustomerId || setSessionCustomer.isPending}>{setSessionCustomer.isPending ? "Adding..." : "Add selected"}</Button>
                            <Button size="sm" variant="outline" onClick={() => setShowCreateCustomer(true)}><PlusIcon className="size-4" /> Create customer</Button>
                          </div>
                        </>
                      )}
                    </PopoverContent>
            )}
            </Popover>

            <section className="flex h-72 flex-col gap-2 overflow-hidden rounded-xl border bg-muted/10 p-3">
                  <div className="thin-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto rounded-lg border bg-card p-2 pr-1">
                    {orders?.data.length ? orders.data.map((order) => (
                      <div key={order.id} className={`px-1 py-1 text-sm ${(itemsByOrder.get(order.id)?.length ?? 0) === 0 ? "flex min-h-full items-center justify-center text-center" : "space-y-1"}`}>
                        {(itemsByOrder.get(order.id) ?? []).map((item) => (
                          <div key={item.id} className="flex items-start justify-between gap-3">
                            <span className="min-w-0"><span className="mr-2 tabular-nums">{item.quantity}×</span>{item.foodName}{item.variantName && item.variantName !== item.foodName ? ` \u2014 ${item.variantName}` : ""}</span>
                            <span className="shrink-0 tabular-nums">{item.totalAmount.toFixed(2)}</span>
                          </div>
                        ))}
                        {(itemsByOrder.get(order.id)?.length ?? 0) === 0 && <p className="text-muted-foreground">No items</p>}
                      </div>
                    )) : <p className="text-sm text-muted-foreground">No order started yet.</p>}
                  </div>
                  {orders?.data.length ? <>
                    <div className="border-t px-1 pt-2">
                      <div className="flex items-center justify-between text-sm font-semibold">
                        <span>Total</span><span className="tabular-nums">{orders.data.reduce((total, order) => total + order.grandTotal, 0).toFixed(2)}</span>
                      </div>
                      {orders.data.reduce((due, order) => due + order.dueAmount, 0) > 0 && <p className="text-right text-xs font-medium text-destructive">{orders.data.reduce((due, order) => due + order.dueAmount, 0).toFixed(2)} due</p>}
                    </div>
                  </> : null}
            </section>

            {showNoteEditor ? <div className="space-y-2 rounded-xl border bg-muted/10 p-3">
              <p className="text-sm font-medium">{activeSession.note ? "Edit table note" : "Add table note"}</p>
              <textarea autoFocus aria-label="Table note" maxLength={500} value={noteValue} onChange={(event) => setNoteValue(event.target.value)} placeholder="Add a note for staff..." className="min-h-20 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              <div className="flex gap-2">
                <Button size="sm" onClick={handleSaveNote} disabled={setSessionNote.isPending}>{setSessionNote.isPending ? "Saving..." : "Save note"}</Button>
                <Button size="sm" variant="ghost" onClick={() => { setNoteValue(activeSession.note ?? ""); setShowNoteEditor(false) }}>Cancel</Button>
              </div>
            </div> : showCombine ? <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Move this table’s open orders into another occupied table and free this table.</p>
              <Select value={combineTargetId} onValueChange={(value) => {
                const nextTargetId = value ?? ""
                setCombineTargetId(nextTargetId)
                const targetSession = sessions?.data.find((session) =>
                  session.diningTableId === Number(nextTargetId) || session.mergedDiningTableIds?.includes(Number(nextTargetId)),
                )
                setCombineGuestCount(String(activeSession.guestCount + (targetSession?.guestCount ?? 0)))
              }}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Select an occupied table" /></SelectTrigger>
                <SelectContent>{occupiedTables?.data.filter((candidate) => candidate.id !== table.id && !activeSession.mergedDiningTableIds?.includes(candidate.id)).map((candidate) => <SelectItem key={candidate.id} value={String(candidate.id)}>{candidate.name}</SelectItem>)}</SelectContent>
              </Select>
              <div className="space-y-1">
                <Label htmlFor="combined-guest-count">Guest count for combined table</Label>
                <Input id="combined-guest-count" type="number" min={1} step={1} value={combineGuestCount} onChange={(event) => setCombineGuestCount(event.target.value)} />
              </div>
              <div className="flex gap-2">
                <Button onClick={handleCombine} disabled={!combineTargetId || !Number.isInteger(Number(combineGuestCount)) || Number(combineGuestCount) < 1 || mergeSession.isPending}>{mergeSession.isPending ? "Combining..." : "Confirm combine"}</Button>
                <Button variant="ghost" onClick={() => setShowCombine(false)}>Cancel</Button>
              </div>
            </div> : showTransfer ? <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Move this session and its open orders to a free table.</p>
              <Select value={transferTargetId} onValueChange={(value) => setTransferTargetId(value ?? "")}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Select a free table" /></SelectTrigger>
                <SelectContent>{availableTables?.data.filter((candidate) => candidate.id !== table.id).map((candidate) => <SelectItem key={candidate.id} value={String(candidate.id)}>{candidate.name}</SelectItem>)}</SelectContent>
              </Select>
              <div className="flex gap-2">
                <Button onClick={handleTransfer} disabled={!transferTargetId || transferSession.isPending}>{transferSession.isPending ? "Transferring..." : "Confirm transfer"}</Button>
                <Button variant="ghost" onClick={() => setShowTransfer(false)}>Cancel</Button>
              </div>
            </div> : <div className="grid grid-cols-2 gap-2">
              <Button className={!isCashier || !activeOrder ? "col-span-2" : ""} onClick={handleViewOrder}>View / add items</Button>
              {isCashier && activeOrder && <Button variant="outline" onClick={() => setPaymentOpen(true)}>Pay</Button>}
              {activeSession?.diningTableId === table.id && <div className="col-span-2 grid grid-cols-3 gap-2">
                <Button size="sm" variant="outline" onClick={() => setShowTransfer(true)}>Transfer</Button>
                <Button size="sm" variant="outline" onClick={() => setShowCombine(true)}>Combine</Button>
                <Button size="sm" variant="outline" onClick={() => setShowNoteEditor(true)}>{activeSession.note ? "Edit note" : "Add note"}</Button>
              </div>}
              {!isWaiter && <Button className="col-span-2 w-full" variant="destructive" onClick={handleEnd} disabled={endSession.isPending}>{endSession.isPending ? "Closing..." : activeOrder ? "End session" : "Close table (no order)"}</Button>}
            </div>}

          </div>
        )}

        {table.status === "available" && !showReserve && (
          <div className="space-y-4">
            {guestUrl && <div className="flex justify-center"><TableQrCode value={guestUrl} tableLabel={table.name} size={220} plain /></div>}
            <div className="grid grid-cols-1 gap-2">
              <Button
                size="sm"
                className="h-10 w-full"
                onClick={() => {
                  onClose()
                  router.push(isCashier ? `${basePath}?tableId=${table.id}` : basePath)
                }}
              >
                {isCashier ? "Start sale" : "Go to POS"}
              </Button>
              <Button className="h-10 w-full" variant="outline" size="sm" onClick={() => setShowReserve(true)}>
                Reserve table
              </Button>
            </div>
          </div>
        )}

        {table.status === "available" && showReserve && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Customer</Label>
              <Select value={reserveCustomerId} onValueChange={(value) => setReserveCustomerId(value ?? "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select a customer" />
                </SelectTrigger>
                <SelectContent>
                  {customers?.data.map((customer) => (
                    <SelectItem key={customer.id} value={String(customer.id)}>
                      {customer.name}
                      {customer.phone ? ` — ${customer.phone}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Reserved for</Label>
                <Input
                  type="datetime-local"
                  value={reserveAt}
                  onChange={(e) => setReserveAt(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Guests</Label>
                <Input
                  type="number"
                  min={1}
                  value={reserveGuestCount}
                  onChange={(e) => setReserveGuestCount(Number(e.target.value))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Reservation amount (deposit)</Label>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={reserveDepositAmount}
                onChange={(e) => setReserveDepositAmount(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Special request (optional)</Label>
              <Input
                value={reserveSpecialRequest}
                onChange={(e) => setReserveSpecialRequest(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Internal note (optional)</Label>
              <Input value={reserveInternalNote} onChange={(e) => setReserveInternalNote(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={handleReserve}
                disabled={createReservation.isPending || !reserveCustomerId || !reserveAt}
              >
                {createReservation.isPending ? "Reserving..." : "Confirm reservation"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowReserve(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {table.status !== "occupied" && table.status !== "available" && (
          <p className="text-sm text-muted-foreground">
            {table.status === "reserved" && "This table is reserved for an upcoming booking."}
            {table.status === "cleaning" && "This table is being cleaned and isn't ready for guests yet."}
            {table.status === "inactive" && "This table isn't in service right now."}
          </p>
        )}

        </div>
      </DialogContent>
    </Dialog>
    {isCashier && activeOrder && <LocalCartProvider orderId={activeOrder.id}><OrderPaymentDialog orderId={activeOrder.id} basePath={basePath} customerId={activeSession?.customer?.id} open={paymentOpen} onOpenChange={setPaymentOpen} onCompleted={onClose} /></LocalCartProvider>}
    </>
  )
}
