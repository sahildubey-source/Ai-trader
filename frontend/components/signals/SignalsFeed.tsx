'use client';
import { Zap, TrendingUp, TrendingDown, Clock, Brain, CheckCircle } from 'lucide-react';
import { Signal } from '@/lib/api';

interface SignalsFeedProps {
  signals: Signal[];
}

const STRATEGY_CONFIG: Record<string, { badge: string; label: string }> = {
  Momentum: { badge: 'badge-blue', label: 'Momentum' },
  Breakout: { badge: 'badge-purple', label: 'Breakout' },
  MeanReversion: { badge: 'badge-yellow', label: 'Mean Rev.' },
};

function ConfidenceBar({ value }: { value: number }) {
  const color = value >= 80 ? 'bg-emerald-500' : value >= 65 ? 'bg-blue-500' : 'bg-yellow-500';
  return (
    <div className="w-20 h-1.5 bg-[#2a3142] rounded-full overflow-hidden">
      <div className={`h-full ${color} rounded-full conf-fill`} style={{ width: `${value}%` }} />
    </div>
  );
}

function formatTime(ts: string): string {
  return new Date(ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatDate(ts: string): string {
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function SignalsFeed({ signals }: SignalsFeedProps) {
  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded bg-blue-600/20 flex items-center justify-center">
            <Zap size={13} className="text-blue-400" />
          </div>
          <h2 className="text-sm font-semibold text-gray-300">Live AI Signal Feed</h2>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-400 pulse-dot" />
          <span className="text-gray-500">Live</span>
        </div>
      </div>

      {/* Signal cards */}
      {signals.length === 0 ? (
        <div className="text-center py-16 text-gray-600">
          <Brain size={48} className="mx-auto opacity-20 mb-3" />
          <p className="text-sm">No signals generated yet</p>
          <p className="text-xs mt-1 text-gray-700">
            AI strategies run every 60 seconds<br />
            and require 30+ candles of data
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {signals.map((signal, idx) => {
            const cfg = STRATEGY_CONFIG[signal.strategy] ?? { badge: 'badge-blue', label: signal.strategy };
            const isBuy = signal.signal_type === 'BUY';
            const isHold = signal.signal_type === 'HOLD';
            const borderColor = isBuy ? 'border-l-emerald-500' : isHold ? 'border-l-gray-500' : 'border-l-red-500';

            return (
              <div
                key={signal.id ?? idx}
                className={`glass-card p-4 slide-in border-l-2 w-full ${borderColor}`}
              >
                {/* Top row */}
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-white">{signal.symbol.replace('USDT', '')}/USDT</span>
                    <span className={`badge ${isBuy ? 'badge-green' : isHold ? 'bg-gray-500/20 text-gray-400 border border-gray-500/30' : 'badge-red'}`}>
                      {isBuy ? <TrendingUp size={10} /> : isHold ? <div className="w-1.5 h-1.5 rounded-full bg-gray-400" /> : <TrendingDown size={10} />}
                      {signal.signal_type}
                    </span>
                    <span className={`badge ${cfg.badge}`}>{cfg.label}</span>
                    {signal.acted_on && (
                      <span className="badge badge-green">
                        <CheckCircle size={9} /> Traded
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-xs text-gray-500 shrink-0">
                    <Clock size={10} />
                    <span>{formatDate(signal.timestamp)} {formatTime(signal.timestamp)}</span>
                  </div>
                </div>

                {/* Price + Confidence */}
                <div className="flex items-center gap-4 mb-3">
                  <div>
                    <div className="text-[10px] text-gray-500">Signal Price</div>
                    <div className="text-sm font-mono font-bold text-gray-200">
                      ${signal.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-gray-500 mb-1">
                      Confidence: <span className="text-blue-400 font-semibold">{signal.confidence.toFixed(1)}%</span>
                    </div>
                    <ConfidenceBar value={signal.confidence} />
                  </div>
                </div>

                {/* Reasoning */}
                <div className="bg-[#131722] rounded-lg px-3 py-2.5 mb-3">
                  <div className="flex items-center gap-1 mb-1">
                    <Brain size={10} className="text-purple-400" />
                    <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">AI Reasoning</span>
                  </div>
                  <p className="text-xs text-gray-300 leading-relaxed">{signal.reasoning}</p>
                </div>

                {/* Indicators */}
                {signal.indicators && Object.keys(signal.indicators).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(signal.indicators).map(([key, val]) => (
                      <div key={key} className="flex items-center gap-1 bg-[#131722] rounded px-2 py-1">
                        <span className="text-[10px] text-gray-500">{key.replace(/_/g, ' ').toUpperCase()}:</span>
                        <span className="text-[10px] font-mono font-semibold text-gray-200">
                          {typeof val === 'number' ? val.toFixed(2) : String(val)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
