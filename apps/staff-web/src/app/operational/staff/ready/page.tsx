"use client"

import { useState } from "react"
import { BellRingIcon, PackageCheckIcon } from "lucide-react"
import { Badge } from "@rms/ui/badge"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import { useKitchenRealtime } from "@rms/api-client/hooks/use-kitchen-realtime"
import { useServiceRequests } from "@rms/api-client/hooks/use-service-requests"
import { useReadyQueueGroups } from "@/features/waiter/use-ready-queue"
import { ReadyQueue } from "@/app/operational/(operational)/service/ready-queue"
import { ServiceRequestsPanel } from "@/app/operational/(operational)/service/service-requests-panel"

export default function StaffQueuePage() {
  const { outletId } = useActiveOutlet()
  const [tab, setTab] = useState<"ready" | "requests">("ready")
  const { data: requests } = useServiceRequests({ outletId: outletId ?? undefined, status: "pending", limit: 100 })
  const requestCount = requests?.meta.total ?? requests?.data.length ?? 0
  const { readyCount } = useReadyQueueGroups(outletId)
  useKitchenRealtime(outletId)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Queue</h1>
        {outletId && (
          <div className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
            <TabButton active={tab === "ready"} onClick={() => setTab("ready")}>
              <PackageCheckIcon className="size-4" />Ready to deliver
              <Badge variant={readyCount > 0 && tab !== "ready" ? "destructive" : "outline"} className="ml-1 h-5 min-w-5 justify-center px-1 text-[10px]">{readyCount}</Badge>
            </TabButton>
            <TabButton active={tab === "requests"} onClick={() => setTab("requests")}>
              <BellRingIcon className="size-4" />Service requests
              <Badge variant={requestCount > 0 && tab !== "requests" ? "destructive" : "outline"} className="ml-1 h-5 min-w-5 justify-center px-1 text-[10px]">{requestCount}</Badge>
            </TabButton>
          </div>
        )}
      </div>
      {!outletId ? (
        <p className="text-sm text-muted-foreground">Select an outlet to start.</p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {tab === "ready" ? <ReadyQueue outletId={outletId} /> : <ServiceRequestsPanel outletId={outletId} />}
        </div>
      )}
    </div>
  )
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) { return <button type="button" onClick={onClick} aria-pressed={active} className={`flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-semibold transition-all ${active ? "bg-background text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:bg-background/70"}`}>{children}</button> }
