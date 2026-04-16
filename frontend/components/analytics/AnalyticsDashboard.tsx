'use client';
import { useEffect, useState } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine,
} from 'recharts';
import {
  TrendingUp, TrendingDown, Award, AlertTriangle,
  BarChart2, Percent, DollarSign, Activity,
  CheckCircle, XCircle, Clock, ChevronRight, AlertOctagon
} from 'lucide-react';
import { api, PerformanceSummary, PnLCurve, Trade } from '@/lib/api';

// ── Metric Card ───────────────────────────────────────────────────────────
type CardColor = 'blue' | 'green' | 'red' | 'yellow' | 'purple';
const COLOR_MAP: Record<CardColor, string> = {
  blue:   'from-blue-500/10   to-blue-600/5   border-blue-500/20   text-blue-400',
  green:  'from-emerald-500/10 to-emerald-600/5 border-emerald-500/20 text-emerald-400',
  red:    'from-red-500/10    to-red-600/5    border-red-500/20    text-red-400',
  yellow: 'from-yellow-500/10 to-yellow-600/5  border-yellow-500/20 text-yellow-400',
  purple: 'from-purple-500/10 to-purple-600/5  border-purple-500/20 text-purple-400',
};

function MetricCard({ label, value, sub, icon, color = 'blue' }: {
  label: string; value: string; sub?: string; icon: React.ReactNode; color?: CardColor;
}) {
  return (
    <div className={`metric-card p-4 rounded-xl border bg-gradient-to-br ${COLOR_MAP[color]} relative overflow-hidden`}>
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <p className="text-xs text-gray-500 mb-1">{label}</p>
          <p className="text-xl font-bold text-white leading-none truncate">{value}</p>
          {sub && <p className="text-[10px] text-gray-500 mt-1">{sub}</p>}
        </div>
        <div className={`p-2 rounded-lg bg-white/5 shrink-0 ml-2 ${COLOR_MAP[color].split(' ').pop()}`}>
          {icon}
        </div>
      </div>
    </div>
  );
}

// ── Win Rate Ring ─────────────────────────────────────────────────────────
function WinRateRing({ winRate, wins, losses }: { winRate: number; wins: number; losses: number }) {
  const r = 54;
  const circ = 2 * Math.PI * r;
  const offset = circ - (winRate / 100) * circ;
  const color = winRate >= 50 ? '#10b981' : '#ef4444';
  return (
    <div className="flex flex-col items-center py-4">
      <div className="relative">
        <svg width="140" height="140" viewBox="0 0 140 140">
          <circle cx="70" cy="70" r={r} fill="none" stroke="#2a3142" strokeWidth="12" />
          <circle cx="70" cy="70" r={r} fill="none" stroke={color} strokeWidth="12"
            strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
            transform="rotate(-90 70 70)" style={{ transition: 'stroke-dashoffset 1s ease' }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold text-white">{winRate.toFixed(1)}%</span>
          <span className="text-[10px] text-gray-500">Win Rate</span>
        </div>
      </div>
      <div className="flex gap-6 mt-2">
        <div className="text-center">
          <div className="text-lg font-bold text-emerald-400">{wins}</div>
          <div className="text-[10px] text-gray-500">Wins</div>
        </div>
        <div className="text-center">
          <div className="text-lg font-bold text-red-400">{losses}</div>
          <div className="text-[10px] text-gray-500">Losses</div>
        </div>
      </div>
    </div>
  );
}

// ── Equity Curve Tooltip ──────────────────────────────────────────────────
const EquityTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const v = payload[0]?.value;
  return (
    <div className="bg-[#1a1f2e] border border-[#2a3142] rounded-lg px-3 py-2 text-xs shadow-xl">
      <p className="text-white font-bold">${v?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
    </div>
  );
};

// ── Trade Ledger Row ──────────────────────────────────────────────────────
function LedgerRow({ trade }: { trade: Trade }) {
  const pnl = trade.pnl ?? 0;
  const isWin = pnl > 0.01;
  const isLoss = pnl < -0.01;

  const exitReason: Record<string, string> = {
    take_profit: 'Take Profit', stop_loss: 'Stop Loss', manual: 'Manual',
  };

  const formatDuration = (secs: number) => {
    if (!secs) return '—';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  };

  return (
    <div className={`flex items-center gap-3 px-4 py-3 border-b border-[#1a2035] hover:bg-[#1a2035] transition-colors min-w-[500px] md:min-w-0`}>
      {/* Icon */}
      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
        isWin ? 'bg-emerald-500/20' : isLoss ? 'bg-red-500/20' : 'bg-gray-500/20'
      }`}>
        {isWin ? <CheckCircle size={13} className="text-emerald-400" /> :
         isLoss ? <XCircle size={13} className="text-red-400" /> :
         <ChevronRight size={13} className="text-gray-400" />}
      </div>

      {/* Symbol + Strategy */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-bold text-white">{trade.symbol.replace('USDT', '')}/USDT</span>
          <span className={`badge ${
            trade.strategy === 'Momentum' ? 'badge-blue' :
            trade.strategy === 'Breakout' ? 'badge-purple' : 'badge-yellow'
          }`} style={{ fontSize: '9px' }}>{trade.strategy}</span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-gray-500 mt-0.5">
          <Clock size={8} />
          <span>{trade.exit_time ? new Date(trade.exit_time).toLocaleString() : '—'}</span>
          <span>·</span>
          <span>{formatDuration(trade.duration_seconds ?? 0)}</span>
          <span>·</span>
          <span className={`${
            trade.exit_reason === 'take_profit' ? 'text-emerald-500' :
            trade.exit_reason === 'stop_loss' ? 'text-red-500' : 'text-gray-500'
          }`}>{exitReason[trade.exit_reason ?? ''] ?? trade.exit_reason}</span>
        </div>
      </div>

      {/* Entry → Exit */}
      <div className="text-center hidden sm:block">
        <div className="text-[10px] text-gray-600">Entry → Exit</div>
        <div className="text-xs font-mono text-gray-300">
          ${trade.entry_price.toFixed(2)} → ${(trade.exit_price ?? 0).toFixed(2)}
        </div>
      </div>

      {/* P&L */}
      <div className="text-right shrink-0 w-24">
        <div className={`text-sm font-bold ${isWin ? 'text-emerald-400' : isLoss ? 'text-red-400' : 'text-gray-400'}`}>
          {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
        </div>
        <div className={`text-[10px] ${isWin ? 'text-emerald-600' : isLoss ? 'text-red-600' : 'text-gray-600'}`}>
          {(trade.pnl_pct ?? 0) >= 0 ? '+' : ''}{(trade.pnl_pct ?? 0).toFixed(2)}%
        </div>
      </div>
    </div>
  );
}

// ── Main Dashboard ────────────────────────────────────────────────────────
export function AnalyticsDashboard() {
  const [perf, setPerf] = useState<PerformanceSummary | null>(null);
  const [curve, setCurve] = useState<PnLCurve | null>(null);
  const [ledger, setLedger] = useState<Trade[]>([]);
  const [activeSection, setActiveSection] = useState<'overview' | 'ledger'>('overview');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const [p, c, l] = await Promise.all([
        api.getPerformance(), api.getPnLCurve(), api.getLedger(),
      ]);
      setPerf(p); setCurve(c); setLedger(l);
    } catch (e) {
      console.error('Analytics load error:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, []);

  if (loading) return (
    <div className="flex items-center justify-center h-64 text-gray-500">
      <Activity size={20} className="animate-pulse mr-2" /> Loading analytics...
    </div>
  );

  const isPositive = (perf?.total_pnl ?? 0) >= 0;
  const chartData = (curve?.points ?? []).map(p => ({ time: p.timestamp, value: p.total_value }));

  const totalWinAmt = ledger.filter(t => (t.pnl ?? 0) > 0).reduce((s, t) => s + (t.pnl ?? 0), 0);
  const totalLossAmt = ledger.filter(t => (t.pnl ?? 0) < 0).reduce((s, t) => s + (t.pnl ?? 0), 0);

  return (
    <div className="space-y-4 pb-6">
      {/* Section tabs */}
      <div className="flex gap-1 bg-[#131722] rounded-lg p-1 w-fit">
        {(['overview', 'ledger'] as const).map(s => (
          <button key={s} onClick={() => setActiveSection(s)}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-all capitalize ${
              activeSection === s ? 'bg-blue-600 text-white' : 'text-gray-500 hover:text-gray-300'
            }`}>{s === 'ledger' ? 'Trade Ledger' : 'Overview'}</button>
        ))}
      </div>

      {/* C1: Circuit Breaker Banner */}
      {perf?.trading_paused && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-3 flex items-start gap-3 slide-in">
          <div className="mt-0.5"><AlertOctagon size={16} className="text-red-400" /></div>
          <div>
            <h4 className="text-sm font-bold text-red-400">Trading Paused — Daily Drawdown Limit Hit</h4>
            <p className="text-xs text-red-400/80 mt-0.5 leading-relaxed">
              {perf.pause_reason || `Portfolio dropped ${perf.daily_drawdown_pct.toFixed(1)}% from today's start.`}
            </p>
          </div>
        </div>
      )}

      {activeSection === 'overview' && perf && (
        <>
          {/* Metric cards row 1 */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard label="Portfolio Value"
              value={`$${perf.portfolio_value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              sub={`Started $${perf.starting_balance.toLocaleString()}`}
              icon={<DollarSign size={15} />} color="blue" />
            <MetricCard label="Total P&L"
              value={`${isPositive ? '+' : ''}$${perf.total_pnl.toFixed(2)}`}
              sub={`${isPositive ? '+' : ''}${perf.total_pnl_pct.toFixed(2)}% all-time`}
              icon={isPositive ? <TrendingUp size={15} /> : <TrendingDown size={15} />}
              color={isPositive ? 'green' : 'red'} />
            <MetricCard label="Profit Factor"
              value={perf.total_trades > 0 ? perf.profit_factor.toFixed(2) : '—'}
              sub="Total wins ÷ Total losses"
              icon={<Award size={15} />}
              color={perf.profit_factor >= 1.5 ? 'green' : perf.profit_factor >= 1 ? 'yellow' : 'red'} />
            <MetricCard label="Max Drawdown"
              value={`$${perf.max_drawdown.toFixed(2)}`}
              sub={`${perf.max_drawdown_pct.toFixed(2)}% from peak`}
              icon={<AlertTriangle size={15} />} color="red" />
          </div>

          {/* Metric cards row 2 */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard label="Total Trades"
              value={String(perf.total_trades)}
              sub={`${perf.open_trades} open now`}
              icon={<BarChart2 size={15} />} color="purple" />
            <MetricCard label="Avg Win"
              value={`$${perf.avg_win.toFixed(2)}`}
              sub={`${perf.winning_trades} winning trades`}
              icon={<TrendingUp size={15} />} color="green" />
            <MetricCard label="Avg Loss"
              value={`$${perf.avg_loss.toFixed(2)}`}
              sub={`${perf.losing_trades} losing trades`}
              icon={<TrendingDown size={15} />} color="red" />
            <MetricCard label="Sharpe Ratio"
              value={perf.sharpe_ratio !== 0 ? perf.sharpe_ratio.toFixed(3) : '—'}
              sub="Risk-adjusted return"
              icon={<Percent size={15} />}
              color={perf.sharpe_ratio >= 1 ? 'green' : perf.sharpe_ratio >= 0 ? 'yellow' : 'red'} />
          </div>

          {/* Win rate + Equity curve */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="glass-card">
              <div className="px-4 pt-3"><h3 className="text-xs font-semibold text-gray-500 uppercase tracking-widest">Win Rate</h3></div>
              <WinRateRing winRate={perf.win_rate} wins={perf.winning_trades} losses={perf.losing_trades} />
              {/* Win/Loss amounts */}
              <div className="grid grid-cols-2 divide-x divide-[#2a3142] border-t border-[#2a3142]">
                <div className="p-3 text-center">
                  <div className="text-[10px] text-gray-500 mb-0.5">Total Gained</div>
                  <div className="text-sm font-bold text-emerald-400">+${totalWinAmt.toFixed(2)}</div>
                </div>
                <div className="p-3 text-center">
                  <div className="text-[10px] text-gray-500 mb-0.5">Total Lost</div>
                  <div className="text-sm font-bold text-red-400">${totalLossAmt.toFixed(2)}</div>
                </div>
              </div>
            </div>

            <div className="glass-card lg:col-span-2 p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-widest">Equity Curve</h3>
                <span className={`text-xs font-bold ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
                  {isPositive ? '+' : ''}{perf.total_pnl_pct.toFixed(2)}% total return
                </span>
              </div>
              {chartData.length >= 2 ? (
                <ResponsiveContainer width="100%" height={190}>
                  <AreaChart data={chartData} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="pnlGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={isPositive ? '#10b981' : '#ef4444'} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={isPositive ? '#10b981' : '#ef4444'} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a2035" vertical={false} />
                    <XAxis dataKey="time" tick={{ fill: '#475569', fontSize: 9 }}
                      tickFormatter={v => new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      axisLine={{ stroke: '#2a3142' }} tickLine={false} />
                    <YAxis tick={{ fill: '#475569', fontSize: 9 }}
                      tickFormatter={v => `$${v.toLocaleString()}`}
                      axisLine={false} tickLine={false} width={68} />
                    <Tooltip content={<EquityTooltip />} />
                    <ReferenceLine y={perf.starting_balance} stroke="#3b82f650" strokeDasharray="4 4" />
                    <Area type="monotone" dataKey="value" stroke={isPositive ? '#10b981' : '#ef4444'}
                      strokeWidth={2} fill="url(#pnlGrad)" dot={false}
                      activeDot={{ r: 4, fill: isPositive ? '#10b981' : '#ef4444' }} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex flex-col items-center justify-center h-48 text-gray-600">
                  <Activity size={32} className="opacity-30 mb-2" />
                  <p className="text-sm">Equity curve builds after trades complete</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Trade Ledger tab */}
      {activeSection === 'ledger' && (
        <div className="glass-card overflow-hidden">
          {/* Ledger header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a3142]">
            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-widest">
              Transaction History ({ledger.length} trades)
            </h3>
            <div className="flex items-center gap-4 text-xs">
              <span className="text-emerald-400">{ledger.filter(t => (t.pnl ?? 0) > 0).length} wins</span>
              <span className="text-red-400">{ledger.filter(t => (t.pnl ?? 0) < 0).length} losses</span>
              <span className={`font-bold ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
                Net: {isPositive ? '+' : ''}${ledger.reduce((s, t) => s + (t.pnl ?? 0), 0).toFixed(2)}
              </span>
            </div>
          </div>

          {ledger.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-600">
              <BarChart2 size={40} className="opacity-20 mb-3" />
              <p className="text-sm">No closed trades yet</p>
              <p className="text-xs mt-1">Trades appear here after they hit take-profit or stop-loss</p>
            </div>
          ) : (
            <div className="overflow-y-auto overflow-x-auto max-h-[600px]">
              {ledger.map(trade => <LedgerRow key={trade.id} trade={trade} />)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
