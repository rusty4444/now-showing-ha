import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  fetchRecentlyAddedItems, formatAddedAgo, hasRecentlyAddedSource, resolveRecentlyAddedSource,
} from '../src/recentlyAdded.js';

const NOW = new Date('2026-12-16T10:00:00');
const daysAgo = (n, h = 0) => new Date(NOW.getTime() - n * 86400000 - h * 3600000).toISOString();

function response(body, ok = true, status = 200) {
  return { ok, status, json: async () => body };
}

function arrConfig(overrides = {}) {
  return {
    plexUrl: '',
    plexToken: '',
    comingSoon: {
      radarrUrl: 'http://radarr.lan:7878/',
      radarrApiKey: 'rkey',
      sonarrUrl: 'http://sonarr.lan:8989',
      sonarrApiKey: 'skey',
    },
    recentlyAdded: { source: 'auto', moviesCount: 5, showsCount: 5, maxAgeDays: 30, ...overrides },
  };
}

const IMPORTED = 'downloadFolderImported';

const radarrHistory = {
  records: [
    { movieId: 1, eventType: IMPORTED, date: daysAgo(0, 2), movie: { id: 1, title: 'Fresh Film', year: 2026, hasFile: true, genres: ['Drama', 'Thriller'], certification: 'M', runtime: 112, overview: 'New.', images: [{ coverType: 'poster', remoteUrl: 'https://img/fresh.jpg' }, { coverType: 'fanart', remoteUrl: 'https://img/fresh-fan.jpg' }] } },
    // Grabs, renames and library scans are not arrivals.
    { movieId: 7, eventType: 'grabbed', date: daysAgo(0, 3), movie: { id: 7, title: 'Only Grabbed', hasFile: false } },
    { movieId: 8, eventType: 'movieFolderImported', date: daysAgo(0, 4), movie: { id: 8, title: 'Library Scan', hasFile: true } },
    { movieId: 2, eventType: IMPORTED, date: daysAgo(3), movie: { id: 2, title: 'Three Days', year: 2025, hasFile: true, images: [] } },
    // Older duplicate import of movie 1 (quality upgrade) is ignored.
    { movieId: 1, eventType: IMPORTED, date: daysAgo(5), movie: { id: 1, title: 'Fresh Film', hasFile: true } },
    // File deleted since import.
    { movieId: 3, eventType: IMPORTED, date: daysAgo(1), movie: { id: 3, title: 'Deleted', hasFile: false } },
    // Outside the 30-day window.
    { movieId: 4, eventType: IMPORTED, date: daysAgo(45), movie: { id: 4, title: 'Too Old', hasFile: true } },
  ].sort((x, y) => new Date(y.date) - new Date(x.date)),
};

// Sonarr history is fetched "light": ids and dates only.
const sonarrHistory = {
  records: [
    { seriesId: 10, episodeId: 100, eventType: IMPORTED, date: daysAgo(1), sourceTitle: 'Solo.Show.S02E03' },
    { seriesId: 13, episodeId: 130, eventType: 'grabbed', date: daysAgo(1, 1) },
    { seriesId: 11, episodeId: 110, eventType: IMPORTED, date: daysAgo(2) },
    { seriesId: 11, episodeId: 109, eventType: IMPORTED, date: daysAgo(2, 1) },
    // Same episode imported twice counts once.
    { seriesId: 11, episodeId: 109, eventType: IMPORTED, date: daysAgo(2, 2) },
    { seriesId: 14, episodeId: 140, eventType: 'seriesFolderImported', date: daysAgo(3) },
    { seriesId: 12, episodeId: 120, eventType: IMPORTED, date: daysAgo(60) },
  ],
};
const sonarrSeries = {
  10: { id: 10, title: 'Solo Show', year: 2024, overview: 'Series overview.', images: [{ coverType: 'poster', remoteUrl: 'https://img/solo.jpg' }] },
  11: { id: 11, title: 'Binge Drop', overview: 'Whole season.', images: [{ coverType: 'poster', remoteUrl: 'https://img/binge.jpg' }] },
};
const sonarrEpisodes = {
  100: { id: 100, seasonNumber: 2, episodeNumber: 3, title: 'The One', overview: 'Episode overview.' },
};

function arrFetch(calls = []) {
  return async (url, options = {}) => {
    calls.push({ url, headers: options.headers || {} });
    if (url.includes('radarr')) return response(radarrHistory);
    const series = url.match(/sonarr[^/]*\/api\/v3\/series\/(\d+)$/);
    if (series) return sonarrSeries[series[1]] ? response(sonarrSeries[series[1]]) : response({}, false, 404);
    const episode = url.match(/sonarr[^/]*\/api\/v3\/episode\/(\d+)$/);
    if (episode) return sonarrEpisodes[episode[1]] ? response(sonarrEpisodes[episode[1]]) : response({}, false, 404);
    if (url.includes('sonarr') && url.includes('/history')) return response(sonarrHistory);
    throw new Error(`unexpected url ${url}`);
  };
}

test('Radarr/Sonarr history: TV first then movie, deduped, windowed, downloads only, no deleted files', async () => {
  const calls = [];
  const items = await fetchRecentlyAddedItems({ config: arrConfig(), fetchImpl: arrFetch(calls), now: NOW });

  assert.deepEqual(items.map(i => `${i.type}:${i.title}`), [
    'tv:Solo Show', 'movie:Fresh Film', 'tv:Binge Drop', 'movie:Three Days',
  ]);
  assert.ok(items.every(i => i.section === 'recently_added' && i.releaseType === 'added'));

  const radarrCall = calls.find(c => c.url.includes('radarr'));
  assert.equal(radarrCall.url, 'http://radarr.lan:7878/api/v3/history?page=1&pageSize=250&sortKey=date&sortDirection=descending&includeMovie=true');
  assert.equal(radarrCall.headers['X-Api-Key'], 'rkey');
  const sonarrCalls = calls.filter(c => c.url.includes('sonarr')).map(c => c.url.replace('http://sonarr.lan:8989/api/v3/', ''));
  // One light history page (never filtered server-side: that is the slow
  // query on a big Sonarr), then details only for the titles shown.
  assert.deepEqual(sonarrCalls.sort(), [
    'episode/100',
    'history?page=1&pageSize=250&sortKey=date&sortDirection=descending',
    'series/10',
    'series/11',
  ]);
  assert.ok(calls.filter(c => c.url.includes('sonarr')).every(c => c.headers['X-Api-Key'] === 'skey'));
});

test('item details: labels, subtitle, show poster, no API key in any URL', async () => {
  const items = await fetchRecentlyAddedItems({ config: arrConfig(), fetchImpl: arrFetch(), now: NOW });
  const [solo, fresh, binge, three] = items;

  assert.equal(fresh.countdown, 'Added today');
  assert.equal(fresh.subtitle, '2026 / Drama / Thriller');
  assert.equal(fresh.contentRating, 'M');
  assert.equal(fresh.runtimeMinutes, 112);
  assert.equal(fresh.posterUrl, 'https://img/fresh.jpg');
  assert.equal(fresh.fanartUrl, 'https://img/fresh-fan.jpg');
  assert.equal(three.countdown, 'Added 3 days ago');

  assert.equal(solo.subtitle, 'S02E03 / The One');
  assert.equal(solo.countdown, 'Added yesterday');
  assert.equal(solo.overview, 'Episode overview.');
  assert.equal(solo.posterUrl, 'https://img/solo.jpg');
  assert.equal(solo.episodeCount, 1);

  assert.equal(binge.subtitle, '2 new episodes');
  assert.equal(binge.overview, 'Whole season.');
  assert.equal(binge.episodeCount, 2);

  const blob = JSON.stringify(items);
  assert.ok(!blob.includes('rkey') && !blob.includes('skey') && !blob.includes('apikey'));
});

test('a busy library: pages until enough shows are found, then stops; counts past the page cap are a floor', async () => {
  // 3 pages of 250 imports: page 1 is all one show, page 2 mostly a second, page 3 a third.
  const page = (n) => Array.from({ length: 250 }, (_, i) => ({
    seriesId: n === 2 && i >= 200 ? 23 : 20 + n,
    episodeId: n * 1000 + i,
    eventType: IMPORTED,
    date: new Date(NOW.getTime() - (n * 250 + i) * 60000).toISOString(),
  }));
  const pagesAsked = [];
  const fetchImpl = async (url) => {
    const m = url.match(/history\?page=(\d+)/);
    if (m) { pagesAsked.push(Number(m[1])); return response({ records: page(Number(m[1])) }); }
    const s = url.match(/series\/(\d+)$/);
    if (s) return response({ id: Number(s[1]), title: `Show ${s[1]}` });
    return response({}, false, 404);
  };
  const cfg = { comingSoon: { sonarrUrl: 'http://sonarr.lan', sonarrApiKey: 'k' }, recentlyAdded: { source: 'arr', moviesCount: 0, showsCount: 1, maxAgeDays: 30 } };
  const one = await fetchRecentlyAddedItems({ config: cfg, fetchImpl, now: NOW });
  // Wanted 1 show: page 2 reveals a second, so the walk stops there.
  assert.deepEqual(pagesAsked, [1, 2]);
  // Later pages were left unread, so the count is a floor.
  assert.deepEqual(one.map(i => `${i.title}|${i.subtitle}`), ['Show 21|250+ new episodes']);

  pagesAsked.length = 0;
  cfg.recentlyAdded.showsCount = 5;
  const many = await fetchRecentlyAddedItems({ config: cfg, fetchImpl, now: NOW });
  assert.deepEqual(pagesAsked, [1, 2, 3], 'never more than three pages');
  assert.deepEqual(many.map(i => `${i.title}|${i.subtitle}`), [
    'Show 21|250+ new episodes', 'Show 22|200+ new episodes', 'Show 23|300+ new episodes',
  ]);
});

test('stopping early because enough shows were found also marks episode counts as a floor', async () => {
  // Page 1: two episodes each of shows 10 and 20, then 246 of show 30. More of show 10 sits on page 2.
  const recs = [];
  const at = (i) => new Date(NOW.getTime() - i * 60000).toISOString();
  for (let i = 0; i < 250; i += 1) {
    const seriesId = i < 2 ? 10 : i < 4 ? 20 : 30;
    recs.push({ seriesId, episodeId: 5000 + i, eventType: IMPORTED, date: at(i) });
  }
  const pagesAsked = [];
  const fetchImpl = async (url) => {
    const m = url.match(/history\?page=(\d+)/);
    if (m) { pagesAsked.push(Number(m[1])); return response({ records: m[1] === '1' ? recs : [] }); }
    const s = url.match(/series\/(\d+)$/);
    return s ? response({ id: Number(s[1]), title: `Show ${s[1]}` }) : response({}, false, 404);
  };
  const cfg = { comingSoon: { sonarrUrl: 'http://sonarr.lan', sonarrApiKey: 'k' }, recentlyAdded: { source: 'arr', moviesCount: 0, showsCount: 2, maxAgeDays: 30 } };
  const items = await fetchRecentlyAddedItems({ config: cfg, fetchImpl, now: NOW });
  assert.deepEqual(pagesAsked, [1]);
  assert.deepEqual(items.map(i => `${i.title}|${i.subtitle}`), ['Show 10|2+ new episodes', 'Show 20|2+ new episodes']);
});

test('odd upstream data: null records, missing dates and missing episode numbers', async () => {
  const fetchImpl = async (url) => {
    if (url.includes('radarr')) {
      return response({ records: [
        null,
        { movieId: 9, eventType: 'grabbed', date: null },
        { movieId: 1, eventType: IMPORTED, date: daysAgo(1), movie: { id: 1, title: 'After The Null', hasFile: true } },
      ] });
    }
    if (/series\/10$/.test(url)) return response({ id: 10, title: 'No Numbers' });
    if (/episode\/100$/.test(url)) return response({ id: 100, seasonNumber: null, episodeNumber: null, title: 'Pilot' });
    return response({ records: [{ seriesId: 10, episodeId: 100, eventType: IMPORTED, date: daysAgo(1) }] });
  };
  const items = await fetchRecentlyAddedItems({ config: arrConfig(), fetchImpl, now: NOW });
  // A null date must not end the walk, and a missing number must not print S00E00.
  assert.deepEqual(items.map(i => `${i.title}|${i.subtitle}`), ['No Numbers|', 'After The Null|']);

  const plex = { plexUrl: 'http://plex.lan:32400', plexToken: 't', comingSoon: {}, recentlyAdded: { source: 'plex', moviesCount: 5, showsCount: 5, maxAgeDays: 30 } };
  const secs = Math.floor(NOW.getTime() / 1000) - 3600;
  const plexFetch = async () => response({ MediaContainer: { Metadata: [
    null,
    { type: 'movie', title: 'No Date' },
    { type: 'episode', title: 'Untitled Ep', grandparentTitle: 'Plex No Numbers', addedAt: secs },
  ] } });
  const plexItems = await fetchRecentlyAddedItems({ config: plex, fetchImpl: plexFetch, now: NOW });
  assert.deepEqual(plexItems.map(i => `${i.title}|${i.subtitle}`), ['Plex No Numbers|']);
});

test('a show whose details cannot be fetched is dropped without failing the feed', async () => {
  const fetchImpl = async (url, options) => (/series\/11$/.test(url) ? response({}, false, 500) : arrFetch()(url, options));
  const items = await fetchRecentlyAddedItems({ config: arrConfig(), fetchImpl, now: NOW });
  assert.deepEqual(items.map(i => i.title), ['Solo Show', 'Fresh Film', 'Three Days']);
});

test('counts are honoured; a zero count skips that service entirely', async () => {
  const calls = [];
  const items = await fetchRecentlyAddedItems({
    config: arrConfig({ moviesCount: 1, showsCount: 0 }), fetchImpl: arrFetch(calls), now: NOW,
  });
  assert.deepEqual(items.map(i => i.title), ['Fresh Film']);
  assert.equal(calls.filter(c => c.url.includes('sonarr')).length, 0);
});

test('maxAgeDays narrows the window', async () => {
  const items = await fetchRecentlyAddedItems({ config: arrConfig({ maxAgeDays: 1 }), fetchImpl: arrFetch(), now: NOW });
  assert.deepEqual(items.map(i => i.title), ['Solo Show', 'Fresh Film']);
});

test('a failing Radarr surfaces as an error with the upstream status', async () => {
  const fetchImpl = async (url) => (url.includes('radarr') ? response({}, false, 401) : response(sonarrHistory));
  await assert.rejects(
    fetchRecentlyAddedItems({ config: arrConfig(), fetchImpl, now: NOW }),
    (err) => err.status === 401 && /Radarr history returned 401/.test(err.message),
  );
});

test('source resolution: auto prefers Radarr/Sonarr, falls back to Plex, explicit choice is strict', () => {
  const plexOnly = { plexUrl: 'http://plex:32400', plexToken: 't', comingSoon: {}, recentlyAdded: { source: 'auto' } };
  const both = { ...arrConfig(), plexUrl: 'http://plex:32400', plexToken: 't' };
  assert.equal(resolveRecentlyAddedSource(arrConfig()), 'arr');
  assert.equal(resolveRecentlyAddedSource(both), 'arr');
  assert.equal(resolveRecentlyAddedSource(plexOnly), 'plex');
  assert.equal(resolveRecentlyAddedSource({ ...both, recentlyAdded: { source: 'plex' } }), 'plex');
  assert.equal(resolveRecentlyAddedSource({ ...plexOnly, recentlyAdded: { source: 'arr' } }), '');
  assert.equal(resolveRecentlyAddedSource({ ...arrConfig({ source: 'plex' }) }), '');
  assert.equal(hasRecentlyAddedSource({ comingSoon: {}, recentlyAdded: {} }), false);
  // Half-configured services do not count.
  assert.equal(hasRecentlyAddedSource({ comingSoon: { radarrUrl: 'http://r' }, plexUrl: 'http://p' }), false);
});

test('Plex source: movies and one entry per show, show poster via the proxy, token never in a URL', async () => {
  const secs = (n) => Math.floor((NOW.getTime() - n * 86400000) / 1000);
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, headers: options.headers || {} });
    return response({
      MediaContainer: {
        Metadata: [
          { type: 'movie', title: 'Plex Film', year: 2026, addedAt: secs(2), thumb: '/library/metadata/5/thumb/1', art: '/library/metadata/5/art/1', duration: 6000000, contentRating: 'PG', summary: 'A film.', Genre: [{ tag: 'Comedy' }] },
          { type: 'season', title: 'Season 2', parentTitle: 'Plex Show', index: 2, addedAt: secs(1), thumb: '/library/metadata/7/thumb/1', parentThumb: '/library/metadata/6/thumb/1', art: '/library/metadata/6/art/1' },
          { type: 'episode', title: 'Later Ep', grandparentTitle: 'Plex Show', parentIndex: 2, index: 4, addedAt: secs(3), grandparentThumb: '/library/metadata/6/thumb/1' },
          { type: 'episode', title: 'Pilot', grandparentTitle: 'Other Show', parentIndex: 1, index: 1, addedAt: secs(4), thumb: '/library/metadata/9/thumb/1', grandparentThumb: '/library/metadata/8/thumb/1' },
          { type: 'album', title: 'Music', addedAt: secs(0) },
          { type: 'movie', title: 'Old Plex Film', addedAt: secs(90), thumb: '/library/metadata/1/thumb/1' },
          { type: 'movie', title: 'Odd Thumb', addedAt: secs(5), thumb: 'https://evil.example/x.jpg' },
        ],
      },
    });
  };
  const config = { plexUrl: 'http://plex.lan:32400/', plexToken: 'ptok', comingSoon: {}, recentlyAdded: { source: 'plex', moviesCount: 5, showsCount: 5, maxAgeDays: 30 } };
  const items = await fetchRecentlyAddedItems({ config, fetchImpl, now: NOW });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://plex.lan:32400/library/recentlyAdded?X-Plex-Container-Start=0&X-Plex-Container-Size=100');
  assert.equal(calls[0].headers['X-Plex-Token'], 'ptok');
  assert.deepEqual(items.map(i => `${i.type}:${i.title}`), [
    'tv:Plex Show', 'movie:Plex Film', 'tv:Other Show', 'movie:Odd Thumb',
  ]);
  const [show, film, other, odd] = items;
  assert.equal(show.subtitle, 'Season 2');
  assert.equal(show.posterUrl, `/api/plex-art?path=${encodeURIComponent('/library/metadata/6/thumb/1')}`);
  assert.equal(other.subtitle, 'S01E01 / Pilot');
  assert.equal(other.posterUrl, `/api/plex-art?path=${encodeURIComponent('/library/metadata/8/thumb/1')}`);
  assert.equal(film.subtitle, '2026 / Comedy');
  assert.equal(film.runtimeMinutes, 100);
  assert.equal(film.countdown, 'Added 2 days ago');
  // Only /library/ paths are ever proxied.
  assert.equal(odd.posterUrl, '');
  assert.ok(!JSON.stringify(items).includes('ptok'));
});

test('no usable source returns an empty list without fetching', async () => {
  let called = false;
  const items = await fetchRecentlyAddedItems({
    config: { comingSoon: {}, recentlyAdded: {} }, fetchImpl: async () => { called = true; return response({}); }, now: NOW,
  });
  assert.deepEqual(items, []);
  assert.equal(called, false);
});

test('formatAddedAgo', () => {
  const at = (n) => NOW.getTime() - n * 86400000;
  assert.equal(formatAddedAgo(at(0), NOW), 'Added today');
  assert.equal(formatAddedAgo(NOW.getTime() + 3600000, NOW), 'Added today');
  assert.equal(formatAddedAgo(at(1), NOW), 'Added yesterday');
  assert.equal(formatAddedAgo(at(6), NOW), 'Added 6 days ago');
  assert.equal(formatAddedAgo(at(7), NOW), 'Added 1 week ago');
  assert.equal(formatAddedAgo(at(21), NOW), 'Added 3 weeks ago');
  assert.equal(formatAddedAgo(at(40), NOW), 'Added 1 month ago');
  assert.equal(formatAddedAgo(at(95), NOW), 'Added 3 months ago');
  assert.equal(formatAddedAgo('nonsense', NOW), '');
});
