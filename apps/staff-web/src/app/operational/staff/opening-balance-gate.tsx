"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@rms/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@rms/ui/dialog"
import { Input } from "@rms/ui/input"
import { useSetTodayOpeningBalance, useTodayOpeningBalance } from "@rms/api-client/hooks/use-cash-register"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"

export function OpeningBalanceGate({ required }: { required: boolean }) {
  const { outletId } = useActiveOutlet()
  const [amount, setAmount] = useState("")
  const [dismissed, setDismissed] = useState(false)
  const [manuallyOpened, setManuallyOpened] = useState(false)
  const balance = useTodayOpeningBalance(outletId, required)
  const save = useSetTodayOpeningBalance(outletId ?? 0)
  const missingBalance = required && !!outletId && !balance.isLoading && !balance.data?.balance
  const open = manuallyOpened || (missingBalance && !dismissed)

  useEffect(() => {
    setDismissed(false)
  }, [outletId, balance.data?.businessDate])

  useEffect(() => {
    const reopen = () => {
      setDismissed(false)
      setManuallyOpened(true)
    }
    window.addEventListener("open-opening-balance", reopen)
    return () => window.removeEventListener("open-opening-balance", reopen)
  }, [])

  async function handleSave() {
    const value = Number(amount)
    if (!Number.isFinite(value) || value < 0) return
    try {
      await save.mutateAsync(value)
      setManuallyOpened(false)
      toast.success("Opening cash balance saved")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save opening balance")
      balance.refetch()
    }
  }

  if (!outletId) return null
  return (
    <>
      {missingBalance && dismissed && (
        <div className="fixed inset-x-3 top-3 z-[60] mx-auto flex max-w-lg items-center justify-between gap-3 rounded-lg border border-amber-500/50 bg-background p-3 text-sm shadow-lg">
          <span>Today’s opening cash balance is still required.</span>
          <Button size="sm" onClick={() => setDismissed(false)}>Set now</Button>
        </div>
      )}
      <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) { setDismissed(true); setManuallyOpened(false) } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Set today’s opening cash balance</DialogTitle>
          <p className="text-sm text-muted-foreground">Count the cash in the register. This is required once each business day; you can dismiss the prompt and return to it from the reminder.</p>
        </DialogHeader>
        <div className="space-y-2">
          <label htmlFor="operational-opening-cash" className="text-sm font-medium">Opening cash (Rs.)</label>
          <Input id="operational-opening-cash" type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
          {balance.isError && <p className="text-sm text-destructive">Could not check today’s opening balance. Saving will verify it with the server.</p>}
          {save.isError && <p className="text-sm text-destructive">{save.error.message}</p>}
        </div>
        <DialogFooter>
          <Button onClick={handleSave} disabled={save.isPending || !amount || Number(amount) < 0}>
            {save.isPending ? "Saving…" : "Save opening balance"}
          </Button>
        </DialogFooter>
      </DialogContent>
      </Dialog>
    </>
  )
}
