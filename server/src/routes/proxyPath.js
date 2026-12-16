// Shared validation for the artwork proxies. A path is only forwarded when it
// is a plain absolute path with no dot-segments, backslashes or encoded
// separators, so fetch() URL normalisation cannot walk it out of the allowed
// prefix (e.g. /library/../status/sessions).

export function safeProxyPath(raw, allowedPrefixes) {
  const path = String(raw || '');
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  const pathname = path.split('?')[0];
  if (/\\|%2e|%2f|%5c/i.test(pathname)) return null;
  if (pathname.split('/').some(seg => seg === '.' || seg === '..')) return null;
  if (!allowedPrefixes.some(p => pathname.startsWith(p))) return null;
  return path;
}

// Paths Home Assistant uses for media artwork. Anything else (e.g. /api/states)
// would let a kiosk visitor read the HA API with the server's long-lived token.
export const HA_ARTWORK_PREFIXES = [
  '/api/media_player_proxy/',
  '/api/image_proxy/',
  '/api/image/serve/',
  '/api/brands/',
  '/local/',
];
