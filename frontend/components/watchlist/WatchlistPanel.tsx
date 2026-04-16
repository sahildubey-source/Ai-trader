'use client';
import { useEffect, useState } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { api, PriceData } from '@/lib/api';

interface WatchlistPanelProps {
  prices: Record<string, PriceData>;
  activeSymbol: string;
  onSelectSymbol: (s: string) => void;
}

// Coin display metadata — can grow as symbols expand
const COIN_META: Record<string, { name: string; icon: string }> = {
  BTCUSDT:  { name: 'Bitcoin',  icon: '₿' },
  ETHUSDT:  { name: 'Ethereum', icon: 'Ξ' },
  SOLUSDT:  { name: 'Solana',   icon: '◎' },
  BNBUSDT:  { name: 'BNB',      icon: 'B' },
  XRPUSDT:  { name: 'XRP',      icon: '✕' },
  ADAUSDT:  { name: 'Cardano',  icon: 'A' },
  DOGEUSDT: { name: 'Dogecoin', icon: 'Ð' },
  AVAXUSDT: { name: 'Avalanche',icon: '△' },
  LINKUSDT: { name: 'Chainlink',icon: '⬡' },
  DOTUSDT:  { name: 'Polkadot', icon: '●' },
};

function formatPrice(symbol: string, price: number): string {
  if (price >= 1000) return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (price >= 1)    return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return price.toFixed(6);
}

function formatVolume(vol: number): string {
  if (vol > 1e9) return `${(vol / 1e9).toFixed(1)}B`;
  if (vol > 1e6) return `${(vol / 1e6).toFixed(1)}M`;
  return `${(vol / 1e3).toFixed(1)}K`;
}

export function WatchlistPanel({ prices, activeSymbol, onSelectSymbol }: WatchlistPanelProps) {
  const [symbols, setSymbols] = useState<string[]>(Object.keys(COIN_META));

  // Dynamically load symbols from backend  
  useEffect(() => {
    api.getSymbols().then(d => setSymbols(d.symbols)).catch(() => {});
  }, []);

  return (
    <div className="flex flex-col h-full">
      <div className="px-3 py-2.5 border-b border-[#2a3142] shrink-0">
        <h2 className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest">Watchlist</h2>
      </div>

      <div className="flex-1 overflow-y-auto">
        {symbols.map((symbol) => {
          const p = prices[symbol];
          const isActive = symbol === activeSymbol;
          const positive = (p?.change_pct_24h ?? 0) >= 0;
          const meta = COIN_META[symbol] ?? { name: symbol.replace('USDT', ''), icon: '?' };

          return (
            <button
              key={symbol}
              onClick={() => onSelectSymbol(symbol)}
              className={`w-full px-3 py-2.5 text-left transition-all duration-150 hover:bg-[#1e2537] border-r-2 ${
                isActive ? 'bg-blue-600/10 border-blue-500' : 'border-transparent'
              }`}
            >
              <div className="flex items-center justify-between mb-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-gray-400 w-4 text-center">{meta.icon}</span>
                  <div>
                    <div className="text-xs font-semibold text-white leading-tight">
                      {symbol.replace('USDT', '')}
                    </div>
                    <div className="text-[9px] text-gray-600 leading-tight">{meta.name}</div>
                  </div>
                </div>
                <div className={`text-[10px] font-semibold ${positive ? 'text-emerald-400' : 'text-red-400'}`}>
                  {positive ? '+' : ''}{(p?.change_pct_24h ?? 0).toFixed(2)}%
                </div>
              </div>

              <div className="flex items-end justify-between">
                <span className="text-xs font-bold text-white font-mono">
                  ${p ? formatPrice(symbol, p.price) : '—'}
                </span>
                {p?.volume_24h ? (
                  <span className="text-[9px] text-gray-600">{formatVolume(p.volume_24h)}</span>
                ) : null}
              </div>

              {p?.high_24h && p?.low_24h && p.high_24h !== p.low_24h && (
                <div className="mt-1">
                  <div className="h-0.5 bg-[#2a3142] rounded-full overflow-hidden relative">
                    <div
                      className="absolute h-full w-2 rounded-full bg-blue-400"
                      style={{
                        left: `${Math.min(95, Math.max(0, ((p.price - p.low_24h) / (p.high_24h - p.low_24h)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </button>
          );
        })}
      </div>

      <div className="px-3 py-1.5 border-t border-[#2a3142] text-[9px] text-gray-600 shrink-0">
        <div className="flex justify-between">
          <span>Binance Live</span>
          <span className="text-emerald-500">● Connected</span>
        </div>
      </div>
    </div>
  );
}
