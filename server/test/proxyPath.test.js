import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { artworkRoute } from '../src/routes/artwork.js';
import { plexArtRoute } from '../src/routes/plexArt.js';

function start(fetched) {
  const fetchImpl = async (url) => {
    fetched.push(url);
    return new Response(Buffer.from('img'), { headers: { 'content-type': 'image/png' } });
  };
  const config = { haUrl: 'http://ha:8123', haToken: 't', plexUrl: 'http://plex:32400', plexToken: 'p' };
  const app = express();
  app.use(artworkRoute({ config, fetchImpl }));
  app.use(plexArtRoute({ config, fetchImpl }));
  return new Promise(resolve => {
    const server = app.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('/api/artwork only proxies HA artwork paths', async () => {
  const fetched = [];
  const { server, url } = await start(fetched);
  try {
    for (const p of ['/api/states', '/api/config', '/api/camera_proxy/camera.door',
      '/api/media_player_proxy/../states', '/api/media_player_proxy/%2e%2e/states', '//evil/x']) {
      const r = await fetch(`${url}/api/artwork?path=${encodeURIComponent(p)}`);
      assert.equal(r.status, 400, p);
    }
    assert.deepEqual(fetched, []);
    const ok = await fetch(`${url}/api/artwork?path=${encodeURIComponent('/api/media_player_proxy/media_player.tv?token=x&cache=1')}`);
    assert.equal(ok.status, 200);
    assert.equal(fetched.length, 1);
  } finally { server.close(); }
});

test('/api/plex-art rejects dot-segments that escape /library/', async () => {
  const fetched = [];
  const { server, url } = await start(fetched);
  try {
    for (const p of ['/library/../status/sessions', '/library/%2e%2e/status/sessions', '/library/./../x']) {
      const r = await fetch(`${url}/api/plex-art?path=${encodeURIComponent(p)}`);
      assert.equal(r.status, 400, p);
    }
    assert.deepEqual(fetched, []);
    const ok = await fetch(`${url}/api/plex-art?path=${encodeURIComponent('/library/metadata/1/art/2')}`);
    assert.equal(ok.status, 200);
  } finally { server.close(); }
});
