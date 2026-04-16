"""
FastAPI application entrypoint.
Startup sequence:
  1. Connect to Redis
  2. Init DB (create tables)
  3. Restore portfolio state
  4. Pre-seed historical OHLCV from Binance REST
  5. Start Binance WebSocket feed (background task)
  6. Start AI signal loop (background task)
  7. Start position monitor loop (background task)
"""
import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from redis.asyncio import Redis, from_url

from config import settings
from database import init_db
from services import paper_engine
from services.binance_ws import seed_initial_data, run_binance_websocket, run_binance_ticker_websocket
from services.signal_scheduler import signal_loop, monitor_loop, daily_reset_loop, set_redis
from ws_manager import manager
from ws_router import ws_router
from routers.trades import router as trades_router
from routers.signals import router as signals_router
from routers.performance import router as performance_router
from routers.market import router as market_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger(__name__)

# Global Redis client (accessed by routers via main.redis_client)
redis_client: Redis = None
_background_tasks: list[asyncio.Task] = []


@asynccontextmanager
async def lifespan(app: FastAPI):
    global redis_client

    # ── 1. Redis ──────────────────────────────────────────────────
    logger.info("🔌 Connecting to Redis...")
    # Upstash Serverless requires retry_on_timeout and health_check_interval
    redis_client = from_url(
        settings.redis_url, 
        decode_responses=True,
        health_check_interval=30,
        retry_on_timeout=True,
        socket_keepalive=True
    )
    await redis_client.ping()
    logger.info("✅ Redis connected")

    # ── 2. Database ───────────────────────────────────────────────
    logger.info("🗄️  Initializing database...")
    await init_db()

    # ── 3. Portfolio restore ──────────────────────────────────────
    await paper_engine.restore_portfolio()

    # ── 4. Historical OHLCV seed ──────────────────────────────────
    await seed_initial_data(redis_client)

    # ── 5-8. Background tasks ─────────────────────────────────────
    import services.signal_scheduler
    services.signal_scheduler.set_redis(redis_client)  # C3 deduplication

    binance_task = asyncio.create_task(run_binance_websocket(redis_client, manager), name="binance_ws")
    ticker_task = asyncio.create_task(run_binance_ticker_websocket(redis_client, manager), name="ticker_ws") # L2 fix
    signal_task = asyncio.create_task(signal_loop(manager), name="signal_loop")
    monitor_task = asyncio.create_task(monitor_loop(manager), name="monitor_loop")
    daily_reset_task = asyncio.create_task(daily_reset_loop(), name="daily_reset_loop") # C1 reset
    ws_ping_task = asyncio.create_task(manager.ping_loop(), name="ws_ping_loop")

    _background_tasks.extend([binance_task, ticker_task, signal_task, monitor_task, daily_reset_task, ws_ping_task])

    # Serverless Render Keepalive Loop (calls /health every 10 minutes)
    async def self_ping_loop():
        import httpx
        import os
        # RENDER_EXTERNAL_URL is automatically provided by Render (e.g. https://aitrader-backend-xxx.onrender.com)
        base_url = os.getenv("RENDER_EXTERNAL_URL", f"http://127.0.0.1:{getattr(settings, 'PORT', 8000)}")
        url = f"{base_url}/api/health"
        
        async with httpx.AsyncClient() as client:
            while True:
                await asyncio.sleep(600)  # 10 minutes
                try:
                    await client.get(url, timeout=10.0)
                    logger.info(f"Keepalive ping successful to {url}")
                except Exception as e:
                    logger.warning(f"Keepalive ping failed: {e}")

    keepalive_task = asyncio.create_task(self_ping_loop(), name="keepalive_loop")
    _background_tasks.append(keepalive_task)

    logger.info("🚀 AI Trading Platform started")
    yield

    # ── Shutdown ──────────────────────────────────────────────────
    logger.info("🛑 Shutting down...")
    for task in _background_tasks:
        task.cancel()
    await asyncio.gather(*_background_tasks, return_exceptions=True)
    await redis_client.aclose()
    logger.info("👋 Shutdown complete")


app = FastAPI(
    title="AI Paper Trading Platform",
    description="AI-powered crypto paper trading with live Binance feeds",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS — allow Next.js frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url, "http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────
app.include_router(ws_router)
app.include_router(trades_router)
app.include_router(signals_router)
app.include_router(performance_router)
app.include_router(market_router)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


@app.get("/")
async def root():
    return {"message": "AI Trading Platform API v1", "docs": "/docs"}

