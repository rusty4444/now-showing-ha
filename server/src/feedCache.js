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
// invalidate() drops entries; a fetch that was in flight for a dropped entry
// will not write its (now outdated) result back, and other keys are
// unaffected.

const MAX_STALE_FACTOR = 8;

export function createFeedCache(ttlMs) {
  const entries = new Map();

  function refresh(key, loader) {
    const entry = entries.get(key) || {};
    entries.set(key, entry);
    // A completion only counts if this exact fetch still belongs to the
    // entry currently stored under the key.
    const current = () => entries.get(key) === entry && entry.inflight === inflight;
    const inflight = Promise.resolve()
      .then(loader)
      .then((value) => {
        if (current()) {
          entry.value = value;
          entry.storedAt = Date.now();
          entry.inflight = null;
        }
        return value;
      }, (err) => {
        if (current()) {
          entry.inflight = null;
          if (entry.value === undefined) entries.delete(key);
        }
        throw err;
      });
    entry.inflight = inflight;
    return inflight;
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
      // Too old to show: forget the value and wait for a real answer.
      entry.value = undefined;
    }
    if (entry && entry.inflight) return entry.inflight;
    return refresh(key, loader);
  }

  function invalidate(key) {
    if (key == null) entries.clear();
    else entries.delete(key);
  }

  return { load, invalidate, size: () => entries.size };
}
