import { once } from 'node:events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocketServer } from 'ws';

import { createHaWsClient } from '../src/haWs.js';

test('heartbeats use increasing command IDs shared with subscriptions', { timeout: 5000 }, async (t) => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');

  let heartbeat;
  const setIntervalOriginal = globalThis.setInterval;
  t.mock.method(globalThis, 'setInterval', (fn, delay, ...args) => {
    if (delay === 50000) heartbeat = fn;
    return setIntervalOriginal(fn, delay, ...args);
  });

  const client = createHaWsClient({
    haUrl: `http://127.0.0.1:${server.address().port}`,
    haToken: 'test-token',
  });
  let peer;
  t.after(async () => {
    client.stop();
    if (peer) peer.terminate();
    await new Promise((resolve) => server.close(resolve));
  });

  const connection = once(server, 'connection');
  client.start();
  [peer] = await connection;

  const receive = async () => JSON.parse((await once(peer, 'message'))[0].toString());
  const auth = await receive();
  assert.equal(auth.type, 'auth');
  assert.equal(typeof heartbeat, 'function');

  const firstPingPromise = receive();
  heartbeat();
  const firstPing = await firstPingPromise;

  const subscriptionPromise = receive();
  peer.send(JSON.stringify({ type: 'auth_ok' }));
  const subscription = await subscriptionPromise;

  const secondPingPromise = receive();
  heartbeat();
  const secondPing = await secondPingPromise;

  assert.equal(firstPing.type, 'ping');
  assert.equal(subscription.type, 'subscribe_events');
  assert.equal(secondPing.type, 'ping');
  assert.equal(Number.isInteger(auth.id), true);
  assert.equal(firstPing.id, auth.id + 1);
  assert.equal(subscription.id, firstPing.id + 1);
  assert.equal(secondPing.id, subscription.id + 1);
});
