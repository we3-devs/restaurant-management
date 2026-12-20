"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@rms/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@rms/ui/dialog"
import { Input } from "@rms/ui/input"
import { useSetTodayOpeningBalance, useTodayOpeningBalance } from "@rms/api-client/hooks/use-cash-register"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"

export function OpeningBalanceGate({ required }: { required: boolean }) {
  const { outletId } = useActiveOutlet()
  const [amount, setAmount] = useState("")
  const balance = useTodayOpeningBalance(outletId, required)
  const save = useSetTodayOpeningBalance(outletId ?? 0)
  const open = required && !!outletId && !balance.isLoading && !balance.data?.balance

  async function handleSave() {
    const value = Number(amount)
    if (!Number.isFinite(value) || value < 0) return
    try {
      await save.mutateAsync(value)
      toast.success("Opening cash balance saved")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save opening balance")
      balance.refetch()
    }
  }

  if (!required || !outletId) return null
  return (
    <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Set today’s opening cash balance</DialogTitle>
          <p className="text-sm text-muted-foreground">Count the cash in the register before using Operational. You must save this once each business day.</p>
        </DialogHeader>
        <div className="space-y-2">
          <label htmlFor="operational-opening-cash" className="text-sm font-medium">Opening cash (Rs.)</label>
          <Input id="operational-opening-cash" type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
          {balance.isError && <p className="text-sm text-destructive">Could not check today’s opening balance. Saving will verify it with the server.</p>}
        </div>
        <DialogFooter>
          <Button onClick={handleSave} disabled={save.isPending || !amount || Number(amount) < 0}>
            {save.isPending ? "Saving…" : "Save opening balance"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
