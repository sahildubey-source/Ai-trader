'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { wsManager } from '@/lib/websocket';
import { api, PriceData } from '@/lib/api';

export interface LiveTick {
  symbol: string;
  price: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  timestamp: number;
  is_closed: boolean;
}

export function useMarketData() {
  const [prices, setPrices] = useState<Record<string, PriceData>>({});
  const [latestTick, setLatestTick] = useState<LiveTick | null>(null);
  const [connected, setConnected] = useState(false);

  // Load initial prices from REST
  useEffect(() => {
    api.getPrices().then((data) => {
      const map: Record<string, PriceData> = {};
      data.forEach((p) => (map[p.symbol] = p));
      setPrices(map);
    }).catch(console.error);
  }, []);

  // Subscribe to live WS price ticks
  useEffect(() => {
    const unsub = wsManager.subscribe('prices', (data: unknown) => {
      const tick = data as LiveTick;
      setLatestTick(tick);
      setConnected(true);
      setPrices((prev) => ({
        ...prev,
        [tick.symbol]: {
          ...prev[tick.symbol],
          symbol: tick.symbol,
          price: tick.price,
          timestamp: tick.timestamp,
        } as PriceData,
      }));
    });

    return () => {
      unsub();
    };
  }, []);

  return { prices, latestTick, connected };
}
