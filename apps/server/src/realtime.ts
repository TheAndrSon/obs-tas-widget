import { randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';
import type { Envelope } from '@obs-widgets/core';

export class RealtimeHub {
  private clients = new Map<string, Set<WebSocket>>();

  add(widgetId: string, socket: WebSocket): void {
    let set = this.clients.get(widgetId);
    if (!set) {
      set = new Set();
      this.clients.set(widgetId, set);
    }
    set.add(socket);
  }

  remove(widgetId: string, socket: WebSocket): void {
    const set = this.clients.get(widgetId);
    if (!set) return;
    set.delete(socket);
    if (set.size === 0) this.clients.delete(widgetId);
  }

  count(widgetId: string): number {
    return this.clients.get(widgetId)?.size ?? 0;
  }

  broadcast(widgetId: string, type: string, payload: unknown): void {
    const set = this.clients.get(widgetId);
    if (!set || set.size === 0) return;
    const envelope: Envelope = {
      v: 1,
      type,
      id: randomUUID(),
      ts: Date.now(),
      payload,
    };
    const message = JSON.stringify(envelope);
    for (const socket of [...set]) {
      if (socket.readyState !== 1) {
        set.delete(socket);
        continue;
      }
      try {
        socket.send(message);
      } catch {
        set.delete(socket);
      }
    }
    if (set.size === 0) this.clients.delete(widgetId);
  }

  send(socket: WebSocket, type: string, payload: unknown): void {
    if (socket.readyState !== 1) return;
    const envelope: Envelope = { v: 1, type, id: randomUUID(), ts: Date.now(), payload };
    socket.send(JSON.stringify(envelope));
  }
}
