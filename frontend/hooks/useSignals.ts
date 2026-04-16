'use client';
import { useState, useEffect } from 'react';
import { wsManager } from '@/lib/websocket';
import { api, Signal } from '@/lib/api';

interface SignalEvent extends Signal {
  type?: string;
}

export function useSignals(maxItems = 50) {
  const [signals, setSignals] = useState<SignalEvent[]>([]);
  const [tradeEvents, setTradeEvents] = useState<unknown[]>([]);

  // Load initial signal history
  useEffect(() => {
    api.getSignals(30).then(setSignals).catch(console.error);
  }, []);

  // Subscribe to live signal WS
  useEffect(() => {
    const unsub = wsManager.subscribe('signals', (data: unknown) => {
      const event = data as SignalEvent & { type: string };
      if (event.type === 'signal') {
        setSignals((prev) => [event, ...prev].slice(0, maxItems));
      } else if (event.type === 'trade_opened' || event.type === 'trade_closed') {
        setTradeEvents((prev) => [event, ...prev].slice(0, 20));
      }
    });
    return () => unsub();
  }, [maxItems]);

  return { signals, tradeEvents };
}
