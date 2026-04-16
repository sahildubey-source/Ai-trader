from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import text
from config import settings

# Convert standard postgresql:// to asyncpg driver URL
DATABASE_URL = settings.database_url.replace(
    "postgresql://", "postgresql+asyncpg://"
)

engine = create_async_engine(
    DATABASE_URL,
    echo=False,
    pool_size=10,
    max_overflow=20,
    pool_pre_ping=True,
)

AsyncSessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def init_db():
    """Create all tables on startup + run incremental column migrations."""
    from models import Trade, Signal, PortfolioSnapshot  # noqa: F401
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        # M2: Add duration_seconds if it doesn't exist yet (online migration)
        try:
            await conn.execute(
                text("ALTER TABLE trades ADD COLUMN IF NOT EXISTS duration_seconds INTEGER")
            )
        except Exception:
            pass  # Column already exists or DB not ready — safe to ignore
    print("Database tables ready")
