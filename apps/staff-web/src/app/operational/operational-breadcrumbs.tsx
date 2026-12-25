"use client"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { ChevronRightIcon } from "lucide-react"
import { useDiningTable } from "@rms/api-client/hooks/use-dining-tables"
import { useOrder } from "@rms/api-client/hooks/use-orders"

const labels: Record<string, string> = {
  customers: "Customers",
  "dining-areas": "Dining Areas",
  "dining-tables": "Dining Tables",
  floor: "Floor",
  invoices: "Invoices",
  kitchen: "Kitchen",
  notifications: "Notifications",
  orders: "Orders",
  pos: "POS",
  prep: "Prep",
  profile: "Profile",
  ready: "Queue",
  reservations: "Reservations",
  receipt: "Receipt",
  service: "Service",
  tables: "Tables",
  "table-sessions": "Table Sessions",
  transactions: "Transactions",
}

function labelFor(segment: string) {
  if (labels[segment]) return labels[segment]
  if (/^\d+$/.test(segment)) return "Details"
  return segment.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function OperationalBreadcrumbs() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const isStaff = pathname.startsWith("/operational/staff")
  const root = isStaff ? "/operational/staff" : "/operational"
  const route = pathname.slice(root.length).split("/").filter(Boolean)
  const isStaffTableOrder = isStaff && route[0] === "tables"
  const tableIdParam = isStaffTableOrder ? searchParams.get("tableId") : route[0] === "dining-tables" ? route[1] : null
  const tableId = /^\d+$/.test(tableIdParam ?? "") ? Number(tableIdParam) : 0
  const { data: diningTable } = useDiningTable(tableId)
  const orderIdParam = isStaffTableOrder ? searchParams.get("orderId") : null
  const orderId = /^\d+$/.test(orderIdParam ?? "") ? Number(orderIdParam) : 0
  const { data: activeOrder } = useOrder(orderId)
  if (route.length === 0) return null

  // These detail views already show the order number in their own breadcrumb.
  if (
    (route[0] === "orders" && route.length > 1) ||
    (route[0] === "invoices" && route.length > 1) ||
    (route[0] === "pos" && route[1] === "receipt")
  ) return null

  const crumbs = route.map((segment, index) => ({
    label: tableId && index === 1 ? diningTable?.name ?? "Loading…" : labelFor(segment),
    href: `${root}/${route.slice(0, index + 1).join("/")}`,
  }))
  const tableName = diningTable?.name ?? activeOrder?.tableName
  if (isStaffTableOrder && tableName) {
    crumbs.push({ label: tableName, href: `${root}/tables` })
  }

  return (
    <nav aria-label="Breadcrumb" className="mb-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">
      <ol className="flex flex-wrap items-center gap-1.5">
        <li><Link href={root} className="hover:text-foreground">Home</Link></li>
        {crumbs.map((crumb, index) => (
          <li key={`${crumb.href}:${index}`} className="flex items-center gap-1.5">
            <ChevronRightIcon aria-hidden="true" className="size-3.5" />
            {index === crumbs.length - 1 ? (
              <span aria-current="page" className="text-primary">{crumb.label}</span>
            ) : (
              <Link href={crumb.href} className="hover:text-foreground">{crumb.label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
