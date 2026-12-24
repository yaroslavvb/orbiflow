// A piece of the pattern that goes behind the globe (src/disc-paint-sphere.js, turnOf and addLimbArc): what is painted of it is the part in sight, and its border runs along the globe's
// rim on the piece's own side. Until Thu 24 Dec 2026 that side was told by the middle of what lies behind, and a piece with one corner there could take the whole rim: one tone filled
// the globe on the first picture after Unfold had come to its end on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { swapGlobals } from './_dom.js';

const R = 200, X = 320, Y = 240;
/** A path that knows how much it goes round: the area to its left, in the picture's own frame (y down). */
class Path {
  constructor() { this.area = 0; this.arcs = 0; this.at = null; this.from = null; }
  to(x, y) { if (this.at) this.area += (this.at[0] * y - x * this.at[1]) / 2; this.at = [x, y]; }
  moveTo(x, y) { this.closePath(); this.at = this.from = [x, y]; }
  lineTo(x, y) { this.to(x, y); }
  quadraticCurveTo(a, b, x, y) { this.to(a, b); this.to(x, y); }
  arc(x, y, r, from, till, back = false) {
    this.arcs++;
    const TAU = 2 * Math.PI, by = back ? -((((from - till) % TAU) + TAU) % TAU) : (((till - from) % TAU) + TAU) % TAU, n = 200;
    for (let i = 0; i <= n; i++) { const a = from + (by * i) / n; this.to(x + r * Math.cos(a), y + r * Math.sin(a)); }
  }
  closePath() { if (this.from) { this.to(...this.from); this.from = null; } }
}
/** What the painter fills for one piece of the pattern on the globe. */
function painted(pts, middle) {
  const fills = [], ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'fill' ? (p) => { if (p instanceof Path) fills.push(p); } : /^create/.test(k) ? () => ({ addColorStop() {} }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  const page = swapGlobals({ Path2D: Path, window: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) } });
  try {
    createSpherePainter(null).paintSphereGlobe(ctx, {
      o: { colors: ['#0072B2'], sphereCommas: { polys: [{ pts, center: middle, colorIdx: 0 }] } }, scS: { cones: [] }, viewS: [1, 0, 0, 0, 1, 0, 0, 0, 1], nS: 0, W: 640, H: 480, cx: X, cy: Y, Rpx: R, collarWmax: () => 11,
      dark: false, ground: '#fff', edge: '#000', ink: '#222', isFluid: false, marksOff: true, commaStats: { round: 0, plain: 0 }, markStats: { n: {}, big: {}, dots: 0 },
    });
  } finally { page.restore(); }
  return fills;
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v) => v.map((x) => x / Math.hypot(...v));
/** A piece with n corners, none further from its middle than r (its sides go straight on the globe), about a middle that lies at the angle `down` from the eye. back: told the other way round. */
function pieceOf(n, r, down, round, back) {
  const c = unit([Math.sin(down) * Math.cos(round), Math.sin(down) * Math.sin(round), Math.cos(down)]), u = unit(cross(Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], c)), v = cross(c, u), pts = [];
  const corner = (k) => { const a = (2 * Math.PI * k) / n + round * 3; return c.map((_, d) => Math.cos(r) * c[d] + Math.sin(r) * (Math.cos(a) * u[d] + Math.sin(a) * v[d])); };
  for (let k = 0; k < n; k++) { const a = corner(k), b = corner(k + 1); for (let i = 0; i < 12; i++) pts.push(unit(a.map((x, d) => x + (i / 12) * (b[d] - x)))); }
  return { pts: back ? pts.reverse() : pts, c, sides: Array.from({ length: n }, (_, k) => cross(corner(k), corner(k + 1))) };
}
/** How much of the picture it has: by the places of the globe's disc, each asked whether the piece is there. */
function seenOf({ sides }) {
  let n = 0; const N = 240;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = (2 * i + 1) / N - 1, y = (2 * j + 1) / N - 1, q = 1 - x * x - y * y; if (q > 0 && sides.every((s) => dot(s, [x, y, Math.sqrt(q)]) > 0)) n++; }
  return (n * 4) / (N * N);
}

test('a piece that the rim cuts is painted as far as it is in sight, whichever way round it is told, and however little of it lies behind', () => {
  let cut = 0, large = 0;
  for (const n of [3, 4, 5]) for (const r of [0.3, 0.7, 1.05]) for (let k = 0; k < 14; k++) {
    // (from one that just touches the rim to one of which hardly anything is left)
    const down = Math.PI / 2 - r * (0.98 - (k / 13) * 1.7), piece = pieceOf(n, r, down, 0.4 + 0.9 * k, k % 2 === 1);
    const behind = piece.pts.filter((p) => p[2] < 0).length, runs = piece.pts.filter((p, i) => p[2] < 0 && !(piece.pts.at(i - 1)[2] < 0)).length;
    if (!behind || behind === piece.pts.length || runs !== 1) continue;
    const seen = seenOf(piece), fills = painted(piece.pts, piece.c);
    if (piece.c[2] < -0.25) { assert.equal(fills.length, 0); continue; }                    // (its middle lies far behind: it is left out)
    const area = Math.abs(fills.at(-1).area) / (R * R);
    assert.ok(fills.length === 1 && fills[0].arcs === 1, `${n} corners, ${r}: ${fills.length} pieces painted, ${fills[0]?.arcs} arcs`);
    assert.ok(Math.abs(area - seen) < 0.01 + 0.02 * seen, `${n} corners ${r} out, its middle ${down.toFixed(2)} down: ${area.toFixed(3)} painted, ${seen.toFixed(3)} in sight (the whole globe is 3.142)`);
    cut++; if (seen > 1) large++;
  }
  assert.ok(cut > 80 && large >= 10, `${cut} pieces were cut, ${large} of them large`);
});
