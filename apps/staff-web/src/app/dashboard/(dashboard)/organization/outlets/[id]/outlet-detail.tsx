"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DetailPageSkeleton, NotFoundCard } from "@/components/ui/skeletons"
import { useDelayedLoading } from "@/components/ui/use-delayed-loading"
import { useDeleteOutlet, useOutlet, useUpdateOutlet } from "@/hooks/use-outlets"
import { updateOutletSchema, type UpdateOutletInput } from "@/lib/validators/outlets"
import { usePageTitle } from "@rms/ui/use-page-title"
import { useCurrentUser } from "@/lib/auth/current-user-context"
import { useOperatingHours, useUpdateOperatingHours } from "@rms/api-client/hooks/use-operating-hours"
import { useUploadImage } from "@rms/api-client/hooks/use-uploads"

export function OutletDetail({ outletId }: { outletId: number }) {
  const router = useRouter()
  const { permissions } = useCurrentUser()
  const canManage = permissions.includes("outlets.manage")
  const canViewHours = permissions.includes("settings.view")
  const canManageHours = permissions.includes("settings.manage")
  const { data: outlet, isLoading } = useOutlet(outletId)
  const showSkeleton = useDelayedLoading(isLoading)
  const updateOutlet = useUpdateOutlet(outletId)
  const uploadBankQr = useUploadImage("bank-qr")
  const deleteOutlet = useDeleteOutlet()

  const { data: hours } = useOperatingHours(canViewHours ? outletId : null)
  const updateHours = useUpdateOperatingHours(outletId)
  const [openingTime, setOpeningTime] = useState("")
  const [closingTime, setClosingTime] = useState("")
  const [hoursTimezone, setHoursTimezone] = useState("")
  const [hoursEnabled, setHoursEnabled] = useState(false)

  useEffect(() => {
    if (!hours) return
    setOpeningTime(hours.openingTime ?? "")
    setClosingTime(hours.closingTime ?? "")
    setHoursTimezone(hours.timezone)
    setHoursEnabled(hours.enabled)
  }, [hours])

  async function onSubmitHours() {
    try {
      await updateHours.mutateAsync({ openingTime, closingTime, timezone: hoursTimezone, enabled: hoursEnabled })
      toast.success("Operating hours updated")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update operating hours")
    }
  }

  const form = useForm<UpdateOutletInput>({
    resolver: zodResolver(updateOutletSchema),
    defaultValues: { name: "", qrOrderingMode: "login", qrAccessCheckMode: "either", bankQrCodeUrl: "" },
  })

  useEffect(() => {
    if (outlet) {
      form.reset({
        name: outlet.name,
        qrOrderingMode: outlet.qrOrderingMode,
        qrAccessCheckMode: outlet.qrAccessCheckMode,
        qrAccessLatitude: outlet.qrAccessLatitude ?? undefined,
        qrAccessLongitude: outlet.qrAccessLongitude ?? undefined,
        qrAccessRadiusMeters: outlet.qrAccessRadiusMeters ?? undefined,
        qrAccessAllowedIp: outlet.qrAccessAllowedIp ?? "",
        bankQrCodeUrl: outlet.bankQrCodeUrl ?? "",
      })
    }
  }, [outlet, form])

  const qrOrderingMode = form.watch("qrOrderingMode")
  const qrAccessCheckMode = form.watch("qrAccessCheckMode")
  const needsIp = qrAccessCheckMode === "ip" || qrAccessCheckMode === "either" || qrAccessCheckMode === "both"
  const needsGeofence = qrAccessCheckMode === "geofence" || qrAccessCheckMode === "either" || qrAccessCheckMode === "both"

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      toast.error("Geolocation isn't available in this browser")
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        form.setValue("qrAccessLatitude", pos.coords.latitude, { shouldDirty: true })
        form.setValue("qrAccessLongitude", pos.coords.longitude, { shouldDirty: true })
      },
      () => toast.error("Couldn't get your current location"),
    )
  }

  async function onSubmit(values: UpdateOutletInput) {
    try {
      await updateOutlet.mutateAsync({
        ...values,
        qrAccessAllowedIp: values.qrAccessAllowedIp || undefined,
        bankQrCodeUrl: values.bankQrCodeUrl || null,
      })
      toast.success("Outlet updated")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update outlet")
    }
  }

  async function handleDelete() {
    try {
      await deleteOutlet.mutateAsync(outletId)
      toast.success("Outlet deleted")
      router.push("/dashboard/organization/outlets")
    } catch (error) {
      // 409 (departments/warehouses/orders/etc. still reference it) surfaces the backend's message here.
      toast.error(error instanceof Error ? error.message : "Failed to delete outlet")
    }
  }

  usePageTitle("Outlet Details")

  if (showSkeleton) return <DetailPageSkeleton fields={5} />
  if (!isLoading && !outlet) return <NotFoundCard resource="Outlet" />
  if (!outlet) return null

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">{outlet.name}</h1>
        {canManage && <AlertDialog>
          <AlertDialogTrigger render={<Button variant="destructive">Delete</Button>} />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete outlet &quot;{outlet.name}&quot;?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently deletes any departments and warehouses under this outlet too. If orders,
                reservations, or other records still reference it, the delete will be rejected instead.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={handleDelete}>
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>}
      </div>

      {canManage ? (
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Details</CardTitle>
              </CardHeader>
              <CardContent>
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Name</FormLabel>
                      <FormControl {...field} />
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>QR Ordering</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <FormField
                  control={form.control}
                  name="qrOrderingMode"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Mode</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select a mode" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="login">Customer Login</SelectItem>
                          <SelectItem value="quick_order">Quick Order (No Login)</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormDescription>
                        Customer Login requires phone OTP verification. Quick Order skips sign-in
                        entirely, gated instead by the access checks below.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {qrOrderingMode === "quick_order" && (
                  <>
                    <FormField
                      control={form.control}
                      name="qrAccessCheckMode"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Access check</FormLabel>
                          <Select value={field.value} onValueChange={field.onChange}>
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="Select a check" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="ip">IP only</SelectItem>
                              <SelectItem value="geofence">Geofence only</SelectItem>
                              <SelectItem value="either">Either</SelectItem>
                              <SelectItem value="both">Both</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {needsGeofence && (
                      <div className="space-y-3 rounded-lg border border-border p-3">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium">Geofence</p>
                          <Button type="button" variant="outline" size="sm" onClick={useCurrentLocation}>
                            Use my current location
                          </Button>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <FormField
                            control={form.control}
                            name="qrAccessLatitude"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Latitude</FormLabel>
                                <FormControl
                                  type="number"
                                  step="any"
                                  value={field.value ?? ""}
                                  onChange={(e) => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))}
                                />
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                          <FormField
                            control={form.control}
                            name="qrAccessLongitude"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Longitude</FormLabel>
                                <FormControl
                                  type="number"
                                  step="any"
                                  value={field.value ?? ""}
                                  onChange={(e) => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))}
                                />
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                        <FormField
                          control={form.control}
                          name="qrAccessRadiusMeters"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Radius (meters)</FormLabel>
                              <FormControl
                                type="number"
                                min={1}
                                value={field.value ?? ""}
                                onChange={(e) => field.onChange(e.target.value === "" ? undefined : Number(e.target.value))}
                              />
                              <FormDescription>e.g. 200 for roughly the restaurant&apos;s footprint</FormDescription>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                    )}

                    {needsIp && (
                      <FormField
                        control={form.control}
                        name="qrAccessAllowedIp"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Allowed IP</FormLabel>
                            <FormControl {...field} value={field.value ?? ""} />
                            <FormDescription>
                              The restaurant&apos;s public-facing WAN IP, not a LAN address (e.g. not 192.168.x.x).
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Bank payment QR</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">This image appears on bills printed for this outlet.</p>
                {form.watch("bankQrCodeUrl") && (
                  <img src={form.watch("bankQrCodeUrl")!} alt={`${outlet.name} bank QR code`} className="size-40 rounded border object-contain p-2" />
                )}
                <label className="block text-sm font-medium">
                  {form.watch("bankQrCodeUrl") ? "Replace QR code" : "Upload QR code"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon"
                    className="mt-2 block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5"
                    disabled={uploadBankQr.isPending}
                    onChange={async (event) => {
                      const input = event.currentTarget
                      const file = input.files?.[0]
                      if (!file) return
                      try {
                        const { url } = await uploadBankQr.mutateAsync(file)
                        form.setValue("bankQrCodeUrl", url, { shouldDirty: true })
                        toast.success("Bank QR uploaded. Save changes to apply it to bills.")
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Failed to upload bank QR")
                      } finally {
                        input.value = ""
                      }
                    }}
                  />
                </label>
                {uploadBankQr.isPending && <p className="text-xs text-muted-foreground">Uploading…</p>}
                {form.watch("bankQrCodeUrl") && <Button type="button" size="sm" variant="outline" onClick={() => form.setValue("bankQrCodeUrl", "", { shouldDirty: true })}>Remove QR code</Button>}
              </CardContent>
            </Card>

            <Button type="submit" disabled={updateOutlet.isPending}>
              {updateOutlet.isPending ? "Saving..." : "Save changes"}
            </Button>
          </form>
        </Form>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">Only an admin can edit this outlet.</p>
          </CardContent>
        </Card>
      )}

      {canViewHours && (
        <Card>
          <CardHeader>
            <CardTitle>Operating Hours</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm">
                Opening time
                <input
                  type="time"
                  value={openingTime}
                  onChange={(e) => setOpeningTime(e.target.value)}
                  disabled={!canManageHours}
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                />
              </label>
              <label className="text-sm">
                Closing time
                <input
                  type="time"
                  value={closingTime}
                  onChange={(e) => setClosingTime(e.target.value)}
                  disabled={!canManageHours}
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                />
              </label>
              <label className="col-span-2 text-sm">
                IANA timezone
                <input
                  value={hoursTimezone}
                  onChange={(e) => setHoursTimezone(e.target.value)}
                  disabled={!canManageHours}
                  placeholder="Asia/Kathmandu"
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                />
              </label>
              <label className="col-span-2 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={hoursEnabled}
                  onChange={(e) => setHoursEnabled(e.target.checked)}
                  disabled={!canManageHours}
                />
                Enforce operating hours
              </label>
              {canManageHours && (
                <Button disabled={updateHours.isPending} onClick={onSubmitHours}>
                  {updateHours.isPending ? "Saving..." : "Save operating hours"}
                </Button>
              )}
              {hours && (
                <p className="col-span-2 text-sm text-muted-foreground">
                  Status: {hours.isOpen ? "Open" : "Closed"}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
