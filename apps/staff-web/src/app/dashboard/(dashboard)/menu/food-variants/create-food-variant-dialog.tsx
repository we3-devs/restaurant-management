"use client"

import { useMemo, useState } from "react"
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { useCreateFoodVariant } from "@/hooks/use-food-variants"
import {
  useVariantList,
  type VariantListValue,
} from "@/hooks/use-variant-lists"
import { useAllFoods } from "@/hooks/use-foods"
import { useIngredients } from "@/hooks/use-ingredients"
import { createFoodVariantSchema, type CreateFoodVariantInput } from "@/lib/validators/food-variants"

export function CreateFoodVariantDialog() {
  const [open, setOpen] = useState(false)
  const [foodPickerOpen, setFoodPickerOpen] = useState(false)
  const [foodSearch, setFoodSearch] = useState("")
  const { data: foods, isLoading: foodsLoading } = useAllFoods()
  const { data: ingredients } = useIngredients({ limit: 500 })
  const createFoodVariant = useCreateFoodVariant()

  const form = useForm<CreateFoodVariantInput>({
    resolver: zodResolver(createFoodVariantSchema),
    defaultValues: { foodId: 0, variantId: null, subVariantId: null, name: "", price: 0, inventoryIngredientId: null, isDefault: false },
  })

  // The two global lists — the same values are offered for every food, which is
  // the point of them being global.
  const { data: variants, isLoading: variantsLoading } = useVariantList("variants")
  const { data: subVariants, isLoading: subVariantsLoading } = useVariantList("sub-variants")
  const active = (rows?: VariantListValue[]) => (rows ?? []).filter((r) => r.isActive)
  const filteredFoods = useMemo(() => {
    const search = foodSearch.trim().toLocaleLowerCase()
    return (foods ?? []).filter((food) => food.name.toLocaleLowerCase().includes(search))
  }, [foodSearch, foods])

  async function onSubmit(values: CreateFoodVariantInput) {
    try {
      await createFoodVariant.mutateAsync(values)
      toast.success(`Food item "${values.name}" created`)
      form.reset({ foodId: 0, variantId: null, subVariantId: null, name: "", price: 0, inventoryIngredientId: null, isDefault: false })
      setOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create food item")
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button>Create food item</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create food item</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="foodId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Food</FormLabel>
                  <Popover open={foodPickerOpen} onOpenChange={setFoodPickerOpen}>
                    <PopoverTrigger
                      render={
                        <Button variant="outline" role="combobox" aria-expanded={foodPickerOpen} className="w-full justify-between" disabled={foodsLoading}>
                          {foodsLoading
                            ? "Loading foods…"
                            : foods?.find((food) => food.id === field.value)?.name ?? "Select a food"}
                          <ChevronsUpDownIcon className="ml-2 size-4 shrink-0 opacity-50" />
                        </Button>
                      }
                    />
                    <PopoverContent className="w-72 p-0" align="start">
                      <CommandInput value={foodSearch} onChange={(event) => setFoodSearch(event.target.value)} placeholder="Search foods…" />
                      <CommandList>
                        {filteredFoods.length === 0 ? (
                          <CommandEmpty>{foodsLoading ? "Loading foods…" : "No food found."}</CommandEmpty>
                        ) : filteredFoods.map((food) => (
                          <CommandItem
                            key={food.id}
                            active={food.id === field.value}
                            onClick={() => {
                              field.onChange(food.id)
                              setFoodPickerOpen(false)
                              setFoodSearch("")
                            }}
                          >
                            <CheckIcon className={`size-4 ${food.id === field.value ? "opacity-100" : "opacity-0"}`} />
                            {food.name}
                          </CommandItem>
                        ))}
                      </CommandList>
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />
            {(
              [
                ["variantId", "Variant", active(variants), "e.g. Chicken", variantsLoading],
                ["subVariantId", "Sub-variant", active(subVariants), "e.g. Full", subVariantsLoading],
              ] as const
            ).map(([fieldName, label, options, hint, loading]) => (
              <FormField
                key={fieldName}
                control={form.control}
                name={fieldName}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {label} <span className="text-muted-foreground">({hint})</span>
                    </FormLabel>
                    <Select
                      value={field.value ? String(field.value) : "none"}
                      onValueChange={(value) =>
                        field.onChange(value === "none" ? null : Number(value))
                      }
                    >
                      <SelectTrigger className="w-full" disabled={loading}>
                        <SelectValue placeholder={loading ? "Loading…" : "None"} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {options.map((option) => (
                          <SelectItem key={option.id} value={String(option.id)}>
                            {option.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl placeholder="Large" {...field} />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="price"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Price</FormLabel>
                  <FormControl
                    type="number"
                    step="0.01"
                    value={field.value}
                    onChange={(e) => field.onChange(Number(e.target.value))}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="inventoryIngredientId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Direct inventory item (optional)</FormLabel>
                  <Select value={field.value ? String(field.value) : "none"} onValueChange={(value) => field.onChange(value === "none" ? null : Number(value))}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Not tracked directly" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not tracked directly</SelectItem>
                      {ingredients?.data.map((ingredient) => <SelectItem key={ingredient.id} value={String(ingredient.id)}>{ingredient.name} ({ingredient.code})</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">For beverages, consumables, and other direct-sale items. Each food item tracks its own stock.</p>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="isDefault"
              render={({ field }) => (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="isDefault"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                  <Label htmlFor="isDefault">Default variant for this food</Label>
                </div>
              )}
            />
            <DialogFooter>
              <Button type="submit" disabled={createFoodVariant.isPending}>
                {createFoodVariant.isPending ? "Creating..." : "Create food item"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
