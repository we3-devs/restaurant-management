"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { MenuIcon } from "lucide-react"

import { Button } from "./button"

function setOpen(open: boolean) {
  document.getElementById("dashboard-sidebar")?.classList.toggle("-translate-x-full", !open)
  document.getElementById("dashboard-sidebar-backdrop")?.classList.toggle("hidden", !open)
  document.getElementById("dashboard-sidebar-toggle")?.setAttribute("aria-expanded", String(open))
  if (open) {
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>("#dashboard-sidebar nav button, #dashboard-sidebar nav a")?.focus()
    })
  }
}

/** Sidebar visibility lives in the DOM directly (see setOpen) since the sidebar and this toggle are siblings under a server component layout — no shared client state to lift it into. */
export function MobileNavToggle() {
  const pathname = usePathname()

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false)
        document.getElementById("dashboard-sidebar-toggle")?.focus()
      }
    }
    window.addEventListener("keydown", closeOnEscape)
    return () => window.removeEventListener("keydown", closeOnEscape)
  }, [])

  function toggle() {
    const isOpen = document.getElementById("dashboard-sidebar-toggle")?.getAttribute("aria-expanded") === "true"
    setOpen(!isOpen)
  }

  return (
    <Button id="dashboard-sidebar-toggle" variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Toggle navigation" aria-controls="dashboard-sidebar" aria-expanded="false" onClick={toggle}>
      <MenuIcon />
    </Button>
  )
}
