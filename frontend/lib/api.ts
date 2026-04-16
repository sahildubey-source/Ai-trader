const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || '';
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || '';

// ── Types ─────────────────────────────────────────────────────────────────
export interface Trade {
  id: number;
  symbol: string;
  strategy: string;
  signal_id: number | null;
  entry_price: number;
  exit_price: number | null;
  stop_loss: number;
  take_profit: number;
  quantity: number;
  position_value: number;
  status: string;
  exit_reason: string | null;
  result: string | null;
  ai_reason: string;
  confidence: number;
  indicators: Record<string, number | string> | null;
  entry_fee: number;
  exit_fee: number | null;
  pnl: number | null;
  pnl_pct: number | null;
  entry_time: string;
  exit_time: string | null;
  duration_seconds?: number;
  live_pnl?: number;
  live_pnl_pct?: number;
  current_price?: number;
}

export interface Signal {
  id: number;
  symbol: string;
  strategy: string;
  signal_type: string;
  price: number;
  confidence: number;
  reasoning: string;
  indicators: Record<string, number | string> | null;
  acted_on: boolean;
  timestamp: string;
}

export interface PerformanceSummary {
  total_trades: number;
  open_trades: number;
  winning_trades: number;
  losing_trades: number;
  win_rate: number;
  profit_factor: number;
  total_pnl: number;
  total_pnl_pct: number;
  max_drawdown: number;
  max_drawdown_pct: number;
  avg_win: number;
  avg_loss: number;
  sharpe_ratio: number;
  current_balance: number;
  starting_balance: number;
  portfolio_value: number;
  trading_paused: boolean;       // C1
  pause_reason?: string;         // C1
  daily_drawdown_pct: number;    // C1
  daily_drawdown_limit_pct: number; // C1
}

export interface PnLPoint {
  timestamp: string;
  total_value: number;
  cash_balance: number;
}

export interface PnLCurve {
  points: PnLPoint[];
  start_value: number;
  current_value: number;
  total_return_pct: number;
}

export interface PriceData {
  symbol: string;
  price: number;
  change_24h: number;
  change_pct_24h: number;
  high_24h: number;
  low_24h: number;
  volume_24h: number;
  timestamp: number;
}

export interface KlineData {
  symbol: string;
  interval: string;
  candles: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>;
}

// ── Fetch helpers ──────────────────────────────────────────────────────────
async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BACKEND_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`API error ${res.status}: ${err}`);
  }
  return res.json();
}

// ── Trades ─────────────────────────────────────────────────────────────────
export const api = {
  // Trades
  getActiveTrades: () => apiFetch<Trade[]>('/api/trades/active'),
  getTrades: (limit = 50) => apiFetch<Trade[]>(`/api/trades?limit=${limit}`),
  getTrade: (id: number) => apiFetch<Trade>(`/api/trades/${id}`),
  closeTrade: (id: number) =>
    apiFetch<{ trade_id: number; message: string; pnl: number; result: string }>(
      `/api/trades/close/${id}`,
      { method: 'POST' }
    ),

  // Signals
  getSignals: (limit = 30) => apiFetch<Signal[]>(`/api/signals?limit=${limit}`),
  getLatestSignals: () => apiFetch<Signal[]>('/api/signals/latest'),

  // Performance
  getPerformance: () => apiFetch<PerformanceSummary>('/api/performance/summary'),
  getPnLCurve: () => apiFetch<PnLCurve>('/api/performance/pnl-curve'),

  // Market
  getPrices: () => apiFetch<PriceData[]>('/api/market/prices'),
  getPrice: (symbol: string) => apiFetch<PriceData>(`/api/market/prices/${symbol}`),
  getKlines: (symbol: string, limit = 200, interval = '1m') =>
    apiFetch<KlineData>(`/api/market/klines/${symbol}?limit=${limit}&interval=${interval}`),
  getSymbols: () => apiFetch<{ symbols: string[] }>('/api/market/symbols'),

  // Health
  health: () => apiFetch<{ status: string }>('/api/health'),

  // Performance — ledger
  getLedger: () => apiFetch<Trade[]>('/api/performance/ledger'),
};

export { BACKEND_URL, WS_URL };
