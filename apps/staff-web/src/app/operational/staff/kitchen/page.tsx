"use client"

import { useEffect, useMemo, useState } from "react"
import { ChefHatIcon } from "lucide-react"

import { Badge } from "@rms/ui/badge"
import { Button } from "@rms/ui/button"
import { ListSkeleton } from "@rms/ui/skeletons"
import { useDelayedLoading } from "@rms/ui/use-delayed-loading"
import { useCurrentUser } from "@rms/auth/current-user-context"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import { useKitchenRealtime } from "@rms/api-client/hooks/use-kitchen-realtime"
import { useKdsBootstrap, type KitchenTicket } from "@rms/api-client/hooks/use-kitchen-tickets"
import { hasActiveKitchenItems, ticketStage, type TicketStage } from "@rms/api-client/kitchen/ticket-stage"
import { useWakeLock } from "@rms/api-client/kitchen/use-wake-lock"
import { MobileTicketCard } from "./mobile-ticket-card"

const STAGE_FILTERS: { stage: TicketStage; label: string; dot: string }[] = [
  { stage: "incoming", label: "Incoming", dot: "bg-amber-500" },
  { stage: "preparing", label: "Preparing", dot: "bg-sky-500" },
  { stage: "ready", label: "Ready", dot: "bg-emerald-500" },
]

/**
 * Single-column mobile counterpart to (dashboard)/kitchen's 3-column board.
 * Shares the same bootstrap query, realtime socket, mutations, and
 * ticketStage() status machine — only the layout differs.
 */
export default function StaffKitchenPage() {
  const { permissions, positionSlugs } = useCurrentUser()
  const canManage = permissions.includes("kitchen-tickets.manage")
  const isKitchenStaff = positionSlugs.includes("cook") || positionSlugs.includes("kitchen-helper")
  const { outletId: effectiveOutletId } = useActiveOutlet()

  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  useKitchenRealtime(effectiveOutletId)
  useWakeLock(!!effectiveOutletId)
  const { data, isLoading } = useKdsBootstrap(effectiveOutletId)
  const showSkeleton = useDelayedLoading(isLoading)

  const tickets = useMemo(() => (data?.tickets ?? []).filter(hasActiveKitchenItems), [data])
  const stations = data?.stations ?? []
  // The bootstrap API already returns the caller's authorized stations. Do
  // not apply a second client-side department-context filter here; a stale or
  // still-loading outlet context must not hide a valid kitchen ticket.
  const visibleStations = stations
  const [stage, setStage] = useState<TicketStage>("incoming")
  const [selectedStation, setStation] = useState<string>("all")
  // "all" means all stations assigned to this kitchen user. Only repair a
  // stale specific station selection; do not replace the combined view with
  // the first station after the bootstrap request finishes.
  const station =
    isKitchenStaff &&
    visibleStations.length > 0 &&
    selectedStation !== "all" &&
    !visibleStations.some((item) => String(item.id) === selectedStation)
      ? String(visibleStations[0].id)
      : selectedStation

  const stationFiltered = useMemo(() => {
    if (station === "all") {
      return tickets
    }
    return tickets.filter((ticket) => ticket.departmentId === Number(station))
  }, [isKitchenStaff, tickets, station, visibleStations])

  const grouped = useMemo(() => {
    const buckets: Record<TicketStage, KitchenTicket[]> = { incoming: [], preparing: [], ready: [] }
    for (const ticket of stationFiltered) buckets[ticketStage(ticket)].push(ticket)
    return buckets
  }, [stationFiltered])

  const stageFilters = STAGE_FILTERS.filter((filter) => filter.stage !== "ready")
  const visibleStage = stage === "ready" ? "incoming" : stage
  const visibleTickets = grouped[visibleStage]

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {!effectiveOutletId ? (
        <p className="text-sm text-muted-foreground">Select an outlet to start.</p>
      ) : showSkeleton ? (
        <ListSkeleton count={6} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {visibleStations.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" className="h-9" variant={station === "all" ? "default" : "ghost"} onClick={() => setStation("all")}>
                  {isKitchenStaff ? "All assigned stations" : "All stations"}
                </Button>
                {visibleStations.map((s) => (
                  <Button
                    key={s.id}
                    size="sm"
                    className="h-9"
                    variant={station === String(s.id) ? "default" : "ghost"}
                    onClick={() => setStation(String(s.id))}
                  >
                    {s.name}
                  </Button>
                ))}
              </div>
            )}

            <div className="ml-auto flex w-fit max-w-full flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
              {stageFilters.map((filter) => (
                <button
                  key={filter.stage}
                  type="button"
                  onClick={() => setStage(filter.stage)}
                  aria-pressed={visibleStage === filter.stage}
                  className={`flex min-h-10 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold transition-all ${
                    visibleStage === filter.stage
                      ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                      : "text-muted-foreground hover:bg-background/70"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <span className={`size-2 rounded-full ${filter.dot}`} />
                    {filter.label}
                  </span>
                  <Badge variant={visibleStage !== filter.stage && grouped[filter.stage].length > 0 ? "destructive" : "outline"} className="text-[10px]">
                    {grouped[filter.stage].length}
                  </Badge>
                </button>
              ))}
            </div>
          </div>

          {visibleTickets.length === 0 ? (
            <div className="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-center">
              <ChefHatIcon className="size-8 text-muted-foreground" />
              <p className="text-sm font-medium">Nothing left to prepare</p>
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-1 auto-rows-max content-start items-start gap-3 overflow-y-auto px-0.5 pb-8 pt-2 lg:grid-cols-2 2xl:grid-cols-3">
              {visibleTickets.map((ticket) => (
                <MobileTicketCard
                  key={ticket.id}
                  ticket={ticket}
                  now={now}
                  canManage={canManage}
                  canMarkReady
                  canCancel={!isKitchenStaff}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
