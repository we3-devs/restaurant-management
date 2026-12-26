"use client"

import { useEffect, useMemo, useState } from "react"
import { ChefHatIcon } from "lucide-react"
import { Badge } from "@rms/ui/badge"
import { ListSkeleton } from "@rms/ui/skeletons"
import { useDelayedLoading } from "@rms/ui/use-delayed-loading"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import { useKitchenRealtime } from "@rms/api-client/hooks/use-kitchen-realtime"
import { useKdsBootstrap, type KitchenTicket } from "@rms/api-client/hooks/use-kitchen-tickets"
import { hasActiveKitchenItems, ticketStage, type TicketStage } from "@rms/api-client/kitchen/ticket-stage"
import { MobileTicketCard } from "../kitchen/mobile-ticket-card"

const STAGE_LABELS: Record<TicketStage, string> = { incoming: "Not started", preparing: "Preparing", ready: "Ready to serve" }
const STAGE_ORDER: TicketStage[] = ["incoming", "preparing", "ready"]

export default function StaffPrepQueuePage() {
  const { outletId } = useActiveOutlet(); useKitchenRealtime(outletId); const { data, isLoading } = useKdsBootstrap(outletId); const showSkeleton = useDelayedLoading(isLoading)
  const [now, setNow] = useState(() => Date.now()); useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id) }, [])
  const grouped = useMemo(() => { const buckets: Record<TicketStage, KitchenTicket[]> = { incoming: [], preparing: [], ready: [] }; for (const ticket of data?.tickets ?? []) if (hasActiveKitchenItems(ticket)) buckets[ticketStage(ticket)].push(ticket); return buckets }, [data])
  const totalRemaining = STAGE_ORDER.reduce((sum, stage) => sum + grouped[stage].length, 0)
  return <div className="flex min-h-0 flex-1 flex-col gap-3"><div className="flex items-center justify-between gap-2"><h1 className="text-lg font-semibold">Prep &amp; serve</h1>{totalRemaining > 0 && <Badge variant="secondary">{totalRemaining} active</Badge>}</div>{!outletId ? <p className="text-sm text-muted-foreground">Select an outlet to start.</p> : showSkeleton ? <ListSkeleton count={6} /> : totalRemaining === 0 ? <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center"><ChefHatIcon className="size-8 text-muted-foreground" /><p className="text-sm font-medium">Nothing left to prepare</p></div> : <div className="min-h-0 flex-1 space-y-5 overflow-y-auto">{STAGE_ORDER.map((stage) => grouped[stage].length === 0 ? null : <section key={stage} className="space-y-2"><h2 className="text-sm font-semibold text-muted-foreground">{STAGE_LABELS[stage]} · {grouped[stage].length}</h2><div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">{grouped[stage].map((ticket) => <MobileTicketCard key={ticket.id} ticket={ticket} now={now} canManage={false} canMarkReady={false} canCancel={false} />)}</div></section>)}</div>}</div>
}
