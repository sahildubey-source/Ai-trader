"""
Signal Scheduler.

Audit fixes applied:
  C1 — daily_reset_loop resets circuit breaker at midnight UTC
  C3 — signal deduplication: suppress same symbol+strategy+type within 5 min (via Redis)
  M3 — HOLD signals (signal_type=None) now persisted to DB and broadcast to frontend
"""
import time
import asyncio
import logging
from datetime import datetime
from typing import TYPE_CHECKING

from database import AsyncSessionLocal
from models import Signal
from services.ai_engine import ai_engine
from services.binance_ws import get_ohlcv, get_latest_price
from services import paper_engine
from config import settings

if TYPE_CHECKING:
    from ws_manager import ConnectionManager

logger = logging.getLogger(__name__)

# Redis client injected from main.py on startup
_redis = None


def set_redis(redis) -> None:
    """Called at startup so this module can use Redis for deduplication."""
    global _redis
    _redis = redis


# ── C3: Deduplication ─────────────────────────────────────────────────

async def _is_duplicate_signal(symbol: str, strategy: str, signal_type: str) -> bool:
    """
    C3: Returns True (and suppresses) if an identical signal fired within 5 min.
    Key = symbol + strategy + signal_type so HOLD never suppresses BUY/SELL.
    """
    if _redis is None:
        return False
    key = f"signal:dedup:{symbol}:{strategy}:{signal_type}"
    if await _redis.exists(key):
        logger.debug(f"[C3] Suppressed duplicate {strategy}/{symbol} {signal_type}")
        return True
    await _redis.set(key, "1", ex=300)  # 5-minute TTL
    return False


# ── Signal cycle ──────────────────────────────────────────────────────

async def run_signal_cycle(manager: "ConnectionManager"):
    """Run all AI strategies for all symbols and act on signals."""
    for symbol in settings.symbols:
        ohlcv = get_ohlcv(symbol)
        if not ohlcv or len(ohlcv) < 30:
            logger.info(f"Not enough data for {symbol} ({len(ohlcv) if ohlcv else 0} candles)")
            continue

        current_price = get_latest_price(symbol)
        if not current_price:
            continue

        # M3: run_all now returns ALL signals including HOLD (signal_type=None)
        all_signals = ai_engine.run_all(symbol, ohlcv)

        for sig_output in all_signals:
            # M3: Coerce None → "HOLD" for consistent handling
            signal_type = sig_output.signal_type if sig_output.signal_type else "HOLD"

            # C3: Deduplication check — same symbol+strategy+type within 5 min → skip
            if await _is_duplicate_signal(symbol, sig_output.strategy, signal_type):
                continue

            logger.info(
                f"Signal: {sig_output.strategy} | {symbol} | {signal_type} "
                f"| conf={sig_output.confidence:.1f}%"
            )

            async with AsyncSessionLocal() as db:
                # M3: Persist ALL signal types including HOLD
                signal_record = Signal(
                    symbol=symbol,
                    strategy=sig_output.strategy,
                    signal_type=signal_type,
                    price=current_price,
                    confidence=sig_output.confidence,
                    reasoning=sig_output.reasoning,
                    indicators=sig_output.indicators,
                    acted_on=False,
                    timestamp=datetime.utcnow(),
                )
                db.add(signal_record)
                await db.commit()
                await db.refresh(signal_record)

                # Only open trades on BUY with sufficient confidence
                if signal_type == "BUY" and sig_output.confidence >= 60.0:
                    trade = await paper_engine.open_position(
                        sig_output, signal_record.id, symbol, current_price, db, manager
                    )
                    if trade:
                        signal_record.acted_on = True
                        await db.commit()

                # M3: Broadcast ALL signals (including HOLD) to frontend
                await manager.broadcast_signal({
                    "type": "signal",
                    "id": signal_record.id,
                    "symbol": symbol,
                    "strategy": sig_output.strategy,
                    "signal_type": signal_type,
                    "price": current_price,
                    "confidence": sig_output.confidence,
                    "reasoning": sig_output.reasoning,
                    "indicators": sig_output.indicators,
                    "acted_on": signal_record.acted_on,
                    "timestamp": signal_record.timestamp.isoformat(),
                })


# ── Background loops ───────────────────────────────────────────────────

async def signal_loop(manager: "ConnectionManager"):
    """Background loop: runs AI signal cycle every SIGNAL_INTERVAL seconds."""
    await asyncio.sleep(10)  # Let WebSocket feed populate first
    while True:
        try:
            logger.info("Running AI signal cycle...")
            await run_signal_cycle(manager)
        except Exception as e:
            logger.error(f"Signal cycle error: {e}")
        await asyncio.sleep(settings.signal_interval_seconds)


async def monitor_loop(manager: "ConnectionManager"):
    """Background loop: checks SL/TP every MONITOR_INTERVAL seconds."""
    await asyncio.sleep(5)
    while True:
        try:
            await paper_engine.monitor_positions(manager)
        except Exception as e:
            logger.error(f"Monitor loop error: {e}")
        await asyncio.sleep(settings.monitor_interval_seconds)


async def daily_reset_loop():
    """C1: Checks every 60s if the calendar day has changed and resets circuit breaker."""
    while True:
        try:
            paper_engine.reset_daily_circuit_breaker()
        except Exception as e:
            logger.error(f"Daily reset error: {e}")
        await asyncio.sleep(60)
