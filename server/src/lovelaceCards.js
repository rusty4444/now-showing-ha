// Bundled Lovelace cards (3.0).
//
// The add-on ships the Coming Soon Card and Recently Added Media Card so a
// dashboard can use them without HACS. Two ways to get at them:
//
//   1. Always: served by this server at /cards/<file>.js.
//   2. Opt-in (`lovelace_cards: true`, add-on mode): copied into Home
//      Assistant's /config/www/showtime/ so HA itself serves them at
//      /local/showtime/<file>.js (works over HTTPS and remote access, which a
//      plain http://<ha>:8099 URL does not), and registered as dashboard
//      resources.
//
// Rules for the opt-in path:
//   - A card that is already registered from somewhere else (HACS, a manual
//     /local copy) is left alone and ours is NOT registered: loading the same
//     custom element twice makes the second copy throw.
//   - Everything we create is ours to remove: turning the option off deletes
//     the copied files and the resources that point at them, nothing else.
//   - Nothing here may stop the kiosk from starting. Every failure is logged
//     and swallowed.

import {
  existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, rmdirSync,
} from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import WebSocket from 'ws';

export const LOCAL_DIR = 'showtime';
export const LOCAL_URL_PREFIX = `/local/${LOCAL_DIR}/`;
const MARKER = '.managed-by-showtime';

export function loadCardManifest(staticDir) {
  try {
    const raw = JSON.parse(readFileSync(join(staticDir, 'cards', 'cards.json'), 'utf8'));
    return Array.isArray(raw.cards) ? raw.cards.filter(c => c && /^[a-z0-9-]+\.js$/.test(c.file || '')) : [];
  } catch {
    return [];
  }
}

// Copy the bundled cards into <haConfigDir>/www/showtime/. Returns
// { copied: [...], createdWww } — createdWww matters because Home Assistant
// only serves /local when config/www existed when HA started.
export function copyCards({ staticDir, haConfigDir, cards }) {
  const www = join(haConfigDir, 'www');
  const createdWww = !existsSync(www);
  const target = join(www, LOCAL_DIR);
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, MARKER), 'Files in this folder are managed by the Showtime add-on.\n');
  const copied = [];
  for (const card of cards) {
    const bytes = readFileSync(join(staticDir, 'cards', card.file));
    const dest = join(target, card.file);
    const same = existsSync(dest) && sha256(readFileSync(dest)) === sha256(bytes);
    if (!same) writeFileSync(dest, bytes);
    copied.push(card.file);
  }
  return { copied, createdWww };
}

// Remove only what copyCards() put there. A folder without our marker is
// someone else's and is never touched.
export function removeCards({ haConfigDir, cards }) {
  const target = join(haConfigDir, 'www', LOCAL_DIR);
  if (!existsSync(join(target, MARKER))) return { removed: [] };
  const removed = [];
  for (const card of cards) {
    const dest = join(target, card.file);
    if (existsSync(dest)) { rmSync(dest); removed.push(card.file); }
  }
  rmSync(join(target, MARKER));
  try { if (readdirSync(target).length === 0) rmdirSync(target); } catch { /* not empty: leave it */ }
  return { removed };
}

function fileOf(url) {
  return String(url || '').split('?')[0].split('/').pop();
}

function isOurs(url) {
  return String(url || '').startsWith(LOCAL_URL_PREFIX);
}

// Decide what to do with the dashboard resource list. Pure, so it is easy to
// test: returns the WebSocket commands to send plus a per-card outcome.
export function planResources({ existing, cards, enable }) {
  const commands = [];
  const outcome = [];
  for (const card of cards) {
    const wantedUrl = `${LOCAL_URL_PREFIX}${card.file}?v=${card.version}`;
    const matches = existing.filter(r => fileOf(r.url) === card.file);
    const ours = matches.filter(r => isOurs(r.url));
    const foreign = matches.filter(r => !isOurs(r.url));

    if (!enable) {
      for (const r of ours) commands.push({ type: 'lovelace/resources/delete', resource_id: r.id });
      outcome.push({ file: card.file, action: ours.length ? 'removed' : 'none' });
      continue;
    }
    if (foreign.length) {
      // Someone else already provides this card. Drop ours if it is there so
      // the element is not defined twice.
      for (const r of ours) commands.push({ type: 'lovelace/resources/delete', resource_id: r.id });
      outcome.push({ file: card.file, action: 'skipped', reason: `already registered at ${foreign[0].url}` });
      continue;
    }
    if (!ours.length) {
      commands.push({ type: 'lovelace/resources/create', res_type: 'module', url: wantedUrl });
      outcome.push({ file: card.file, action: 'registered', url: wantedUrl });
      continue;
    }
    const [keep, ...extra] = ours;
    for (const r of extra) commands.push({ type: 'lovelace/resources/delete', resource_id: r.id });
    if (keep.url !== wantedUrl || keep.type !== 'module') {
      commands.push({ type: 'lovelace/resources/update', resource_id: keep.id, res_type: 'module', url: wantedUrl });
      outcome.push({ file: card.file, action: 'updated', url: wantedUrl });
    } else {
      outcome.push({ file: card.file, action: 'unchanged', url: wantedUrl });
    }
  }
  return { commands, outcome };
}

// One-shot Home Assistant WebSocket session: authenticate, run `work(call)`,
// close. `call(msg)` resolves with the command's result or rejects with HA's
// error message.
export function haWsSession({ haUrl, haToken, work, timeoutMs = 15000, WebSocketImpl = WebSocket }) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocketImpl(`${haUrl.replace(/^http/, 'ws')}/api/websocket`);
    const pending = new Map();
    let nextId = 1;
    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch { /* already closed */ }
      if (err) reject(err); else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error('Home Assistant WebSocket timed out')), timeoutMs);
    const call = (msg) => new Promise((res, rej) => {
      const id = nextId++;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, ...msg }));
    });
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return; }
      if (msg.type === 'auth_required') {
        ws.send(JSON.stringify({ type: 'auth', access_token: haToken }));
      } else if (msg.type === 'auth_invalid') {
        const err = new Error(`Home Assistant rejected the token: ${msg.message || 'auth_invalid'}`);
        err.refused = true;
        finish(err);
      } else if (msg.type === 'auth_ok') {
        Promise.resolve().then(() => work(call)).then(v => finish(null, v), finish);
      } else if (msg.type === 'result' && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.success) {
          res(msg.result);
        } else {
          // Home Assistant answered and said no (YAML-mode dashboards, not
          // an admin, unknown command). Retrying will not change that,
          // unlike a connection that could not be made.
          const err = new Error(msg.error?.message || msg.error?.code || 'command failed');
          err.refused = true;
          rej(err);
        }
      }
    });
    ws.on('error', (err) => finish(err));
    ws.on('close', () => finish(new Error('Home Assistant WebSocket closed early')));
  });
}

export async function syncResources({ haUrl, haToken, cards, enable, WebSocketImpl }) {
  return haWsSession({
    haUrl,
    haToken,
    WebSocketImpl,
    work: async (call) => {
      const existing = await call({ type: 'lovelace/resources' });
      const { commands, outcome } = planResources({ existing: Array.isArray(existing) ? existing : [], cards, enable });
      for (const cmd of commands) await call(cmd);
      return outcome;
    },
  });
}

// Boot-time entry point. Never throws.
// `retriesExhausted` is false while the caller will try again (Home
// Assistant may simply not be up yet); on the last attempt it is true and
// the function settles for the best it can do.
export async function syncLovelaceCards({ config, logger = console, WebSocketImpl, retriesExhausted = true } = {}) {
  const lc = config?.lovelaceCards || {};
  const cards = loadCardManifest(config?.staticDir || '');
  if (!cards.length) return { status: 'no_cards' };
  const haConfigDir = lc.haConfigDir || '';
  const hasConfigDir = !!haConfigDir && existsSync(haConfigDir);

  if (!lc.enabled) {
    // Clean up only if we installed something earlier.
    if (!hasConfigDir || !existsSync(join(haConfigDir, 'www', LOCAL_DIR, MARKER))) return { status: 'disabled' };
    // Unregister our dashboard resources, then delete the files.
    //  - Home Assistant refuses the command (YAML-mode dashboards): nothing
    //    was ever registered for us, so still delete the files.
    //  - Home Assistant cannot be reached (still starting after a reboot):
    //    keep the files and the marker, and try again; deleting now would
    //    leave registered resources pointing at nothing.
    let outcome = null;
    let resourceError = null;
    try {
      outcome = await syncResources({ haUrl: config.haUrl, haToken: config.haToken, cards, enable: false, WebSocketImpl });
    } catch (err) {
      resourceError = err;
    }
    try {
      if (resourceError && !resourceError.refused) {
        if (!retriesExhausted) {
          logger.warn(`[cards] could not reach Home Assistant to remove dashboard resources yet (${resourceError.message})`);
          return { status: 'retry', message: resourceError.message };
        }
        logger.warn(`[cards] could not reach Home Assistant (${resourceError.message}); the bundled cards were left in place and removal will be retried when the add-on next starts`);
        return { status: 'error', message: resourceError.message };
      }
      const { removed } = removeCards({ haConfigDir, cards });
      const count = outcome ? outcome.filter(o => o.action === 'removed').length : 0;
      logger.log(`[cards] lovelace_cards is off: removed ${removed.length} file(s) and ${count} dashboard resource(s)`);
      if (resourceError) {
        logger.warn(`[cards] dashboard resources could not be checked (${resourceError.message}). `
          + `If you added ${LOCAL_URL_PREFIX}... resources by hand, remove them under Settings > Dashboards > Resources.`);
      }
      return { status: 'removed', outcome: outcome || [], removed };
    } catch (err) {
      logger.warn(`[cards] could not remove bundled cards: ${err.message}`);
      return { status: 'error', message: err.message };
    }
  }

  if (!hasConfigDir) {
    logger.warn('[cards] lovelace_cards is on but the Home Assistant config folder is not available. '
      + 'The cards are still served at /cards/<file>.js; add them as dashboard resources by hand.');
    return { status: 'no_config_dir' };
  }
  try {
    const { copied, createdWww } = copyCards({ staticDir: config.staticDir, haConfigDir, cards });
    logger.log(`[cards] copied ${copied.length} card(s) to ${join(haConfigDir, 'www', LOCAL_DIR)}`);
    if (createdWww) {
      logger.warn('[cards] created the config/www folder. Restart Home Assistant once so it starts serving /local/.');
    }
    let outcome;
    try {
      outcome = await syncResources({ haUrl: config.haUrl, haToken: config.haToken, cards, enable: true, WebSocketImpl });
    } catch (err) {
      if (!retriesExhausted && !err.refused) {
        logger.warn(`[cards] could not register dashboard resources yet (${err.message})`);
        return { status: 'retry', copied, createdWww, message: err.message };
      }
      logger.warn(`[cards] could not register dashboard resources (${err.message}). `
        + `If your dashboards use YAML resource mode, add ${cards.map(c => LOCAL_URL_PREFIX + c.file).join(' and ')} yourself.`);
      return { status: 'copied_only', copied, createdWww, message: err.message };
    }
    for (const o of outcome) {
      logger.log(`[cards] ${o.file}: ${o.action}${o.reason ? ` (${o.reason})` : ''}${o.url ? ` ${o.url}` : ''}`);
    }
    return { status: 'ok', copied, createdWww, outcome };
  } catch (err) {
    logger.warn(`[cards] could not install bundled cards: ${err.message}`);
    return { status: 'error', message: err.message };
  }
}

// Run syncLovelaceCards() now and, if Home Assistant could not be reached,
// again after each delay. The add-on can start before Home Assistant Core
// on a host reboot, so a single attempt at boot is not enough.
export async function syncLovelaceCardsWithRetry({
  config, logger = console, WebSocketImpl, delaysMs = [30000, 120000, 300000], sleep = defaultSleep,
} = {}) {
  let result;
  for (let attempt = 0; attempt <= delaysMs.length; attempt += 1) {
    const last = attempt === delaysMs.length;
    result = await syncLovelaceCards({ config, logger, WebSocketImpl, retriesExhausted: last });
    if (result.status !== 'retry') return result;
    await sleep(delaysMs[attempt]);
  }
  return result;
}

function defaultSleep(ms) {
  return new Promise((resolve) => { const t = setTimeout(resolve, ms); t.unref?.(); });
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}
