"use client"

import { useState } from "react"
import { PlusIcon, SearchIcon, UserIcon } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@rms/ui/badge"
import { Button } from "@rms/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@rms/ui/dialog"
import { Input } from "@rms/ui/input"
import { Label } from "@rms/ui/label"
import { TableSkeleton } from "@rms/ui/skeletons"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@rms/ui/table"
import { useDelayedLoading } from "@rms/ui/use-delayed-loading"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import {
  useCreateCustomer,
  useCustomerOutlets,
  useCustomers,
  useUpdateCustomer,
  type Customer,
} from "@rms/api-client/hooks/use-customers"

/**
 * Quick customer lookup for the counter — mainly used by cashiers to find a
 * returning guest (for loyalty redemption) or add a walk-in on the spot.
 * Deliberately not the dashboard's full data-table (dashboard-web
 * /customers): no pagination controls, no delete, just search + create/edit
 * sized for a phone screen mid-transaction.
 */
export default function StaffCustomersPage() {
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<Customer | null>(null)
  const { data, isLoading } = useCustomers({ search: search || undefined, limit: 50 })
  const showSkeleton = useDelayedLoading(isLoading)
  const customers = data?.data ?? []

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h1 className="text-lg font-semibold">Customers</h1>
          {data && <span className="text-xs text-muted-foreground">{data.meta.total} total</span>}
        </div>
        <NewCustomerDialog />
      </div>

      <div className="relative w-full max-w-lg">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, phone, or email..."
          className="pl-8"
        />
      </div>

      {showSkeleton && <TableSkeleton rows={8} columns={5} />}
      {!showSkeleton && customers.length === 0 && (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {search ? "No customers match your search." : "No customers yet."}
        </p>
      )}

      {!showSkeleton && customers.length > 0 && (
        <div className="overflow-x-auto rounded-xl border bg-card/30">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="min-w-48">Customer</TableHead>
                <TableHead className="min-w-56">Contact</TableHead>
                <TableHead className="whitespace-nowrap">Spent</TableHead>
                <TableHead>Visits</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {customers.map((customer) => (
                <CustomerRow key={customer.id} customer={customer} onSelect={() => setSelected(customer)} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {selected && <CustomerDetailDialog customer={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}

function CustomerRow({ customer, onSelect }: { customer: Customer; onSelect: () => void }) {
  const { outletId } = useActiveOutlet()
  const { data: outlets } = useCustomerOutlets(customer.id)
  const visitCount = outlets?.find((outlet) => outlet.outletId === outletId)?.visitCount ?? 0

  return (
    <TableRow className="cursor-pointer" onClick={onSelect}>
      <TableCell className="font-medium">{customer.name}</TableCell>
      <TableCell>
        <div className="space-y-0.5 text-sm">
          {customer.phone && <p>{customer.phone}</p>}
          {customer.email && <p className="text-xs text-muted-foreground">{customer.email}</p>}
          {!customer.phone && !customer.email && <span className="text-muted-foreground">—</span>}
        </div>
      </TableCell>
      <TableCell className="tabular-nums">Rs. {Number(customer.spent ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
      <TableCell className="tabular-nums">{visitCount.toLocaleString()}</TableCell>
      <TableCell>
        <Badge variant={customer.isActive ? "secondary" : "destructive"}>
          {customer.isActive ? "active" : "inactive"}
        </Badge>
      </TableCell>
    </TableRow>
  )
}

function NewCustomerDialog() {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const createCustomer = useCreateCustomer()

  async function handleCreate() {
    if (name.trim().length < 2) {
      toast.error("Name must be at least 2 characters")
      return
    }
    try {
      await createCustomer.mutateAsync({
        name: name.trim(),
        phone: phone.trim(),
        email: email || undefined,
      })
      toast.success(`Customer "${name}" created`)
      setName("")
      setPhone("")
      setEmail("")
      setOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create customer")
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <PlusIcon className="size-4" />
            New
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New customer</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" />
          </div>
          <div className="space-y-1">
            <Label>Phone (optional)</Label>
            <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="555-0100" />
          </div>
          <div className="space-y-1">
            <Label>Email (optional)</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jane@example.com"
            />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={handleCreate} disabled={createCustomer.isPending} className="w-full">
            {createCustomer.isPending ? "Creating..." : "Create customer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CustomerDetailDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { outletId } = useActiveOutlet()
  const { data: outlets } = useCustomerOutlets(customer.id)
  const updateCustomer = useUpdateCustomer(customer.id)
  const visit = outlets?.find((o) => o.outletId === outletId)

  const [name, setName] = useState(customer.name)
  const [phone, setPhone] = useState(customer.phone ?? "")
  const [email, setEmail] = useState(customer.email ?? "")

  async function handleSave() {
    if (name.trim().length < 2) {
      toast.error("Name must be at least 2 characters")
      return
    }
    try {
      await updateCustomer.mutateAsync({
        name: name.trim(),
        phone: phone || undefined,
        email: email || undefined,
      })
      toast.success("Customer updated")
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update customer")
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserIcon className="size-4" />
            {customer.name}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-input p-2 text-sm">
            <span className="text-muted-foreground">Spent</span>
            <span className="font-medium">Rs. {Number(customer.spent ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-input p-2 text-sm">
            <span className="text-muted-foreground">Visits at this outlet</span>
            <span className="font-medium">{visit?.visitCount ?? 0}</span>
          </div>
          <div className="space-y-1">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Phone</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Email</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={handleSave} disabled={updateCustomer.isPending} className="w-full">
            {updateCustomer.isPending ? "Saving..." : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
