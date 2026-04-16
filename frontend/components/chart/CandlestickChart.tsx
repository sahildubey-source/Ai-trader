/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { createChart, IChartApi, CrosshairMode, LineWidth } from 'lightweight-charts';
import { api } from '@/lib/api';
import { LiveTick } from '@/hooks/useMarketData';
import { Loader2 } from 'lucide-react';

interface CandlestickChartProps {
  symbol: string;
  latestTick?: LiveTick;
}

const INTERVALS = [
  { label: '1m',  value: '1m'  },
  { label: '5m',  value: '5m'  },
  { label: '15m', value: '15m' },
  { label: '1h',  value: '1h'  },
  { label: '4h',  value: '4h'  },
  { label: '1d',  value: '1d'  },
];

const INTERVAL_LIMITS: Record<string, number> = {
  '1m': 300, '5m': 300, '15m': 200, '1h': 200, '4h': 200, '1d': 365,
};

export function CandlestickChart({ symbol, latestTick }: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<any>(null);
  const volumeSeriesRef = useRef<any>(null);
  const [loading, setLoading] = useState(true);
  const [currentPrice, setCurrentPrice] = useState<number | null>(null);
  const [interval, setInterval] = useState('1m');
  const lastSymbol = useRef('');
  const lastInterval = useRef('');

  // Stable ref so initChart can safely call loadData after series init
  const loadDataRef = useRef<(sym: string, iv: string) => Promise<void>>(async () => {});

  const initChart = useCallback(() => {
    if (!containerRef.current) return;
    if (chartRef.current) { chartRef.current.remove(); chartRef.current = null; }

    const chart = createChart(containerRef.current, {
      layout: { background: { color: '#0f1219' }, textColor: '#94a3b8' },
      grid: { vertLines: { color: '#1a2035' }, horzLines: { color: '#1a2035' } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#3b82f6', width: 1 as LineWidth, style: 3 },
        horzLine: { color: '#3b82f6', width: 1 as LineWidth, style: 3 },
      },
      rightPriceScale: { borderColor: '#2a3142' },
      timeScale: { borderColor: '#2a3142', timeVisible: true, secondsVisible: false },
      handleScroll: true,
      handleScale: true,
    });

    import('lightweight-charts').then(({ CandlestickSeries, HistogramSeries }) => {
      if (!chart) return;
      const cs = chart.addSeries(CandlestickSeries, {
        upColor: '#10b981', downColor: '#ef4444',
        borderUpColor: '#10b981', borderDownColor: '#ef4444',
        wickUpColor: '#10b981', wickDownColor: '#ef4444',
      });
      const vs = chart.addSeries(HistogramSeries, {
        color: '#3b82f620',
        priceFormat: { type: 'volume' as const },
        priceScaleId: 'volume',
      });
      chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } });
      candleSeriesRef.current = cs;
      volumeSeriesRef.current = vs;
      // Initial load
      loadDataRef.current(lastSymbol.current || symbol, lastInterval.current || '1m');
    });

    chartRef.current = chart;

    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadData = useCallback(async (sym: string, iv: string) => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current) return;
    setLoading(true);
    try {
      const limit = INTERVAL_LIMITS[iv] ?? 200;
      const klines = await api.getKlines(sym, limit, iv);
      const candles = klines.candles.map((c) => ({
        time: c.time as any,
        open: c.open, high: c.high, low: c.low, close: c.close,
      }));
      const volumes = klines.candles.map((c) => ({
        time: c.time as any,
        value: c.volume,
        color: c.close >= c.open ? '#10b98130' : '#ef444430',
      }));
      candleSeriesRef.current.setData(candles);
      volumeSeriesRef.current.setData(volumes);
      chartRef.current?.timeScale().fitContent();
      if (candles.length > 0) setCurrentPrice(candles[candles.length - 1].close);
    } catch (e) {
      console.error('Failed to load klines:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadDataRef.current = loadData; }, [loadData]);

  // Init chart once
  useEffect(() => {
    const cleanup = initChart();
    return () => { cleanup?.(); };
  }, [initChart]);

  // Reload when symbol or interval changes
  useEffect(() => {
    if (lastSymbol.current === symbol && lastInterval.current === interval) return;
    lastSymbol.current = symbol;
    lastInterval.current = interval;
    if (candleSeriesRef.current) loadData(symbol, interval);
  }, [symbol, interval, loadData]);

  // Live 1m tick updates
  useEffect(() => {
    if (interval !== '1m') return;
    if (!latestTick || latestTick.symbol !== symbol) return;
    if (!candleSeriesRef.current || !volumeSeriesRef.current) return;
    candleSeriesRef.current.update({
      time: Math.floor(latestTick.timestamp) as any,
      open: latestTick.open, high: latestTick.high,
      low: latestTick.low, close: latestTick.close,
    });
    volumeSeriesRef.current.update({
      time: Math.floor(latestTick.timestamp) as any,
      value: latestTick.volume,
      color: latestTick.close >= latestTick.open ? '#10b98130' : '#ef444430',
    });
    setCurrentPrice(latestTick.close);
  }, [latestTick, symbol, interval]);

  const formatPrice = (p: number) =>
    p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: symbol.startsWith('BTC') ? 2 : 4 });

  return (
    <div className="glass-card flex flex-col h-full overflow-hidden">
      {/* Chart header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[#2a3142] shrink-0">
        <div className="flex items-center gap-3">
          <span className="w-2 h-2 rounded-full bg-emerald-400 pulse-dot" />
          <span className="text-sm font-semibold text-white">{symbol}</span>
          {currentPrice && (
            <span className="text-base font-bold text-emerald-400">${formatPrice(currentPrice)}</span>
          )}
        </div>

        {/* Timeframe selector */}
        <div className="flex items-center gap-0.5 bg-[#131722] rounded-lg p-0.5">
          {INTERVALS.map((iv) => (
            <button
              key={iv.value}
              onClick={() => setInterval(iv.value)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all duration-150 ${
                interval === iv.value
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-gray-500 hover:text-gray-200 hover:bg-[#1e2537]'
              }`}
            >
              {iv.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chart canvas */}
      <div className="flex-1 relative min-h-0">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center z-10 bg-[#0f1219]/80">
            <div className="flex items-center gap-2 text-gray-400">
              <Loader2 size={18} className="animate-spin" />
              <span className="text-sm">Loading {interval} chart...</span>
            </div>
          </div>
        )}
        <div ref={containerRef} className="w-full h-full" />
      </div>
    </div>
  );
}
