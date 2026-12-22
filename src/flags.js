// flags.js — flat, zero-dep runtime feature/experiment flags for live A/B toggling (`?opt=a:1,b:foo` or hash `opt=...`).
// Hot-path `flag(name)` is a single null-prototype lookup with zero allocations and is safe in plain Node.

import { createUrlParamStore, yesOrNo } from './url-param-store.js';

const defs = new Map();                  // name -> { name, def, type, opts }
const values = Object.create(null);      // fast direct lookup cache: name -> current value
const liveOverrides = Object.create(null);
const store = createUrlParamStore({
  paramName: 'opt',
  allowBare: true,
  getSnapshot: getFlags,
});

function inferType(def, opts) {
  if (opts && (opts.type === 'boolean' || opts.type === 'number' || opts.type === 'string')) return opts.type;
  if (typeof def === 'boolean') return 'boolean';
  if (typeof def === 'number') return 'number';
  if (typeof def === 'string') return 'string';
  return 'any';
}

function coerce(raw, def, type, opts) {
  if (type === 'boolean') {
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'number') return raw !== 0 && !Number.isNaN(raw);
    if (typeof raw === 'string') return raw.trim() === '' ? true : yesOrNo(raw) ?? def;
    return Boolean(raw);
  }
  if (type === 'number') {
    let n;
    if (typeof raw === 'number') n = raw;
    else if (typeof raw === 'string' && raw.trim() !== '') n = Number(raw.trim());
    else return def;
    if (!Number.isFinite(n)) return def;
    if (opts && typeof opts.min === 'number' && n < opts.min) n = opts.min;
    if (opts && typeof opts.max === 'number' && n > opts.max) n = opts.max;
    if (opts && Array.isArray(opts.values) && !opts.values.includes(n)) return def;
    return n;
  }
  if (type === 'string') {
    const s = String(raw);
    if (opts && Array.isArray(opts.values) && !opts.values.includes(s)) return def;
    return s;
  }
  if (typeof raw === 'string') {
    const s = raw.trim();
    const low = s.toLowerCase();
    if (low === 'true') return true;
    if (low === 'false') return false;
    if (s !== '' && Number.isFinite(Number(s))) return Number(s);
    return s;
  }
  return raw;
}

function computeValue(entry, urlOverrides = store.raw()) {
  const { name, def, type, opts } = entry;
  if (name in liveOverrides) return coerce(liveOverrides[name], def, type, opts);
  if (name in urlOverrides) return coerce(urlOverrides[name], def, type, opts);
  return def;
}

function syncUrl(force = false) {
  return store.sync(force, (urlOverrides) => {
    for (const [name, entry] of defs) {
      if (!(name in liveOverrides)) values[name] = computeValue(entry, urlOverrides);
    }
  });
}

/**
 * Register a flag with default `def` and optional metadata (`{ type, desc, values, min, max }`).
 * Applies any URL `?opt=...` / `#...&opt=...` override (unless a live `setFlags` override is active).
 */
export function defineFlag(name, def, opts = {}) {
  syncUrl();
  const prev = defs.get(name);
  const mergedOpts = opts && typeof opts === 'object' ? { ...opts } : {};
  const type = inferType(def, mergedOpts);
  const entry = {
    name,
    def,
    type,
    opts: mergedOpts,
  };
  // Preserve prior real definition if re-called with undefined default.
  if (prev && def === undefined && prev.def !== undefined) {
    entry.def = prev.def;
    entry.type = prev.type;
    entry.opts = { ...prev.opts, ...mergedOpts };
  }
  defs.set(name, entry);
  const next = computeValue(entry);
  values[name] = next;
  return next;
}

/** Fast direct lookup; auto-registers unseen flags (applying any URL override). */
export function flag(name, def) {
  const v = values[name];
  if (v !== undefined) return v;
  if (name in values && def === undefined) return undefined;
  return defineFlag(name, def);
}

/** Update one or more flag values live (for in-session `--toggle` A/B without page reload). */
export function setFlags(patch) {
  if (!patch || typeof patch !== 'object') return getFlags();
  syncUrl();
  const changed = Object.create(null);
  for (const [name, raw] of Object.entries(patch)) {
    const entry = defs.get(name);
    let next;
    if (raw === undefined) {
      delete liveOverrides[name];
      next = entry ? computeValue(entry) : undefined;
    } else if (entry) {
      next = coerce(raw, entry.def, entry.type, entry.opts);
      liveOverrides[name] = next;
    } else {
      const type = inferType(raw, null);
      const auto = { name, def: undefined, type, opts: {} };
      defs.set(name, auto);
      next = coerce(raw, undefined, type, auto.opts);
      liveOverrides[name] = next;
    }
    const had = name in values;
    const prev = values[name];
    if (next === undefined && !entry) delete values[name];
    else values[name] = next;
    const hasNow = name in values;
    if (had !== hasNow || (hasNow && !Object.is(prev, next))) changed[name] = next;
  }
  store.notify(changed);
  return getFlags();
}

/**
 * Reset all live flag overrides.
 * By default resets registered flags to their defaults (`def`); pass `{ keepUrl: true }` to re-apply URL `?opt=` overrides.
 */
export function resetFlags(opts = {}) {
  const keepUrl = !!(opts && opts.keepUrl);
  for (const k of Object.keys(liveOverrides)) delete liveOverrides[k];
  const changed = Object.create(null);
  store.reset(keepUrl, (urlOverrides) => {
    for (const [name, entry] of defs) {
      const prev = values[name];
      const next = keepUrl ? computeValue(entry, urlOverrides) : entry.def;
      if (entry.def === undefined && !keepUrl) {
        delete values[name];
        defs.delete(name);
        if (prev !== undefined) changed[name] = undefined;
      } else {
        values[name] = next;
        if (!Object.is(prev, next)) changed[name] = next;
      }
    }
  });
  store.notify(changed);
  return getFlags();
}

/** Plain snapshot of all current flag values. */
export function getFlags() {
  return { ...values };
}

/** Metadata snapshot of all registered flags. */
export function flagDefs() {
  const urlOverrides = store.raw();
  const out = {};
  for (const [name, entry] of defs) {
    out[name] = {
      name,
      def: entry.def,
      type: entry.type,
      value: values[name],
      source: name in liveOverrides ? 'live' : name in urlOverrides ? 'url' : 'default',
      ...entry.opts,
    };
  }
  return out;
}

/** Subscribe to live flag changes; returns an unsubscribe function. */
export function onFlagsChange(cb) {
  return store.subscribe(cb);
}

// Initialize URL overrides once at module load (safe no-op in plain Node).
syncUrl(true);
