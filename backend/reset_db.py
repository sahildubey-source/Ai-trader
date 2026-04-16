import asyncio
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy import text
from datetime import datetime
from config import settings
from database import engine, AsyncSessionLocal

async def reset_database():
    print("Truncating all tables...")
    async with engine.begin() as conn:
        await conn.execute(text("TRUNCATE TABLE trades, signals, portfolio_snapshots RESTART IDENTITY CASCADE;"))
    
    print("Tables cleared. Seeding 'Run Started' portfolio snapshot...")
    async with AsyncSessionLocal() as session:
        from models import PortfolioSnapshot
        # Insert initial marker
        snap = PortfolioSnapshot(
            cash_balance=settings.starting_balance,
            position_value=0.0,
            total_value=settings.starting_balance,
            open_trades=0,
            timestamp=datetime.utcnow()
        )
        session.add(snap)
        await session.commit()
    
    # Fake system signal to mark run started visually
    async with AsyncSessionLocal() as session:
        from models import Signal
        sig = Signal(
            symbol="SYSTEM",
            strategy="Boot Sequence",
            signal_type="START",
            price=0.0,
            confidence=100.0,
            reasoning="System Initialized — 30-day Track Record Started.",
            indicators={"balance": settings.starting_balance},
            acted_on=True,
            timestamp=datetime.utcnow()
        )
        session.add(sig)
        await session.commit()
    
    print("\u2705 Database successfully wiped and initialized with $10,000 baseline.")

if __name__ == "__main__":
    asyncio.run(reset_database())
