'use client';
import { useState } from 'react';
import { Activity, BarChart2, TrendingUp, Wifi, WifiOff, Zap } from 'lucide-react';
import { useMarketData } from '@/hooks/useMarketData';
import { useTrades } from '@/hooks/useTrades';
import { useSignals } from '@/hooks/useSignals';
import { CandlestickChart } from '@/components/chart/CandlestickChart';
import { WatchlistPanel } from '@/components/watchlist/WatchlistPanel';
import { ActiveTradesPanel } from '@/components/trades/ActiveTradesPanel';
import { TradeHistoryPanel } from '@/components/trades/TradeHistoryPanel';
import { AIReasoningPanel } from '@/components/ai/AIReasoningPanel';
import { AnalyticsDashboard } from '@/components/analytics/AnalyticsDashboard';
import { SignalsFeed } from '@/components/signals/SignalsFeed';
import { TopBar } from '@/components/layout/TopBar';

type ActiveTab = 'chart' | 'analytics' | 'signals';

export default function HomePage() {
  const [activeSymbol, setActiveSymbol] = useState('BTCUSDT');
  const [activeTab, setActiveTab] = useState<ActiveTab>('chart');
  const [selectedTradeId, setSelectedTradeId] = useState<number | null>(null);

  const { prices, latestTick, connected } = useMarketData();
  const { activeTrades, tradeHistory, closeTrade } = useTrades();
  const { signals } = useSignals();

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-[#0b0e14]">
      {/* ── Top Bar ─────────────────────────────────────────── */}
      <TopBar
        connected={connected}
        activeTrades={activeTrades.length}
        prices={prices}
      />

      {/* ── Main Layout ──────────────────────────────────────── */}
      <div className="flex flex-col lg:flex-row flex-1 overflow-hidden relative">
        {/* ── Left: Watchlist (Bottom sheet on mobile, left block on desktop) ──────────────── */}
        <div className="absolute inset-x-0 bottom-0 z-50 lg:static lg:w-56 flex-shrink-0 border-t lg:border-t-0 lg:border-r border-[#2a3142] bg-[#0f1219] transition-all transform translate-y-full lg:translate-y-0 peer-checked:translate-y-0 h-80 lg:h-auto overflow-y-auto overflow-x-hidden" id="watchlist-sheet">
          <WatchlistPanel
            prices={prices}
            activeSymbol={activeSymbol}
            onSelectSymbol={setActiveSymbol}
          />
        </div>

        {/* Watchlist Mobile Toggle Overlay */}
        <label className="lg:hidden absolute bottom-4 left-1/2 -translate-x-1/2 z-50 bg-blue-600 text-white px-4 py-2 rounded-full cursor-pointer shadow-lg text-sm font-bold shadow-blue-500/20" htmlFor="watchlist-toggle">
          ☰ Watchlist
        </label>
        <input type="checkbox" id="watchlist-toggle" className="peer hidden" />

        <div className="peer-checked:block hidden lg:hidden fixed inset-0 bg-black/60 z-40" />


        {/* ── Center: Chart + Trades ──────── */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          {/* Tab bar */}
          <div className="flex items-center gap-1 px-4 py-2 border-b border-[#2a3142] bg-[#0f1219]">
            {(['chart', 'analytics', 'signals'] as ActiveTab[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`tab-btn ${activeTab === tab ? 'active' : ''}`}
              >
                {tab === 'chart' && <span className="flex items-center gap-1.5"><BarChart2 size={14} />{activeSymbol}</span>}
                {tab === 'analytics' && <span className="flex items-center gap-1.5"><TrendingUp size={14} />Analytics</span>}
                {tab === 'signals' && (
                  <span className="flex items-center gap-1.5">
                    <Zap size={14} />Signals
                    {signals.length > 0 && (
                      <span className="ml-1 bg-blue-600 text-white text-xs rounded-full px-1.5 py-0.5 leading-none">
                        {signals.length}
                      </span>
                    )}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Content area */}
          <div className="flex-1 flex flex-col overflow-hidden">
            {activeTab === 'chart' && (
              <>
                {/* Chart */}
                <div className="flex-1 min-h-0 p-3">
                  <CandlestickChart
                    symbol={activeSymbol}
                    latestTick={latestTick || undefined}
                  />
                </div>

                {/* Active + History trades (bottom 40%) */}
                <div className="h-auto lg:h-72 border-t border-[#2a3142] flex flex-col xl:flex-row overflow-hidden">
                  <div className="flex-1 overflow-hidden border-b xl:border-b-0 xl:border-r border-[#2a3142]">
                    <ActiveTradesPanel
                      trades={activeTrades}
                      onClose={closeTrade}
                      onSelectTrade={setSelectedTradeId}
                    />
                  </div>
                  <div className="flex-1 overflow-hidden overflow-x-auto">
                    <TradeHistoryPanel trades={tradeHistory} />
                  </div>
                </div>
              </>
            )}

            {activeTab === 'analytics' && (
              <div className="flex-1 overflow-y-auto p-4">
                <AnalyticsDashboard />
              </div>
            )}

            {activeTab === 'signals' && (
              <div className="flex-1 overflow-y-auto p-4">
                <SignalsFeed signals={signals} />
              </div>
            )}
          </div>
        </div>

        {/* ── Right: AI Reasoning ──────────── */}
        <div className="w-full lg:w-80 h-1/3 lg:h-auto flex-shrink-0 border-t lg:border-t-0 lg:border-l border-[#2a3142] bg-[#0f1219] overflow-y-auto">
          <AIReasoningPanel
            tradeId={selectedTradeId}
            activeTrades={activeTrades}
            onSelectTrade={setSelectedTradeId}
          />
        </div>
      </div>
    </div>
  );
}
