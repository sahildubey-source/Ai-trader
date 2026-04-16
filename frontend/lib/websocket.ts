import { WS_URL } from './api';

type MessageHandler = (data: unknown) => void;

class WebSocketManager {
  private connections: Map<string, WebSocket> = new Map();
  private handlers: Map<string, Set<MessageHandler>> = new Map();
  private reconnectTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();

  connect(channel: 'prices' | 'signals') {
    if (typeof window === 'undefined') return;
    const url = `${WS_URL}/ws/${channel}`;
    const existing = this.connections.get(channel);
    if (existing && existing.readyState === WebSocket.OPEN) return;

    const ws = new WebSocket(url);

    ws.onopen = () => {
      console.log(`🔗 WS connected: ${channel}`);
      // Clear any pending reconnect
      const timer = this.reconnectTimers.get(channel);
      if (timer) clearTimeout(timer);
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        const channelHandlers = this.handlers.get(channel);
        channelHandlers?.forEach((handler) => handler(data));
      } catch (e) {
        console.error('WS parse error:', e);
      }
    };

    ws.onerror = (err) => {
      console.error(`WS error on ${channel}:`, err);
    };

    ws.onclose = () => {
      console.warn(`WS closed: ${channel}. Reconnecting in 3s...`);
      this.connections.delete(channel);
      const timer = setTimeout(() => this.connect(channel), 3000);
      this.reconnectTimers.set(channel, timer);
    };

    this.connections.set(channel, ws);
  }

  subscribe(channel: 'prices' | 'signals', handler: MessageHandler): () => void {
    if (!this.handlers.has(channel)) {
      this.handlers.set(channel, new Set());
    }
    this.handlers.get(channel)!.add(handler);
    this.connect(channel);

    // Return unsubscribe function
    return () => {
      this.handlers.get(channel)?.delete(handler);
    };
  }

  disconnect(channel: 'prices' | 'signals') {
    const ws = this.connections.get(channel);
    if (ws) {
      ws.close();
      this.connections.delete(channel);
    }
  }

  disconnectAll() {
    this.connections.forEach((ws) => ws.close());
    this.connections.clear();
    this.reconnectTimers.forEach((t) => clearTimeout(t));
    this.reconnectTimers.clear();
  }
}

// Singleton instance
export const wsManager = new WebSocketManager();
