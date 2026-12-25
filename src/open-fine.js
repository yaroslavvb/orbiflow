// open-fine.js — the light tile that is drawn for every copy (open-shape.js, flat) in smaller triangles: on the globe, and where a copy turns over a mirror of the disc. Pure: no DOM, no GL.
//
// The corners of a copy stand where they belong, and a triangle's sides go straight from corner to corner. Where the picture bends the tile that is not where they belong: on the globe a long side lies below it, and
// a copy that turns over a mirror of the disc stands upright first, where all of it is seen as a sliver along the arc of its side. A long side of a triangle went straight from end to end of that arc then, up to 17 px
// outside of the copy, and what the pattern has there, a hundredfold as far away, was seen as a fringe of specks along the tile as each copy set off (∗∞∞∞∞).
//
// And the same few triangles, chosen so that they lie side by side in every copy of the disc:
//
//   settled({ uv, tri })  -> { uv, tri }: a tile of Poincaré's disc, its inner sides turned until no circle through the corners of a triangle holds a corner of the one beside it (Delaunay's). A motion of the disc
//                          carries circles to circles, so what is so in the tile's own picture is so in every copy, and no triangle turns over there. A triangle long and thin beside a side of the tile did:
//                          the side is bent another way in each copy, and the triangles go straight. Under Plain a sliver of the one colour lay on the other, beyond a mirror: of ∗2∗ on 837 of its 1,200 copies,
//                          up to 15,000 square pixels at his iPad's size (seen on Thu 24 Dec 2026)
//   finer({ kappa, lift, flat, unit }, { uv, tri }, long, most)  -> { uv, tri }, or null where it takes more than `most` points or a side goes half round the globe
//        long   no side of a triangle is longer: on the globe as it goes through it, in the disc as it is drawn, of its radius

/** So near to a circle, or to a line, a corner lies on it: the two ways to part four such corners are as good. */
const ON_IT = 1e-13;
export function settled({ uv, tri }) {
  const T = Array.from(tri), by = new Map(), key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a), other = (t, a, b) => { for (let k = 0; k < 3; k++) { const v = T[3 * t + k]; if (v !== a && v !== b) return v; } return -1; };
  const area = (a, b, c) => (uv[2 * b] - uv[2 * a]) * (uv[2 * c + 1] - uv[2 * a + 1]) - (uv[2 * b + 1] - uv[2 * a + 1]) * (uv[2 * c] - uv[2 * a]);
  /** Does the circle through a, b and c, which run round to the left, hold d? */
  const holds = (a, b, c, d) => {
    const [[ax, ay, aa], [bx, by, bb], [cx, cy, cc]] = [a, b, c].map((i) => { const x = uv[2 * i] - uv[2 * d], y = uv[2 * i + 1] - uv[2 * d + 1]; return [x, y, x * x + y * y]; });
    return ax * (by * cc - bb * cy) - ay * (bx * cc - bb * cx) + aa * (bx * cy - by * cx) > ON_IT;
  };
  const beside = (a, b) => by.get(key(a, b)), swap = (a, b, from, to) => { const l = beside(a, b); l[l.indexOf(from)] = to; };
  for (let t = 0; 3 * t < T.length; t++) for (let k = 0; k < 3; k++) { const a = T[3 * t + k], b = T[3 * t + (k + 1) % 3], l = beside(a, b); if (l) l.push(t); else by.set(key(a, b), [t]); }
  // (each turn brings the two nearer to it, and none is undone. The count is for numbers that have given out)
  for (let todo = [...by.keys()], left = 40 * T.length; todo.length && left--;) {
    const k = todo.pop(), l = by.get(k);
    if (l?.length !== 2) continue;
    const [s, t] = l, i = Math.floor(k / 65536), j = k % 65536, c = other(s, i, j), d = other(t, i, j), [a, b] = area(i, j, c) > 0 ? [i, j] : [j, i];
    if (!holds(a, b, c, d) || !(area(d, b, c) > ON_IT && area(c, a, d) > ON_IT)) continue;
    // (a c b and b d a become c d b and d c a)
    by.delete(k); by.set(key(c, d), [s, t]);
    swap(a, c, s, t); swap(b, d, t, s);
    T.splice(3 * s, 3, d, b, c); T.splice(3 * t, 3, c, a, d);
    todo.push(key(a, c), key(c, b), key(b, d), key(d, a));
  }
  return { uv, tri: tri.constructor.from(T) };
}

/** Every side that is too long is halved, for the two triangles that have it alike, until none is. */
export function finer(plane, { uv, tri }, long, most) {
  const at = [], half = new Map(), out = [], todo = Array.from(tri), round = plane.kappa < 0, seen = [];
  const put = (p) => { at.push(p[0], p[1], p[2]); const [x, y] = plane.flat(p); seen.push(x, y); return at.length / 3 - 1; };
  for (let i = 0; i < uv.length; i += 2) { at.push(...plane.lift(uv[i], uv[i + 1])); seen.push(uv[i], uv[i + 1]); }
  const longer = (a, b) => (round
    ? (at[3 * a] - at[3 * b]) ** 2 + (at[3 * a + 1] - at[3 * b + 1]) ** 2 + (at[3 * a + 2] - at[3 * b + 2]) ** 2
    : (seen[2 * a] - seen[2 * b]) ** 2 + (seen[2 * a + 1] - seen[2 * b + 1]) ** 2) > long * long;
  const mid = (a, b) => {
    const key = a < b ? a * 65536 + b : b * 65536 + a, had = half.get(key);
    if (had !== undefined) return had;
    let of = -1;
    if (longer(a, b)) {
      const sum = [0, 1, 2].map((k) => at[3 * a + k] + at[3 * b + k]);
      of = round && Math.hypot(...sum) <= 0.05 ? NaN : put(round ? sum.map((v) => v / Math.hypot(...sum)) : plane.unit(sum));
    }
    half.set(key, of);
    return of;
  };
  while (todo.length) {
    const c = todo.pop(), b = todo.pop(), a = todo.pop(), p = mid(a, b), q = mid(b, c), r = mid(c, a), n = (p >= 0) + (q >= 0) + (r >= 0);
    if (at.length > 3 * most || p !== p || q !== q || r !== r) return null;
    if (!n) out.push(a, b, c);
    else if (n === 3) todo.push(a, p, r, p, b, q, r, q, c, p, q, r);
    else {
      // (turned so that the side that is whole, or the only one that is halved, is the last)
      const [x, y, z, s, t] = n === 2 ? (r < 0 ? [a, b, c, p, q] : p < 0 ? [b, c, a, q, r] : [c, a, b, r, p]) : (r >= 0 ? [a, b, c, r] : p >= 0 ? [b, c, a, p] : [c, a, b, q]);
      if (n === 2) todo.push(s, y, t, x, s, t, x, t, z); else todo.push(x, y, s, y, z, s);
    }
  }
  return { uv: Float32Array.from(seen), tri: Uint16Array.from(out) };
}
