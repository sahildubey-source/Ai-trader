"""Market data API: live prices, 24h ticker, OHLCV history for any interval."""
import json
import logging
from fastapi import APIRouter, HTTPException, Path, Query
import httpx

from config import settings
from schemas import PriceResponse, KlineResponse
from services.binance_ws import ohlcv_buffer, latest_prices, fetch_ticker_24h

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/market", tags=["Market"])

VALID_INTERVALS = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d"]


def get_redis():
    from main import redis_client
    return redis_client


@router.get("/prices", response_model=list[PriceResponse])
async def get_all_prices():
    redis = get_redis()
    prices = []
    for symbol in settings.symbols:
        try:
            ticker_raw = await redis.get(f"ticker:{symbol}")
            if ticker_raw:
                prices.append(PriceResponse(**json.loads(ticker_raw)))
            elif symbol in latest_prices:
                prices.append(PriceResponse(
                    symbol=symbol, price=latest_prices[symbol]["price"],
                    change_24h=0.0, change_pct_24h=0.0,
                    high_24h=0.0, low_24h=0.0, volume_24h=0.0, timestamp=0.0,
                ))
        except Exception as e:
            logger.warning(f"Could not get price for {symbol}: {e}")
    return prices


@router.get("/prices/{symbol}", response_model=PriceResponse)
async def get_price(symbol: str = Path(...)):
    symbol = symbol.upper()
    redis = get_redis()
    ticker_raw = await redis.get(f"ticker:{symbol}")
    if ticker_raw:
        return PriceResponse(**json.loads(ticker_raw))
    if symbol in latest_prices:
        return PriceResponse(
            symbol=symbol, price=latest_prices[symbol]["price"],
            change_24h=0.0, change_pct_24h=0.0,
            high_24h=0.0, low_24h=0.0, volume_24h=0.0, timestamp=0.0,
        )
    raise HTTPException(status_code=503, detail="Price data not yet available")


@router.get("/klines/{symbol}", response_model=KlineResponse)
async def get_klines(
    symbol: str = Path(..., description="e.g. BTCUSDT"),
    interval: str = Query("1m", description="1m 5m 15m 1h 4h 1d"),
    limit: int = Query(200, ge=10, le=1000),
):
    """
    Return OHLCV candlestick data.
    - For 1m: served from in-memory buffer (fastest)
    - For all other intervals: fetched live from Binance REST
    """
    symbol = symbol.upper()
    if interval not in VALID_INTERVALS:
        raise HTTPException(status_code=400, detail=f"Invalid interval. Use one of: {VALID_INTERVALS}")

    candles_raw = []

    if interval == "1m" and ohlcv_buffer.get(symbol):
        # Serve from in-memory buffer
        candles_raw = ohlcv_buffer[symbol][-limit:]
    else:
        # Fetch from Binance REST for any other interval
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.get(
                    f"{settings.binance_rest_url}/klines",
                    params={"symbol": symbol, "interval": interval, "limit": limit},
                )
                resp.raise_for_status()
                raw = resp.json()
                candles_raw = [
                    [int(k[0]), float(k[1]), float(k[2]), float(k[3]), float(k[4]), float(k[5])]
                    for k in raw
                ]
        except Exception as e:
            logger.error(f"Failed to fetch klines from Binance: {e}")
            raise HTTPException(status_code=503, detail="Could not fetch chart data from Binance")

    formatted = [
        {
            "time": c[0] / 1000,
            "open": c[1], "high": c[2], "low": c[3], "close": c[4], "volume": c[5],
        }
        for c in candles_raw
    ]
    return KlineResponse(symbol=symbol, interval=interval, candles=formatted)


@router.post("/refresh-ticker")
async def refresh_tickers():
    redis = get_redis()
    for symbol in settings.symbols:
        await fetch_ticker_24h(symbol, redis)
    return {"message": "Tickers refreshed"}


@router.get("/symbols")
async def get_symbols():
    """Return all tracked symbols."""
    return {"symbols": settings.symbols}
