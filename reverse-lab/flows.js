// flows.js — a flow's file: a book (harmonics.js) in few bytes. Used by the page and by everything that makes or measures a flow.
//
// A lawful flow is the same at the partner's place at the mirrored moment, so half of its moments say it all, and what is read back keeps the law to the last digit.
// The numbers are 16-bit, with a scale for each degree l.
//
//   "FLOW" · u8 version 1 · u8 lawful · u16 L · u16 N · f32 × (L + 1): the scales · i16 × moments × count: the numbers, moment by moment (lawful: moments 0 to N / 2)

import { modes } from './harmonics.js';

/** +1 or −1 for each harmonic: v(partner, −t) of a lawful flow is the same number times this. */
export const lawOf = (L) => modes(L).map(([, m]) => (m % 4 ? 1 : -1));

/** book: { L, N, a }. lawful: the law is put on it (the mean of the flow and its mirrored self). */
export function pack({ L, N, a }, { lawful = true } = {}) {
  const list = modes(L), n = list.length, law = lawOf(L), most = lawful ? N / 2 + 1 : N, scale = new Float32Array(L + 1), v = new Float64Array(most * n);
  if (lawful && N % 2) throw new Error('a lawful flow has an even number of moments');
  for (let k = 0; k < most; k++) for (let i = 0; i < n; i++) { const x = a[k * n + i], y = lawful ? 0.5 * (x + law[i] * a[((N - k) % N) * n + i]) : x; v[k * n + i] = y; scale[list[i][0]] = Math.max(scale[list[i][0]], Math.abs(y)); }
  const out = new ArrayBuffer(10 + 4 * (L + 1) + 2 * most * n), d = new DataView(out); 'FLOW'.split('').forEach((c, i) => d.setUint8(i, c.charCodeAt(0))); d.setUint8(4, 1); d.setUint8(5, lawful ? 1 : 0); d.setUint16(6, L, true); d.setUint16(8, N, true);
  scale.forEach((s, l) => d.setFloat32(10 + 4 * l, s, true)); const at = 10 + 4 * (L + 1);
  for (let k = 0; k < most * n; k++) { const s = scale[list[k % n][0]]; d.setInt16(at + 2 * k, s > 0 ? Math.round((32767 * v[k]) / s) : 0, true); }
  return new Uint8Array(out);
}

/** The book in a file's bytes. */
export function unpack(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); if (String.fromCharCode(d.getUint8(0), d.getUint8(1), d.getUint8(2), d.getUint8(3)) !== 'FLOW') throw new Error('not a flow');
  const lawful = !!d.getUint8(5), L = d.getUint16(6, true), N = d.getUint16(8, true), list = modes(L), n = list.length, law = lawOf(L), most = lawful ? N / 2 + 1 : N, at = 10 + 4 * (L + 1), a = new Float32Array(N * n);
  const scale = list.map(([l]) => d.getFloat32(10 + 4 * l, true) / 32767);
  for (let k = 0; k < most; k++) for (let i = 0; i < n; i++) { const x = scale[i] * d.getInt16(at + 2 * (k * n + i), true); a[k * n + i] = x; if (lawful && k > 0 && k < N / 2) a[(N - k) * n + i] = law[i] * x; }
  // (at 0 and at N / 2 a flow is its own mirror: what the law forbids there is nothing already, by the mean in pack)
  return { L, N, a, lawful };
}

/** A film of streams (a Float64Array of numbers for each moment, as bake/ makes them) as a book of N moments up to the degree L. */
export function bookOfFilm(film, list, L, N) {
  const mine = modes(L), at = new Map(list.map(([l, m], i) => [1000 * l + m, i])), a = new Float32Array(N * mine.length);
  for (let k = 0; k < N; k++) { const x = (k * film.length) / N, i = Math.floor(x), f = x - i, p = film[i], q = film[(i + 1) % film.length]; mine.forEach(([l, m], j) => { const s = at.get(1000 * l + m); if (s !== undefined) a[k * mine.length + j] = (1 - f) * p[s] + f * q[s]; }); }
  return { L, N, a };
}
