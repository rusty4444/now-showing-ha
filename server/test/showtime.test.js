// Showtime 3.0 (#134): /api/recently-added, the mixed /api/showtime feed,
// the new display modes and the Recently Added setup fields.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createApp } from '../src/server.js';
import { createOverlayStore, applyOverlay } from '../src/overlayStore.js';
import { loadConfig } from '../src/config.js';
import { mixSections } from '../src/routes/showtime.js';
import { sanitizeOverlayInput, mergeOverlay } from '../src/routes/setup.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const realFetch = globalThis.fetch;
const DAY = 86400000;
const iso = (days) => new Date(Date.now() + days * DAY).toISOString();

function config(overrides = {}) {
  return {
    mode: 'addon',
    port: 0,
    haUrl: 'http://supervisor/core',
    haToken: 'tok',
    plexUrl: '',
    plexToken: '',
    plexUsername: '',
    plexPlayer: '',
    landscape: false,
    proxySecret: '',
    allowedOrigins: [],
    stateTtl: 3000,
    mediaInfoTtl: 600000,
    comingSoonTtl: 900000,
    tmdbTtl: 21600000,
    displayMode: 'showtime',
    backend: 'plex',
    player: '',
    comingSoon: {
      title: 'Coming Soon',
      radarrUrl: 'http://radarr.lan:7878',
      radarrApiKey: 'rk',
      sonarrUrl: 'http://sonarr.lan:8989',
      sonarrApiKey: 'sk',
      moviesCount: 5,
      showsCount: 5,
      cycleInterval: 8,
      daysOffset: 0,
      lookaheadDays: 90,
      imageType: 'poster',
      tmdb: { apiKey: '', region: 'AU' },
    },
    recentlyAdded: { title: 'Recently Added', source: 'auto', moviesCount: 5, showsCount: 5, maxAgeDays: 30 },
    visual: {},
    staticDir: join(__dirname, '..', 'fixtures'),
    ...overrides,
  };
}

// Stub the upstream services; requests to the app under test pass through.
function stubUpstreams(t, { radarrHistoryStatus = 200, calls = [] } = {}) {
  const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  globalThis.fetch = async (url, options) => {
    const u = String(url);
    if (u.startsWith('http://127.0.0.1')) return realFetch(url, options);
    calls.push(u);
    if (u.includes('radarr') && u.includes('/history')) {
      return json({ records: [
        { movieId: 1, eventType: 'downloadFolderImported', date: iso(-1), movie: { id: 1, title: 'New Film', year: 2026, hasFile: true, images: [{ coverType: 'poster', remoteUrl: 'https://img/new-film.jpg' }] } },
      ] }, radarrHistoryStatus);
    }
    if (u.includes('sonarr') && u.includes('/history')) {
      return json({ records: [
        { seriesId: 5, episodeId: 50, eventType: 'downloadFolderImported', date: iso(-2) },
      ] });
    }
    if (u.includes('sonarr') && u.endsWith('/series/5')) return json({ id: 5, title: 'New Show' });
    if (u.includes('sonarr') && u.endsWith('/episode/50')) return json({ id: 50, seasonNumber: 1, episodeNumber: 2, title: 'Two' });
    if (u.includes('radarr') && u.includes('/calendar')) {
      return json([{ id: 9, title: 'Next Film', year: 2027, digitalRelease: iso(10), hasFile: false }]);
    }
    if (u.includes('sonarr') && u.includes('/calendar')) {
      return json([{ seriesId: 7, seasonNumber: 2, episodeNumber: 1, title: 'Back', airDate: iso(3).slice(0, 10), airDateUtc: iso(3), hasFile: false, series: { id: 7, title: 'Next Show' } }]);
    }
    return json({}, 404);
  };
  t.after(() => { globalThis.fetch = realFetch; });
  return calls;
}

function startApp(t, cfg = config(), appOptions = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'showtime-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const overlayStore = createOverlayStore(join(dir, 'overlay.json'));
  const app = createApp({
    config: cfg,
    haClient: { getStates: async () => [] },
    overlayStore,
    baseConfig: JSON.parse(JSON.stringify(cfg)),
    ...appOptions,
  });
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      t.after(() => server.close());
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });
}

const post = (url, body) => realFetch(url, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

test('GET /api/recently-added returns the newest arrivals and caches the upstream call', async (t) => {
  const calls = stubUpstreams(t);
  const url = await startApp(t);
  const first = await realFetch(`${url}/api/recently-added`);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  const body = await first.json();
  assert.equal(body.title, 'Recently Added');
  assert.equal(body.source, 'arr');
  assert.deepEqual(body.items.map(i => i.title), ['New Show', 'New Film']);
  const upstreamCalls = calls.length;
  await realFetch(`${url}/api/recently-added`);
  assert.equal(calls.length, upstreamCalls, 'second request must be served from cache');
});

test('GET /api/recently-added: 503 without a source, 502 when the source fails', async (t) => {
  stubUpstreams(t, { radarrHistoryStatus: 500 });
  const none = await startApp(t, config({ comingSoon: { title: 'Coming Soon' } }));
  const r1 = await realFetch(`${none}/api/recently-added`);
  assert.equal(r1.status, 503);
  assert.equal((await r1.json()).error, 'recently_added_not_configured');

  const broken = await startApp(t);
  const r2 = await realFetch(`${broken}/api/recently-added`);
  assert.equal(r2.status, 502);
  const body = await r2.json();
  assert.equal(body.error, 'recently_added_unreachable');
  assert.equal(body.status, 500);
});

test('GET /api/showtime mixes Recently Added and Coming Soon, Recently Added first', async (t) => {
  stubUpstreams(t);
  const url = await startApp(t, config({
    comingSoon: { ...config().comingSoon, title: 'Up Next' },
    recentlyAdded: { ...config().recentlyAdded, title: 'Just In' },
  }));
  const resp = await realFetch(`${url}/api/showtime`);
  assert.equal(resp.status, 200);
  const body = await resp.json();
  assert.deepEqual(body.titles, { recently_added: 'Just In', coming_soon: 'Up Next' });
  assert.deepEqual(body.sections, {
    recently_added: { status: 'ok', count: 2 },
    coming_soon: { status: 'ok', count: 2 },
  });
  assert.deepEqual(body.items.map(i => `${i.section}:${i.title}`), [
    'recently_added:New Show', 'coming_soon:Next Film',
    'recently_added:New Film', 'coming_soon:Next Show',
  ]);
  assert.equal(body.cycleInterval, 8);
  assert.equal(body.imageType, 'poster');
});

test('GET /api/showtime keeps the healthy section when the other source is down', async (t) => {
  stubUpstreams(t, { radarrHistoryStatus: 500 });
  const url = await startApp(t);
  const resp = await realFetch(`${url}/api/showtime`);
  assert.equal(resp.status, 200);
  const body = await resp.json();
  assert.equal(body.sections.recently_added.status, 'unreachable');
  assert.match(body.sections.recently_added.message, /Radarr history returned 500/);
  assert.deepEqual(body.sections.coming_soon, { status: 'ok', count: 2 });
  assert.deepEqual(body.items.map(i => i.title), ['Next Film', 'Next Show']);
});

test('GET /api/showtime does not wait for a slow section: it answers with the other and fills in later', async (t) => {
  stubUpstreams(t);
  const inner = globalThis.fetch;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  globalThis.fetch = async (url, options) => {
    if (String(url).includes('sonarr') && String(url).includes('/history')) await gate;
    return inner(url, options);
  };
  const url = await startApp(t, config(), { sectionDeadlineMs: 60 });
  const started = Date.now();
  const first = await realFetch(`${url}/api/showtime`).then(r => r.json());
  assert.ok(Date.now() - started < 1500, 'must not block on the slow section');
  assert.deepEqual(first.sections.recently_added, { status: 'loading', count: 0 });
  assert.deepEqual(first.items.map(i => i.title), ['Next Film', 'Next Show']);

  release();
  await new Promise(r => setTimeout(r, 80));
  const second = await realFetch(`${url}/api/showtime`).then(r => r.json());
  assert.deepEqual(second.sections.recently_added, { status: 'ok', count: 2 });
  assert.equal(second.items.length, 4);
});

test('GET /api/showtime is 503 only when neither section has a source', async (t) => {
  stubUpstreams(t);
  const url = await startApp(t, config({ comingSoon: { title: 'Coming Soon' } }));
  const resp = await realFetch(`${url}/api/showtime`);
  assert.equal(resp.status, 503);
  assert.equal((await resp.json()).error, 'showtime_not_configured');
});

test('saving Recently Added settings persists them and refreshes the feed at once', async (t) => {
  stubUpstreams(t);
  const url = await startApp(t);
  const before = await realFetch(`${url}/api/showtime`).then(r => r.json());
  assert.equal(before.sections.recently_added.count, 2);

  const save = await post(`${url}/api/setup`, {
    displayMode: 'recently_added',
    recentlyAdded: { title: 'Fresh', source: 'arr', moviesCount: 0, showsCount: 3, maxAgeDays: 7 },
  });
  assert.equal(save.status, 200);
  const view = await save.json();
  assert.equal(view.displayMode, 'recently_added');
  assert.deepEqual(view.recentlyAdded, {
    title: 'Fresh', source: 'arr', enabled: true, moviesCount: 0, showsCount: 3, maxAgeDays: 7,
  });

  // No 15-minute wait for the cache to expire.
  const after = await realFetch(`${url}/api/recently-added`).then(r => r.json());
  assert.equal(after.title, 'Fresh');
  assert.deepEqual(after.items.map(i => i.title), ['New Show']);

  const cfg = await realFetch(`${url}/api/config`).then(r => r.json());
  assert.equal(cfg.recentlyAdded.title, 'Fresh');

  const reset = await post(`${url}/api/setup/reset`, {});
  assert.equal((await reset.json()).recentlyAdded.title, 'Recently Added');
});

test('setup rejects bad Recently Added values and unknown display modes', async (t) => {
  stubUpstreams(t);
  const url = await startApp(t);
  const bad = await post(`${url}/api/setup`, { recentlyAdded: { source: 'netflix', moviesCount: 'lots' } });
  assert.equal(bad.status, 400);
  assert.deepEqual((await bad.json()).details, ['recentlyAdded_source_invalid', 'recentlyAdded_moviesCount_invalid']);
  assert.equal((await post(`${url}/api/setup`, { displayMode: 'lobby' })).status, 400);
  for (const mode of ['showtime', 'recently_added', 'coming_soon', 'now_showing']) {
    assert.equal((await post(`${url}/api/setup`, { displayMode: mode })).status, 200, mode);
  }
});

test('sanitize / merge / applyOverlay handle recentlyAdded without touching the base', () => {
  const { overlay, errors } = sanitizeOverlayInput({
    recentlyAdded: { title: ' Fresh ', moviesCount: 99, maxAgeDays: 0, bogus: 1 },
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(overlay.recentlyAdded, { title: 'Fresh', moviesCount: 50, maxAgeDays: 1 });

  const merged = mergeOverlay({ recentlyAdded: { title: 'Old', showsCount: 2 } }, { recentlyAdded: { title: '', moviesCount: 4 } });
  assert.deepEqual(merged.recentlyAdded, { showsCount: 2, moviesCount: 4 });

  const base = config();
  const out = applyOverlay(base, { recentlyAdded: { title: 'Fresh', maxAgeDays: 7, source: '' } });
  assert.equal(out.recentlyAdded.title, 'Fresh');
  assert.equal(out.recentlyAdded.maxAgeDays, 7);
  assert.equal(out.recentlyAdded.source, 'auto');
  assert.equal(base.recentlyAdded.title, 'Recently Added');
});

test('config: new display modes, Recently Added env parsing and validation', () => {
  const showtime = loadConfig({ SUPERVISOR_TOKEN: 'x', DISPLAY_MODE: 'showtime' });
  assert.equal(showtime.config.displayMode, 'showtime');
  // Showtime needs no source: with none it behaves like now_showing.
  assert.deepEqual(showtime.errors, []);
  assert.deepEqual(showtime.config.recentlyAdded, {
    title: 'Recently Added', source: 'auto', moviesCount: 5, showsCount: 5, maxAgeDays: 30,
  });

  const missing = loadConfig({ SUPERVISOR_TOKEN: 'x', DISPLAY_MODE: 'recently_added' });
  assert.ok(missing.errors.some(e => e.includes('Recently Added source')));

  const viaPlex = loadConfig({ SUPERVISOR_TOKEN: 'x', DISPLAY_MODE: 'recently_added', PLEX_URL: 'http://plex:32400', PLEX_TOKEN: 't' });
  assert.deepEqual(viaPlex.errors, []);

  const strict = loadConfig({
    SUPERVISOR_TOKEN: 'x', DISPLAY_MODE: 'recently_added', PLEX_URL: 'http://plex:32400', PLEX_TOKEN: 't',
    RECENTLY_ADDED_SOURCE: 'arr',
  });
  assert.ok(strict.errors.some(e => e.includes('Recently Added source')));

  const tuned = loadConfig({
    SUPERVISOR_TOKEN: 'x', RADARR_URL: 'http://r:7878', RADARR_API_KEY: 'k', DISPLAY_MODE: 'recently_added',
    RECENTLY_ADDED_TITLE: 'Just In', RECENTLY_ADDED_SOURCE: 'bogus', RECENTLY_ADDED_MOVIES_COUNT: '500',
    RECENTLY_ADDED_SHOWS_COUNT: '0', RECENTLY_ADDED_MAX_AGE_DAYS: '7',
  });
  assert.deepEqual(tuned.errors, []);
  assert.deepEqual(tuned.config.recentlyAdded, {
    title: 'Just In', source: 'auto', moviesCount: 50, showsCount: 0, maxAgeDays: 7,
  });

  // Existing installs are untouched.
  assert.equal(loadConfig({ SUPERVISOR_TOKEN: 'x' }).config.displayMode, 'now_showing');
});

test('no feed puts a Radarr or Sonarr API key in front of the browser', async (t) => {
  stubUpstreams(t);
  const url = await startApp(t);
  for (const path of ['/api/showtime', '/api/coming-soon', '/api/recently-added']) {
    const text = await realFetch(`${url}${path}`).then(r => r.text());
    assert.ok(!/apikey/i.test(text), `${path} mentions apikey`);
    assert.ok(!/"[^"]*[?&=](rk|sk)"/.test(text), `${path} carries a key`);
  }
  const soon = await realFetch(`${url}/api/coming-soon`).then(r => r.json());
  assert.equal(soon.items[0].localPosterUrl, '/api/arr-art?service=radarr&id=9&type=poster');
});

test('GET /api/arr-art proxies a cover with the key in a header, and validates every part of the request', async (t) => {
  const calls = stubUpstreams(t);
  const inner = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (u, options = {}) => {
    if (String(u).includes('/MediaCover/')) {
      seen.push({ url: String(u), key: options.headers?.['X-Api-Key'] });
      if (String(u).includes('/404/')) return { ok: false, status: 404, headers: new Map() };
      return { ok: true, status: 200, headers: new Map([['content-type', 'image/jpeg']]), arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    }
    return inner(u, options);
  };
  const url = await startApp(t);
  const ok = await realFetch(`${url}/api/arr-art?service=sonarr&id=7&type=fanart`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await ok.arrayBuffer())], [1, 2, 3]);
  assert.deepEqual(seen, [{ url: 'http://sonarr.lan:8989/api/v3/MediaCover/7/fanart.jpg', key: 'sk' }]);

  assert.equal((await realFetch(`${url}/api/arr-art?service=radarr&id=404&type=poster`)).status, 404);
  for (const bad of [
    'service=plex&id=1&type=poster',
    'service=radarr&id=1&type=banner',
    'service=radarr&id=../../system/status&type=poster',
    'service=radarr&id=1%2F..%2F2&type=poster',
    'service=radarr&id=&type=poster',
    'service=radarr&id=1&type=poster/../../../config',
  ]) {
    assert.equal((await realFetch(`${url}/api/arr-art?${bad}`)).status, 400, bad);
  }
  assert.equal(seen.length, 2, 'rejected requests never reach Radarr/Sonarr');
  assert.ok(calls.length >= 0);

  const none = await startApp(t, config({ comingSoon: { title: 'Coming Soon' } }));
  assert.equal((await realFetch(`${none}/api/arr-art?service=radarr&id=1&type=poster`)).status, 503);
});

test('mixSections alternates and keeps the longer tail', () => {
  assert.deepEqual(mixSections(['a1', 'a2', 'a3'], ['b1']), ['a1', 'b1', 'a2', 'a3']);
  assert.deepEqual(mixSections([], ['b1', 'b2']), ['b1', 'b2']);
  assert.deepEqual(mixSections(), []);
});

test('/showtime serves the kiosk page', async (t) => {
  const url = await startApp(t, config({ staticDir: join(__dirname, '..', '..', 'www') }));
  const page = await realFetch(`${url}/showtime`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  const direct = await realFetch(`${url}/now_showing.html`);
  assert.equal(await page.text(), await direct.text());
});
