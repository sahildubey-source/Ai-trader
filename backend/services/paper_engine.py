"""
Paper Trading Engine.

Audit fixes applied:
  C1 — Daily drawdown circuit breaker (5% daily losses → pause all trading)
  C2 — Max 5 concurrent open positions across all symbols
  L1 — SELECT FOR UPDATE row-lock on close (prevents concurrent double-close)
  M2 — duration_seconds calculated and stored on every close
"""
import logging
from datetime import datetime, date
from typing import TYPE_CHECKING

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from database import AsyncSessionLocal
from models import Trade, PortfolioSnapshot
from services.ai_engine import SignalOutput

if TYPE_CHECKING:
    from ws_manager import ConnectionManager

logger = logging.getLogger(__name__)

# ── In-memory portfolio (authoritative source of truth) ──────────────
_portfolio: dict = {
    "cash_balance": settings.starting_balance,
    "position_value": 0.0,
}

# ── C1: Circuit Breaker state ─────────────────────────────────────────
MAX_OPEN_POSITIONS = 5           # C2
DAILY_DRAWDOWN_LIMIT = 0.05     # C1 — 5%

_circuit_breaker: dict = {
    "trading_paused": False,
    "daily_start_equity": settings.starting_balance,
    "daily_start_date": datetime.utcnow().date().isoformat(),
    "pause_reason": None,
    "pause_time": None,
}


# ── Public helpers ────────────────────────────────────────────────────

def get_trading_status() -> dict:
    """Returns current circuit-breaker state for the API."""
    cash = _portfolio["cash_balance"]
    daily_start = _circuit_breaker["daily_start_equity"] or settings.starting_balance
    drawdown_pct = max(0.0, (daily_start - cash) / daily_start * 100) if daily_start > 0 else 0.0
    return {
        "trading_paused": _circuit_breaker["trading_paused"],
        "pause_reason": _circuit_breaker["pause_reason"],
        "pause_time": _circuit_breaker["pause_time"],
        "daily_start_equity": daily_start,
        "daily_drawdown_pct": round(drawdown_pct, 2),
        "daily_drawdown_limit_pct": DAILY_DRAWDOWN_LIMIT * 100,
    }


def reset_daily_circuit_breaker():
    """C1: Called by midnight reset loop — resets drawdown tracking and resumes trading."""
    today = datetime.utcnow().date().isoformat()
    if _circuit_breaker["daily_start_date"] != today:
        _circuit_breaker["daily_start_equity"] = _portfolio["cash_balance"]
        _circuit_breaker["daily_start_date"] = today
        _circuit_breaker["trading_paused"] = False
        _circuit_breaker["pause_reason"] = None
        _circuit_breaker["pause_time"] = None
        logger.info(
            f"[DAILY RESET] Trading resumed. New daily start equity: ${_portfolio['cash_balance']:.2f}"
        )


def _check_and_update_circuit_breaker(current_total_equity: float):
    """C1: Evaluates daily drawdown. Triggers pause if limit exceeded."""
    if _circuit_breaker["trading_paused"]:
        return  # Already paused — nothing to do

    daily_start = _circuit_breaker.get("daily_start_equity") or settings.starting_balance
    drawdown_pct = (daily_start - current_total_equity) / daily_start if daily_start > 0 else 0

    if drawdown_pct >= DAILY_DRAWDOWN_LIMIT:
        _circuit_breaker["trading_paused"] = True
        _circuit_breaker["pause_reason"] = (
            f"Daily drawdown limit reached: -{drawdown_pct * 100:.1f}% "
            f"(limit: -{DAILY_DRAWDOWN_LIMIT * 100:.0f}%). "
            f"Equity dropped from ${daily_start:.2f} to ${current_total_equity:.2f}. "
            f"Trading resumes at midnight UTC."
        )
        _circuit_breaker["pause_time"] = datetime.utcnow().isoformat()
        logger.warning(f"[CIRCUIT BREAKER] {_circuit_breaker['pause_reason']}")


# ── Portfolio init ─────────────────────────────────────────────────────

async def restore_portfolio():
    """Restore cash balance from DB on startup and init circuit breaker."""
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(Trade).where(Trade.status == "OPEN"))
        open_trades = result.scalars().all()
        position_value = sum(t.position_value for t in open_trades)

        snap_result = await db.execute(
            select(PortfolioSnapshot).order_by(PortfolioSnapshot.id.desc()).limit(1)
        )
        snap = snap_result.scalar_one_or_none()
        _portfolio["cash_balance"] = snap.cash_balance if snap else settings.starting_balance
        _portfolio["position_value"] = position_value

    # C1: Set today's starting equity in UTC
        _circuit_breaker["daily_start_equity"] = _portfolio["cash_balance"] + position_value
        _circuit_breaker["daily_start_date"] = datetime.utcnow().date().isoformat()

    logger.info(
        f"Portfolio restored: cash=${_portfolio['cash_balance']:.2f}, "
        f"positions=${_portfolio['position_value']:.2f}"
    )


async def get_portfolio_state(db: AsyncSession) -> dict:
    """Returns current portfolio including live unrealised position value."""
    result = await db.execute(select(Trade).where(Trade.status == "OPEN"))
    open_trades = result.scalars().all()
    from services.binance_ws import get_latest_price
    position_value = sum(
        t.quantity * (get_latest_price(t.symbol) or t.entry_price)
        for t in open_trades
    )
    total = _portfolio["cash_balance"] + position_value
    return {
        "cash_balance": _portfolio["cash_balance"],
        "position_value": position_value,
        "total_value": total,
        "open_trades": len(open_trades),
        "starting_balance": settings.starting_balance,
        "pnl": total - settings.starting_balance,
        "pnl_pct": (total - settings.starting_balance) / settings.starting_balance * 100,
    }


# ── Open position ──────────────────────────────────────────────────────

async def open_position(
    signal_output: SignalOutput,
    signal_db_id: int,
    symbol: str,
    current_price: float,
    db: AsyncSession,
    manager: "ConnectionManager | None" = None,
) -> Trade | None:
    """Open a new paper trading position with all safety checks."""

    # C1: Circuit breaker
    if _circuit_breaker["trading_paused"]:
        logger.info(f"[C1] Rejected {symbol}: trading paused — circuit breaker active")
        return None

    available = _portfolio["cash_balance"]
    if available < 50:
        logger.warning("Insufficient balance to open position")
        return None

    # C2: Global max concurrent positions
    count_result = await db.execute(
        select(func.count(Trade.id)).where(Trade.status == "OPEN")
    )
    open_count = count_result.scalar_one()
    if open_count >= MAX_OPEN_POSITIONS:
        logger.info(
            f"[C2] Rejected {symbol}: max open positions ({MAX_OPEN_POSITIONS}) reached "
            f"(currently {open_count} open)"
        )
        return None

    # 1 position per symbol
    existing = await db.execute(
        select(Trade).where(Trade.symbol == symbol, Trade.status == "OPEN")
    )
    if existing.scalar_one_or_none():
        logger.info(f"Already have open position in {symbol}, skipping")
        return None

    # M1: Position sizing — 5% of available balance
    position_value = available * settings.max_position_pct
    position_value = min(position_value, available * 0.95)  # Safety cap

    # Slippage on fill
    slippage_factor = (1 + settings.slippage) if signal_output.signal_type == "BUY" else (1 - settings.slippage)
    fill_price = current_price * slippage_factor
    quantity = position_value / fill_price

    entry_fee = position_value * settings.taker_fee
    total_cost = position_value + entry_fee

    if total_cost > available:
        logger.warning(f"Cost {total_cost:.2f} exceeds balance {available:.2f}")
        return None

    if signal_output.signal_type == "BUY":
        stop_loss = fill_price * (1 - signal_output.stop_loss_pct)
        take_profit = fill_price * (1 + signal_output.take_profit_pct)
    else:
        stop_loss = fill_price * (1 + signal_output.stop_loss_pct)
        take_profit = fill_price * (1 - signal_output.take_profit_pct)

    trade = Trade(
        symbol=symbol,
        strategy=signal_output.strategy,
        signal_id=signal_db_id,
        entry_price=fill_price,
        stop_loss=stop_loss,
        take_profit=take_profit,
        quantity=quantity,
        position_value=position_value,
        status="OPEN",
        ai_reason=signal_output.reasoning,
        confidence=signal_output.confidence,
        indicators=signal_output.indicators,
        entry_fee=entry_fee,
        entry_time=datetime.utcnow(),
    )

    db.add(trade)
    _portfolio["cash_balance"] -= total_cost

    await _snapshot_portfolio(db, trade_count_delta=1)
    await db.commit()
    await db.refresh(trade)

    logger.info(
        f"Opened {signal_output.signal_type} {symbol} @ {fill_price:.4f} "
        f"qty={quantity:.6f} val=${position_value:.2f} sl={stop_loss:.4f} tp={take_profit:.4f}"
    )

    if manager:
        await manager.broadcast_signal({
            "type": "trade_opened",
            "symbol": symbol,
            "strategy": signal_output.strategy,
            "signal_type": signal_output.signal_type,
            "entry_price": fill_price,
            "confidence": signal_output.confidence,
        })

    return trade


# ── Close position ─────────────────────────────────────────────────────

async def close_position(
    trade_id: int,
    current_price: float,
    reason: str,
    db: AsyncSession,
    manager: "ConnectionManager | None" = None,
) -> Trade | None:
    """Close position with SELECT FOR UPDATE (L1) to prevent concurrent double-close."""

    # L1: Row-level lock — second concurrent caller gets skip_locked=True → returns None
    result = await db.execute(
        select(Trade)
        .where(Trade.id == trade_id, Trade.status == "OPEN")
        .with_for_update(skip_locked=True)
    )
    trade = result.scalar_one_or_none()
    if not trade:
        return None  # Already closed or locked by concurrent caller

    # Exit price with slippage
    exit_price = current_price * (1 - settings.slippage)
    exit_value = trade.quantity * exit_price
    exit_fee = exit_value * settings.taker_fee

    # P&L — direction inferred from SL position
    is_long = trade.stop_loss < trade.entry_price
    if is_long:
        pnl = (exit_price - trade.entry_price) * trade.quantity - trade.entry_fee - exit_fee
    else:
        pnl = (trade.entry_price - exit_price) * trade.quantity - trade.entry_fee - exit_fee

    pnl_pct = pnl / trade.position_value * 100
    result_str = "WIN" if pnl > 0.01 else "LOSS" if pnl < -0.01 else "BREAKEVEN"

    # M2: Duration in seconds
    duration_seconds = int((datetime.utcnow() - trade.entry_time).total_seconds())

    # Update trade record
    trade.exit_price = exit_price
    trade.exit_fee = exit_fee
    trade.pnl = round(pnl, 4)
    trade.pnl_pct = round(pnl_pct, 4)
    trade.status = "CLOSED"
    trade.exit_reason = reason
    trade.result = result_str
    trade.exit_time = datetime.utcnow()
    trade.duration_seconds = duration_seconds

    # Restore capital
    _portfolio["cash_balance"] += trade.position_value + pnl

    # C1: Check circuit breaker after cashback
    from services.binance_ws import get_latest_price
    open_res = await db.execute(select(Trade).where(Trade.status == "OPEN"))
    remaining_open = open_res.scalars().all()
    live_pos_value = sum(
        t.quantity * (get_latest_price(t.symbol) or t.entry_price)
        for t in remaining_open
        if t.id != trade_id
    )
    _check_and_update_circuit_breaker(_portfolio["cash_balance"] + live_pos_value)

    await _snapshot_portfolio(db, trade_count_delta=-1)
    await db.commit()
    await db.refresh(trade)

    logger.info(
        f"{'WIN' if pnl > 0 else 'LOSS'} Closed {trade.symbol} [{reason}] "
        f"P&L=${pnl:.2f} ({pnl_pct:.2f}%) dur={duration_seconds}s -> {result_str}"
    )

    if manager:
        await manager.broadcast_signal({
            "type": "trade_closed",
            "trade_id": trade.id,
            "symbol": trade.symbol,
            "pnl": pnl,
            "result": result_str,
            "reason": reason,
            "trading_paused": _circuit_breaker["trading_paused"],
        })

    return trade


# ── SL/TP monitor ──────────────────────────────────────────────────────

async def monitor_positions(manager: "ConnectionManager | None" = None):
    """Check all open positions against current prices for SL/TP. Runs every 5s."""
    from services.binance_ws import get_latest_price
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(Trade).where(Trade.status == "OPEN"))
        open_trades = result.scalars().all()

        for trade in open_trades:
            price = get_latest_price(trade.symbol)
            if price is None:
                continue

            is_long = trade.stop_loss < trade.entry_price
            if is_long:
                if price <= trade.stop_loss:
                    await close_position(trade.id, price, "stop_loss", db, manager)
                elif price >= trade.take_profit:
                    await close_position(trade.id, price, "take_profit", db, manager)
            else:
                if price >= trade.stop_loss:
                    await close_position(trade.id, price, "stop_loss", db, manager)
                elif price <= trade.take_profit:
                    await close_position(trade.id, price, "take_profit", db, manager)


# ── Portfolio snapshot ─────────────────────────────────────────────────

async def _snapshot_portfolio(db: AsyncSession, trade_count_delta: int = 0):
    """Persist a portfolio equity snapshot for the equity curve."""
    from services.binance_ws import get_latest_price
    result = await db.execute(select(Trade).where(Trade.status == "OPEN"))
    open_trades = result.scalars().all()
    position_value = sum(
        t.quantity * (get_latest_price(t.symbol) or t.entry_price)
        for t in open_trades
    )
    snap = PortfolioSnapshot(
        cash_balance=_portfolio["cash_balance"],
        position_value=position_value,
        total_value=_portfolio["cash_balance"] + position_value,
        open_trades=len(open_trades) + trade_count_delta,
        timestamp=datetime.utcnow(),
    )
    db.add(snap)
