"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { MoreVerticalIcon } from "lucide-react"

import { cn } from "@rms/ui/cn"
import { useCurrentUser } from "@rms/auth/current-user-context"
import type { DiningTable } from "@rms/api-client/hooks/use-dining-tables"
import { TableActionsDialog } from "./table-actions-dialog"

const STATUS_STYLES: Record<string, string> = {
  available: "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  occupied: "border-destructive bg-destructive/10 text-destructive",
  reserved: "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  cleaning: "border-muted bg-muted text-muted-foreground",
  inactive: "border-muted bg-muted/50 text-muted-foreground opacity-60",
}

export function TableCard({
  table,
  customerName,
  arrivingAt,
  basePath = "/operational/pos",
}: {
  table: DiningTable
  customerName?: string
  arrivingAt?: string
  /** Where tapping the card navigates for order-taking — desktop POS by default, staff mobile passes its own route. */
  basePath?: string
}) {
  const router = useRouter()
  const user = useCurrentUser()
  const [open, setOpen] = useState(false)

  // Waiters have nothing to do on a free table beyond tapping it to seat a
  // walk-in — reserving/QR/start-sale are cashier/manager tools, so skip the
  // menu entirely rather than show an empty-feeling dialog.
  const isWaiter = user.positionSlugs.includes("waiter")
  const showMenu = !(isWaiter && table.status === "available")

  return (
    <>
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            // Waiters and cashiers use the same staff order-taking page. The
            // overflow button remains the place for role-specific actions.
            router.push(`${basePath}?tableId=${table.id}&startSaleKey=${Date.now()}`)
          }}
          className={cn(
            "flex w-full flex-col items-center justify-center gap-0.5 rounded-lg border-2 p-2 text-center transition-colors hover:opacity-80 sm:gap-1 sm:p-4",
            STATUS_STYLES[table.status] ?? STATUS_STYLES.available,
          )}
        >
          <span className="text-xs font-semibold sm:text-sm">{table.name}</span>
          <span className="text-[10px] capitalize sm:text-xs">
            {table.status === "occupied" && customerName ? `occupied · ${customerName}` : table.status}
          </span>
          <span className="text-[10px] opacity-75 sm:text-xs">seats {table.capacity}</span>
        </button>
        {arrivingAt && (
          <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full border border-amber-500/50 bg-amber-500 px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-white shadow-sm">
            Arriving {new Date(arrivingAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
        {showMenu && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setOpen(true)
            }}
            aria-label="More table actions"
            className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-md text-current opacity-60 hover:bg-black/10 hover:opacity-100"
          >
            <MoreVerticalIcon className="size-4" />
          </button>
        )}
      </div>
      {open && <TableActionsDialog table={table} onClose={() => setOpen(false)} basePath={basePath} />}
    </>
  )
}
