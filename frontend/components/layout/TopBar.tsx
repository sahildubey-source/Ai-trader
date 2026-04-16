'use client';
import { Activity, TrendingUp, TrendingDown } from 'lucide-react';
import { PriceData } from '@/lib/api';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface TopBarProps {
  connected: boolean;
  activeTrades: number;
  prices?: Record<string, PriceData>;
}

export function TopBar({ connected, activeTrades, prices }: TopBarProps) {
  const [perf, setPerf] = useState<{ portfolio_value: number; total_pnl: number; total_pnl_pct: number } | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await api.getPerformance();
        setPerf({ portfolio_value: data.portfolio_value, total_pnl: data.total_pnl, total_pnl_pct: data.total_pnl_pct });
      } catch {}
    };
    load();
    const interval = setInterval(load, 5000);
    return () => clearInterval(interval);
  }, []);

  const now = new Date().toLocaleTimeString('en-US', { hour12: false });
  const pnlPositive = (perf?.total_pnl ?? 0) >= 0;

  return (
    <header className="flex flex-col md:flex-row items-center justify-between px-4 py-3 md:py-0 h-auto md:h-14 border-b border-[#2a3142] bg-[#0f1219] shrink-0 gap-3 md:gap-0">
      {/* Logo */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
            <Activity size={16} className="text-white" />
          </div>
          <div>
            <span className="font-bold text-white text-sm tracking-wide">AI</span>
            <span className="font-bold text-blue-400 text-sm tracking-wide">TRADER</span>
          </div>
        </div>
        <div className="h-5 w-px bg-[#2a3142] mx-1" />
        <span className="text-xs text-gray-500">Paper Trading</span>
      </div>

      {/* Portfolio summary */}
      <div className="flex items-center gap-6">
        {perf && (
          <>
            <div className="text-center">
              <div className="text-xs text-gray-500 mb-0.5">Portfolio</div>
              <div className="text-sm font-bold text-white">
                ${perf.portfolio_value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
            <div className="text-center">
              <div className="text-xs text-gray-500 mb-0.5">Total P&L</div>
              <div className={`text-sm font-bold flex items-center gap-1 ${pnlPositive ? 'text-emerald-400' : 'text-red-400'}`}>
                {pnlPositive ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                {pnlPositive ? '+' : ''}{perf.total_pnl.toFixed(2)} ({perf.total_pnl_pct.toFixed(2)}%)
              </div>
            </div>
          </>
        )}

        <div className="text-center">
          <div className="text-xs text-gray-500 mb-0.5">Open Positions</div>
          <div className="text-sm font-bold text-white">{activeTrades}</div>
        </div>
      </div>

      {/* Status */}
      <div className="flex items-center gap-3">
        <div className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full ${connected ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
          {connected ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 pulse-dot" />
              <span>LIVE</span>
            </>
          ) : (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
              <span>OFFLINE</span>
            </>
          )}
        </div>
        <div className="text-xs text-gray-500 font-mono">{now}</div>
      </div>
    </header>
  );
}
