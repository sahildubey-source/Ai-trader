"""
Binance WebSocket service.
- Pre-seeds Redis with 200 historical klines from REST API
- Connects to Binance stream for live 1m kline updates
- Updates in-memory OHLCV buffer + Redis on each closed candle
- Broadcasts live price ticks to connected frontend clients
"""
import asyncio
import json
import logging
from datetime import datetime
from typing import TYPE_CHECKING

import httpx
import websockets
from redis.asyncio import Redis

from config import settings

if TYPE_CHECKING:
    from ws_manager import ConnectionManager

logger = logging.getLogger(__name__)

# In-memory OHLCV buffer: { "BTCUSDT": [[ts, o, h, l, c, v], ...] }
ohlcv_buffer: dict[str, list[list]] = {}

# Latest tick prices: { "BTCUSDT": 65432.10 }
latest_prices: dict[str, dict] = {}

REDIS_KLINE_KEY = "kline:{symbol}"
REDIS_PRICE_KEY = "price:{symbol}"
REDIS_TICKER_KEY = "ticker:{symbol}"
MAX_BUFFER = 500  # Keep last 500 candles in memory


async def fetch_historical_klines(symbol: str, redis: Redis) -> list[list]:
    """Fetch last N klines from Binance REST and seed Redis + buffer."""
    url = f"{settings.binance_rest_url}/klines"
    params = {
        "symbol": symbol,
        "interval": settings.kline_interval,
        "limit": settings.historical_limit,
    }
    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            raw = resp.json()
            # Binance returns: [openTime, open, high, low, close, volume, ...]
            candles = [
                [
                    int(k[0]),           # timestamp ms
                    float(k[1]),         # open
                    float(k[2]),         # high
                    float(k[3]),         # low
                    float(k[4]),         # close
                    float(k[5]),         # volume
                ]
                for k in raw
            ]
            # Store in Redis
            await redis.set(
                REDIS_KLINE_KEY.format(symbol=symbol),
                json.dumps(candles),
                ex=86400,  # 24h expiry
            )
            logger.info(f"✅ Pre-seeded {len(candles)} candles for {symbol}")
            return candles
        except Exception as e:
            logger.error(f"Failed to fetch historical klines for {symbol}: {e}")
            return []


async def fetch_ticker_24h(symbol: str, redis: Redis) -> dict:
    """Fetch 24h ticker stats from Binance REST."""
    url = f"{settings.binance_rest_url}/ticker/24hr"
    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            resp = await client.get(url, params={"symbol": symbol})
            resp.raise_for_status()
            data = resp.json()
            ticker = {
                "symbol": symbol,
                "price": float(data["lastPrice"]),
                "change_24h": float(data["priceChange"]),
                "change_pct_24h": float(data["priceChangePercent"]),
                "high_24h": float(data["highPrice"]),
                "low_24h": float(data["lowPrice"]),
                "volume_24h": float(data["volume"]),
                "timestamp": float(data["closeTime"]) / 1000,
            }
            await redis.set(
                REDIS_TICKER_KEY.format(symbol=symbol),
                json.dumps(ticker),
                ex=60,
            )
            return ticker
        except Exception as e:
            logger.warning(f"Failed to fetch 24h ticker for {symbol}: {e}")
            return {}


async def seed_initial_data(redis: Redis):
    """Seed all symbols with historical data on startup."""
    logger.info("🔄 Seeding historical OHLCV data from Binance REST...")
    tasks = []
    for symbol in settings.symbols:
        tasks.append(fetch_historical_klines(symbol, redis))
        tasks.append(fetch_ticker_24h(symbol, redis))

    results = await asyncio.gather(*tasks, return_exceptions=True)
    # Load results into memory buffer
    for i, symbol in enumerate(settings.symbols):
        candles = results[i * 2]
        if isinstance(candles, list) and candles:
            ohlcv_buffer[symbol] = candles[-MAX_BUFFER:]
            # Set latest price
            if candles:
                latest_prices[symbol] = {
                    "price": candles[-1][4],
                    "symbol": symbol,
                }
    logger.info("✅ Historical data seeded for all symbols")


async def run_binance_websocket(redis: Redis, manager: "ConnectionManager"):
    """Connect to Binance multi-stream endpoint and process live klines."""
    streams = "/".join(
        f"{s.lower()}@kline_{settings.kline_interval}" for s in settings.symbols
    )
    ws_url = f"{settings.binance_ws_url}?streams={streams}"

    while True:  # Auto-reconnect loop
        try:
            logger.info(f"🔗 Connecting to Binance WebSocket: {ws_url}")
            async with websockets.connect(
                ws_url,
                ping_interval=20,
                ping_timeout=10,
                close_timeout=5,
            ) as ws:
                logger.info("✅ Binance WebSocket connected")
                async for raw_msg in ws:
                    try:
                        await _process_message(raw_msg, redis, manager)
                    except Exception as e:
                        logger.error(f"Error processing WS message: {e}")
        except Exception as e:
            logger.error(f"Binance WebSocket disconnected: {e}. Reconnecting in 5s...")
            await asyncio.sleep(5)


async def run_binance_ticker_websocket(redis: Redis, manager: "ConnectionManager"):
    """L2: Connect to Binance !ticker@arr stream and process live 24h ticker updates."""
    ws_url = f"{settings.binance_ws_url}?streams=!ticker@arr"

    # Create a fast lookup set of our watched symbols
    watched_symbols = set(settings.symbols)

    while True:
        try:
            logger.info(f"🔗 Connecting to Binance Ticker WebSocket: {ws_url}")
            async with websockets.connect(
                ws_url,
                ping_interval=20,
                ping_timeout=10,
                close_timeout=5,
            ) as ws:
                logger.info("✅ Binance Ticker WebSocket connected")
                async for raw_msg in ws:
                    try:
                        msg = json.loads(raw_msg)
                        data_arr = msg.get("data", [])
                        if not isinstance(data_arr, list):
                            continue
                            
                        for data in data_arr:
                            symbol = data.get("s")
                            if symbol in watched_symbols:
                                ticker = {
                                    "symbol": symbol,
                                    "price": float(data.get("c", 0)),
                                    "change_24h": float(data.get("p", 0)),
                                    "change_pct_24h": float(data.get("P", 0)),
                                    "high_24h": float(data.get("h", 0)),
                                    "low_24h": float(data.get("l", 0)),
                                    "volume_24h": float(data.get("v", 0)),
                                    "timestamp": float(data.get("E", 0)) / 1000,
                                }
                                # Update redis immediately for API consumers (Watchlist)
                                await redis.set(
                                    REDIS_TICKER_KEY.format(symbol=symbol),
                                    json.dumps(ticker),
                                    ex=60,
                                )
                    except Exception as e:
                        logger.error(f"Error processing Ticker WS message: {e}")
        except Exception as e:
            logger.error(f"Binance Ticker WebSocket disconnected: {e}. Reconnecting in 5s...")
            await asyncio.sleep(5)


async def _process_message(raw: str, redis: Redis, manager: "ConnectionManager"):
    """Parse a Binance kline stream message and update state."""
    msg = json.loads(raw)
    data = msg.get("data", {})
    if data.get("e") != "kline":
        return

    kline = data["k"]
    symbol = data["s"]  # e.g. "BTCUSDT"
    ts = int(kline["t"])
    o = float(kline["o"])
    h = float(kline["h"])
    l = float(kline["l"])
    c = float(kline["c"])
    v = float(kline["v"])
    is_closed = kline["x"]

    # Update latest prices
    latest_prices[symbol] = {"price": c, "symbol": symbol}

    # Store current price in Redis
    await redis.set(REDIS_PRICE_KEY.format(symbol=symbol), str(c), ex=300)

    # Broadcast live price tick to frontend
    price_msg = {
        "type": "price",
        "symbol": symbol,
        "price": c,
        "open": o,
        "high": h,
        "low": l,
        "close": c,
        "volume": v,
        "timestamp": ts / 1000,
        "is_closed": is_closed,
    }
    await manager.broadcast_price(price_msg)

    # When candle closes, append to buffer and Redis
    if is_closed:
        candle = [ts, o, h, l, c, v]
        if symbol not in ohlcv_buffer:
            ohlcv_buffer[symbol] = []
        ohlcv_buffer[symbol].append(candle)
        # Trim buffer
        if len(ohlcv_buffer[symbol]) > MAX_BUFFER:
            ohlcv_buffer[symbol] = ohlcv_buffer[symbol][-MAX_BUFFER:]
        # Update Redis
        await redis.set(
            REDIS_KLINE_KEY.format(symbol=symbol),
            json.dumps(ohlcv_buffer[symbol]),
            ex=86400,
        )


def get_ohlcv(symbol: str) -> list[list] | None:
    """Get in-memory OHLCV buffer for a symbol."""
    return ohlcv_buffer.get(symbol)


def get_latest_price(symbol: str) -> float | None:
    """Get the latest cached price for a symbol."""
    ticker = latest_prices.get(symbol)
    return ticker["price"] if ticker else None
