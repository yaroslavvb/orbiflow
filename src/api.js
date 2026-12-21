// api.js — flat, zero-dep modular registry for the `window.orbiflow` debug/test/perf surface.
// Modules register their own slice via `registerApi(part)` without colliding on a single giant literal in `page.js`.

const api = {};

/**
 * Merge own enumerable properties (values, methods, or getter/setter descriptors) from `part` into the shared API object.
 * Warns and preserves the existing property on accidental duplicate keys unless `{ override: true }` is passed.
 */
export function registerApi(part, opts = {}) {
  if (!part || typeof part !== 'object') return api;
  const override = !!(opts && opts.override);
  for (const key of Object.keys(part)) {
    if (Object.prototype.hasOwnProperty.call(api, key) && !override) {
      console.warn(`[orbiflow.api] duplicate key "${key}" ignored (pass { override: true } to replace)`);
      continue;
    }
    const desc = Object.getOwnPropertyDescriptor(part, key);
    if (!desc) continue;
    Object.defineProperty(api, key, { ...desc, configurable: true });
  }
  return api;
}

/**
 * Attach sub-properties (e.g. `orbiflow.fluid.viscosity`) onto an existing registered API object or function.
 */
export function extendApi(key, part, opts = {}) {
  if (!key || !part || typeof part !== 'object') return api;
  const target = api[key];
  if (!target || (typeof target !== 'object' && typeof target !== 'function')) return api;
  const override = !!(opts && opts.override);
  for (const sub of Object.keys(part)) {
    if (Object.prototype.hasOwnProperty.call(target, sub) && !override) continue;
    const desc = Object.getOwnPropertyDescriptor(part, sub);
    if (!desc) continue;
    Object.defineProperty(target, sub, { ...desc, configurable: true });
  }
  return api;
}

/** Return the shared API object. */
export function getApi() {
  return api;
}

// The page's shutter in frames (orbiflow.motion.set({ shutter }); 0: off, as a measuring tool's sharp pass asks): the
// renderer's exposure of a turn follows it (render3d.js, "The shutter"). Where no page answers, it is on. Unfold and
// Zip it up hand it to their renderers (unfoldview.js, zipview.js).
export const pageShutter = () => {
  try { const m = getApi().motion, v = m && typeof m.get === 'function' ? m.get().shutter : undefined; return Number.isFinite(v) ? v : true; } catch { return true; }
};

/** Attach the shared API object onto `win[name]` (defaults to `globalThis.orbiflow`). */
export function attachApi(win = globalThis, name = 'orbiflow') {
  if (win && typeof win === 'object') win[name] = api;
  return api;
}
