"""Trades API: history, active positions, single trade detail, manual close."""
import logging
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import Trade
from schemas import TradeResponse, ActiveTradeResponse, CloseTradeResponse
from services import paper_engine
from services.binance_ws import get_latest_price
from ws_manager import manager

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/trades", tags=["Trades"])


@router.get("", response_model=list[TradeResponse])
async def list_trades(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    symbol: str | None = Query(None),
    strategy: str | None = Query(None),
    result: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """Get paginated trade history with optional filters."""
    q = select(Trade).order_by(desc(Trade.entry_time))
    if symbol:
        q = q.where(Trade.symbol == symbol)
    if strategy:
        q = q.where(Trade.strategy == strategy)
    if result:
        q = q.where(Trade.result == result)
    q = q.limit(limit).offset(offset)
    result_set = await db.execute(q)
    return result_set.scalars().all()


@router.get("/active", response_model=list[ActiveTradeResponse])
async def list_active_trades(db: AsyncSession = Depends(get_db)):
    """Get all open positions with live P&L."""
    result = await db.execute(
        select(Trade).where(Trade.status == "OPEN").order_by(desc(Trade.entry_time))
    )
    trades = result.scalars().all()
    active = []
    for trade in trades:
        current_price = get_latest_price(trade.symbol) or trade.entry_price
        is_long = trade.stop_loss < trade.entry_price
        if is_long:
            live_pnl = (current_price - trade.entry_price) * trade.quantity - trade.entry_fee
        else:
            live_pnl = (trade.entry_price - current_price) * trade.quantity - trade.entry_fee
        live_pnl_pct = live_pnl / trade.position_value * 100 if trade.position_value else 0

        active.append(ActiveTradeResponse(
            **{c.key: getattr(trade, c.key) for c in trade.__table__.columns},
            live_pnl=round(live_pnl, 4),
            live_pnl_pct=round(live_pnl_pct, 4),
            current_price=current_price,
        ))
    return active


@router.get("/{trade_id}", response_model=ActiveTradeResponse)
async def get_trade(trade_id: int, db: AsyncSession = Depends(get_db)):
    """Get single trade with full AI reasoning and live P&L (if open)."""
    result = await db.execute(select(Trade).where(Trade.id == trade_id))
    trade = result.scalar_one_or_none()
    if not trade:
        raise HTTPException(status_code=404, detail="Trade not found")

    current_price = get_latest_price(trade.symbol) or trade.entry_price
    is_long = trade.stop_loss < trade.entry_price

    if trade.status == "OPEN":
        if is_long:
            live_pnl = (current_price - trade.entry_price) * trade.quantity - trade.entry_fee
        else:
            live_pnl = (trade.entry_price - current_price) * trade.quantity - trade.entry_fee
        live_pnl_pct = live_pnl / trade.position_value * 100 if trade.position_value else 0
    else:
        live_pnl = trade.pnl
        live_pnl_pct = trade.pnl_pct

    return ActiveTradeResponse(
        **{c.key: getattr(trade, c.key) for c in trade.__table__.columns},
        live_pnl=round(live_pnl or 0, 4),
        live_pnl_pct=round(live_pnl_pct or 0, 4),
        current_price=current_price,
    )


@router.post("/close/{trade_id}", response_model=CloseTradeResponse)
async def close_trade(trade_id: int, db: AsyncSession = Depends(get_db)):
    """Manually close an open position at current market price."""
    result = await db.execute(
        select(Trade).where(Trade.id == trade_id, Trade.status == "OPEN")
    )
    trade = result.scalar_one_or_none()
    if not trade:
        raise HTTPException(status_code=404, detail="Trade not found or already closed")

    current_price = get_latest_price(trade.symbol)
    if not current_price:
        raise HTTPException(status_code=503, detail="Price data unavailable")

    closed = await paper_engine.close_position(trade_id, current_price, "manual", db, manager)
    if not closed:
        raise HTTPException(status_code=500, detail="Failed to close trade")

    return CloseTradeResponse(
        trade_id=closed.id,
        message=f"Trade closed at {current_price:.4f}",
        pnl=closed.pnl or 0,
        result=closed.result or "UNKNOWN",
    )
