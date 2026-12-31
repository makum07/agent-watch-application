import { WebSocketServer, WebSocket } from 'ws';
import type { SessionEvent, ClientMessage } from '@/types/events';

let instance: WsServer | null = null;

/** Handles a message from a browser, with the id of the user who sent it. */
export type ClientMessageHandler = (msg: ClientMessage, userId: string) => void;

/**
 * The /ws connections, each belonging to the user whose session cookie
 * opened it (server.ts checks it on upgrade). Events go only to the
 * connections of the user they concern (ADR-0009): there is deliberately no
 * way to send an event to every client.
 */
export class WsServer {
  private wsServer: WebSocketServer;
  private clients = new Map<WebSocket, string>();
  private messageHandlers = new Set<ClientMessageHandler>();

  constructor(wsServer: WebSocketServer) {
    this.wsServer = wsServer;

    setInterval(() => {
      this.clients.forEach((_userId, ws) => {
        if (ws.readyState === WebSocket.OPEN) ws.ping();
      });
    }, 30_000);
  }

  /** Adds a connection that `userId` opened. */
  addClient(ws: WebSocket, userId: string) {
    this.clients.set(ws, userId);
    ws.send(JSON.stringify({ type: 'ping' }));

    ws.on('message', (raw) => {
      try {
        const msg: ClientMessage = JSON.parse(raw.toString());
        for (const handler of this.messageHandlers) handler(msg, userId);
      } catch {
        /* ignore malformed messages */
      }
    });

    ws.on('close', () => this.clients.delete(ws));
    ws.on('error', () => this.clients.delete(ws));
    ws.on('pong', () => {
      /* keepalive */
    });
  }

  /** Sends the event to every open connection of `userId`, and no one else. */
  sendToUser(userId: string, event: SessionEvent) {
    const data = JSON.stringify(event);
    this.clients.forEach((owner, ws) => {
      if (owner === userId && ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });
  }

  onClientMessage(handler: ClientMessageHandler) {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  get clientCount() {
    return this.clients.size;
  }

  /** The raw server, for tests and shutdown. */
  get raw() {
    return this.wsServer;
  }
}

export function initWsServer(wsServer: WebSocketServer): WsServer {
  if (!instance) {
    instance = new WsServer(wsServer);
  }
  return instance;
}

export function getWsServer(): WsServer | null {
  if (instance) return instance;
  const g = (globalThis as Record<string, unknown>).__wss;
  // Duck-type check: instanceof fails across Turbopack module boundaries
  if (g && typeof (g as WsServer).sendToUser === 'function')
    return g as WsServer;
  return null;
}
