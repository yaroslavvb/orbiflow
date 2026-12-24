// open-seams.mjs — the sides of a tile that a surface opens into, and of its first copies: has each of them a line in the picture that the eye tells from what lies on either side of it?
//
// His note of Tue 15 Dec 2026, 09:55, on ∞∞∞ in the Jets: "some of the seams are not visible, so I think maybe I need to improve my rendering so that the seams are always visible when unfolding". The page's own
// meter answered that of the sheet of paper, from the lines that were handed to its renderer (src/unfold-seam-meter.js). Since Thu 24 Dec 2026 the stage draws the edges of the page's own figure on the card
// (src/open-edges.js), and it is asked of the picture.
import path from 'node:path';
import { here } from '../harness.mjs';
import { boxOf } from './opens.mjs';

const apply = (M, [x, y, z]) => [0, 3, 6].map((r) => M[r] * x + M[r + 1] * y + M[r + 2] * z);

/** Where along a side it is asked: not in its middle, where the mark of a half turn stands on it, nor by its ends, where others begin. */
const AT = [0.14, 0.3, 0.7, 0.86], FINE = 40;

/**
 * Where the sides lie, by the page's own sources, as unfold.probe takes places. tile: of the tile alone (0), or of the pattern (1), where the sides of the tile's own neighbours are told too.
 * -> { own, copies }, lists of sides, each a line of FINE + 1 places (null where one is on the far side of the globe)
 */
export async function sidesOf(sig, tile) {
  const page = (file) => import(path.join(here, '..', 'src', file)), [MODEL, OPEN, BODY] = await Promise.all([page('model.js'), page('open-unfold.js'), page('body-figure.js')]);
  const m = MODEL.makeModel(MODEL.parseSignature(sig));
  for (const _ of OPEN.makeOpen(m));
  const shape = OPEN.openShape(m, BODY.printedNow(m, null)), { kappa, uv, edges: { flat }, copies, pole = 1 } = shape, eye = shape.camera(tile);
  // (the disc is told as it is seen, and so is the globe; a place of the plane in the tile's own frame: gl3-printed.js, `spot`)
  const seen = (M, k) => {
    const x = uv[2 * k], y = uv[2 * k + 1], r = x * x + y * y;
    if (!kappa) return apply(M, [x, y, 1]).slice(0, 2);
    const q = apply(eye, apply(M, kappa > 0 ? [2 * x, 2 * y, 1 + r] : [(2 * x) / (1 + r), (2 * y) / (1 + r), (1 - r) / (1 + r)]));
    return kappa > 0 ? [q[0] / (q[2] + pole * (1 - r)), q[1] / (q[2] + pole * (1 - r))] : q[2] > 0.15 ? q.slice(0, 2) : null;
  };
  // (a side is a run of stretches, one after the other; and of a side that is one straight stretch the places between its ends are told by those)
  const runs = [];
  for (let i = 0; i < flat.kind.length; i++) { const [a, b] = [flat.ends[2 * i], flat.ends[2 * i + 1]], last = runs.at(-1); if (last && last.kind === flat.kind[i] && last.points.at(-1) === a) last.points.push(b); else runs.push({ kind: flat.kind[i], points: [a, b] }); }
  const lines = (M) => runs.map(({ points }) => {
    const P = points.map((k) => seen(M, k)), n = P.length - 1;
    return Array.from({ length: FINE + 1 }, (_, k) => { const i = Math.min(n - 1, Math.floor((k * n) / FINE)), f = (k * n) / FINE - i; return P[i] && P[i + 1] ? [0, 1].map((c) => P[i][c] + f * (P[i + 1][c] - P[i][c])) : null; });
  });
  const beside = tile ? Array.from({ length: copies.count }, (_, i) => i).filter((i) => i && copies.depth(i) === 1) : [];
  return { own: lines([1, 0, 0, 0, 1, 0, 0, 0, 1]), copies: beside.flatMap((i) => lines(copies.at(i, 1))) };
}

/**
 * What is seen on the sides `asked`, at four places of each: how strong the line is there, which is how far its colour is from what lies three px to either side of it, the nearer of the two, by the channel
 * of 255 that differs most. Not asked is a place that is out of the box or by its foot, and one that has another of the lines `all` beside it, some px away, as in the tip of a tile that runs out to the
 * rim: there it is told from that one, and not from the print. -> { sides: on how many of them it is asked somewhere, places: how many they have, on: the strengths where it is asked, the least first }
 */
export async function linesAt(P, asked, all = asked) {
  const shot = await boxOf(P);
  return P.evaluate(async ([asked, all, AT, FINE, b64]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const o = document.createElement('canvas'); o.width = img.width; o.height = img.height;
    const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const box = document.getElementById('stage3').getBoundingClientRect(), nav = document.getElementById('unf-nav').getBoundingClientRect(), foot = nav.height ? nav.top - box.top : box.height;
    const { data: d } = g.getImageData(0, 0, o.width, o.height), k = o.width / box.width, stand = (l) => l.map((q) => (q ? window.orbiflow.unfold.probe([q[0], q[1], 0]).screen : null)), lines = all.map(stand);
    const at = (x, y) => { const i = 4 * (Math.round(y * k) * o.width + Math.round(x * k)); return [d[i], d[i + 1], d[i + 2]]; }, off = (a, b) => Math.max(...a.map((v, c) => Math.abs(v - b[c])));
    const from = ([x, y], l) => { let least = Infinity; for (let i = 0; i + 1 < l.length; i++) if (l[i] && l[i + 1]) { const [ax, ay] = l[i], dx = l[i + 1][0] - ax, dy = l[i + 1][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); least = Math.min(least, Math.hypot(ax + t * dx - x, ay + t * dy - y)); } return least; };
    const on = [], sides = new Set();
    for (const l of asked.map(stand)) for (const f of AT) {
      const i = Math.round(f * FINE), [u, s, v] = [l[i - 1], l[i], l[i + 1]];
      if (!s || !u || !v || !(s[0] > 12 && s[1] > 12 && s[0] < box.width - 12 && s[1] < foot - 12)) continue;
      const long = Math.hypot(v[0] - u[0], v[1] - u[1]);
      if (!(long > 1e-3) || lines.some((other) => { const far = from(s, other); return far > 1.2 && far < 8; })) continue;
      const n = [-(v[1] - u[1]) / long, (v[0] - u[0]) / long], tap = (t) => at(s[0] + t * n[0], s[1] + t * n[1]), left = tap(-3), right = tap(3);
      sides.add(l);
      on.push(Math.max(...[-1, -0.5, 0, 0.5, 1].map((t) => { const c = tap(t); return Math.min(off(c, left), off(c, right)); })));
    }
    return { sides: sides.size, places: asked.length * AT.length, on: on.sort((x, y) => x - y) };
  }, [asked, all, AT, FINE, shot]);
}
