// The ends of the closed shapes that are no ball's and no point's (src/end-spots.js): under the scissors each has its name on the shape, is lit while it is chosen, and is what a tap on it means.
//
// Found on Wed 30 Dec 2026 in a pass over all closed shapes (Hub #664), under his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app": on ∗∗ a press on ∗₁ in the row under the shape, or a tap on the red
// rim itself, did nothing that one saw. The class: every end of every shape that the row offers a key for. A shape that is cut has tests of its own (body-names, body-lit, body-ends).
import test from 'node:test';
import assert from 'node:assert/strict';

import { precoded } from '../tools/jets-list.mjs';
import { pick } from '../tools/lib/devices.mjs';
import { applyView, cutsOf, featuresOf, makeModel, piecesOf, setLen, viewToken } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { keyOf } from '../src/tree.js';
import { createFigureMesh } from '../src/gl3-figure.js';
import { createFigureNames } from '../src/gl3-names.js';
import { meetsFirst, pickFeature } from '../src/gl3-pick.js';
import { endSpots, litLines } from '../src/end-spots.js';
import { standing } from '../src/gl3-printed.js';
import { printedNow } from '../src/body-figure.js';
import { figureOf } from '../src/printed-shapes.js';
import { createPageBody } from '../src/page-body.js';
import { createPageSurfaceViews } from '../src/page-surface-views.js';
import { HOME_EYE } from '../src/round-plate.js';
import { axesOf, viewOf } from '../src/turn.js';
import { strandsOnRims } from '../src/strand-rails.js';
import { classAlong } from '../src/weave.js';
import { weaveOn } from '../src/page-weave.js';
import { conesOf, cornerFeats, cornerSpots } from '../src/rim.js';
import { scene } from '../src/pattern.js';
import { PLANES, apply } from '../src/three-planes.js';
import { mul } from '../src/hyp.js';
import { wovenOn } from '../src/weave-copies.js';
import { swapGlobals } from './_dom.js';

/** The catalogue, and one of each kind that only a typed name opens. */
const TYPED = ['*2x', '*22x', '*ix', 'f*', 'fx', '9*', '9.', '*9.', '**2'];
const ALL = [...new Set([...precoded(), ...TYPED])];
// (the page's own table for the checks is told of each of these pages in turn: api.js)
const { warn } = console;
console.warn = (...said) => { if (!/duplicate key/.test(said[0])) warn(...said); };
const pieces = (m) => { const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }; return pose(build(view), view); };
/** Those whose figure is no ball: a tube, a band, a strip, a rosette or a plate. */
const CLASS = ALL.filter((k) => { const m = makeModel(k); return m.kind !== 'B' && pieces(m).pieces.some((p) => p.own?.length); });
const TH = { front: [0.42, 0.74, 0.7], back: [0.88, 0.78, 0.52], ink: [0.93, 0.93, 0.95], hi: [1, 0.84, 0.25], cut: [0.2, 0.7, 0.7], mirror: [0.9, 0.2, 0.2] };

/** The shape as the page has it on the stage under the scissors, in a print or under Plain: { m, S: the pose, feats, record: the printed shape, null under Plain } */
const known = new Map();
function shown(k, plain = false, change = null) {
  const word = `${k}|${plain}`;
  if (!change && known.has(word)) return known.get(word);
  const m = makeModel(k);
  change?.(m);
  const page = { view: { m }, layout: { mainTab: 'surface', decomposing: true }, print: { unpainted: plain, kind: 'quotient', cut: 'own' }, figure: { phases: [] }, choice: { sel: [], pv: null, active: null }, pane: {} };
  const parts = { stage: { keepLast() {} }, theme: { isDark: () => true }, guests: { unfNow: () => null, zipNow: () => null }, meters: { getSkipLog: () => null, markViewSwitch() {}, fidelity: { resetMetrics() {}, suppress() {} } }, layout: { both: () => false, shown3: () => true }, print: { syncTorus() {} }, url: { address() {} } };
  parts.body = createPageBody({ page, parts });
  const views = (parts.surfaceViews = createPageSurfaceViews({ page, parts, dom: { $: () => null } }));
  views.load(); parts.body.take();
  const S = views.drawing()?.pose ?? pieces(m);
  const shape = { m, S, N: S.named ?? S, feats: featuresOf(m).filter((x) => x.kind !== 'sphere'), record: S.model ? printedNow(m, null) : null };
  if (!change) known.set(word, shape);
  return shape;
}
const deco = (feats, ...on) => { const by = new Map(feats.map((x) => [x.key, x])); return { selected: new Set(on), port: (key) => { const x = by.get(key); return x ? { name: x.name, color: [0, 1, 1], order: x.order } : null; }, name: (f) => feats[f]?.name ?? '', color: () => [0, 1, 1], order: (f) => feats[f]?.order ?? 0, cutNo: () => '' }; };

const FOV = 0.5, PANE = [900, 900], sub = (a, b) => a.map((v, i) => v - b[i]), off = (a, b) => Math.hypot(...sub(a, b));
/** The stage's eye on a figure, in a pane (gl3.js, matrices): the figure is as large in one as it is high. */
function eyeOn({ centre = [0, 0, 0], radius = 1.6 }, az = HOME_EYE.az, el = HOME_EYE.el, [W, H] = PANE) {
  const { r, u, e } = axesOf(viewOf(az, el, 0)), dist = (radius / Math.sin(FOV / 2)) * 1.02, eye = centre.map((v, i) => v + e[i] * dist), k = 1 / Math.tan(FOV / 2), near = Math.max(0.05, dist - 3.5 * radius), far = dist + 3.5 * radius;
  const P = [(k * H) / W, 0, 0, 0, 0, k, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0], V = [r[0], u[0], e[0], 0, r[1], u[1], e[1], 0, r[2], u[2], e[2], 0, ...[r, u, e].map((a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2])), 1];
  const VP = Float32Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, q) => s + P[4 * q + (i % 4)] * V[4 * Math.floor(i / 4) + q], 0));
  const project = (p) => { const [x, y, , w] = [0, 1, 2, 3].map((j) => VP[j] * p[0] + VP[4 + j] * p[1] + VP[8 + j] * p[2] + VP[12 + j]); return w > 1e-6 ? { x: (x / w / 2 + 0.5) * W, y: (0.5 - y / w / 2) * H, w } : null; };
  return { cam: { eye, r, u, e, f: e.map((v) => -v), VP, P, dist, tg: centre }, project, rectW: W, rectH: H, fov: FOV };
}
/** The mesh that the stage lays for it, with these ends chosen. */
function mesh({ S, N, feats, record }, ...on) {
  const fig = createFigureMesh();
  fig.clear();
  fig.lay(S.model ? S : N, deco(feats, ...on), TH, { cuff: 1, coarse: false, printed: record, tubeLines: [] });
  return fig;
}
/** The points of the mesh in the colour of what is chosen. */
const lit = (fig) => { const out = []; for (let i = 0; i < fig.pn; i++) if (TH.hi.every((v, c) => Math.abs(fig.pverts[12 * i + 6 + c] - v) < 1e-5)) out.push([fig.pverts[12 * i], fig.pverts[12 * i + 1], fig.pverts[12 * i + 2]]); return out; };
const DOC = { document: { createElement: () => ({ style: {}, className: '', textContent: '', insertAdjacentHTML() {}, remove() {} }) }, requestAnimationFrame: () => 1 };
/** The names on it, for an eye: what a tap on each means, by its key, the corners' own places, and which are lit. */
function namesOn({ S, N, feats }, at, ...on) {
  const told = [], names = createFigureNames({ style: {}, appendChild(el) { told.push(el); } }, FOV), D = deco(feats, ...on);
  names.look(at.cam, at.rectW, at.rectH); names.tell(N, D, S.radius, N.shade?.() ?? null); names.place(false);
  return { boxes: names.boxes(() => ({ left: 0, top: 0 })), corners: names.corners(N, D).flat(), lit: told.filter((el) => /\bis-on\b/.test(el.className)).map((el) => el.textContent) };
}
/** What a tap means, as the page's chosen ends have it (page-stage.js, endOf). */
const meant = (e) => (!e ? null : keyOf(e.f !== undefined ? { f: e.f } : e.k !== undefined && e.kind !== 'cross' ? { k: e.k } : e.s !== undefined ? { c: e.c, s: e.s } : { c: e.c }));
const tapAt = (x, y, shape, at, fig, more = {}) => meant(pickFeature(x, y, { pose: shape.N, ...at, met: (way) => meetsFirst(at.cam.eye, way, { at: fig.pverts, stride: 12, corners: fig.pidx, n: fig.piSolid, balls: fig.balls }), ...more }));
const EYES = [[HOME_EYE.az, HOME_EYE.el], [HOME_EYE.az + 1.1, 0.6], [HOME_EYE.az + 2.4, -0.4], [HOME_EYE.az + 3.6, 0.3], [HOME_EYE.az + 5, -0.9], [HOME_EYE.az, 1.4]];

test('the class: tubes, bands, strips, rosettes and round plates, each with the ends that the row has keys for', () => {
  for (const k of ['**', '*x', 'ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i', '.', '5.', '*.', '*5.', '*', '2*', '9*', '*2x', 'f*']) assert.ok(CLASS.includes(k), k);
  for (const k of CLASS) {
    const m = makeModel(k), own = pieces(m).pieces.flatMap((p) => p.own ?? []), spots = pieces(m).pieces.flatMap(endSpots);
    assert.deepEqual(spots.map((q) => q.key), own.map((q) => q.key), `${k}: every end of its own has a place`);
    for (const { on, end, lines, name } of spots) { assert.equal(on, keyOf(end)); assert.ok(lines.length && lines.every((l) => l.points.length > 1 && l.points.flat().every(Number.isFinite)), `${k}, ${on}`); assert.ok(name === null || name.at.every(Number.isFinite)); }
  }
});

test('every end that the row offers has its name on the shape, in a print and under Plain, and a tap on the name is that end', () => {
  const page = swapGlobals(DOC), dead = [];
  try {
    for (const k of CLASS) for (const plain of [false, true]) {
      const shape = shown(k, plain), seen = new Map();
      if (figureOf(shape.m)) continue;                                        // (a shape that is cut)
      for (const [az, el] of EYES) for (const b of namesOn(shape, eyeOn(shape.S, az, el)).boxes) { seen.set(meant(b.end), b); }
      for (const x of shape.feats) if (!seen.has(keyOf(x.end))) dead.push(`${k}${plain ? ' plain' : ''} ${x.name}`);
    }
    assert.deepEqual(dead, []);
  } finally { page.restore(); }
});

test('and each is seen as the shape opens, in a pane as high as that of any of his screens', () => {
  // (a name stands so many px beyond its end, and in a high pane that is nearer to it: the ∞ of 2∗∞ and of ∗22∞ stood behind the sheet there, on his laptop alone. Thu 31 Dec 2026)
  const page = swapGlobals(DOC), dead = [];
  try {
    for (const { id, viewport: { height } } of pick('all')) for (const k of CLASS) {
      const shape = shown(k); if (figureOf(shape.m)) continue;
      const seen = new Set(namesOn(shape, eyeOn(shape.S, HOME_EYE.az, HOME_EYE.el, [Math.min(1345, 1.25 * height), height])).boxes.map((b) => meant(b.end)));
      for (const x of shape.feats) if (!seen.has(keyOf(x.end)) && x.kind !== 'corner') dead.push(`${k}: ${x.name}, ${id}`);
    }
    assert.deepEqual(dead, []);
  } finally { page.restore(); }
});

test('the name of an end that is chosen is lit, and no other; and it stands clear of the rail that it names', () => {
  const page = swapGlobals(DOC); let rails = 0;
  try {
    for (const k of CLASS) for (const plain of [false, true]) {
      const shape = shown(k, plain), at = eyeOn(shape.S, HOME_EYE.az, HOME_EYE.el, [1345, 1082]); if (figureOf(shape.m)) continue;
      const { boxes, lit } = namesOn(shape, at); assert.deepEqual(lit, [], k);
      for (const x of shape.feats) if (boxes.some((b) => meant(b.end) === keyOf(x.end))) assert.deepEqual(namesOn(shape, at, keyOf(x.end)).lit, [x.name], `${k}${plain ? ' plain' : ''}`);
      // (with no room for the rail, which is some 9 px thick on his laptop either way of its line, the name stood on the red)
      const { pverts: P, pn } = mesh(shape);
      for (const q of shape.N.pieces.flatMap(endSpots)) {
        const b = boxes.find((o) => meant(o.end) === q.on); if (!q.name || !b || !q.lines.some((l) => l.rail)) continue;
        const mid = [(b.left + b.right) / 2, (b.top + b.bottom) / 2], on = [];
        for (let i = 0; i < pn; i++) if (TH.mirror.every((v, c) => Math.abs(P[12 * i + 6 + c] - v) < 1e-5)) { const s = at.project([P[12 * i], P[12 * i + 1], P[12 * i + 2]]); if (Math.abs(s.x - mid[0]) < (b.right - b.left) / 2 - 3 && Math.abs(s.y - mid[1]) < 6) on.push(s); }
        assert.equal(on.length, 0, `${k}${plain ? ' plain' : ''}: the name of ${q.key} stands on its rail`); rails++;
      }
    }
    assert.ok(rails > 15, `${rails} rails`);
  } finally { page.restore(); }
});

test('an end that is chosen is lit along its line, and no other is; with none chosen nothing is', () => {
  for (const k of CLASS) for (const plain of [false, true]) {
    const shape = shown(k, plain);
    if (figureOf(shape.m)) continue;
    assert.equal(lit(mesh(shape)).length, 0, `${k}: nothing is chosen`);
    const lines = new Map();
    for (const p of shape.N.pieces) for (const q of litLines(p)) lines.set(q.on, [...(lines.get(q.on) ?? []), ...q.lines.flatMap((l) => l.points)]);
    for (const x of shape.feats) {
      const on = keyOf(x.end), its = lines.get(on);
      if (!its) { assert.ok(['cone', 'corner', 'ideal-corner'].includes(x.kind), `${k}: ${x.name} has no line`); continue; }
      const points = lit(mesh(shape, on)), far = (list, q) => list.reduce((d, p) => Math.min(d, off(p, q)), Infinity);
      for (const q of its) assert.ok(far(points, q) < 0.05, `${k}${plain ? ' plain' : ''}: ${x.name} is not lit at ${q.map((v) => v.toFixed(2))}`);
      // (a neck and a bell that are drawn bare are lit as they were)
      if (shape.record) for (const p of points.filter((_, i) => i % 17 === 0)) assert.ok(far(its, p) < 0.2, `${k}: a light of ${x.name} off its line`);
    }
  }
});

test('and what is lit is seen: where a mirror runs out with its shape the light goes as the rail under it does, and is not gone from one end to the other', () => {
  // (the light of a line is told at each of its points how much of it there is, and the mirror of ∗• had two of them alone, at its two ends, where there is nothing left of either: a press on its key lit not one px in a print, until Thu 31 Dec
  // 2026, before it was live)
  let most = 0;
  for (const k of CLASS) {
    const shape = shown(k); if (figureOf(shape.m) || !shape.record) continue;
    for (const x of shape.feats) {
      const on = keyOf(x.end), fig = mesh(shape, on), P = fig.pverts, rings = []; let whole = 0, left = 0;
      for (let i = 0; i < fig.pn; i++) if (TH.hi.every((v, c) => Math.abs(P[12 * i + 6 + c] - v) < 1e-5)) rings.push(i);
      if (!rings.length) continue;                                            // (a point, whose name alone is lit)
      // (eight points to each ring of a line: how much there is of it from one to the next)
      const at = (i) => [0, 1, 2].map((c) => (P[12 * i + c] + P[12 * (i + 4) + c]) / 2);
      for (let j = 8; j < rings.length; j += 8) { const a = rings[j - 8], b = rings[j], long = off(at(a), at(b)); if (b - a !== 8 || long > 1.2) continue; whole += long; left += (long * (P[12 * a + 9] + P[12 * b + 9])) / 2; }
      assert.ok(whole > 0 && left > 0.6 * whole, `${k}: ${x.name} is lit over ${((100 * left) / (whole || 1)).toFixed(0)} hundredths of its line`);
      most++;
    }
  }
  assert.ok(most > 30, `${most} ends`);
});

/** Where the lines `lines` of the pattern, { x, y, tx, ty } and each slid along by all that repeats it, run on the mesh, in the stage's world: the places at which they cross its edges, and its points that lie on them. */
function onMesh(record, { r, u, e }, place, lines, slides) {
  const { pos, tri } = record.mesh.at(1), n = pos.length / 3, P = Array.from({ length: n }, (_, i) => place(i)), out = [], world = (i) => [0, 1, 2].map((c) => r[c] * pos[3 * i] + u[c] * pos[3 * i + 1] + e[c] * pos[3 * i + 2]);
  for (const l of lines) for (const [sx, sy] of slides) {
    const len = Math.hypot(l.tx, l.ty), f = P.map(([x, y]) => ((y - l.y - sy) * l.tx - (x - l.x - sx) * l.ty) / len);
    f.forEach((d, i) => { if (Math.abs(d) < 1e-6) out.push(world(i)); });
    for (let j = 0; j < tri.length; j++) { const p = tri[j], q = tri[j % 3 === 2 ? j - 2 : j + 1], a = f[p], b = f[q]; if (p < q && a * b < 0 && Math.abs(a) > 1e-6 && Math.abs(b) > 1e-6) { const A = world(p), B = world(q); out.push(A.map((v, c) => v + (a / (a - b)) * (B[c] - v))); } }
  }
  return out;
}
/** How far from a line of the shape a place is. */
const offPath = ({ points, closed }, q) => points.reduce((d, a, i) => { const b = points[i ? i - 1 : closed ? points.length - 1 : 0], v = sub(b, a), t = Math.max(0, Math.min(1, v.reduce((s, x, c) => s + x * (q[c] - a[c]), 0) / (v.reduce((s, x) => s + x * x, 0) || 1))); return Math.min(d, off(q, a.map((x, c) => x + t * v[c]))); }, Infinity);

test('the light, the name and the tap of an end are where the pattern has it: ∗₁ is ∗₁ on the shape too, however long that is, and seen turned over', () => {
  let looked = 0;
  for (const k of CLASS) for (const change of [null, (m) => setLen(m, 1, 3.4), (m) => { const v = viewToken(m); applyView(m, v.endsWith('_f') ? v.slice(0, -2) : `${v}_f`); }]) {
    if (makeModel(k).kind !== 'E') continue;
    const { m, N, feats, record } = shown(k, false, change), g = modelOfEuclid(m.st), { uv, places } = record.mesh.at(1), h = record.home, strip = k === '**';
    const place = strip ? (i) => [uv[2 * i], uv[2 * i + 1]] : (i) => [places[3 * i] + h[2], places[3 * i + 1] + h[5]], by = [-2, -1, 0, 1, 2], slides = by.flatMap((a) => (g.v2 ? by : [0]).map((b) => [a * g.v1[0] + b * (g.v2?.[0] ?? 0), a * g.v1[1] + b * (g.v2?.[1] ?? 0)]));
    for (const p of N.pieces) for (const q of endSpots(p)) {
      const { kind } = feats.find((x) => x.key === q.key), c = q.end.c, all = kind === 'mirror' ? g.mirrorLines : kind === 'cross' ? g.glideLines : g.openLines, twice = feats.filter((x) => x.kind === 'end').length > 1;
      if (!all?.length) continue;                                             // (a rosette runs on to every side alike)
      const lines = kind === 'end' ? all.filter((l) => !twice || l.side === (q.key === 'e1' ? -1 : 1)) : all.filter((l) => l.c === undefined || l.c === c);
      const there = onMesh(record, strip ? standing(record) : { r: [1, 0, 0], u: [0, 1, 0], e: [0, 0, 1] }, place, lines, slides), says = `${k}${change ? ', drawn out or turned over' : ''}: ${q.key}`;
      assert.ok(there.length > 8, `${says} is on the shape`);
      for (const w of there) assert.ok(Math.min(...q.lines.map((l) => offPath(l, w))) < 0.03, `${says}: the pattern has it at ${w.map((v) => v.toFixed(2))}, ${Math.min(...q.lines.map((l) => offPath(l, w))).toFixed(3)} beside its line`);
      for (const w of q.lines.flatMap((l) => l.points).filter((_, i) => i % 3 === 0)) assert.ok(there.reduce((d, v) => Math.min(d, off(v, w)), Infinity) < 0.2, `${says}: a line at ${w.map((v) => v.toFixed(2))} where the pattern has none`);
      looked++;
    }
  }
  assert.ok(looked >= 40, `${looked} ends looked at`);
});

test('a tap on the rim, or beside it by a finger\'s width, is the end wherever the rim is seen, and where the shape hides it it is not', () => {
  let taps = 0, hid = 0, wide = 0;
  for (const k of CLASS) for (const plain of [false, true]) {
    const shape = shown(k, plain);
    if (figureOf(shape.m)) continue;
    const fig = mesh(shape);
    for (const [az, el] of EYES.slice(0, 4)) {
      const at = eyeOn(shape.S, az, el), met = (way) => meetsFirst(at.cam.eye, way, { at: fig.pverts, stride: 12, corners: fig.pidx, n: fig.piSolid, balls: fig.balls });
      for (const p of shape.N.pieces) for (const q of endSpots(p)) for (const { points } of q.lines) for (let i = 0; i < points.length; i += Math.ceil(points.length / 9)) {
        const s = at.project(points[i]), way = sub(points[i], at.cam.eye), long = Math.hypot(...way), seen = met(way.map((v) => v / long)) > long - 0.06;
        // (another end of the piece may be as near there, on a band seen edge on)
        const near = shape.N.pieces.flatMap(endSpots).filter((o) => o.key !== q.key && o.lines.some((l) => l.points.some((w, j) => {
          const a = at.project(w), b = at.project(l.points[j ? j - 1 : l.closed ? l.points.length - 1 : 0]), v = [b.x - a.x, b.y - a.y], t = Math.max(0, Math.min(1, ((s.x - a.x) * v[0] + (s.y - a.y) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1)));
          return Math.hypot(s.x - a.x - t * v[0], s.y - a.y - t * v[1]) < 30;
        })));
        if (near.length) continue;
        if (seen) {
          assert.equal(tapAt(s.x, s.y, shape, at, fig), q.on, `${k}${plain ? ' plain' : ''}: a click on ${q.key} at ${az.toFixed(1)}, ${el}`);
          // (past the figure's outline, away from its middle)
          const c = at.project(shape.S.centre ?? [0, 0, 0]), l = Math.hypot(s.x - c.x, s.y - c.y) || 1, x = s.x + (10 * (s.x - c.x)) / l, y = s.y + (10 * (s.y - c.y)) / l;
          assert.equal(tapAt(x, y, shape, at, fig, { touch: true }), q.on, `${k}: a finger 10 px beside ${q.key}`);
          // (and as far from it as a finger may be, but where another end has paled there, which is meant wherever one sees it)
          if (!shape.N.pieces.flatMap(endSpots).some((o) => o.key !== q.key && o.pale)) { assert.equal(tapAt(s.x + 2 * (x - s.x), s.y + 2 * (y - s.y), shape, at, fig, { touch: true }), q.on, `${k}: a finger 20 px beside ${q.key}`); wide++; }
          taps++;
        } else hid++;
      }
    }
  }
  assert.ok(taps > 900 && hid > 60 && wide > 300, `${taps} places of rims that are seen, ${hid} that are not; ${wide} with a finger far from them`);
});

test('a click anywhere on the red of a rail is its mirror, in the Weave too, where the rail stands beside its line, and on a shape that has been brought nearer; and its light goes round it there', () => {
  // (by its line alone, 14 px about that, up to a third of the rail was dead to a click in the Weave on his laptop, and three times nearer up to three fifths of it in any print. Thu 31 Dec 2026, before it was live)
  // (and of a shape that is cut, whose mirrors have their taps from the sheet that ends at them: a quarter of the red was dead there, and in the Weave up to two thirds)
  let clicks = 0, moved = 0, round = 0;
  const CUT = ['o*', '***', '333*', '23*', 'o**'];
  for (const k of [...CLASS, ...CUT]) {
    const shape = shown(k), { S, N, feats, record, m } = shape, isCut = !!figureOf(m), own = isCut ? figureOf(m).mirrors(m).map(({ key, rail }) => ({ on: key, lines: [{ ...rail, rail: true }] })) : N.pieces.flatMap(endSpots); if (!record || isCut !== CUT.includes(k) || !own.some((q) => q.lines.some((l) => l.rail))) continue;
    const sheet = { kappa: record.kappa ?? 0, home: record.home, ...(({ uv, tri }) => ({ uv, tri }))(record.mesh.at(1)) }, W = m.kind === 'H' ? isCut && weaveOn(m) : wovenOn(m);
    const beside = W ? strandsOnRims(sheet, { W, along: (x, y) => classAlong(m, W, x, y), much: () => 1 }) : null;
    for (const on of beside ? [null, beside] : [null]) for (const zoom of [1, 3]) {
      const fig = createFigureMesh(); fig.clear(); fig.lay(S, deco(feats), TH, { cuff: 1, coarse: false, printed: record, beside: on, tubeLines: [] });
      // (his laptop's pane, and the shape as large in it as the stage has it)
      const at = eyeOn({ centre: S.centre, radius: S.radius / zoom }, HOME_EYE.az, HOME_EYE.el, [1345, 1082]), P = fig.pverts, dead = [];
      let first = Infinity; for (let i = fig.linesFrom; i < fig.piSolid; i++) first = Math.min(first, fig.pidx[i]);
      const met = (way) => meetsFirst(at.cam.eye, way, { at: P, stride: 12, corners: fig.pidx, n: fig.piSolid, balls: fig.balls });
      for (let i = first, step = 5 * Math.ceil((fig.pn - first) / 2000); i < fig.pn; i += step) {
        // (each a place on the red, as far as one sees it: not one that is behind, nor where it has gone by more than half)
        const w = [P[12 * i], P[12 * i + 1], P[12 * i + 2]], q = at.project(w), v = sub(w, at.cam.eye), long = Math.hypot(...v);
        if (!q || q.x < 0 || q.y < 0 || q.x > 1345 || q.y > 1082 || P[12 * i + 9] < 0.5 || met(v.map((x) => x / long)) < long - 0.004) continue;
        // (just inside its outline: on the very edge of it a click is beside it)
        const c = [0, 1, 2].map((d) => (P[12 * i + d] + P[12 * (first + 8 * Math.floor((i - first) / 8) + (((i - first) % 8) + 4) % 8) + d]) / 2), mid = at.project(c), x = q.x + 0.06 * (mid.x - q.x), y = q.y + 0.06 * (mid.y - q.y);
        const says = meant(pickFeature(x, y, { pose: N, ...at, met, aside: fig.aside })), rail = own.find((e) => e.on === says)?.lines.some((l) => l.rail);
        clicks++; if (on) moved++; if (!rail) dead.push(`${x.toFixed(0)},${y.toFixed(0)}: ${says}`);
      }
      assert.ok(dead.length < 0.01 * clicks && dead.length < 4, `${k}${on ? ' in the Weave' : ''}, ${zoom} times nearer: ${dead.length} places of the red, the first ${dead.slice(0, 3).join(' ')}`);
      // (and the light of a mirror that is chosen goes round its rail, wherever that lies)
      if (zoom === 1 && !isCut) for (const q of own) {
        const chosen = createFigureMesh(), rails = q.lines.filter((l) => l.rail).map((l) => ({ points: fig.aside(l), closed: l.closed })); if (!rails.length) continue;
        chosen.clear(); chosen.lay(S, deco(feats, q.on), TH, { cuff: 1, coarse: false, printed: record, beside: on, tubeLines: [] });
        const V = chosen.pverts, rings = []; for (let i = 0; i < chosen.pn; i++) if (TH.hi.every((v, c) => Math.abs(V[12 * i + 6 + c] - v) < 1e-5)) rings.push(i);
        for (let j = 0; j < rings.length; j += 56) { const a = rings[j], mid = [0, 1, 2].map((c) => (V[12 * a + c] + V[12 * (a + 4) + c]) / 2), far = Math.min(...rails.map((l) => offPath(l, mid))); assert.ok(far < 0.003, `${k}${on ? ' in the Weave' : ''}: the light of ${q.on} is ${far.toFixed(3)} beside its rail`); round++; }
      }
    }
  }
  assert.ok(clicks > 1500 && moved > 600 && round > 150, `${clicks} clicks, ${moved} of them on rails beside a strand; ${round} rings of light`);
});

test('where an end that runs on has paled a tap is that end too, and in the band of a cross-cap it is the cross-cap, wherever none of their lines is near', () => {
  const count = { pale: 0, round: 0 };
  for (const k of CLASS) for (const plain of [false, true]) {
    const shape = shown(k, plain); if (figureOf(shape.m)) continue;
    const fig = mesh(shape), spots = shape.N.pieces.flatMap(endSpots);
    for (const [az, el] of EYES.slice(0, 4)) {
      const at = eyeOn(shape.S, az, el), met = (way) => meetsFirst(at.cam.eye, way, { at: fig.pverts, stride: 12, corners: fig.pidx, n: fig.piSolid, balls: fig.balls });
      const lines = spots.flatMap((q) => q.lines.map(({ points, closed }) => ({ closed, seen: points.map(at.project) })));
      const near = (x, y) => Math.min(...lines.map(({ closed, seen }) => offPath({ points: seen.map((s) => [s.x, s.y, 0]), closed }, [x, y, 0])));
      const ask = (q, w, kind) => {
        const s = at.project(w); if (near(s.x, s.y) < 20) return;
        assert.equal(tapAt(s.x, s.y, shape, at, fig), q.on, `${k}${plain ? ' plain' : ''} from ${az.toFixed(1)}, ${el}: ${kind} of ${q.key}`); count[kind]++;
      };
      for (const q of spots) {
        for (let r = 1; r < (q.pale?.length ?? 0); r++) for (let i = 1; i < q.pale[r].length; i += 3) {
          const w = [0, 1, 2].map((c) => (q.pale[r - 1][i - 1][c] + q.pale[r - 1][i][c] + q.pale[r][i - 1][c] + q.pale[r][i][c]) / 4), way = sub(w, at.cam.eye), long = Math.hypot(...way);
          if (met(way.map((v) => v / long)) > long - 0.06) ask(q, w, 'pale');
        }
        if (q.round) for (const [a, b] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) ask(q, q.round.at.map((v, c) => v + q.round.wide * (a * at.cam.r[c] + b * at.cam.u[c])), 'round');
      }
    }
  }
  assert.ok(count.pale > 2000 && count.round > 100, JSON.stringify(count));
});

test('between the two rims of ∗∗ a tap means neither, and in the mouth of a rim it means that rim, as on 22∗', () => {
  // (as the shape opens one looks into its lower mouth, and past its upper one)
  const shape = shown('**'), fig = mesh(shape), at = eyeOn(shape.S), [low, high] = endSpots(shape.N.pieces[0]), mid = low.mouth.at.map((v, i) => (v + high.mouth.at[i]) / 2), s = at.project(mid), foot = at.project(low.mouth.at), top = at.project(high.mouth.at);
  assert.equal(low.key, 'c1');
  assert.equal(tapAt(s.x, s.y, shape, at, fig), null, 'on the wall');
  assert.equal(tapAt(foot.x, foot.y, shape, at, fig), 'c1', 'in the mouth that is open to the eye');
  assert.equal(tapAt(top.x, top.y + 24, shape, at, fig), null, 'the upper mouth is behind the wall, and only its rim is seen');
});

test('a corner is tapped by its own point as well as by its sign', () => {
  const page = swapGlobals(DOC);
  try {
    for (const k of ['*2222', '*632', '4*2', '*22i', '*5.', '*532', '*22', '2*3']) {
      const shape = shown(k), at = eyeOn(shape.S), fig = mesh(shape), { corners, boxes } = namesOn(shape, at);
      assert.equal(corners.length, shape.feats.filter((x) => x.kind === 'corner').length, k);
      for (const c of corners) for (const touch of [false, true]) { const s = at.project(c.at), d = touch ? 8 : 0; assert.equal(tapAt(s.x + d, s.y - d, shape, at, fig, { labelBoxes: boxes, touch }), c.key, `${k}: ${c.key}`); }
    }
  } finally { page.restore(); }
});

test('every point and every corner is named, and tapped, where the print has it, though another be its like', () => {
  // (∗2₁ chosen was lit in the print of ∗2222 one corner on from its name, and on ∗22∞, ∗332 and ∗22 two that are alike had each other's names. Which copies of a tile a print is laid from goes by the orders alone. Until Thu 31 Dec 2026)
  let looked = 0; const said = [];
  for (const k of [...ALL, '*2', '*22', '*44', '*224']) {
    if (!['E', 'S'].includes(makeModel(k).kind)) continue;
    const { m, N, record } = shown(k), feats = featuresOf(m); if (!record?.home || figureOf(m)) continue;
    const named = N.pieces.flatMap((p) => { const list = cornerSpots(p, true), who = cornerFeats(list, (key) => feats.find((x) => x.key === key) ?? null), cones = conesOf(p), at = (tip) => p.c.map((v, i) => v + tip[i]); return [...list.map((q, i) => ({ key: who[i]?.key, at: q.at })), ...(cones ? cones.map((c) => ({ key: feats[c.f]?.key, at: at(c.tip) })) : (p.ends ?? []).filter((e) => e.kind === 'spike').map((e) => ({ key: feats[e.f]?.key, at: e.tip })))]; });
    // (what the sheet has of the pattern where the name stands, by all its points there, for it may come together there from two sides; and the pattern's own point in that place)
    const { uv, pos } = record.mesh.at(1), { r, u, e } = standing(record), points = scene(m, m.kind === 'S' ? 2 : 7).cones, home = mul(m.st.view, record.home), { lift } = PLANES[record.kappa ?? 0], least = (list, far) => list.reduce((best, x) => { const d = far(x); return d < best.d ? { x, d } : best; }, { x: null, d: Infinity });
    for (const { key, at } of named) {
      const x = feats.find((q) => q.key === key); if (!['corner', 'cone'].includes(x?.kind) || !Number.isFinite(x.order)) continue;
      const own = [r, u, e].map((a) => a[0] * at[0] + a[1] * at[1] + a[2] * at[2]), off = Array.from({ length: uv.length / 2 }, (_, i) => Math.hypot(pos[3 * i] - own[0], pos[3 * i + 1] - own[1], pos[3 * i + 2] - own[2])), near = Math.min(...off);
      const c = least(off.flatMap((d, i) => { if (d > near + 0.02) return []; const P = apply(home, lift(uv[2 * i], uv[2 * i + 1])); return [least(points, ({ p }) => Math.hypot(p[0] - P[0], p[1] - P[1], m.kind === 'S' ? p[2] - P[2] : 0))]; }), ({ d }) => d).x;
      assert.ok(near < 0.15 && c.d < 0.02, `${k}: ${x.name} stands ${near.toFixed(2)} off the sheet, and there is a point of the pattern ${c.d.toFixed(3)} from there`);
      looked++; if (feats[c.x.f].key !== key) said.push(`${k}: ${x.name} stands where the print has ${feats[c.x.f].name}`);
    }
  }
  assert.deepEqual(said, []); assert.ok(looked > 100, `${looked}`);
});

test('a name that stands behind the shape is not seen, in a print as under Plain', () => {
  const page = swapGlobals(DOC);
  try {
    let hid = 0;
    for (const k of CLASS) {
      const shape = shown(k);
      if (figureOf(shape.m) || k === '**') continue;                          // (the strip rolled up has another size than the bare tube)
      const bare = shown(k, true), fig = mesh(bare);
      for (const [az, el] of EYES) {
        const at = eyeOn(shape.S, az, el), its = (s) => namesOn(s, at).boxes.map((b) => b.key).sort();
        const printed = its(shape), plain = its({ ...bare, N: { ...bare.N, shade: shape.N.shade } });
        assert.deepEqual(printed, plain, `${k} from ${az.toFixed(1)}, ${el}`);
        hid += shape.feats.length - printed.length;
      }
      assert.ok(fig.pn > 0);
    }
    assert.ok(hid > 5, `${hid} names stood behind a shape`);
    // (and on the strip of ∗∗ rolled up, whose wall is told by a few places of its rims, as by all of the mesh that is laid for it)
    let behind = 0;
    for (const len of [1.2, 2, 4.5]) {
      const shape = shown('**', false, (m) => setLen(m, 'len', len)), fig = mesh(shape), n = fig.linesFrom / 3, all = { pos: Float32Array.from({ length: 3 * fig.pn }, (_, i) => fig.pverts[12 * Math.floor(i / 3) + (i % 3)]), n: fig.pn, tri: fig.pidx.slice(0, 3 * n), m: n };
      assert.ok(shape.N.shade().n <= 100 && shape.N.shade() === shape.N.shade(), 'made once, and of few places');
      for (let j = 0; j < 90; j++) { const at = eyeOn(shape.S, HOME_EYE.az + 0.7 * j, 1.5 * Math.sin(1.7 * j)), its = (shade) => namesOn({ ...shape, N: { ...shape.N, shade: () => shade } }, at).boxes.map((b) => b.key).sort().join(); assert.equal(its(shape.N.shade()), its(all), `at ${len}, eye ${j}`); behind += 2 - its(all).split(',').filter(Boolean).length; }
    }
    assert.ok(behind > 0, 'no name stood behind the wall');
  } finally { page.restore(); }
});
