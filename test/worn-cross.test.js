// The page's own figure wears the print where it had none until Thu 24 Dec 2026: a hyperbolic surface with a cross-cap among other ends (src/skin-cross.js,
// skin-crown.js, skin-relax.js), and what runs on without end and has nothing else to it: strips and rosettes, and what is all funnel (src/skin-open.js,
// skin-pillowcase.js).
// What makes the print a picture of the surface: each triangle of the sheet runs the same way round in the pattern as all the others; together they are as large as the
// surface; where two edges of the sheet lie on each other on the figure, they are one line of the surface, and an edge with no other on it lies on a mirror,
// or has faded with an end that runs on; and a cone point stands on the cone point of its own name.
// His ask of Wed 23 Dec 2026, 23:08: "I just noticed that o∗642 has no unfolding, so also check the completeness of the unfolding functionality and fill in the
// cases which are missing."
import test from 'node:test';
import assert from 'node:assert/strict';
import { apartOn, cutsOf, makeModel, parseSignature, setLen, setTw } from './_skin-helpers.js';
import { bodyAfter, bodyFor, inHexagons } from '../src/body-map.js';
import { closedBody } from '../src/body-mesh.js';
import { stripHeight } from '../src/collars-h.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { FRIEZE_STRIP_SCALE, ROSETTE_VIEW, rosetteOfKey } from '../src/euclid-rosette.js';
import { apply, det, dist, inv, mcross, mdot, reflect, triArea, unitLn } from '../src/hyp.js';
import { doCut, endTokens } from '../src/model.js';
import { leftAt } from '../src/rim.js';
import { crossKeyOf } from '../src/skin-cross.js';
import { bandOn, cupOn } from '../src/skin-crown.js';
import { PAINTED, sheetKeyOf, wearsPrint, wornShape } from '../src/skin-sheet.js';
import { createTorusPrint } from '../src/torus-print.js';
import { areaOfState, conePoint } from '../src/tree.js';
import { cornersAstray } from './_worn-places.js';

const model = (sig) => makeModel(parseSignature(sig));
const STRIPS = ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'], ROSETTES = ['.', '2.', '3.', '5.', '8.', '*.', '*2.', '*5.', '*8.'];
/** Of each kind that the page draws in a way of its own: cones, a mirror and its corners beside a cross-cap, the band, two cross-caps and more, cusps, funnels, a handle. */
const CROSS = ['23x', '**xx', '33x', '225x', '2222x', '2*x', '2*2x', '2*234x', '*2x', '*234x', '3*xx', '*x2', '22xx', '2ix', 'iix', '*ix', '2*ix', '2fx', 'f*x'], HANDLES = ['o2x', 'o*x'];
const MOUTHS = ['i*i', 'i*2', 'i*23'];

/** The place of the sheet's point i in the pattern's home frame. */
const placeOf = (shape, i) => { const { places } = shape.mesh.at(1), p = apply(shape.home, [places[3 * i], places[3 * i + 1], places[3 * i + 2]]); return shape.kappa ? [p[0], p[1], Math.hypot(1, p[0], p[1])] : p; };

/** Which way round the sheet's triangles run in the pattern: how much of it runs the one way, and how much the other. */
function areas(shape) {
  const { places: P, tri } = shape.mesh.at(1), at = (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  let up = 0, down = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [at(tri[t]), at(tri[t + 1]), at(tri[t + 2])], area = shape.kappa ? triArea(a, b, c) : ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    if (area > 0) up += area; else down -= area;
  }
  return [Math.min(up, down), Math.max(up, down)];
}

/** The edges that only one triangle of the sheet has: { a, b, w, m }, w the triangle's third corner and m the edge's middle on the figure. */
function rimOf({ pos, tri }) {
  const once = new Map(), n = pos.length / 3;
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const a = tri[t + k], b = tri[t + ((k + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b); once.set(key, once.has(key) ? null : { a, b, w: tri[t + ((k + 2) % 3)] }); }
  return [...once.values()].filter(Boolean).map((e) => ({ ...e, m: [0, 1, 2].map((k) => (pos[3 * e.a + k] + pos[3 * e.b + k]) / 2) }));
}
/** The place p in the mirror that the edge from a to b lies on. */
function mirrored({ kappa }, a, b, p) {
  if (kappa) return apply(reflect(unitLn(mcross(a, b))), p);
  const x = b[0] - a[0], y = b[1] - a[1], t = 2 * ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y);
  return [2 * a[0] + t * x - p[0], 2 * a[1] + t * y - p[1], 1];
}

/** The sheet's point nearest to q on the figure, and how far off it is. */
function pointAt(shape, q) {
  const { pos } = shape.mesh.at(1);
  let i = -1, off = Infinity;
  for (let j = 0; j < pos.length; j += 3) { const d = Math.hypot(pos[j] - q[0], pos[j + 1] - q[1], pos[j + 2] - q[2]); if (d < off) { off = d; i = j / 3; } }
  return { i, off };
}

/** How far the point q stands from the nearest of the lines. */
function fromLines(lines, q) {
  let best = Infinity;
  for (const { points: L, closed } of lines) for (let i = 0; i + (closed ? 0 : 1) < L.length; i++) {
    const a = L[i], b = L[(i + 1) % L.length], d = [0, 1, 2].map((k) => b[k] - a[k]), v = [0, 1, 2].map((k) => q[k] - a[k]), l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, t = l > 0 ? Math.max(0, Math.min(1, (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l)) : 0;
    best = Math.min(best, Math.hypot(v[0] - t * d[0], v[1] - t * d[1], v[2] - t * d[2]));
  }
  return best;
}

/**
 * So many edges of the sheet's rim, evenly picked from those that lie on the figure's mirrors and as many from the others: how each goes on. A word for the first that goes on as it should not; else how many went on over
 * a seam, on a mirror, and out.
 */
function rimSaid(m, shape, most) {
  const mesh = shape.mesh.at(1), { pos } = mesh, rim = rimOf(mesh), R = shape.radius, near = new Map(), key = (p) => p.map((x) => Math.round(x / (2e-4 * R))).join(), said = { seam: 0, mirror: 0, out: 0 };
  rim.forEach((e) => { const k = key(e.m); if (!near.has(k)) near.set(k, []); near.get(k).push(e); });
  const onRail = (e) => fromLines(shape.rails, e.m) < 2e-3 * R, some = (all) => all.filter((_, k) => k % Math.max(1, Math.floor(all.length / most)) === 0);
  const one = (i, j) => apartOn(m, shape, placeOf(shape, i), placeOf(shape, j)) < 1e-4, lies = (i, j) => [0, 1, 2].every((k) => Math.abs(pos[3 * i + k] - pos[3 * j + k]) < 1e-4 * R);
  for (const e of [...some(rim.filter(onRail)), ...some(rim.filter((e) => !onRail(e)))]) {
    if (leftAt(shape.ends, e.m) < 0.02 || [e.a, e.b].some((i) => placeOf(shape, i)[2] > 200)) { said.out++; continue; }
    const others = e.m.map((x) => [Math.floor(x / (2e-4 * R)), Math.ceil(x / (2e-4 * R))]), found = others[0].flatMap((x) => others[1].flatMap((y) => others[2].flatMap((z) => near.get([x, y, z].join()) || [])));
    if (found.some((f) => f !== e && ((lies(e.a, f.a) && lies(e.b, f.b) && one(e.a, f.a) && one(e.b, f.b)) || (lies(e.a, f.b) && lies(e.b, f.a) && one(e.a, f.b) && one(e.b, f.a))))) { said.seam++; continue; }
    const [a, b, w] = [e.a, e.b, e.w].map((i) => placeOf(shape, i));
    if (apartOn(m, shape, w, mirrored(shape, a, b, w)) < 1e-4) { if (!/f/.test(shape.of) && !onRail(e)) return `the mirror at ${e.m.map((x) => x.toFixed(3))} is drawn nowhere`; said.mirror++; continue; }
    // (a funnel's sheet ends at a line of the page's own choosing, which is no line of the pattern)
    if (/f/.test(shape.of) && found.length < 2) { said.out++; continue; }
    return `an edge at ${e.m.map((x) => x.toFixed(3))} goes on nowhere`;
  }
  return said;
}

/** The shape is right: nothing turned over, as large as it should be (`short`: what of it is beyond an end's last row), and its rim shut. */
function right(sig, m, shape, want, { short = 0.002, most = 24 } = {}) {
  const [over, area] = areas(shape), said = rimSaid(m, { ...shape, of: sig }, most);
  assert.ok(over < 1e-4 * area, `${sig}: ${over.toExponential(1)} of ${area.toFixed(3)} is turned over`);
  if (want) assert.ok(area < want * 1.002 && area > want * (1 - short), `${sig}: ${area.toFixed(4)} of ${want.toFixed(4)}`);
  assert.equal(typeof said, 'object', `${sig}: ${said}`);
  // (a mirror's rim is where the figure draws its mirrors, and a seam nowhere there. A funnel's waist, where its sheet ends, is a mirror to the pattern's own group)
  assert.ok(/f/.test(sig) || said.mirror > 0 === shape.rails.length > 0, `${sig}: ${JSON.stringify(said)}, and ${shape.rails.length} mirrors drawn`);
  return said;
}

test('a cross-cap among cones, mirrors, cusps, funnels and handles: the figure wears the pattern, whole and shut at every seam', () => {
  for (const s of [...CROSS, ...HANDLES, ...MOUTHS]) {
    const m = model(s), shape = wornShape(m);
    assert.equal(wearsPrint(m), PAINTED.H, s);
    assert.ok(shape, s);
    const said = right(s, m, shape, /f/.test(s) ? 0 : areaOfState(m.st), { short: /i/.test(s) ? 0.05 : 0.002, most: HANDLES.includes(s) ? 8 : 16 });
    assert.ok(said.seam > 0, `${s}: ${JSON.stringify(said)}`);
    assert.equal(shape.rails.length > 0, /\*/.test(s), `${s}: ${shape.rails.length} mirrors`);
    // each spike's tip is its own cone point of the pattern
    const { pieces } = shape.sheet.pose, home = inv(m.st.view);
    for (const e of pieces.flatMap((p) => p.ends || [])) {
      if (e.f === undefined || !(m.st.orders[e.f] < Infinity)) continue;
      const { i, off } = pointAt(shape, e.tip);
      assert.ok(off < 0.02 * shape.radius && apartOn(m, shape, placeOf(shape, i), apply(home, conePoint(m.geo, e.f))) < 1e-4, `${s}: the cone point ${e.f}`);
    }
    // and a corner of its mirror stands on a corner of the pattern of the same order
    const crowns = MOUTHS.includes(s) ? [] : pieces.flatMap((p) => (p.tube && p.tube.corners && p.tube.variant === 'mobius' ? [bandOn(p)] : (p.ends || []).filter((e) => e.kind === 'crown').map((e) => cupOn(p, e))));
    for (const { rim, at } of crowns) for (let k = 0; k < rim.k; k++) {
      if (!Number.isFinite(rim.orders[k])) continue;
      const { i, off } = pointAt(shape, at(1, rim.mid(k))), its = m.geo.corner.filter((_, j) => m.st.corners[j] === rim.orders[k]).map(({ y, i }) => apply(home, apply(m.geo.M[y], m.geo.hex[y].end[i].P)));
      assert.ok(off < 1e-3 * shape.radius && its.some((P) => apartOn(m, shape, placeOf(shape, i), P) < 1e-4), `${s}: the corner of order ${rim.orders[k]}`);
    }
    assert.equal(crowns.reduce((n, { rim }) => n + rim.k, 0), MOUTHS.includes(s) ? 0 : m.st.corners.length, s + ': every corner is on the figure');
  }
});

test('of a mirror\'s corners that are alike each wears the pattern\'s one of its own number, by which the page calls it', () => {
  // (a band, whose mirror goes twice round; a crown on a body, one of two crowns, and one beside a handle)
  for (const s of ['*22x', '*33x', '*222x', '*2323x', '*22ix', '2*22x', '2*33x', '3*44x', '*22xx', '*22*33x', 'o*22x', '2*555x', '**333x', 'o*2222x']) { const m = model(s); assert.deepEqual(cornersAstray(m, wornShape(m)), [], s); }
});

test('beside a cross-cap the sheet is as round as the body it lies on: no part of it runs flat under the figure, and shines like a pane of glass', () => {
  for (const s of ['33x', '225x', '2222x', '2*x', '2*2x', '3*xx', '22xx', '2ix', 'iix', '2fx', 'o2x']) {
    const shape = wornShape(model(s)), { pos, tri } = shape.mesh.at(1), balls = shape.sheet.pose.pieces.filter((p) => p.R > 0 && p.ends && !p.shape);
    let under = 0, seen = 0;
    for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = 3 * tri[t + k], b = 3 * tri[t + ((k + 1) % 3)];
      for (const { c, R, ends } of balls) {
        const v = [0, 1, 2].map((j) => (pos[a + j] + pos[b + j]) / 2 - c[j]), r = Math.hypot(...v);
        // (within the foot of an end the figure is no ball)
        if (r > 1.02 * R || r < 0.7 * R || ends.some(({ dir, thB, th0 }) => dir && (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / r > Math.cos(thB ?? th0 ?? 0))) continue;
        seen++; under = Math.max(under, 1 - r / R);
      }
    }
    assert.ok(seen > 1000 && under < 0.01, `${s}: an edge runs ${(100 * under).toFixed(1)} % of its body's radius under it`);
  }
});

test('the Twist of a crown turns its mirror along with it, from one end of the slider to the other: no step makes the print jump', () => {
  for (const s of ['2*2x', '2*234x', '2*ix']) {
    const m = model(s), { neck } = m.st.crowns[0];
    const steps = Array.from({ length: 60 }, () => []);
    let last = null;
    for (let k = 0; k <= 10; k++) {
      setTw(m, neck, k / 10 - 0.5);
      const shape = wornShape(m), n = shape.mesh.at(1).pos.length / 3, at = steps.map((_, i) => placeOf(shape, Math.floor((i * n) / 60)));
      if (last && last.root === m.st.root) at.forEach((p, i) => steps[i].push(Math.acosh(Math.max(1, -mdot(p, last.at[i])))));
      last = { at, root: m.st.root };
    }
    // (a point far out from the neck goes a long way at each step, and as long a one at the next)
    for (const l of steps) { const all = l.slice().sort((a, b) => a - b), most = all[all.length - 1], usual = all[all.length >> 1]; assert.ok(all.length === 10 && usual >= 0 && most < 0.02 + 1.5 * usual, `${s}: a point goes ${most.toFixed(2)} in one step of the Twist, and ${usual.toFixed(2)} in another`); }
  }
});

test('Length and Twist move the pattern on such a figure, and leave the figure and its seams alone: the print stands by where the slider is and not by how it came there', () => {
  for (const s of ['33x', '2*2x', '*234x', '3*xx', '*ix']) {
    const m = model(s), home = wornShape(m), pos = home.mesh.at(1).pos, was = Array.from(home.mesh.at(1).places.slice(0, 60)), [c] = cutsOf(m).filter((x) => m.st.cuts[x.id]), { len, tw = 0 } = m.st.cuts[c.id];
    for (const [more, turn] of [[1.3, 0.2], [0.7, -0.3]]) {
      setLen(m, c.id, len * more); setTw(m, c.id, tw + turn);
      const shape = wornShape(m);
      assert.equal(shape.mesh.at(1).pos, pos, s + ': the figure stands');
      right(`${s} at ${more} and ${turn}`, m, shape, areaOfState(m.st), { short: /i/.test(s) ? 0.05 : 0.002, most: 12 });
    }
    setLen(m, c.id, len); setTw(m, c.id, tw);
    wornShape(m).mesh.at(1).places.slice(0, 60).forEach((x, i) => assert.ok(Math.abs(x - was[i]) < 1e-9 * (1 + Math.abs(x)), s + ': and back'));
  }
});

/** Where the point j of a sheet lies as its point i sees it: outward from the middle of the pattern, to the left of that, and the cosh of the way. Told by how much the two places differ, for far out a product of the two has lost its digits. */
function fromPoint(P, i, j) {
  const [x, y, z, p, q, w] = [...P.subarray(3 * i, 3 * i + 3), ...P.subarray(3 * j, 3 * j + 3)], r = Math.hypot(x, y) || 1e-300, u = x / r, v = y / r, a = p - x, b = q - y, high = z + w, d = a * a + b * b, left = b * u - a * v, k = 2 * r * left, apart = (4 * d + k * k) / (high * high - d);
  return [((a * u + b * v) * (2 + apart / 2) - r * left * left) / high, left, 1 + apart / 2];
}

test('a slider at its very end lays a surface far out in the pattern, where a place has no digits to spare: nothing of the print turns over there, and every seam is as long on its one side as on its other', () => {
  // (the page's Length goes from 0.6 to 7, and its Twist to half a turn. One cut of the four-ended surface is enough; on the others all of them)
  for (const [s, some, len, turn] of [['*234x', 9, 0.6, 0], ['3*xx', 9, 7, 0.5], ['o*x', 9, 7, 0.5], ['oox', 1, 7, 0]]) {
    const m = model(s), { pos } = wornShape(m).mesh.at(1);
    for (const { id } of cutsOf(m).filter(({ id }) => m.st.cuts[id]).slice(0, some)) { setLen(m, id, len); if (turn) setTw(m, id, turn); }
    const { places: P, tri } = wornShape(m).mesh.at(1), sides = new Map();
    let up = 0, down = 0, far = 0, off = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const [x, y, c] = fromPoint(P, tri[t], tri[t + 1]), [u, v, d] = fromPoint(P, tri[t], tri[t + 2]), area = 2 * Math.atan2(x * v - y * u, 1 + c + d + c * d - x * u - y * v);
      if (area > 0) up += area; else down -= area;
      far = Math.max(far, P[3 * tri[t] + 2]);
    }
    for (const { a, b, m: mid } of rimOf({ pos, tri })) { const key = mid.map((x) => Math.round(1e5 * x)).join(); if (!sides.has(key)) sides.set(key, []); sides.get(key).push(Math.acosh(Math.max(1, fromPoint(P, a, b)[2]))); }
    for (const l of sides.values()) if (l.length % 2 === 0) { l.sort((x, y) => x - y); for (let k = 0; k < l.length; k += 2) off = Math.max(off, l[k + 1] - l[k]); }
    const name = `${s} at ${len}`, area = Math.max(up, down);
    assert.ok(far > 200, `${name}: only ${far.toFixed(0)} out`);
    assert.ok(Math.min(up, down) < 1e-5 * area, `${name}: ${Math.min(up, down).toExponential(1)} of ${area.toFixed(3)} is turned over`);
    assert.ok(Math.abs(area / areaOfState(m.st) - 1) < 1e-3, `${name}: ${area.toFixed(4)} of ${areaOfState(m.st).toFixed(4)}`);
    assert.ok(off < 1e-5, `${name}: a seam is ${off.toExponential(1)} longer on its one side`);
  }
});

test('a strip and a rosette wear all of their print: once round the figure is one period, and the print ends where the figure fades', () => {
  for (const s of [...STRIPS, ...ROSETTES]) {
    const m = model(s), shape = wornShape(m), strip = STRIPS.includes(s), { pos, places, tile } = shape.mesh.at(1);
    assert.equal(wearsPrint(m), PAINTED.E, s);
    const L = strip ? modelOfEuclid(m.st).L : 0, ro = strip ? null : rosetteOfKey(m.st.key), order = strip ? { ii: 1, ix: 2, 'i*': 2, '*ii': 2, '22i': 2, '2*i': 4, '*22i': 4 }[s] : ro.n * (ro.mirror ? 2 : 1);
    const said = right(s, m, shape, (strip ? L * 2 * FRIEZE_STRIP_SCALE * L : Math.PI * ROSETTE_VIEW ** 2) / order, { short: strip ? 1e-6 : 0.002, most: 60 });
    assert.ok(said.out > 0 && (s === '.' || /^\*/.test(s) || said.seam > 0), `${s}: ${JSON.stringify(said)}`);
    assert.ok(tile.length === (2 * pos.length) / 3 && places.length === pos.length, s);
    // the farthest of the print stands where the figure is gone, and the middle of the figure is whole
    let pale = 0, rim = 0;
    for (let i = 0; i < pos.length; i += 3) {
      const p = placeOf(shape, i / 3), out = strip ? Math.abs(p[1]) / (FRIEZE_STRIP_SCALE * L) : Math.hypot(p[0] - 3.2, p[1] - 3.2) / ROSETTE_VIEW, left = leftAt(shape.ends, [pos[i], pos[i + 1], pos[i + 2]]);
      assert.ok(out < 1 + 1e-6, `${s}: the print stands ${out.toFixed(3)} of the way out`);
      if (out > 1 - 1e-6) { rim++; assert.ok(left < 1e-3, `${s}: ${left.toFixed(3)} left at the rim`); }
      if (left < 1) pale++;
    }
    assert.ok(rim > 6 && pale < (0.45 * pos.length) / 3, `${s}: ${rim} of ${pos.length / 3} on the rim, ${pale} pale`);
  }
});

test('the print of a strip that is drawn flat ends straight across the figure, as it does in the Pattern', () => {
  for (const s of ['*ii', '*22i', '2*i']) {
    const m = model(s), shape = wornShape(m), { pos } = shape.mesh.at(1), L = modelOfEuclid(m.st).L, at = Array.from({ length: pos.length / 3 }, (_, i) => ({ x: pos[3 * i], z: pos[3 * i + 2], y: Math.abs(placeOf(shape, i)[1]) / L }));
    const end = Math.min(...at.map((p) => p.x)), long = Math.max(...at.map((p) => p.x)) - end, wide = Math.max(...at.map((p) => p.z));
    // (over the third of the figure beside its end: a point is as far along the pattern as the figure's middle line is beside it)
    const middle = at.filter((p) => Math.abs(p.z) < 0.1 * wide).sort((a, b) => a.x - b.x), beside = (x) => { const k = middle.findIndex((p) => p.x > x), a = middle[Math.max(0, k - 1)], b = middle[k], d = b.x - a.x; return d > 1e-9 ? a.y + ((b.y - a.y) * (x - a.x)) / d : b.y; };
    const off = at.filter((p) => p.x < end + long / 3).map((p) => Math.abs(p.y - beside(p.x)));
    assert.ok(off.length > 100 && Math.max(...off) < 0.03, `${s}: of ${off.length} points one lies ${Math.max(...off).toFixed(3)} of a period behind the middle line`);
  }
});

test('beside its mirror, or on its middle line, a strip has the proportions of its pattern', () => {
  // (the band of ∞× is five times as long as it is wide, and its pattern three times as wide as it is long)
  for (const s of STRIPS.filter((x) => x !== 'ix')) {
    const shape = wornShape(model(s)), { pos, tri, places: P } = shape.mesh.at(1), y0 = Math.min(...Array.from({ length: pos.length / 3 }, (_, i) => Math.abs(placeOf(shape, i)[1])));
    let own = 0, its = 0, along = 0, across = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const v = [tri[t], tri[t + 1], tri[t + 2]], p = v.map((i) => placeOf(shape, i));
      if (Math.max(...p.map((q) => Math.abs(q[1]))) > y0 + 0.2) continue;
      // (the triangle's two sides on the figure, told along the strip and across it)
      const d = [1, 2].map((k) => [0, 1, 2].map((j) => pos[3 * v[k] + j] - pos[3 * v[0] + j])), e = [1, 2].map((k) => [p[k][0] - p[0][0], p[k][1] - p[0][1]]), det = e[0][0] * e[1][1] - e[0][1] * e[1][0];
      const X = [0, 1, 2].map((j) => (d[0][j] * e[1][1] - d[1][j] * e[0][1]) / det), Y = [0, 1, 2].map((j) => (d[1][j] * e[0][0] - d[0][j] * e[1][0]) / det), w = Math.abs(det);
      own += w; its += w; along += w * Math.hypot(...X); across += w * Math.hypot(...Y);
    }
    assert.ok(own > 0 && across / along > 0.6 && across / along < 1.7, `${s}: ${(across / along).toFixed(2)}`);
  }
});

test('a band whose two ends meet turned over is lit as one all the way round: no line across it is brighter than what lies beside it', () => {
  for (const s of ['ix', 'fx', '*2x']) {
    const { pos, tri, norm } = wornShape(model(s)).mesh.at(1), own = new Float64Array(pos.length), at = (i, A = pos) => [A[i], A[i + 1], A[i + 2]];
    for (let t = 0; t < tri.length; t += 3) {
      const v = [3 * tri[t], 3 * tri[t + 1], 3 * tri[t + 2]], [a, b, c] = v.map((i) => at(i)), n = mcross(a.map((x, k) => b[k] - x), a.map((x, k) => c[k] - x));
      // (hyp.js, mcross: its last number is the other way about)
      for (const i of v) { own[i] += n[0]; own[i + 1] += n[1]; own[i + 2] -= n[2]; }
    }
    // each point is lit by its own triangles, and by those across the seam
    let off = 0;
    for (let i = 0; i < pos.length; i += 3) { const a = at(i, own), b = at(i, norm), l = Math.hypot(...a); if (l > 1e-12) off = Math.max(off, Math.acos(Math.max(-1, Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / l)))); }
    assert.ok(off < 0.2, `${s}: a point is lit ${off.toFixed(2)} of a radian off its own triangles`);
  }
});

test('what is all funnel wears its pattern: f f and f∗ in true size, every length of it right, and the band of f× by its glide', () => {
  for (const s of ['ff', 'f*', 'fx']) {
    const m = model(s), shape = wornShape(m), { pos, tri } = shape.mesh.at(1), L = m.st.cuts[1].len, P = (sh, i) => { const [x, y, z] = placeOf(sh, i); return [Math.atanh(x / z), Math.asinh(y)]; };
    assert.equal(wearsPrint(m), PAINTED.H, s);
    assert.equal(areas(shape)[0], 0, `${s}: nothing is turned over`);
    assert.equal(shape.rails.length, s === 'f*' ? 1 : 0, s);
    // the sheet is cut open along one line, and there it comes back by the one motion that the pattern has
    const said = { seam: 0, mirror: 0, out: 0 }, far = Math.max(...Array.from({ length: pos.length / 3 }, (_, i) => Math.abs(P(shape, i)[1])));
    const rim = rimOf(shape.mesh.at(1)), on = (i, j) => [0, 1, 2].every((k) => Math.abs(pos[3 * i + k] - pos[3 * j + k]) < 1e-5);
    for (const e of rim) {
      const o = rim.find((f) => f !== e && ((on(e.a, f.a) && on(e.b, f.b)) || (on(e.a, f.b) && on(e.b, f.a)))), [x, y] = P(shape, e.a), [, z] = P(shape, e.b);
      if (!o) { const at = Math.abs(y) < 1e-6 && Math.abs(z) < 1e-6 && s === 'f*' ? 'mirror' : 'out'; assert.ok(at === 'mirror' ? fromLines(shape.rails, e.m) < 1e-5 : Math.abs(Math.abs(y) - far) < 1e-6 && Math.abs(Math.abs(z) - far) < 1e-6, `${s}: an edge goes on nowhere`); said[at]++; continue; }
      const [u, v] = P(shape, on(e.a, o.a) ? o.a : o.b);
      assert.ok(Math.abs(Math.abs(u - x) - (s === 'fx' ? L / 2 : L)) < 1e-6 && Math.abs(v - (s === 'fx' ? -y : y)) < 1e-6, `${s}: across the cut from ${[x, y]} to ${[u, v]}`);
      said.seam++;
    }
    assert.ok(said.seam > 40 && said.out > 90 && said.mirror > 0 === (s === 'f*'), `${s}: ${JSON.stringify(said)}`);
    // a side of a triangle is as long on the figure as in the pattern
    const size = (2 * Math.PI * shape.sheet.pose.pieces[0].tube.waistR) / L;
    if (s !== 'fx') for (let t = 0; t < tri.length; t += 57) {
      const a = tri[t], b = tri[t + 1], own = Math.hypot(...[0, 1, 2].map((k) => pos[3 * a + k] - pos[3 * b + k])) / size, its = Math.acosh(Math.max(1, -mdot(placeOf(shape, a), placeOf(shape, b))));
      assert.ok(Math.abs(own / its - 1) < 0.01, `${s}: ${own.toFixed(4)} on the figure and ${its.toFixed(4)} in the pattern`);
    }
    // the first funnel, whose bell hangs down on f f, has the half of the pattern above the axis
    if (s === 'ff') assert.ok(Array.from({ length: pos.length / 3 }, (_, i) => i).filter((i) => Math.abs(P(shape, i)[1]) > 1).every((i) => P(shape, i)[1] > 0 === pos[3 * i + 2] < 0), 'which funnel is which');
    setLen(m, 1, 1.4 * L);
    const long = wornShape(m);
    assert.equal(long.mesh.at(1).pos, pos, `${s}: the figure stands`);
    for (const i of [0, 700, 2100]) { const [x, y] = P(shape, i), [u, v] = P(long, i); assert.ok(Math.abs(u - 1.4 * x) < 1e-6 && Math.abs(v - (s === 'fx' ? 1.4 * y : y)) < 1e-6, `${s}: and the pattern goes with the Length`); }
  }
});

test('22f, a pillowcase: the line between its two points is the closed end, each point on its own, the back joins the front by the two half-turns, and the bell has the bell\'s own proportions', () => {
  const m = model('22f'), shape = wornShape(m), { pos, tri } = shape.mesh.at(1), [{ ends }] = shape.sheet.pose.pieces, bell = ends.find((e) => e.bell);
  const at = (sh, i) => { const [x, y, z] = placeOf(sh, i); return [Math.atanh(x / z), Math.asinh(y)]; }, all = Array.from({ length: pos.length / 3 }, (_, i) => i);
  assert.equal(wearsPrint(m), PAINTED.H);
  for (const L of [m.st.cuts[1].len, 0.6, 5]) {
    setLen(m, 1, L);
    const sh = wornShape(m), far = Math.max(...all.map((i) => Math.abs(at(sh, i)[1]))), said = { seam: 0, out: 0 }, [over, area] = areas(sh);
    assert.equal(sh.mesh.at(1).pos, pos, 'the figure stands');
    assert.ok(over < 1e-6 * area && Math.abs(area / (L * Math.sinh(far)) - 1) < 0.03, `${over} of ${area} is turned over, and it should be ${L * Math.sinh(far)}`);
    for (const f of [0, 1]) {
      const { i, off } = pointAt(sh, ends.find((e) => e.f === f).tip), [x, y] = at(sh, i);
      assert.ok(off < 0.02 * sh.radius && Math.hypot(x - ((2 * f - 1) * L) / 4, y) < 1e-6, `the cone point ${f} stands at ${x}, ${y}`);
    }
    const rim = rimOf(sh.mesh.at(1)), on = (i, j) => [0, 1, 2].every((k) => Math.abs(pos[3 * i + k] - pos[3 * j + k]) < 1e-5);
    // (is q the place p, slid along the line by whole Lengths, or first turned half about one of the points?)
    const one = (p, q) => [[1, 0], [-1, L / 2]].some(([w, by]) => { const d = (q[0] - w * p[0] - by) / L; return Math.abs(d - Math.round(d)) * L < 1e-5 && Math.abs(q[1] - w * p[1]) < 1e-5; });
    for (const e of rim) {
      const mine = [e.a, e.b].map((i) => at(sh, i));
      if (mine.every(([, y]) => Math.abs(Math.abs(y) - far) < 1e-6)) { said.out++; continue; }
      const others = rim.filter((f) => f !== e && ((on(e.a, f.a) && on(e.b, f.b)) || (on(e.a, f.b) && on(e.b, f.a))));
      assert.ok(others.some((f) => { const [a, b] = (on(e.a, f.a) ? [f.a, f.b] : [f.b, f.a]).map((i) => at(sh, i)); return one(mine[0], a) && one(mine[1], b); }), `at Length ${L} an edge at ${e.m.map((x) => x.toFixed(3))} goes on nowhere`);
      said.seam++;
    }
    assert.ok(said.seam > 100 && said.out > 20, JSON.stringify(said));
    // along the bell the print goes as far as the bell does, as on every funnel (figure-sizes.js, bellOf)
    const lip = Math.acosh(bell.bell.wide), neck = Math.min(...all.filter((i) => { const v = [0, 1, 2].map((k) => pos[3 * i + k] - bell.rimC[k]); return v[0] * bell.dir[0] + v[1] * bell.dir[1] + v[2] * bell.dir[2] > -1e-6; }).map((i) => Math.abs(at(sh, i)[1])));
    assert.ok(Math.abs(far - neck - lip) < 0.02, `from ${neck} to ${far}, and the bell is ${lip} long`);
    // and it begins where the Pattern's tile of the surface ends
    assert.ok(Math.abs(neck - stripHeight(L)) < 1e-6, `the neck is ${neck} out`);
  }
});

test('the surfaces that wore their print before are none of these', () => {
  for (const s of ['o2', 'o*642', '*237', 'xxx', 'xxxx', 'ox', 'i*i']) if (s !== 'ox') assert.equal(crossKeyOf(model(s)), null, s);
  for (const s of ['x', 'xx', '*x', '22x']) assert.equal(crossKeyOf(model(s)), null, s);
  for (const s of CROSS) assert.ok(crossKeyOf(model(s)), s);
});

test('a strip and a rosette read a flat picture, with every kind of print: their own of a picture, and the Pattern as it stands beside a rule', () => {
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
  for (const s of ['ii', '22i', '2*i', 'ix', '5.', '*5.', '*.']) for (const kind of ['jets', 'clocks', 'quotient']) {
    const told = { charts: new Set(), zoom: 1, frames: [], rule: null }, m = model(s);
    const page = { view: { m, chartKind: 'plane' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: false, mainTab: 'surface' }, pane: {} };
    const disc = { cellScale: 1, whole: true, cover: 1, scaleE: 200, setChart: (c) => { told.charts.add(c); }, setZoom: (z) => { told.zoom = z; }, invalidateSize: () => {} };
    const stage = { setTorusUnfold: (f) => told.frames.push(f), setSkin: (r) => { told.rule = r; }, setTorusTile: () => {}, card: () => 'desktop_high' };
    createTorusPrint({ stage, stage2: { querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 580 }) }, disc, page, isDark: () => true }).reset('paint', 1);
    // (the quotient print is a rule on a strip, and a picture on a rosette)
    const { cell, shape } = told.frames.at(-1), ruled = kind === 'quotient' && STRIPS.includes(s);
    assert.deepEqual([shape?.id, cell?.plane, !!cell?.own, !!told.rule, [...told.charts]], [PAINTED.E, true, !ruled, ruled, ['plane']], `${s}, ${kind}`);
    assert.ok(cell.lens >= 0.5 && told.zoom === cell.lens, `${s}, ${kind}: seen at ${told.zoom}, and read at ${cell.lens}`);
  }
});

test('two surfaces that are not the same have two sheets, also where Unfold has a key for neither', () => {
  // (*234x and *243x are each other's mirror image: the same pieces, of the same Lengths, and other patterns)
  const names = [...CROSS.filter((s) => s !== '*x2'), ...HANDLES, ...STRIPS, ...ROSETTES, ...MOUTHS, '*243x', '2*243x', '3*234x', '32*x', 'ff', 'f*', 'fx', '22f'], by = new Map();
  for (const s of names) { const key = sheetKeyOf(model(s)); assert.ok(key && !by.has(key), `${s} and ${by.get(key)} have the key ${key}`); by.set(key, s); }
  assert.equal(sheetKeyOf(model('*x2')), sheetKeyOf(model('*2x')), 'one surface, however it is written');
});

test('with the scissors on it is this figure that is cut: every point stands where it stood, wears what it wore and has its light, and a cut of his lays the whole surface on it again', () => {
  /** As much as the surface, and nothing turned over. (A cross-cap has no front and back: which way round a hexagon lies is told by the motion that carries it there.) */
  const whole = (B, m, why) => {
    const Q = inHexagons(B, m), at = (i) => Q.subarray(3 * i, 3 * i + 3);
    let sum = 0, over = 0;
    B.triTile.forEach((t, j) => { const a = Math.sign(det(B.tiles.list[t].M)) * triArea(at(B.tri[3 * j]), at(B.tri[3 * j + 1]), at(B.tri[3 * j + 2])); sum += a; if (a < -1e-9) over++; });
    assert.ok(!over && Math.abs(sum - areaOfState(m.st)) < 1e-6, `${why}: ${over} triangles turned over, area ${sum} of ${areaOfState(m.st)}`);
  };
  for (const [s, ends] of [['33x', null], ['22xx', '01'], ['225x', '02'], ['2*x', null], ['o2x', null]]) {
    const m = model(s), shape = wornShape(m), { pos, norm } = shape.mesh.at(1), b = closedBody(m), B = bodyFor(m);
    assert.ok(b && B, `${s} has no body`);
    assert.deepEqual([b.n, b.size, b.middle], [pos.length / 3, shape.radius, shape.centre], s);
    let far = 0, light = 0, off = 0;
    for (let i = 0; i < b.n; i++) {
      off = Math.max(off, dist(apply(b.centre, b.P.subarray(3 * i, 3 * i + 3)), placeOf(shape, i)));
      for (let k = 3 * i; k < 3 * i + 3; k++) { far = Math.max(far, Math.abs(b.X[k] - pos[k])); light = Math.max(light, Math.abs(b.N[k] + norm[k])); }
    }
    assert.ok(far === 0 && light === 0 && off < 1e-6, `${s}: a point has moved by ${far}, its light by ${light}, its place by ${off}`);
    whole(B, m, s);
    if (!ends) continue;
    const before = { ...m }, tok = endTokens(m);
    doCut(m, tok.end(ends[0]), tok.end(ends[1]));
    whole(bodyAfter(B, before, m), m, `${s} cut about ${ends}`);
  }
});
