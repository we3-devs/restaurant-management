"use client"

import { useState } from "react"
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
    limit: 1,
  })
  const expenses = useExpenses(outletId, date)
  const regularExpenses = (expenses.data ?? []).filter((item) => item.kind !== "refund")
  const expenseTotal = regularExpenses.reduce((sum, item) => sum + Number(item.amount), 0)
  const cashExpenseTotal = regularExpenses.filter((item) => item.method === "cash").reduce((sum, item) => sum + Number(item.amount), 0)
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
      <div className="shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold">Transactions</h1>
          <Button size="sm" onClick={() => setShowExpenseForm((open) => !open)}>Add expense</Button>
          {date === today && !isLoading && data?.openingBalance == null && <Button size="sm" onClick={() => window.dispatchEvent(new Event("open-opening-balance"))}>Set opening balance</Button>}
        </div>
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
        <Metric
          label="Opening balance"
          value={dailyTotals?.openingBalance == null ? "Not set" : money(dailyTotals.openingBalance)}
          action={date === today && !isLoading && data?.openingBalance == null ? <Button size="sm" variant="outline" onClick={() => window.dispatchEvent(new Event("open-opening-balance"))}>Set now</Button> : undefined}
        />
        <Metric label="Total amount" value={dailyTotals?.summary ? money(dailyTotals.summary.totalAmount + (dailyTotals.openingBalance ?? 0) - expenseTotal) : "—"} />
        {METHODS.map((item) => {
          const methodTotal = dailyTotals?.summary?.byMethod[item.key] ?? 0
          const total = item.key === "cash" ? methodTotal + (dailyTotals?.openingBalance ?? 0) - cashExpenseTotal : methodTotal
          return <Metric key={item.key} label={item.label} value={dailyTotals?.summary ? money(total) : "—"} />
        })}
      </section>

      {showExpenseForm && <form className="grid shrink-0 gap-2 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(event) => { event.preventDefault(); if (!outletId || !category) return; createExpense.mutate({ expenseDate: businessToday(), category, description, amount: Number(amount), method: expenseMethod as "cash" | "card" | "online" | "other" }, { onSuccess: () => { setCategory(""); setDescription(""); setAmount(""); setShowExpenseForm(false) } }) }}>
        <Select value={category} onValueChange={(value) => value && setCategory(value)}><SelectTrigger aria-label="Expense category"><SelectValue placeholder="Select expense category *" /></SelectTrigger><SelectContent>{EXPENSE_CATEGORIES.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
        <Input aria-label="Expense description" placeholder="Description" value={description} onChange={(event) => setDescription(event.target.value)} required maxLength={500} />
        <Input aria-label="Expense amount" type="number" min="0.01" step="0.01" placeholder="Amount" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        <Select value={expenseMethod} onValueChange={(value) => value && setExpenseMethod(value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["cash", "card", "online", "other"].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select>
        <Button type="submit" disabled={!outletId || !category || createExpense.isPending}>{createExpense.isPending ? "Saving…" : "Save expense"}</Button>
        {createExpense.isError && <p className="text-sm text-destructive sm:col-span-2 lg:col-span-5">Could not save expense.</p>}
      </form>}

      {(expenses.isLoading || regularExpenses.length > 0) && <section className="shrink-0 rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b px-3 py-2"><h2 className="font-semibold">Expenses</h2><span className="text-sm text-muted-foreground">{money(expenseTotal)}</span></div>
        {expenses.isLoading ? <p className="p-3 text-sm text-muted-foreground">Loading expenses…</p> : <div className="max-h-40 overflow-auto">{regularExpenses.map((expense) => <div key={expense.id} className="flex items-center justify-between gap-3 border-b px-3 py-2 text-sm last:border-0"><span className="min-w-0"><strong>{expense.category}</strong><span className="ml-2 text-muted-foreground">{expense.description}</span></span><strong className="shrink-0 font-semibold text-destructive">−{money(expense.amount)}</strong></div>)}</div>}
      </section>}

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
              {data.data.map((transaction) => {
                const isRefund = transaction.type === "refund"
                return <TableRow key={transaction.id} className={`text-sm ${isRefund ? "bg-destructive/[0.04]" : "bg-emerald-500/[0.04]"}`}>
                  <TableCell>{new Date(transaction.paidAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</TableCell>
                  <TableCell className="font-medium">{transaction.paymentNumber}</TableCell>
                  <TableCell>{transaction.orderNumber}</TableCell>
                  <TableCell><span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${isRefund ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"}`}>{isRefund ? "Refund" : "Payment"}</span></TableCell>
                  <TableCell>{transaction.method === "online" ? "QR / Online" : <span className="capitalize">{transaction.method}</span>}</TableCell>
                  <TableCell className={`text-right font-bold ${isRefund ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>{isRefund ? "−" : "+"}{money(transaction.amount)}</TableCell>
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

function Metric({ label, value, action }: { label: string; value: string; action?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card px-3 py-2.5">
      <p className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <p className="truncate text-xl font-bold tabular-nums sm:text-2xl">{value}</p>
        {action}
      </div>
    </div>
  )
}
