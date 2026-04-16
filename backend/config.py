from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    # Database (Supabase format: postgresql://postgres:[PASSWORD]@db.[PROJECT].supabase.co:5432/postgres?sslmode=require)
    database_url: str = "postgresql://trader:trader123@localhost:5432/aitrading"

    # Redis (Upstash format: rediss://default:[PASSWORD]@[ENDPOINT].upstash.io:6379)
    redis_url: str = "redis://localhost:6379/0"

    # App
    app_env: str = "development"
    secret_key: str = "ai-trading-secret-key-2024"
    frontend_url: str = "http://localhost:3000"

    # Paper Trading
    starting_balance: float = 10000.0
    max_position_pct: float = 0.05   # 5% of balance per trade (M1 fix)
    taker_fee: float = 0.001
    slippage: float = 0.0005
    default_stop_loss_pct: float = 0.02
    default_take_profit_pct: float = 0.04

    # Binance
    binance_ws_url: str = "wss://stream.binance.com:9443/stream"
    binance_rest_url: str = "https://api.binance.com/api/v3"
    symbols: list[str] = [
        "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT",
        "ADAUSDT", "DOGEUSDT", "AVAXUSDT", "LINKUSDT", "DOTUSDT"
    ]
    kline_interval: str = "1m"
    historical_limit: int = 200

    # Signal scheduler
    signal_interval_seconds: int = 60
    monitor_interval_seconds: int = 5

    class Config:
        env_file = "../.env"
        env_file_encoding = "utf-8"


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
