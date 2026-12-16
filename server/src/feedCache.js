// Cache for the rotation feeds (Coming Soon, Recently Added).
//
// Radarr and Sonarr can take seconds to answer on a large library, and the
// kiosk asks for its feed on every rotation tick, so a plain TTL cache is not
// enough:
//
//   - single flight: concurrent requests for an expired key share one
//     upstream fetch instead of each starting their own.
//   - stale while revalidate: once a key has a value, an expired entry is
//     still served immediately while one refresh runs in the background, so
//     the kiosk never stalls on the upstream after the first load.
//   - a failed refresh keeps the last good value (up to MAX_STALE_FACTOR x
//     the TTL), so a Radarr restart does not blank the rotation.
//
// invalidate() drops everything; an in-flight fetch started before it will
// not write its (now outdated) result back.

const MAX_STALE_FACTOR = 8;

export function createFeedCache(ttlMs) {
  const entries = new Map();
  let generation = 0;

  function refresh(key, loader) {
    const gen = generation;
    const entry = entries.get(key) || {};
    entry.inflight = Promise.resolve()
      .then(loader)
      .then((value) => {
        if (gen === generation) entries.set(key, { value, storedAt: Date.now() });
        return value;
      }, (err) => {
        const current = entries.get(key);
        if (gen === generation && current) {
          current.inflight = null;
          if (current.value === undefined) entries.delete(key);
        }
        throw err;
      });
    entries.set(key, entry);
    return entry.inflight;
  }

  async function load(key, loader) {
    const entry = entries.get(key);
    if (entry && entry.value !== undefined) {
      const age = Date.now() - entry.storedAt;
      if (age < ttlMs) return entry.value;
      if (age < ttlMs * MAX_STALE_FACTOR) {
        if (!entry.inflight) refresh(key, loader).catch(() => { /* keep serving stale */ });
        return entry.value;
      }
    }
    if (entry && entry.inflight) return entry.inflight;
    return refresh(key, loader);
  }

  function invalidate(key) {
    generation += 1;
    if (key == null) entries.clear();
    else entries.delete(key);
  }

  return { load, invalidate, size: () => entries.size };
}
