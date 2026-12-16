// Recently Added feed (Showtime 3.0, #134).
//
// "What can I watch right now?" — the newest movies and TV episodes that have
// landed in the library. Two sources, picked by `recentlyAdded.source`:
//
//   arr   Radarr + Sonarr import history (the same URLs/API keys Coming Soon
//         already uses, so there is nothing extra to configure).
//   plex  Plex `/library/recentlyAdded` (uses the existing Plex URL/token).
//   auto  Radarr/Sonarr when either is configured, otherwise Plex.
//
// Items share the Coming Soon item shape so the kiosk renders both with the
// same code path. Artwork is always a public remote URL (Radarr/Sonarr) or a
// same-origin `/api/plex-art` proxy path (Plex) — no API key or token is
// ever placed in a URL that reaches the browser.

const DAY_MS = 86400000;
// A completed download landing in the library. Library scans of files that
// were already on disk (seriesFolderImported / movieFolderImported) are not
// counted: a first-time library import would flood the rotation.
const EVENT_IMPORTED = 'downloadFolderImported';
const HISTORY_PAGE_SIZE = 250;
const HISTORY_MAX_PAGES = 3;

export const RECENTLY_ADDED_SOURCES = ['auto', 'arr', 'plex'];

function hasArr(config = {}) {
  const c = config.comingSoon || {};
  return !!((c.radarrUrl && c.radarrApiKey) || (c.sonarrUrl && c.sonarrApiKey));
}

function hasPlex(config = {}) {
  return !!(config.plexUrl && config.plexToken);
}

// Which source will actually be queried, or '' when none is usable.
export function resolveRecentlyAddedSource(config = {}) {
  const wanted = RECENTLY_ADDED_SOURCES.includes(config.recentlyAdded?.source)
    ? config.recentlyAdded.source
    : 'auto';
  if (wanted === 'arr') return hasArr(config) ? 'arr' : '';
  if (wanted === 'plex') return hasPlex(config) ? 'plex' : '';
  if (hasArr(config)) return 'arr';
  if (hasPlex(config)) return 'plex';
  return '';
}

export function hasRecentlyAddedSource(config = {}) {
  return resolveRecentlyAddedSource(config) !== '';
}

export async function fetchRecentlyAddedItems({
  config,
  fetchImpl = globalThis.fetch,
  now = new Date(),
} = {}) {
  const ra = config?.recentlyAdded || {};
  const source = resolveRecentlyAddedSource(config);
  if (!source) return [];
  const maxAgeDays = numberOr(ra.maxAgeDays, 30);
  const cutoff = now.getTime() - maxAgeDays * DAY_MS;
  const moviesCount = numberOr(ra.moviesCount, 5);
  const showsCount = numberOr(ra.showsCount, 5);

  let movies = [];
  let shows = [];
  if (source === 'arr') {
    [movies, shows] = await Promise.all([
      moviesCount > 0 ? fetchRadarrRecent({ config, fetchImpl, cutoff, now, wanted: moviesCount }) : [],
      showsCount > 0 ? fetchSonarrRecent({ config, fetchImpl, cutoff, now, wanted: showsCount }) : [],
    ]);
  } else {
    ({ movies, shows } = await fetchPlexRecent({ config, fetchImpl, cutoff, now }));
  }

  // TV first, then movie, then TV… (matches the Recently Added card).
  return interleave(shows.slice(0, showsCount), movies.slice(0, moviesCount));
}

// Walk the newest history pages and collect import events, newest first.
//
// The query is deliberately unfiltered and "light" (no embedded series or
// episode objects). On a large Sonarr (hundreds of thousands of history
// rows) asking the server to filter by eventType takes most of a minute,
// while the plain newest-first page comes back in a few seconds; details are
// then looked up only for the handful of titles that will be shown.
async function fetchImports({ base, apiKey, extra = '', idKey, wanted, cutoff, fetchImpl, label }) {
  const events = [];
  const distinct = new Set();
  let truncated = false;
  for (let page = 1; page <= HISTORY_MAX_PAGES; page += 1) {
    const url = `${base}/api/v3/history?page=${page}&pageSize=${HISTORY_PAGE_SIZE}`
      + `&sortKey=date&sortDirection=descending${extra}`;
    const resp = await fetchImpl(url, { headers: { 'X-Api-Key': apiKey } });
    if (!resp.ok) {
      const err = new Error(`${label} history returned ${resp.status}`);
      err.status = resp.status;
      throw err;
    }
    const data = await resp.json();
    const records = Array.isArray(data?.records) ? data.records : (Array.isArray(data) ? data : []);
    let reachedCutoff = false;
    for (const rec of records) {
      // A record without a usable date is skipped, not treated as ancient
      // (new Date(null) is 1970, which would end the walk early).
      if (!rec || !rec.date) continue;
      const ts = new Date(rec.date).getTime();
      if (!Number.isFinite(ts)) continue;
      if (ts < cutoff) { reachedCutoff = true; break; }
      if (rec.eventType !== EVENT_IMPORTED) continue;
      const id = rec[idKey];
      if (!id) continue;
      events.push({ rec, id, ts });
      distinct.add(id);
    }
    const lastPage = records.length < HISTORY_PAGE_SIZE;
    if (reachedCutoff || lastPage) break;
    // Stopping here leaves newer-than-cutoff history unread, either because
    // we already have more titles than the rotation needs or because we hit
    // the page cap. Episode counts are then a floor ("12+ new episodes").
    if (distinct.size > wanted || page === HISTORY_MAX_PAGES) {
      truncated = true;
      break;
    }
  }
  return { events, truncated };
}

async function fetchJson({ url, apiKey, fetchImpl }) {
  const resp = await fetchImpl(url, { headers: { 'X-Api-Key': apiKey } });
  if (!resp.ok) return null;
  return resp.json();
}

async function fetchRadarrRecent({ config, fetchImpl, cutoff, now, wanted }) {
  const c = config?.comingSoon || {};
  if (!c.radarrUrl || !c.radarrApiKey) return [];
  const { events } = await fetchImports({
    base: trimSlash(c.radarrUrl),
    apiKey: c.radarrApiKey,
    extra: '&includeMovie=true',
    idKey: 'movieId',
    wanted,
    cutoff,
    fetchImpl,
    label: 'Radarr',
  });
  const seen = new Set();
  const out = [];
  for (const { rec, id, ts } of events) {
    const movie = rec.movie || {};
    // Newest import wins; a later quality upgrade of the same film is the
    // same title as far as the viewer is concerned.
    if (seen.has(id)) continue;
    seen.add(id);
    // The file may have been deleted since the import.
    if (movie.hasFile === false) continue;
    const genres = Array.isArray(movie.genres) ? movie.genres.filter(Boolean) : [];
    out.push({
      section: 'recently_added',
      type: 'movie',
      typeLabel: 'Movie',
      title: movie.title || rec.sourceTitle || 'Untitled Movie',
      subtitle: [movie.year, genres.slice(0, 3).join(' / ')].filter(Boolean).join(' / '),
      year: movie.year || null,
      contentRating: movie.certification || '',
      runtimeMinutes: Number(movie.runtime) || null,
      addedAt: new Date(ts).toISOString(),
      releaseDate: new Date(ts).toISOString(),
      releaseType: 'added',
      countdown: formatAddedAgo(ts, now),
      releaseLabel: '',
      overview: movie.overview || '',
      posterUrl: imageUrl(movie.images, 'poster'),
      fanartUrl: imageUrl(movie.images, 'fanart'),
    });
  }
  return out;
}

async function fetchSonarrRecent({ config, fetchImpl, cutoff, now, wanted }) {
  const c = config?.comingSoon || {};
  if (!c.sonarrUrl || !c.sonarrApiKey) return [];
  const base = trimSlash(c.sonarrUrl);
  const apiKey = c.sonarrApiKey;
  const { events, truncated } = await fetchImports({
    base, apiKey, idKey: 'seriesId', wanted, cutoff, fetchImpl, label: 'Sonarr',
  });
  // One entry per series: the newest import carries the date, and we count
  // how many distinct episodes of that series arrived inside the window.
  const bySeries = new Map();
  for (const { rec, id, ts } of events) {
    let entry = bySeries.get(id);
    if (!entry) {
      entry = { id, ts, episodeId: rec.episodeId, sourceTitle: rec.sourceTitle, episodes: new Set() };
      bySeries.set(id, entry);
    }
    entry.episodes.add(rec.episodeId || rec.id);
  }
  const top = [...bySeries.values()].slice(0, wanted);
  // Details only for what will be shown: the series, plus the episode when
  // exactly one arrived. A failed lookup drops that one title, not the feed.
  const detailed = await Promise.all(top.map(async (entry) => {
    try {
      const [series, episode] = await Promise.all([
        fetchJson({ url: `${base}/api/v3/series/${entry.id}`, apiKey, fetchImpl }),
        entry.episodes.size === 1 && entry.episodeId
          ? fetchJson({ url: `${base}/api/v3/episode/${entry.episodeId}`, apiKey, fetchImpl })
          : null,
      ]);
      return series ? { entry, series, ep: episode || {} } : null;
    } catch {
      return null;
    }
  }));
  return detailed.filter(Boolean).map(({ entry, series, ep }) => {
    const { ts, episodes } = entry;
    const season = toNumber(ep.seasonNumber);
    const number = toNumber(ep.episodeNumber);
    const hasNumbers = episodes.size === 1 && Number.isFinite(season) && Number.isFinite(number);
    let subtitle = '';
    if (episodes.size > 1) {
      // "+" when the history walk stopped early, so the count is a floor.
      subtitle = `${episodes.size}${truncated ? '+' : ''} new episodes`;
    } else if (hasNumbers) {
      subtitle = `S${pad2(season)}E${pad2(number)}${ep.title ? ` / ${ep.title}` : ''}`;
    }
    return {
      section: 'recently_added',
      type: 'tv',
      typeLabel: 'TV',
      title: series.title || entry.sourceTitle || 'Untitled Series',
      subtitle,
      year: series.year || null,
      contentRating: series.certification || '',
      addedAt: new Date(ts).toISOString(),
      releaseDate: new Date(ts).toISOString(),
      releaseType: 'added',
      countdown: formatAddedAgo(ts, now),
      releaseLabel: '',
      overview: (episodes.size === 1 && ep.overview) || series.overview || '',
      // Always the show's poster, never an episode still.
      posterUrl: imageUrl(series.images, 'poster'),
      fanartUrl: imageUrl(series.images, 'fanart'),
      seriesTitle: series.title || '',
      seasonNumber: hasNumbers ? season : null,
      episodeNumber: hasNumbers ? number : null,
      episodeCount: episodes.size,
    };
  });
}

async function fetchPlexRecent({ config, fetchImpl, cutoff, now }) {
  const url = `${trimSlash(config.plexUrl)}/library/recentlyAdded`
    + '?X-Plex-Container-Start=0&X-Plex-Container-Size=100';
  const resp = await fetchImpl(url, {
    headers: { Accept: 'application/json', 'X-Plex-Token': config.plexToken },
  });
  if (!resp.ok) {
    const err = new Error(`Plex recentlyAdded returned ${resp.status}`);
    err.status = resp.status;
    throw err;
  }
  const data = await resp.json();
  const list = Array.isArray(data?.MediaContainer?.Metadata) ? data.MediaContainer.Metadata : [];
  const movies = [];
  const shows = [];
  const seenShows = new Set();
  const sorted = list
    .filter(item => item && item.addedAt != null && item.addedAt !== '')
    .map(item => ({ item, ts: Number(item.addedAt) * 1000 }))
    .filter(({ ts }) => Number.isFinite(ts) && ts >= cutoff)
    .sort((a, b) => b.ts - a.ts);
  for (const { item, ts } of sorted) {
    const genres = Array.isArray(item.Genre) ? item.Genre.map(g => g && g.tag).filter(Boolean) : [];
    const common = {
      section: 'recently_added',
      addedAt: new Date(ts).toISOString(),
      releaseDate: new Date(ts).toISOString(),
      releaseType: 'added',
      countdown: formatAddedAgo(ts, now),
      releaseLabel: '',
      contentRating: item.contentRating || '',
    };
    if (item.type === 'movie') {
      movies.push({
        ...common,
        type: 'movie',
        typeLabel: 'Movie',
        title: item.title || 'Untitled Movie',
        subtitle: [item.year, genres.slice(0, 3).join(' / ')].filter(Boolean).join(' / '),
        year: item.year || null,
        runtimeMinutes: item.duration ? Math.round(Number(item.duration) / 60000) : null,
        overview: item.summary || '',
        posterUrl: plexArt(item.thumb),
        fanartUrl: plexArt(item.art),
      });
    } else if (item.type === 'season' || item.type === 'episode' || item.type === 'show') {
      const showTitle = item.type === 'episode' ? item.grandparentTitle
        : item.type === 'season' ? item.parentTitle
          : item.title;
      const key = showTitle || item.ratingKey;
      if (seenShows.has(key)) continue;
      seenShows.add(key);
      // Show poster rather than the season/episode artwork.
      const poster = item.type === 'episode' ? (item.grandparentThumb || item.parentThumb || item.thumb)
        : item.type === 'season' ? (item.parentThumb || item.thumb)
          : item.thumb;
      let subtitle = '';
      if (item.type === 'episode' && Number.isFinite(toNumber(item.parentIndex)) && Number.isFinite(toNumber(item.index))) {
        subtitle = `S${pad2(item.parentIndex)}E${pad2(item.index)}${item.title ? ` / ${item.title}` : ''}`;
      } else if (item.type === 'season') {
        subtitle = item.title || (Number.isFinite(toNumber(item.index)) ? `Season ${item.index}` : '');
      }
      shows.push({
        ...common,
        type: 'tv',
        typeLabel: 'TV',
        title: showTitle || 'Untitled Series',
        subtitle,
        year: item.parentYear || item.year || null,
        overview: item.summary || item.parentSummary || '',
        posterUrl: plexArt(poster),
        fanartUrl: plexArt(item.type === 'episode' ? (item.grandparentArt || item.art) : item.art),
        seriesTitle: showTitle || '',
      });
    }
  }
  return { movies, shows };
}

function plexArt(path) {
  if (!path || !String(path).startsWith('/library/')) return '';
  return `/api/plex-art?path=${encodeURIComponent(path)}`;
}

// 'Added today', 'Added yesterday', 'Added 3 days ago', 'Added 2 weeks ago'.
export function formatAddedAgo(ts, now = new Date()) {
  const added = new Date(ts);
  if (Number.isNaN(added.getTime())) return '';
  const diff = Math.round((startOfDay(now) - startOfDay(added)) / DAY_MS);
  if (diff <= 0) return 'Added today';
  if (diff === 1) return 'Added yesterday';
  if (diff < 7) return `Added ${diff} days ago`;
  if (diff < 14) return 'Added 1 week ago';
  if (diff < 30) return `Added ${Math.floor(diff / 7)} weeks ago`;
  if (diff < 60) return 'Added 1 month ago';
  return `Added ${Math.floor(diff / 30)} months ago`;
}

function interleave(first, second) {
  const items = [];
  const max = Math.max(first.length, second.length);
  for (let i = 0; i < max; i += 1) {
    if (i < first.length) items.push(first[i]);
    if (i < second.length) items.push(second[i]);
  }
  return items;
}

function imageUrl(images, coverType) {
  if (!Array.isArray(images)) return '';
  const image = images.find(i => i && i.coverType === coverType);
  return image?.remoteUrl || '';
}

function trimSlash(value) {
  return String(value || '').replace(/\/+$/, '');
}

function startOfDay(value) {
  const d = new Date(value);
  d.setHours(0, 0, 0, 0);
  return d;
}

// Number(null) and Number('') are 0, which would print a missing season or
// episode as "S00E00". Missing stays NaN.
function toNumber(v) {
  return v == null || v === '' ? NaN : Number(v);
}

function pad2(n) {
  return String(Number(n) || 0).padStart(2, '0');
}

function numberOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
