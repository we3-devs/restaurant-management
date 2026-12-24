import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../client'
import { toQueryString } from '../types'

export interface Expense { id: number | string; outletId: number; expenseDate: string; category: string; description: string; amount: number; method: string; createdAt: string; kind?: 'expense' | 'refund'; orderId?: number | null; orderNumber?: string | null }
export interface CreateExpense { expenseDate: string; category: string; description: string; amount: number; method: 'cash' | 'card' | 'online' | 'other' }

export function useExpenses(outletId: number | null, date: string) {
  return useQuery({ queryKey: ['expenses', outletId, date], queryFn: () => apiClient<Expense[]>(`/cash-register/expenses${toQueryString({ outletId, date })}`), enabled: outletId !== null })
}

export function useCreateExpense(outletId: number) {
  const client = useQueryClient()
  return useMutation({ mutationFn: (expense: CreateExpense) => apiClient<Expense>(`/cash-register/expenses${toQueryString({ outletId })}`, { method: 'POST', body: JSON.stringify(expense) }), onSuccess: async () => { await client.invalidateQueries({ queryKey: ['expenses', outletId] }) } })
}
