"""
Performance analytics API — accurate metrics and trade ledger.
"""
import math
import logging
from datetime import datetime
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import Trade, PortfolioSnapshot
from schemas import PerformanceSummary, PnLCurve, PnLPoint, TradeResponse
from services.paper_engine import get_portfolio_state
from services.binance_ws import get_latest_price
from config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/performance", tags=["Performance"])


@router.get("/summary", response_model=PerformanceSummary)
async def get_summary(db: AsyncSession = Depends(get_db)):
    """Accurate performance metrics computed directly from trade records."""
    # --- Closed trades ---
    closed_res = await db.execute(select(Trade).where(Trade.status == "CLOSED"))
    closed = closed_res.scalars().all()

    # --- Open trades ---
    open_res = await db.execute(select(Trade).where(Trade.status == "OPEN"))
    open_trades = open_res.scalars().all()

    total_closed = len(closed)
    wins = [t for t in closed if (t.pnl or 0) > 0.01]
    losses = [t for t in closed if (t.pnl or 0) < -0.01]

    win_rate = len(wins) / total_closed * 100 if total_closed > 0 else 0.0

    total_win_amt = sum(t.pnl or 0 for t in wins)
    total_loss_amt = sum(abs(t.pnl or 0) for t in losses)
    avg_win = total_win_amt / len(wins) if wins else 0.0
    avg_loss = total_loss_amt / len(losses) if losses else 0.0

    profit_factor = (
        (total_win_amt / total_loss_amt) if total_loss_amt > 0 else
        (total_win_amt if total_win_amt > 0 else 0.0)
    )

    total_closed_pnl = sum(t.pnl or 0 for t in closed)

    # Live portfolio valuation
    live_position_value = 0.0
    for t in open_trades:
        price = get_latest_price(t.symbol) or t.entry_price
        live_position_value += t.quantity * price

    # Get cash balance from paper engine memory
    from services.paper_engine import _portfolio
    cash_balance = _portfolio["cash_balance"]
    portfolio_value = cash_balance + live_position_value

    total_pnl = portfolio_value - settings.starting_balance
    total_pnl_pct = total_pnl / settings.starting_balance * 100

    # Max drawdown from trade history
    max_dd, max_dd_pct = _calc_max_drawdown(closed)

    # Sharpe ratio
    pnl_list = [t.pnl or 0 for t in closed]
    sharpe = _calc_sharpe(pnl_list)

    # C1: Get circuit breaker state
    from services.paper_engine import get_trading_status
    ts = get_trading_status()

    return PerformanceSummary(
        total_trades=total_closed,
        open_trades=len(open_trades),
        winning_trades=len(wins),
        losing_trades=len(losses),
        win_rate=round(win_rate, 2),
        profit_factor=round(profit_factor, 2),
        total_pnl=round(total_pnl, 2),
        total_pnl_pct=round(total_pnl_pct, 2),
        max_drawdown=round(max_dd, 2),
        max_drawdown_pct=round(max_dd_pct, 2),
        avg_win=round(avg_win, 2),
        avg_loss=round(avg_loss, 2),
        sharpe_ratio=round(sharpe, 3),
        current_balance=round(cash_balance, 2),
        starting_balance=settings.starting_balance,
        portfolio_value=round(portfolio_value, 2),
        trading_paused=ts["trading_paused"],
        pause_reason=ts["pause_reason"],
        daily_drawdown_pct=ts["daily_drawdown_pct"],
        daily_drawdown_limit_pct=ts["daily_drawdown_limit_pct"],
    )


@router.get("/pnl-curve", response_model=PnLCurve)
async def get_pnl_curve(db: AsyncSession = Depends(get_db)):
    """Equity curve from portfolio snapshots.  If < 2 pts, synthesises from trade history."""
    snap_res = await db.execute(
        select(PortfolioSnapshot).order_by(PortfolioSnapshot.timestamp)
    )
    snapshots = snap_res.scalars().all()

    if len(snapshots) >= 2:
        points = [
            PnLPoint(timestamp=s.timestamp, total_value=s.total_value, cash_balance=s.cash_balance)
            for s in snapshots
        ]
    else:
        # Build equity curve from closed trades for a richer line
        closed_res = await db.execute(
            select(Trade)
            .where(Trade.status == "CLOSED")
            .order_by(Trade.exit_time)
        )
        closed = closed_res.scalars().all()

        equity = settings.starting_balance
        points = [PnLPoint(
            timestamp=datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0),
            total_value=equity, cash_balance=equity,
        )]
        for t in closed:
            equity += (t.pnl or 0)
            points.append(PnLPoint(
                timestamp=t.exit_time or datetime.utcnow(),
                total_value=round(equity, 2),
                cash_balance=round(equity, 2),
            ))

    start_value = settings.starting_balance
    current_value = points[-1].total_value if points else start_value
    total_return = (current_value - start_value) / start_value * 100

    return PnLCurve(
        points=points,
        start_value=start_value,
        current_value=round(current_value, 2),
        total_return_pct=round(total_return, 2),
    )


@router.get("/ledger", response_model=list[TradeResponse])
async def get_trade_ledger(db: AsyncSession = Depends(get_db)):
    """Full transaction ledger — all closed trades ordered newest first."""
    res = await db.execute(
        select(Trade)
        .where(Trade.status == "CLOSED")
        .order_by(Trade.exit_time.desc())
    )
    return res.scalars().all()


# ── Math helpers ──────────────────────────────────────────────────────
def _calc_max_drawdown(trades: list[Trade]) -> tuple[float, float]:
    if not trades:
        return 0.0, 0.0
    equity = settings.starting_balance
    peak = equity
    max_dd = 0.0
    max_dd_pct = 0.0
    for t in sorted(trades, key=lambda x: x.exit_time or x.entry_time):
        equity += t.pnl or 0
        if equity > peak:
            peak = equity
        dd = peak - equity
        dd_pct = dd / peak * 100 if peak > 0 else 0
        if dd > max_dd:
            max_dd = dd
            max_dd_pct = dd_pct
    return max_dd, max_dd_pct


def _calc_sharpe(pnl_list: list[float], risk_free: float = 0.0) -> float:
    if len(pnl_list) < 2:
        return 0.0
    import statistics
    mean_pnl = statistics.mean(pnl_list)
    std_pnl = statistics.stdev(pnl_list)
    if std_pnl == 0:
        return 0.0
    return (mean_pnl - risk_free) / std_pnl * math.sqrt(365)
