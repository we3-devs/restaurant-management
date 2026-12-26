import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "../client"
import { toQueryString, type PaginatedResponse } from "../types"
import { queryKeys } from "../query-keys"
import { useKdsSocketConnected } from "../realtime/kds-socket"
import { useQueryPollingEnabled } from "../query-provider"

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

export interface DailyCashTransaction {
  id: number
  paymentNumber: string
  orderId: number
  orderNumber: string
  type: "payment" | "refund"
  method: "cash" | "card" | "online" | "credit" | "other"
  amount: number
  status: string
  paidAt: string
}

export interface DailyCashTransactionsParams {
  outletId: number | null
  date: string
  method?: DailyCashTransaction["method"] | "all"
  page?: number
  limit?: number
}

export function useDailyCashTransactions(params: DailyCashTransactionsParams) {
  return useQuery({
    queryKey: queryKeys.cashRegister.transactions(params),
    queryFn: () => apiClient<PaginatedResponse<DailyCashTransaction> & {
      businessDate: string
      openingBalance: number | null
      summary?: { totalAmount: number; byMethod: Record<string, number> }
    }>(`/cash-register/transactions${toQueryString(params)}`),
    enabled: params.outletId !== null,
  })
}

export function useTodayOpeningBalance(outletId: number | null, enabled = true) {
  const realtimeConnected = useKdsSocketConnected()
  const pollingEnabled = useQueryPollingEnabled()

  return useQuery({
    queryKey: queryKeys.cashRegister.openingBalance(outletId),
    queryFn: () => apiClient<TodayOpeningBalanceResponse>(`/cash-register/opening-balance/today${toQueryString({ outletId })}`),
    enabled: enabled && outletId !== null,
    refetchOnWindowFocus: true,
    refetchInterval: enabled && pollingEnabled && !realtimeConnected ? 5_000 : false,
    refetchIntervalInBackground: false,
  })
}

export function useSetTodayOpeningBalance(outletId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (amount: number) => apiClient<TodayOpeningBalanceResponse>(`/cash-register/opening-balance/today${toQueryString({ outletId })}`, {
      method: "POST",
      body: JSON.stringify({ amount }),
    }),
    onSuccess: async (data) => {
      queryClient.setQueryData(queryKeys.cashRegister.openingBalance(outletId), data)
      await queryClient.invalidateQueries({ queryKey: queryKeys.cashRegister.transactions() })
    },
  })
}
