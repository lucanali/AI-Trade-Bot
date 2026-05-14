"use client";

import { useCallback, useEffect, useState } from "react";
import { apiCall } from "../lib/api";

export type UserTrade = {
  id: string;
  action: string;
  asset: string;
  symbol: string;
  amountUsdt: number;
  price: number;
  quantity: number;
  orderId: string;
  reasoning: string;
  confidence: number;
  executedAt: string;
  position: { entryPrice: number; isOpen: boolean } | null;
};

export type UserTradeResponse = {
  trades: UserTrade[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
};

export type OpenPosition = {
  id: string;
  asset: string;
  symbol: string;
  entryPrice: number;
  quantity: number;
  amountSpent: number;
  quoteAsset: string;
  status: string;
  pendingSellReason: string | null;
  lastMonitoredAt: string | null;
  monitoringNotes: string | null;
  riskProfileUsed: string;
  maxLossPctUsed: number;
  profitTargetPctUsed: number;
  timeHorizonUsed: string;
  openedAt: string;
  currentPrice: number | null;
  currentValue: number | null;
  profitLoss: number | null;
  profitLossPct: number | null;
  distanceToStopLoss: number | null;
  distanceToTarget: number | null;
};

export type UserStats = {
  totalTrades: number;
  totalAmountInvested: number;
  openPositions: number;
  closedPositions: number;
  mostTradedAsset: string | null;
  firstTradeAt: string | null;
};

type HookResult<TData> = {
  data: TData;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
};

export function useTradeHistory(token: string | null, page = 1, limit = 10): HookResult<UserTradeResponse> {
  const [data, setData] = useState<UserTradeResponse>({
    trades: [],
    totalCount: 0,
    currentPage: page,
    totalPages: 1
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTrades = useCallback(async () => {
    if (!token) {
      setData({ trades: [], totalCount: 0, currentPage: page, totalPages: 1 });
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const response = await apiCall(`/api/user/trades?page=${page}&limit=${limit}`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      const payload = (await response.json()) as UserTradeResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not load trade history.");
      }
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load trade history.");
    } finally {
      setIsLoading(false);
    }
  }, [token, page, limit]);

  useEffect(() => {
    void fetchTrades();
  }, [fetchTrades]);

  return { data, isLoading, error, refetch: fetchTrades };
}

export function useOpenPositions(token: string | null): HookResult<OpenPosition[]> {
  const [data, setData] = useState<OpenPosition[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPositions = useCallback(async () => {
    if (!token) {
      setData([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const response = await apiCall("/api/user/positions", {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      const payload = (await response.json()) as { positions?: OpenPosition[]; error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not load positions.");
      }
      setData(payload.positions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load positions.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchPositions();
  }, [fetchPositions]);

  return { data, isLoading, error, refetch: fetchPositions };
}

export function useUserStats(token: string | null): HookResult<UserStats | null> {
  const [data, setData] = useState<UserStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    if (!token) {
      setData(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const response = await apiCall("/api/user/stats", {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      const payload = (await response.json()) as { stats?: UserStats; error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not load stats.");
      }
      setData(payload.stats ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load stats.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  return { data, isLoading, error, refetch: fetchStats };
}
