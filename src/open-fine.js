// open-fine.js — the light tile that is drawn for every copy (open-shape.js, flat) in smaller triangles: on the globe, and where a copy turns over a mirror of the disc. Pure: no DOM, no GL.
//
// The corners of a copy stand where they belong, and a triangle's sides go straight from corner to corner. Where the picture bends the tile that is not where they belong: on the globe a long side lies below it, and
// a copy that turns over a mirror of the disc stands upright first, where all of it is seen as a sliver along the arc of its side. A long side of a triangle went straight from end to end of that arc then, up to 17 px
// outside of the copy, and what the pattern has there, a hundredfold as far away, was seen as a fringe of specks along the tile as each copy set off (∗∞∞∞∞).
//
//   finer({ kappa, lift, flat, unit }, { uv, tri }, long, most)  -> { uv, tri }, or null where it takes more than `most` points or a side goes half round the globe
//        long   no side of a triangle is longer: on the globe as it goes through it, in the disc as it is drawn, of its radius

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
