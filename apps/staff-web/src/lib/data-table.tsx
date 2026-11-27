import type { ReactNode } from "react"
import { flexRender, type Cell } from "@tanstack/react-table"

/** Renders a custom cell when provided, otherwise the column's accessor value. */
export function renderDataTableCell<TData, TValue>(cell: Cell<TData, TValue>): ReactNode {
  if (cell.column.columnDef.cell !== undefined) {
    return flexRender(cell.column.columnDef.cell, cell.getContext())
  }

  const value = cell.renderValue()
  return value == null ? "—" : (value as ReactNode)
}
