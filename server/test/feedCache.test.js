import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createFeedCache } from '../src/feedCache.js';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function deferred() {
  let resolve; let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('concurrent requests for a cold key share one upstream fetch', async () => {
  const cache = createFeedCache(60000);
  const gate = deferred();
  let calls = 0;
  const loader = () => { calls += 1; return gate.promise; };
  const waiting = [cache.load('k', loader), cache.load('k', loader), cache.load('k', loader)];
  await sleep(5);
  assert.equal(calls, 1);
  gate.resolve('v1');
  assert.deepEqual(await Promise.all(waiting), ['v1', 'v1', 'v1']);
  assert.equal(await cache.load('k', loader), 'v1');
  assert.equal(calls, 1, 'fresh value is served from cache');
});

test('an expired value is served at once while a single refresh runs behind it', async () => {
  const cache = createFeedCache(20);
  assert.equal(await cache.load('k', async () => 'old'), 'old');
  await sleep(30);
  const gate = deferred();
  let calls = 0;
  const loader = () => { calls += 1; return gate.promise; };
  const started = Date.now();
  assert.equal(await cache.load('k', loader), 'old');
  assert.equal(await cache.load('k', loader), 'old');
  assert.ok(Date.now() - started < 15, 'stale answers must not wait for the upstream');
  assert.equal(calls, 1);
  gate.resolve('new');
  await sleep(5);
  assert.equal(await cache.load('k', loader), 'new');
});

test('a failed refresh keeps the last good value; a failed first load rejects and is retried', async () => {
  const cache = createFeedCache(20);
  await assert.rejects(cache.load('k', async () => { throw new Error('down'); }), /down/);
  assert.equal(await cache.load('k', async () => 'good'), 'good');
  await sleep(30);
  assert.equal(await cache.load('k', async () => { throw new Error('down again'); }), 'good');
  await sleep(5);
  // Still stale, so the next request tries the upstream again.
  let retried = false;
  assert.equal(await cache.load('k', async () => { retried = true; return 'recovered'; }), 'good');
  await sleep(5);
  assert.equal(retried, true);
  assert.equal(await cache.load('k', async () => 'unused'), 'recovered');
});

test('a value that is far too old is not served: the caller waits for a real answer', async () => {
  const cache = createFeedCache(5);
  await cache.load('k', async () => 'ancient');
  await sleep(60); // > 8 x TTL
  assert.equal(await cache.load('k', async () => 'current'), 'current');
  await sleep(60);
  await assert.rejects(cache.load('k', async () => { throw new Error('down'); }), /down/);
});

test('invalidate drops values, and a fetch started before it cannot write a stale result back', async () => {
  const cache = createFeedCache(60000);
  const gate = deferred();
  const early = cache.load('k', () => gate.promise);
  cache.invalidate();
  gate.resolve('from-old-settings');
  assert.equal(await early, 'from-old-settings');
  let calls = 0;
  assert.equal(await cache.load('k', async () => { calls += 1; return 'from-new-settings'; }), 'from-new-settings');
  assert.equal(calls, 1);
  cache.invalidate('k');
  assert.equal(cache.size(), 0);
});

test('invalidating one key leaves another key\'s in-flight fetch fully working', async () => {
  const cache = createFeedCache(60000);
  const gate = deferred();
  const pending = cache.load('b', () => gate.promise);
  cache.invalidate('a');
  gate.resolve('b1');
  assert.equal(await pending, 'b1');
  let calls = 0;
  assert.equal(await cache.load('b', async () => { calls += 1; return 'b2'; }), 'b1');
  assert.equal(calls, 0, 'the completed fetch was stored, so no reload is needed');

  // Same, but the in-flight fetch fails: the key must recover on the next request.
  const fail = deferred();
  const failing = cache.load('c', () => fail.promise);
  cache.invalidate('a');
  fail.reject(new Error('down'));
  await assert.rejects(failing, /down/);
  assert.equal(await cache.load('c', async () => 'c-ok'), 'c-ok');
});
