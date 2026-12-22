// url-param-store.js — Shared tiny zero-dep URL location key, search/hash param reader,
// and listener store for `flags.js` (`?opt=...`) and `knobs.js` (`?q=...`).

/** Stable key identifying the current `location.search` + `location.hash` (empty string in plain Node). */
export function currentLocKey() {
  if (typeof location === 'undefined' || !location) return '';
  return String(location.search || '') + '\0' + String(location.hash || '');
}

/** What a switch in the address says: true, false, or null where it says neither. */
export function yesOrNo(word) {
  const w = String(word).trim().toLowerCase();
  if (w === '1' || w === 'true' || w === 'on' || w === 'yes') return true;
  if (w === '0' || w === 'false' || w === 'off' || w === 'no') return false;
  return null;
}

function parsePairsInto(str, out, allowBare) {
  if (!str) return;
  for (const part of String(str).split(',')) {
    const item = part.trim();
    if (!item) continue;
    const sep = item.indexOf(':');
    if (sep > 0) {
      const k = item.slice(0, sep).trim();
      const v = item.slice(sep + 1).trim();
      if (k && (allowBare || v !== '')) out[k] = v;
    } else if (allowBare) {
      if (item[0] === '!' && item.length > 1) {
        const k = item.slice(1).trim();
        if (k) out[k] = '0';
      } else {
        out[item] = '1';
      }
    }
  }
}

/**
 * Scan `location.search` and `location.hash` for `paramName` (`hash` overrides `search`)
 * and parse comma-separated `key:val` (and optional bare `flag` / `!flag`) entries.
 */
export function readUrlParamPairs(paramName, { allowBare = false } = {}) {
  const out = Object.create(null);
  if (typeof location === 'undefined' || !location) return out;
  const search = String(location.search || '').replace(/^\?/, '');
  const hash = String(location.hash || '').replace(/^#/, '');
  if (search) {
    const sp = new URLSearchParams(search);
    for (const v of sp.getAll(paramName)) parsePairsInto(v, out, allowBare);
  }
  if (hash) {
    const hp = new URLSearchParams(hash);
    for (const v of hp.getAll(paramName)) parsePairsInto(v, out, allowBare);
  }
  return out;
}

/** Create a cached URL-override + change-listener store for `flags.js` and `knobs.js`. */
export function createUrlParamStore({ paramName, allowBare = false, getSnapshot }) {
  let rawOverrides = Object.create(null);
  let lastLocKey = null;
  const listeners = new Set();

  return {
    raw() {
      return rawOverrides;
    },
    sync(force = false, onSync = null) {
      const key = currentLocKey();
      if (!force && key === lastLocKey) return false;
      lastLocKey = key;
      rawOverrides = readUrlParamPairs(paramName, { allowBare });
      if (onSync) onSync(rawOverrides);
      return true;
    },
    reset(keepUrl, onReset = null) {
      lastLocKey = currentLocKey();
      rawOverrides = keepUrl ? readUrlParamPairs(paramName, { allowBare }) : Object.create(null);
      if (onReset) onReset(rawOverrides);
    },
    notify(changed) {
      if (!listeners.size) return;
      if (!Object.keys(changed).length) return;
      const snap = getSnapshot();
      for (const cb of [...listeners]) cb(changed, snap);
    },
    subscribe(cb) {
      if (typeof cb !== 'function') return () => {};
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    },
  };
}
