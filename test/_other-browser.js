// What a browser with another engine makes of the page's numbers: its sines and roots are off in the last place. (Node has Chrome's engine, but not all of Chrome's sines: Safari and Chrome differ too.)

/** What `does()` gives there, off by up to `ulps` in the last place: always the same one for the same number. */
export function elsewhere(seed, does, ulps = 1) {
  const names = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'exp', 'expm1', 'log', 'log1p', 'pow', 'hypot', 'cbrt'], was = names.map((k) => Math[k]);
  const at = new Float64Array(1), half = new Int32Array(at.buffer);
  names.forEach((k, i) => { Math[k] = (...a) => { const v = was[i](...a); at[0] = v; return Number.isInteger(v) || !Number.isFinite(v) ? v : v * (1 + (((Math.imul(half[0] ^ seed ^ i, 0x5bd1e995) >>> 13) % (2 * ulps + 1)) - ulps) * Number.EPSILON); }; });
  try { return does(); } finally { names.forEach((k, i) => { Math[k] = was[i]; }); }
}
