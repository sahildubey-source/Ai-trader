"""Signals API: latest signals, history with filters."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db
from models import Signal
from schemas import SignalResponse

router = APIRouter(prefix="/api/signals", tags=["Signals"])


@router.get("", response_model=list[SignalResponse])
async def list_signals(
    limit: int = Query(30, ge=1, le=200),
    offset: int = Query(0, ge=0),
    symbol: str | None = Query(None),
    strategy: str | None = Query(None),
    signal_type: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """Get signal history with optional filters."""
    q = select(Signal).order_by(desc(Signal.timestamp))
    if symbol:
        q = q.where(Signal.symbol == symbol)
    if strategy:
        q = q.where(Signal.strategy == strategy)
    if signal_type:
        q = q.where(Signal.signal_type == signal_type)
    q = q.limit(limit).offset(offset)
    result = await db.execute(q)
    return result.scalars().all()


@router.get("/latest", response_model=list[SignalResponse])
async def latest_signals(
    limit: int = Query(10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
):
    """Get the most recent signals across all symbols."""
    result = await db.execute(
        select(Signal).order_by(desc(Signal.timestamp)).limit(limit)
    )
    return result.scalars().all()
