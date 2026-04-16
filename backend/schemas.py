from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, Any


# ─── Signal Schemas ──────────────────────────────────────────────
class SignalResponse(BaseModel):
    id: int
    symbol: str
    strategy: str
    signal_type: str
    price: float
    confidence: float
    reasoning: str
    indicators: Optional[dict[str, Any]] = None
    acted_on: bool
    timestamp: datetime

    class Config:
        from_attributes = True


# ─── Trade Schemas ───────────────────────────────────────────────
class TradeResponse(BaseModel):
    id: int
    symbol: str
    strategy: str
    signal_id: Optional[int] = None

    entry_price: float
    exit_price: Optional[float] = None
    stop_loss: float
    take_profit: float
    quantity: float
    position_value: float

    status: str
    exit_reason: Optional[str] = None
    result: Optional[str] = None

    ai_reason: str
    confidence: float
    indicators: Optional[dict[str, Any]] = None

    entry_fee: float
    exit_fee: Optional[float] = None
    pnl: Optional[float] = None
    pnl_pct: Optional[float] = None

    entry_time: datetime
    exit_time: Optional[datetime] = None
    duration_seconds: Optional[int] = None

    class Config:
        from_attributes = True


class ActiveTradeResponse(TradeResponse):
    """Trade with live P&L calculated at request time."""
    live_pnl: Optional[float] = None
    live_pnl_pct: Optional[float] = None
    current_price: Optional[float] = None


class CloseTradeResponse(BaseModel):
    trade_id: int
    message: str
    pnl: float
    result: str


# ─── Portfolio Schemas ───────────────────────────────────────────
class PortfolioSnapshotResponse(BaseModel):
    id: int
    cash_balance: float
    position_value: float
    total_value: float
    open_trades: int
    timestamp: datetime

    class Config:
        from_attributes = True


# ─── Performance Schemas ─────────────────────────────────────────
class PerformanceSummary(BaseModel):
    total_trades: int
    open_trades: int
    winning_trades: int
    losing_trades: int
    win_rate: float
    profit_factor: float
    total_pnl: float
    total_pnl_pct: float
    max_drawdown: float
    max_drawdown_pct: float
    avg_win: float
    avg_loss: float
    sharpe_ratio: float
    current_balance: float
    starting_balance: float
    portfolio_value: float
    trading_paused: bool
    pause_reason: Optional[str] = None
    daily_drawdown_pct: float
    daily_drawdown_limit_pct: float


class PnLPoint(BaseModel):
    timestamp: datetime
    total_value: float
    cash_balance: float


class PnLCurve(BaseModel):
    points: list[PnLPoint]
    start_value: float
    current_value: float
    total_return_pct: float


# ─── Market Schemas ──────────────────────────────────────────────
class PriceResponse(BaseModel):
    symbol: str
    price: float
    change_24h: float
    change_pct_24h: float
    high_24h: float
    low_24h: float
    volume_24h: float
    timestamp: float


class KlineResponse(BaseModel):
    symbol: str
    interval: str
    candles: list[dict[str, Any]]


# ─── WebSocket Message Schemas ───────────────────────────────────
class WSPriceMessage(BaseModel):
    type: str = "price"
    symbol: str
    price: float
    open: float
    high: float
    low: float
    close: float
    volume: float
    timestamp: float


class WSSignalMessage(BaseModel):
    type: str = "signal"
    signal: SignalResponse
