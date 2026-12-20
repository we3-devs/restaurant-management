"use client"

import { useState } from "react"
import { Button } from "@rms/ui/button"
import { Input } from "@rms/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rms/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@rms/ui/table"
import { DataTablePagination } from "@/components/data-table-pagination"
import { useDailyCashTransactions } from "@rms/api-client/hooks/use-cash-register"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"

const PAGE_SIZE = 30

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Transactions</h1>
          <p className="text-sm text-muted-foreground">Each payment or refund is listed separately. Business day rolls over at 1:00 AM.</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => changeDate(moveDate(date, -1))}>Previous day</Button>
        <Input aria-label="Transaction business date" className="h-9 w-40" type="date" value={date} max={today} onChange={(event) => changeDate(event.target.value)} />
        <Button variant="outline" size="sm" disabled={date >= today} onClick={() => changeDate(moveDate(date, 1))}>Next day</Button>
        <Select value={method} onValueChange={(value) => { if (value) { setMethod(value); setPage(1) } }}>
          <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All payment methods</SelectItem>
            <SelectItem value="cash">Cash</SelectItem>
            <SelectItem value="card">Card</SelectItem>
            <SelectItem value="online">QR / Online</SelectItem>
            <SelectItem value="credit">Credit</SelectItem>
            <SelectItem value="other">Other</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {!outletId ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">Select an outlet to view transactions.</p>
      ) : isError ? (
        <p className="rounded-lg border border-destructive/40 p-6 text-sm text-destructive">Could not load transactions.</p>
      ) : isLoading ? (
        <p className="rounded-lg border p-6 text-sm text-muted-foreground">Loading transactions…</p>
      ) : !data?.data.length ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">No transactions for this day and payment method.</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Payment #</TableHead>
                  <TableHead>Order #</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.data.map((transaction) => (
                  <TableRow key={transaction.id}>
                    <TableCell>{new Date(transaction.paidAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</TableCell>
                    <TableCell>{transaction.paymentNumber}</TableCell>
                    <TableCell>{transaction.orderNumber}</TableCell>
                    <TableCell className="capitalize">{transaction.type}</TableCell>
                    <TableCell className="capitalize">{transaction.method === "online" ? "QR / Online" : transaction.method}</TableCell>
                    <TableCell className="text-right font-medium">{money(transaction.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DataTablePagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onPageChange={setPage} />
        </>
      )}
    </div>
  )
}
