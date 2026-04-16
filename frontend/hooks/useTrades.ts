'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, Trade } from '@/lib/api';

export function useTrades(pollInterval = 3000) {
  const [activeTrades, setActiveTrades] = useState<Trade[]>([]);
  const [tradeHistory, setTradeHistory] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchActive = useCallback(async () => {
    try {
      const data = await api.getActiveTrades();
      setActiveTrades(data);
    } catch (e) {
      console.error('Failed to fetch active trades:', e);
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    try {
      const data = await api.getTrades(100);
      setTradeHistory(data.filter((t) => t.status === 'CLOSED'));
    } catch (e) {
      console.error('Failed to fetch trade history:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchActive();
    fetchHistory();
    const interval = setInterval(fetchActive, pollInterval);
    return () => clearInterval(interval);
  }, [fetchActive, fetchHistory, pollInterval]);

  const closeTrade = useCallback(async (id: number) => {
    try {
      await api.closeTrade(id);
      await fetchActive();
      await fetchHistory();
    } catch (e) {
      console.error('Failed to close trade:', e);
      throw e;
    }
  }, [fetchActive, fetchHistory]);

  return { activeTrades, tradeHistory, loading, closeTrade, refresh: fetchActive };
}
