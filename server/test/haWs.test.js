import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createHaWsClient } from '../src/haWs.js';

class FakeWebSocket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances = [];
  constructor() {
    FakeWebSocket.instances.push(this);
    this.readyState = FakeWebSocket.OPEN;
    this._handlers = {};
    this.sent = [];
  }
  on(event, handler) {
    this._handlers[event] = handler;
    return this;
  }
  send(data) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = FakeWebSocket.CLOSED;
    if (this._handlers.close) this._handlers.close();
  }
  emit(event, ...args) {
    if (this._handlers[event]) this._handlers[event](...args);
  }
}

test('ping messages include a unique incrementing id (HA 2026.12 requirement)', async () => {
  FakeWebSocket.instances = [];
  const client = createHaWsClient({
    haUrl: 'http://ha.local:8123',
    haToken: 'token',
    pingIntervalMs: 20,
    WebSocketImpl: FakeWebSocket,
  });
  client.start();

  const ws = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
  ws.emit('open');

  await new Promise((resolve) => setTimeout(resolve, 90));

  const pings = (ws.sent || []).filter((m) => m.type === 'ping');
  assert.ok(pings.length >= 1, 'expected at least one ping');
  for (const ping of pings) {
    assert.equal(typeof ping.id, 'number', 'ping must include an id');
  }
  const ids = pings.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'ping ids must be unique');

  client.stop();
});
