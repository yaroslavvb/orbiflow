// cut-shape.mjs — the shape that the scissors cut (src/body-figure.js, src/body-pillow.js), as a page shows it.
//
// Until Thu 24 Dec 2026 the scissors put bare balls, spikes, necks and tubes in the surface's place, and the checks read them off
// stage.pose: pieces, ends, rimC, tubes. Now they cut the page's own closed shape. stage.pose has one piece then, with no ends,
// and what the shape says of itself is in stage.pose.named (src/page-body.js): the names of its ends and the numbers of its cuts,
// what a tap on it means, and the shape itself with few points, as it stands at the time.
//
//   shapeOf(page) -> null where no such shape stands there; else { size, radius, names, numbers, pieces }
//        size      how far its farthest point is from its middle
//        names     { f0: { x, at, sign }, 'c1-': … }: the point that each name marks (x), where the name stands (at), and whether a
//                  sign stands there and no name (a crown's corner)
//        numbers   { c1: { x, at, whole } }: the same of the cuts
//        pieces    what hangs together of it: [{ mid, points, its, rims }]: how many points, where they are, and its rims, each a list of
//                  points. A rim is an edge that has nothing beyond it: that of a cut into another piece, or a mirror's or a funnel's.
//                  The two rims of a cut round a handle belong to one piece, and are not told here: the shape with few points has them as one
//   pointOn(page, key), onScreen(page, x) -> [x, y] on the screen: of the point that a name marks, or of the middle of a cut's gap (c1), where
//                  the eye is nearest to it; and of any point of the stage's world
//   gapOf(shape), pieceOf(shape, key), mouthOf(shape, key), turnedApart(a, b), movedBy(a, b): how its pieces stand, and how they went between two
//                  readings (each told below)
//   watchShape(page), then watched(page) -> { at, seen }: the names' points picture by picture, from before a press until the pieces stand;
//                  stands(page) -> the shape, once it stands
//   lookAt(page, name), lookedApart(page, a, b), colorsBy(page, x, px), nearestEye(page, points): of the Surface's sharp picture
//   inColor(page, rgb) -> { n, at }: how many pixels of that picture are of the color (however light or dark), and the middle of them, css px: a Twist's line and beads
// A length here is a share of the shape's size where nothing else is said.

export const shapeOf = (page) => page.evaluate(() => {
  const S = window.orbiflow.stage, P = S.pose, own = P && P.named;
  if (!own || !own.marks || !own.shade) return null;
  const e = S.eye(), marks = own.marks({ f: e.map((v) => -v) }), s = own.shade(), at = (i) => [s.pos[3 * i], s.pos[3 * i + 1], s.pos[3 * i + 2]];
  const names = {}, numbers = {};
  for (const q of marks) if (q.number) numbers['c' + q.c] = { x: q.x, at: q.at, whole: !!q.whole }; else if (!names[q.key] || names[q.key].sign) names[q.key] = { x: q.x, at: q.at, sign: !!q.order };
  // what hangs together, by its triangles; and an edge that an odd number of them have is an edge of the shape
  const tree = (n) => { const up = Array.from({ length: n }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; return { find, join: (a, b) => { up[find(a)] = find(b); } }; };
  const all = tree(s.n), edge = tree(s.n), has = new Map(), pieces = new Map(), mid = [0, 0, 0];
  for (let k = 0; k < s.tri.length; k++) {
    const a = s.tri[k], b = s.tri[k % 3 === 2 ? k - 2 : k + 1], key = a < b ? a * 1048576 + b : b * 1048576 + a;
    all.join(a, b); has.set(key, (has.get(key) || 0) + 1);
  }
  for (const i of new Set(s.tri)) { const r = all.find(i); if (!pieces.has(r)) pieces.set(r, { mid: [0, 0, 0], points: 0, rims: new Map(), its: [] }); const p = pieces.get(r); p.points++; p.its.push(i); at(i).forEach((v, k) => { p.mid[k] += v; }); }
  const ends = new Set();
  for (const [key, n] of has) if (n % 2) { const a = Math.floor(key / 1048576), b = key % 1048576; edge.join(a, b); ends.add(a).add(b); }
  for (const i of ends) { const p = pieces.get(all.find(i)), r = edge.find(i); if (!p.rims.has(r)) p.rims.set(r, []); p.rims.get(r).push(at(i)); }
  for (let i = 0; i < s.n; i++) at(i).forEach((v, k) => { mid[k] += v / s.n; });
  let size = 0;
  for (let i = 0; i < s.n; i++) { const p = at(i); size = Math.max(size, Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2])); }
  return {
    size, radius: P.radius, names, numbers,
    pieces: [...pieces.values()].map((p) => ({ mid: p.mid.map((v) => v / p.points), points: p.points, rims: [...p.rims.values()].filter((r) => r.length > 2), its: p.its.map(at) })),
  };
});

/** Where the point x of the stage's world is on the screen. */
export const onScreen = (page, x) => page.evaluate((x) => { const S = window.orbiflow.stage, r = S.canvas.getBoundingClientRect(), q = S.project(x); return q ? [r.left + q.x, r.top + q.y] : null; }, x);
export const pointOn = async (page, key) => { const s = await shapeOf(page), p = s && (s.names[key] || s.numbers[key]); return p ? onScreen(page, p.x) : null; };

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** How far the pieces of the shape are from one another where they are nearest, along their rims, in shares of its size. */
export function gapOf({ size, pieces }) {
  let least = Infinity;
  pieces.forEach((p, i) => pieces.slice(i + 1).forEach((q) => { for (const a of p.rims.flat()) for (const b of q.rims.flat()) least = Math.min(least, far(a, b)); }));
  return least / size;
}
/** The number of the piece that a name's point is on. */
export function pieceOf({ names, pieces }, key) {
  let best = -1, least = Infinity;
  pieces.forEach((p, i) => { for (const x of p.its) { const d = far(x, names[key].x); if (d < least) { least = d; best = i; } } });
  return best;
}
/** Between two readings, a and b: the most that the line from one cone point to another of the same piece (as b has them) has turned, degrees; and the farthest that a name's point went, in shares of the size. */
export function turnedApart(a, b, names = a.names, now = b.names) {
  const keys = Object.keys(names).filter((k) => k[0] === 'f' && now[k]), on = Object.fromEntries(keys.map((k) => [k, pieceOf(b, k)]));
  let turn = 0, way = 0;
  for (const k of keys) {
    way = Math.max(way, far(names[k].x, now[k].x) / a.size);
    for (const l of keys) {
      if (l <= k || on[l] !== on[k]) continue;
      const u = names[l].x.map((v, i) => v - names[k].x[i]), v = now[l].x.map((w, i) => w - now[k].x[i]), c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      turn = Math.max(turn, (Math.atan2(Math.hypot(...c), u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) * 180) / Math.PI);
    }
  }
  return { turn, way };
}

/**
 * The way of the shape, picture by picture: watched before a press, and read when the pieces stand (watched). Until then the page itself says that nothing moves: a cut opens in the stage's own
 * time, some 0.9 s (body-figure.js, OPENS), and state().moving knows nothing of it.
 */
export const watchShape = (page) => page.evaluate(() => {
  const w = window.__shape = { on: true, seen: [], step: -1 }, S = window.orbiflow.stage;
  const tick = () => {
    if (!w.on) return;
    const own = S.pose && S.pose.named;
    if (own && own.marks) { const names = {}; for (const q of own.marks({ f: S.eye().map((v) => -v) })) if (!q.number && !q.order) names[q.key] = { x: q.x.slice() }; w.seen.push(names); }
    requestAnimationFrame(tick);
  };
  tick();
});
/** Its pieces stand where they come to: two readings a sixth of a second apart are alike. */
export async function stands(page) {
  let was = null;
  for (let i = 0; i < 60; i++) {
    const s = await shapeOf(page), now = s && JSON.stringify([s.names, s.pieces.map((p) => p.mid)]);
    if (s && now === was) return s;
    was = now;
    await page.waitForTimeout(170);
  }
  return shapeOf(page);
}
export const watched = async (page) => { const at = await stands(page); return { at, seen: await page.evaluate(() => { const w = window.__shape; w.on = false; window.__shape = null; return w.seen; }) }; };

/** Between two readings, the farthest that any name's point and the middle of any piece went, in shares of the size. */
export const movedBy = (a, b) => Math.max(...Object.keys(a.names).map((k) => (b.names[k] ? far(a.names[k].x, b.names[k].x) : Infinity)), ...a.pieces.map((p, i) => (b.pieces[i] ? far(p.mid, b.pieces[i].mid) : Infinity))) / a.size;
/** The Surface's own picture, sharp, kept in the page under a name; and what share of the figure's pixels are another color in two of them. */
export const lookAt = (page, name) => page.evaluate((name) => {
  const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas');
  o.width = c.width; o.height = c.height;
  const g = o.getContext('2d', { willReadFrequently: true });
  S.expose({ ...S.view }); g.drawImage(c, 0, 0);
  (window.__looks ??= {})[name] = g.getImageData(0, 0, o.width, o.height).data;
}, name);
export const lookedApart = (page, a, b) => page.evaluate(([a, b]) => {
  const A = window.__looks[a], B = window.__looks[b];
  let on = 0, off = 0;
  for (let i = 0; i < A.length; i += 4) if (A[i + 3] > 128 || B[i + 3] > 128) { on++; if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) + Math.abs(A[i + 3] - B[i + 3]) > 24) off++; }
  return on ? off / on : 1;
}, [a, b]);

/** The pixels of the Surface's sharp picture that are of the color rgb (0 to 1 each, or 'hi': that of what is chosen), in whatever light: how many, their middle, and `its`: a word for which they are. */
export const inColor = (page, rgb) => page.evaluate((rgb) => {
  const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas'), want = rgb === 'hi' ? Array.from(S.theme.hi) : rgb, top = Math.max(...want), w = want.map((v) => v / top), k = c.width / c.getBoundingClientRect().width;
  o.width = c.width; o.height = c.height;
  const g = o.getContext('2d', { willReadFrequently: true });
  S.expose({ ...S.view }); g.drawImage(c, 0, 0);
  const d = g.getImageData(0, 0, o.width, o.height).data, its = [];
  let x = 0, y = 0;
  for (let i = 0; i < d.length; i += 4) {
    const m = Math.max(d[i], d[i + 1], d[i + 2]);
    if (d[i + 3] < 200 || m < 60 || Math.max(Math.abs(d[i] / m - w[0]), Math.abs(d[i + 1] / m - w[1]), Math.abs(d[i + 2] / m - w[2])) > 0.13) continue;
    const q = i / 4; its.push(q); x += (q % o.width) / k; y += Math.floor(q / o.width) / k;
  }
  return { n: its.length, at: [x / its.length, y / its.length], its };
}, rgb);

/** The open end of a mirror or a funnel: the rim of the shape that is nearest to the point its name marks, and the way out to it. */
export function mouthOf({ names, pieces }, key) {
  let rim = null, piece = null, least = Infinity;
  for (const p of pieces) for (const r of p.rims) for (const x of r) { const d = far(x, names[key].x); if (d < least) { least = d; rim = r; piece = p; } }
  if (!rim) return null;
  const mean = (L) => L.reduce((s, p) => s.map((v, k) => v + p[k] / L.length), [0, 0, 0]), mid = mean(rim), from = piece.mid, L = far(mid, from), u = mid.map((v, k) => (v - from[k]) / L);
  const place = (x) => { const d = x.map((v, k) => v - from[k]), t = d[0] * u[0] + d[1] * u[1] + d[2] * u[2]; return { t: t / L, r: Math.hypot(...d.map((v, k) => v - t * u[k])) }; };
  const all = piece.its.map((x) => ({ x, ...place(x) })), rings = [];
  for (let k = 6; k < 14; k++) { const its = all.filter((q) => q.t >= k / 14 && q.t < (k + 1) / 14); if (its.length > 3) rings.push({ t: (k + 0.5) / 14, r: its.reduce((s, q) => s + q.r / its.length, 0) }); }
  const lip = rim.reduce((s, x) => s + place(x).r / rim.length, 0), neck = rings.reduce((a, b) => (b.r < a.r ? b : a));
  return { lip, neck: neck.r, mid, on: all.filter((q) => q.t > (neck.t + 1) / 2 && q.t < 0.97).map((q) => q.x) };
}
/** Of these points of the shape the one that is nearest to the eye. */
export const nearestEye = async (page, points) => { const e = await page.evaluate(() => Array.from(window.orbiflow.stage.eye())); return points.reduce((a, b) => (b[0] * e[0] + b[1] * e[1] + b[2] * e[2] > a[0] * e[0] + a[1] * e[1] + a[2] * e[2] ? b : a)); };
/** The colors of the Surface's picture, sharp, within px of a point of the stage's world: [[r, g, b, a], …]. */
export const colorsBy = (page, x, px) => page.evaluate(([x, px]) => {
  const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas');
  S.expose({ ...S.view });
  const k = c.width / c.getBoundingClientRect().width, q = S.project(x), n = Math.round(px * k), out = [];
  o.width = o.height = 2 * n + 1;
  const g = o.getContext('2d', { willReadFrequently: true });
  g.drawImage(c, n - Math.round(q.x * k), n - Math.round(q.y * k));
  const d = g.getImageData(0, 0, o.width, o.height).data;
  for (let i = 0; i < d.length; i += 4) out.push([d[i], d[i + 1], d[i + 2], d[i + 3]]);
  return out;
}, [x, px]);
