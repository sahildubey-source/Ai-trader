'use client';
import { Trade } from '@/lib/api';
import { CheckCircle, XCircle, Minus } from 'lucide-react';

interface TradeHistoryPanelProps {
  trades: Trade[];
}

const RESULT_CONFIG: Record<string, { icon: React.ReactNode; color: string }> = {
  WIN: { icon: <CheckCircle size={10} />, color: 'text-emerald-400' },
  LOSS: { icon: <XCircle size={10} />, color: 'text-red-400' },
  BREAKEVEN: { icon: <Minus size={10} />, color: 'text-gray-400' },
};

const EXIT_REASON_LABELS: Record<string, string> = {
  stop_loss: 'Stop Loss',
  take_profit: 'Take Profit',
  manual: 'Manual',
};

export function TradeHistoryPanel({ trades }: TradeHistoryPanelProps) {
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#2a3142]">
        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-widest">
          Trade History ({trades.length})
        </h3>
        <div className="flex gap-3 text-[10px]">
          <span className="text-emerald-400">{trades.filter((t) => t.result === 'WIN').length}W</span>
          <span className="text-red-400">{trades.filter((t) => t.result === 'LOSS').length}L</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {trades.length === 0 ? (
          <div className="flex items-center justify-center h-full text-gray-600 text-xs">
            No completed trades yet
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-gray-600 border-b border-[#2a3142]">
                <th className="px-4 py-2 text-left font-medium">Symbol</th>
                <th className="px-3 py-2 text-right font-medium">Entry</th>
                <th className="px-3 py-2 text-right font-medium">Exit</th>
                <th className="px-3 py-2 text-right font-medium">P&L</th>
                <th className="px-3 py-2 text-right font-medium">Exit Reason</th>
              </tr>
            </thead>
            <tbody>
              {trades.slice(0, 50).map((trade) => {
                const result = trade.result || 'BREAKEVEN';
                const cfg = RESULT_CONFIG[result] || RESULT_CONFIG.BREAKEVEN;
                const pnl = trade.pnl ?? 0;

                return (
                  <tr key={trade.id} className="border-b border-[#1a2035] hover:bg-[#1a2035] transition-colors">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className={cfg.color}>{cfg.icon}</span>
                        <span className="font-medium text-white">{trade.symbol.replace('USDT', '')}</span>
                      </div>
                      <div className="text-[10px] text-gray-600 mt-0.5">{trade.strategy}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-gray-400">
                      ${trade.entry_price.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-gray-400">
                      ${(trade.exit_price ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className={`font-bold ${pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
                      </span>
                      <div className="text-[10px] text-gray-600">
                        {(trade.pnl_pct ?? 0) >= 0 ? '+' : ''}{(trade.pnl_pct ?? 0).toFixed(2)}%
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded ${
                        trade.exit_reason === 'take_profit' ? 'bg-emerald-500/10 text-emerald-400' :
                        trade.exit_reason === 'stop_loss' ? 'bg-red-500/10 text-red-400' :
                        'bg-gray-500/10 text-gray-400'
                      }`}>
                        {EXIT_REASON_LABELS[trade.exit_reason ?? ''] ?? trade.exit_reason ?? '—'}
                      </span>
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
