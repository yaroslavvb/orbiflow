// marks-chosen.test.js — the glow of what the scissors have chosen, among the marks that are larger since his note of Mon 28 Dec 2026, 12:18 (marks.js, markGlow): it goes with the mark toward the rim, and none lies over the next one's.
// (It was as wide round every mark: 9.2 px on a phone, where the outer ones are 3 px from their middle and 10 px from one another. A chosen P2 of 237 was one yellow ring there. And the rings that say where a chosen handle or cusp has its
// commas were no smaller than 16 px across however far out: a band on the rim of o22, and clumps about each point of order 3 of 23∞.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisc } from '../src/disc.js';
import { framesOf } from '../src/commas.js';
import { I3 } from '../src/hyp.js';
import { markGlowInk, markMost, markUnits } from '../src/marks.js';
import { featuresOf, makeModel, parseSignature } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { mirrorCorners, ordersWith, sceneByFeature } from '../src/scene-by-feature.js';
import { DEVICES } from '../tools/lib/devices.mjs';
import { fakeCanvas, swapGlobals } from './_dom.js';

const noop = () => {}, DARK = { theme: 'dark', dark: true, ink: '#e8e8ee', ground: '#000000' };
/** The pictures of his screens, and the one of the note. */
const PICTURES = [...DEVICES.filter((d) => d.host === 'pages').map(({ viewport: v }) => (v.width < 600 ? [v.width - 22, v.width - 22] : [v.width, v.height])), [2020, 1387]];

/** A path as rows of places. */
class Path {
  constructor() { this.rows = []; }
  moveTo(x, y) { this.rows.push((this.row = [[x, y]])); }
  lineTo(x, y) { if (this.row) this.row.push([x, y]); else this.moveTo(x, y); }
  quadraticCurveTo(a, b, x, y) { const [x0, y0] = this.row.at(-1); for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t; this.row.push([u * u * x0 + 2 * u * t * a + t * t * x, u * u * y0 + 2 * u * t * b + t * t * y]); } }
  arc(x, y, r, a, b) { for (let i = 0; i <= 24; i++) this.lineTo(x + r * Math.cos(a + ((b - a) * i) / 24), y + r * Math.sin(a + ((b - a) * i) / 24)); }
  closePath() { if (this.row) this.row.push([...this.row[0]]); } rect() {} addPath(p) { this.rows.push(...p.rows); }
}
/** A row with a place every so often on its sides too. */
const dense = (row) => row.flatMap(([x, y], i) => { const [u, v] = row[i + 1] || [x, y], n = Math.max(1, Math.ceil(Math.hypot(u - x, v - y) / 1.5)); return Array.from({ length: n }, (_, j) => [x + ((u - x) * j) / n, y + ((v - y) * j) / n]); });
/** The page's pane with no graphics card, W by H, and what is stroked on its canvas in the glow's ink: [{ row, width }…]. */
function pane(t, W, H) {
  const glows = [], st = { lineWidth: 1, strokeStyle: '' }, rect = () => ({ left: 0, top: 0, width: W, height: H }); let path = new Path();
  const own = { beginPath() { path = new Path(); }, stroke(p) { if (st.strokeStyle === markGlowInk(true)) for (const row of (p instanceof Path ? p : path).rows) glows.push({ row, width: st.lineWidth }); }, clearRect() { glows.length = 0; }, measureText: (s) => ({ width: 7 * s.length }), createRadialGradient: () => ({ addColorStop: noop }), createLinearGradient: () => ({ addColorStop: noop }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) };
  for (const k of ['moveTo', 'lineTo', 'arc', 'closePath', 'quadraticCurveTo', 'rect']) own[k] = (...a) => path[k](...a);
  const ctx = new Proxy(own, { get: (o, k) => (k in o ? o[k] : k in st ? st[k] : noop), set: (o, k, v) => { st[k] = v; return true; } }), of = (c) => fakeCanvas({ ctx2d: () => c, width: W, height: H, getBoundingClientRect: rect, removeEventListener: noop, setPointerCapture: noop, releasePointerCapture: noop });
  const page = swapGlobals({ document: { createElement: () => of(new Proxy({}, { get: (o, k) => (k in own ? (k === 'stroke' ? noop : own[k]) : noop), set: () => true })) }, window: { devicePixelRatio: 1, addEventListener: noop, matchMedia: () => ({ matches: false }), innerWidth: W, innerHeight: H }, requestAnimationFrame: () => 1, cancelAnimationFrame: noop, Path2D: Path });
  t.after(() => page.restore());
  const D = createDisc(of(ctx)); D.setChainGLEnabled?.(false);
  return { D, glows, end: () => page.restore() };
}

test('no glow of a chosen feature lies over another copy\'s, in any chart and at each of his screens, and in the middle of the picture it is as wide as ever', (t) => {
  let n = 0;
  for (const [W, H] of PICTURES) {
    const { D, glows, end } = pane(t, W, H), most = markMost(W, H);
    for (const sig of ['237', '*642', '23i', '2,3,13', '2223', 'o22', 'oo']) {
      const m = makeModel(parseSignature(sig)), feats = featuresOf(m), corners = mirrorCorners(m), all = feats.length + corners.length, frames = framesOf(m, feats.map(() => 0)), sc = sceneByFeature(scene(m, 5, { cache: false }), m, feats, new Map(feats.map((x) => [x.key, x])), frames);
      for (const chart of ['disc', 'klein', 'uhp', 'band']) for (let f = 0; f < all; f++) {
        D.kind = 'H'; D.setChart(chart, 0); D.setZoom(1);
        D.draw({ kind: 'H', model: m, scene: sc, colors: Array(all).fill('#8899aa'), names: Array(all).fill(null), collar: [], commas: { polys: [], frames: frames.concat(corners.map(() => I3)), size: [] }, orders: ordersWith(feats, corners), markUnit: markUnits(sc.cones, all, true), print: 'jets', fluid: true, marks: true, rest: true, sel: { cones: new Set([f]), cuts: new Set() }, ...DARK });
        const list = glows.map(({ row: r, width }) => { const row = dense(r), mid = [0, 1].map((i) => row.reduce((s, q) => s + q[i], 0) / row.length); return { row, width, mid, far: Math.max(...row.map((q) => Math.hypot(q[0] - mid[0], q[1] - mid[1]))) + width / 2 }; }), said = `${sig}, feature ${f}, ${chart}, ${W} by ${H}`;
        assert.ok(list.length > 0, `${said}: no glow`);
        n += list.length;
        for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) {
          const a = list[i], b = list[j], apart = Math.hypot(a.mid[0] - b.mid[0], a.mid[1] - b.mid[1]);
          // (the mark of the order 13 is a ring, whose two sides have it)
          if (apart < 1 || apart > a.far + b.far) continue;
          // (and a handle's rings are all there, the smallest side by side at the rim, as they were)
          if (feats[f]?.kind === 'port' && Math.max(a.width, b.width) <= Math.round(0.324 * most) / 2) continue;
          let near = Infinity; for (const p of a.row) for (const q of b.row) near = Math.min(near, Math.hypot(p[0] - q[0], p[1] - q[1]));
          // (Klein's disc is squeezed toward its rim: there two rings of a cusp touch)
          assert.ok(near > (a.width + b.width) / 2 - (chart === 'klein' ? 3 : 0.6), `${said}: two glows ${a.width} and ${b.width} px wide lie ${near.toFixed(1)} px from one another at ${a.mid.map(Math.round)}`);
        }
        const widest = Math.max(...list.map((g) => g.width));
        assert.ok(widest <= 0.92 * most + 0.25 && widest >= (feats[f] && !Number.isFinite(feats[f].order) ? 0.15 * most - 0.25 : 0.55 * most), `${said}: the widest is ${widest} px`);
      }
    }
    end();
  }
  assert.ok(n > 2000, `${n} glows`);
});
