"use client"

import { useState } from "react"
import { CheckCircle2Icon, ChefHatIcon, ClockIcon, PackageCheckIcon } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@rms/ui/badge"
import { Button } from "@rms/ui/button"
import { Card } from "@rms/ui/card"
import { ListSkeleton } from "@rms/ui/skeletons"
import { useMarkOrderReadyItemServed, useMarkOrderReadyItemsServed } from "@rms/api-client/hooks/use-orders"
import { useReadyQueueGroups, type ReadyGroup } from "@/features/waiter/use-ready-queue"
import { elapsedMinutes } from "@rms/api-client/kitchen/ticket-stage"

export function ReadyQueue({ outletId }: { outletId: number }) {
  const { groups, readyCount, now, isLoading } = useReadyQueueGroups(outletId)

  if (isLoading) {
    return <ListSkeleton count={2} />
  }

  if (groups.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-center">
        <CheckCircle2Icon className="size-8 text-muted-foreground" />
        <p className="text-sm font-medium">Ready queue is clear</p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-3 px-0.5 pb-8 pt-2 lg:grid-cols-2">
      {groups.map((group) => (
        <ReadyGroupCard key={group.orderId} group={group} now={now} outletId={outletId} />
      ))}
    </div>
  )
}

function ReadyGroupCard({
  group,
  now,
  outletId,
}: {
  group: ReadyGroup
  now: number
  outletId: number
}) {
  const markServed = useMarkOrderReadyItemServed(group.orderId, outletId)
  const markAllServed = useMarkOrderReadyItemsServed(group.orderId, outletId)
  const [confirming, setConfirming] = useState<number | null>(null)
  // markServed is one shared mutation instance for every item in this card
  // (mutateAsync can run several calls concurrently, but its own .isPending
  // reflects "at least one is in flight" across all of them) — tracking
  // per-item pending state here instead of trusting the shared flag is what
  // lets staff tap "Deliver" on several items at once instead of every other
  // button in the card locking up while one item's request is in flight.
  const [pendingItemIds, setPendingItemIds] = useState<Set<number>>(new Set())

  async function handleDeliver(itemId: number) {
    setPendingItemIds((prev) => new Set(prev).add(itemId))
    try {
      await markServed.mutateAsync(itemId)
      setConfirming(null)
      toast.success("Item delivered")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to mark delivered")
    } finally {
      setPendingItemIds((prev) => {
        const next = new Set(prev)
        next.delete(itemId)
        return next
      })
    }
  }

  async function handleDeliverAll() {
    try {
      await markAllServed.mutateAsync()
      setConfirming(null)
      toast.success("All ready items delivered")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to mark all items delivered")
    }
  }

  return (
    <Card className="gap-3 p-4 ring-1 ring-emerald-500/30">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-base font-semibold leading-tight">{group.tableName}</p>
          </div>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <ClockIcon className="size-3" />
            Ready {elapsedMinutes(group.earliestReadyAt, now)}m ago
          </p>
        </div>
        <Button
          size="sm"
          disabled={markAllServed.isPending || pendingItemIds.size > 0}
          onClick={handleDeliverAll}
        >
          <PackageCheckIcon />
          {markAllServed.isPending ? "Delivering..." : "Deliver all"}
        </Button>
      </div>

      <ul className="space-y-1">
        {group.itemLabels.map((item) => (
          <li
            key={item.id}
            className="flex items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-sm"
          >
            <ChefHatIcon className="size-3.5 shrink-0 text-emerald-500" />
            <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
            {confirming === item.id ? (
              <div className="flex shrink-0 items-center gap-1">
                <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>Cancel</Button>
                <Button
                  size="sm"
                  disabled={pendingItemIds.has(item.id) || markAllServed.isPending}
                  onClick={() => handleDeliver(item.id)}
                >
                  <PackageCheckIcon /> {pendingItemIds.has(item.id) ? "Delivering..." : "Confirm"}
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={pendingItemIds.has(item.id) || markAllServed.isPending}
                onClick={() => setConfirming(item.id)}
              >
                <PackageCheckIcon /> Deliver
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}
