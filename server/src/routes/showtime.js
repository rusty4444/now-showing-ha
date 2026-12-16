// Showtime feeds (3.0, #134).
//
// GET /api/recently-added  newest library arrivals (Radarr/Sonarr or Plex).
// GET /api/showtime        Recently Added and Coming Soon mixed into one
//                          rotation. The kiosk shows this while nothing is
//                          playing and switches to Now Showing on playback.
//
// Both reuse the Coming Soon cache (same TTL) under their own keys. In the
// mixed feed each section is fetched independently: one source being down
// never blanks the other.

import { Router } from 'express';
import { hasComingSoonSource } from '../comingSoon.js';
import { fetchRecentlyAddedItems, hasRecentlyAddedSource, resolveRecentlyAddedSource } from '../recentlyAdded.js';
import { loadComingSoonPayload } from './comingSoon.js';

export async function loadRecentlyAddedPayload({ cache, config, fetchImpl = globalThis.fetch }) {
  let payload = cache.get('recently-added');
  if (payload === undefined) {
    const items = await fetchRecentlyAddedItems({ config, fetchImpl });
    payload = {
      title: config.recentlyAdded?.title || 'Recently Added',
      source: resolveRecentlyAddedSource(config),
      imageType: config.comingSoon?.imageType || 'poster',
      cycleInterval: config.comingSoon?.cycleInterval || 8,
      items,
      generatedAt: new Date().toISOString(),
    };
    cache.set('recently-added', payload);
  }
  return payload;
}

// Alternate the two sections, Recently Added first: RA, CS, RA, CS, ...
export function mixSections(recentlyAdded = [], comingSoon = []) {
  const out = [];
  const max = Math.max(recentlyAdded.length, comingSoon.length);
  for (let i = 0; i < max; i += 1) {
    if (i < recentlyAdded.length) out.push(recentlyAdded[i]);
    if (i < comingSoon.length) out.push(comingSoon[i]);
  }
  return out;
}

export function showtimeRoute({ cache, tmdbCache = null, config, fetchImpl = globalThis.fetch }) {
  const r = Router();

  r.get('/api/recently-added', async (_req, res) => {
    if (!hasRecentlyAddedSource(config)) {
      return res.status(503).json({ error: 'recently_added_not_configured' });
    }
    try {
      const payload = await loadRecentlyAddedPayload({ cache, config, fetchImpl });
      res.set('Cache-Control', 'no-store');
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        error: 'recently_added_unreachable',
        status: err.status || 0,
        message: err.message || String(err),
      });
    }
  });

  r.get('/api/showtime', async (_req, res) => {
    const wantRecent = hasRecentlyAddedSource(config);
    const wantSoon = hasComingSoonSource(config);
    if (!wantRecent && !wantSoon) {
      return res.status(503).json({ error: 'showtime_not_configured' });
    }

    const section = async (wanted, load) => {
      if (!wanted) return { status: 'not_configured', items: [] };
      try {
        const payload = await load();
        return { status: 'ok', items: Array.isArray(payload.items) ? payload.items : [] };
      } catch (err) {
        return { status: 'unreachable', items: [], message: err.message || String(err) };
      }
    };
    const [recent, soon] = await Promise.all([
      section(wantRecent, () => loadRecentlyAddedPayload({ cache, config, fetchImpl })),
      section(wantSoon, () => loadComingSoonPayload({ cache, tmdbCache, config, fetchImpl })),
    ]);

    res.set('Cache-Control', 'no-store');
    res.json({
      titles: {
        recently_added: config.recentlyAdded?.title || 'Recently Added',
        coming_soon: config.comingSoon?.title || 'Coming Soon',
      },
      imageType: config.comingSoon?.imageType || 'poster',
      cycleInterval: config.comingSoon?.cycleInterval || 8,
      sections: {
        recently_added: { status: recent.status, count: recent.items.length, ...(recent.message ? { message: recent.message } : {}) },
        coming_soon: { status: soon.status, count: soon.items.length, ...(soon.message ? { message: soon.message } : {}) },
      },
      items: mixSections(recent.items, soon.items),
      generatedAt: new Date().toISOString(),
    });
  });

  return r;
}
