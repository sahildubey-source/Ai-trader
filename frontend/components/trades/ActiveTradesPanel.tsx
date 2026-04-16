'use client';
import { useState } from 'react';
import { X, TrendingUp, Shield, Target } from 'lucide-react';
import { Trade } from '@/lib/api';

interface ActiveTradesPanelProps {
  trades: Trade[];
  onClose: (id: number) => Promise<void>;
  onSelectTrade: (id: number | null) => void;
}

const STRATEGY_COLORS: Record<string, string> = {
  Momentum: 'badge-blue',
  Breakout: 'badge-purple',
  MeanReversion: 'badge-yellow',
};

export function ActiveTradesPanel({ trades, onClose, onSelectTrade }: ActiveTradesPanelProps) {
  const [closing, setClosing] = useState<number | null>(null);

  const handleClose = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setClosing(id);
    try {
      await onClose(id);
    } finally {
      setClosing(null);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#2a3142]">
        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-widest">
          Active Positions ({trades.length})
        </h3>
      </div>

      <div className="flex-1 overflow-y-auto">
        {trades.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-600">
            <TrendingUp size={24} className="mb-2 opacity-30" />
            <p className="text-xs">No open positions</p>
            <p className="text-[10px] mt-1">AI signals will trigger trades</p>
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-gray-600 border-b border-[#2a3142]">
                <th className="px-4 py-2 text-left font-medium">Symbol</th>
                <th className="px-3 py-2 text-right font-medium">Entry</th>
                <th className="px-3 py-2 text-right font-medium">Current</th>
                <th className="px-3 py-2 text-right font-medium">P&L</th>
                <th className="px-3 py-2 text-right font-medium">SL / TP</th>
                <th className="px-3 py-2 text-right font-medium">Conf.</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {trades.map((trade) => {
                const pnl = trade.live_pnl ?? 0;
                const pnlPct = trade.live_pnl_pct ?? 0;
                const positive = pnl >= 0;

                return (
                  <tr
                    key={trade.id}
                    onClick={() => onSelectTrade(trade.id)}
                    className="border-b border-[#1a2035] hover:bg-[#1a2035] cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-semibold text-white">{trade.symbol.replace('USDT', '')}/USDT</span>
                        <span className={`badge ${STRATEGY_COLORS[trade.strategy] ?? 'badge-blue'}`} style={{ fontSize: '9px' }}>
                          {trade.strategy}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-gray-300">
                      ${trade.entry_price.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-gray-300">
                      ${(trade.current_price ?? trade.entry_price).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className={`flex flex-col items-end ${positive ? 'text-emerald-400' : 'text-red-400'}`}>
                        <span className="font-bold">
                          {positive ? '+' : ''}${pnl.toFixed(2)}
                        </span>
                        <span className="text-[10px]">
                          {positive ? '+' : ''}{pnlPct.toFixed(2)}%
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="flex flex-col items-end gap-0.5">
                        <span className="text-red-400 text-[10px] flex items-center gap-0.5">
                          <Shield size={8} /> ${trade.stop_loss.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                        </span>
                        <span className="text-emerald-400 text-[10px] flex items-center gap-0.5">
                          <Target size={8} /> ${trade.take_profit.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-blue-400 font-semibold">{trade.confidence.toFixed(0)}%</span>
                        <div className="w-10 h-1 bg-[#2a3142] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-500 rounded-full conf-fill"
                            style={{ width: `${trade.confidence}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <button
                        onClick={(e) => handleClose(trade.id, e)}
                        disabled={closing === trade.id}
                        className="p-1 rounded hover:bg-red-500/20 text-gray-500 hover:text-red-400 transition-colors disabled:opacity-50"
                        title="Close position"
                      >
                        <X size={12} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
