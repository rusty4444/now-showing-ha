// Bundled Lovelace cards (3.0): manifest integrity, file install/removal,
// dashboard-resource planning, and the Home Assistant WebSocket round trip
// against a real loopback WebSocket server.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { WebSocketServer } from 'ws';

import {
  loadCardManifest, copyCards, removeCards, planResources, syncResources, syncLovelaceCards, syncLovelaceCardsWithRetry,
} from '../src/lovelaceCards.js';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/server.js';
import { createOverlayStore } from '../src/overlayStore.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const WWW = join(__dirname, '..', '..', 'www');
const CARDS = loadCardManifest(WWW);
const quiet = { log() {}, warn() {} };

function tmp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'showtime-cards-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// Minimal Home Assistant WebSocket: auth + lovelace/resources CRUD.
function fakeHa(t, { resources = [], admin = true, token = 'tok' } = {}) {
  const state = { resources: resources.map(r => ({ ...r })), nextId: 100, log: [] };
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1', path: '/api/websocket' });
  t.after(() => wss.close());
  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'auth_required' }));
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'auth') {
        ws.send(JSON.stringify(msg.access_token === token ? { type: 'auth_ok' } : { type: 'auth_invalid', message: 'Invalid access token' }));
        return;
      }
      state.log.push(msg.type);
      const ok = (result) => ws.send(JSON.stringify({ id: msg.id, type: 'result', success: true, result }));
      const fail = (code, message) => ws.send(JSON.stringify({ id: msg.id, type: 'result', success: false, error: { code, message } }));
      if (msg.type === 'lovelace/resources') return ok(state.resources);
      if (!admin) return fail('unauthorized', 'Unauthorized');
      if (msg.type === 'lovelace/resources/create') {
        const r = { id: String(state.nextId++), type: msg.res_type, url: msg.url };
        state.resources.push(r);
        return ok(r);
      }
      if (msg.type === 'lovelace/resources/update') {
        const r = state.resources.find(x => x.id === msg.resource_id);
        if (!r) return fail('not_found', 'Resource not found');
        r.type = msg.res_type; r.url = msg.url;
        return ok(r);
      }
      if (msg.type === 'lovelace/resources/delete') {
        state.resources = state.resources.filter(x => x.id !== msg.resource_id);
        return ok(null);
      }
      return fail('unknown_command', 'Unknown command');
    });
  });
  return new Promise(resolve => wss.on('listening', () => resolve({ state, haUrl: `http://127.0.0.1:${wss.address().port}` })));
}

test('manifest matches the bundled files byte for byte', () => {
  assert.deepEqual(CARDS.map(c => c.file), ['coming-soon-card.js', 'recently-added-media-card.js']);
  for (const card of CARDS) {
    const bytes = readFileSync(join(WWW, 'cards', card.file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), card.sha256, card.file);
    assert.match(card.version, /^\d+\.\d+\.\d+$/);
    // Each file really defines the element its manifest entry promises.
    assert.ok(bytes.toString('utf8').includes(`customElements.define('${card.type.replace('custom:', '')}'`), card.type);
  }
});

test('copyCards installs into config/www/showtime and is idempotent; removeCards undoes exactly that', (t) => {
  const haConfigDir = tmp(t);
  const first = copyCards({ staticDir: WWW, haConfigDir, cards: CARDS });
  assert.equal(first.createdWww, true);
  assert.deepEqual(first.copied, CARDS.map(c => c.file));
  const target = join(haConfigDir, 'www', 'showtime');
  for (const card of CARDS) {
    assert.deepEqual(readFileSync(join(target, card.file)), readFileSync(join(WWW, 'cards', card.file)));
  }
  const second = copyCards({ staticDir: WWW, haConfigDir, cards: CARDS });
  assert.equal(second.createdWww, false);

  // A user's own file in our folder survives removal, and so does the folder.
  writeFileSync(join(target, 'mine.js'), '// mine');
  const { removed } = removeCards({ haConfigDir, cards: CARDS });
  assert.deepEqual(removed, CARDS.map(c => c.file));
  assert.deepEqual(readdirSync(target), ['mine.js']);
});

test('removeCards never touches a folder it did not create', (t) => {
  const haConfigDir = tmp(t);
  const target = join(haConfigDir, 'www', 'showtime');
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, 'coming-soon-card.js'), '// not ours');
  assert.deepEqual(removeCards({ haConfigDir, cards: CARDS }), { removed: [] });
  assert.ok(existsSync(join(target, 'coming-soon-card.js')));
});

test('removeCards deletes the folder when it ends up empty', (t) => {
  const haConfigDir = tmp(t);
  copyCards({ staticDir: WWW, haConfigDir, cards: CARDS });
  removeCards({ haConfigDir, cards: CARDS });
  assert.equal(existsSync(join(haConfigDir, 'www', 'showtime')), false);
  assert.ok(existsSync(join(haConfigDir, 'www')), 'config/www itself must stay');
});

test('planResources: register, skip a HACS copy, update a stale version, dedupe, remove', () => {
  const cs = CARDS[0];
  const ra = CARDS[1];
  const url = (c, v = c.version) => `/local/showtime/${c.file}?v=${v}`;

  const fresh = planResources({ existing: [{ id: '1', type: 'module', url: '/hacsfiles/other/other.js' }], cards: CARDS, enable: true });
  assert.deepEqual(fresh.commands, [
    { type: 'lovelace/resources/create', res_type: 'module', url: url(cs) },
    { type: 'lovelace/resources/create', res_type: 'module', url: url(ra) },
  ]);

  const hacs = planResources({
    existing: [
      { id: '1', type: 'module', url: `/hacsfiles/coming-soon-card/${cs.file}?hacstag=123` },
      { id: '2', type: 'module', url: url(cs) }, // ours, registered before HACS was installed
    ],
    cards: CARDS,
    enable: true,
  });
  assert.deepEqual(hacs.commands, [
    { type: 'lovelace/resources/delete', resource_id: '2' },
    { type: 'lovelace/resources/create', res_type: 'module', url: url(ra) },
  ]);
  assert.equal(hacs.outcome[0].action, 'skipped');
  assert.match(hacs.outcome[0].reason, /hacsfiles/);

  const stale = planResources({
    existing: [
      { id: '5', type: 'module', url: url(cs, '1.0.0') },
      { id: '6', type: 'module', url: url(cs, '0.9.0') },
      { id: '7', type: 'module', url: url(ra) },
    ],
    cards: CARDS,
    enable: true,
  });
  assert.deepEqual(stale.commands, [
    { type: 'lovelace/resources/delete', resource_id: '6' },
    { type: 'lovelace/resources/update', resource_id: '5', res_type: 'module', url: url(cs) },
  ]);
  assert.deepEqual(stale.outcome.map(o => o.action), ['updated', 'unchanged']);

  const off = planResources({
    existing: [
      { id: '5', type: 'module', url: url(cs) },
      { id: '8', type: 'module', url: `/local/${ra.file}` }, // the user's own copy
    ],
    cards: CARDS,
    enable: false,
  });
  assert.deepEqual(off.commands, [{ type: 'lovelace/resources/delete', resource_id: '5' }]);
});

test('syncResources registers over a real WebSocket, then a second run changes nothing', async (t) => {
  const { state, haUrl } = await fakeHa(t, { resources: [{ id: '1', type: 'module', url: '/hacsfiles/x/x.js' }] });
  const first = await syncResources({ haUrl, haToken: 'tok', cards: CARDS, enable: true });
  assert.deepEqual(first.map(o => o.action), ['registered', 'registered']);
  assert.deepEqual(state.resources.map(r => r.url), [
    '/hacsfiles/x/x.js',
    `/local/showtime/${CARDS[0].file}?v=${CARDS[0].version}`,
    `/local/showtime/${CARDS[1].file}?v=${CARDS[1].version}`,
  ]);
  state.log.length = 0;
  const second = await syncResources({ haUrl, haToken: 'tok', cards: CARDS, enable: true });
  assert.deepEqual(second.map(o => o.action), ['unchanged', 'unchanged']);
  assert.deepEqual(state.log, ['lovelace/resources']);

  const off = await syncResources({ haUrl, haToken: 'tok', cards: CARDS, enable: false });
  assert.deepEqual(off.map(o => o.action), ['removed', 'removed']);
  assert.deepEqual(state.resources.map(r => r.url), ['/hacsfiles/x/x.js']);
});

test('syncResources surfaces a rejected token and a refused command', async (t) => {
  const { haUrl } = await fakeHa(t);
  await assert.rejects(syncResources({ haUrl, haToken: 'wrong', cards: CARDS, enable: true }), /rejected the token/);
  const readOnly = await fakeHa(t, { admin: false });
  await assert.rejects(syncResources({ haUrl: readOnly.haUrl, haToken: 'tok', cards: CARDS, enable: true }), /Unauthorized/);
  await assert.rejects(syncResources({ haUrl: 'http://127.0.0.1:9', haToken: 'tok', cards: CARDS, enable: true }));
});

test('syncLovelaceCards: full install then full removal, and it never throws', async (t) => {
  const haConfigDir = tmp(t);
  const { state, haUrl } = await fakeHa(t);
  const base = { staticDir: WWW, haUrl, haToken: 'tok' };

  // Off and never installed: touches nothing, opens no connection.
  assert.deepEqual(await syncLovelaceCards({ config: { ...base, lovelaceCards: { enabled: false, haConfigDir } }, logger: quiet }), { status: 'disabled' });
  assert.equal(existsSync(join(haConfigDir, 'www')), false);
  assert.deepEqual(state.log, []);

  const on = await syncLovelaceCards({ config: { ...base, lovelaceCards: { enabled: true, haConfigDir } }, logger: quiet });
  assert.equal(on.status, 'ok');
  assert.equal(on.createdWww, true);
  assert.equal(state.resources.length, 2);
  assert.ok(existsSync(join(haConfigDir, 'www', 'showtime', 'coming-soon-card.js')));

  const off = await syncLovelaceCards({ config: { ...base, lovelaceCards: { enabled: false, haConfigDir } }, logger: quiet });
  assert.equal(off.status, 'removed');
  assert.equal(state.resources.length, 0);
  assert.equal(existsSync(join(haConfigDir, 'www', 'showtime')), false);

  // Home Assistant unreachable: files are still copied, the error is reported, nothing throws.
  const down = await syncLovelaceCards({ config: { staticDir: WWW, haUrl: 'http://127.0.0.1:9', haToken: 'tok', lovelaceCards: { enabled: true, haConfigDir } }, logger: quiet });
  assert.equal(down.status, 'copied_only');
  // No config folder (Docker): reported, not fatal.
  assert.deepEqual(await syncLovelaceCards({ config: { ...base, lovelaceCards: { enabled: true, haConfigDir: '' } }, logger: quiet }), { status: 'no_config_dir' });
  assert.deepEqual(await syncLovelaceCards({ config: { ...base, staticDir: tmp(t), lovelaceCards: { enabled: true, haConfigDir } }, logger: quiet }), { status: 'no_cards' });
  assert.equal((await syncLovelaceCards()).status, 'no_cards');
});

test('YAML-mode dashboards: registration is refused, files are still installed, and switching off still removes them', async (t) => {
  const haConfigDir = tmp(t);
  const { haUrl } = await fakeHa(t, { admin: false });
  const base = { staticDir: WWW, haUrl, haToken: 'tok' };
  const warnings = [];
  const logger = { log() {}, warn: (m) => warnings.push(m) };
  // A refusal is final: no retry even when retries are available.
  const on = await syncLovelaceCards({ config: { ...base, lovelaceCards: { enabled: true, haConfigDir } }, logger, retriesExhausted: false });
  assert.equal(on.status, 'copied_only');
  assert.ok(warnings.some(w => /YAML resource mode/.test(w)));
  assert.ok(existsSync(join(haConfigDir, 'www', 'showtime', 'coming-soon-card.js')));

  const off = await syncLovelaceCards({ config: { ...base, lovelaceCards: { enabled: false, haConfigDir } }, logger, retriesExhausted: false });
  assert.equal(off.status, 'removed');
  assert.equal(existsSync(join(haConfigDir, 'www', 'showtime')), false);
});

test('Home Assistant not up yet: retried, and removal never deletes files while resources may still point at them', async (t) => {
  const haConfigDir = tmp(t);
  const dead = { staticDir: WWW, haUrl: 'http://127.0.0.1:9', haToken: 'tok' };
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };

  // Enabling while HA is down for good: files copied, three retries, then the YAML hint.
  const on = await syncLovelaceCardsWithRetry({ config: { ...dead, lovelaceCards: { enabled: true, haConfigDir } }, logger: quiet, delaysMs: [1, 2, 3], sleep });
  assert.equal(on.status, 'copied_only');
  assert.deepEqual(sleeps, [1, 2, 3]);

  // Disabling while HA is down for good: nothing is deleted, so a later start can finish cleanly.
  sleeps.length = 0;
  const off = await syncLovelaceCardsWithRetry({ config: { ...dead, lovelaceCards: { enabled: false, haConfigDir } }, logger: quiet, delaysMs: [1, 2], sleep });
  assert.equal(off.status, 'error');
  assert.deepEqual(sleeps, [1, 2]);
  assert.ok(existsSync(join(haConfigDir, 'www', 'showtime', '.managed-by-showtime')));
  assert.ok(existsSync(join(haConfigDir, 'www', 'showtime', 'coming-soon-card.js')));

  // HA comes up between attempts: the retry registers the resources.
  const { state, haUrl } = await fakeHa(t);
  const cfg = { staticDir: WWW, haUrl: 'http://127.0.0.1:9', haToken: 'tok', lovelaceCards: { enabled: true, haConfigDir } };
  const late = await syncLovelaceCardsWithRetry({ config: cfg, logger: quiet, delaysMs: [1, 1], sleep: async () => { cfg.haUrl = haUrl; } });
  assert.equal(late.status, 'ok');
  assert.equal(state.resources.length, 2);
});

test('config: lovelace cards are off by default; add-on mode mounts HA config at /homeassistant', () => {
  const addon = loadConfig({ SUPERVISOR_TOKEN: 'x' }).config.lovelaceCards;
  assert.deepEqual(addon, { enabled: false, haConfigDir: '/homeassistant' });
  const standalone = loadConfig({ HA_URL: 'http://ha:8123', HA_TOKEN: 't', LOVELACE_CARDS: 'true' }).config.lovelaceCards;
  assert.deepEqual(standalone, { enabled: true, haConfigDir: '' });
  assert.equal(loadConfig({ SUPERVISOR_TOKEN: 'x', HA_CONFIG_DIR: '/config' }).config.lovelaceCards.haConfigDir, '/config');
});

test('the server serves the cards at /cards with CORS so another origin can import them', async (t) => {
  const dir = tmp(t);
  const cfg = {
    mode: 'standalone', port: 0, haUrl: 'http://ha', haToken: 'tok', plexUrl: '', plexToken: '',
    proxySecret: 'sekret', allowedOrigins: [], stateTtl: 3000, mediaInfoTtl: 600000, comingSoonTtl: 900000, tmdbTtl: 21600000,
    displayMode: 'now_showing', backend: 'plex', comingSoon: {}, recentlyAdded: {}, visual: {}, staticDir: WWW,
  };
  const app = createApp({ config: cfg, haClient: { getStates: async () => [] }, overlayStore: createOverlayStore(join(dir, 'o.json')), baseConfig: JSON.parse(JSON.stringify(cfg)) });
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const card of CARDS) {
    // No proxy secret needed: the cards are public files, not API.
    const resp = await fetch(`${base}/cards/${card.file}`);
    assert.equal(resp.status, 200);
    assert.equal(resp.headers.get('access-control-allow-origin'), '*');
    assert.match(resp.headers.get('content-type'), /javascript/);
    assert.equal(createHash('sha256').update(Buffer.from(await resp.arrayBuffer())).digest('hex'), card.sha256);
  }
  assert.equal((await fetch(`${base}/cards/cards.json`)).status, 200);
  assert.equal((await fetch(`${base}/cards/nope.js`)).status, 404);
});
