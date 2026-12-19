"use client"

import { useEffect } from "react"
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
import { Checkbox } from "@/components/ui/checkbox"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DetailPageSkeleton, NotFoundCard } from "@/components/ui/skeletons"
import { useDelayedLoading } from "@/components/ui/use-delayed-loading"
import {
  useDeleteFoodCategory,
  useFoodCategories,
  useFoodCategory,
  useFoodCategoryWarehouse,
  useSetFoodCategoryWarehouse,
  useUpdateFoodCategory,
} from "@/hooks/use-food-categories"
import { updateFoodCategorySchema, type UpdateFoodCategoryInput } from "@/lib/validators/food-categories"
import { usePageTitle } from "@rms/ui/use-page-title"
import { useCurrentUser } from "@rms/auth/current-user-context"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import { useWarehouses } from "@/hooks/use-warehouses"

export function FoodCategoryDetail({ categoryId }: { categoryId: number }) {
  const router = useRouter()
  const user = useCurrentUser()
  const { outletId, outlets } = useActiveOutlet()
  const canManageWarehouse = user.permissions.includes("food-categories.manage") && user.permissions.includes("warehouses.view")
  const { data: warehouseSelection, isLoading: warehouseSelectionLoading } = useFoodCategoryWarehouse(
    categoryId,
    canManageWarehouse ? outletId : null,
  )
  const { data: warehouses, isLoading: warehousesLoading } = useWarehouses(
    { limit: 100, outletId: outletId ?? undefined },
    canManageWarehouse && outletId !== null,
  )
  const setWarehouse = useSetFoodCategoryWarehouse(categoryId, outletId)
  const { data: category, isLoading } = useFoodCategory(categoryId)
  const showSkeleton = useDelayedLoading(isLoading)
  const { data: categories } = useFoodCategories({ limit: 100 })
  const updateCategory = useUpdateFoodCategory(categoryId)
  const deleteCategory = useDeleteFoodCategory()

  const form = useForm<UpdateFoodCategoryInput>({
    resolver: zodResolver(updateFoodCategorySchema),
    defaultValues: { name: "", parentId: undefined, description: "", isActive: true },
  })

  useEffect(() => {
    if (category) {
      form.reset({
        name: category.name,
        parentId: category.parentId ?? undefined,
        description: category.description ?? "",
        isActive: category.isActive,
      })
    }
  }, [category, form])

  async function onSubmit(values: UpdateFoodCategoryInput) {
    try {
      await updateCategory.mutateAsync(values)
      toast.success("Category updated")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update category")
    }
  }

  async function handleDelete() {
    try {
      await deleteCategory.mutateAsync(categoryId)
      toast.success("Category deleted")
      router.push("/dashboard/menu/food-categories")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete category")
    }
  }

  async function handleWarehouseChange(value: string | null) {
    try {
      await setWarehouse.mutateAsync(value === "default" || value === null ? null : Number(value))
      toast.success("Category warehouse updated")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update category warehouse")
    }
  }

  usePageTitle("Food Category Details")

  if (showSkeleton) return <DetailPageSkeleton fields={4} />
  if (!isLoading && !category) return <NotFoundCard resource="Food category" />
  if (!category) return null

  const otherCategories = (categories?.data ?? []).filter((c) => c.id !== categoryId)

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">{category.name}</h1>
          <p className="text-sm text-muted-foreground">{category.slug}</p>
        </div>
        <AlertDialog>
          <AlertDialogTrigger render={<Button variant="destructive">Delete</Button>} />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete category &quot;{category.name}&quot;?</AlertDialogTitle>
              <AlertDialogDescription>This soft-deletes the category. This cannot be undone from the UI.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={handleDelete}>
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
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
              <FormField
                control={form.control}
                name="parentId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Parent category</FormLabel>
                    <Select
                      value={field.value ? String(field.value) : "none"}
                      onValueChange={(value) => field.onChange(value === "none" ? null : Number(value))}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="No parent" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No parent</SelectItem>
                        {otherCategories.map((c) => (
                          <SelectItem key={c.id} value={String(c.id)}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Description</FormLabel>
                    <FormControl {...field} />
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="isActive"
                render={({ field }) => (
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="isActive"
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                    <Label htmlFor="isActive">Active</Label>
                  </div>
                )}
              />
              <Button type="submit" disabled={updateCategory.isPending}>
                {updateCategory.isPending ? "Saving..." : "Save changes"}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>

      {canManageWarehouse && outletId !== null && (
        <Card>
          <CardHeader>
            <CardTitle>Stock warehouse</CardTitle>
            <p className="text-sm text-muted-foreground">
              {outlets.find((outlet) => outlet.id === outletId)?.name ?? "Selected outlet"}: stock for this category is checked and reserved from this warehouse.
            </p>
          </CardHeader>
          <CardContent>
            <div className="max-w-md space-y-2">
              <Label htmlFor="food-category-warehouse">Warehouse</Label>
              <Select
                value={warehouseSelection?.warehouseId == null ? "default" : String(warehouseSelection.warehouseId)}
                onValueChange={(value) => void handleWarehouseChange(value)}
                disabled={warehouseSelectionLoading || warehousesLoading || setWarehouse.isPending}
              >
                <SelectTrigger id="food-category-warehouse" className="w-full">
                  <SelectValue placeholder="Select a warehouse" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">
                    Use outlet default{warehouseSelection?.effectiveWarehouseName ? ` (${warehouseSelection.effectiveWarehouseName})` : ""}
                  </SelectItem>
                  {warehouses?.data.filter((warehouse) => warehouse.isActive).map((warehouse) => (
                    <SelectItem key={warehouse.id} value={String(warehouse.id)}>
                      {warehouse.name}{warehouse.isDefault ? " (default)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Orders in this category will reserve and deduct inventory from the selected warehouse. Categories using the default follow the outlet’s default warehouse.
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
