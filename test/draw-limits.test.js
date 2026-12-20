// draw-limits.test.js: what a moving thing of the Draw print may be, and what the browser's store may hand back.
//
// One set of limits (draw-motion.js, CANNON and PULSE), which Solve keeps to and the model reads by, so that the
// drawing in the store is the drawing that was on the screen. A review of the print, Mon 14 Dec 2026, found that a
// slow cannon came out of Solve with a life of 50 periods and more, was read back with 48 and stood open after a
// reload; that it had hundreds of balls in the air in every copy; and that a stored drawing with numbers no hand
// makes gave balls that were no numbers at all. The rules here are swept: every count a cannon may have against a
// search that tries them all, every surface of the catalogue, every field of every stored thing against every kind
// of value that is not what it should be.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { fixPoint, someDir, step, turned, carried, flight, alongFlight, dist, distToStretch, FLIGHT_REST_H, FAR_H_COSH } from '../src/draw-geom.js';
import {
  DRAW_PERIOD, CANNON, PULSE, cannonLifeMost, pulseLifeMost, cannonTiming, cannonWay, ballsAt, ringsAt, solveCannon, gapsOf,
} from '../src/draw-motion.js';
import {
  createDrawing, makeElement, makeStroke, addItem, replaceItem, replaceItems, kept, packDrawing, unpackDrawing, foldItem, foldedItems, unfolded, reachFrom, hitItems,
} from '../src/draw-model.js';
import { apply3 } from '../src/tc-group.js';
import { lay, rnd, SURFACES } from './_draw-helpers.js';

const T = DRAW_PERIOD;
const CATALOGUE = JSON.parse(readFileSync(new URL('../data/famous-orbifolds.json', import.meta.url), 'utf8')).entries.filter((e) => e.kind !== 'bad').map((e) => e.ascii);
const stored = (dr, kind) => unpackDrawing(JSON.parse(JSON.stringify(packDrawing(dr, kind))), kind);

test('the limits hold together: what Solve may give is what the model reads, for every count of balls', () => {
  for (let n = 1; n <= CANNON.nMost; n++) {
    // (the longest a solved cannon's ball lasts: `flights` times between two balls, and an offset under a period)
    const longest = CANNON.flights / n + 1;
    assert.ok(longest <= cannonLifeMost(n) + 1e-12, `${n} a period: the longest life Solve gives (${longest}) is one the model reads (${cannonLifeMost(n)})`);
    assert.ok(n * cannonLifeMost(n) <= CANNON.inAir + 1e-9, `${n} a period: no more than ${CANNON.inAir} in the air`);
    assert.ok(n * pulseLifeMost(n) <= PULSE.inAir + 1e-9, `${n} rings a period: no more than ${PULSE.inAir} at once`);
  }
  assert.ok(cannonLifeMost(1) === CANNON.lifeMost && pulseLifeMost(1) === PULSE.lifeMost);
  // (a new cannon and a new pulse, as the bar makes them: a life of one period, up to eight balls and six rings)
  assert.ok(cannonLifeMost(8) >= 1 && pulseLifeMost(6) >= 1, 'what the bar makes is within them');
});

test('a solved cannon chooses the nearest attainable speed across all legal flight times', () => {
  const lens = [1e-5, 1e-3, 0.02, 0.3, 1, 2.7, 9, 40, 300, 4000, 1e5];
  const speeds = [1e-3, 0.02, 0.06, 0.5, 2, 16, 200];
  const taus = [0, 1 / 50, 1 / 7, 0.5, 0.99, 1.5];
  let some = 0, none = 0, faster = 0, slower = 0;
  for (let n = 1; n <= CANNON.nMost; n++) for (const len of lens) for (const v of speeds) for (const tau of taus) {
    const got = cannonTiming(len, v, n, tau), what = `a way ${len} long, a ball at ${v}, ${n} a period, an offset of ${tau}`;
    // every time a cannon may have, by trying them all
    const fits = [];
    for (let j = -CANNON.inAir; j <= CANNON.flights; j++) {
      const life = j / n + tau, speed = len / life;
      if (life >= CANNON.lifeLeast && life <= cannonLifeMost(n) && speed >= CANNON.speedLeast && speed <= CANNON.speedMost) fits.push(j);
    }
    if (!fits.length) { assert.equal(got, null, `${what}: no time fits, and none is given`); none++; continue; }
    some++;
    assert.ok(got && Number.isInteger(got.j) && fits.includes(got.j), `${what}: a time that fits (${got && got.j} of ${fits})`);
    assert.equal(got.life, got.j / n + tau, `${what}: the life`);
    assert.equal(got.speed, len / got.life, `${what}: the speed`);
    assert.ok(n * got.life <= CANNON.inAir + 1e-9, `${what}: ${n * got.life} balls in the air, at most ${CANNON.inAir}`);
    const best = Math.min(...fits.map(j => Math.abs(len / (j / n + tau) - v)));
    assert.equal(Math.abs(got.speed - v), best, `${what}: the nearest speed among shots ${fits}`);
    if (got.speed > 1.5 * v) faster++;
    if (got.speed < v / 1.5) slower++;
    // and the model reads that cannon as it is
    const el = makeElement('E', 'cannon', [0, 0, 1], [1, 0, 0], { n, speed: got.speed, life: got.life });
    assert.equal(el.life, got.life, `${what}: the model keeps its life`);
    assert.equal(el.speed, got.speed, `${what}: and its speed`);
    assert.equal(el.n, n);
  }
  assert.ok(some > 1000 && none > 100, `both are met (${some} with a time, ${none} with none)`);
  assert.ok(faster > 100 && slower > 100, `and balls that had to be made faster (${faster}) and slower (${slower})`);
  for (const bad of [[0, 1, 2, 0], [-1, 1, 2, 0], [NaN, 1, 2, 0], [1, 1, 0, 0], [1, 1, 2, -0.1], [1, 1, 2, NaN]]) assert.equal(cannonTiming(...bad), null, `nothing for ${bad}`);
  for (const v of [0, -1, NaN, Infinity]) { const got = cannonTiming(2, v, 2, 0); assert.ok(got && got.speed >= CANNON.speedLeast && got.speed <= CANNON.speedMost, `a ball that had no speed (${v}) is given one`); }
});

test('the best speed can come from a later arrival or from a shot before the offset', () => {
  assert.deepEqual(cannonTiming(1, 1.1, 1, 0.5), { j: 1, life: 1.5, speed: 2 / 3 });
  assert.deepEqual(cannonTiming(1, 4, 4, 0.5), { j: -1, life: 0.25, speed: 4 });
  // Only the early shot clears the minimum speed on this short route.
  assert.deepEqual(cannonTiming(0.00025, 1, 4, 0.5), { j: -1, life: 0.25, speed: 0.001 });
});

test('a cannon Solve has closed is the same cannon when the store gives it back: slow ones and fast ones, one ball a period to twelve, on every surface of the catalogue', () => {
  let tried = 0, most = 0, longest = 0, quickened = 0;
  const kinds = new Set(), byN = new Map();
  assert.ok(CATALOGUE.length >= 90, `the catalogue is read (${CATALOGUE.length} surfaces)`);
  // (how far the ball flies in a period: far less than any closed way is long, which asked for a life of 50 periods
  // and more; about what he draws; as far as a hand can draw it: across the disc to a pixel from its rim, and on a
  // sphere nearly to the other side)
  const classes = [['slow', (r) => 0.02 + 0.04 * r()], ['usual', (r) => 0.3 + 2 * r()], ['fast', (r, kind) => (kind === 'S' ? 2 + 1.1 * r() : 3 + 6 * r())]];
  for (const sig of CATALOGUE) {
    const { set, locate } = lay(sig), kind = set.kind, unit = kind === 'E' ? (set.scale || 1) : 1, r = rnd(sig.length * 104729 + sig.charCodeAt(0));
    kinds.add(kind);
    for (const [name, speedOf] of classes) {
      const n = 1 + Math.floor(r() * CANNON.nMost);
      const P = fixPoint(kind, step(kind, set.p0, turned(kind, set.p0, someDir(kind, set.p0), 6.3 * r()), (set.room || 0.3) * 1.2 * r()));
      const it0 = makeElement(kind, 'cannon', P, turned(kind, P, someDir(kind, P), 6.3 * r()), { n, speed: unit * speedOf(r, kind), life: 1 });
      const dr = createDrawing();
      addItem(dr, it0);
      const res = solveCannon(set, locate, foldItem(it0, set, locate), T);
      const what = `${sig}, a ${name} cannon of ${n} a period (its ball flying ${(it0.speed / unit).toFixed(3)})`;
      tried++;
      assert.ok(res.ok, `${what}: solved (${res.why})`);
      const el = res.el;
      assert.ok(el.life >= CANNON.lifeLeast && el.life <= cannonLifeMost(n), `${what}: a life a cannon may have (${el.life}, at most ${cannonLifeMost(n)})`);
      assert.ok(el.speed >= CANNON.speedLeast && el.speed <= CANNON.speedMost, `${what}: a speed a cannon may have (${el.speed})`);
      if (el.speed > 2 * it0.speed) quickened++;
      // as the bar puts it into the drawing
      assert.ok(replaceItems(dr, [[it0.id, unfolded(kind, el)]]));
      const now = dr.items[0];
      assert.equal(now.life, el.life, `${what}: put in as it was solved`);
      assert.equal(now.speed, el.speed);
      assert.ok(foldItem(now, set, locate).closed, `${what}: closed in the drawing`);
      // and as the store gives it back
      const back = stored(dr, kind);
      assert.ok(back && back.items.length === 1, `${what}: read back`);
      const b = back.items[0], fb = foldItem(b, set, locate);
      assert.equal(b.life, now.life, `${what}: read back with the life it had`);
      assert.equal(b.speed, now.speed, `${what}: and the speed`);
      assert.equal(b.n, now.n);
      assert.ok(fb.closed, `${what}: closed still when the page is opened again`);
      // its balls in the air, in one copy, each at a place
      const way = cannonWay(set, fb, T);
      for (const u of [0, 0.37 * T, 5.2 * T, 40.01 * T]) {
        const balls = ballsAt(fb, way, u);
        assert.ok(balls.length <= CANNON.inAir, `${what}: ${balls.length} balls in the air, at most ${CANNON.inAir}`);
        most = Math.max(most, balls.length);
        for (const ball of balls) assert.ok(alongFlight(kind, way.legs, ball.s).x.every(Number.isFinite), `${what}: every ball has a place`);
      }
      longest = Math.max(longest, el.life);
      byN.set(n, (byN.get(n) || 0) + 1);
    }
  }
  assert.ok(kinds.has('H') && kinds.has('E') && kinds.has('S'), 'on all three kinds of surface');
  for (let n = 1; n <= CANNON.nMost; n++) assert.ok(byN.get(n) > 0, `cannons of ${n} a period were among the ${tried}`);
  // (the slow ones are the case: each of them would have had a life past what is read back)
  assert.ok(quickened >= CATALOGUE.length / 2, `the slow balls were made faster, to come in in time (${quickened} of ${tried})`);
  assert.ok(most > 12 && longest > 6, `long ways were among them (as many as ${most} balls in the air, a life of ${longest})`);
});

test('what is put in a thing\'s place is kept within what the store gives back, and a thing within it is left as it is', () => {
  const dr = createDrawing();
  const c = addItem(dr, makeElement('E', 'cannon', [0, 0, 1], [1, 0, 0], { n: 1, speed: 0.1, life: 25 }));
  assert.equal(c.life, 25, 'one ball a period may last 25 periods');
  assert.equal(kept(c), c, 'a cannon within the limits is the thing itself');
  assert.ok(replaceItem(dr, c.id, { ...c, n: 12 }));
  const now = dr.items[0];
  assert.equal(now.n, 12);
  assert.equal(now.life, cannonLifeMost(12), 'twelve a period: a life that leaves no more than 36 in the air');
  const back = stored(dr, 'E').items[0];
  assert.deepEqual({ n: back.n, life: back.life, speed: back.speed }, { n: now.n, life: now.life, speed: now.speed }, 'and the store gives back that cannon');
  // every count of every moving thing, within its limits and beyond them
  let swept = 0;
  for (const type of ['wheel', 'cannon', 'pulse']) for (const n of [-3, 0, 1, 7, 12, 13, 1e9, NaN]) for (const speed of [-1e9, -1, 0, 1e-9, 1, 199, 1e9, NaN]) for (const life of [-1, 0, 0.01, 1, 3, 30, 1e9, NaN]) {
    const it = makeElement('H', type, [0, 0, 1], [1, 0, 0], { n, speed, life, r: 0.1 });
    assert.equal(kept(it), it, `${type} made with ${n}, ${speed}, ${life}: within the limits as made`);
    const k = kept({ ...it, n, speed, life });
    assert.equal(k.n, it.n, `${type}: a count put in its place is read as the store would read it`);
    assert.equal(k.speed, it.speed);
    if (type !== 'wheel') assert.equal(k.life, it.life);
    swept++;
  }
  assert.ok(swept === 3 * 8 * 8 * 8);
  const st = makeStroke('E', [0, 0, 1, 1, 0, 1], {});
  assert.equal(kept(st), st, 'a stroke is left as it is');
  assert.equal(kept(null), null);
});

test('a way through more walls than are folded: its rest is no longer than the numbers carry, and every place along it is a place', () => {
  const { set } = lay('*237');
  const c = fixPoint('H', set.p0), d = someDir('H', c);
  for (const L of [5, 600, 5000, 9600, 1e6]) {
    const legs = flight(set, c, d, L);
    const last = legs[legs.length - 1];
    assert.ok(L < 100 ? !legs.cut : legs.cut, `a way ${L} long is ${L < 100 ? 'folded whole' : 'cut'} (${legs.length} legs)`);
    assert.ok(last.s1 - last.s0 <= FLIGHT_REST_H + 1e-9 || !legs.cut, `${L}: the rest left unfolded is ${last.s1 - last.s0} long`);
    for (const s of [0, 0.5 * L, 0.999 * L, L, 2 * L]) { const at = alongFlight('H', legs, s); assert.ok(at.x.every(Number.isFinite) && at.d.every(Number.isFinite), `${L}: a place at ${s}`); }
  }
  // (on a flat plane and on a sphere a long rest overflows nothing)
  for (const sig of ['*442', '*532']) { const { set: s2 } = lay(sig), k = s2.kind, p = fixPoint(k, s2.p0); const legs = flight(s2, p, someDir(k, p), 1e6); assert.ok(alongFlight(k, legs, 1e6).x.every(Number.isFinite), `${sig}: a place at the end of a long way`); }
});

test('what the store hands back, whatever it is: no thing with a number that is none, nothing beyond the limits, balls and rings that have places', () => {
  const bad = [NaN, Infinity, -Infinity, 1e200, -1e200, 1e-200, 0, -1, 1e9, '12', null, undefined, {}, [], true];
  let all = 0;
  for (const sig of ['*237', '*442', '*532', '2222', 'oo']) {
    const { set, locate } = lay(sig), kind = set.kind;
    // a drawing with one of everything, as the store has it
    const dr = createDrawing(), c = fixPoint(kind, set.p0), d = someDir(kind, c), pts = [];
    for (let i = 0; i <= 8; i++) { const p = step(kind, c, d, 0.05 * i); pts.push(p[0], p[1], p[2]); }
    addItem(dr, makeStroke(kind, pts, { ink: 'c1', w: 0.02, a: 1, beads: 3, speed: 1 }));
    addItem(dr, makeElement(kind, 'wheel', c, d, { r: 0.1, n: 5, speed: 1 }));
    addItem(dr, makeElement(kind, 'cannon', c, d, { r: 0.03, n: 3, speed: 0.7, life: 1 }));
    addItem(dr, makeElement(kind, 'pulse', c, d, { n: 2, speed: 0.4, life: 1 }));
    const good = packDrawing(dr, kind), copy = () => JSON.parse(JSON.stringify(good));
    assert.equal(unpackDrawing(copy(), kind).items.length, 4, `${sig}: the drawing as it was kept is read whole`);
    const check = (o, what) => {
      let back;
      assert.doesNotThrow(() => { back = unpackDrawing(o, kind); }, `${what}: read`);
      if (!back) return 0;
      const items = foldedItems(back, set, locate);
      for (const f of items) {
        const it = f.of;
        for (const k of ['w', 'a', 'n', 'speed', 'life', 'r', 'phase', 'beads']) if (k in it) assert.ok(Number.isFinite(it[k]), `${what}: the ${it.type}'s ${k} is a number (${it[k]})`);
        if (it.type === 'stroke') {
          assert.ok(it.raw.length >= 3 && it.raw.every(Number.isFinite), `${what}: a stroke's points are numbers`);
          for (const p of f.parts) assert.ok(p.pts.every(Number.isFinite), `${what}: and folded they are`);
          continue;
        }
        assert.ok(carried(kind, it.at) && it.aim.every(Number.isFinite) && f.q.every(Number.isFinite) && f.dir.every(Number.isFinite), `${what}: the ${it.type} stands at a place, with an aim`);
        if (it.type === 'cannon') {
          assert.ok(it.n >= 1 && it.n <= CANNON.nMost && it.life >= CANNON.lifeLeast && it.life <= cannonLifeMost(it.n) && it.speed >= CANNON.speedLeast && it.speed <= CANNON.speedMost, `${what}: a cannon within its limits (${it.n}, ${it.life}, ${it.speed})`);
          const way = cannonWay(set, f, T);
          for (const u of [0, 3.3 * T]) {
            const balls = ballsAt(f, way, u);
            assert.ok(balls.length <= CANNON.inAir, `${what}: ${balls.length} balls in the air`);
            for (const b of balls) assert.ok(alongFlight(kind, way.legs, b.s).x.every(Number.isFinite), `${what}: a ball ${b.s} along a way of ${way.len} (${way.legs.length} legs) has a place`);
          }
        }
        if (it.type === 'pulse') {
          assert.ok(it.n >= 1 && it.n <= PULSE.nMost && it.life >= PULSE.lifeLeast && it.life <= pulseLifeMost(it.n) && it.speed >= PULSE.speedLeast && it.speed <= PULSE.speedMost, `${what}: a pulse within its limits`);
          for (const u of [0, 3.3 * T]) { const rings = ringsAt(it, u, T); assert.ok(rings.length <= PULSE.inAir && rings.every((g) => Number.isFinite(g.rho)), `${what}: ${rings.length} rings, each as wide as a number`); }
        }
      }
      assert.ok(Number.isFinite(reachFrom(items, kind, set.p0)), `${what}: the drawing reaches a length that is a number`);
      const gaps = gapsOf(items, set, locate, true);
      assert.ok(Number.isFinite(gaps.worst), `${what}: how far it is from closing is a number (${gaps.worst})`);
      return back.items.length;
    };
    // every field of every thing, each value in turn; and each of the first numbers of each list
    let tried = 0;
    for (let i = 0; i < good.items.length; i++) for (const key of Object.keys(good.items[i])) for (const b of bad) {
      const o = copy();
      o.items[i][key] = b;
      check(o, `${sig}: the ${good.items[i].t} with ${key} = ${String(b)}`); tried++;
      if (!Array.isArray(good.items[i][key])) continue;
      for (let j = 0; j < Math.min(3, good.items[i][key].length); j++) {
        const o2 = copy();
        o2.items[i][key][j] = b;
        check(o2, `${sig}: the ${good.items[i].t} with ${key}[${j}] = ${String(b)}`); tried++;
      }
    }
    // every count at its most at once (the cannon whose way was 9600 long), and at its least
    for (const v of [1e9, -1e9, 1e-200]) {
      const o = copy();
      for (const it of o.items) { it.n = v; it.sp = v; it.life = v; it.r = v; it.w = v; it.ph = v; it.b = v; it.a = v; }
      assert.equal(check(o, `${sig}: every count ${v}`), 4, `${sig}: every count ${v}: the four things are read`);
    }
    // a point as far off as a point may be, and one past it
    if (kind === 'H') {
      const far = Math.sqrt(FAR_H_COSH * FAR_H_COSH - 1);
      const o = copy(); o.items[0].p = [0.9 * far, 0, 0, 0.1]; assert.equal(check(o, `${sig}: a stroke from far off`), 4);
      const o2 = copy(); o2.items[0].p = [1.1 * far, 0, 0, 0.1]; check(o2, `${sig}: a stroke from past where points are carried`);
      assert.equal(unpackDrawing(o2, kind).items[0].raw.length, 3, `${sig}: the point past it is left out, the other kept`);
    }
    // things that are not things, and drawings that are not drawings
    for (const junk of [null, 7, 'x', [], {}, { t: 'z' }, { t: 'c' }, { t: 's', p: 'no' }, { t: 'w', q: [1], d: [1, 2, 3] }, { t: 'p', q: [0, 0, 1], d: [0, 0] }]) {
      const o = copy();
      o.items.push(junk);
      assert.equal(check(o, `${sig}: a thing that is ${JSON.stringify(junk)}`), 4, `${sig}: ${JSON.stringify(junk)} is left out`);
    }
    for (const junk of [null, undefined, 3, 'x', [], {}, { v: good.v, kind }, { v: good.v, kind, items: 'no' }, { v: -1, kind, items: [] }]) assert.equal(unpackDrawing(junk, kind), null, `${sig}: ${JSON.stringify(junk)} is no drawing`);
    assert.ok(tried > 300, `${sig}: ${tried} drawings with one value that is not what it should be`);
    all += tried;
  }
  assert.ok(all > 1800, `${all} in all`);
});

// The eraser asks at every move of the hand. It asks a stroke's part where it lies before it asks each of its points
// (draw-model.js, ballOf): what it finds must be what the search through every point finds, which is written out
// here as it was.
function hitEveryPoint(items, set, locate, P, rad) {
  const kind = set.kind, loc = locate(fixPoint(kind, P)), q = fixPoint(kind, apply3(loc.f, P));
  const looks = [q];
  for (const wl of set.walls) looks.push(fixPoint(kind, apply3(wl.g, q)));
  const out = [];
  for (let k = items.length - 1; k >= 0; k--) {
    const it = items[k];
    let hit = false;
    if (it.type === 'stroke') {
      const lim = rad + it.w / 2;
      for (const part of it.parts) {
        const p = part.pts;
        for (const x of looks) {
          if (p.length === 3) { if (dist(kind, x, p) <= lim) hit = true; }
          for (let i = 3; i + 2 < p.length && !hit; i += 3) if (distToStretch(kind, x, [p[i - 3], p[i - 2], p[i - 1]], [p[i], p[i + 1], p[i + 2]]) <= lim) hit = true;
          if (hit) break;
        }
        if (hit) break;
      }
    } else {
      const lim = rad + (it.type === 'wheel' ? it.r : it.type === 'cannon' ? 3.4 * it.r : 0.5 * rad);
      for (const x of looks) if (dist(kind, x, it.q) <= lim) { hit = true; break; }
    }
    if (hit) out.push(it.id);
  }
  return out;
}

test('the eraser finds what a search through every point finds: lines short and long, dots, things, near and far, on every kind of surface', () => {
  let asked = 0, found = 0, none = 0;
  for (const sig of SURFACES) {
    const { set, locate } = lay(sig), kind = set.kind, unit = kind === 'E' ? (set.scale || 1) : 1, r = rnd(sig.length * 7717 + sig.charCodeAt(0)), dr = createDrawing();
    const any = (far) => fixPoint(kind, step(kind, set.p0, turned(kind, set.p0, someDir(kind, set.p0), 6.3 * r()), far * unit * r()));
    // lines of two points to sixty, a few of them longer than the piece is wide (on a sphere: more than half way round)
    for (let k = 0; k < 14; k++) {
      const a = any(1.2), d = turned(kind, a, someDir(kind, a), 6.3 * r()), n = 1 + Math.floor(60 * r() * r()), len = unit * (k % 5 === 0 ? 2.5 + 2 * r() : 0.05 + 0.8 * r()), pts = [];
      for (let i = 0; i <= n; i++) { const p = step(kind, a, turned(kind, a, d, 0.4 * Math.sin(i / 3)), (len * i) / Math.max(1, n)); pts.push(p[0], p[1], p[2]); }
      addItem(dr, makeStroke(kind, pts, { w: unit * (0.005 + 0.05 * r()) }));
    }
    for (let k = 0; k < 4; k++) { const a = any(1); addItem(dr, makeStroke(kind, [a[0], a[1], a[2]], { w: unit * 0.03 })); }
    for (const type of ['wheel', 'cannon', 'pulse']) addItem(dr, makeElement(kind, type, any(1), null, { r: unit * 0.08 }));
    const items = foldedItems(dr, set, locate);
    for (let k = 0; k < 400; k++) {
      const P = any(k % 3 === 0 ? 3 : 1), rad = unit * (k % 7 === 0 ? 0.4 : 0.002 + 0.06 * r());
      const got = hitItems(items, set, locate, P, rad), want = hitEveryPoint(items, set, locate, P, rad);
      assert.deepEqual(got, want, `${sig}: the eraser ${rad} wide at ${P.map((x) => x.toFixed(3))}`);
      asked++; if (want.length) found++; else none++;
    }
  }
  assert.ok(found > 1000 && none > 500, `it found something ${found} times of ${asked} and nothing ${none} times`);
});
