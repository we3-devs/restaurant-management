export interface KitchenPrintItem {
  name: string
  quantity: number
  note?: string | null
  packagingType?: string | null
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!)
}

/** Open synchronously from the Place order click so browser popup blockers allow printing after the request completes. */
export function openKitchenTicketPrintWindow(): Window | null {
  const printWindow = window.open("", "_blank", "popup,width=420,height=640")
  if (printWindow) {
    printWindow.document.write("<!doctype html><title>Kitchen ticket</title><p>Preparing kitchen ticket…</p>")
    printWindow.document.close()
  }
  return printWindow
}

export function printKitchenTicket(
  printWindow: Window,
  orderNumber: string,
  tableName: string | null | undefined,
  items: KitchenPrintItem[],
): void {
  const rows = items.map((item) => `
    <article>
      <div class="item"><strong>${escapeHtml(item.name)}</strong><strong>× ${item.quantity}</strong></div>
      ${item.packagingType ? `<p>${escapeHtml(item.packagingType)}</p>` : ""}
      ${item.note ? `<p class="note">${escapeHtml(item.note)}</p>` : ""}
    </article>
  `).join("")

  printWindow.document.open()
  printWindow.document.write(`<!doctype html>
    <html><head><meta charset="utf-8"><title>Kitchen ticket ${escapeHtml(orderNumber)}</title>
    <style>
      @page { margin: 0 6mm 6mm; }
      body { font: 16px Arial, sans-serif; color: #000; }
      h1 { font-size: 20px; margin: 0 0 8px; }
      header { border-bottom: 2px dashed #000; margin-bottom: 10px; padding-bottom: 8px; }
      p { font-size: 13px; margin: 4px 0; text-transform: capitalize; }
      article { border-bottom: 1px dashed #888; padding: 8px 0; }
      .item { display: flex; justify-content: space-between; gap: 12px; }
      .note { font-weight: 600; }
    </style></head><body>
      <header><h1>Kitchen ticket</h1><div>Order ${escapeHtml(orderNumber)}</div>${tableName ? `<div>Table ${escapeHtml(tableName)}</div>` : ""}<div>${new Date().toLocaleString()}</div></header>
      ${rows}
      <script>window.onload = () => { window.focus(); window.print(); window.onafterprint = () => window.close(); };</script>
    </body></html>`)
  printWindow.document.close()
}
