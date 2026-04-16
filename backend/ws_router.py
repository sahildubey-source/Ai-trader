"""WebSocket route handlers for live price and signal feeds."""
import logging
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from ws_manager import manager

logger = logging.getLogger(__name__)
ws_router = APIRouter()


@ws_router.websocket("/ws/prices")
async def price_endpoint(websocket: WebSocket):
    """Stream live price ticks for all symbols."""
    await manager.connect_price(websocket)
    try:
        while True:
            # Keep connection alive; data is pushed from binance_ws.py
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect_price(websocket)
        logger.info("Price WS disconnected")
    except Exception as e:
        logger.error(f"Price WS error: {e}")
        manager.disconnect_price(websocket)


@ws_router.websocket("/ws/signals")
async def signal_endpoint(websocket: WebSocket):
    """Stream live AI signals and trade events."""
    await manager.connect_signal(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect_signal(websocket)
        logger.info("Signal WS disconnected")
    except Exception as e:
        logger.error(f"Signal WS error: {e}")
        manager.disconnect_signal(websocket)
