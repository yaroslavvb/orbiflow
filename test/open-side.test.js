// open-side.test.js — which side of its closed figure a surface opens on, and where the picture is in the middle as it ends (src/open-unfold.js, src/torus-print.js, src/page-open-hand.js, src/tree.js).
//
// His notes of Fri 1 Jan 2027. At 14:04, of ooo, which he had turned round: "I'm unfolding the OOO right now, and the cut happens on the side away from the camera, which is not what I wanted. And the second thing, it would be nicer if
// after doing the cut, things are symmetric." At 14:07, of oo: "I kind of like the ending position where things are symmetrical so the black line, the equator, ends up directly in the center."
import test from 'node:test';
import assert from 'node:assert/strict';
import { drag, openSheet as sheetOn } from './_open-hand-helpers.js';
import { CELL, opening } from './_open-helpers.js';
import { standing } from '../src/gl3-printed.js';
import { PLANES, apply, mul } from '../src/three-planes.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { rot, unitPt } from '../src/hyp.js';
import { whole } from '../src/in-steps.js';
import { cutsOf, makeModel, parseSignature, recentre, refreshView, setLen, settle, standsAsItOpens, viewToken } from '../src/model.js';
import { openSheet } from '../src/open-sheet.js';
import { paperOf } from '../src/open-shape.js';
import { makeOpen, openOf, openShape } from '../src/open-unfold.js';
import { printedUnfold, turnIn } from '../src/printed-unfold.js';
import { firstEye } from '../src/printed-shapes.js';
import { HOME_EYE } from '../src/round-plate.js';
import { loop } from '../src/loop.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { opensAmid } from '../src/tree.js';
import { axesOf, azElRollOf, fromAxes, viewOf } from '../src/turn.js';

const model = (name) => makeModel(parseSignature(name)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => v.map((x) => x / Math.hypot(...v));
/** One of every kind that is a front and a back: handles, pillows, spikes, a cross-cap, mirrors beside other things, a funnel, a cusp; bent, round and flat, a strip and a rosette. */
const TWO = ['oo', 'ooo', 'oooo', '3333', '237', '22222', 'o2', 'o33', 'oi', 'xxx', '**xx', '23*', '22*i', 'of', 'fff', '23i', '532', '22', 'x', '2x', '632', '2222', '22*', '22x', 'xx', '3.', 'ii', 'i*', '22i'];
/** And of those that are one leaf: plates and hats. */
const ONE = ['*642', '*532', '*333', '3*3', '4*3', '2*2', '*5.'];
/** Fourteen ways to look at a figure, in its own frame: along its axes, and through the corners of a cube, each a little off. */
const WAYS = [[0, 0, 1], [1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, -1], [1, 1, 1], [-1, 1, 1], [1, -1, 1], [-1, -1, 1], [1, 1, -1], [-1, 1, -1], [1, -1, -1], [-1, -1, -1]].map(([x, y, z]) => unit([x + 0.07, y + 0.05, z + 0.03]));

test('from either side every figure with a front and a back is cut on the half that is looked at, into as many petals', () => {
  for (const name of TWO) {
    const w = printedUnfold(model(name), CELL), sides = [false, true].map((behind) => whole(openSheet(paperOf(w, behind))));
    assert.ok(sides[0].petals > 1 && sides[1].petals === sides[0].petals, `${name}: ${sides.map((O) => O.petals)} petals`);
    sides.forEach((O, k) => {
      const X = O.closed, tall = X.reduce((m, v, i) => (i % 3 === 2 ? Math.max(m, Math.abs(v)) : m), 0);
      let all = 0, near = 0;
      for (const b of O.border) if (b.side >= 0) b.points.slice(1).forEach((q, i) => { const p = b.points[i], l = Math.hypot(...[0, 1, 2].map((d) => X[3 * q + d] - X[3 * p + d])); all += l; if (X[3 * p + 2] + X[3 * q + 2] > -0.02 * tall) near += l; });
      // (what goes round a handle's waist, and along the line of a cross-cap, is half of it behind)
      assert.ok(near > 0.75 * all, `${name}, ${k ? 'from behind' : 'from the front'}: ${((100 * near) / all).toFixed(0)} % of its cut`);
    });
  }
  for (const name of ONE) { const m = model(name); whole(makeOpen(m, 1, true)); assert.ok(openOf(m, 1, true) && openOf(m, 1, true) === openOf(m, 1), `${name} is one leaf, and has the one opening from wherever it is seen`); }
});

/** The mesh of a figure as it stands in the stage's world. */
const standsIn = (s) => { const { pos } = s.mesh.at(1), { r, u, e } = standing(s); return Float64Array.from(pos, (_, i) => { const k = i % 3, j = i - k; return r[k] * pos[j] + u[k] * pos[j + 1] + e[k] * pos[j + 2]; }); };
/** A mesh as the eye with the axes r, u and e sees it, in a picture of N by N: where its corners stand there, how near to the eye the foremost of it is in each px, and how deep all of it goes. */
function seenBy(at, tri, { r, u, e }, N) {
  const X = Float64Array.from(at), n = at.length / 3, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) { const p = [at[3 * i], at[3 * i + 1], at[3 * i + 2]]; [dot(p, r), dot(p, u), dot(p, e)].forEach((v, k) => { X[3 * i + k] = v; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); }
  const s = (N - 2) / Math.max(hi[0] - lo[0], hi[1] - lo[1]), near = new Float64Array(N * N).fill(-Infinity);
  for (let i = 0; i < n; i++) { X[3 * i] = 1 + (X[3 * i] - lo[0]) * s; X[3 * i + 1] = 1 + (X[3 * i + 1] - lo[1]) * s; }
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [3 * tri[t], 3 * tri[t + 1], 3 * tri[t + 2]], all = (X[b] - X[a]) * (X[c + 1] - X[a + 1]) - (X[b + 1] - X[a + 1]) * (X[c] - X[a]);
    if (!(Math.abs(all) > 1e-9)) continue;
    const from = (k) => Math.ceil(Math.min(X[a + k], X[b + k], X[c + k]) - 0.5), to = (k) => Math.floor(Math.max(X[a + k], X[b + k], X[c + k]) - 0.5);
    for (let y = from(1); y <= to(1); y++) for (let x = from(0); x <= to(0); x++) {
      const p = x + 0.5, q = y + 0.5, f = ((X[b] - p) * (X[c + 1] - q) - (X[b + 1] - q) * (X[c] - p)) / all, g = ((X[c] - p) * (X[a + 1] - q) - (X[c + 1] - q) * (X[a] - p)) / all, h = 1 - f - g;
      if (f > -1e-9 && g > -1e-9 && h > -1e-9) near[y * N + x] = Math.max(near[y * N + x], f * X[a + 2] + g * X[b + 2] + h * X[c + 2]);
    }
  }
  return { X, near, deep: Math.max(hi[2] - lo[2], hi[0] - lo[0]) };
}
/** So much of some lines on a mesh is in sight of that eye, by what of them no triangle hides. */
function inSight(at, tri, lines, eye, N = 90) {
  const { X, near, deep } = seenBy(at, tri, eye, N), hides = 0.035 * deep;
  let all = 0, seen = 0;
  for (const [a, b] of lines) {
    const mid = [0, 1, 2].map((k) => (X[3 * a + k] + X[3 * b + k]) / 2), l = Math.hypot(...[0, 1, 2].map((k) => at[3 * b + k] - at[3 * a + k])), x = Math.floor(mid[0]), y = Math.floor(mid[1]);
    let before = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const z = near[(y + j) * N + x + i]; if (z > -Infinity) before = Math.min(before, z); }
    all += l; if (!(before > mid[2] + hides)) seen += l;
  }
  return seen / all;
}

// (On the page before, ooo from behind showed its eye 18 % of the cut, and the three slits at its handles were all that there was to see of it.)
test('from wherever it is looked at, the side of a figure that the eye sees is the one that opens: of its cut more is in sight than of the one on the other side', () => {
  for (const name of ['oo', 'ooo', '3333', 'o33', 'xxx', '532', '632', '2222']) {
    const m = model(name), w = printedUnfold(m, CELL), side = [false, true].map((behind) => {
      whole(makeOpen(m, 1, behind));
      const s = openShape(m, w, true, 1, null, behind), { e } = standing(s), { border } = openOf(m, 1, behind).sheet;
      return { s, front: e, at: standsIn(s), cut: border.filter((b) => b.side >= 0).flatMap((b) => b.points.slice(1).map((q, i) => [b.points[i], q])) };
    }), A = standing(side[0].s);
    for (const [k, way] of WAYS.entries()) {
      const e = unit([0, 1, 2].map((d) => way[0] * A.r[d] + way[1] * A.u[d] + way[2] * A.e[d])), r = unit(cross(Math.abs(e[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], e)), eye = { r, u: cross(e, r), e };
      const S = sheetOn(name, { kind: 'quotient', t: 0.5, eye: azElRollOf(fromAxes(eye.r, eye.u, eye.e)) }), { shape } = S.told, [own, other] = (shape.behind ? [side[1], side[0]] : side).map((x) => inSight(x.at, x.s.tri, x.cut, eye));
      const why = `${name}, way ${k}: it opens ${shape.behind ? 'from behind' : 'from the front'}, with ${(100 * own).toFixed(0)} % of the cut in sight, and the other one has ${(100 * other).toFixed(0)} %`;
      assert.ok(shape.opens && dot(standing(shape).e, e) > 0, why);
      assert.ok(own > other - 0.1 && own > 0.25, why);
      if (dot(side[0].front, e) ** 2 > 0.25) assert.ok(own > 0.6 && own > other + 0.25, why);
    }
  }
});

test('the side is chosen while the figure stands shut, and stays while any of it is open, wherever a hand turns it meanwhile', () => {
  for (const name of ['ooo', '532', '632']) {
    const S = sheetOn(name, { kind: 'quotient', t: 0.5, eye: { az: 2.8, el: 0.3 } }), { stage } = S.parts, side = () => S.told.shape.behind;
    assert.equal(side(), true, `${name}: from behind`);
    stage.view = { ...stage.view, az: -0.32, el: 0.2 };
    for (const [t, tile] of [[0.5, 0], [0.1, 0], [0, 0], [0, 0.5], [0, 0], [0.9, 0]]) { S.way(t, tile); S.frames(3, S.wake); assert.equal(side(), true, `${name}: at ${t}, ${tile} with the eye in front of it`); }
    // (shut it is seen from the front, and that side is made and opens)
    S.way(1, 0); S.frames(3, S.wake); S.parts.print.makeOpening(true); S.way(0.6, 0); S.frames(3, S.wake);
    assert.equal(side(), false, `${name}: shut, and opened once more`);
    // (and where there was no time to make it the way sets out with it all the same)
    S.way(1, 0); stage.view = { ...stage.view, az: 2.8, el: 0.3 }; S.way(0.97, 0);
    assert.equal(side(), true, `${name}: turned round and opened in one picture`);
  }
});

/** The triangles of a mesh as one number, in whatever order they come. */
const trianglesOf = (tri) => { let h = 0; for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]]; h = (h + (a + b + c) * 7919 + a * b + b * c + c * a) % 1e9; } return h; };

// (A figure at rest is read off several sharp pictures, and where each of its corners lies in them is told for the mesh that it is drawn from. The two sides open as two meshes. In the first page that had them the one was read where the corners of
// the other lay: 3333 in the Pebbles stood there in slivers from the moment that it had been turned round until the way set out)
test('turned round with Unfold up, a figure is read where its own corners lie in every picture, and stays as sharp as it was', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { afterPicture } = loop, turns = new Map(); loop.afterPicture = (key, fn) => { turns.set(key, fn); }; t.after(() => { loop.afterPicture = afterPicture; });
  // (frames, with the page's timers and its spare time)
  const go = (S, n, each = () => {}) => { for (let i = 0; i < n; i++) { S.frames(1); t.mock.timers.tick(17); for (const [key, fn] of [...turns]) { turns.delete(key); if (fn(4) && !turns.has(key)) turns.set(key, fn); } each(); } };
  for (const name of ['oo', '3333']) {
    const S = sheetOn(name, { kind: 'pebbles', t: 1, apart: true, eye: { az: -0.32, el: 0.2 } }), { stage, print } = S.parts, seen = { soft: 0, torn: 0 };
    const look = () => { const { fine, shape } = S.told; if (!fine) seen.soft++; else if (trianglesOf(fine.tri) !== trianglesOf(shape.mesh.at(1).tri)) seen.torn++; };
    S.wake(); go(S, 200); assert.ok(S.print.fine().opens && S.told.fine, `${name}: at rest it has its sharp pictures, and so has what is to open`);
    for (const az of [2.8, -0.32]) { stage.view = { ...stage.view, az }; print.makeOpening(); go(S, 120, look); assert.ok(S.print.behind === az > 0 && S.print.fine().opens, `${name}, seen from ${az}`); }
    assert.deepEqual(seen, { soft: 0, torn: 0 }, name);
    S.way(0.97, 0); go(S, 2, look); assert.ok(S.told.shape.opens && !seen.torn, `${name}: and as it sets out`);
  }
});

// (Where the Pattern was not moved for the other side, nothing else had it painted again: the one tile was read off the picture of the other)
test('and it is read off a picture of that side which stands there, in a print that runs too, and wherever the Pattern stands', () => {
  const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6 * (1 + Math.abs(b[i])));
  for (const [name, more] of [['oo', {}], ['oo', { ready: slid }], ['oo', { kind: 'jets', ready: slid }], ['23i', {}], ['of', {}], ['ooo', { late: true, ready: slid }]]) {
    const S = sheetOn(name, { t: 1, eye: { az: -0.32, el: 0.2 }, ...more }), { stage, print } = S.parts, why = `${name} ${JSON.stringify(more)}`; let views = [];
    // (a picture that comes late is of the view that it was painted in, a picture or two before)
    const painted = () => { views = [S.said.view, ...views].slice(0, more.late ? 4 : 1); }, look = (k) => { const { shape } = S.told; assert.ok(views.some((v) => same(v, shape.from)), `${why}, picture ${k}: the ${shape.behind ? 'back' : 'front'} is read off another picture`); };
    S.wake(); S.frames(4, painted); painted();
    for (const az of [2.8, -0.32]) {
      const had = S.told.shape.behind;
      stage.view = { ...stage.view, az }; print.makeOpening(true); assert.equal(S.told.shape.behind, had, `${why}: turned round, and no picture of that side as yet`);
      for (let k = 1; k < 9; k++) { S.frames(1); painted(); look(k); }
      assert.ok(S.told.shape.opens && S.told.shape.behind === az > 0, `${why}: seen from ${az}`);
    }
  }
});

/** How far the middle of the open tile is from that of the picture at a place of the way, and how the tile is turned there. */
const middleIn = (S) => { const { camera } = S.picture().f, p = apply(camera, [0, 0, 1]); return { far: Math.hypot(p[0], p[1]) / (S.m.kind === 'E' ? Math.hypot(camera[0], camera[3]) : 1), turn: S.m.kind === 'H' ? turnIn(camera) : S.m.kind === 'E' ? Math.atan2(camera[3], camera[0]) : Math.atan2(camera[3] - camera[1], camera[0] + camera[4]) }; };
const apartBy = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** An eye before the front of a figure, and one behind it. */
const FRONT = { az: -0.32, el: 0.2 }, BACK = { az: 2.8, el: 0.3 };
/** The Pattern of a hyperbolic surface, slid by a hand. */
const slid = (m) => { m.st.view = mul(PLANES[1].frame([0, 0, 1], unitPt([0.3, 0.2, 1])), m.st.view); refreshView(m); };
/** And turned on its place, as two fingers or Shift do it, by a third of a turn. */
const turned = (m) => { m.st.view = mul(rot(2), m.st.view); refreshView(m); };
/** Surfaces of handles, cross-caps and plain mirrors: their Patterns open on the middle of the tile. */
const AMID = ['oo', 'ooo', 'oooo', 'oox', 'xxxx', 'o**', '**xx', '****'];

// (On the page before, the last stretch took the middle of ooo 1.4 of the plane's units aside, a third of the disc, and that of oo 0.64; and from behind it would have been 2.4 and 1.8.)
test('of a surface that opens on the middle of its tile what is in the middle there is in the middle all the way on, and as upright; from behind it is the mirror image; and the Pattern is home again once the figure is shut', () => {
  for (const name of AMID) {
    assert.ok(opensAmid(model(name).st), name);
    const turns = [];
    for (const eye of [FRONT, BACK]) {
      const S = sheetOn(name, { kind: 'quotient', eye }), was = [];
      for (const tile of [0, 0.3, 0.7, 0.9, 0.999]) { S.way(0, tile); S.frames(2, S.wake); was.push(middleIn(S)); }
      const why = `${name} from ${eye.az}: ${was.map(({ far, turn }) => `${far.toFixed(3)} at ${((180 * turn) / Math.PI).toFixed(0)}`)}`;
      assert.ok(was.every(({ far, turn }) => far < 1e-6 && apartBy(turn, was[0].turn) < 1e-6), why);
      turns.push(was[0].turn);
      // the Pattern itself stands there at the end
      const { goes } = S.told.shape; S.toEnd(); S.frames(2, S.wake);
      assert.ok(Math.hypot(goes[2], goes[5]) < 1e-6, why);
      S.fromEnd(0.4); S.frames(2, S.wake); S.way(0.5, 0); S.frames(2, S.wake); S.way(1, 0); S.frames(2, S.wake);
      S.putAway();
      const isHome = () => standsAsItOpens(S.m) && viewToken(S.m) === viewToken(model(name));
      assert.ok(isHome(), `${name} from ${eye.az}: shut, the Pattern is where it was`);
      // (and there it stays while nothing is to open, though what would open is made ahead for every side that the eye sees: the tab of the Pattern and the address would have it elsewhere)
      for (const az of [2.8, -0.32]) { S.parts.stage.view = { ...S.parts.stage.view, az }; S.parts.print.makeOpening(true); assert.ok(isHome(), `${name}, seen from ${az} with Unfold away`); }
    }
    assert.ok(apartBy(turns[0], -turns[1]) < 1e-3, `${name}: turned by ${turns.map((a) => ((180 * a) / Math.PI).toFixed(1))} from the one side and the other`);
  }
});

// ("the unfolding respects the default view": his rule of 12 Dec 2026. The star of 632 stands in the middle there, and a cone point of 532, 222 or o33 in its place)
test('on every surface that opens elsewhere the way ends on the Pattern as that opens, from the front and from behind; and where he has moved the Pattern, it ends where he has it, from either side', () => {
  for (const name of ['o2', 'o33', '23*', '532', 'x', '222', '632', '22*', '23i', '*642', '*2223', 'of', 'oof', '3.', '*6.', 'ii', '22i']) {
    for (const eye of [FRONT, BACK]) {
      const S = sheetOn(name, { kind: 'quotient', tile: 0.5, eye }), home = model(name).st.view;
      assert.deepEqual(S.m.st.view, home, `${name} from ${eye.az}`);
      S.toEnd(); S.frames(3, S.wake); assert.deepEqual(S.m.st.view, home, `${name} from ${eye.az}, at the end`);
    }
  }
  // (slid, turned on its place, and put aside in its pane)
  for (const [name, more] of [['oo', { ready: slid }], ['ooo', { ready: slid }], ['3333', { ready: slid }], ['ooo', { ready: turned }], ['3333', { ready: turned }], ['ooo', { off: [0.2, 0], zoom: 1.5 }]]) for (const eye of [FRONT, BACK]) {
    const S = sheetOn(name, { kind: 'quotient', eye, ...more }), had = model(name); more.ready?.(had);
    S.way(0, 0.5); S.frames(2, S.wake); assert.ok(standsAsItOpens(had) === !more.ready && S.m.st.view.every((v, i) => Math.abs(v - had.st.view[i]) < 1e-9), `${name} from ${eye.az}, moved before: ${Object.keys(more)}`);
  }
});

/** Far along the way of the copies, a hair before its end. */
const LAST = 0.999, along = (S, ...tiles) => tiles.map((tile) => { S.way(0, tile); S.frames(2, S.wake); return middleIn(S); });
/** Shut, and Unfold put away. */
const shutAway = (S) => { S.way(0.5, 0); S.frames(2, S.wake); S.way(1, 0); S.frames(2, S.wake); S.putAway(); };

// (Until the last build before it was live only the seven of handles, cross-caps and plain mirrors were: from behind the last stretch took 3333 aside by 1.3 of the plane's units, 222222 by 1.8 and ××× by 1.5, which on the page before had stayed in the
// middle from there too, for they were cut in front)
test('where the Pattern has the tile in its middle that opens in front, the one that opens from behind ends there in its place, upright as its mirror image; and the Pattern is home again once the figure is shut', () => {
  for (const name of ['3333', '222222', '22222', '***', '642', 'iii', 'ffff', '288', 'xxx', '2222', '22x']) {
    const [front, back] = [FRONT, BACK].map((eye) => {
      const S = sheetOn(name, { kind: 'quotient', eye }), home = model(name), was = along(S, 0, 0.9, LAST), why = `${name} from ${eye.az}`;
      assert.equal(S.told.shape.behind, eye === BACK, why);
      // (in front it ends on the Pattern as that opens, as it did)
      if (eye === FRONT) assert.deepEqual(S.m.st.view, home.st.view, why);
      assert.ok(was.every(({ turn }) => apartBy(turn, was[0].turn) < 1e-6), `${why}: nothing turns in the last stretch`);
      S.toEnd(); S.frames(2, S.wake);
      const { goes } = S.told.shape, far = S.m.kind === 'H' ? Math.acosh(Math.max(1, goes[8])) : Math.hypot(goes[2], goes[5]);
      S.fromEnd(0.4); S.frames(2, S.wake); shutAway(S);
      assert.ok(standsAsItOpens(S.m) && viewToken(S.m) === viewToken(home), `${why}: and shut`);
      return { far, turn: was[2].turn };
    });
    assert.ok(front.far < 0.2 && Math.abs(back.far - front.far) < 1e-6 && apartBy(back.turn, -front.turn) < 1e-6, `${name}: the middle ends ${front.far.toFixed(3)} aside from the front, and ${back.far.toFixed(3)} from behind, turned by ${front.turn.toFixed(3)} and ${back.turn.toFixed(3)}`);
  }
});

/** The first Length of a surface made longer or shorter by its slider, with nobody having moved the Pattern. */
const longer = (by) => (m) => { const [{ id, len }] = cutsOf(m); setLen(m, id, by * len); settle(m); };

// (From behind ooo ended 4.3 aside with its Pattern at 1.02 times, 2.2 with its first Length a fifth shorter, and oo 2.9 and 1.8)
test('a Pattern that is only nearer, or has another Length, is nobody\'s: from behind it ends as near to the middle as from the front, as near as he has it, and is then as it was', () => {
  for (const [name, more] of [['ooo', { zoom: 1.02 }], ['oo', { zoom: 2 }], ['3333', { zoom: 2 }], ['ooo', { ready: longer(0.8) }], ['oo', { ready: longer(1.3) }], ['o**', { ready: longer(1.8) }], ['***', { ready: longer(1.3) }]]) {
    const [front, back] = [FRONT, BACK].map((eye) => {
      const S = sheetOn(name, { kind: 'quotient', eye, ...more }), had = makeModel(parseSignature(name)), why = `${name} ${JSON.stringify(more)}${more.ready ? ' slid' : ''} from ${eye.az}`; more.ready?.(had);
      const [, { far }] = along(S, 0.5, LAST);
      // (and an address tells it as it was, for the page that it opens does the same)
      if (eye === BACK) assert.ok(S.parts.openHand.asOpened()?.view.every((v, i) => Math.abs(v - had.st.view[i]) < 1e-9), `${why}: in an address`);
      shutAway(S);
      assert.ok(S.m.st.view.every((v, i) => Math.abs(v - had.st.view[i]) < 1e-9) && S.m.st.root === had.st.root && S.page.view.patZoom === (more.zoom ?? 1), `${why}: and shut`);
      return far;
    });
    assert.ok(front < 0.15 && back < front + 1e-3, `${name} ${Object.keys(more)}: ${front.toFixed(3)} from the front, ${back.toFixed(3)} from behind`);
  }
});

// (Where the copies are not alike the one opens that the Pattern is told from. As it was stood for the back, 4 units away, it was told from another tile: under Time + Color ooo ended 4.7 aside from behind, and oo 3.5 where that was put on with the tile
// open, until the last build before it was live)
test('under Time + Color the copy that is open from behind ends in the middle as well, also where that is put on, changed or taken off while it lies open, and in another print', (t) => {
  t.after(tcClear);
  const put = (m, law) => (law ? tcSet({ ...tcParse(law), sig: tcSigOf(m) }) : tcClear());
  for (const [name, law, other] of [['ooo', 'c2.1.0.0.0.0.0', 'c2.0.1.0.0.0.0'], ['oo', 'c2.1.0.0.0', 'c3.1.0.1.0'], ['3333', 'c3.0.1.2', 'c3.1.1.1'], ['2222', 'c2.0.1.1.0', 'c2.1.1.0.0']]) for (const first of [law, '']) {
    tcClear();
    const S = sheetOn(name, { kind: 'jets', tile: 0.5, eye: BACK, ready: (m) => put(m, first) }), home = model(name), says = [], ends = (what) => { const [{ far }] = along(S, LAST); says.push(`${what} ${far.toFixed(3)}`); assert.ok(far < 1e-6 && S.told.shape.behind, `${name}: ${says}`); S.way(0, 0.5); S.frames(2, S.wake); };
    ends(first ? 'with it' : 'without');
    for (const next of first ? [other, ''] : [law, other]) { put(S.m, next); S.wake(); S.frames(3, S.wake); ends(next || 'without'); }
    S.page.print.kind = 'quotient'; S.print.reset('paint', 1); S.wake(); S.frames(3, S.wake); ends('in the Quotient');
    shutAway(S); assert.ok(standsAsItOpens(S.m) && viewToken(S.m) === viewToken(home), `${name}: and shut it is home`);
  }
});

// (By the key Unfold opens in the Quotient, and of ooo, 2222 and their like, which stand with their ink toward the eye, mostly on the back. The cut went through the drawing as he took the Swirls or Draw there: three to nine pieces, and a bare middle. Found by the last reader, Sat 2 Jan 2027)
test('the Swirls and Draw, taken while the back lies open, have the front open from there on, with its tile in the middle, at the end too and where a hand has slid it; and the print of before leaves it so', () => {
  for (const name of ['ooo', 'oo', '222222', '3333', '2222']) for (const kind of ['clocks', 'draw']) for (const [says, at] of [['folded', { t: 0.6, tile: 0 }], ['the tile', { tile: 0.5 }], ['nearly the end', { tile: 0.95 }], ['the end', { tile: 0.5, ends: true }], ['slid', { tile: 0.5, slides: true }]]) {
    const S = sheetOn(name, { kind: 'quotient', eye: BACK, ...at }), is = `${name}, ${kind}, ${says}`, take = (print) => { S.page.print.kind = print; S.print.reset(at.ends ? 'tiled' : 'paint', 1); S.wake(); S.frames(4, S.wake); };
    assert.ok(S.told.shape.behind, is);
    if (at.slides) { drag(S, [600, 400], [640, 420]); S.frames(30); }
    if (at.ends) { S.toEnd(); S.frames(3, S.wake); }
    const before = S.print.hand?.by;
    take(kind);
    if (at.ends) { assert.ok(standsAsItOpens(S.m, 0.05), `${is}: the Pattern is home, where the drawing is in the middle, or as near to that as the tile's middle is`); S.way(0, 0.5); S.frames(2, S.wake); }
    assert.equal(S.told.shape.behind, false, is);
    if (at.slides) assert.ok(before && S.print.hand?.by.every((v, i) => Math.abs(v - before[i]) < 1e-9), `${is}: what the hand did stays`);
    else if (at.tile) { const [{ far }] = along(S, LAST); assert.ok(far < 1e-6, `${is}: it ends ${far.toFixed(3)} aside`); }
    take('quotient'); assert.equal(S.told.shape.behind, false, `${is}: and back in the Quotient`);
  }
});

// (What a hand has done was told anew by the opening of the front, whichever side lay open: 2222 leapt by 138 px under a drag of 3, and 3333 by 1.3 of the plane's units and a quarter turn as another print was chosen after a slide. Found by the last reader, Sat 2 Jan 2027)
test('a hand slides what lies open from behind as it does from the front, a picture after the other, and another print leaves it where the hand did', () => {
  for (const [name, tile] of [['2222', 0.9], ['22x', 0.9], ['333', 0.9], ['3333', 0.95], ['ooo', 0.9]]) for (const [from, eye] of [['the front', FRONT], ['behind', BACK]]) {
    const S = sheetOn(name, { kind: 'quotient', eye, tile }), at = () => S.at([0, 0, 1]).slice(0, 2), says = `${name} from ${from}`, mouse = { pointerType: 'mouse' };
    assert.equal(S.told.shape.behind, from === 'behind', says);
    let was = at(); S.say('pointerdown', 1, [600, 400], mouse); S.frames();
    for (let k = 1; k <= 6; k++) { S.say('pointermove', 1, [600 + 6 * k, 400], mouse); S.frames(); const is = at(), by = Math.hypot(is[0] - was[0], is[1] - was[1]); assert.ok(by < 9, `${says}: it goes by ${by.toFixed(0)} px as the hand goes 6`); was = is; }
    S.frames(20); S.say('pointerup', 1, [636, 400], mouse); S.frames(40);
    const left = at(), { turn } = middleIn(S);
    S.page.print.kind = 'pebbles'; S.print.reset('paint', 1); S.wake(); S.frames(4, S.wake);
    const now = at(), by = Math.hypot(now[0] - left[0], now[1] - left[1]), round = apartBy(middleIn(S).turn, turn);
    assert.ok(by < 1 && round < 1e-3, `${says}: another print moves it by ${by.toFixed(0)} px and turns it by ${round.toFixed(2)}`);
  }
});

// (Asked at half of the copies' way it said nothing, for the tile is in the middle there whatever the end is: until the last build before it was live the next one from the front ended 4.2 aside)
test('from its end over to the Pattern, the picture stays as it was seen; and the next time it is as if nobody had moved it, but where he has', () => {
  for (const moved of [false, true]) {
    const S = sheetOn('ooo', { kind: 'quotient', eye: BACK });
    S.toEnd(); S.frames(3, S.wake);
    const seen = S.m.st.view.slice(), home = model('ooo').st.view;
    S.parts.openHand.stays(); S.parts.openHand.unroll(null);
    assert.deepEqual(S.m.st.view, seen);
    if (moved) slid(S.m);
    const his = S.m.st.view.slice();
    S.parts.stage.view = { ...S.parts.stage.view, ...FRONT };
    S.parts.print.makeOpening(true); S.parts.openHand.takeSide(true);
    const [{ far }] = along(S, LAST);
    assert.equal(S.told.shape.behind, false);
    if (moved) assert.deepEqual(S.m.st.view, his); else assert.ok(far < 1e-6, `from the front: ${far}`);
    shutAway(S); assert.ok((moved ? his : home).every((v, i) => Math.abs(v - S.m.st.view[i]) < 1e-9), 'and shut');
  }
});

// (Of the surfaces without cone points, corners and funnels: on the others something of their own tells where the pattern opens. oo had the middle of its first pair there, 0.64 from that of its tile.)
test('a surface of handles, cross-caps and plain mirrors opens on the middle of its tile', () => {
  for (const name of [...AMID, 'ooooo', 'ooooooo', 'oxx', 'xxx', 'oo*']) {
    const { model: m } = opening(name), s = openShape(m, printedUnfold(m, CELL), true), far = Math.acosh(Math.max(1, s.goes[8]));
    assert.ok(far < 0.2, `${name}: ${far.toFixed(3)} from it`);
    const tok = viewToken(m), moved = { ...m, st: { ...m.st } };
    recentre(moved);
    assert.equal(viewToken(moved), tok, `${name}: and Reload brings it back there`);
  }
  // (the line between the two pairs of oo, level, through the middle of the picture: "the black line, the equator, ends up directly in the center")
  const m = model('oo'), mids = m.st.pants.map((_, y) => apply(m.geo.M[y], m.geo.hex[y].centre));
  assert.ok(Math.abs(mids[0][0]) < 1e-9 && Math.abs(mids[0][0] + mids[1][0]) < 1e-9 && Math.abs(mids[0][1] + mids[1][1]) < 1e-9 && mids[0][1] * mids[1][1] < 0, JSON.stringify(mids));
});

/** How large each hole of a figure is that one sees through, in px of a picture of N by N: what of it is bare, and not joined to the ground about the figure. */
function holesIn(near, N) {
  const of = new Uint8Array(N * N), sizes = [];
  const fill = (o) => { let n = 0; for (const todo = [o]; todo.length;) { const q = todo.pop(); if (near[q] > -Infinity || of[q]) continue; of[q] = 1; n++; if (q % N) todo.push(q - 1); if (q % N < N - 1) todo.push(q + 1); if (q >= N) todo.push(q - N); if (q < N * N - N) todo.push(q + N); } return n; };
  for (let i = 0; i < N; i++) for (const o of [i, N * N - 1 - i, i * N, i * N + N - 1]) fill(o);
  for (let o = 0; o < N * N; o++) { const n = fill(o); if (n > 8) sizes.push(n); }
  return sizes.sort((a, b) => a - b);
}

// (Of oo he said, turned so: "it helps if it's at an angle a little bit ... slightly tilted as I look into the picture. So it helps me visualize the cut". The stage's own eye stands 9 degrees aside of their front.)
test('the figures of oo and ooo open at an angle, with every one of their holes still open to the eye; and every other figure opens to the eye that it had', () => {
  for (const name of [...TWO, ...ONE, 'o', '**', '222222', 'ooooo']) {
    const m = model(name), first = firstEye(m);
    if (!['oo', 'ooo'].includes(name)) { assert.equal(first, null, name); continue; }
    const shape = printedUnfold(m, CELL), at = standsIn(shape), [x, y, z] = standing(shape).e, N = 200;
    const [was, is] = [HOME_EYE, first].map(({ az, el }) => ({ aside: az - Math.atan2(-x, y), up: el - Math.asin(z), holes: holesIn(seenBy(at, shape.mesh.at(1).tri, axesOf(viewOf(az, el)), N).near, N) }));
    const why = `${name}: ${JSON.stringify(was)}, and now ${JSON.stringify(is)}`;
    assert.ok(Math.abs(was.aside) < 0.2 && Math.abs(is.aside) > 0.35 && Math.abs(is.aside) < 0.6 && Math.abs(is.up) < 0.25, why);
    assert.ok(is.holes.length === name.length && is.holes[0] > 0.6 * was.holes[0] && is.holes.reduce((a, b) => a + b) > 0.9 * was.holes.reduce((a, b) => a + b), why);
  }
});
