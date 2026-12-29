"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { toast } from "sonner"
import { MinusIcon, PlusIcon, SearchIcon, UtensilsIcon } from "lucide-react"

import { Badge } from "@rms/ui/badge"
import { Card, CardContent } from "@rms/ui/card"
import { Input } from "@rms/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@rms/ui/select"
import { CardGridSkeleton } from "@rms/ui/skeletons"
import { useMenu } from "@rms/api-client/hooks/use-menu"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import type { Food } from "@rms/api-client/hooks/use-foods"
import { useLocalCartContext } from "./local-cart-context"
import { VariantPickerDialog } from "./variant-picker-dialog"

const ROW_HEIGHT = 208
const ROW_GAP = 12

function useColumnCount() {
  const [columns, setColumns] = useState(2)
  useEffect(() => {
    function update() {
      if (window.innerWidth >= 1024) setColumns(4)
      else if (window.innerWidth >= 640) setColumns(3)
      else setColumns(2)
    }
    update()
    window.addEventListener("resize", update)
    return () => window.removeEventListener("resize", update)
  }, [])
  return columns
}

export function FoodGrid({ categoryId, onCategoryChange }: { categoryId: number | null; onCategoryChange: (categoryId: number | null) => void }) {
  const [search, setSearch] = useState("")
  const [variantFood, setVariantFood] = useState<Food | null>(null)
  const [quantityDrafts, setQuantityDrafts] = useState<Record<number, string>>({})
  const { outletId } = useActiveOutlet()
  const { data: menu, isLoading } = useMenu(outletId)
  const localCart = useLocalCartContext()

  const columns = useColumnCount()
  const scrollRef = useRef<HTMLDivElement>(null)
  const items = useMemo(() => {
    const normalized = search.trim().toLowerCase()
    // A food with no active food item (variant) can't actually be added to
    // the cart — handleAdd would just fail with a toast — so it's dropped
    // from the grid instead of showing as a dead tile.
    const orderableFoodIds = new Set((menu?.foodVariants ?? []).map((variant) => variant.foodId))
    return (menu?.foods ?? []).filter((food) =>
      orderableFoodIds.has(food.id) &&
      (categoryId === null || food.foodCategoryId === categoryId) &&
      (!normalized || food.name.toLowerCase().includes(normalized)),
    )
  }, [menu?.foods, menu?.foodVariants, search, categoryId])
  function cartQuantityForVariant(foodId: number, variantId: number) {
    const foodVariants = menu?.foodVariants.filter((variant) => variant.foodId === foodId) ?? []
    const implicitVariantId = foodVariants.find((variant) => variant.isDefault)?.id ?? foodVariants[0]?.id
    return localCart.items
      .filter((item) => item.foodId === foodId && (
        item.foodVariantId === variantId || (item.foodVariantId === null && implicitVariantId === variantId)
      ))
      .reduce((sum, item) => sum + item.quantity, 0)
  }

  // Availability now lives per food item (variant), not per food — a food
  // tile reads as out-of-stock only once every one of its food items is.
  const foodAvailability = useMemo(() => {
    const result = new Map<number, boolean>()
    for (const variant of menu?.foodVariants ?? []) {
      const inCart = cartQuantityForVariant(variant.foodId, variant.id)
      const isAvailable = variant.inventoryAvailable !== false &&
        (variant.availableQuantity == null || inCart < variant.availableQuantity)
      result.set(variant.foodId, (result.get(variant.foodId) ?? false) || isAvailable)
    }
    return result
  }, [menu?.foodVariants, localCart.items])
  function foodAvailable(food: Food) {
    return foodAvailability.get(food.id) ?? true
  }
  function foodOutOfStock(food: Food) {
    const variants = menu?.foodVariants.filter((variant) => variant.foodId === food.id) ?? []
    return variants.length > 0 && variants.every((variant) =>
      variant.inventoryAvailable === false || variant.availableQuantity === 0,
    )
  }
  function variantsForFood(food: Food) {
    return menu?.foodVariants.filter((variant) => variant.foodId === food.id) ?? []
  }
  const rows = useMemo(() => {
    const chunked: Food[][] = []
    for (let i = 0; i < items.length; i += columns) {
      chunked.push(items.slice(i, i + columns))
    }
    return chunked
  }, [items, columns])

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT + ROW_GAP,
    overscan: 4,
  })

  // Cart-building is entirely local/offline — the order only ever hits the
  // network once, in a single batch, when "Place order" is tapped.
  function handleAdd(food: Food) {
    if (!foodAvailable(food)) {
      toast.error(foodOutOfStock(food) ? `${food.name} is out of stock` : `${food.name} has reached its available stock limit`, { duration: 2200 })
      return
    }
    const variants = variantsForFood(food)
    if (variants.length > 1) {
      setVariantFood(food)
      return
    }
    const item = variants[0]
    if (!item) {
      toast.error(`${food.name} has no active food item`)
      return
    }
    if (item.inventoryAvailable === false) {
      toast.error(`${food.name} is out of stock`, { duration: 1600 })
      return
    }
    const alreadyInCart = cartQuantityForVariant(food.id, item.id)
    if (item.availableQuantity != null && alreadyInCart >= item.availableQuantity) {
      toast.error(`Only ${item.availableQuantity} ${food.name} available`, { duration: 2200 })
      return
    }
    localCart.addItem({
      foodId: food.id,
      foodName: food.name,
      foodVariantId: item.id,
      variantName: item.name === food.name ? null : item.name,
      unitPrice: item.price,
    })
    toast.success(`${food.name} added to cart`, { duration: 1200 })
  }

  function foodCartItems(food: Food) {
    return localCart.items.filter((item) => item.foodId === food.id)
  }

  function foodQuantity(food: Food) {
    return foodCartItems(food).reduce((sum, item) => sum + item.quantity, 0)
  }

  function handleSetQuantity(food: Food, requestedQuantity: number) {
    const currentItems = foodCartItems(food)
    const currentQuantity = currentItems.reduce((sum, item) => sum + item.quantity, 0)
    if (!Number.isInteger(requestedQuantity) || requestedQuantity < 0) {
      setQuantityDrafts((drafts) => ({ ...drafts, [food.id]: String(currentQuantity) }))
      return
    }
    if (requestedQuantity === currentQuantity) return
    if (requestedQuantity === 0) {
      for (const item of currentItems) localCart.removeItem(item.localId)
      return
    }

    if (requestedQuantity > currentQuantity) {
      const lastItem = currentItems.at(-1)
      if (!lastItem) return
      const variants = variantsForFood(food)
      const selectedVariant = lastItem.foodVariantId === null
        ? variants.find((variant) => variant.isDefault) ?? variants[0]
        : variants.find((variant) => variant.id === lastItem.foodVariantId)
      const inCartForVariant = localCart.items
        .filter((item) => item.foodId === food.id && item.foodVariantId === lastItem.foodVariantId)
        .reduce((sum, item) => sum + item.quantity, 0)
      const requestedIncrease = requestedQuantity - currentQuantity
      const availableToAdd = selectedVariant?.availableQuantity == null
        ? Number.POSITIVE_INFINITY
        : Math.max(0, selectedVariant.availableQuantity - inCartForVariant)
      if (selectedVariant?.inventoryAvailable === false || requestedIncrease > availableToAdd) {
        toast.error(selectedVariant?.inventoryAvailable === false
          ? `${lastItem.foodName} is out of stock`
          : `Only ${Math.max(0, currentQuantity + availableToAdd)} ${lastItem.foodName} available`, { duration: 2200 })
        setQuantityDrafts((drafts) => ({ ...drafts, [food.id]: String(currentQuantity) }))
        return
      }
      localCart.updateQuantity(lastItem.localId, lastItem.quantity + requestedIncrease)
      return
    }

    let removeCount = currentQuantity - requestedQuantity
    for (const item of [...currentItems].reverse()) {
      if (removeCount <= 0) break
      if (removeCount >= item.quantity) {
        localCart.removeItem(item.localId)
        removeCount -= item.quantity
      } else {
        localCart.updateQuantity(item.localId, item.quantity - removeCount)
        removeCount = 0
      }
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-3 overflow-hidden">
      <div className="flex shrink-0 items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search food..."
            className="h-9 pl-8"
          />
        </div>
        <Select value={categoryId === null ? "all" : String(categoryId)} onValueChange={(value) => onCategoryChange(value && value !== "all" ? Number(value) : null)}>
          <SelectTrigger className="h-9 w-44 shrink-0">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {menu?.categories.map((category) => (
              <SelectItem key={category.id} value={String(category.id)}>{category.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <CardGridSkeleton count={12} columns={columns} />
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No foods found.</p>
      ) : (
        <div ref={scrollRef} className="relative flex-1 overflow-y-auto">
          <div className="relative w-full" style={{ height: rowVirtualizer.getTotalSize() }}>
            {rowVirtualizer.getVirtualItems().map((virtualRow) => (
              <div
                key={virtualRow.key}
                className="absolute top-0 left-0 grid w-full gap-3"
                style={{
                  height: ROW_HEIGHT,
                  transform: `translateY(${virtualRow.start}px)`,
                  gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                }}
              >
                {rows[virtualRow.index].map((food) => (
                  <Card
                    key={food.id}
                    aria-disabled={!foodAvailable(food)}
                    className={`flex h-full flex-col overflow-hidden p-0 transition-colors ${!foodAvailable(food) ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-muted/50"} ${foodQuantity(food) > 0 ? "border-primary bg-primary/5 ring-1 ring-primary/30" : ""}`}
                    onClick={() => handleAdd(food)}
                  >
                    <div className="flex h-24 shrink-0 items-center justify-center bg-muted">
                      <UtensilsIcon className="size-8 text-muted-foreground/50" />
                    </div>
                    <CardContent className="flex flex-1 flex-col gap-1 p-3">
                      <p className="text-sm font-medium">{food.name}</p>
                      {food.shortDescription && (
                        <p className="line-clamp-2 flex-1 text-xs text-muted-foreground">
                          {food.shortDescription}
                        </p>
                      )}
                      <div className="mt-auto flex items-center justify-between pt-1">
                        {variantsForFood(food).length > 1 ? (
                          <span className="text-xs text-muted-foreground">
                            {variantsForFood(food).length} variants
                          </span>
                        ) : (
                          <span className="text-sm font-medium">{variantsForFood(food)[0]?.price ?? "—"}</span>
                        )}
                        <div className="flex items-center gap-1">
          {!foodAvailable(food) && (
            <Badge variant="destructive" className="text-xs">
              {foodOutOfStock(food) ? "out of stock" : "limit reached"}
            </Badge>
          )}
                          {foodQuantity(food) > 0 ? (
                            <div className="flex items-center gap-0.5 rounded-md border bg-background p-0.5" onClick={(event) => event.stopPropagation()}>
                              <button
                                type="button"
                                aria-label={`Decrease ${food.name}`}
                                onPointerDown={(event) => event.preventDefault()}
                                onClick={() => {
                                  const displayedQuantity = Number(quantityDrafts[food.id] ?? foodQuantity(food))
                                  handleSetQuantity(food, Math.max(0, displayedQuantity - 1))
                                  setQuantityDrafts((drafts) => { const next = { ...drafts }; delete next[food.id]; return next })
                                }}
                                className="rounded p-1 hover:bg-muted"
                              >
                                <MinusIcon className="size-3.5" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                step={1}
                                aria-label={`Quantity of ${food.name}`}
                                value={quantityDrafts[food.id] ?? String(foodQuantity(food))}
                                onChange={(event) => setQuantityDrafts((drafts) => ({ ...drafts, [food.id]: event.target.value }))}
                                onBlur={() => {
                                  const draft = quantityDrafts[food.id]
                                  if (draft !== undefined) handleSetQuantity(food, Number(draft))
                                  setQuantityDrafts((drafts) => { const next = { ...drafts }; delete next[food.id]; return next })
                                }}
                                onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur() }}
                                className="w-12 bg-transparent px-1 py-1 text-center text-xs font-semibold tabular-nums outline-none"
                              />
                              <button
                                type="button"
                                aria-label={`Add same ${food.name}`}
                                onPointerDown={(event) => event.preventDefault()}
                                onClick={() => {
                                  const displayedQuantity = Number(quantityDrafts[food.id] ?? foodQuantity(food))
                                  handleSetQuantity(food, displayedQuantity + 1)
                                  setQuantityDrafts((drafts) => { const next = { ...drafts }; delete next[food.id]; return next })
                                }}
                                className="rounded bg-primary p-1 text-primary-foreground hover:bg-primary/90"
                              >
                                <PlusIcon className="size-3.5" />
                              </button>
                            </div>
                          ) : variantsForFood(food).length > 1 ? (
                            <Badge variant="secondary" className="text-xs">variants</Badge>
                          ) : null}
                        </div>
                      </div>
                      {variantsForFood(food).length > 1 && foodQuantity(food) > 0 && (
                        <button
                          type="button"
                          onClick={(event) => { event.stopPropagation(); setVariantFood(food) }}
                          className="mt-1 text-left text-xs font-medium text-primary hover:underline"
                        >
                          + Add other variant
                        </button>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {variantFood && (
        <VariantPickerDialog
          food={variantFood}
          variants={variantsForFood(variantFood)}
          getQuantityInCart={(variantId) => cartQuantityForVariant(variantFood.id, variantId)}
          onPick={(variant) => {
            const alreadyInCart = cartQuantityForVariant(variantFood.id, variant.id)
            if (variant.availableQuantity != null && alreadyInCart >= variant.availableQuantity) {
              toast.error(`Only ${variant.availableQuantity} ${variantFood.name} (${variant.name}) available`, { duration: 2200 })
              return
            }
            localCart.addItem({
              foodId: variantFood.id,
              foodName: variantFood.name,
              foodVariantId: variant.id,
              variantName: variant.name,
              unitPrice: variant.price,
            })
            toast.success(`${variantFood.name} added to cart`, { duration: 1200 })
            setVariantFood(null)
          }}
          onClose={() => setVariantFood(null)}
        />
      )}
    </div>
  )
}
