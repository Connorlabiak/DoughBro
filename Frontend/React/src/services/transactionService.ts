import { apiFetch } from "@/lib/apiClient";
import type { SyncTransactionsResponse, Transaction, UpdateTransactionRequest } from "@/types/api";

export function syncTransactions() {
    return apiFetch<SyncTransactionsResponse>("/api/transactions/sync", {
        method: "POST",
    });
}

export function getTransactions(limit = 50) {
    return apiFetch<Transaction[]>(`/api/transactions/get?limit=${limit}`);
}

export function getTransactionsInRange(startDate: string, endDate: string) {
    const query = new URLSearchParams({ limit: "2147483647", startDate, endDate });
    return apiFetch<Transaction[]>(`/api/transactions/get?${query}`);
}

export function getTransactionsByCategory(categoryId: string) {
    return apiFetch<Transaction[]>(`/api/transactions/category/${categoryId}`);
}

export function updateTransaction(transactionId: string, body: UpdateTransactionRequest) {
    return apiFetch<void>(`/api/transactions/${transactionId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
    });
}
