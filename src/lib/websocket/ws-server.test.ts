import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { WsServer } from './ws-server';

// Each /ws connection belongs to the user who opened it, and gets only that
// user's events (ADR-0009).

class FakeClient extends EventEmitter {
  readyState: number = WebSocket.OPEN;
  sent: unknown[] = [];
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  ping() {}
}

function connect(server: WsServer, userId: string) {
  const client = new FakeClient();
  server.addClient(client as unknown as WebSocket, userId);
  client.sent = []; // drop the greeting ping
  return client;
}

let server: WsServer;
beforeEach(() => {
  vi.useFakeTimers();
  server = new WsServer(new WebSocketServer({ noServer: true }));
});
afterEach(() => {
  vi.useRealTimers();
});

const event = { type: 'threshold_alert_updated', alert: { id: 'x' } } as never;

describe('WsServer', () => {
  it("sends an event to every connection of its user and no one else's", () => {
    const adaTab = connect(server, 'ada');
    const adaOtherTab = connect(server, 'ada');
    const bob = connect(server, 'bob');

    server.sendToUser('ada', event);

    expect(adaTab.sent).toEqual([event]);
    expect(adaOtherTab.sent).toEqual([event]);
    expect(bob.sent).toEqual([]);
  });

  it('skips closed connections and forgets them', () => {
    const ada = connect(server, 'ada');
    ada.readyState = WebSocket.CLOSED;
    server.sendToUser('ada', event);
    expect(ada.sent).toEqual([]);

    ada.emit('close');
    expect(server.clientCount).toBe(0);
  });

  it('tells message handlers which user sent a message', () => {
    const received: Array<[unknown, string]> = [];
    server.onClientMessage((msg, userId) => received.push([msg, userId]));
    const bob = connect(server, 'bob');
    const answer = {
      type: 'permission_response',
      cycleId: 'c1',
      requestId: 'r1',
      approved: true,
    };

    bob.emit('message', Buffer.from(JSON.stringify(answer)));
    bob.emit('message', Buffer.from('not json'));

    expect(received).toEqual([[answer, 'bob']]);
  });
});
