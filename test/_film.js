// _film.js — a film of a flow that nobody solved, for the tests of what keeps them (film-pack.test.js, film-store.test.js).
/** A flow of some streams that sway and come round, on w by h cells. */
export function streams(w, h, shots, wide = 0.05) {
  const data = new Float32Array(2 * w * h * shots);
  let i = 0;
  for (let s = 0; s < shots; s++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++, i += 2) {
    const a = (2 * Math.PI * s) / shots, u = (x + 0.5) / w - 0.4 - 0.1 * Math.sin(a), v = (y + 0.5) / h - 0.6 + 0.08 * Math.cos(2 * a), much = Math.exp(-(u * u + 0.3 * v * v) / (wide * wide)) * (1 + 0.5 * Math.sin(a + 1));
    data[i] = 0.4 * much - 0.02; data[i + 1] = -1.3 * much * (0.5 + v);
  }
  return { period: 6, side: [w, h], shots, start: 1.25, data };
}
