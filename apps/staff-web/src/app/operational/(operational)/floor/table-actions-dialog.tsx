"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { ClockIcon, MinusIcon, PlusIcon, SearchIcon, UsersIcon } from "lucide-react"
import { toast } from "sonner"

import { useCurrentUser } from "@rms/auth/current-user-context"
import { resolveTenantHost, tenantGuestUrl } from "@rms/auth/tenant"
import { Badge } from "@rms/ui/badge"
import { Button } from "@rms/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@rms/ui/dialog"
import { Input } from "@rms/ui/input"
import { Label } from "@rms/ui/label"
import { Separator } from "@rms/ui/separator"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rms/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@rms/ui/popover"
import { apiClient } from "@rms/api-client/client"
import { queryKeys } from "@rms/api-client/query-keys"
import { useCreateCustomer, useCustomers } from "@rms/api-client/hooks/use-customers"
import { useDiningTables, type DiningTable } from "@rms/api-client/hooks/use-dining-tables"
import { useOrders } from "@rms/api-client/hooks/use-orders"
import { useCreateReservation, type Reservation } from "@rms/api-client/hooks/use-reservations"
import {
  useEndTableSession,
  useMergeTableSession,
  useSetTableSessionGuestCount,
  useSetTableSessionCustomer,
  useTableSessions,
  useTransferTableSession,
} from "@rms/api-client/hooks/use-table-sessions"
import { CheckoutPanel } from "../pos/checkout-panel"
import { TableQrCode } from "./table-qr-code"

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
  const { data: orders } = useOrders({
    tableSessionId: activeSession?.id,
    limit: 1,
    excludeStatus: ["cancelled"],
  })
  const activeOrder = orders?.data[0]

  const endSession = useEndTableSession(activeSession?.id ?? 0)
  const transferSession = useTransferTableSession(activeSession?.id ?? 0)
  const mergeSession = useMergeTableSession(activeSession?.id ?? 0)
  const [transferTargetId, setTransferTargetId] = useState("")
  const [mergeTargetId, setMergeTargetId] = useState("")
  const [showTransfer, setShowTransfer] = useState(false)
  const [showMerge, setShowMerge] = useState(false)
  // Only needed once "Transfer table" is actually opened — was firing on
  // every dialog open regardless of whether staff ever click that button.
  const { data: availableTables } = useDiningTables(
    { outletId: table.outletId, status: "available", limit: 100 },
    { enabled: showTransfer },
  )
  const { data: occupiedTables } = useDiningTables(
    { outletId: table.outletId, status: "occupied", limit: 100 },
    { enabled: showMerge },
  )
  const mergeTargets = (occupiedTables?.data ?? []).filter((candidate) =>
    candidate.id !== activeSession?.diningTableId &&
    !(activeSession?.mergedDiningTableIds ?? []).includes(candidate.id),
  )

  const setSessionCustomer = useSetTableSessionCustomer(activeSession?.id ?? 0)
  const [showCustomerPicker, setShowCustomerPicker] = useState(false)
  const [sessionCustomerId, setSessionCustomerId] = useState("")
  const [sessionCustomerSearch, setSessionCustomerSearch] = useState("")
  const [showCreateCustomer, setShowCreateCustomer] = useState(false)
  const [newCustomerName, setNewCustomerName] = useState("")
  const [newCustomerPhone, setNewCustomerPhone] = useState("")
  const [newCustomerEmail, setNewCustomerEmail] = useState("")
  const createCustomer = useCreateCustomer()
  const { data: searchedCustomers, isLoading: isSearchingCustomers } = useCustomers(
    { search: sessionCustomerSearch || undefined, limit: 50 },
    { enabled: showCustomerPicker },
  )
  const [showCheckout, setShowCheckout] = useState(false)

  const queryClient = useQueryClient()
  const [showReserve, setShowReserve] = useState(false)
  // Reservation assignment uses this unfiltered list only while its panel is open.
  const { data: customers } = useCustomers({ limit: 100 }, { enabled: showReserve })
  const createReservation = useCreateReservation()
  const [showQr, setShowQr] = useState(false)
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

  async function handleMerge() {
    if (!mergeTargetId) return
    try {
      await mergeSession.mutateAsync(Number(mergeTargetId))
      toast.success("Tables combined")
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to combine tables")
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
    if (activeOrder) {
      // Waiters and cashiers share the same staff POS route; permissions still
      // control which actions are visible inside the page.
      router.push(`${basePath}?orderId=${activeOrder.id}`)
    } else {
      router.push(basePath)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {table.name} &mdash; {table.status}
          </DialogTitle>
        </DialogHeader>

        {table.status === "occupied" && activeSession && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">
                  {(activeSession.customer?.name ?? "W")[0]?.toUpperCase()}
                </div>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium leading-none">
                    {activeSession.customer?.name ?? "Walk-in guest"}
                  </p>
                  {activeSession.customer?.phone ? (
                    <a
                      href={`tel:${activeSession.customer.phone}`}
                      className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    >
                      {activeSession.customer.phone}
                    </a>
                  ) : (
                    <p className="text-xs text-muted-foreground">Walk-in &middot; no phone on file</p>
                  )}
                </div>
              </div>
              {activeSession.customer?.loyaltyTier && (
                <Badge variant="secondary">{activeSession.customer.loyaltyTier}</Badge>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-input px-2 py-2">
                <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
                <button type="button" aria-label="Decrease guest count" disabled={activeSession.guestCount <= 1 || updateGuestCount.isPending} onClick={() => updateGuestCount.mutate(activeSession.guestCount - 1)} className="flex size-8 items-center justify-center rounded-md hover:bg-muted disabled:opacity-40"><MinusIcon className="size-4" /></button>
                <span className="min-w-8 text-center tabular-nums">{activeSession.guestCount}/{table.capacity}</span>
                <button type="button" aria-label="Increase guest count" disabled={updateGuestCount.isPending} onClick={() => updateGuestCount.mutate(activeSession.guestCount + 1)} className="flex size-8 items-center justify-center rounded-md hover:bg-muted"><PlusIcon className="size-4" /></button>
              </div>
              {formatSeatedFor(activeSession.startedAt) && (
                <div className="flex items-center gap-2 rounded-lg border border-input px-3 py-2">
                  <ClockIcon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="capitalize">{formatSeatedFor(activeSession.startedAt)}</span>
                </div>
              )}
            </div>

            {activeOrder && (
              <div className="flex items-center justify-between rounded-lg border border-input bg-muted/30 px-3 py-2.5 text-sm">
                <span className="text-muted-foreground">Order so far</span>
                <div className="text-right">
                  <p className="text-base font-semibold leading-none">{activeOrder.grandTotal.toFixed(2)}</p>
                  {activeOrder.dueAmount > 0 && (
                    <p className="mt-1 text-xs font-medium text-destructive">
                      {activeOrder.dueAmount.toFixed(2)} due
                    </p>
                  )}
                </div>
              </div>
            )}

            {showTransfer ? (
                <div className="space-y-2">
                  <Select value={transferTargetId} onValueChange={(value) => setTransferTargetId(value ?? "")}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select a free table" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableTables?.data.map((t) => (
                        <SelectItem key={t.id} value={String(t.id)}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    onClick={handleTransfer}
                    disabled={!transferTargetId || transferSession.isPending}
                  >
                    {transferSession.isPending ? "Transferring..." : "Confirm transfer"}
                  </Button>
                </div>
              ) : showMerge ? (
                <div className="space-y-2">
                  <Select value={mergeTargetId} onValueChange={(value) => setMergeTargetId(value ?? "")}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select an occupied table" />
                    </SelectTrigger>
                    <SelectContent>
                      {mergeTargets.map((candidate) => (
                        <SelectItem key={candidate.id} value={String(candidate.id)}>{candidate.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {mergeTargets.length === 0 && <p className="text-xs text-muted-foreground">No other occupied tables are available to combine.</p>}
                  <div className="flex gap-2">
                    <Button size="sm" onClick={handleMerge} disabled={!mergeTargetId || mergeSession.isPending}>
                      {mergeSession.isPending ? "Combining..." : "Combine tables"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setShowMerge(false)}>Back</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button onClick={handleViewOrder}>View / add items</Button>
                  {!isWaiter && (
                    <Button variant="outline" onClick={() => setShowTransfer(true)}>
                      Transfer table
                    </Button>
                  )}
                  {!isWaiter && activeSession && (
                    <Button variant="outline" onClick={() => setShowMerge(true)}>
                      Combine tables
                    </Button>
                  )}
                  {!isWaiter && (
                    <Button variant="destructive" onClick={handleEnd} disabled={endSession.isPending}>
                      {endSession.isPending
                        ? "Closing..."
                        : activeOrder
                          ? "End session"
                          : "Close table (no order)"}
                    </Button>
                  )}
                </div>
              )}

            {isCashier && (
              <>
                <Separator />

                {/* Customer of record — assign or correct who the table is seated under. */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Customer</p>
                  <Popover open={showCustomerPicker} onOpenChange={setShowCustomerPicker}>
                    <PopoverTrigger render={<Button variant="outline" size="sm">{activeSession.customer ? "Change customer" : "Add customer"}</Button>} />
                    <PopoverContent align="start" className="w-[min(22rem,calc(100vw-3rem))] space-y-2 p-2">
                      {showCreateCustomer ? (
                        <div className="space-y-2">
                          <p className="px-1 text-sm font-medium">Create customer</p>
                          <Input autoFocus value={newCustomerName} onChange={(event) => setNewCustomerName(event.target.value)} placeholder="Name" />
                          <Input type="tel" value={newCustomerPhone} onChange={(event) => setNewCustomerPhone(event.target.value)} placeholder="Phone number (optional)" />
                          <Input type="email" value={newCustomerEmail} onChange={(event) => setNewCustomerEmail(event.target.value)} placeholder="Email (optional)" />
                          <div className="flex gap-2">
                            <Button size="sm" onClick={handleCreateAndAddCustomer} disabled={createCustomer.isPending || setSessionCustomer.isPending}>
                              {createCustomer.isPending || setSessionCustomer.isPending ? "Creating..." : "Create and add"}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setShowCreateCustomer(false)}>Back to search</Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="relative">
                            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                            <Input autoFocus value={sessionCustomerSearch} onChange={(event) => setSessionCustomerSearch(event.target.value)} placeholder="Search name, phone, or email..." className="pl-8" />
                          </div>
                          <div className="max-h-52 overflow-y-auto">
                            {searchedCustomers?.data.map((customer) => (
                              <button key={customer.id} type="button" onClick={() => setSessionCustomerId(String(customer.id))} className={`flex w-full flex-col rounded-md px-2 py-2 text-left text-sm hover:bg-muted ${sessionCustomerId === String(customer.id) ? "bg-muted" : ""}`}>
                                <span>{customer.name}</span>
                                {customer.phone && <span className="text-xs text-muted-foreground">{customer.phone}</span>}
                              </button>
                            ))}
                            {!isSearchingCustomers && searchedCustomers?.data.length === 0 && <p className="px-2 py-4 text-center text-xs text-muted-foreground">No customers found.</p>}
                          </div>
                          <div className="flex flex-wrap gap-2 border-t pt-2">
                            <Button size="sm" onClick={handleSetCustomer} disabled={!sessionCustomerId || setSessionCustomer.isPending}>
                              {setSessionCustomer.isPending ? "Adding..." : "Add selected"}
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setShowCreateCustomer(true)}>
                              <PlusIcon className="size-4" /> Create customer
                            </Button>
                          </div>
                        </>
                      )}
                    </PopoverContent>
                  </Popover>
                </div>

                {/* Payment — cashier takes payment for the table's order without leaving the floor view. */}
                {activeOrder && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">Payment</p>
                    {showCheckout ? (
                      <>
                        <CheckoutPanel orderId={activeOrder.id} basePath={basePath} />
                        <Button size="sm" variant="ghost" onClick={() => setShowCheckout(false)}>
                          Close
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" onClick={() => setShowCheckout(true)}>
                        Take payment
                      </Button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {table.status === "available" && !showReserve && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              This table is free. Start a sale from the POS screen and pick this table when seating a walk-in, or
              reserve it for later.
            </p>
            <div className="flex flex-wrap gap-2">
              {isCashier && (
                <Button
                  size="sm"
                  onClick={() => {
                    onClose()
                    router.push(`${basePath}?tableId=${table.id}`)
                  }}
                >
                  Start sale
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => setShowReserve(true)}>
                Reserve this table
              </Button>
              {isCashier && (
                <Button variant="outline" size="sm" onClick={() => setShowQr((v) => !v)}>
                  {showQr ? "Hide table QR" : "Show table QR"}
                </Button>
              )}
            </div>
            {isCashier && showQr && (
              <div className="flex justify-center pt-1">
                {guestUrl ? (
                  <TableQrCode value={guestUrl} tableLabel={table.name} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    This table has no code set, so it can&apos;t have a guest ordering QR yet.
                  </p>
                )}
              </div>
            )}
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

        {table.status === "available" && !showReserve && !isCashier && (
          <DialogFooter>
            <Button
              onClick={() => {
                onClose()
                router.push(basePath)
              }}
            >
              Go to POS
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
