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

const radarrHistory = {
  records: [
    { movieId: 1, date: daysAgo(0, 2), movie: { id: 1, title: 'Fresh Film', year: 2026, hasFile: true, genres: ['Drama', 'Thriller'], certification: 'M', runtime: 112, overview: 'New.', images: [{ coverType: 'poster', remoteUrl: 'https://img/fresh.jpg' }, { coverType: 'fanart', remoteUrl: 'https://img/fresh-fan.jpg' }] } },
    { movieId: 2, date: daysAgo(3), movie: { id: 2, title: 'Three Days', year: 2025, hasFile: true, images: [] } },
    // Older duplicate import of movie 1 (quality upgrade) is ignored.
    { movieId: 1, date: daysAgo(5), movie: { id: 1, title: 'Fresh Film', hasFile: true } },
    // File deleted since import.
    { movieId: 3, date: daysAgo(1), movie: { id: 3, title: 'Deleted', hasFile: false } },
    // Outside the 30-day window.
    { movieId: 4, date: daysAgo(45), movie: { id: 4, title: 'Too Old', hasFile: true } },
  ],
};

const sonarrHistory = {
  records: [
    { seriesId: 10, episodeId: 100, date: daysAgo(1), series: { id: 10, title: 'Solo Show', year: 2024, overview: 'Series overview.', images: [{ coverType: 'poster', remoteUrl: 'https://img/solo.jpg' }] }, episode: { seasonNumber: 2, episodeNumber: 3, title: 'The One', overview: 'Episode overview.' } },
    { seriesId: 11, episodeId: 110, date: daysAgo(2), series: { id: 11, title: 'Binge Drop', overview: 'Whole season.', images: [{ coverType: 'poster', remoteUrl: 'https://img/binge.jpg' }] }, episode: { seasonNumber: 1, episodeNumber: 3, title: 'C' } },
    { seriesId: 11, episodeId: 109, date: daysAgo(2, 1), series: { id: 11, title: 'Binge Drop' }, episode: { seasonNumber: 1, episodeNumber: 2, title: 'B' } },
    // Same episode imported twice counts once.
    { seriesId: 11, episodeId: 109, date: daysAgo(2, 2), series: { id: 11, title: 'Binge Drop' }, episode: { seasonNumber: 1, episodeNumber: 2, title: 'B' } },
    { seriesId: 12, episodeId: 120, date: daysAgo(60), series: { id: 12, title: 'Ancient' }, episode: { seasonNumber: 1, episodeNumber: 1 } },
  ],
};

function arrFetch(calls = []) {
  return async (url, options = {}) => {
    calls.push({ url, headers: options.headers || {} });
    if (url.includes('radarr')) return response(radarrHistory);
    if (url.includes('sonarr')) return response(sonarrHistory);
    throw new Error(`unexpected url ${url}`);
  };
}

test('Radarr/Sonarr history: TV first then movie, deduped, windowed, no deleted files', async () => {
  const calls = [];
  const items = await fetchRecentlyAddedItems({ config: arrConfig(), fetchImpl: arrFetch(calls), now: NOW });

  assert.deepEqual(items.map(i => `${i.type}:${i.title}`), [
    'tv:Solo Show', 'movie:Fresh Film', 'tv:Binge Drop', 'movie:Three Days',
  ]);
  assert.ok(items.every(i => i.section === 'recently_added' && i.releaseType === 'added'));

  const radarrCall = calls.find(c => c.url.includes('radarr'));
  assert.equal(radarrCall.url, 'http://radarr.lan:7878/api/v3/history?page=1&pageSize=100&sortKey=date&sortDirection=descending&eventType=3&includeMovie=true');
  assert.equal(radarrCall.headers['X-Api-Key'], 'rkey');
  const sonarrCall = calls.find(c => c.url.includes('sonarr'));
  assert.match(sonarrCall.url, /eventType=3&includeSeries=true&includeEpisode=true$/);
  assert.equal(sonarrCall.headers['X-Api-Key'], 'skey');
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
