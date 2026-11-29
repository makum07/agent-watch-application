// A stand-in for the browser WebSocket, so tests can push server events
// (threshold alerts, analysis progress) to the components listening for them.
// Install with vi.stubGlobal('WebSocket', FakeSocket).

export class FakeSocket {
  static instances: FakeSocket[] = [];
  /** Messages the app sent to the server, parsed. */
  static sent: unknown[] = [];
  static readonly OPEN = 1;
  readyState = FakeSocket.OPEN;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    FakeSocket.instances.push(this);
  }

  send(data: string) {
    FakeSocket.sent.push(JSON.parse(data));
  }
  close() {}

  /** Delivers an event to every open socket, as the server's broadcast does. */
  static broadcast(data: unknown) {
    for (const socket of FakeSocket.instances) {
      socket.onmessage?.({ data: JSON.stringify(data) });
    }
  }

  static reset() {
    FakeSocket.instances = [];
    FakeSocket.sent = [];
  }
}
