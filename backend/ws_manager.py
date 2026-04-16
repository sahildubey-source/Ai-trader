"""WebSocket connection manager — tracks all connected frontend clients."""
import logging
from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    def __init__(self):
        self.price_connections: list[WebSocket] = []
        self.signal_connections: list[WebSocket] = []

    # ── Price channel ─────────────────────────────────────────────
    async def connect_price(self, ws: WebSocket):
        await ws.accept()
        self.price_connections.append(ws)
        logger.info(f"Price WS connected. Total: {len(self.price_connections)}")

    def disconnect_price(self, ws: WebSocket):
        if ws in self.price_connections:
            self.price_connections.remove(ws)

    async def broadcast_price(self, data: dict):
        dead = []
        for ws in self.price_connections:
            try:
                await ws.send_json(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect_price(ws)

    # ── Signal channel ────────────────────────────────────────────
    async def connect_signal(self, ws: WebSocket):
        await ws.accept()
        self.signal_connections.append(ws)
        logger.info(f"Signal WS connected. Total: {len(self.signal_connections)}")

    def disconnect_signal(self, ws: WebSocket):
        if ws in self.signal_connections:
            self.signal_connections.remove(ws)

    async def broadcast_signal(self, data: dict):
        dead = []
        for ws in self.signal_connections:
            try:
                await ws.send_json(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect_signal(ws)

    # ── Keepalive ─────────────────────────────────────────────────
    async def ping_loop(self):
        """Send empty ping message every 30s so load balancers do not sever idle WebSockets."""
        import asyncio
        while True:
            await asyncio.sleep(30)
            await self.broadcast_price({"type": "ping"})
            await self.broadcast_signal({"type": "ping"})

manager = ConnectionManager()
