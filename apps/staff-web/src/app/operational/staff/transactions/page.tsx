"use client"

import { useState } from "react"
import Link from "next/link"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { Button } from "@rms/ui/button"
import { Input } from "@rms/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rms/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@rms/ui/table"
import { DataTablePagination } from "@/components/data-table-pagination"
import { useDailyCashTransactions } from "@rms/api-client/hooks/use-cash-register"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import { useCreateExpense, useExpenses } from "@rms/api-client/hooks/use-expenses"

// Keep a full business day's ledger together in the common case so entries
// don't appear to vanish when switching from a method filter back to All.
const PAGE_SIZE = 500
const METHODS = [
  { key: "cash", label: "Cash" },
  { key: "online", label: "QR / Online" },
  { key: "card", label: "Card" },
  { key: "credit", label: "Credit" },
  { key: "other", label: "Other" },
] as const

const EXPENSE_CATEGORIES = [
  "Food & Beverage Supplies", "Kitchen & Cooking Supplies", "Guest Room Supplies",
  "Housekeeping & Cleaning", "Laundry", "Salaries & Wages", "Staff Meals",
  "Rent & Property", "Electricity", "Water", "Gas & Fuel", "Internet & Telephone",
  "Repairs & Maintenance", "Furniture & Equipment", "Licenses & Permits",
  "Taxes & Fees", "Marketing & Advertising", "Transport & Delivery",
  "Office & Administration", "Security", "Insurance", "Waste Disposal", "Other",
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
  const [date, setDate] = useState(businessToday)
  const [method, setMethod] = useState("all")
  const [page, setPage] = useState(1)
  const today = businessToday()
  const { data, isLoading, isError } = useDailyCashTransactions({
    outletId,
    date,
    method: method as "all" | "cash" | "card" | "online" | "credit" | "other",
    page,
    limit: PAGE_SIZE,
  })
  const { data: dailyTotals } = useDailyCashTransactions({
    outletId,
    date,
    page: 1,
    limit: PAGE_SIZE,
  })
  const expenses = useExpenses(outletId, date)
  const regularExpenses = (expenses.data ?? []).filter((item) => item.kind !== "refund")
  const expenseTotal = regularExpenses.reduce((sum, item) => sum + Number(item.amount), 0)
  const paymentRows = method === "all" && data ? data.data : (dailyTotals?.data ?? [])
  const paymentsByMethod = paymentRows.reduce<Record<string, number>>((totals, transaction) => {
    const sign = transaction.type === "refund" ? -1 : 1
    totals[transaction.method] = (totals[transaction.method] ?? 0) + sign * Number(transaction.amount)
    return totals
  }, {})
  const paymentTotal = Object.values(paymentsByMethod).reduce((sum, amount) => sum + amount, 0)
  const ledgerRows = [
    ...(data?.data ?? []).map((transaction) => ({ kind: "transaction" as const, transaction, at: transaction.paidAt })),
    ...regularExpenses
      .filter((expense) => method === "all" || expense.method.toLowerCase() === method)
      .map((expense) => ({ kind: "expense" as const, expense, at: expense.createdAt })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
  const createExpense = useCreateExpense(outletId ?? 0)
  const [showExpenseForm, setShowExpenseForm] = useState(false)
  const [category, setCategory] = useState("")
  const [description, setDescription] = useState("")
  const [amount, setAmount] = useState("")
  const [expenseMethod, setExpenseMethod] = useState("cash")

  function changeDate(nextDate: string) {
    setDate(nextDate)
    setPage(1)
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => changeDate(moveDate(date, -1))}><ChevronLeftIcon /></Button>
        <Input aria-label="Transaction business date" className="h-9 w-40" type="date" value={date} max={today} onChange={(event) => changeDate(event.target.value)} />
        <Button variant="outline" size="icon" aria-label="Next day" disabled={date >= today} onClick={() => changeDate(moveDate(date, 1))}><ChevronRightIcon /></Button>
        <Select value={method} onValueChange={(value) => { if (value) { setMethod(value); setPage(1) } }}>
          <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All payment methods</SelectItem>
            {METHODS.map((item) => <SelectItem key={item.key} value={item.key}>{item.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <p className="ml-auto shrink-0 text-xs text-muted-foreground">Opening balance <span className="font-medium text-foreground">{dailyTotals?.openingBalance == null ? "Not set" : money(dailyTotals.openingBalance)}</span></p>
        <Button size="sm" onClick={() => setShowExpenseForm((open) => !open)}>Add expense</Button>
        {date === today && !isLoading && data?.openingBalance == null && <Button size="sm" variant="outline" onClick={() => window.dispatchEvent(new Event("open-opening-balance"))}>Set opening balance</Button>}
      </div>
      <section aria-label="Daily transaction totals" className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-8">
        <Metric label="Gross" value={dailyTotals ? money(paymentTotal + (dailyTotals.openingBalance ?? 0)) : "—"} />
        {METHODS.map((item) => {
          const methodTotal = paymentsByMethod[item.key] ?? 0
          const openingCash = item.key === "cash" ? dailyTotals?.openingBalance ?? 0 : 0
          const value = methodTotal + openingCash
          return <Metric key={item.key} label={item.label} value={dailyTotals ? money(value) : "—"} />
        })}
        <Metric label="Expenses" value={`−${money(expenseTotal)}`} negative />
        <Metric label="Net total" value={dailyTotals ? money(paymentTotal + (dailyTotals.openingBalance ?? 0) - expenseTotal) : "—"} />
      </section>

      {showExpenseForm && <form className="grid shrink-0 gap-2 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(event) => { event.preventDefault(); if (!outletId || !category) return; createExpense.mutate({ expenseDate: businessToday(), category, description, amount: Number(amount), method: expenseMethod as "cash" | "card" | "online" | "other" }, { onSuccess: () => { setCategory(""); setDescription(""); setAmount(""); setShowExpenseForm(false) } }) }}>
        <Select value={category} onValueChange={(value) => value && setCategory(value)}><SelectTrigger aria-label="Expense category"><SelectValue placeholder="Select expense category *" /></SelectTrigger><SelectContent>{EXPENSE_CATEGORIES.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
        <Input aria-label="Expense description" placeholder="Description" value={description} onChange={(event) => setDescription(event.target.value)} required maxLength={500} />
        <Input aria-label="Expense amount" type="number" min="0.01" step="0.01" placeholder="Amount" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        <Select value={expenseMethod} onValueChange={(value) => value && setExpenseMethod(value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["cash", "card", "online", "other"].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
        <Button type="submit" disabled={!outletId || !category || createExpense.isPending}>{createExpense.isPending ? "Saving…" : "Save expense"}</Button>
        {createExpense.isError && <p className="text-sm text-destructive sm:col-span-2 lg:col-span-5">Could not save expense.</p>}
      </form>}

      <div className="thin-scrollbar min-h-0 flex-1 overflow-auto overscroll-contain rounded-lg border">
        {!outletId ? (
          <p className="p-6 text-sm text-muted-foreground">Select an outlet to view transactions.</p>
        ) : isError ? (
          <p className="p-6 text-sm text-destructive">Could not load transactions.</p>
        ) : isLoading || expenses.isLoading ? (
          <p className="p-6 text-sm text-muted-foreground">Loading transactions…</p>
        ) : !ledgerRows.length ? (
          <p className="p-6 text-sm text-muted-foreground">No transactions for this day and payment method.</p>
        ) : (
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow className="hover:bg-card">
                <TableHead className="h-10 text-sm font-semibold text-foreground">Time</TableHead>
                <TableHead className="h-10 text-sm font-semibold text-foreground">Reference</TableHead>
                <TableHead className="h-10 text-sm font-semibold text-foreground">Order / expense</TableHead>
                <TableHead className="h-10 text-sm font-semibold text-foreground">Type</TableHead>
                <TableHead className="h-10 text-sm font-semibold text-foreground">Method</TableHead>
                <TableHead className="h-10 text-right text-sm font-semibold text-foreground">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ledgerRows.map((row) => {
                if (row.kind === "expense") {
                  const { expense } = row
                  return <TableRow key={`expense-${expense.id}`} className="text-sm">
                    <TableCell>{new Date(expense.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</TableCell>
                    <TableCell className="font-medium">EXP-{expense.id}</TableCell>
                    <TableCell><span className="font-medium">{expense.category}</span>{expense.description ? <span className="ml-2 text-muted-foreground">· {expense.description}</span> : null}</TableCell>
                    <TableCell><span className="font-medium text-destructive">Expense</span></TableCell>
                    <TableCell className="capitalize">{expense.method === "online" ? "QR / Online" : expense.method}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums text-destructive">−{money(expense.amount)}</TableCell>
                  </TableRow>
                }
                const { transaction } = row
                const isRefund = transaction.type === "refund"
                return <TableRow key={`payment-${transaction.id}`} className="text-sm">
                  <TableCell>{new Date(transaction.paidAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</TableCell>
                  <TableCell className="font-medium">{transaction.paymentNumber}</TableCell>
                  <TableCell><Link className="text-primary hover:underline" href={`/operational/staff/orders/${transaction.orderId}`}>{transaction.orderNumber}</Link></TableCell>
                  <TableCell><span className={isRefund ? "font-medium text-destructive" : "text-muted-foreground"}>{isRefund ? "Refund" : "Payment"}</span></TableCell>
                  <TableCell>{transaction.method === "online" ? "QR / Online" : <span className="capitalize">{transaction.method}</span>}</TableCell>
                  <TableCell className={`text-right font-semibold tabular-nums ${isRefund ? "text-destructive" : ""}`}>{isRefund ? "−" : "+"}{money(transaction.amount)}</TableCell>
                </TableRow>
              })}
            </TableBody>
          </Table>
        )}
      </div>

      {data && <div className="shrink-0"><DataTablePagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onPageChange={setPage} /></div>}
    </div>
  )
}

function Metric({ label, value, negative = false }: { label: string; value: string; negative?: boolean }) {
  return <div className="min-w-0 rounded-lg border bg-card px-3 py-2"><p className="truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className={`mt-0.5 truncate text-sm font-semibold tabular-nums ${negative ? "text-destructive" : ""}`}>{value}</p></div>
}

