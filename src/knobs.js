// knobs.js — flat, policy-free quality-knob registry (`?q=name:val,...` or hash `q=...`).
// Holds ordered quality levels per knob, dynamic active values (`setKnob`), and forced overrides (`forceKnobs` / `?q=`).
// Contains NO adaptive policy or governor logic; hot-path `knob(name)` is a single null-prototype lookup.

import { createUrlParamStore, yesOrNo } from './url-param-store.js';

const defs = new Map();                  // name -> { name, levels, def }
const active = Object.create(null);      // dynamic values set by setKnob / setKnobs
const forced = Object.create(null);      // forced overrides (from ?q= or forceKnobs)
const explicitForced = new Set();        // keys forced via forceKnobs()
const effective = Object.create(null);   // fast direct lookup cache: forced > active > def
const store = createUrlParamStore({
  paramName: 'q',
  allowBare: false,
  getSnapshot: getKnobs,
});

function nearestNumber(levels, num) {
  let best = levels[0];
  let bestD = Math.abs(levels[0] - num);
  for (let i = 1; i < levels.length; i++) {
    const d = Math.abs(levels[i] - num);
    if (d < bestD) { best = levels[i]; bestD = d; }
  }
  return best;
}

function coerceLevel(levels, raw) {
  if (levels.includes(raw)) return { ok: true, value: raw };
  const allNums = levels.every((v) => typeof v === 'number');
  if (typeof raw === 'number') {
    if (Number.isFinite(raw) && allNums) return { ok: true, value: nearestNumber(levels, raw) };
    return { ok: false };
  }
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return { ok: false };
    const lm = /^L(\d+)$/i.exec(s);
    if (lm) {
      const idx = Math.min(Math.max(0, Number(lm[1])), levels.length - 1);
      return { ok: true, value: levels[idx] };
    }
    if (levels.includes(s)) return { ok: true, value: s };
    const said = yesOrNo(s);
    if (said !== null && levels.includes(said)) return { ok: true, value: said };
    const n = Number(s);
    if (Number.isFinite(n)) {
      if (levels.includes(n)) return { ok: true, value: n };
      if (allNums) return { ok: true, value: nearestNumber(levels, n) };
    }
  }
  return { ok: false };
}

function recompute(name) {
  const entry = defs.get(name);
  if (name in forced) effective[name] = forced[name];
  else if (name in active) effective[name] = active[name];
  else if (entry) effective[name] = entry.def;
  else delete effective[name];
  return effective[name];
}

function syncUrl(force = false) {
  return store.sync(force, (urlForcedRaw) => {
    // Remove prior URL-only forced overrides before applying the new URL.
    for (const k of Object.keys(forced)) {
      if (!explicitForced.has(k)) delete forced[k];
    }
    for (const [name, entry] of defs) {
      if (!explicitForced.has(name) && name in urlForcedRaw) {
        const r = coerceLevel(entry.levels, urlForcedRaw[name]);
        if (r.ok) forced[name] = r.value;
      }
      recompute(name);
    }
  });
}

/**
 * Register a quality knob with an ordered list of allowed `levels` (highest quality at L0).
 * Optional `def` defaults to `levels[0]`. Applies any forced `?q=name:val` / `#...&q=name:L1` URL override.
 */
export function defineKnob(name, levels, def) {
  if (!Array.isArray(levels) || levels.length === 0) {
    throw new TypeError(`defineKnob("${name}") requires a non-empty levels array`);
  }
  syncUrl();
  const copy = levels.slice();
  let resolvedDef = copy[0];
  if (def !== undefined) {
    const r = coerceLevel(copy, def);
    if (!r.ok) throw new RangeError(`defineKnob("${name}") default ${JSON.stringify(def)} does not match levels`);
    resolvedDef = r.value;
  }
  const entry = { name, levels: copy, def: resolvedDef };
  defs.set(name, entry);

  if (name in active) {
    const r = coerceLevel(copy, active[name]);
    if (r.ok) active[name] = r.value;
    else delete active[name];
  }
  const urlForcedRaw = store.raw();
  if (explicitForced.has(name) && name in forced) {
    const r = coerceLevel(copy, forced[name]);
    if (r.ok) forced[name] = r.value;
    else { delete forced[name]; explicitForced.delete(name); }
  } else if (name in urlForcedRaw) {
    const r = coerceLevel(copy, urlForcedRaw[name]);
    if (r.ok) forced[name] = r.value;
  }
  return recompute(name);
}

/** Fast direct lookup: returns forced override if set, else current active value, else default. */
export function knob(name) {
  return effective[name];
}

function applyPatch(patch, map, onSet, onClear) {
  if (!patch || typeof patch !== 'object') return getKnobs();
  syncUrl();
  const changed = Object.create(null);
  for (const [name, raw] of Object.entries(patch)) {
    const prev = effective[name];
    const had = name in effective;
    const entry = defs.get(name);
    if (raw === null || raw === undefined) {
      delete map[name];
      if (onClear) onClear(name);
    } else if (entry) {
      const r = coerceLevel(entry.levels, raw);
      if (r.ok) { map[name] = r.value; if (onSet) onSet(name); }
    } else {
      map[name] = raw;
      if (onSet) onSet(name);
    }
    const next = recompute(name);
    const hasNow = name in effective;
    if (had !== hasNow || (hasNow && !Object.is(prev, next))) changed[name] = next;
  }
  store.notify(changed);
  return getKnobs();
}

/** Set the dynamic (non-forced) active value for a single knob. */
export function setKnob(name, val) {
  setKnobs({ [name]: val });
  return effective[name];
}

/** Set dynamic (non-forced) active values for multiple knobs at once. */
export function setKnobs(patch) {
  return applyPatch(patch, active);
}

/** Force one or more knobs to override any dynamic `setKnob` value (pass `null`/`undefined` to unforce a key). */
export function forceKnobs(patch) {
  return applyPatch(patch, forced, (n) => explicitForced.add(n), (n) => explicitForced.delete(n));
}

/** Clear forced overrides (all of them by default, or only the named keys if an array is passed). */
export function clearForcedKnobs(names) {
  const keys = names ? [...names] : Object.keys(forced);
  const changed = Object.create(null);
  for (const name of keys) {
    if (!(name in forced)) continue;
    const prev = effective[name];
    delete forced[name];
    explicitForced.delete(name);
    const next = recompute(name);
    if (!Object.is(prev, next)) changed[name] = next;
  }
  store.notify(changed);
  return getKnobs();
}

/** Plain snapshot of all current effective knob values. */
export function getKnobs() {
  return { ...effective };
}

/** Metadata snapshot of all registered knobs. */
export function knobDefs() {
  const out = {};
  for (const [name, entry] of defs) {
    const isForced = name in forced;
    out[name] = {
      name,
      levels: entry.levels.slice(),
      def: entry.def,
      value: effective[name],
      active: name in active ? active[name] : entry.def,
      forced: isForced ? forced[name] : undefined,
      isForced,
    };
  }
  return out;
}

/** Subscribe to effective knob value changes; returns an unsubscribe function. */
export function onKnobsChange(cb) {
  return store.subscribe(cb);
}

// Initialize URL overrides once at module load (safe no-op in plain Node).
syncUrl(true);
