"use client"

import { useEffect, useId, useState } from "react"
import Link, { useLinkStatus } from "next/link"
import { usePathname } from "next/navigation"
import { ChevronDown, type LucideIcon } from "lucide-react"

import { cn } from "./cn"

interface AppSidebarNavProps {
  /** Already permission-filtered nav groups — each app computes this itself (e.g. via its own visibleNavGroups()) since which groups/links exist differs per app. */
  groups: NavGroup[]
  /** Icon-only rail mode — each group renders as a single icon; clicking one expands the sidebar via onExpandGroup. */
  collapsed?: boolean
  onExpandGroup?: (groupLabel: string) => void
  /** Set right after expanding from the icon rail, so the group that was clicked opens automatically instead of whichever one matches the current route. */
  forceOpenGroup?: string | null
}

export interface NavLink {
  href: string
  label: string
}

export interface NavGroup {
  label: string
  icon: LucideIcon
  links: NavLink[]
}

export function AppSidebarNav({
  groups,
  collapsed = false,
  onExpandGroup,
  forceOpenGroup,
}: AppSidebarNavProps) {
  const pathname = usePathname()

  const activeGroupLabel = groups.find((group) =>
    group.links.some((link) => isNavLinkActive(pathname, link.href)),
  )?.label
  const [openGroup, setOpenGroup] = useState(activeGroupLabel)

  useEffect(() => {
    setOpenGroup(forceOpenGroup ?? activeGroupLabel)
  }, [activeGroupLabel, forceOpenGroup])

  if (collapsed) {
    return (
      <nav className="flex h-full flex-col items-center gap-1 overflow-y-auto px-2 py-4">
        {groups.map((group) => {
          const Icon = group.icon
          const active = group.label === activeGroupLabel
          return (
            <button
              key={group.label}
              type="button"
              title={group.label}
              aria-label={`Expand ${group.label}`}
              onClick={() => onExpandGroup?.(group.label)}
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-md transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              )}
            >
              <Icon className="size-4.5" />
            </button>
          )
        })}
      </nav>
    )
  }

  return (
    <nav className="flex h-full flex-col gap-1 overflow-y-auto px-3 py-4">
      {groups.map((group) => (
        <NavSection
          key={group.label}
          group={group}
          pathname={pathname}
          open={group.label === openGroup}
          onToggle={() => setOpenGroup((current) => (current === group.label ? undefined : group.label))}
        />
      ))}
    </nav>
  )
}



function NavSection({
  group,
  pathname,
  open,
  onToggle,
}: {
  group: NavGroup
  pathname: string
  open: boolean
  onToggle: () => void
}) {
  const Icon = group.icon
  const linksId = useId()

  return (
    <div className="flex flex-col" data-nav-group={group.label}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={linksId}
        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      >
        <Icon className="size-3.5 shrink-0" />
        <span className="flex-1 text-left">{group.label}</span>
        <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      <div
        id={linksId}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-150 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="mt-0.5 flex flex-col gap-0.5 pl-5">
            {group.links.map((link) => {
              const active = isNavLinkActive(pathname, link.href)
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  tabIndex={open ? 0 : -1}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-sm transition-colors duration-150",
                    active
                      ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                      : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  )}
                >
                  {link.label}
                </Link>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

function isNavLinkActive(pathname: string, href: string): boolean {
  // The dashboard home link is a landing page, not a parent route. Without
  // this exception it stays highlighted on every dashboard sub-page.
  if (href === "/dashboard") return pathname === href
  return pathname === href || pathname.startsWith(`${href}/`)
}
