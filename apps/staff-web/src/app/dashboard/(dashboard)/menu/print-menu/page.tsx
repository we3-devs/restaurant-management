"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronDownIcon, ChevronRightIcon, DownloadIcon, PrinterIcon, UploadIcon, UtensilsCrossedIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useFoodCategories } from "@/hooks/use-food-categories"
import { useFoods } from "@/hooks/use-foods"
import { useFoodVariants } from "@/hooks/use-food-variants"
import { useVariantList } from "@/hooks/use-variant-lists"
import { useSettingsCategory, type AppearanceSettings, type BusinessSettings } from "@/hooks/use-settings"
import { useActiveOutlet } from "@rms/api-client/outlet/active-outlet-context"
import { usePageTitle } from "@rms/ui/use-page-title"

const ACCENTS = ["#b74421", "#1675b9", "#326b42", "#80345d", "#c7860c", "#1d2939"]
const TEMPLATES = ["Ledger", "Ribbon", "Night"] as const
type MenuTemplate = (typeof TEMPLATES)[number]
type MenuRow = {
  food: NonNullable<ReturnType<typeof useFoods>["data"]>["data"][number]
  categoryName: string
  variants: NonNullable<ReturnType<typeof useFoodVariants>["data"]>["data"]
}
type MenuEntry =
  | { key: string; type: "category"; name: string }
  | { key: string; type: "food"; row: MenuRow }
type MenuPage = { columns: MenuEntry[][] }
type ManualBreakKind = "page" | "column"
type MenuTextEdits = {
  categories: Record<string, string>
  foods: Record<string, string>
  options: Record<string, string>
  prices: Record<string, string>
}

const MM_TO_PX = 96 / 25.4
const PAGE_CONTENT_HEIGHT = (297 - 22 - 18) * MM_TO_PX
const PAGE_CONTENT_WIDTH = (210 - 12 - 12) * MM_TO_PX
const COLUMN_GAP = 8 * MM_TO_PX
const ITEM_GAP = 4

function money(value: number) {
  return new Intl.NumberFormat("en-NP", { maximumFractionDigits: 2 }).format(value)
}

function optionLabel(foodName: string, itemName: string, dimensions: string[]) {
  if (dimensions.length > 0) return dimensions.join(" · ")
  const trimmedName = itemName.trim()
  if (trimmedName.toLowerCase().startsWith(foodName.trim().toLowerCase())) {
    return trimmedName.slice(foodName.trim().length).replace(/^[\s–—-]+/, "") || "Standard"
  }
  return trimmedName || "Standard"
}

function EditableText({
  value,
  editable,
  onCommit,
  className,
  label,
}: {
  value: string
  editable: boolean
  onCommit?: (value: string) => void
  className?: string
  label: string
}) {
  return (
    <span
      contentEditable={editable}
      suppressContentEditableWarning
      aria-label={label}
      title={editable ? `Click to edit ${label.toLowerCase()}` : undefined}
      onBlur={(event) => onCommit?.(event.currentTarget.textContent ?? "")}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault()
          event.currentTarget.blur()
        }
      }}
      className={`${className ?? ""} ${editable ? "cursor-text rounded-sm outline-none focus:bg-primary/5 focus:ring-1 focus:ring-primary/40" : ""}`}
    >
      {value}
    </span>
  )
}

function MenuEntryView({
  entry,
  accent,
  showPhotos,
  template,
  variantNameById,
  subVariantNameById,
  textEdits,
  editable = false,
  onEdit,
}: {
  entry: MenuEntry
  accent: string
  showPhotos: boolean
  template: MenuTemplate
  variantNameById: Map<number, string>
  subVariantNameById: Map<number, string>
  textEdits: MenuTextEdits
  editable?: boolean
  onEdit?: (kind: keyof MenuTextEdits, id: string | number, value: string) => void
}) {
  if (entry.type === "category") {
    return <h2 className={`px-3 py-1.5 text-sm font-medium ${template === "Ribbon" ? "text-white [clip-path:polygon(0_0,100%_0,96%_50%,100%_100%,0_100%)]" : ""} ${template === "Ledger" ? "border-b-2 !px-0" : "text-white"}`} style={template === "Ledger" ? { borderColor: accent } : { backgroundColor: accent }}><EditableText value={textEdits.categories[entry.key] ?? entry.name} editable={editable} label="Category heading" onCommit={(value) => onEdit?.("categories", entry.key, value)} /></h2>
  }

  const { food, variants } = entry.row
  const foodName = textEdits.foods[food.id] ?? food.name
  const hasOptions = variants.length > 1 || variants.some((variant) => variant.variantId !== null || variant.subVariantId !== null)
  return (
    <div className="flex items-center gap-3 py-0.5">
      {showPhotos && (food.imageUrl ? <img src={food.imageUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" /> : <span className="size-10 shrink-0 rounded-full opacity-70" style={{ backgroundColor: accent }} />)}
      <div className="min-w-0 flex-1">
        <p className="text-sm"><EditableText value={foodName} editable={editable} label="Food name" onCommit={(value) => onEdit?.("foods", food.id, value)} /></p>
        {hasOptions && (
          <div className="ml-1 mt-1 border-l-2 pl-2.5" style={{ borderColor: `${accent}70` }}>
            <div className="space-y-0.5">
              {variants.map((variant) => {
                const dimensions = [
                  variant.variantId === null ? null : variantNameById.get(variant.variantId),
                  variant.subVariantId === null ? null : subVariantNameById.get(variant.subVariantId),
                ].filter((part): part is string => Boolean(part))
                return (
                  <div key={variant.id} className="flex items-baseline justify-between gap-3 text-[11px]">
                    <EditableText value={textEdits.options[variant.id] ?? optionLabel(food.name, variant.name, dimensions)} editable={editable} label="Option name" onCommit={(value) => onEdit?.("options", variant.id, value)} className="min-w-0 truncate opacity-70" />
                    <strong className="shrink-0 text-xs"><EditableText value={textEdits.prices[variant.id] ?? `Rs. ${money(variant.price)}`} editable={editable} label="Price" onCommit={(value) => onEdit?.("prices", variant.id, value)} /></strong>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
      {!hasOptions && <strong className="shrink-0 text-sm"><EditableText value={textEdits.prices[variants[0].id] ?? `Rs. ${money(variants[0].price)}`} editable={editable} label="Price" onCommit={(value) => onEdit?.("prices", variants[0].id, value)} /></strong>}
    </div>
  )
}

function paginateEntries(entries: MenuEntry[], measuredHeights: Map<string, number>, columns: number, manualBreaks: Record<string, ManualBreakKind>): MenuPage[] {
  if (entries.length === 0) return []

  const blocks: { entries: MenuEntry[]; breakBefore?: ManualBreakKind }[] = []
  for (let index = 0; index < entries.length;) {
    if (entries[index].type !== "category") {
      blocks.push({ entries: [entries[index]], breakBefore: manualBreaks[entries[index].key] })
      index += 1
      continue
    }

    const category = entries[index]
    let categoryEntries = [category]
    let breakBefore = manualBreaks[category.key]
    index += 1
    while (index < entries.length && entries[index].type !== "category") {
      const entry = entries[index]
      const entryBreak = manualBreaks[entry.key]
      if (entryBreak) {
        if (categoryEntries.length > 1) blocks.push({ entries: categoryEntries, breakBefore })
        categoryEntries = [category]
        breakBefore = entryBreak
      }
      categoryEntries.push(entry)
      index += 1
    }
    blocks.push({ entries: categoryEntries, breakBefore })
  }

  const pages: MenuPage[] = []
  let pageColumns = Array.from({ length: columns }, () => [] as MenuEntry[])
  let columnHeights = Array.from({ length: columns }, () => 0)
  let columnIndex = 0

  const entryHeight = (entry: MenuEntry) => measuredHeights.get(entry.key) ?? (entry.type === "category" ? 42 : 34 + (entry.row.variants.length > 1 ? entry.row.variants.length * 20 : 0))
  const blockHeight = (block: { entries: MenuEntry[]; breakBefore?: ManualBreakKind }) => block.entries.reduce((sum, entry, index) => sum + entryHeight(entry) + (index > 0 ? ITEM_GAP : 0), 0)
  const nextColumn = () => {
    if (columnIndex + 1 < columns) {
      columnIndex += 1
      return
    }
    if (pageColumns.some((column) => column.length > 0)) pages.push({ columns: pageColumns })
    pageColumns = Array.from({ length: columns }, () => [] as MenuEntry[])
    columnHeights = Array.from({ length: columns }, () => 0)
    columnIndex = 0
  }

  for (const block of blocks) {
    if (block.breakBefore === "page") {
      if (pageColumns.some((column) => column.length > 0)) pages.push({ columns: pageColumns })
      pageColumns = Array.from({ length: columns }, () => [] as MenuEntry[])
      columnHeights = Array.from({ length: columns }, () => 0)
      columnIndex = 0
    } else if (block.breakBefore === "column") {
      nextColumn()
    }

    const isCategory = block.entries[0].type === "category"
    const height = blockHeight(block)

    if (isCategory && height > PAGE_CONTENT_HEIGHT) {
      const categoryHeading = block.entries[0]
      const firstFood = block.entries[1]
      let startColumn = columnIndex
      const firstFoodHeight = entryHeight(categoryHeading) + ITEM_GAP + (firstFood ? entryHeight(firstFood) : 0)
      if (pageColumns[startColumn].length > 0 && PAGE_CONTENT_HEIGHT - columnHeights[startColumn] < firstFoodHeight) startColumn += 1

      const availableOnCurrentPage = pageColumns
        .slice(startColumn)
        .reduce((total, column, offset) => total + PAGE_CONTENT_HEIGHT - columnHeights[startColumn + offset], 0)
      if (startColumn >= columns || height > availableOnCurrentPage) {
        if (pageColumns.some((column) => column.length > 0)) pages.push({ columns: pageColumns })
        pageColumns = Array.from({ length: columns }, () => [] as MenuEntry[])
        columnHeights = Array.from({ length: columns }, () => 0)
        startColumn = 0
      }

      let foodIndex = 1
      let lastUsedColumn = startColumn
      while (foodIndex < block.entries.length) {
        for (let splitColumnIndex = startColumn; splitColumnIndex < columns && foodIndex < block.entries.length; splitColumnIndex += 1) {
          const column = pageColumns[splitColumnIndex]
          const hadContent = column.length > 0
          column.push(categoryHeading)
          let usedHeight = columnHeights[splitColumnIndex] + (hadContent ? ITEM_GAP : 0) + entryHeight(categoryHeading)
          let addedFood = false

          while (foodIndex < block.entries.length) {
            const foodEntry = block.entries[foodIndex]
            const nextHeight = usedHeight + ITEM_GAP + entryHeight(foodEntry)
            if (addedFood && nextHeight > PAGE_CONTENT_HEIGHT) break
            column.push(foodEntry)
            usedHeight = nextHeight
            foodIndex += 1
            addedFood = true
          }
          columnHeights[splitColumnIndex] = usedHeight
          lastUsedColumn = splitColumnIndex
        }

        if (foodIndex < block.entries.length) {
          pages.push({ columns: pageColumns })
          pageColumns = Array.from({ length: columns }, () => [] as MenuEntry[])
          columnHeights = Array.from({ length: columns }, () => 0)
          startColumn = 0
        }
      }

      columnIndex = lastUsedColumn
      continue
    }

    const hasContent = pageColumns[columnIndex].length > 0
    const requiredHeight = (hasContent ? ITEM_GAP : 0) + height
    if (hasContent && columnHeights[columnIndex] + requiredHeight > PAGE_CONTENT_HEIGHT) nextColumn()

    for (const entry of block.entries) {
      const columnHasContent = pageColumns[columnIndex].length > 0
      pageColumns[columnIndex].push(entry)
      columnHeights[columnIndex] += (columnHasContent ? ITEM_GAP : 0) + entryHeight(entry)
    }
  }

  if (pageColumns.some((column) => column.length > 0)) pages.push({ columns: pageColumns })
  return pages
}

export default function PrintMenuPage() {
  const { outlets, outletId } = useActiveOutlet()
  const outletName = outlets.find((outlet) => outlet.id === outletId)?.name
  const { data: business } = useSettingsCategory<BusinessSettings>("business")
  const { data: appearance } = useSettingsCategory<AppearanceSettings>("appearance")
  const { data: foods, isLoading: foodsLoading } = useFoods({ limit: 500 })
  const { data: categories } = useFoodCategories({ limit: 500 })
  const { data: variants, isLoading: variantsLoading } = useFoodVariants({ limit: 500 })
  const { data: variantOptions } = useVariantList("variants")
  const { data: subVariantOptions } = useVariantList("sub-variants")
  const [template, setTemplate] = useState<MenuTemplate>("Ribbon")
  const [accentOverride, setAccentOverride] = useState("")
  const [background, setBackground] = useState("#ffffff")
  const [backgroundImage, setBackgroundImage] = useState("")
  const [watermarkIntensity, setWatermarkIntensity] = useState(15)
  const [textColorOverride, setTextColorOverride] = useState("")
  const [columns, setColumns] = useState<1 | 2>(2)
  const [showPhotos, setShowPhotos] = useState(true)
  const [groupByCategory, setGroupByCategory] = useState(true)
  const [heading, setHeading] = useState("")
  const [logoOverride, setLogoOverride] = useState("")
  const [selectedFoodIds, setSelectedFoodIds] = useState<Set<number> | null>(null)
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set())
  const [textEdits, setTextEdits] = useState<MenuTextEdits>({ categories: {}, foods: {}, options: {}, prices: {} })
  const [manualBreaks, setManualBreaks] = useState<Record<string, ManualBreakKind>>({})
  const [headerRightOverride, setHeaderRightOverride] = useState<string | null>(null)
  const [footerLeftOverride, setFooterLeftOverride] = useState<string | null>(null)
  const [footerRightOverride, setFooterRightOverride] = useState<string | null>(null)
  const measurementNodes = useRef(new Map<string, HTMLDivElement>())
  const previewViewportRef = useRef<HTMLElement | null>(null)
  const [entryHeights, setEntryHeights] = useState<Map<string, number>>(new Map())
  const [previewScale, setPreviewScale] = useState(1)

  const accent = accentOverride || appearance?.primaryColor || ACCENTS[0]
  const textColor = textColorOverride || (template === "Night" ? "#f8fafc" : "#1d2939")
  const restaurantName = heading.trim() || business?.restaurantName || outletName || "Our Menu"
  const logo = logoOverride || appearance?.logoUrl || ""
  const headerRightText = headerRightOverride ?? business?.phone ?? ""
  const footerLeftText = footerLeftOverride ?? business?.address ?? restaurantName
  const footerRightText = footerRightOverride ?? business?.website ?? ""
  const variantNameById = useMemo(() => new Map((variantOptions ?? []).map((option) => [option.id, option.name])), [variantOptions])
  const subVariantNameById = useMemo(() => new Map((subVariantOptions ?? []).map((option) => [option.id, option.name])), [subVariantOptions])

  const sections = useMemo(() => {
    const categoryById = new Map((categories?.data ?? []).map((category) => [category.id, category.name]))
    const variantsByFood = new Map<number, NonNullable<typeof variants>["data"]>()
    for (const variant of variants?.data ?? []) {
      if (variant.isActive) variantsByFood.set(variant.foodId, [...(variantsByFood.get(variant.foodId) ?? []), variant])
    }

    const rows: MenuRow[] = (foods?.data ?? [])
      .filter((food) => food.isActive)
      .map((food) => ({
        food,
        categoryName: categoryById.get(food.foodCategoryId ?? 0) ?? "Other",
        variants: (variantsByFood.get(food.id) ?? []).sort((a, b) => a.sortOrder - b.sortOrder),
      }))
      .filter((row) => row.variants.length > 0)
      .sort((a, b) => a.categoryName.localeCompare(b.categoryName) || a.food.sortOrder - b.food.sortOrder || a.food.name.localeCompare(b.food.name))

    const grouped = new Map<string, MenuRow[]>()
    for (const row of rows) grouped.set(row.categoryName, [...(grouped.get(row.categoryName) ?? []), row])
    return [...grouped.entries()]
  }, [categories, foods, variants])

  const allFoodIds = sections.flatMap(([, rows]) => rows.map(({ food }) => food.id))
  const isFoodSelected = (id: number) => selectedFoodIds === null || selectedFoodIds.has(id)
  const visibleSections = useMemo(
    () => sections
      .map(([name, rows]) => [name, rows.filter(({ food }) => isFoodSelected(food.id))] as const)
      .filter(([, rows]) => rows.length > 0),
    [sections, selectedFoodIds],
  )
  const includedCount = allFoodIds.filter(isFoodSelected).length
  const flatMenuRows = useMemo(() => visibleSections.flatMap(([, rows]) => rows), [visibleSections])
  const menuEntries = useMemo<MenuEntry[]>(() => {
    if (!groupByCategory) return flatMenuRows.map((row) => ({ key: `food-${row.food.id}`, type: "food", row }))
    return visibleSections.flatMap(([categoryName, rows]) => [
      { key: `category-${categoryName}`, type: "category" as const, name: categoryName },
      ...rows.map((row) => ({ key: `food-${row.food.id}`, type: "food" as const, row })),
    ])
  }, [flatMenuRows, groupByCategory, visibleSections])
  const columnWidthPx = columns === 1 ? PAGE_CONTENT_WIDTH : (PAGE_CONTENT_WIDTH - COLUMN_GAP) / 2

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const measured = new Map<string, number>()
      for (const entry of menuEntries) {
        const node = measurementNodes.current.get(entry.key)
        if (node) measured.set(entry.key, node.getBoundingClientRect().height)
      }
      setEntryHeights((previous) => {
        if (previous.size === measured.size && [...measured].every(([key, value]) => previous.get(key) === value)) return previous
        return measured
      })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [columnWidthPx, menuEntries, showPhotos, template, textEdits, variantNameById, subVariantNameById])

  const previewPages = useMemo(() => paginateEntries(menuEntries, entryHeights, columns, manualBreaks), [columns, entryHeights, manualBreaks, menuEntries])

  useEffect(() => {
    const viewport = previewViewportRef.current
    if (!viewport) return

    const updateScale = () => {
      const styles = window.getComputedStyle(viewport)
      const horizontalPadding = Number.parseFloat(styles.paddingLeft) + Number.parseFloat(styles.paddingRight)
      const verticalPadding = Number.parseFloat(styles.paddingTop) + Number.parseFloat(styles.paddingBottom)
      const availableWidth = Math.max(0, viewport.clientWidth - horizontalPadding - 16)
      const availableHeight = Math.max(0, viewport.clientHeight - verticalPadding - 16)
      const pageWidth = 210 * MM_TO_PX
      const pageHeight = 297 * MM_TO_PX
      setPreviewScale(Math.min(1, availableWidth / pageWidth, availableHeight / pageHeight))
    }

    const observer = new ResizeObserver(updateScale)
    observer.observe(viewport)
    updateScale()
    return () => observer.disconnect()
  }, [])

  function setFoodSelected(id: number, checked: boolean) {
    const next = new Set(selectedFoodIds ?? allFoodIds)
    if (checked) next.add(id)
    else next.delete(id)
    setSelectedFoodIds(next)
  }

  function setCategorySelected(rows: MenuRow[], checked: boolean) {
    const next = new Set(selectedFoodIds ?? allFoodIds)
    for (const { food } of rows) {
      if (checked) next.add(food.id)
      else next.delete(food.id)
    }
    setSelectedFoodIds(next)
  }

  function setCategoryExpanded(name: string) {
    const next = new Set(expandedCategories)
    if (next.has(name)) next.delete(name)
    else next.add(name)
    setExpandedCategories(next)
  }

  function editMenuText(kind: keyof MenuTextEdits, id: string | number, value: string) {
    setTextEdits((previous) => ({
      ...previous,
      [kind]: { ...previous[kind], [id]: value },
    }))
  }

  function toggleManualBreak(key: string, kind: ManualBreakKind) {
    setManualBreaks((current) => {
      if (current[key] === kind) {
        const next = { ...current }
        delete next[key]
        return next
      }
      return { ...current, [key]: kind }
    })
  }

  async function loadLogo(file?: File) {
    if (!file) return
    if (!file.type.startsWith("image/")) return
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
    setLogoOverride(dataUrl)
  }

  async function loadBackgroundImage(file?: File) {
    if (!file || !file.type.startsWith("image/")) return
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
    setBackgroundImage(dataUrl)
  }

  usePageTitle("Print Menu")

  return (
    <div className="print-menu-workspace h-[calc(100dvh-6rem)] overflow-hidden bg-background sm:h-[calc(100dvh-7rem)] print:!h-auto">
      <style jsx global>{`
        .print-menu-sheet {
          position: relative;
          box-sizing: border-box;
          width: 210mm;
          height: 297mm;
          flex: none;
        }
        .print-menu-running-header {
          position: absolute;
          top: 5mm;
          left: 12mm;
          right: 12mm;
          display: flex;
          align-items: center;
          gap: 3mm;
          height: 12mm;
          border-bottom: 0.4mm solid #cbd5e1;
        }
        .print-menu-running-footer {
          position: absolute;
          bottom: 5mm;
          left: 12mm;
          right: 12mm;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 4mm;
          height: 10mm;
          border-top: 0.3mm solid #cbd5e1;
          color: #64748b;
          font-size: 8pt;
        }
        .print-menu-page-content {
          position: absolute;
          top: 22mm;
          right: 12mm;
          bottom: 18mm;
          left: 12mm;
          display: grid;
          align-items: start;
          column-gap: 8mm;
        }
        @media print {
          @page { size: A4; margin: 0; }
          body { background: white !important; }
          body * { visibility: hidden !important; }
          body:has(.print-menu-workspace) .dashboard-shell header:not(.print-menu-running-header) { display: none !important; }
          body:has(.print-menu-workspace) .dashboard-shell main:has(.print-menu-workspace) { display: block !important; min-height: 0 !important; padding: 0 !important; }
          .print-menu-sheet, .print-menu-sheet * { visibility: visible !important; }
          .print-menu-workspace { display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; padding: 0 !important; }
          .print-menu-workspace > div { display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; }
          .print-menu-workspace main { display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; padding: 0 !important; }
          .print-menu-pages { display: block !important; padding: 0 !important; zoom: 1 !important; }
          .print-menu-sheet { break-after: page; page-break-after: always; margin: 0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
          .print-menu-sheet:last-child { break-after: auto; page-break-after: auto; }
          .print-menu-sheet { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .print-menu-measurements { display: none !important; }
        }
      `}</style>

      <div className="grid h-full min-h-0 grid-rows-[minmax(220px,42vh)_minmax(0,1fr)] grid-cols-1 lg:grid-rows-1 lg:grid-cols-[296px_minmax(0,1fr)] print:block">
        <aside className="min-h-0 space-y-5 overflow-y-auto overscroll-contain border-b bg-background px-4 py-5 lg:border-b-0 lg:border-r print:hidden">
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Template</p>
            <div className="flex gap-2">
              {TEMPLATES.map((option) => (
                <button key={option} type="button" onClick={() => setTemplate(option)} aria-pressed={template === option} className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${template === option ? "border-slate-900 bg-slate-900 text-white" : "bg-background hover:bg-muted"}`}>
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Accent colour</p>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENTS.map((color) => (
                <button key={color} type="button" aria-label={`Use ${color} accent`} aria-pressed={accent.toLowerCase() === color} onClick={() => setAccentOverride(color)} className={`size-7 rounded-full border-2 ${accent.toLowerCase() === color ? "border-white outline outline-2 outline-slate-900" : "border-transparent"}`} style={{ backgroundColor: color }} />
              ))}
              <label className="h-5 w-11 cursor-pointer border" title="Choose custom accent colour" style={{ backgroundColor: accent }}>
                <input aria-label="Custom accent colour" type="color" value={accent} onChange={(event) => setAccentOverride(event.target.value)} className="h-full w-full cursor-pointer opacity-0" />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="menu-background" className="text-sm font-normal">Background</Label>
            <input id="menu-background" aria-label="Menu background colour" type="color" value={background} onChange={(event) => setBackground(event.target.value)} className="h-7 w-12 cursor-pointer border bg-background p-0.5" />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="menu-text-color" className="text-sm font-normal">Text colour</Label>
            <input id="menu-text-color" aria-label="Menu text colour" type="color" value={textColor} onChange={(event) => setTextColorOverride(event.target.value)} className="h-7 w-12 cursor-pointer border bg-background p-0.5" />
          </div>

          <div className="space-y-2 border-t pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Page watermark</p>
            <Label htmlFor="menu-watermark" className="flex cursor-pointer items-center gap-2 text-sm font-normal">
              <UploadIcon className="size-4" /> Choose image
              <input id="menu-watermark" type="file" accept="image/*" onChange={(event) => void loadBackgroundImage(event.target.files?.[0])} className="max-w-[165px] text-xs file:mr-2 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1" />
            </Label>
            {backgroundImage && <>
              <label htmlFor="menu-watermark-intensity" className="flex items-center justify-between text-xs"><span>Intensity</span><span>{watermarkIntensity}%</span></label>
              <input id="menu-watermark-intensity" aria-label="Watermark intensity" type="range" min="0" max="50" step="1" value={watermarkIntensity} onChange={(event) => setWatermarkIntensity(Number(event.target.value))} className="w-full accent-primary" />
              <button type="button" onClick={() => setBackgroundImage("")} className="text-xs text-muted-foreground underline">Remove watermark</button>
            </>}
          </div>

          <div className="flex gap-2">
            {([1, 2] as const).map((count) => <button key={count} type="button" aria-pressed={columns === count} onClick={() => setColumns(count)} className={`rounded-lg border px-3 py-2 text-xs font-medium ${columns === count ? "border-slate-900 bg-slate-900 text-white" : "bg-background hover:bg-muted"}`}>{count} column{count === 1 ? "" : "s"}</button>)}
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Logo</p>
            <Label htmlFor="menu-logo" className="flex cursor-pointer items-center gap-2 text-sm font-normal">
              <UploadIcon className="size-4" /> Choose file
              <input id="menu-logo" type="file" accept="image/*" onChange={(event) => void loadLogo(event.target.files?.[0])} className="max-w-[165px] text-xs file:mr-2 file:rounded file:border-0 file:bg-muted file:px-2 file:py-1" />
            </Label>
            {logoOverride && <button type="button" onClick={() => setLogoOverride("")} className="text-xs text-muted-foreground underline">Use saved logo</button>}
          </div>

          <div className="space-y-3 border-t pt-4">
            <label className="flex items-center justify-between text-sm"><span>Show photos</span><Checkbox checked={showPhotos} onCheckedChange={(checked) => setShowPhotos(checked === true)} /></label>
            <label className="flex items-center justify-between text-sm"><span>Group by category</span><Checkbox checked={groupByCategory} onCheckedChange={(checked) => setGroupByCategory(checked === true)} /></label>
          </div>

          <div className="space-y-2 border-t pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Items to include <span className="normal-case">{includedCount}/{allFoodIds.length}</span></p>
            <Button type="button" variant="outline" size="sm" className="w-full justify-start" onClick={() => setSelectedFoodIds(new Set(allFoodIds))} disabled={foodsLoading || variantsLoading || allFoodIds.length === 0}>
              <DownloadIcon /> Import from restaurant menu
            </Button>
            <p className="text-xs text-muted-foreground">Loads active foods and prices from Manage Foods.</p>
            {sections.map(([categoryName, rows]) => {
              const selected = rows.filter(({ food }) => isFoodSelected(food.id)).length
              const expanded = expandedCategories.has(categoryName)
              return (
                <div key={categoryName}>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => setCategoryExpanded(categoryName)} aria-label={`${expanded ? "Collapse" : "Expand"} ${categoryName}`} className="rounded p-0.5 hover:bg-muted">{expanded ? <ChevronDownIcon className="size-3.5" /> : <ChevronRightIcon className="size-3.5" />}</button>
                    <Checkbox checked={selected === rows.length} indeterminate={selected > 0 && selected < rows.length} onCheckedChange={(checked) => setCategorySelected(rows, checked === true)} aria-label={`Include all ${categoryName}`} />
                    <button type="button" onClick={() => setCategoryExpanded(categoryName)} className="min-w-0 flex-1 text-left text-sm">{categoryName} <span className="text-xs text-muted-foreground">{selected}/{rows.length}</span></button>
                  </div>
                  {expanded && <div className="ml-7 space-y-1 py-1">{rows.map(({ food }) => <label key={food.id} className="flex items-center gap-2 text-xs"><Checkbox checked={isFoodSelected(food.id)} onCheckedChange={(checked) => setFoodSelected(food.id, checked === true)} /><span className="truncate">{food.name}</span></label>)}</div>}
                </div>
              )
            })}
            {sections.length === 0 && <p className="text-xs text-muted-foreground">No active foods with prices.</p>}
          </div>

          <div className="space-y-2 border-t pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Header and footer text</p>
            <Input value={heading} onChange={(event) => setHeading(event.target.value)} placeholder={restaurantName} aria-label="Menu heading" />
            <Input value={headerRightText} onChange={(event) => setHeaderRightOverride(event.target.value)} placeholder="Header right (phone or tagline)" aria-label="Header right text" />
            <Input value={footerLeftText} onChange={(event) => setFooterLeftOverride(event.target.value)} placeholder="Footer left" aria-label="Footer left text" />
            <Input value={footerRightText} onChange={(event) => setFooterRightOverride(event.target.value)} placeholder="Footer right (website or social)" aria-label="Footer right text" />
            <p className="text-xs text-muted-foreground">Click text to edit it. Hover a category or item to add a page or column break before it.</p>
            <Button className="w-full" onClick={() => window.print()} disabled={foodsLoading || variantsLoading || includedCount === 0}><PrinterIcon /> Download PDF</Button>
          </div>
        </aside>

        <main ref={previewViewportRef} className="min-h-0 min-w-0 overflow-auto overscroll-contain bg-muted/60 p-3 sm:p-5 print:overflow-visible print:bg-white print:p-0">
          {foodsLoading || variantsLoading ? <p className="py-10 text-center text-sm text-muted-foreground">Loading menu…</p> : previewPages.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">Select at least one active food with a price.</p> : (
            <>
              <div className="print-menu-measurements pointer-events-none absolute left-[-10000px] top-0 opacity-0" aria-hidden="true">
                {menuEntries.map((entry) => (
                  <div key={entry.key} ref={(node) => { if (node) measurementNodes.current.set(entry.key, node); else measurementNodes.current.delete(entry.key) }} style={{ width: `${columnWidthPx}px` }}>
                    <MenuEntryView entry={entry} accent={accent} showPhotos={showPhotos} template={template} variantNameById={variantNameById} subVariantNameById={subVariantNameById} textEdits={textEdits} />
                  </div>
                ))}
              </div>
              <div className="print-menu-pages flex w-max min-w-full flex-col items-center gap-5 px-2 py-2 print:block print:px-0 print:py-0" style={{ zoom: previewScale }}>
                {previewPages.map((page, pageIndex) => (
                  <article key={pageIndex} className="print-menu-sheet overflow-hidden border border-slate-200 shadow-sm print:overflow-hidden print:shadow-none" style={{ backgroundColor: template === "Night" ? "#111827" : background, color: textColor }}>
                    {backgroundImage && <img aria-hidden="true" src={backgroundImage} alt="" className="pointer-events-none absolute inset-0 z-0 size-full object-cover" style={{ opacity: watermarkIntensity / 100 }} />}
                    <header className="print-menu-running-header z-10">
                      {logo && <img src={logo} alt="" className="size-8 shrink-0 object-contain" />}
                      <p className="min-w-0 flex-1 truncate text-sm font-semibold"><EditableText value={restaurantName} editable label="Restaurant heading" onCommit={(value) => setHeading(value)} /></p>
                      <EditableText value={headerRightText} editable label="Header right text" onCommit={setHeaderRightOverride} className="shrink-0 text-[9px] opacity-70" />
                    </header>
                    <footer className="print-menu-running-footer z-10" style={{ color: textColor, opacity: 0.65 }}>
                      <EditableText value={footerLeftText} editable label="Footer left text" onCommit={setFooterLeftOverride} className="min-w-0 flex-1 truncate" />
                      <EditableText value={footerRightText} editable label="Footer right text" onCommit={setFooterRightOverride} className="shrink-0 truncate" />
                    </footer>
                    <div className="print-menu-page-content z-10" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                      {page.columns.map((column, columnIndex) => (
                        <div key={columnIndex} className="space-y-1">
                          {column.map((entry) => {
                            const manualBreak = manualBreaks[entry.key]
                            return (
                              <div key={entry.key} className="group/menu-entry relative">
                                <MenuEntryView entry={entry} accent={accent} showPhotos={showPhotos} template={template} variantNameById={variantNameById} subVariantNameById={subVariantNameById} textEdits={textEdits} editable onEdit={editMenuText} />
                                <div className="absolute -top-2 right-0 z-20 hidden items-center gap-1 rounded-md border bg-background p-1 text-foreground shadow-md group-hover/menu-entry:flex group-focus-within/menu-entry:flex print:hidden">
                                  <button type="button" aria-label={`Add page break before ${entry.type === "category" ? entry.name : entry.row.food.name}`} aria-pressed={manualBreak === "page"} onClick={() => toggleManualBreak(entry.key, "page")} className={`rounded px-2 py-1 text-[10px] font-medium ${manualBreak === "page" ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>Page break</button>
                                  <button type="button" aria-label={`Add column break before ${entry.type === "category" ? entry.name : entry.row.food.name}`} aria-pressed={manualBreak === "column"} onClick={() => toggleManualBreak(entry.key, "column")} className={`rounded px-2 py-1 text-[10px] font-medium ${manualBreak === "column" ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>Column break</button>
                                  {manualBreak && <button type="button" aria-label={`Remove break before ${entry.type === "category" ? entry.name : entry.row.food.name}`} onClick={() => toggleManualBreak(entry.key, manualBreak)} className="rounded px-2 py-1 text-[10px] font-medium hover:bg-muted">Clear</button>}
                                </div>
                                {manualBreak && <span className="absolute -left-2 top-0 -translate-x-full rounded bg-muted px-1.5 py-0.5 text-[9px] text-muted-foreground print:hidden">{manualBreak === "page" ? "Page break" : "Column break"}</span>}
                              </div>
                            )
                          })}
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  )
}
