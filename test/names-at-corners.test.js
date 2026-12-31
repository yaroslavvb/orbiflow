// names-at-corners.test.js — the name that stands at a corner or at a cone point of a closed shape is that of the corner which the print has there. On ∗2222 under the scissors the blue ∗2₁ stood at the orange stone until Wed 30 Dec 2026, and the like
// on ∗22∞, ∗332 and ∗22: a mirror's corner was asked for the number of a cone point, had none, and of the several ways in which such a tile fits into its pattern any was taken (skin-sheet.js, skin-rigid.js). A second pass over the page for faults found it
// (his ask of Sat 26 Dec 2026: "go through requests and keep improving the main orbiflow app").
//
// The flat shapes, the strips, the rosettes and the balls are held here. Of the hyperbolic ones worn-places.test.js and worn-crowns.test.js hold the corners, and body-names.test.js the cone points, on shapes that are cut as well.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../src/hyp.js';
import { cutsOf, featuresOf, makeModel, parseSignature, piecesOf, rangeOf, setLen, setTw } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { conesOf, cornerFeats, cornerSpots } from '../src/rim.js';
import { modelOf } from '../src/flat.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { centersSphere } from '../src/sphere.js';
import { wornShape } from '../src/skin-sheet.js';
import { FAMOUS } from '../src/famous-data.js';

const model = (name) => makeModel(parseSignature(name));
const TYPED = ['*224', '224', '*22(10)', '*(12)(12)', '7*', '*77', '2*4', '2*9', '3*', '(10).', '*(10).'];
const NAMES = [...new Set([...FAMOUS.entries.map((e) => e.ascii), ...TYPED])].filter((name) => model(name).kind !== 'H');

/** The points of the pattern by the number of the feature that each is: { at: [x, y] or a place of the globe, f }, and which places are one (`same`). */
function sitesOf(m) {
  if (m.kind === 'S') return { sites: centersSphere(m.st).map(({ f, p }) => ({ f, at: p })), same: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-3 };
  const own = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st), sites = m.euclid ? (own.pointSites || []).map(({ f, x, y }) => ({ f, at: [x, y] })) : own.pts.map(([x, y], f) => ({ f, at: [x, y] }));
  const v1 = own.v1 ?? [1e6, 0], v2 = own.v2 ?? [0, 1e6], k = v1[0] * v2[1] - v1[1] * v2[0], whole = (x) => Math.abs(x - Math.round(x)) < 1e-3;
  return { sites, same: (a, b) => { const x = a[0] / (a[2] ?? 1) - b[0], y = a[1] / (a[2] ?? 1) - b[1]; return whole((x * v2[1] - y * v2[0]) / k) && whole((v1[0] * y - v1[1] * x) / k); } };
}
/** Every name that the page puts at a corner or at a cone point of the shape: { who: its feature, at: the place that it marks }. */
function namesOf(m, P) {
  const feats = featuresOf(m), port = (key) => feats.find((x) => x.key === key) ?? null, out = [];
  for (const p of P.pieces) {
    const spots = cornerSpots(p, false), who = cornerFeats(spots, port);
    spots.forEach((q, i) => out.push({ who: who[i], at: q.at }));
    for (const c of conesOf(p) || []) out.push({ who: port(c.key) ?? port('f' + c.f), at: p.c.map((v, i) => v + c.tip[i]) });
    for (const e of p.ends || []) if (e.kind === 'spike' && e.tip) out.push({ who: port('f' + e.f), at: e.tip });
  }
  return out;
}
/** The names on the shape, each with the features that the print has at its place: [[name, …], …]. */
function heldOn(m) {
  const w = wornShape(m), { sites, same } = sitesOf(m), { pos, places } = w.mesh.at(1), feats = featuresOf(m);
  return namesOf(m, w.sheet.pose).map(({ who, at }) => {
    let best = 0, least = Infinity;
    for (let i = 0; i < pos.length; i += 3) { const d = Math.hypot(pos[i] - at[0], pos[i + 1] - at[1], pos[i + 2] - at[2]); if (d < least) { least = d; best = i; } }
    const there = apply(w.home, [places[best], places[best + 1], places[best + 2]]);
    return [who?.key, ...(least < 0.05 * w.radius ? new Set(sites.filter((s) => same(there, s.at)).map((s) => feats[s.f].key)) : ['no point of the sheet'])];
  });
}
/** The surface at some of the Lengths and Twists that its sliders go to, as it opens first. */
const slid = (name) => {
  const m = model(name), cut = cutsOf(m)[0];
  if (!cut) return [m];
  const { lo, hi } = rangeOf(m), at = (len, tw) => { const x = model(name); setLen(x, cut.id, len); if (cut.hasTwist !== false && m.st.tw !== undefined) setTw(x, cut.id, tw); return x; };
  return [m, at(lo, 0), at(0.6 * cut.len + 0.4 * lo, 0.2), at(1.5 * cut.len, -0.3), at(hi, 0.45)];
};

test('at every corner and cone point that has a name the print has the point of that name, at every Length and Twist', () => {
  let asked = 0;
  for (const name of NAMES) for (const m of slid(name)) if (wornShape(m)) for (const [is, ...has] of heldOn(m)) {
    assert.deepEqual(has, [is], `${name}${m.st.len ? ` at ${m.st.len.toFixed(2)}, ${(m.st.tw || 0).toFixed(2)}` : ''}: the name of ${is} stands where the print has ${has.join(' and ') || 'nothing'}`);
    asked++;
  }
  assert.ok(NAMES.length > 60 && asked > 160, `${asked} names on ${NAMES.length} surfaces were asked`);
});

// (its first two corners stood at the ends of an upright side, and as its Length grew that side grew shorter: under Plain, where the shape itself follows the slider)
test('the side of ∗2222 that its Length is of grows with it on the shape, and lies as in the pattern', () => {
  let was = 0;
  // (a plate is no longer than 2.85 times its height, and no higher than that)
  for (const len of [0.85, 1, 1.4142, 1.8, 2.3]) {
    const m = model('*2222');
    setLen(m, 1, len);
    const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, at = new Map(namesOf(m, pose(build(view), view)).map((q) => [q.who.key, q.at])), far = (a, b) => Math.hypot(...at.get(a).map((v, i) => v - at.get(b)[i])), long = far('k0', 'k1'), high = far('k1', 'k2');
    assert.ok(Math.abs(long - far('k2', 'k3')) < 1e-9 && Math.abs(high - far('k3', 'k0')) < 1e-9);
    assert.ok(Math.abs(long / high - len / (2 / len)) < 1e-6 && long / high > was, `at ${len} its sides are ${long.toFixed(3)} and ${high.toFixed(3)}`);
    was = long / high;
    // (the eye has −x to its right, and z up)
    assert.ok(at.get('k1')[0] < at.get('k0')[0] && at.get('k3')[2] > at.get('k0')[2], 'the first corner is at the lower left, as in the pattern');
  }
});
