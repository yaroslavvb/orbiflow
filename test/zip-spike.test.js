// A cone point of Zip it up is a spike, as on the Surface's own figure (src/zipspike.js).
// His note of Fri 18 Dec 2026, 13:33, on 732 (n-1218-133313): "when I'm doing the zip proof, I want the endpoints to
// be more pointed, like in the original visualization of the shape."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { addSpike, coneRing, coneDir, spikeDims, spikeProfile, dirBetween, SPIKE_SECTORS, SPIKE_RINGS, SPIKE_TIP, MARK_BEYOND, CUSP_SHORT } from '../src/zipspike.js';
import { spikeOf } from '../src/figure-sizes.js';
import { patchOf } from '../src/zipword.js';
import { parseSignature, makeModel, featuresOf } from '../src/model.js';
import { Scene } from '../src/vendor/zipper/geo/scene.js';
import { ballOf, ballLook, slots } from '../src/vendor/zipper/zipper/view.js';
import { cornerOf } from '../src/vendor/zipper/zipper/lie.js';
import { stepsOf } from '../src/zipview.js';

const patchFor = (sig) => patchOf(featuresOf(makeModel(parseSignature(sig))));
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

test('a spike on the zipper\'s ball has the dimensions of the figure\'s spike for its order; a cusp\'s horn is shorter', () => {
  for (const order of [2, 3, 4, 5, 6, 7, 12, 30]) {
    for (const R of [0.44, 0.86, 1]) {
      const want = spikeOf(order, R), got = spikeDims(order, R, 1);
      near(got.th0, want.th0, 1e-12, `order ${order}, R ${R}: the foot`);
      near(got.h, want.h, 1e-12, `order ${order}, R ${R}: the height`);
      assert.equal(got.cusp, false);
      const half = spikeDims(order, R, 0.5);
      near(half.th0, want.th0 / 2, 1e-12, 'half the foot'); near(half.h, want.h / 2, 1e-12, 'half the height');
    }
  }
  // (a sharper point is a taller, narrower spike: the cone of angle 2 pi / order)
  assert.ok(spikeDims(7, 1).h > spikeDims(3, 1).h && spikeDims(3, 1).h > spikeDims(2, 1).h);
  assert.ok(spikeDims(7, 1).th0 < spikeDims(3, 1).th0);
  const horn = spikeDims(Infinity, 1), fig = spikeOf(Infinity, 1);
  assert.equal(horn.cusp, true);
  near(horn.h, CUSP_SHORT * fig.h, 1e-12, 'a cusp\'s horn');
  // (an order that is no order: the bluntest spike, and never a throw)
  assert.deepEqual(spikeDims(undefined, 1), spikeDims(2, 1));
  // its profile: the whole height at the tip, none at the foot's circle, and it goes down all the way
  for (const cusp of [false, true]) {
    assert.equal(spikeProfile(0, cusp), 1); assert.equal(spikeProfile(1, cusp), 0);
    for (let i = 1; i <= 20; i++) assert.ok(spikeProfile(i / 20, cusp) < spikeProfile((i - 1) / 20, cusp), `falls at ${i / 20}`);
  }
});

test('the cone points of a patch stand far out on a ball they have to themselves, and close in where handles or crosscaps come', () => {
  for (const sig of ['237', '732', '2222', '333', '236', '23i', '5.', '3*3']) {
    const r = coneRing(patchFor(sig));
    assert.equal(r.alone, true, `${sig}: no handle, no crosscap`);
    near(r.psi, 1.2, 1e-12, `${sig}: its ring`);
    near(r.k, 1, 1e-12, `${sig}: the figure's size`);
  }
  for (const sig of ['o33', '22x', 'o2', '2x']) {
    const r = coneRing(patchFor(sig));
    assert.equal(r.alone, false, sig);
    near(r.psi, 0.62, 1e-12, `${sig}: its ring`);
    assert.ok(r.k <= 0.62 + 1e-12 && r.k > 0.3, `${sig}: smaller spikes (${r.k})`);
  }
  // (thirteen points round one ball: each has room, so each is smaller)
  const many = coneRing(patchFor('2222222222222'));
  assert.ok(many.alone && many.k < 1 && many.k > 0.5, `thirteen points: ${many.k}`);
  // no two spikes of a ring stand in each other's foot
  for (const sig of ['237', '2222', '333', '2222222222222', 'o33', '22x', '236']) {
    const patch = patchFor(sig), r = coneRing(patch), pts = [...patch.zips.values()].filter((z) => z.kind === 'cone' || z.kind === 'cusp');
    const slot = slots(1).list[0], site = ballOf(slot, 20, { kind: 'ball', rims: new Map(), tubes: [], caps: [], aim: [0] }).sites[0].site;
    const dirs = pts.map((z) => coneDir(site, r, z.index, z.of));
    for (const d of dirs) { near(len(d), 1, 1e-12, `${sig}: a unit direction`); near(Math.acos(dot(d, site.n)), r.psi, 1e-9, `${sig}: on the ring`); }
    for (let i = 0; i < dirs.length; i++) for (let j = i + 1; j < dirs.length; j++) {
      const apart = Math.acos(Math.max(-1, Math.min(1, dot(dirs[i], dirs[j]))));
      const feet = spikeDims(pts[i].kind === 'cusp' ? Infinity : pts[i].order, 1, r.k).th0 + spikeDims(pts[j].kind === 'cusp' ? Infinity : pts[j].order, 1, r.k).th0;
      assert.ok(apart > feet * 1.05, `${sig}: points ${i} and ${j} stand ${apart.toFixed(3)} apart, their feet ${feet.toFixed(3)}`);
    }
  }
  assert.deepEqual(coneRing(null).alone, true, 'no patch: nothing to make room for');
});

test('the spike is a closed cone on the ball: its tip at its height, its foot on the sphere, its faces outward, its tip in the point\'s tint', () => {
  for (const [order, k] of [[2, 1], [3, 1], [7, 1], [7, 0.62], [Infinity, 1]]) {
    const scene = new Scene(), c = [0.3, -0.2, 0.1], R = 0.86;
    let d = [0, 0, 1], g = 1;
    const sp = addSpike(scene, { c, R, order, k, dir: () => d, grow: () => g, tint: 6 });
    const { positions: P, indices } = scene.finish();
    const dims = spikeDims(order, R, k), S = SPIKE_SECTORS, at = (v) => [P[3 * v], P[3 * v + 1], P[3 * v + 2]];
    assert.equal(sp.to - sp.from, scene.count, 'its vertices are all of the scene');
    // the tip
    for (let j = 0; j < S; j++) near(len(sub(at(sp.from + j), c)), R + dims.h, 2e-4, `order ${order}: the tip's ring is the tip`);
    near(len(sub(sp.tip(), c)), R + dims.h, 1e-12, 'tip()');
    near(len(sub(sp.beyond(), c)), R + dims.h + MARK_BEYOND * R, 1e-12, 'beyond(): the mark');
    near(dot(sub(sp.tip(), c), d) / (R + dims.h), 1, 1e-12, 'the tip is on its axis');
    // the foot: on the sphere (a hair inside), at the foot's angle from the axis
    const footRing = sp.from + (Math.max(1, Math.round(SPIKE_TIP * SPIKE_RINGS)) + 1 + (SPIKE_RINGS - Math.max(1, Math.round(SPIKE_TIP * SPIKE_RINGS)))) * S;
    for (let j = 0; j < S; j++) {
      const q = sub(at(footRing + j), c);
      assert.ok(len(q) <= R + 1e-5 && len(q) > R * 0.995, `order ${order}: the foot is on the ball (${len(q) / R})`);
      near(Math.acos(dot(q, d) / len(q)), dims.th0, 1e-6, `order ${order}: the foot's angle`);
    }
    // every vertex is on or outside the ball's sphere less a hair, and no higher than the tip
    for (let v = sp.from; v < sp.to; v++) { const r = len(sub(at(v), c)); assert.ok(r > R * 0.995 && r < R + dims.h + 1e-5, `order ${order}: vertex ${v} at ${r}`); }   // (positions are 32-bit)
    // faces: counter-clockwise seen from outside (the renderer's front), all that have an area
    let faces = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = at(indices[i]), b = at(indices[i + 1]), e = at(indices[i + 2]), n = cross(sub(b, a), sub(e, a));
      if (len(n) < 1e-9) continue;
      faces++;
      const mid = [(a[0] + b[0] + e[0]) / 3, (a[1] + b[1] + e[1]) / 3, (a[2] + b[2] + e[2]) / 3], m = sub(mid, c), out = sub(m, [d[0] * dot(m, d), d[1] * dot(m, d), d[2] * dot(m, d)]);
      assert.ok(dot(n, out) > 0 || dot(n, d) > 0, `order ${order}: face ${i / 3} faces outward`);
    }
    assert.ok(faces > 2 * S * (SPIKE_RINGS - 1), `order ${order}: ${faces} faces`);
    // the tint: the tip's stretch and nothing else
    const tint = scene.tint();
    assert.equal(tint.length, scene.count);
    const tipVerts = (Math.max(1, Math.round(SPIKE_TIP * SPIKE_RINGS)) + 1) * S;
    for (let v = 0; v < scene.count; v++) assert.equal(tint[v], v < sp.from + tipVerts ? 6 : 0, `vertex ${v}`);
    for (let i = 0; i < indices.length; i += 3) assert.ok(tint[indices[i]] === tint[indices[i + 1]] && tint[indices[i]] === tint[indices[i + 2]], 'a face has one tint');
    // it follows its direction, and is nothing while it has not risen
    d = [Math.SQRT1_2, 0, Math.SQRT1_2];
    scene.update();
    near(dot(sub(at(sp.from), c), d), R + dims.h, 2e-4, `order ${order}: the tip went with the axis`);
    g = 0.5; scene.update();
    near(len(sub(at(sp.from), c)), R + 0.5 * dims.h, 2e-4, `order ${order}: half risen`);
    g = 0; scene.update();
    for (let v = sp.from; v < sp.to; v++) assert.deepEqual(at(v), [Math.fround(c[0]), Math.fround(c[1]), Math.fround(c[2])], 'not risen: one point inside the ball');
    assert.ok(P.every(Number.isFinite));
  }
  // a spike with no tint leaves the scene without one
  const plain = new Scene();
  addSpike(plain, { c: [0, 0, 0], R: 1, order: 3, dir: () => [0, 0, 1] });
  assert.equal(typeof plain.tint, 'undefined');
});

test('between two directions the way is along the great circle', () => {
  const a = [1, 0, 0], b = [0, 1, 0];
  assert.deepEqual(dirBetween(a, b, 0), a); assert.deepEqual(dirBetween(a, b, 1), b);
  const m = dirBetween(a, b, 0.5);
  near(len(m), 1, 1e-12, 'unit'); near(m[0], Math.SQRT1_2, 1e-12, 'half way'); near(m[1], Math.SQRT1_2, 1e-12, 'half way');
  assert.deepEqual(dirBetween(a, a, 0.3), a);
});

test('the zip view draws every zipped cone point as a spike: in the tidy picture, in the steps after, and as it is zipped', () => {
  const src = fs.readFileSync(new URL('../src/zipview.js', import.meta.url), 'utf8');
  assert.match(src, /const spikes = cones\.map\(\(cn\) => spikeOn\(built\.scene, cn\)\)/, 'the tidy picture');
  assert.match(src, /prev: ph\.over \|\| ph\.ride \? landed\.map\(.*\) : prev\.map\(\(cn\) => \(\{ cn, spike: spikeOn\(sc, cn\) \}\)\),/, 'the points zipped before, in a step\'s phases, or all of them on the way over to the next picture and round with the ball as a crosscap is made: each once');
  assert.match(src, /own: own && .* \{ cn: own, spike: spikeOn\(sc, own, \(\) => corner, \(\) => smooth\(/, 'the point a step zips, rising where its edges meet');
  assert.match(src, /p: spike\.beyond\(\)/, 'its mark stands beyond the tip');
  assert.match(src, /all = stepsOf\(patch\); eye = ballFrame\(\);/, 'the frame has room for the spikes, and is the same for every picture of the ball');
  assert.ok(!/coneMarksFor/.test(src + fs.readFileSync(new URL('../src/zipview-hand.js', import.meta.url), 'utf8')), 'no flat mark on the ball is left');
});

// His note of Wed 23 Dec 2026, 17:40 (n-1223-174055): "I want to get rid of the strong jumps I see when I go between shapes." A spike dashed
// over the ball from where its edges met to its place in the last half second of the zip, a tenth of the ball's radius a picture.
test('the edges of a cone point meet on the way to the place where its spike is to stand, which goes straight out there from them', () => {
  let points = 0;
  for (const sig of ['732', '2222', '333', '23i', '3*3', 'o33', '22x', '222222', '5.']) {
    const patch = patchFor(sig), ring = coneRing(patch);
    for (const s of stepsOf(patch).steps) {
      const z = patch.zips.get(s.id), L = ballOf(slots(1).list[0], 20, ballLook(s.looks0[0], s.before.comps[0])), { site } = L.sites[0];
      if (z.kind !== 'cone' && z.kind !== 'cusp') { assert.equal(s.stand, null); continue; }
      const meet = cornerOf(s, L).n, place = coneDir(site, ring, z.index, z.of), angle = (a, b) => Math.acos(Math.min(1, dot(a, b)));
      near(angle(site.n, meet) + angle(meet, place), ring.psi, 1e-6, `${sig}, point ${z.id}: they meet between the rim's middle and its place`);
      assert.ok(angle(site.n, meet) > 0.2 && angle(site.n, meet) < 0.45, `${sig}, point ${z.id}: at the rim of the hole that the pair has`);
      points++;
    }
  }
  assert.ok(points >= 24, `${points} points`);
});
