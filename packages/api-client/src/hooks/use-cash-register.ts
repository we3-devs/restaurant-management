import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "../client"
import { toQueryString } from "../types"
import { queryKeys } from "../query-keys"

export interface CashOpeningBalance {
  id: number
  outletId: number
  businessDate: string
  amount: number
  recordedBy: number
  createdAt: string
}

interface TodayOpeningBalanceResponse {
  businessDate: string
  balance: CashOpeningBalance | null
}

export function useTodayOpeningBalance(outletId: number | null, enabled = true) {
  return useQuery({
    queryKey: queryKeys.cashRegister.openingBalance(outletId),
    queryFn: () => apiClient<TodayOpeningBalanceResponse>(`/cash-register/opening-balance/today${toQueryString({ outletId })}`),
    enabled: enabled && outletId !== null,
    refetchOnWindowFocus: true,
  })
}

export function useSetTodayOpeningBalance(outletId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (amount: number) => apiClient<TodayOpeningBalanceResponse>(`/cash-register/opening-balance/today${toQueryString({ outletId })}`, {
      method: "POST",
      body: JSON.stringify({ amount }),
    }),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.cashRegister.openingBalance(outletId), data),
  })
}
