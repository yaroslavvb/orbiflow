// band.test.js — the band, the fourth chart of the hyperbolic plane (src/chart.js), and the line it is laid on
// (src/band-line.js). His note of Sat 12 Dec 2026, 22:03, at `of`: "maybe add some extra interesting views for weird
// surfaces like OF ... Maybe there is a surface uniquely suited for OF, symmetry, so feel free to add it if so".
import test from 'node:test';
import assert from 'node:assert/strict';
import { bandBeyond, bandCurve, bandLineScale, bandMotion, bandPoint, bandReachSeen, chartGeom, cornerRadius, markAngleChart, project, projectIdeal, projectInto, scaleMax, toBand, unproject, viewRadius } from '../src/chart.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { computeHypSampleAndJacobian } from './support/domain-gl-reference.js';
import { bandDepthOf, bandLineOf, bandLines, bandPlayLine, heldLevel, layLevel, layPart, levelLineIs, nearerWayUp, standOnBand } from '../src/band-line.js';
import { cutsOf, featuresOf, fence, holdStill, makeModel, parseSignature, recentre, refresh, restand, setLen, setTw, shift, turnHeld } from '../src/model.js';
import { funnelAt, funnelled } from '../src/tree.js';
import { planPainter, settle } from '../src/plan-pattern.js';
import { usesScrollLayout } from '../src/print-kinds.js';
import { protoStats, rims, scene, setUhpViewport } from '../src/pattern.js';
import { createKeptMarks } from '../src/marks-kept.js';
import { rimsMapToCollar } from '../src/page-scene.js';
import { bandMaxTravelPx, uhpMob4 } from '../src/chain-gl-geom.js';
import { I3, ORIGIN, apply, dist, frameAt, inv, matDiff, mdot, mul, rot, ty } from '../src/hyp.js';
import { precoded } from '../tools/jets-list.mjs';
import { DEVICES, pick } from '../tools/lib/devices.mjs';

/** The picture's own size on each of his screens: the whole window, and on a phone a square under the bar. */
const PANES = DEVICES.map((d) => (d.viewport.width < 600 ? { id: d.id, W: d.viewport.width - 22, H: d.viewport.width - 22 } : { id: d.id, W: d.viewport.width, H: d.viewport.height }));
/** The catalogue's, and the two tubes that it does not have. */
const HYPERBOLIC = [...precoded(), 'f*', 'fx'].filter((sig) => { const p = parseSignature(sig); return p && p.orders && makeModel(p).kind === 'H'; });
// (a toss that is the same on every run)
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

test('the band: every place of the picture goes to a point of the plane and back, and near each point the picture is the plane at one scale, with no angle changed', () => {
  let round = 0, skew = 0, n = 0;
  for (const { W, H } of PANES) for (const zoom of [1, 2.5, 8, 32]) {
    const G = chartGeom('band', W, H, 0, zoom);
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const x = (W * i) / 8, y = 4 + ((H - 8) * j) / 8, u = unproject(G, x, y);
      assert.ok(u, `${W}×${H} at zoom ${zoom}: nothing at ${x}, ${y}`);
      const s = project(G, u.p); round = Math.max(round, Math.hypot(s[0] - x, s[1] - y));
      assert.ok(Math.abs(scaleMax(G, u.p) / s[2] - 1) < 1e-12);
      // (two ways at right angles, a step of each: both as long as the scale says, at right angles still, and the second to the left of the first)
      const bx = (x - G.cx) / G.S, F = frameAt(u.p, [Math.cosh(bx), 0, Math.sinh(bx)]), e = 1e-5, at = (a, b) => project(G, apply(F, [Math.sinh(a) * Math.cosh(b), Math.sinh(b), Math.cosh(a) * Math.cosh(b)]));
      const [p1, p2] = [at(e, 0), at(-e, 0)], [q1, q2] = [at(0, e), at(0, -e)], a = [(p1[0] - p2[0]) / (2 * e * s[2]), (p2[1] - p1[1]) / (2 * e * s[2])], b = [(q1[0] - q2[0]) / (2 * e * s[2]), (q2[1] - q1[1]) / (2 * e * s[2])];
      if (u.p[2] < 1e4) { skew = Math.max(skew, Math.abs(Math.hypot(...a) - 1), Math.abs(Math.hypot(...b) - 1), Math.hypot(b[0] + a[1], b[1] - a[0])); n++; }
    }
  }
  assert.ok(round < 1e-6, `a place comes back ${round} px off`);
  assert.ok(n > 2000 && skew < 1e-4, `a unit or a right angle is off by ${skew}`);
});

test('the band at zoom 1 is as high as the picture: no ground over it or under it; its ideal points stand on its two edges', () => {
  for (const { W, H } of PANES) {
    const G = chartGeom('band', W, H, 0.7);                       // (and it has no angle: one that is told it changes nothing)
    assert.ok(Math.abs(G.yTop) < 1e-9 && Math.abs(G.y0 - H) < 1e-9 && G.cx === W / 2 && Math.abs(G.cy - H / 2) < 1e-9);
    for (const a of [0.3, 1.2, 2.8, -0.5, -1.6, -2.9]) {
      const t = projectIdeal(G, [Math.cos(a), Math.sin(a), 1]), near = project(G, [Math.sinh(14) * Math.cos(a), Math.sinh(14) * Math.sin(a), Math.cosh(14)]);
      assert.ok(t.y === (a > 0 ? G.yTop : G.y0) && !t.atInf && Math.hypot(near[0] - t.x, near[1] - t.y) < 0.1, `the ideal point at ${a} is told at ${t.x}, ${t.y}; the points before it go to ${near}`);
    }
  }
});

test('a hand on the band: the point taken goes where the hand goes, along the strip and across it; the line stays level; the hand back where it was, the picture is as it was', () => {
  const r = tosses(7); let held = 0, level = 0, back = 0, part = 0;
  for (let i = 0; i < 4000; i++) {
    const d = (r() - 0.5) * 12, from = [(r() - 0.5) * 6, (r() - 0.5) * 3], to = [(r() - 0.5) * 6, (r() - 0.5) * 3], m = bandMotion(d, from, to);
    assert.ok(m, `no motion at depth ${d} from ${from} to ${to}`);
    held = Math.max(held, dist(apply(m.S, bandPoint(...from)), bandPoint(...to)));
    const line = (dd) => [0, Math.cosh(dd), -Math.sinh(dd)], im = apply(m.S, line(d)), want = line(m.depth); level = Math.max(level, Math.hypot(im[0] - want[0], im[1] - want[1], im[2] - want[2]) / Math.cosh(m.depth));
    back = Math.max(back, matDiff(mul(bandMotion(m.depth, to, from).S, m.S), I3));
    part = Math.max(part, matDiff(m.part(1), m.S), matDiff(m.part(0), I3));
  }
  assert.ok(held < 1e-6 && level < 1e-7 && back < 1e-5 && part < 1e-9, `the point is ${held} off its place, the line ${level} off the level, there and back ${back}, the whole of a step ${part}`);
  // (round and round: where the picture ends has nothing of the way)
  let d = 0.7, S = I3, at = [0.4, -0.3];
  for (let i = 1; i <= 600; i++) { const a = (2 * Math.PI * i) / 100, to = i === 600 ? [0.4, -0.3] : [0.4 + 0.8 * Math.sin(a), -0.3 + 0.7 * (Math.cos(a) - 1) * 0.5], m = bandMotion(d, at, to); S = mul(m.S, S); d = m.depth; at = to; }
  assert.ok(Math.abs(d - 0.7) < 1e-9 && matDiff(S, I3) < 1e-8, `six rounds of the hand: the line ${d - 0.7} deeper, the picture ${matDiff(S, I3)} off`);
  // with the line in the middle a drag along the strip slides the whole sheet, every point as far as the hand
  const G = chartGeom('band', 1376, 894), m = bandMotion(0, [0.2, 0.9], [1.45, 0.9]);
  for (const q of [[-2, -1.4], [-1, 0.2], [0, 1.2], [1.1, -0.6], [2.2, 0]]) { const a = project(G, bandPoint(...q)), b = project(G, apply(m.S, bandPoint(...q))); assert.ok(Math.abs(b[0] - a[0] - 1.25 * G.S) < 1e-6 && Math.abs(b[1] - a[1]) < 1e-6); }
});

test('every hyperbolic surface has a line for the band: a funnel\'s waist, or a cut\'s, or a mirror, or its shortest loop; laid on it the line is level in the middle, the open side up, and a slide by its repeat is the surface\'s own', () => {
  const kinds = {}, wide = [], ratio = (pane) => (Math.PI * pane.W) / pane.H; let slid = 0;
  for (const sig of HYPERBOLIC) {
    const m = makeModel(sig), l = bandLineOf(m), open = m.st.elementary || funnelled(m.st);
    (kinds[l.kind] || (kinds[l.kind] = [])).push(sig);
    assert.ok(open ? l.kind === 'funnel' : l.kind !== 'funnel' && l.kind !== 'middle', `${sig}: ${l.kind}`);
    assert.ok(l.len > 0.5 && Number.isFinite(l.len), `${sig}: the repeat is ${l.len}`);
    standOnBand(m);
    const now = bandLineOf(m); assert.ok(Math.abs(now.n[0]) < 1e-7 && Math.abs(now.n[2]) < 1e-7 && Math.abs(Math.abs(now.n[1]) - 1) < 1e-7 && Math.abs(now.len - l.len) < 1e-6 && bandDepthOf(m) === 0, `${sig} stands on ${now.kind} ${now.n}, ${now.len} long`);
    assert.equal(standOnBand(m), null, `${sig}: stood twice`);
    if (open && !m.st.elementary) assert.ok(funnelAt(m.geo, bandPoint(0, 0.2)) && (l.both || !funnelAt(m.geo, bandPoint(0, -0.2))), `${sig}: the funnel is not over the line`);   // (22f has its one funnel on both sides: the waist runs through its two cone points)
    // (what is near the middle, before a slide by the repeat and after it)
    const at = (k) => { const s = scene(k, 2.6, { cache: false }); return s.cones.filter((c) => c.p[2] < Math.cosh(2.2)).map((c) => [c.f, c.p]).concat(s.lines.filter((q) => Math.abs(q.n[2]) < 1.2).map((q) => ['c' + q.c, q.n[1] < -1e-9 || (Math.abs(q.n[1]) <= 1e-9 && q.n[0] < 0) ? q.n.map((v) => -v) : q.n])); };
    const a = at(m), n = makeModel(sig); standOnBand(n); const { view, root } = n.st; shift(n, mul(frameAt(ORIGIN, [1, 0, 0]), [Math.cosh(l.len), 0, Math.sinh(l.len), 0, 1, 0, Math.sinh(l.len), 0, Math.cosh(l.len)]));
    { const k = { ...n, st: { ...n.st, view: n.st.view.slice() } }; assert.ok(restand(refresh(k), view, root), `${sig}: slid by ${l.len} along its line it is another picture`); }
    const b = scene(n, 3.2, { cache: false }), has = [...b.cones.map((c) => [c.f, c.p]), ...b.lines.flatMap((q) => [['c' + q.c, q.n], ['c' + q.c, q.n.map((v) => -v)]])];
    for (const [f, p] of a) { assert.ok(has.some(([g, q]) => g === f && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-5), `${sig}: ${f} at ${p} is not there after a slide by ${l.len}`); slid++; }
    for (const pane of PANES) if (l.len > ratio(pane)) wide.push(`${pane.id} ${sig} ${(ratio(pane) / l.len).toFixed(2)}`);
  }
  assert.ok(HYPERBOLIC.length > 70 && slid > 400, `${HYPERBOLIC.length} surfaces, ${slid} places`);
  assert.ok(kinds.funnel.length >= 13 && kinds.cut.length >= 27 && kinds.mirror.length >= 9 && kinds.loop.length > 30, JSON.stringify(Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, v.length]))));
  // a whole repeat and more is in sight as the band opens, on every screen; on a phone's square picture seven surfaces
  // whose shortest loop is longer than the picture is wide show nine tenths of one
  const few = wide.filter((w) => !/^pixel-/.test(w) || Number(w.split(' ')[2]) < 0.86), short = new Set(wide.map((w) => w.split(' ')[1]));
  assert.ok(few.length === 0 && short.size <= 7, `less than a repeat in sight: ${wide.join(', ')}`);
});

test('Reload pressed again on the band: the same motion from home, and the tiles are not walked for it a second time; with a slider moved they are', () => {
  for (const sig of ['2223', '*239', '*237', '2*32', '3333', 'of', 'ooo']) {
    const m = makeModel(sig), from = [];
    const walked = (f) => { let n = 0; const { nb } = m.geo, was = nb.slice(); was.forEach((l, y) => { nb[y] = { get 0() { n++; return l[0]; }, get 1() { n++; return l[1]; } }; }); try { f(); } finally { was.forEach((l, y) => { nb[y] = l; }); } return n; };
    const press = () => { recentre(m); return walked(() => { from.push(standOnBand(m)); }); };
    const first = press(), again = press();
    assert.deepEqual(from[1], from[0], sig);
    assert.ok(again < 12 && first > 3 * again, `${sig}: ${first} tiles, then ${again}`);
    const cut = cutsOf(m).find((c) => c.len);
    if (!cut) continue;
    setLen(m, cut.id, cut.len * 1.3); recentre(m);
    const n = makeModel(sig); setLen(n, cut.id, cut.len * 1.3); recentre(n);
    assert.deepEqual(standOnBand(m), standOnBand(n), `${sig}: its cut longer, it stands as a surface opened so`);
  }
});

/** From the middle a level line lies straight up, or down (band-line.js). */
const UP = Math.PI / 2;
/** A slider's step on the band, as the page has it (page-charts.js, noteLine and holdBand): the line that the picture stands by, `depth` under the middle, is known again after the change, and laid level. → { line, depth: how far under it lies now } */
function slidOnBand(m, depth, change) {
  holdStill(m, ORIGIN);
  const line = levelLineIs(m, ORIGIN, UP, -depth);
  change();
  const to = heldLevel(m, line, ORIGIN, UP);
  if (to.S) { shift(m, to.S); turnHeld(m, to.S); }
  return { line, depth: -to.far };
}
test('a cut lays the band on its waist, the shortest of them; a slider moves the surface and the line stays level, and in the middle where it lay there', () => {
  for (const sig of ['oo', '3333', 'of', '2345', 'o33']) {
    const m = makeModel(sig), waists = cutsOf(m).filter((c) => !c.open && c.len > 0).map((c) => c.len), l = bandLineOf(m);
    if (l.kind === 'cut') assert.ok(waists.some((w) => Math.abs(w - l.len) < 1e-6), `${sig}: its line repeats after ${l.len}, its cuts are ${waists}`);
    else assert.ok(l.kind === 'funnel' || waists.length === 0, `${sig}: ${l.kind}, with cuts of ${waists}`);
  }
  for (const from of [0, 0.6, -0.8]) {
    const m = makeModel('of'); standOnBand(m); shift(m, ty(-from)); fence(m);
    assert.ok(Math.abs(bandDepthOf(m) - from) < 1e-6, `of, moved by ${from}, is told to stand ${bandDepthOf(m)} over its line`);
    const cut = cutsOf(m).find((c) => c.open) || cutsOf(m)[cutsOf(m).length - 1], len0 = bandLineOf(m).len;
    let depth = from;
    for (const len of [len0 * 1.2, len0 * 1.5, len0 * 0.8, len0]) {
      ({ depth } = slidOnBand(m, depth, () => setLen(m, cut.id, len)));
      const l = bandLines(m).reduce((a, b) => (Math.abs(-Math.asinh(b.n[2]) * Math.sign(b.n[1]) - depth) + Math.abs(b.n[0]) < Math.abs(-Math.asinh(a.n[2]) * Math.sign(a.n[1]) - depth) + Math.abs(a.n[0]) ? b : a));
      assert.ok(Math.abs(l.n[0]) < 1e-7 && Math.abs(-Math.asinh(l.n[2]) * Math.sign(l.n[1]) - depth) < 1e-7 && Math.abs(l.len - len) < 1e-6, `of, its funnel ${len.toFixed(2)} round: the waist is at ${l.n}, ${l.len} round`);
      // (it is what stands nearest to the middle where it runs through that. Elsewhere it comes nearer or goes: slider-hold.js)
      assert.ok(from || Math.abs(depth) < 1e-7, `of, its waist in the middle, its funnel ${len.toFixed(2)} round: ${depth} off it`);
    }
    assert.ok(Math.abs(depth - from) < 1e-7, `of, taken back: ${depth} under the middle, and was ${from}`);
  }
  // (however far a slider goes at once: the line that was level is the same line of the surface, by its steps from the tile in the middle)
  for (const sig of ['oo', 'ooo', 'xxx', 'o33', 'oof', '***', '*2223']) for (const from of [0, 0.5]) {
    const m = makeModel(sig); standOnBand(m); shift(m, ty(-from)); fence(m);
    let depth = from;
    for (const c of cutsOf(m)) for (const [what, v] of [['len', 3.2], ['len', 1.1], ['len', 2.6], ['tw', 0.45], ['tw', -0.4], ['tw', 0]]) {
      if (what === 'tw' && c.open) continue;
      const was = slidOnBand(m, depth, () => (what === 'len' ? setLen(m, c.id, v) : setTw(m, c.id, v))), says = `${sig} from ${from}, the ${what} of cut ${c.id} set to ${v}`;
      assert.ok(cutsOf(m).some((q) => String(q.id) === was.line.cut), `${says}: it stands by ${JSON.stringify(was.line)}`);
      assert.equal(levelLineIs(m, ORIGIN, UP, -was.depth)?.cut, was.line.cut, says);
      ({ depth } = was);
    }
  }
  // Play goes along that line, to the left as everywhere, and comes round after its repeat
  for (const sig of ['of', 'oof', '3333', '237', '*642', '23i', 'ff', 'f*', 'fx', '22f']) {
    const m = makeModel(sig); standOnBand(m); const q = bandPlayLine(m), p = apply(mul(q.F, mul([Math.cosh(0.3), 0, Math.sinh(0.3), 0, 1, 0, Math.sinh(0.3), 0, Math.cosh(0.3)], q.Fi)), ORIGIN);
    assert.ok(p[0] < 0 && Math.abs(p[1]) < 1e-7 && Math.abs(q.len - bandLineOf(m).len) < 1e-6, `${sig}: Play takes the middle to ${p}, and comes round after ${q.len}`);
  }
});

test('the way to a line lying level in the middle, as a cut\'s target goes there: in parts or at once it ends in one place, the line comes nearer all the way, and no farther round than it has to', () => {
  const r = tosses(23);
  for (let i = 0; i < 200; i++) {
    const n = nearerWayUp(apply(mul(rot(6.28 * r()), mul(ty(4 * r() - 2), rot(6.28 * r()))), [0, 1, 0])), all = layPart(n, 1), to = apply(all, n);
    assert.ok(Math.abs(to[0]) < 1e-9 && Math.abs(to[2]) < 1e-9 && Math.abs(to[1] - 1) < 1e-9, `${n} is laid at ${to}`);
    let S = I3, at = n, far = Math.abs(Math.asinh(n[2])), turned = 0;
    for (const share of [0.1, 0.3, 0.5, 0.7, 1]) {
      const T = layPart(at, share), m = apply(T, at), now = Math.abs(Math.asinh(m[2])); turned += Math.abs(Math.atan2(T[3] - T[1], T[0] + T[4]));
      assert.ok(now <= far + 1e-9, `${n}: the line goes from ${far} to ${now} away`); S = mul(T, S); at = m; far = now;
    }
    assert.ok(matDiff(S, all) < 1e-6 * Math.max(...all.map(Math.abs)) && turned < Math.PI / 2 + 0.02, `${n}: in parts it ends ${matDiff(S, all)} off, ${turned} round`);
  }
});

test('a line of the plane, and a curve beside it, is drawn on the band where its points are; what a funnel fills is the side beyond it', () => {
  const r = tosses(11), G = chartGeom('band', 1376, 894); let worst = 0, seen = 0, scale = 0;
  const gap = (poly, p) => { let d = Infinity; for (let i = 1; i < poly.length; i++) { const a = poly[i - 1], b = poly[i], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2)) : 0; d = Math.min(d, Math.hypot(a[0] + t * vx - p[0], a[1] + t * vy - p[1])); } return d; };
  for (let i = 0; i < 160; i++) {
    const F = mul(rot(6.28 * r()), mul(ty(5 * r() - 2.5), rot(6.28 * r()))), n = apply(F, [0, 1, 0]), far = i % 3 === 0 ? 0 : (r() - 0.5) * 1.6, curve = bandCurve(G, n, far);
    let best = 0;
    for (let k = -60; k <= 60; k++) {
      const t = k / 10, p = apply(F, [Math.sinh(t) * Math.cosh(far), Math.sinh(far), Math.cosh(t) * Math.cosh(far)]), s = project(G, p);
      assert.ok(Math.abs(mdot(n, p) - Math.sinh(far)) < 1e-6 * p[2]);
      if (far === 0 && s[0] > -20 && s[0] < G.W + 20) best = Math.max(best, s[2]);
      if (s[0] > 0 && s[0] < G.W && s[1] > 1 && s[1] < G.H - 1) { worst = Math.max(worst, gap(curve, s)); seen++; }
    }
    if (far === 0) { const told = bandLineScale(G, n); assert.ok(told >= best * 0.999 && (best < 12 || told <= best * 1.02 + 1), `the most of the line is told as ${told} px a unit, its places have ${best}`); if (best > 12) scale++; }
    if (far !== 0 && Math.abs(n[2]) < 2) continue;
    // (the side its normal does not show is filled, and the other is not)
    const poly = bandBeyond(G, n), within = (p) => { let on = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) if ((poly[a][1] > p[1]) !== (poly[b][1] > p[1]) && p[0] < ((poly[b][0] - poly[a][0]) * (p[1] - poly[a][1])) / (poly[b][1] - poly[a][1]) + poly[a][0]) on = !on; return on; };
    for (let k = 0; k < 40; k++) { const s = [G.W * r(), 3 + (G.H - 6) * r()], u = unproject(G, ...s); if (gap(curve, s) < 2 || !u || far !== 0) continue; assert.equal(within(s), mdot(n, u.p) < 0, `the line ${n}: ${s} is on its ${mdot(n, u.p) < 0 ? 'far' : 'near'} side`); }
  }
  assert.ok(seen > 1500 && scale > 20 && worst < 0.2, `${seen} places; the worst ${worst} px off the curve`);
});

test('the band\'s shutter: how far a motion takes the picture in a frame is told within a tenth, and a slide along the strip to the digit', () => {
  const r = tosses(5);
  for (const { W, H } of PANES) {
    const G = chartGeom('band', W, H);
    assert.ok(Math.abs(bandMaxTravelPx(G, W, H, { k: 0, br: 1.3, bi: 0 }, 1 / 30) / (2 * (1.3 / 30) * G.S) - 1) < 1e-6);   // (a rate b goes 2b a second)
    for (let i = 0; i < 12; i++) {
      const X = { k: r() - 0.5, br: 3 * (r() - 0.5), bi: 3 * (r() - 0.5) }, m = uhpMob4(X, 1 / 30, 0, 1), told = bandMaxTravelPx(G, W, H, X, 1 / 30); let most = 0;
      for (let a = 0; a <= 20; a++) for (let b = 0; b <= 20; b++) {
        const x = (0.96 * (a - 10) * W) / (20 * G.S), y = ((0.9 * (b - 10)) / 10) * Math.min(Math.PI / 2 - 4 / G.S, H / (2 * G.S)), e = Math.exp(x), u = -e * Math.sin(y), v = e * Math.cos(y), dr = m[2] * u + m[3], di = m[2] * v, den = dr * dr + di * di;
        const u2 = ((m[0] * u + m[1]) * dr + m[0] * v * di) / den, v2 = v / den; most = Math.max(most, G.S * Math.hypot(Math.log(Math.hypot(u2, v2)) - x, Math.atan2(-u2, v2) - y));
      }
      assert.ok(told <= most * 1.001 && told > 0.9 * most, `${W}×${H}: told ${told} px, goes ${most}`);
    }
  }
});

// His note of Tue 22 Dec 2026, 12:59 ("it switches between the regular view and the approximate view, and there's something about
// approximation that changes the intensity"), and QUEUE.md, item 33: with the marks shown the band rested with the one painter and
// moved with the other, which do not draw one thickness: ∗642's Rings lost 10 of L* as a slide began, its Ripples gained as much.
test('n-1222-125955: the band rests with the painter it moves with, whatever is printed on it, the marks shown or not', () => {
  const seen = { folding: 0, strands: 0 };
  for (const sig of ['*642', '3333', 'o2', '2345', '23i', 'of']) for (const print of ['chain', 'pebbles', 'rings', 'ripples', 'commas', 'drops', 'pinwheels', 'scrolls', 'quotient']) for (const crisp of [true, false]) for (const coarse of [true, false]) {
    const { st } = makeModel(parseSignature(sig)), figured = ['commas', 'drops', 'pinwheels'].includes(print), by = new Set();
    for (const marks of [false, true]) for (const phase of [{ rest: true, movingOverlay: false }, { rest: false, movingOverlay: true }, { rest: true, movingOverlay: true }, { rest: false, movingOverlay: false }]) {
      const v = { kind: 'H', chart: 'band', chartKind: 'band', print, figured, scrollLayout: usesScrollLayout(print), woven: false, marks, st, zoom: 1, hasFolding: true, domainGL: true, commasGlRest: true, decomposing: false };
      by.add(settle(planPainter(v, phase), { folding: true, crisp, coarse, ringOrders: false, cellArea: 1 }).painter);
    }
    assert.equal(by.size, 1, `${sig} ${print}${crisp ? '' : ', the cell\'s picture stretched'}: ${[...by].join(' and ')} take turns`);
    seen[[...by][0]]++;
  }
  assert.ok(seen.folding > 20 && seen.strands > 20, `both painters were met: ${JSON.stringify(seen)}`);
});

test('the copies that are walked for the band\'s picture have every band, mark and mirror that shows in it, at the opening view and wherever a hand has taken it', () => {
  const at = [0, 0, 0]; let marks = 0;
  try {
    for (const [id, sig] of [['ipad-chrome', 'of'], ['ipad-chrome', 'ooooooo'], ['ipad-chrome', '3333'], ['ipad-chrome', '*642'], ['pixel-10', '23i'], ['pixel-10', '2*32']]) {
      const pane = PANES.find((p) => p.id === id), missing = []; let seen = 0;
      for (const [along, depth] of [[0, 0], [0.9, 0.5], [-1.3, -1.1]]) {
        const there = () => { const m = makeModel(sig); standOnBand(m); shift(m, bandMotion(0, [0, 0], [along, 0]).S); shift(m, ty(-depth)); fence(m); return m; };
        const m = there(), feats = featuresOf(m), collar = rimsMapToCollar(rims(m, Object.fromEntries(feats.map((f) => [f.key, 0]))), feats), G = chartGeom('band', pane.W, pane.H), R = viewRadius(G);
        const er = Math.exp(Math.max(...collar.map((c) => (c && c.reach) || 0)) + 0.6), of = new Map(feats.map((f, i) => [f.key, i]));
        const list = (sc) => [...sc.cones.map((c) => ({ f: c.f, p: c.p, T: c.T })), ...sc.rows.map((r) => ({ f: of.get('c' + r.c + (r.s === 0 ? '-' : r.s === 1 ? '+' : '')), p: [r.F[2], r.F[5], r.F[8]], T: r.F }))].filter((c) => c.T && collar[c.f]), shows = (c) => {
          projectInto(G, c.p, at); if (at[2] > 9 && at[0] > 2 && at[0] < G.W - 2 && at[1] > 2 && at[1] < G.H - 2) return true;       // (its mark)
          return !!collar[c.f] && collar[c.f].some((q, i) => { if (i % 2) return false; projectInto(G, apply(c.T, q), at); return at[0] > 4 && at[0] < G.W - 4 && at[1] > 4 && at[1] < G.H - 4 && 2 * (collar[c.f].rib || 0.075) * at[2] >= 3; });
        };
        const sides = (sc) => (sc.segs || []).map((s) => [s.a || s[0], s.b || s[1]]).filter(([a, b]) => a && b), mid = ([a, b]) => { const c = [a[0] + b[0], a[1] + b[1], a[2] + b[2]], q = 1 / Math.sqrt(-mdot(c, c)); return c.map((v) => v * q); };
        const sideShows = (s) => { projectInto(G, mid(s), at); return at[2] > 12 && at[0] > 0 && at[0] < G.W && at[1] > 0 && at[1] < G.H; };
        setUhpViewport(null);
        const whole = scene(there(), Math.min(R, 5), { cache: false }), want = list(whole).filter(shows), wantSides = sides(whole).filter(sideShows);
        setUhpViewport({ band: true, W: G.W, H: G.H, cx: G.cx, S: G.S, cosA: 1, sinA: 0, xHalf: G.W / (2 * G.S), cMin: Math.cos(Math.min(Math.PI / 2, G.H / (2 * G.S))) });
        const got = scene(m, R, { uhpCull: { band: true, cosA: 1, sinA: 0, maxDen: Math.max(10, G.S * er), uMax: G.W / (2 * G.S) + er * 0.65 + 1.5 } }), have = list(got), haveSides = sides(got).map(mid);
        seen += want.length + wantSides.length;
        // (and the walk for the marks alone, over the other painter's moving picture: every mark of 11.25 px and more)
        const was = protoStats.addedTiles, few = createKeptMarks()(m, { rBase: R, uhpCull: { band: true, cosA: 1, sinA: 0, maxDen: Math.max(10, (G.S * Math.exp(0.27)) / 8), uMax: G.W / (2 * G.S) + Math.exp(0.27) * 0.65 + 1.5, reach: 0.12, marksOnly: true } }, feats, new Map(feats.map((x) => [x.key, x])));
        const walked = protoStats.addedTiles - was;
        for (const c of whole.cones) { projectInto(G, c.p, at); if (c.port || at[2] < 11.25 || at[0] < 0 || at[0] > G.W || at[1] < 0 || at[1] > G.H) continue; marks++; if (!few.cones.some((q) => q.f === c.f && dist(q.p, c.p) < 1e-4)) missing.push(`the mark ${c.f} at ${at.slice(0, 2).map(Math.round)} (${along}, ${depth}), of the marks' own walk`); }
        assert.ok(walked > 0 && walked <= got.tiles.length, `${sig}: the marks alone walk ${walked} copies, the picture ${got.tiles.length}`);
        for (const c of want) if (!have.some((q) => q.f === c.f && dist(q.p, c.p) < 1e-4)) missing.push(`the feature ${c.f} at ${project(G, c.p).slice(0, 2).map(Math.round)} (${along}, ${depth})`);
        for (const s of wantSides) { const c = mid(s); if (!haveSides.some((q) => dist(q, c) < 1e-3)) missing.push(`a side at ${project(G, c).slice(0, 2).map(Math.round)} (${along}, ${depth})`); }
      }
      assert.ok(seen > 30, `${id}, ${sig}: ${seen} looked for`);
      assert.equal(missing.length, 0, `${id}, ${sig}: ${missing.length} of ${seen} not in the scene: ${missing.slice(0, 4).join('; ')}`);
    }
    assert.ok(marks > 60, `${marks} marks looked for in the marks' own walk`);
  } finally { setUhpViewport(null); }
});

test('the band\'s place of a point is its own: how far along the line, and how far above it', () => {
  for (const [x, d] of [[0, 0], [1.4, 0.8], [-2.2, -1.9], [5, 3]]) {
    const p = apply(mul([Math.cosh(x), 0, Math.sinh(x), 0, 1, 0, Math.sinh(x), 0, Math.cosh(x)], ty(d)), ORIGIN), b = toBand(p);
    assert.ok(Math.abs(b[0] - x) < 1e-9 && Math.abs(b[1] - Math.atan(Math.sinh(d))) < 1e-9);
    assert.ok(dist(bandPoint(...b), p) < 1e-6);
  }
  assert.ok(matDiff(layLevel([0, 1, 0]), I3) < 1e-12);
  assert.ok(Math.abs(inv(ty(0.5))[5] + ty(0.5)[5]) < 1e-12);
});

test('n-1217-161937: upright band (H > W) rotates 90 deg CCW conformally with det > 0 while landscape/square stay unchanged', () => {
  const PORTRAIT = [[443, 771], [448, 875], [1024, 1366]];
  const LANDSCAPE_SQUARE = [[421, 421], [1376, 894], [1705, 1082]];

  for (const [W, H] of LANDSCAPE_SQUARE) {
    const G = chartGeom('band', W, H, 0, 1);
    assert.equal(G.upright, false, `${W}x${H} should stay horizontal`);
    assert.equal(G.SBase, H / Math.PI);
    assert.ok(Math.abs(G.yTop) < 1e-12);
    assert.ok(Math.abs(G.y0 - H) < 1e-12);
  }

  for (const [W, H] of PORTRAIT) {
    for (const zoom of [0.75, 1, 2.5, 8]) {
      const G = chartGeom('band', W, H, 0, zoom);
      assert.equal(G.upright, true, `${W}x${H} at zoom=${zoom} must be upright`);
      assert.equal(G.SBase, W / Math.PI);
      assert.ok(Math.abs(G.S - (W / Math.PI) * zoom) < 1e-12);
      assert.equal(G.yTop, 0);
      assert.equal(G.y0, H);
      assert.ok(Math.abs((G.xRight - G.xLeft) - G.S * Math.PI) < 1e-9);
      if (zoom === 1) {
        assert.ok(Math.abs(G.xLeft) < 1e-9 && Math.abs(G.xRight - W) < 1e-9);
      }
      assert.ok(viewRadius(G) > Math.asinh(Math.sinh((H / 2) / G.S)));
      if (zoom <= 1) assert.equal(cornerRadius(G), Infinity);
      else assert.ok(Math.abs(cornerRadius(G) - Math.acosh(Math.cosh((H / 2) / G.S) / Math.cos((W / 2) / G.S))) < 1e-9);

      // Round-trip + det > 0 conformality across the visible portrait strip
      const xMin = Math.max(4, G.xLeft + 4), xMax = Math.min(W - 4, G.xRight - 4);
      for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
        const sx = xMin + ((xMax - xMin) * i) / 6;
        const sy = 6 + ((H - 12) * j) / 6;
        const u = unproject(G, sx, sy);
        assert.ok(u, `unproject failed at (${sx},${sy}) on ${W}x${H} z=${zoom}`);
        const p = project(G, u.p);
        assert.ok(Math.hypot(p[0] - sx, p[1] - sy) < 1e-9, `round-trip drift at (${sx},${sy})`);
        assert.ok(Math.abs(scaleMax(G, u.p) / p[2] - 1) < 1e-12);

        const bx = (G.cy - sy) / G.S, F = frameAt(u.p, [Math.cosh(bx), 0, Math.sinh(bx)]), e = 1e-5;
        const at = (a, b) => project(G, apply(F, [Math.sinh(a) * Math.cosh(b), Math.sinh(b), Math.cosh(a) * Math.cosh(b)]));
        const [p1, p2] = [at(e, 0), at(-e, 0)], [q1, q2] = [at(0, e), at(0, -e)];
        // Screen math frame (sx, -sy): det = da.x * db.y - da.y * db.x > 0
        const dax = (p1[0] - p2[0]) / (2 * e * p[2]), day = (p2[1] - p1[1]) / (2 * e * p[2]);
        const dbx = (q1[0] - q2[0]) / (2 * e * p[2]), dby = (q2[1] - q1[1]) / (2 * e * p[2]);
        const det2 = dax * dby - day * dbx;
        assert.ok(Math.abs(det2 - 1) < 1e-7, `det2=${det2} expected +1`);
        assert.ok(Math.hypot(dbx + day, dby - dax) < 1e-7, 'conformal Cauchy-Riemann check failed');
      }

      // Ideal points sit on xLeft / xRight rims and move along vertical y
      const iPos = projectIdeal(G, [0, 1, 1]);
      const iNeg = projectIdeal(G, [0, -1, 1]);
      assert.ok(Math.abs(iPos.x - G.xLeft) < 1e-9 && iPos.up === 1);
      assert.ok(Math.abs(iNeg.x - G.xRight) < 1e-9 && iNeg.up === -1);
      assert.ok(Math.abs(iPos.y - G.cy) < 1e-9);

      // markAngleChart turns heading 90 deg CCW when upright
      const hHoriz = markAngleChart('band', Math.PI / 2, I3, null, ORIGIN, false);
      const hUp = markAngleChart('band', Math.PI / 2, I3, null, ORIGIN, true);
      assert.ok(Math.abs(hHoriz) < 1e-12);
      assert.ok(Math.abs(hUp + Math.PI / 2) < 1e-12);

      // bandReachSeen accepts centered and vertically-visible points and rejects far-vertical offscreen
      assert.equal(bandReachSeen(G, G.cx, G.cy, G.S, 0.2, 0), true);
      assert.equal(bandReachSeen(G, G.cx, H + 500, G.S, 0.1, 0), false);

      // domain-gl screenToQPicWithDeriv reference matches finite differences on portrait band
      const dom642 = buildFluidDomain(makeModel(parseSignature('642')));
      const sx0 = G.cx - 0.35 * G.S, sy0 = G.cy - 0.7 * G.S;
      const ref = computeHypSampleAndJacobian([sx0, sy0], G, I3, dom642);
      const eps = 1e-4;
      const rDx = computeHypSampleAndJacobian([sx0 + eps, sy0], G, I3, dom642);
      const rDy = computeHypSampleAndJacobian([sx0, sy0 + eps], G, I3, dom642);
      assert.equal(ref.insideRim, true);
      assert.ok(Math.hypot((rDx.uv[0] - ref.uv[0]) / eps - ref.duvDposX[0], (rDx.uv[1] - ref.uv[1]) / eps - ref.duvDposX[1]) < 1e-4);
      assert.ok(Math.hypot((rDy.uv[0] - ref.uv[0]) / eps - ref.duvDposY[0], (rDy.uv[1] - ref.uv[1]) / eps - ref.duvDposY[1]) < 1e-4);
    }

    // bandCurve, bandBeyond, bandLineScale, bandMaxTravelPx & Play drift on portrait 443x771 / 448x875
    const G = chartGeom('band', W, H, 0, 1);
    const Lpts = bandCurve(G, [0, 1, 0]);
    assert.ok(Lpts && Lpts.length >= 2);
    for (const pt of Lpts) assert.ok(Math.abs(pt[0] - G.cx) < 1e-6, `level centerline x=${pt[0]} vs cx=${G.cx}`);
    assert.ok(Lpts[0][1] > Lpts[Lpts.length - 1][1] || Lpts[0][1] < Lpts[Lpts.length - 1][1]);
    const poly = bandBeyond(G, [0, 1, 0], [0, 0, 1]);
    assert.ok(poly && poly.length >= 4);
    assert.ok(bandLineScale(G, [0, 1, 0]) > 0);

    const m = makeModel(parseSignature('642'));
    const Sstand = standOnBand(m);
    if (Sstand) shift(m, Sstand);
    const pl = bandPlayLine(m);
    assert.ok(pl, 'bandPlayLine must exist for *642');
    const step = bandMotion(0, [0, 0], [0.4, 0]);
    const pMoved = project(G, apply(step.S, ORIGIN));
    assert.ok(Math.abs(pMoved[0] - G.cx) < 1e-9 && pMoved[1] < G.cy, 'Play along-band motion slides purely vertically on upright band');
    const txTravel = bandMaxTravelPx(G, W, H, { br: 0, bi: 0, tx: 1, ty: 0, tz: 0, k: 0 }, 0.25);
    assert.ok(txTravel > 0);
  }
});
