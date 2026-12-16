// GET /api/arr-art?service=radarr|sonarr&id=<n>&type=poster|fanart
//
// Proxies a movie/series cover from Radarr or Sonarr so the kiosk can use
// the locally cached artwork as a fallback without the API key ever being
// placed in a URL the browser sees. (Up to 2.x the Coming Soon feed carried
// MediaCover URLs with `?apikey=` in them.)
//
// Everything in the upstream URL is built from validated pieces: the service
// picks a configured base URL, id must be digits, type is one of two words.

import { Router } from 'express';

const TYPES = ['poster', 'fanart'];

export function arrArtPath(service, id, type) {
  if (!id || !/^\d+$/.test(String(id))) return '';
  return `/api/arr-art?service=${service}&id=${id}&type=${type}`;
}

export function arrArtRoute({ config, fetchImpl = globalThis.fetch }) {
  const r = Router();

  r.get('/api/arr-art', async (req, res) => {
    const service = String(req.query.service || '');
    const id = String(req.query.id || '');
    const type = String(req.query.type || '');
    if (!['radarr', 'sonarr'].includes(service) || !/^\d{1,10}$/.test(id) || !TYPES.includes(type)) {
      return res.status(400).json({ error: 'invalid_artwork_request' });
    }
    const c = config.comingSoon || {};
    const base = service === 'radarr' ? c.radarrUrl : c.sonarrUrl;
    const apiKey = service === 'radarr' ? c.radarrApiKey : c.sonarrApiKey;
    if (!base || !apiKey) return res.status(503).json({ error: `${service}_not_configured` });

    try {
      const upstream = await fetchImpl(`${String(base).replace(/\/+$/, '')}/api/v3/MediaCover/${id}/${type}.jpg`, {
        headers: { 'X-Api-Key': apiKey },
      });
      if (!upstream.ok) return res.status(upstream.status === 404 ? 404 : 502).end();
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      // Never echo the upstream error: it can contain the request URL.
      res.status(502).json({ error: `${service}_unreachable` });
    }
  });

  return r;
}
