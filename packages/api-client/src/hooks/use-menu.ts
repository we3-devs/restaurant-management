import { openDB, type DBSchema } from "idb"
import { useQuery } from "@tanstack/react-query"
import { apiClient } from "../client"
import { queryKeys } from "../query-keys"
import { useKdsSocketConnected } from "../realtime/kds-socket"
import { useQueryPollingEnabled } from "../query-provider"
import type { Food } from "./use-foods"
import type { FoodVariant } from "./use-food-variants"
import type { FoodCategory } from "./use-food-categories"

interface MenuCacheSchema extends DBSchema {
  menus: {
    key: string
    value: { key: string; version: string; data: MenuBootstrap }
  }
}

export interface MenuBootstrap {
  version: string
  foods: Food[]
  categories: FoodCategory[]
  foodVariants: FoodVariant[]
  variants: Array<{ id: number; name: string; sortOrder: number }>
  subVariants: Array<{ id: number; name: string; sortOrder: number }>
}

const DB_NAME = "rms-operational-cache"
const DB_VERSION = 1

async function database() {
  return openDB<MenuCacheSchema>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("menus")) db.createObjectStore("menus", { keyPath: "key" })
    },
  })
}

async function readMenu(key: string) {
  return (await database()).get("menus", key)
}

async function writeMenu(key: string, data: MenuBootstrap) {
  await (await database()).put("menus", { key, version: data.version, data })
}

/** Menu only. Orders, sessions, payments, kitchen state and availability stay server-driven. */
export function useMenu(outletId: number | null) {
  const realtimeConnected = useKdsSocketConnected()
  const pollingEnabled = useQueryPollingEnabled()

  return useQuery({
    queryKey: queryKeys.menu.cache(outletId),
    enabled: !!outletId && outletId > 0,
    // The POS renders this hook from several components. Keep remounts inside
    // one shared freshness window so each observer doesn't re-check version.
    // Resource websocket invalidations still refresh it immediately.
    staleTime: 5 * 60_000,
    // Resource websocket invalidations refresh the menu immediately. Check
    // the version periodically only while disconnected to recover from missed
    // events during a network or socket outage.
    refetchInterval: pollingEnabled && !realtimeConnected ? 60_000 : false,
    queryFn: async () => {
      const key = `outlet:${outletId}`
      const cached = await readMenu(key)
      try {
        const current = await apiClient<{ version: string }>(`/menu/version?outletId=${outletId}`)
        if (cached && cached.version === current.version) return cached.data
        const fresh = await apiClient<MenuBootstrap>(`/menu/bootstrap?outletId=${outletId}`)
        await writeMenu(key, fresh)
        return fresh
      } catch (error) {
        if (cached) return cached.data
        throw error
      }
    },
  })
}
