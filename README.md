# AI Paper Trading Platform

AI-powered crypto paper trading with live Binance price feeds, three AI strategies, and a TradingView-style dashboard.

## Stack
- **Backend**: FastAPI + PostgreSQL + Redis + WebSockets
- **AI Engine**: Momentum (EMA/RSI/Volume), Breakout (Bollinger Bands), Mean Reversion (Z-Score)
- **Frontend**: Next.js 14 + Tailwind CSS + TradingView Lightweight Charts
- **Data**: Binance public WebSocket (no API key needed)

---

## Prerequisites

| Tool | Download |
|------|----------|
| Python 3.11+ | https://python.org |
| Node.js 18+ | https://nodejs.org |
| Docker Desktop | https://docker.com/products/docker-desktop |

---

## Setup & Run

### 1. Start Databases (Docker)
Open a terminal in this folder:
```
docker-compose up -d
```
This starts PostgreSQL on port 5432 and Redis on port 6379.

### 2. Start the Backend
Open a NEW terminal:
```
.\start_backend.ps1
```
Or manually:
```
cd backend
python -m venv venv
venv\Scripts\pip install -r requirements.txt
venv\Scripts\uvicorn main:app --reload --port 8000
```
Backend runs at: http://localhost:8000
API docs at:     http://localhost:8000/docs

### 3. Start the Frontend
Open a THIRD terminal:
```
.\start_frontend.ps1
```
Or manually:
```
cd frontend
npm run dev
```
Frontend runs at: http://localhost:3000

---

## How It Works

1. On startup, backend fetches 200 historical 1m candles per symbol from Binance REST API
2. Connects to Binance WebSocket for live BTCUSDT / ETHUSDT / SOLUSDT price feeds
3. Every 60 seconds, the AI engine runs all 3 strategies against the OHLCV buffer
4. Signals with confidence >= 60% trigger paper trades (virtual ,000 portfolio)
5. Positions are monitored every 5 seconds for stop-loss / take-profit triggers
6. All price ticks + AI signals are broadcast to the frontend via WebSocket

## AI Strategies

| Strategy | Logic | Stop Loss | Take Profit |
|----------|-------|-----------|-------------|
| Momentum | EMA9/21 crossover + RSI > 50 + Volume spike 1.2x | 2% | 4% |
| Breakout | Price closes outside Bollinger Bands + Volume 1.4x | ATR-based | Band-width based |
| Mean Reversion | Z-score > 1.8 or < -1.8 + RSI extreme | 1.5% | Mean price |

## Paper Trading Rules
- Starting balance: ,000
- Max position size: 20% of available balance per trade
- Max 1 open position per symbol at a time
- Entry fee: 0.1% (Binance taker), Exit fee: 0.1%
- Slippage: 0.05% on fill price
