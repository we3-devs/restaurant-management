"use client"

import { useEffect } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { FormSkeleton } from "@/components/ui/skeletons"
import { useDelayedLoading } from "@/components/ui/use-delayed-loading"
import { useCurrentUser } from "@/lib/auth/current-user-context"
import { useSettingsCategory, useUpdateSettings, type LoyaltySettings } from "@/hooks/use-settings"
import { loyaltySettingsSchema, type LoyaltySettingsInput } from "@/lib/validators/settings"
import { usePageTitle } from "@rms/ui/use-page-title"

const defaultValues: LoyaltySettingsInput = {
  earningTiers: [
    { minSpend: 1, maxSpend: 1000, pointsPerCurrencyUnit: 0.1 },
    { minSpend: 1001, maxSpend: 10000, pointsPerCurrencyUnit: 0.2 },
    { minSpend: 10001, maxSpend: null, pointsPerCurrencyUnit: 0.3 },
  ],
  pointsPerCurrencyUnit: 0,
  minRedemptionPoints: 0,
  maxRedemptionPercent: 0,
  pointExpiryDays: 0,
  welcomeBonusPoints: 0,
  birthdayBonusPoints: 0,
}

export default function LoyaltySettingsPage() {
  const { permissions } = useCurrentUser()
  const canView = permissions.includes("settings.view")
  const canManage = permissions.includes("settings.manage")

  const { data, isLoading } = useSettingsCategory<LoyaltySettings>("loyalty")
  const showSkeleton = useDelayedLoading(isLoading)
  const updateSettings = useUpdateSettings<LoyaltySettings>("loyalty")

  const form = useForm<LoyaltySettingsInput>({
    resolver: zodResolver(loyaltySettingsSchema),
    defaultValues,
  })

  useEffect(() => {
    if (data) {
      form.reset({ ...defaultValues, ...data })
    }
  }, [data, form])

  async function onSubmit(values: LoyaltySettingsInput) {
    try {
      await updateSettings.mutateAsync(values)
      toast.success("Loyalty settings updated")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update settings")
    }
  }

  const earningTiers = form.watch("earningTiers") ?? []

  function updateTier(index: number, key: "minSpend" | "maxSpend" | "pointsPerCurrencyUnit", value: string) {
    const tiers = [...earningTiers]
    tiers[index] = {
      ...tiers[index],
      [key]: value === "" && key === "maxSpend" ? null : Number(value),
    }
    form.setValue("earningTiers", tiers, { shouldDirty: true, shouldValidate: true })
  }

  usePageTitle("Loyalty Settings")

  if (!canView) {
    return <p className="text-sm text-muted-foreground">You do not have access to this page.</p>
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Loyalty Settings</h1>

      {showSkeleton ? (
        <FormSkeleton fields={6} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Points program</CardTitle>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-2">
                  <div>
                    <FormLabel>Points earned by order total</FormLabel>
                    <p className="text-xs text-muted-foreground">The matching tier rate applies to the full order total. Points are rounded down to a whole number.</p>
                  </div>
                  <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 text-xs text-muted-foreground">
                    <span>From (Rs.)</span><span>To (Rs.)</span><span>Points per Rs.</span><span />
                    {earningTiers.map((tier, index) => (
                      <div className="contents" key={index}>
                        <input aria-label={`Tier ${index + 1} minimum spend`} className="h-8 rounded-md border bg-transparent px-2 text-sm text-foreground" type="number" min="0" step="0.01" disabled={!canManage} value={tier.minSpend} onChange={(event) => updateTier(index, "minSpend", event.target.value)} />
                        <input aria-label={`Tier ${index + 1} maximum spend`} className="h-8 rounded-md border bg-transparent px-2 text-sm text-foreground" type="number" min="0" step="0.01" placeholder="No limit" disabled={!canManage} value={tier.maxSpend ?? ""} onChange={(event) => updateTier(index, "maxSpend", event.target.value)} />
                        <input aria-label={`Tier ${index + 1} points per rupee`} className="h-8 rounded-md border bg-transparent px-2 text-sm text-foreground" type="number" min="0" step="0.01" disabled={!canManage} value={tier.pointsPerCurrencyUnit} onChange={(event) => updateTier(index, "pointsPerCurrencyUnit", event.target.value)} />
                        {canManage && <Button type="button" variant="outline" size="sm" onClick={() => form.setValue("earningTiers", earningTiers.filter((_, tierIndex) => tierIndex !== index), { shouldDirty: true, shouldValidate: true })}>Remove</Button>}
                      </div>
                    ))}
                  </div>
                  {canManage && <Button type="button" variant="outline" size="sm" onClick={() => form.setValue("earningTiers", [...earningTiers, { minSpend: 0, maxSpend: null, pointsPerCurrencyUnit: 0 }], { shouldDirty: true, shouldValidate: true })}>Add tier</Button>}
                </div>
                <FormField
                  control={form.control}
                  name="pointsPerCurrencyUnit"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Redemption conversion (points per Rs.)</FormLabel>
                      <FormControl
                        type="number"
                        step="0.01"
                        disabled={!canManage}
                        value={field.value ?? 0}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="minRedemptionPoints"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Minimum redemption points</FormLabel>
                      <FormControl
                        type="number"
                        disabled={!canManage}
                        value={field.value ?? 0}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="maxRedemptionPercent"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Max redemption %</FormLabel>
                      <FormControl
                        type="number"
                        step="0.01"
                        disabled={!canManage}
                        value={field.value ?? 0}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="pointExpiryDays"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Point expiry (days)</FormLabel>
                      <FormControl
                        type="number"
                        disabled={!canManage}
                        value={field.value ?? 0}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="welcomeBonusPoints"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Welcome bonus points</FormLabel>
                      <FormControl
                        type="number"
                        disabled={!canManage}
                        value={field.value ?? 0}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="birthdayBonusPoints"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Birthday bonus points</FormLabel>
                      <FormControl
                        type="number"
                        disabled={!canManage}
                        value={field.value ?? 0}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {canManage && (
                  <div className="col-span-2">
                    <Button type="submit" disabled={isLoading || updateSettings.isPending}>
                      {updateSettings.isPending ? "Saving..." : "Save changes"}
                    </Button>
                  </div>
                )}
              </form>
            </Form>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
