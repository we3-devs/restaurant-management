"use client"

import { usePathname } from "next/navigation"

import { Card, CardContent } from "@rms/ui/card"
import { CardGridSkeleton, LoadingFallback, StatGridSkeleton, TableSkeleton } from "@rms/ui/skeletons"
import { Skeleton } from "@rms/ui/skeleton"

function Heading({ width = "w-36", action = false }: { width?: string; action?: boolean }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <Skeleton className={`h-7 ${width}`} />
      {action && <Skeleton className="h-9 w-28 rounded-md" />}
    </div>
  )
}

function Controls({ count = 2 }: { count?: number }) {
  return <div className="mb-3 flex flex-wrap gap-2">{Array.from({ length: count }).map((_, index) => <Skeleton key={index} className={`h-9 ${index === 0 ? "w-40" : "w-32"} rounded-md`} />)}</div>
}

function OrderCards() {
  return <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">{Array.from({ length: 6 }).map((_, index) => <Card key={index}><CardContent className="space-y-3"><div className="flex justify-between"><Skeleton className="h-4 w-32" /><Skeleton className="h-5 w-20 rounded-full" /></div><Skeleton className="h-4 w-40" /><div className="flex justify-between border-t pt-2"><Skeleton className="h-3 w-20" /><Skeleton className="h-4 w-16" /></div></CardContent></Card>)}</div>
}

function DetailColumns({ invoice = false }: { invoice?: boolean }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
      <Card className={invoice ? "mx-auto w-full max-w-md" : "min-h-[28rem]"}>
        <CardContent className="space-y-4 p-5">
          <Skeleton className="mx-auto h-6 w-36" />
          <Skeleton className="h-20 w-full" />
          {Array.from({ length: invoice ? 5 : 4 }).map((_, index) => <div key={index} className="flex justify-between gap-4 border-b pb-3"><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-20" /></div>)}
        </CardContent>
      </Card>
      <div className="space-y-4"><Card><CardContent className="space-y-3 p-5">{Array.from({ length: 7 }).map((_, index) => <div key={index} className="flex justify-between"><Skeleton className="h-4 w-28" /><Skeleton className="h-4 w-20" /></div>)}</CardContent></Card><Card><CardContent className="space-y-3 p-5"><Skeleton className="h-5 w-24" /><Skeleton className="h-4 w-40" /><Skeleton className="h-4 w-32" /></CardContent></Card></div>
    </div>
  )
}

function KitchenBoard() {
  return <div className="grid gap-3 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, column) => <section key={column} className="min-h-64 rounded-xl border p-3"><div className="mb-3 flex justify-between"><Skeleton className="h-5 w-28" /><Skeleton className="size-6 rounded-full" /></div>{Array.from({ length: 2 }).map((__, row) => <Card key={row} className="mb-2"><CardContent className="space-y-2 p-3"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-1/2" /><Skeleton className="h-8 w-full" /></CardContent></Card>)}</section>)}</div>
}

function MobileKitchenQueue() {
  return <><Controls count={3} /><div className="space-y-3">{Array.from({ length: 5 }).map((_, index) => <Card key={index}><CardContent className="space-y-3 p-3"><div className="flex items-center justify-between"><Skeleton className="h-4 w-32" /><Skeleton className="h-5 w-16 rounded-full" /></div><Skeleton className="h-3 w-2/3" /><div className="flex gap-2"><Skeleton className="h-8 flex-1" /><Skeleton className="h-8 w-24" /></div></CardContent></Card>)}</div></>
}

function StaffTableMap() {
  return <><Heading width="w-40" /><div className="space-y-5">{Array.from({ length: 3 }).map((_, section) => <section key={section} className="space-y-3 rounded-xl border p-3 sm:p-4"><Skeleton className="h-5 w-28" /><div className="flex flex-wrap gap-3">{Array.from({ length: 5 }).map((__, index) => <Card key={index} className="w-36"><CardContent className="flex h-32 flex-col items-center justify-center gap-2 p-3"><Skeleton className="h-4 w-16" /><Skeleton className="h-3 w-14" /><Skeleton className="h-3 w-20" /></CardContent><div className="border-t p-3"><Skeleton className="mx-auto h-4 w-16" /></div></Card>)}</div></section>)}</div></>
}

function QueueSkeleton() {
  return <><div className="mb-3 flex gap-2">{Array.from({ length: 2 }).map((_, index) => <Skeleton key={index} className="h-10 w-48 rounded-md" />)}</div><div className="flex min-h-64 flex-1 items-start rounded-xl border p-3"><div className="w-full space-y-3">{Array.from({ length: 3 }).map((_, index) => <Card key={index}><CardContent className="flex items-center justify-between p-4"><Skeleton className="h-4 w-40" /><Skeleton className="h-8 w-24" /></CardContent></Card>)}</div></div></>
}

function PosSkeleton() {
  return <><Heading action /><Controls count={3} /><div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]"><CardGridSkeleton count={8} className="grid-cols-2 md:grid-cols-3 xl:grid-cols-4" /><Card className="min-h-64"><CardContent className="space-y-3 p-4"><Skeleton className="h-5 w-32" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="mt-6 h-10 w-full" /></CardContent></Card></div></>
}

function StaffTransactions() {
  return <><Controls count={4} /><div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-8">{Array.from({ length: 8 }).map((_, index) => <Card key={index}><CardContent className="space-y-2 p-3"><Skeleton className="h-3 w-16" /><Skeleton className="h-5 w-24" /></CardContent></Card>)}</div><TableSkeleton rows={8} columns={6} /></>
}

function OperationalRouteSkeleton() {
  const pathname = usePathname() ?? ""
  const isStaff = pathname.startsWith("/operational/staff")
  const route = pathname.replace(isStaff ? "/operational/staff" : "/operational", "").split("/").filter(Boolean)
  const first = route[0] ?? "home"
  const isDetail = route.length > 1 && !["pos", "staff"].includes(first)

  let content: React.ReactNode
  if (isStaff && first === "orders" && isDetail) {
    content = <><Heading width="w-64" action /><DetailColumns /></>
  } else if (isStaff && first === "orders") {
    content = <><Heading width="w-40" action /><Controls /><OrderCards /></>
  } else if (isStaff && first === "customers") {
    content = <><Heading action /><Controls count={1} /><TableSkeleton rows={8} columns={5} /></>
  } else if (isStaff && first === "transactions") {
    content = <><Heading width="w-48" action /><StaffTransactions /></>
  } else if (isStaff && first === "kitchen") {
    content = <><Heading width="w-32" /><MobileKitchenQueue /></>
  } else if (isStaff && first === "prep") {
    content = <><Heading width="w-36" /><div className="space-y-3">{Array.from({ length: 5 }).map((_, index) => <Card key={index}><CardContent className="space-y-2 p-3"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-28" /></CardContent></Card>)}</div></>
  } else if (isStaff && first === "ready") {
    content = <><Heading width="w-24" action /><QueueSkeleton /></>
  } else if (isStaff && first === "tables") {
    content = <StaffTableMap />
  } else if (isStaff && first === "profile") {
    content = <><Heading width="w-28" /><Card><CardContent className="space-y-4 p-5">{Array.from({ length: 5 }).map((_, index) => <div key={index} className="space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-9 w-full" /></div>)}</CardContent></Card></>
  } else if (first === "invoices" || (first === "pos" && route[1] === "receipt")) {
    content = <><Heading width="w-48" action /><DetailColumns invoice /></>
  } else if (first === "pos") {
    content = <PosSkeleton />
  } else if (first === "kitchen") {
    content = <><Heading width="w-32" /><Controls count={3} /><KitchenBoard /></>
  } else if (first === "service") {
    content = <><Heading width="w-32" /><QueueSkeleton /></>
  } else if ((first === "orders" || first === "table-sessions" || first === "reservations" || first === "dining-tables" || first === "dining-areas") && isDetail) {
    content = <><Heading width="w-64" action /><DetailColumns /></>
  } else if (first === "floor" || first === "dining-tables" || first === "dining-areas") {
    content = <><Heading width="w-40" action /><Controls /><CardGridSkeleton count={8} className="grid-cols-2 sm:grid-cols-3 xl:grid-cols-4" /></>
  } else if (first === "notifications") {
    content = <><Heading width="w-44" action /><div className="space-y-3">{Array.from({ length: 7 }).map((_, index) => <Card key={index}><CardContent className="flex items-start gap-3 p-4"><Skeleton className="size-5 shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-4/5" /><Skeleton className="h-3 w-16" /></div></CardContent></Card>)}</div></>
  } else if (first === "orders" || first === "table-sessions" || first === "reservations" || first === "dining-tables" || first === "dining-areas") {
    content = <><Heading width="w-40" action /><Controls /><TableSkeleton rows={8} columns={first === "orders" ? 6 : 5} /></>
  } else {
    content = <><Heading width="w-40" action /><StatGridSkeleton count={4} /><TableSkeleton rows={5} columns={4} /></>
  }

  return <LoadingFallback><div role="status" aria-busy="true" aria-label="Loading page" className="flex min-h-0 flex-1 flex-col">{content}</div></LoadingFallback>
}

export default OperationalRouteSkeleton
