// wheels.test.js — the Pinwheels (src/wheels.js) over the page's whole catalogue: a badge at every special point, discs that
// never overlap, a colour for each hand, blades that swirl one way, and stars that are their own mirror image.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { I3, apply, det, dist, horoDist, mdot, mul, posOf } from '../src/hyp.js';
import { doCut, featuresOf, makeModel, parseSignature, piecesOf, refresh, setLen, setTw } from '../src/model.js';
import { playableNearH, scene } from '../src/pattern.js';
import { collarTiers } from '../src/paint-2d.js';
import { entryOf, isStrands, poorOnFrieze } from '../src/print-kinds.js';
import { noPrintOn } from '../src/print-on.js';
import { nameOfPrint } from '../src/page-print-menu.js';
import { printOf } from '../src/prints.js';
import { mirrorCorners, sceneByFeature } from '../src/scene-by-feature.js';
import { WHEEL_INKS, badgesOf, wheelsOf } from '../src/wheels.js';

const modelOf = (sig) => { const p = parseSignature(sig); return makeModel(p.st || p); };
const SIGS = JSON.parse(readFileSync(new URL('../data/famous-orbifolds.json', import.meta.url), 'utf8'));
const all = [...new Set((Array.isArray(SIGS) ? SIGS : SIGS.orbifolds || Object.values(SIGS).flat()).map((x) => x.ascii || x.sig).filter(Boolean))]
  .map((sig) => { try { return { sig, m: modelOf(sig) }; } catch { return null; } }).filter((x) => x && x.m.kind !== 'B');
const far = { E: (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), H: dist, S: (p, q) => 2 * Math.asin(Math.min(1, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / 2)) };
const isIdeal = (b) => b.kind === 'cusp' || b.kind === 'horn';

/** Every copy of every badge that stands near the middle of the picture: { b, p, hand } or, for a cusp, { b, X }. */
function copiesOf(m, R) {
  const feats = featuresOf(m), by = new Map(feats.map((x) => [x.key, x])), raw = scene(m, m.kind === 'S' ? 2 : R, { cache: false });
  const sc = m.kind === 'H' ? sceneByFeature(raw, m, feats, by, feats.map(() => I3)) : raw, K = m.kind === 'H' ? mirrorCorners(m).length : 0;
  const numberOf = (key) => (typeof key === 'number' ? key : by.has(key) ? by.get(key).i : feats.length - K + +key.slice(1));
  const out = [];
  for (const b of badgesOf(m)) {
    const corner = typeof b.key === 'string' && b.key[0] === 'k' ? +b.key.slice(1) : -1, f = corner >= 0 ? -1 : numberOf(b.key);
    if (isIdeal(b)) {
      const seen = corner >= 0 ? sc.tips.filter((c) => c.k === corner) : sc.ideal.filter((c) => c.f === f && !c.tip);
      for (const c of seen) out.push({ b, X: c.X });
      continue;
    }
    const places = corner >= 0 ? sc.corners.filter((c) => c.k === corner) : sc.cones.filter((c) => c.f === f && !c.cusp).concat((sc.rims || []).filter((c) => c.f === f && !(sc.cones || []).some((d) => d.f === f)));
    for (const c of places) { const T = mul(c.T, b.at); out.push({ b, T, p: posOf(T), hand: Math.sign(det(c.T)) }); }
  }
  return out;
}

test('every cone, corner and cusp of the catalogue has its badge, and no surface is without one', () => {
  assert.ok(all.length > 90, String(all.length));
  for (const { sig, m } of all) {
    const has = badgesOf(m).filter((b) => b.order > 1).map((b) => b.order).sort((a, b) => a - b).join();
    const wants = [...featuresOf(m).filter((x) => /^(cone|corner|cusp|ideal-corner)$/.test(x.kind)).map((x) => x.order), ...(m.kind === 'H' && !featuresOf(m).some((x) => x.key[0] === 'k') ? m.st.corners || [] : [])].filter((n) => n > 1).sort((a, b) => a - b).join();
    assert.equal(has, wants, sig);
    assert.ok(badgesOf(m).length, sig);
  }
});

function noneOverlap(sig, m) {
    const list = copiesOf(m, 3.4), near = list.filter((c) => c.X || m.kind === 'S' || (m.kind === 'H' ? c.p[2] < 9 : Math.hypot(...c.p.slice(0, 2)) < 3));
    for (let i = 0; i < near.length; i++) for (let j = 0; j < i; j++) {
      const a = near[i], c = near[j], need = a.b.reach + c.b.reach;
      const gap = a.X && c.X ? Math.log(Math.max(1e-300, -mdot(a.X, c.X) / 2)) : a.X ? horoDist(c.p, a.X) : c.X ? horoDist(a.p, c.X) : far[m.kind](a.p, c.p);
      if (a.X && c.X ? gap < -20 : gap < 1e-4) continue;                       // (the same one, told twice)
      assert.ok(gap > need - 1e-3, `${sig}: ${a.b.key} and ${c.b.key} are ${gap.toFixed(3)} apart and take ${need.toFixed(3)}`);
    }
}
test('no two discs overlap, on any surface of the catalogue', () => { for (const { sig, m } of all) noneOverlap(sig, m); });

test('a surface without ∗ and × has one hand, and one with them has both; a corner has none', () => {
  const hands = (sig) => new Set(copiesOf(modelOf(sig), 4).filter((c) => c.b.kind === 'cone').map((c) => c.hand));
  for (const sig of ['632', '442', '2222', 'o', '237', '433', '2223', 'o2']) assert.deepEqual([...hands(sig)], [1], sig);
  for (const sig of ['3*3', '4*2', '22*', '22x', '**', '*x', 'xx', '3*4', '2*32', '23*', '23x', 'xxx', '***']) assert.equal(hands(sig).size, 2, sig);
  for (const sig of ['3*3', '*632', '*237', '*532', '*23i']) for (const e of Object.values(wheelsOf(modelOf(sig)))) for (const s of e)
    if (WHEEL_INKS.none.includes(s.color)) assert.equal(s.flipColor, s.color, sig); else assert.notEqual(s.flipColor, s.color, sig);
});

/** Is the place q, of a badge's own frame, in one of its deep blades? By the even-odd rule in the plane of the frame. */
const isDeep = (e, q) => e.filter((s) => s.look === 'fill').slice(1).some((s) => { let on = false; for (let i = 0, j = s.length - 1; i < s.length; j = i++) { const a = s[i], b = s[j]; if (a[1] > q[1] !== b[1] > q[1] && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) on = !on; } return on; });
test('a badge of order n comes back after an n-th of a turn, a star is its own mirror image, and a swirl is not', () => {
  for (const [sig, f, n, star] of [['632', 0, 6, false], ['632', 2, 2, false], ['*632', 0, 6, true], ['*632', 1, 3, true], ['3*3', 1, 3, true], ['5.', 0, 5, false]]) {
    const e = wheelsOf(modelOf(sig))[f], R = e.reach;
    let turn = 0, flip = 0, seen = 0;
    for (let i = 0; i < 400; i++) {
      const r = R * (0.15 + 0.8 * ((i * 0.618) % 1)), a = i * 2.39996, at = (b) => [r * Math.cos(b), r * Math.sin(b)];
      seen++;
      if (isDeep(e, at(a)) !== isDeep(e, at(a + (2 * Math.PI) / n))) turn++;
      if (isDeep(e, at(a)) !== isDeep(e, at(-a))) flip++;
    }
    assert.ok(turn < 0.03 * seen, `${sig} ${n}: ${turn}`);
    if (star) assert.ok(flip < 0.03 * seen, `${sig}: ${flip}`); else assert.ok(flip > 0.1 * seen, `${sig}: ${flip}`);
  }
});

test('every outline is made of points of its own geometry', () => {
  for (const { sig, m } of all) for (const [f, e] of Object.entries(wheelsOf(m))) for (const s of e) {
    assert.ok(s.every((p) => p.every(Number.isFinite)), sig + ' ' + f);
    if (m.kind === 'S') assert.ok(s.every((p) => Math.abs(Math.hypot(...p) - 1) < 1e-9), sig);
  }
});

test('under a Length the discs grow and shrink evenly', () => {
  for (const sig of ['2222', '22*', 'oo', '2223', 'o2', '3333']) {
    const m = modelOf(sig), ids = Object.keys(m.st.cuts || {});
    const at = (v) => { if (m.kind === 'H') { setLen(m, ids[0], v); } else { m.st.len = v; refresh(m); } return badgesOf(m).map((b) => b.reach); };
    let last = null;
    for (let v = 1.6; v < 3.2; v += 0.02) {
      const now = at(v);
      if (last) { assert.equal(now.length, last.length, `${sig} at ${v.toFixed(2)}`); now.forEach((r, i) => assert.ok(Math.abs(r - last[i]) < 0.05, `${sig} at ${v.toFixed(2)}: ${last[i]} to ${r}`)); }
      last = now;
    }
  }
});

test('seen from behind the canvas gives a badge the colour that the card gives it: that of the way its blades go round', () => {
  globalThis.Path2D ??= class {};
  const got = wheelsOf(modelOf('3*3'))[0], turned = { T: [1, 0, 0, 0, -1, 0, 0, 0, 1] }, upright = { T: I3 };
  for (const viewFlip of [false, true]) {
    const { of, byCol } = collarTiers(got, got, '#000000', viewFlip), inkOf = (c) => { const tier = of(got[0], c); return [...byCol].find(([, t]) => t === tier)[0]; };
    assert.deepEqual([inkOf(upright), inkOf(turned)], [WHEEL_INKS.right[0], WHEEL_INKS.left[0]], 'viewFlip ' + viewFlip);
  }
});

test('at long Lengths and under a Twist the discs keep off each other too, and a comb in a crown has its room', () => {
  for (const sig of ['222*', '222x', '222f', 'o2', 'oo', '3333']) for (const [a, b, tw] of [[1.6, 5.2, 0.15], [4.8, 1.2, 0.4], [1.2, 1.2, 0.25], [5, 5, 0.5]]) {
    const m = modelOf(sig), ids = Object.keys(m.st.cuts); setLen(m, ids[0], a);
    if (ids[1]) { setLen(m, ids[1], b); try { setTw(m, ids[1], tw); } catch { /* it takes none */ } }
    noneOverlap(`${sig} ${a} ${b} ${tw}`, m);
  }
  for (const sig of ['22*i', '333*i', 'o*i', '*23i', '*iii']) for (const b of badgesOf(modelOf(sig))) if (b.kind === 'horn') assert.ok(b.reach > (sig === '*23i' ? -0.4 : 0.5), `${sig}: ${b.reach}`);
});

test('the page knows the print: its family, its name, where it is listed', () => {
  assert.ok(isStrands('wheels') && entryOf('wheels') === 'wheels');
  assert.equal(nameOfPrint('wheels'), 'Pinwheels');
  assert.notEqual(nameOfPrint('pinwheels'), 'Pinwheels');
  assert.equal(poorOnFrieze('wheels'), false);
  for (const sig of ['5.', '*5.', '22i', 'o', '237', '532']) assert.equal(noPrintOn(modelOf(sig), 'wheels'), false, sig);
  assert.equal(printOf(modelOf('632'), null, 'wheels').length, 3);
});

/** How far off the nearest copy of each other feature is from where the first blade of a badge begins, on the rim of a disc of 1. */
const turnOf = (m, b) => {
  if (b.kind !== 'cone') return [];
  const { cones } = playableNearH(m, posOf(b.home), 2.2), best = new Map();
  for (let k = 0; k < b.order; k++) {
    const a = b.phase + (2 * Math.PI * k) / b.order, p = apply(b.home, [Math.sinh(1) * Math.cos(a), Math.sinh(1) * Math.sin(a), Math.cosh(1)]);
    for (const c of cones) best.set(c.f, Math.min(best.get(c.f) ?? 99, dist(p, c.p)));
  }
  return [...best].map(([f, d]) => [`${b.key} to f${f}`, d]);
};
test('a Cut moves nothing of it where all of it stands on points of the surface', () => {
  for (const sig of ['2345', '3333', '22222', '223i']) {
    const m = modelOf(sig), look = () => Object.fromEntries(badgesOf(m).filter((b) => b.key[0] === 'f').flatMap((b) => [[b.key, b.reach], ...turnOf(m, b)])), before = look();
    const was = m.st, { ends } = piecesOf(m).find((p) => p.ends.length >= 4);
    doCut(m, ends[0], ends[2]); refresh(m);
    const after = look();
    assert.ok(m.st !== was, sig);
    for (const k of Object.keys(before)) assert.ok(Math.abs(after[k] - before[k]) < 1e-4, `${sig} ${k}: ${before[k]} and ${after[k]}`);
  }
});
