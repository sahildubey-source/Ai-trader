'use client';
import { useState, useEffect } from 'react';
import { Brain, ChevronRight, TrendingUp, Shield, Target, BarChart2, Zap } from 'lucide-react';
import { api, Trade } from '@/lib/api';

interface AIReasoningPanelProps {
  tradeId: number | null;
  activeTrades: Trade[];
  onSelectTrade: (id: number | null) => void;
}

const STRATEGY_INFO: Record<string, { color: string; description: string }> = {
  Momentum: {
    color: 'text-blue-400',
    description: 'EMA crossover + RSI + Volume analysis',
  },
  Breakout: {
    color: 'text-purple-400',
    description: 'Bollinger Band breakout + ATR stop',
  },
  MeanReversion: {
    color: 'text-yellow-400',
    description: 'Z-score deviation + RSI extremes',
  },
};

function ConfidenceGauge({ value }: { value: number }) {
  const color = value >= 80 ? '#10b981' : value >= 65 ? '#3b82f6' : '#f59e0b';
  const circumference = 2 * Math.PI * 36;
  const offset = circumference - (value / 100) * circumference;

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-24 h-24">
        <svg className="rotate-[-90deg]" width="96" height="96" viewBox="0 0 96 96">
          <circle cx="48" cy="48" r="36" fill="none" stroke="#2a3142" strokeWidth="8" />
          <circle
            cx="48" cy="48" r="36"
            fill="none"
            stroke={color}
            strokeWidth="8"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 0.8s ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold text-white">{value.toFixed(0)}</span>
          <span className="text-[10px] text-gray-500">%</span>
        </div>
      </div>
      <span className="text-xs text-gray-500 mt-1">AI Confidence</span>
    </div>
  );
}

function IndicatorRow({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between items-center py-1.5 border-b border-[#1a2035] last:border-0">
      <span className="text-xs text-gray-500">{label}</span>
      <span className="text-xs font-mono font-medium text-gray-200">{value}</span>
    </div>
  );
}

export function AIReasoningPanel({ tradeId, activeTrades, onSelectTrade }: AIReasoningPanelProps) {
  const [trade, setTrade] = useState<Trade | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!tradeId) {
      setTrade(null);
      return;
    }
    setLoading(true);
    api.getTrade(tradeId)
      .then(setTrade)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [tradeId]);

  const stratInfo = trade ? STRATEGY_INFO[trade.strategy] : null;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#2a3142]">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded bg-purple-600/20 flex items-center justify-center">
            <Brain size={13} className="text-purple-400" />
          </div>
          <h2 className="text-xs font-semibold text-gray-300 uppercase tracking-widest">AI Reasoning</h2>
        </div>
      </div>

      {!trade && !loading && (
        <div className="flex flex-col h-full">
          {/* Active trades list */}
          <div className="px-4 py-3">
            <p className="text-xs text-gray-500 mb-3">Select a trade to see AI analysis</p>
            {activeTrades.length > 0 ? (
              <div className="space-y-2">
                {activeTrades.map((t) => {
                  const pnl = t.live_pnl ?? 0;
                  return (
                    <button
                      key={t.id}
                      onClick={() => onSelectTrade(t.id)}
                      className="w-full p-3 rounded-lg bg-[#131722] hover:bg-[#1e2537] border border-[#2a3142] transition-all text-left"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">{t.symbol.replace('USDT', '')}</span>
                        <span className={`text-xs font-bold ${pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-[10px] text-gray-500">{t.strategy}</span>
                        <span className="text-[10px] text-blue-400">{t.confidence.toFixed(0)}% conf</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-gray-600 text-center py-8">
                <Brain size={32} className="mx-auto opacity-20 mb-2" />
                Awaiting AI signal...
              </div>
            )}
          </div>
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center flex-1 text-gray-600 text-xs">
          Loading analysis...
        </div>
      )}

      {trade && (
        <div className="flex-1 overflow-y-auto">
          {/* Back button */}
          <button
            onClick={() => onSelectTrade(null)}
            className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-300 px-4 py-2 transition-colors"
          >
            ← All trades
          </button>

          {/* Trade header */}
          <div className="px-4 pb-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-lg font-bold text-white">{trade.symbol.replace('USDT', '')}/USDT</span>
              <span className={`text-xs font-semibold ${stratInfo?.color ?? 'text-gray-400'}`}>
                {trade.strategy}
              </span>
            </div>
            <p className="text-[10px] text-gray-500">{stratInfo?.description}</p>
          </div>

          {/* Confidence gauge */}
          <div className="px-4 py-3 border-y border-[#2a3142] flex justify-center bg-[#131722]">
            <ConfidenceGauge value={trade.confidence} />
          </div>

          {/* AI Reasoning */}
          <div className="px-4 py-3 border-b border-[#2a3142]">
            <div className="flex items-center gap-1.5 mb-2">
              <Zap size={12} className="text-yellow-400" />
              <span className="text-xs font-semibold text-gray-400">Signal Reasoning</span>
            </div>
            <p className="text-xs text-gray-300 leading-relaxed">{trade.ai_reason}</p>
          </div>

          {/* Trade metrics */}
          <div className="px-4 py-3 border-b border-[#2a3142]">
            <div className="flex items-center gap-1.5 mb-2">
              <BarChart2 size={12} className="text-blue-400" />
              <span className="text-xs font-semibold text-gray-400">Trade Metrics</span>
            </div>
            <div className="space-y-0">
              <IndicatorRow label="Entry Price" value={`$${trade.entry_price.toLocaleString('en-US', { maximumFractionDigits: 4 })}`} />
              <IndicatorRow label="Stop Loss" value={`$${trade.stop_loss.toLocaleString('en-US', { maximumFractionDigits: 4 })}`} />
              <IndicatorRow label="Take Profit" value={`$${trade.take_profit.toLocaleString('en-US', { maximumFractionDigits: 4 })}`} />
              <IndicatorRow label="Quantity" value={trade.quantity.toFixed(6)} />
              <IndicatorRow label="Position Value" value={`$${trade.position_value.toFixed(2)}`} />
              <IndicatorRow label="Entry Fee" value={`$${trade.entry_fee.toFixed(4)}`} />
              {trade.pnl !== null && (
                <IndicatorRow
                  label="Final P&L"
                  value={`${trade.pnl >= 0 ? '+' : ''}$${trade.pnl.toFixed(2)} (${trade.pnl_pct?.toFixed(2)}%)`}
                />
              )}
            </div>
          </div>

          {/* Indicators */}
          {trade.indicators && Object.keys(trade.indicators).length > 0 && (
            <div className="px-4 py-3">
              <div className="flex items-center gap-1.5 mb-2">
                <TrendingUp size={12} className="text-emerald-400" />
                <span className="text-xs font-semibold text-gray-400">Indicator Values</span>
              </div>
              <div className="space-y-0">
                {Object.entries(trade.indicators).map(([key, val]) => (
                  <IndicatorRow
                    key={key}
                    label={key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                    value={typeof val === 'number' ? val.toFixed(key.includes('pct') || key.includes('ratio') ? 2 : 4) : String(val)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
