"use client"

import { useState } from "react"
import { Button } from "@rms/ui/button"
import { Input } from "@rms/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rms/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@rms/ui/table"
import { DataTablePagination } from "@/components/data-table-pagination"
import { useDailyCashTransactions } from "@rms/api-client/hooks/use-cash-register"
import { useTodayOpeningBalance } from "@rms/api-client/hooks/use-cash-register"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import { useCurrentUser } from "@rms/auth/current-user-context"

const PAGE_SIZE = 30
const METHODS = [
  { key: "cash", label: "Cash" },
  { key: "online", label: "QR / Online" },
  { key: "card", label: "Card" },
  { key: "credit", label: "Credit" },
  { key: "other", label: "Other" },
] as const

function businessToday() {
  const today = new Date()
  if (today.getHours() < 1) today.setDate(today.getDate() - 1)
  return today.toLocaleDateString("en-CA")
}

function moveDate(date: string, days: number) {
  const value = new Date(`${date}T12:00:00`)
  value.setDate(value.getDate() + days)
  return value.toLocaleDateString("en-CA")
}

function money(value: unknown) {
  return `Rs. ${Number(value ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export default function StaffTransactionsPage() {
  const { outletId } = useActiveOutlet()
  const user = useCurrentUser()
  const canSetOpeningBalance = user.permissions.includes("cash-register.opening-balance.manage")
  const openingBalance = useTodayOpeningBalance(outletId, canSetOpeningBalance)
  const [date, setDate] = useState(businessToday)
  const [method, setMethod] = useState("all")
  const [page, setPage] = useState(1)
  const today = businessToday()
  const { data, isLoading, isError } = useDailyCashTransactions({
    outletId,
    date,
    method: method === "all" ? undefined : method as "cash" | "card" | "online" | "credit" | "other",
    page,
    limit: PAGE_SIZE,
  })

  function changeDate(nextDate: string) {
    setDate(nextDate)
    setPage(1)
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      <div className="shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold">Transactions</h1>
          {date === today && canSetOpeningBalance && !openingBalance.isLoading && !openingBalance.data?.balance && <Button size="sm" onClick={() => window.dispatchEvent(new Event("open-opening-balance"))}>Set opening balance</Button>}
          {!canSetOpeningBalance && data?.openingBalance == null && <span className="text-xs text-muted-foreground">Opening balance permission required</span>}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Each payment and refund is separate. Business day rolls over at 1:00 AM.</p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => changeDate(moveDate(date, -1))}>Previous day</Button>
        <Input aria-label="Transaction business date" className="h-9 w-40" type="date" value={date} max={today} onChange={(event) => changeDate(event.target.value)} />
        <Button variant="outline" size="sm" disabled={date >= today} onClick={() => changeDate(moveDate(date, 1))}>Next day</Button>
        <Select value={method} onValueChange={(value) => { if (value) { setMethod(value); setPage(1) } }}>
          <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All payment methods</SelectItem>
            {METHODS.map((item) => <SelectItem key={item.key} value={item.key}>{item.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <section aria-label="Daily transaction totals" className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-7">
        <Metric label="Opening balance" value={data?.openingBalance === null || data?.openingBalance === undefined ? "Not set" : money(data.openingBalance)} />
        <Metric label="Total amount" value={data?.summary ? money(data.summary.totalAmount) : "—"} />
        {METHODS.map((item) => <Metric key={item.key} label={item.label} value={data?.summary ? money(data.summary.byMethod[item.key] ?? 0) : "—"} />)}
      </section>

      <div className="thin-scrollbar min-h-0 flex-1 overflow-auto overscroll-contain rounded-lg border">
        {!outletId ? (
          <p className="p-6 text-sm text-muted-foreground">Select an outlet to view transactions.</p>
        ) : isError ? (
          <p className="p-6 text-sm text-destructive">Could not load transactions.</p>
        ) : isLoading ? (
          <p className="p-6 text-sm text-muted-foreground">Loading transactions…</p>
        ) : !data?.data.length ? (
          <p className="p-6 text-sm text-muted-foreground">No transactions for this day and payment method.</p>
        ) : (
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow className="hover:bg-card">
                <TableHead className="h-12 text-base font-bold text-foreground">Time</TableHead>
                <TableHead className="h-12 text-base font-bold text-foreground">Payment #</TableHead>
                <TableHead className="h-12 text-base font-bold text-foreground">Order #</TableHead>
                <TableHead className="h-12 text-base font-bold text-foreground">Type</TableHead>
                <TableHead className="h-12 text-base font-bold text-foreground">Method</TableHead>
                <TableHead className="h-12 text-right text-base font-bold text-foreground">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.map((transaction) => (
                <TableRow key={transaction.id} className="text-sm">
                  <TableCell>{new Date(transaction.paidAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</TableCell>
                  <TableCell className="font-medium">{transaction.paymentNumber}</TableCell>
                  <TableCell>{transaction.orderNumber}</TableCell>
                  <TableCell className="capitalize">{transaction.type}</TableCell>
                  <TableCell>{transaction.method === "online" ? "QR / Online" : <span className="capitalize">{transaction.method}</span>}</TableCell>
                  <TableCell className="text-right font-bold">{money(transaction.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {data && <div className="shrink-0"><DataTablePagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onPageChange={setPage} /></div>}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card px-3 py-2.5">
      <p className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-xl font-bold tabular-nums sm:text-2xl">{value}</p>
    </div>
  )
}
