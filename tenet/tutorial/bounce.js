// bounce.js — hard balls in a box, and nothing else: a ball goes straight on at one speed until it meets a wall or another ball.
// Balls of equal mass that meet change over the parts of their speeds that lie along the line between their centres; no energy
// is lost. Nothing is drawn towards an end, and no colour is asked about: the law does not know which ball is red.
//
// It goes from one meeting to the next, whose moment is the root of a quadratic, so there is no time step and no overlap.
//
// Knock after knock makes a small error larger, by as many as fourteen digits until the end of a film. So little is left of the sixteen
// that a browser's numbers have: with those the blue balls of the two larger films end askew. The places, the moments and the speeds are
// whole numbers here, of units of 2^-128, which is 38 digits, and the same in every browser. Its own numbers only say which meeting comes next.
const F = 128n, bits = new DataView(new ArrayBuffer(8));
/** One of the browser's numbers as such a whole one, exactly; and the other way, rounded. */
export function big(x) {
  if (!x) return 0n;
  bits.setFloat64(0, x); const w = bits.getBigUint64(0), e = (w >> 52n) & 2047n, m = (w & ((1n << 52n) - 1n)) | (1n << 52n), s = e - 1075n + F, v = s >= 0n ? m << s : m >> -s;
  return x < 0 ? -v : v;
}
export function num(v) { const u = v < 0n ? -v : v, k = Math.max(0, u.toString(2).length - 64), z = Number(u >> BigInt(k)) * 2 ** (k - Number(F)); return v < 0n ? -z : z; }
/** A number from its digits, such as -0.0123; and its digits, so many of them. */
export const read = (s) => { const [a, b = ''] = s.replace('-', '').split('.'), v = (BigInt(a + b) << F) / 10n ** BigInt(b.length); return s.startsWith('-') ? -v : v; };
export function write(v, digits = 32) { const u = v < 0n ? -v : v, one = 10n ** BigInt(digits), s = ((u * one + (1n << (F - 1n))) >> F).toString().padStart(digits + 1, '0'); return `${v < 0n ? '-' : ''}${s.slice(0, -digits)}.${s.slice(-digits)}`; }

const mul = (a, b) => (a * b) >> F, div = (a, b) => (a << F) / b;
function root(v) { if (v <= 0n) return 0n; const n = v << F; let x = 1n << BigInt((n.toString(2).length + 1) >> 1); for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; } }

/** Lets the balls run for the time T from the places x and with the speeds v (whole numbers, x and y of each ball in turn). It gives one meeting after the other,
 *  [when, ball, ball, places], or −1 in place of the second ball at a side wall and −2 at floor or ceiling; in `places` those that meet have their new ones. At the end it returns x and v. */
export function* bouncing({ x, v, r, half, T }) {
  const N = x.length / 2, X = x.slice(), V = v.slice(), at = new Array(N).fill(0n), lim = half.map((h) => big(h) - big(r)), D2 = mul(2n * big(r), 2n * big(r)); // where each ball was last, when, and how it goes since
  const px = Float64Array.from(X, num), pv = Float64Array.from(V, num), pt = new Float64Array(N), l = lim.map(num), d2 = num(D2), when = new Float64Array(N), whom = new Int32Array(N);
  let now = 0;
  const pair = (i, j) => {
    const p = now - pt[i], q = now - pt[j], u = pv[2 * i] - pv[2 * j], w = pv[2 * i + 1] - pv[2 * j + 1], a = px[2 * i] + pv[2 * i] * p - px[2 * j] - pv[2 * j] * q, b = px[2 * i + 1] + pv[2 * i + 1] * p - px[2 * j + 1] - pv[2 * j + 1] * q, k = a * u + b * w;
    if (k >= 0) return Infinity;
    const c = a * a + b * b - d2, z = k * k - (u * u + w * w) * c; return z <= 0 ? Infinity : now + Math.max(0, c / (Math.sqrt(z) - k));
  };
  const look = (i) => { // whom does it meet next?
    when[i] = Infinity; whom[i] = i;
    for (const k of [0, 1]) { const s = pv[2 * i + k], t = s ? Math.max(now, pt[i] + ((s > 0 ? l[k] : -l[k]) - px[2 * i + k]) / s) : Infinity; if (t < when[i]) { when[i] = t; whom[i] = -1 - k; } }
    for (let j = 0; j < N; j++) if (j !== i) { const t = pair(i, j); if (t < when[i]) { when[i] = t; whom[i] = j; } if (t < when[j]) { when[j] = t; whom[j] = i; } }
  };
  const bring = (i, t) => { for (const m of [2 * i, 2 * i + 1]) X[m] += mul(V[m], t - at[i]); at[i] = t; }, see = (i) => { pt[i] = num(at[i]); for (const m of [2 * i, 2 * i + 1]) { px[m] = num(X[m]); pv[m] = num(V[m]); } };
  for (let i = 0; i < N; i++) look(i);
  for (;;) {
    let i = 0;
    for (let k = 1; k < N; k++) if (when[k] < when[i]) i = k;
    if (!(when[i] < T)) break;
    const j = whom[i]; now = when[i];
    if (j < 0) { const m = 2 * i - 1 - j, wall = lim[-1 - j]; bring(i, at[i] + div((V[m] > 0n ? wall : -wall) - X[m], V[m])); V[m] = -V[m]; see(i); }
    else {
      const both = at[i] > at[j] ? at[i] : at[j]; bring(i, both); bring(j, both); // seen from one moment, they touch after h
      const u = V[2 * i] - V[2 * j], w = V[2 * i + 1] - V[2 * j + 1], a = X[2 * i] - X[2 * j], b = X[2 * i + 1] - X[2 * j + 1], k = mul(a, u) + mul(b, w), c = mul(a, a) + mul(b, b) - D2, h = div(c, root(mul(k, k) - mul(mul(u, u) + mul(w, w), c)) - k);
      bring(i, both + h); bring(j, both + h);
      const A = X[2 * i] - X[2 * j], B = X[2 * i + 1] - X[2 * j + 1], p = div(mul(u, A) + mul(w, B), mul(A, A) + mul(B, B)), P = mul(p, A), Q = mul(p, B); // what they change over
      V[2 * i] -= P; V[2 * i + 1] -= Q; V[2 * j] += P; V[2 * j + 1] += Q; see(i); see(j);
    }
    yield [now, i, j, px];
    // look again for the two that met, and for all that were to meet one of them
    const again = []; for (let k = 0; k < N; k++) if (k === i || k === j || whom[k] === i || (j >= 0 && whom[k] === j)) again.push(k);
    for (const k of again) when[k] = Infinity;
    for (const k of again) look(k);
  }
  for (let i = 0; i < N; i++) bring(i, big(T));
  return { x: X, v: V };
}

/** The same in one go: all meetings [when, ball, ball], and the end. */
export function run(balls) { const law = bouncing(balls), hits = []; for (;;) { const { done, value } = law.next(); if (done) return { hits, ...value }; hits.push(value.slice(0, 3)); } }
