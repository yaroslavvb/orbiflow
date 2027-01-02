// The picture that a surface wears as it opens where its copies have colours of their own (src/open-picture.js): what is to be seen lies in it, and it is not much coarser than the screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, rootAt, ROOT_NEAR, settle, shift } from '../src/model.js';
import { printFrame, printedUnfold } from '../src/printed-unfold.js';
import { makeOpen, openOf, openShape, pictureOf } from '../src/open-unfold.js';
import { PARTS, finerParts, finerPartsInSteps, packed, partsAt, roundPicture, sightOf } from '../src/open-picture.js';
import { createPrintMeter } from '../src/fidelity-printed.js';
import { meshOff } from '../src/open-landed.js';
import { PLANES, apply, mul } from '../src/three-planes.js';
import { rot, tx } from '../src/hyp.js';
import { inv3 } from '../src/gl-math.js';
import { moved } from '../src/open-hand.js';
import { whole } from '../src/in-steps.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { drag, notches, openSheet } from './_open-hand-helpers.js';
import { besideThePage } from './_print-card.js';

const shapes = new Map(['*642', '237', '532', '*532', '332', '*332', '3*2', 'x', '22', '2x'].map((name) => { const m = makeModel(parseSignature(name)); whole(makeOpen(m)); return [name, { o: openOf(m), shape: openShape(m, printedUnfold(m, { inverse: [1, 0, 0, 1] }), false) }]; }));
/** So much of the copies' way is made, and will be in a picture or two from now, when the one that is asked for is worn. */
const share = (kappa, tile, soon = 0) => Math.min(1, tile / (kappa > 0 ? 0.8 : 1) + soon);
const SOON = 1 / 30;

test('every copy that is on its way or at rest lies in the picture', () => {
  for (const [name, { o, shape }] of shapes) for (let k = 0; k <= 60; k++) {
    const tile = k / 60, { cell } = roundPicture(shape, tile), { kappa, copies } = shape, plane = PLANES[kappa];
    for (let i = 0; i < copies.count; i++) if (copies.at(i, share(kappa, tile, k ? SOON : 0))) for (const p of o.ring) {
      const q = plane.unit(apply(mul(cell.seen, copies.at(i, 1)), p)), r = kappa > 0 ? Math.hypot(q[0], q[1]) / (1 + q[2]) : Math.sqrt(Math.max(0, 1 - q[2]) / 2);
      assert.ok(r * cell.lens <= 1.0001, `${name}: copy ${i} at ${tile} lies ${r * cell.lens} from its middle`);
    }
  }
});

test('a pixel of the picture covers no more than two and a fifth of the screen, in the middle of the tile', () => {
  for (const [name, { shape }] of shapes) for (let k = 0; k <= 60; k++) {
    // (screen and picture as large as each other: the disc's radius is 0.47 of the picture, times the lens, and f.x of half the screen's width. The globe is twice as large on the screen as in the picture)
    const tile = k / 60, more = (shape.kappa < 0 ? 2 : 1) * printFrame({ shape, t: 0, tile, zoom: 1, cellScale: 1 }, 1000, 1000).x / (0.94 * roundPicture(shape, tile).zoom);
    assert.ok(more < 2.2, `${name} at ${tile}: ${more}`);
  }
});

test('while a few copies are out the globe\'s picture has its middle in the middle of them all, and holds them more closely than round the tile', () => {
  // (3∗2 goes over its shortest edge first, and the copy there ends nearly three times as far from the tile's middle as the tile itself)
  for (const [name, most] of [['3*2', 0.75], ['*532', 0.72], ['532', 0.85]]) {
    const { shape } = shapes.get(name), { cell } = roundPicture(shape, 1 / 60), alone = 0.96 / Math.sin(shape.copies.far(1 / 60 + 0.04) / 2);
    assert.ok(alone / cell.lens < most, `${name}: ${alone / cell.lens} of what it would take in round the tile`);
    const last = roundPicture(shape, 0.9);
    last.cell.seen.forEach((v, i) => assert.ok(Math.abs(v - shape.camera(0.9)[i]) < 1e-9, `${name}: and once there are many, what the eye has`));
  }
});

test('the picture is seen from where the screen is, from the page\'s own view at the end', () => {
  for (const [name, { shape }] of shapes) {
    const { from, cell } = roundPicture(shape, 1), view = mul(shape.near, shape.from);
    // (in the disc its middle is the tile's, and the Pattern's own picture comes before the copies do: torus-print.js, MOST_OUT)
    if (shape.kappa < 0) from.forEach((v, i) => assert.ok(Math.abs(v - view[i]) < 1e-6, name)); else assert.equal(from, shape.from);
    mul(cell.seen, shape.from).forEach((v, i) => assert.ok(Math.abs(v - from[i]) < 1e-9, name));
  }
});

test('the figure reads each place of the pattern where the picture has it', () => {
  // (the picture is drawn of the pattern as it is seen from `from`, and a place of the tile is in the pattern where `home` puts it)
  for (const [name, { shape }] of shapes) for (const tile of [0, 0.3, 0.7, 1]) {
    const { from, cell } = roundPicture(shape, tile), drawn = mul(pictureOf(cell), mul(from, shape.home));
    shape.seenIn(cell).forEach((v, i) => assert.ok(Math.abs(v - drawn[i]) < 1e-9, `${name} at ${tile}: ${v}, and it is drawn at ${drawn[i]}`));
  }
});

test('where a hand has slid the open tile, the picture holds all the copies that are out, and is as fine in the middle of the pane as it was: it is laid anew every half unit of the way, and not for every move', () => {
  const plane = PLANES[1];
  let asked = 0;
  for (const name of ['23i', '3333', 'o3', '*642']) for (const a of [0.3, 2.4]) {
    const m = makeModel(parseSignature(name)); whole(makeOpen(m));
    const o = openOf(m), first = openShape(m, printedUnfold(m), false), M = mul(rot(a), mul(tx(0.03), rot(-a)));
    let hand = null, laid = 0, last = first.from;
    for (let k = 1; k <= 100; k++) {
      const before = { view: m.st.view, root: m.st.root, zoom: 1, off: [0, 0], goes: first.goes };
      shift(m, M); if (!(rootAt(m)[2] < ROOT_NEAR)) settle(m);
      hand = moved(hand, M, before);
      const shape = openShape(m, printedUnfold(m, null, hand), false, 1, hand), now = mul(roundPicture(shape, 0.4).cell.seen, first.from);
      if (now.some((v, i) => Math.abs(v - last[i]) > 1e-6)) { laid++; last = now; }
      if (k % 25) continue;
      assert.equal(roundPicture(shape, 0).from, shape.from, `${name}: the tile alone fills its picture, wherever it lies`);
      for (const tile of [0.02, 0.15, 0.3, 0.45, 0.55]) {
        const { from, zoom, cell } = roundPicture(shape, tile), { copies } = shape, words = `${name}, ${(0.03 * k).toFixed(1)} toward ${a}, at ${tile}`;
        for (let i = 0; i < copies.count; i++) if (copies.at(i, share(1, tile, SOON))) for (const p of o.ring) {
          const q = plane.unit(apply(mul(cell.seen, copies.at(i, 1)), p));
          assert.ok((Math.hypot(q[0], q[1]) / (1 + q[2])) * cell.lens <= 1.0001, `${words}: copy ${i} lies in the picture`);
        }
        const drawn = mul(pictureOf(cell), mul(from, shape.home));
        shape.seenIn(cell).forEach((v, i) => assert.ok(Math.abs(v - drawn[i]) < 1e-6, `${words}: and is read where it is drawn`));
        // (the place in the middle of the pane, if a copy at rest is there: so many of the screen's pixels has one of the picture)
        const frame = printFrame({ shape, t: 0, tile, zoom: 1, cellScale: 1, hand }, 1000, 1000), mid = apply(plane.inv(frame.camera), [0, 0, 1]);
        if (!(plane.dist([0, 0, 1], mid) < copies.cover(share(1, tile)))) continue;
        const q = plane.unit(apply(cell.seen, mid)), r = Math.hypot(q[0], q[1]) / (1 + q[2]), more = frame.x / (0.94 * zoom * (1 - r * r));
        asked++;
        assert.ok(more < 1.7, `${words}: ${more.toFixed(2)} of the screen's pixels to one of the picture`);
      }
    }
    // (and where the tile lies beside the middle of the pattern the way to the pane's middle turns, too)
    assert.ok(laid >= 1 && laid <= 16, `${name}: laid anew ${laid} times on three units of the way`);
  }
  assert.ok(asked > 25, `${asked} places in the middle of the pane`);
});

/** The turn of a ball by the angle a about that axis. */
const spin = (axis, a) => { const [x, y, z] = PLANES[-1].unit(axis), c = Math.cos(a), s = Math.sin(a), k = 1 - c; return [c + k * x * x, k * x * y - s * z, k * x * z + s * y, k * x * y + s * z, c + k * y * y, k * y * z - s * x, k * x * z - s * y, k * y * z + s * x, c + k * z * z]; };
test('where a hand has turned an open ball, its picture holds all the copies that are out, and is torn where nobody sees it, in front or within; where only the outside is seen it has in its middle what the eye has; and of the tile alone and the first few copies it is as with no hand', () => {
  // (round the place opposite to its middle the picture is torn, and that lay behind what the pane has in its middle, whatever is seen there. A ball stopped before that came in sight, or nearly so: open-wall.js, until his note of Sun 27 Dec 2026.
  // Of ∗332 at 0.76 of the copies' way, turned anyhow, a seventh of all that is seen would be a smear)
  const { unit, dist, inv } = PLANES[-1], TORN = 0.35;
  const over = Array.from({ length: 256 }, (_, i) => [((i % 16) + 0.5) / 8 - 1, (Math.floor(i / 16) + 0.5) / 8 - 1]).filter(([x, y]) => Math.hypot(x, y) < 0.98).map(([x, y]) => [x, y, Math.sqrt(1 - x * x - y * y)]);
  let near = 0, all = 0, outside = 0;
  for (const name of ['532', '*532', '332', '*332', '3*2', '2x']) for (const tile of [0.1, 0.35, 0.76, 0.88]) for (const axis of [[1, 0, 0], [0.3, 1, 0], [-0.7, 0.4, 0.6]]) {
    const { o, shape } = shapes.get(name), { copies } = shape, ring = o.ring.map((p) => PLANES[-1].flat(p)), reach = Math.max(...o.ring.map((p) => dist(p, [0, 0, 1]))), made = share(-1, tile), out = Array.from({ length: copies.count }, (_, i) => ({ i, M: copies.at(i, made) })).filter(({ M }) => M).map(({ i, M }) => ({ i, back: inv3(M), mid: unit(apply(M, [0, 0, 1])) }));
    /** What the copy that lies there shows, at rest or on its way: a place of the pattern. */
    const shownAt = (p) => { for (const { i, back, mid } of out) { if (dist(mid, p) > reach + 1e-3) continue; const q = unit(apply(back, p)), [x, y] = PLANES[-1].flat(q); let is = false; ring.forEach(([a, b], k) => { const [c, d] = ring.at(k - 1); if ((b > y) !== (d > y) && x < a + ((c - a) * (y - b)) / (d - b)) is = !is; }); if (is) return apply(copies.at(i, 1), q); } return null; };
    for (let deg = 0; deg < 360; deg += 24) {
      const by = spin(axis, ((deg + 1) * Math.PI) / 180), { cell } = roundPicture(shape, tile, by), says = `${name} at ${tile}, ${deg + 1} degrees about ${axis}`, back = inv(mul(by, shape.camera(tile))), torn = [6, 7, 8].map((k) => -cell.seen[k]);
      for (let i = 0; i < copies.count; i++) if (copies.at(i, share(-1, tile, SOON))) for (const p of o.ring) assert.ok(Math.sqrt(Math.max(0, 1 - unit(apply(mul(cell.seen, copies.at(i, 1)), p))[2]) / 2) * cell.lens <= 1.0001, `${says}: copy ${i} lies in the picture`);
      const front = over.map(([x, y, z]) => shownAt(apply(back, [x, y, z]))), seen = front.map((p, k) => p ?? shownAt(apply(back, over[k].map((v, c) => (c < 2 ? v : -v))))).filter(Boolean), smeared = seen.filter((p) => dist(p, torn) < TORN).length;
      assert.ok(smeared <= 1 + 0.05 * seen.length, `${says}: ${smeared} of the ${seen.length} places that are seen lie within ${TORN} of where the picture is torn`);
      near += smeared; all += seen.length; if (front.every(Boolean)) { outside++; mul(by, shape.camera(tile)).forEach((v, k) => assert.ok(Math.abs(v - cell.seen[k]) < 1e-9, `${says}: seen from without, and another place is in the middle of its picture`)); }
    }
  }
  assert.ok(near < 0.004 * all, `${near} of ${all} places that are seen lie near where the picture is torn`);
  assert.ok(outside > 20, `${outside} of them are seen from without alone`);
  for (const name of ['532', '*332', '3*2']) for (const tile of [0, 0.2]) assert.deepEqual(roundPicture(shapes.get(name).shape, tile, spin([1, 2, 0.4], 2)), roundPicture(shapes.get(name).shape, tile), `${name} at ${tile}: as with no hand`);
});

// ---- the finer parts of a picture that a hand has brought nearer
const SIZE = 2048, PANE = { width: 1200, height: 800, openW: 1200, density: 2 };
/** A surface laid open under a hand, with its picture painted once. */
function sheet(sig, tile, how) { const S = openSheet(sig, { tile, size: [PANE.width, PANE.height], ...how }); S.wake(); S.frames(2); return S; }
/** Of the places of the pane: how many px of the screen one of the picture covers there, and one of what is read there with those parts. */
function softness({ told }, parts = null, pane = PANE, size = SIZE) {
  const look = sightOf({ ...told, parts: parts?.length ? parts : null }, pane, size), all = [];
  for (let i = 0; i < 80; i++) for (let j = 0; j < 53; j++) { const p = look(-1 + (i + 0.5) / 40, -1 + (2 * (j + 0.5)) / 53); if (p) all.push([p.soft, p.seen]); }
  return all;
}
const partOf = (all, f) => all.filter(f).length / Math.max(1, all.length);

test('once a hand has rested no px of what is read covers more than 1.7 of the screen\'s, however near it has brought what lies open and wherever it has slid it, and no more parts are painted than there is room for', () => {
  let fine = 0, asked = 0;
  for (const [sig, tiles, how] of [['3333', [0, 0.5, 0.64, 0.78, 0.9]], ['*237', [0, 0.7, 0.9], { chart: 'klein' }], ['532', [0, 0.5]], ['x', [0, 0.9]], ['o', [0, 0.5]], ['442', [0, 0.9]], ['22i', [0, 0.9]], ['oo', [0, 0.9]]]) for (const tile of tiles) {
    const S = sheet(sig, tile, how), says = `${sig} at ${tile}`;
    let worn = null;
    for (const [n, to] of [[5, [690, 470]], [9, [520, 380]], [6, [610, 500]]]) {
      notches(S, n, [560, 440]); drag(S, [600, 440], to)(); S.frames(150);
      const { told } = S, parts = finerParts({ ...told, parts: worn }, PANE, { size: SIZE }), places = softness(S, parts), soft = places.filter(([, read]) => read > 1.7), bare = Math.max(...places.map(([own]) => own));
      assert.ok(places.length > 100 && parts.length <= PARTS, `${says}, ${told.zoom} times nearer: ${places.length} places seen, ${parts.length} parts`);
      // (between two parts a strip may be left, thinner than the places that were asked stand apart)
      assert.ok(soft.length <= 0.004 * places.length, `${says}, ${told.zoom.toFixed(1)} times nearer: ${soft.length} of ${places.length} places are soft, one ${Math.max(...soft.map(([, read]) => read))} px; without the parts ${bare}`);
      if (bare > 2) assert.ok(parts.length && parts.every(({ k, room, at }) => k > 0.5 && k < 1.01 * bare && room.every((r) => r > 0 && r <= 1) && at.every(Number.isFinite)), says);
      // (the finest first, for the card lays each over those that come after it)
      assert.ok(parts.every(({ k }, i) => !i || k <= parts[i - 1].k), `${says}: ${parts.map(({ k }) => k)}`);
      // (asked again with nothing moved, those that are worn do: nothing is painted for that)
      assert.equal(finerParts({ ...told, parts }, PANE, { size: SIZE }) === parts || !parts.length, true, `${says}: the parts that are worn`);
      if (parts.length && parts !== worn) { asked++; fine += partOf(places, ([, read]) => read > 1.35) < 0.01; }
      worn = parts.length ? parts : null;
    }
    assert.ok(worn, `${says}: something was painted finer in the end`);
  }
  assert.ok(fine > 0.6 * asked, `as fine as the screen itself, or nearly, ${fine} times of ${asked}`);
  // A picture of the plane's repeat goes on beside itself, and its parts with it: slid on, a strip between two of them 25 px high lay across the pane, of 1.9 px of the screen to one, and all the places that were asked lay beside it
  for (const [sig, tile, width, height, size] of [['442', 0.95, 1376, 838, 1160], ['**', 0.95, 1376, 838, 1160], ['o', 0.75, 432, 438, 896]]) {
    const pane = { width, height, openW: width, density: 2 }, S = sheet(sig, tile, { size: [width, height], fenced: false }); let worn = null, soft = 0;
    notches(S, 8, [0.4 * width, 0.45 * height]); for (const [dx, dy] of [[0, 0], [-260, 90], [40, -200], [170, 25], [-90, -140]]) {
      if (dx || dy) { const at = [0.5 * width, 0.5 * height], k = Math.min(1, width / 900); drag(S, at, [at[0] + k * dx, at[1] + k * dy])(); S.frames(150); }
      worn = finerParts({ ...S.told, parts: worn }, pane, { size }); const look = sightOf({ ...S.told, parts: worn }, pane, size); for (let i = 0; i < 40; i++) for (let j = 0; j < 160; j++) for (const at of [[-1 + (i + 0.5) / 20, -1 + (j + 0.5) / 80], [-1 + (j + 0.5) / 80, -1 + (i + 0.5) / 20]]) soft += look(...at)?.seen > 1.7;
    }
    assert.ok(worn.length && soft < 64, `${sig} on ${width} by ${height}, slid on four times: ${soft} of 64000 places are soft`);
  }
  // The picture of three handles' tile is coarser in the pane's middle than at its edges, and so the pane is cut into pieces of several sizes: with equal ones a px of that covered 1.55 of the screen's on his laptop, and 1.52 on his iPad
  for (const [width, height, size] of [[1705, 1026, SIZE], [1376, 838, 1160]]) {
    const pane = { width, height, openW: width, density: 2 }, S = sheet('ooo', 0, { size: [width, height] }); notches(S, 9, [0.47 * width, 0.55 * height]);
    const all = softness(S, finerParts(S.told, pane, { size }), pane, size), over = partOf(all, ([, seen]) => seen > 1.2); assert.ok(over < 0.02, `ooo on ${width} by ${height}: ${(100 * over).toFixed(0)} % of it is coarser than 1.2 px`);
  }
});

test('what is seen of an open ball from within has its finer parts once a hand has rested, with Time + Color and without, and what is seen in front of it is as fine as it was', () => {
  // (nobody asked for the far half: where the near one had no copy there was no place. Under Time + Color, where each copy is read off a picture of all of them, one px of that had 1.7 to 3 of his laptop's within, and in front one to one.
  // Found Sun 27 Dec 2026, as his ∗332 was turned right round. Turned by lot, one px in four within was coarser than 1.6 without Time + Color, and three in four with it)
  let turns = 0;
  for (const words of ['', 'on']) {
    const within = [], front = [];
    for (const [sig, tc] of [['*332', 'c2.1.1.1'], ['332', 'c3.1.0'], ['*532', 'c2.1.1.1'], ['3*2', 'c2.1.0'], ['225', 'c2.0.1']]) for (const tile of [0.3, 0.6, 0.9]) for (const near of [1, 2.5]) try {
      const S = sheet(sig, tile, words ? { kind: 'scrolls', ready: (m) => tcSet({ ...tcParse(tc), sig: tcSigOf(m) }) } : {}), n = turns++;
      S.parts.openHand.put({ by: spin([Math.cos(n), Math.sin(n), 0.4], 1.6 + ((n * 0.7) % 1.5)), ...(near > 1 && { zoom: near, off: [0, 0] }) }); S.wake(); S.frames(4); S.print.rested(); S.wake(); S.frames(4);
      const told = { ...S.told, parts: null, partsIn: null }, parts = finerParts(told, PANE, { size: SIZE }), look = sightOf({ ...told, parts: parts.length ? parts : null }, PANE, SIZE); assert.ok(parts.length <= PARTS && (!words || !told.shape.alike()));
      // (at the rim a sheet stands on edge, and a px of the screen has many of the picture's the one way, and few the other)
      for (let i = 0; i < 48; i++) for (let j = 0; j < 32; j++) { const p = look(-1 + (i + 0.5) / 24, -1 + (j + 0.5) / 16); if (p && p.soft < 6 * near) (p.within ? within : front).push(p.seen); }
    } finally { tcClear(); }
    const coarse = (l) => partOf(l, (seen) => seen > 1.6), says = words ? 'with Time + Color' : 'without';
    assert.ok(within.length > 3000 && front.length > 3000, `${says}: ${within.length} places within, ${front.length} in front`);
    assert.ok(coarse(within) < 0.08 && coarse(front) < 0.02, `${says}: ${(100 * coarse(within)).toFixed(1)} % of what is seen within is coarser than 1.6 px, and ${(100 * coarse(front)).toFixed(1)} % in front`);
  }
});

test('a plan of the finer parts of a ball is looked for no longer than one can be better than the best so far', () => {
  // (where too few parts are left for the inside, the outside makes do with one fewer, and with one fewer again, down to one. That went on after a plan had left nothing out, and after the outside alone had left out as much as the best one in all:
  // the plan is thought out in turns of 4 ms, and until it stands all of the ball is soft. Here the pieces of work are counted: 262, 175 and 219 of them, for 406, 243 and 296. Found by the second reader of this, Mon 28 Dec 2026. ∗332 is turned another way here since its print stands as its names do, Wed 30 Dec)
  for (const [sig, tc, tile, n, near, most, [width, height, size]] of [['332', 'c3.1.0', 0.6, 87, 1, 320, [1376, 838, 1160]], ['*332', 'c2.1.1.1', 0.6, 22, 1.5, 210, [1376, 838, 1160]], ['*532', 'c2.1.1.1', 0.9, 8, 2.25, 255, [1705, 1026, 2048]]]) try {
    const pane = { width, height, openW: width, density: 2 }, S = openSheet(sig, { tile, size: [width, height], kind: 'scrolls', ready: (m) => tcSet({ ...tcParse(tc), sig: tcSigOf(m) }) }); let work = 0;
    S.parts.openHand.put({ by: spin([Math.cos(n), Math.sin(n), 0.4], 1.6 + ((n * 0.7) % 1.5)), ...(near > 1 && { zoom: near, off: [0, 0] }) }); S.wake(); S.frames(4); S.print.rested(); S.wake(); S.frames(4);
    const told = { ...S.told, parts: null, partsIn: null }, parts = whole(finerPartsInSteps(told, pane, { size }, function* () { work++; })), look = sightOf({ ...told, parts }, pane, size); let within = 0, soft = 0;
    for (let i = 0; i < 48; i++) for (let j = 0; j < 32; j++) { const p = look(-1 + (i + 0.5) / 24, -1 + (j + 0.5) / 16); if (p && p.soft < 6 * near) { within += p.within; soft += p.seen > 2.2; } }
    assert.ok(within > 40 && soft < 25 && parts.length > 3, `${sig}: ${within} places within, ${soft} soft, ${parts.length} parts`); assert.ok(work < most, `${sig}: ${work} pieces of work`);
  } finally { tcClear(); }
});

test('nothing that was sharp under a hand goes soft as the hand rests: drawn back from close by, the middle of the pane stays as fine as it was', () => {
  // (the one part that has all of the pane has 1.6 px of the screen to one of its own: what had been as fine as the screen, seen from nearer by, was given up for that a third of a second after the hand had stopped. Found Fri 25 Dec 2026)
  // (The panes of his laptop, his iPad and a phone, and the picture that each of them has: the iPad's is that of a tile that no hand has brought near, as after the end of Unfold. There it was so in half of what he can come back to, for the parts were chosen one after the other, and left strips)
  for (const [width, height, size, rows] of [[1200, 800, SIZE, [['3333', 0], ['442', 0], ['532', 0], ['3333', 0.9], ['*237', 0.3, { chart: 'klein' }], ['oo', 0]]], [1376, 838, 1160, [['3333', 0], ['3333', 0.9], ['442', 0.9], ['532', 0], ['o', 0.9]]], [1705, 1026, SIZE, [['3333', 0.9], ['ooo', 0]]], [432, 438, 896, [['442', 0], ['3333', 0]]]]) for (const [sig, tile, how] of rows) for (const back of [2, 4, 7]) {
    const pane = { width, height, openW: width, density: 2 }, at = [0.47 * width, 0.55 * height], S = sheet(sig, tile, { size: [width, height], ...how }), says = `${sig} at ${tile} on ${width} by ${height}, ${back} notches back`; notches(S, 11, at);
    // (all that a phone shows is one part)
    const worn = finerParts(S.told, pane, { size }); assert.ok(width < 500 ? worn.length === 1 : worn.length, `${says}: ${worn.length} parts`);
    notches(S, -back, at); const was = softness(S, worn, pane, size), now = softness(S, finerParts({ ...S.told, parts: worn }, pane, { size }), pane, size), sharp = was.map(([, seen], i) => [seen, now[i][1]]).filter(([seen]) => seen < 1.1);
    assert.ok(sharp.length > 30, `${says}: ${sharp.length} places were sharp under the hand`);
    // (three handles on one tile have a large picture, and there are not parts enough for all that is seen of it: 1.3 px, which nobody calls soft)
    const least = sig === 'ooo' ? 1.31 : 1.2; assert.ok(partOf(sharp, ([seen, then]) => then > least && then > 1.1 * seen) < 0.01, `${says}: ${sharp.filter(([seen, then]) => then > least && then > 1.1 * seen).length} of ${sharp.length} went soft, one to ${Math.max(...sharp.map(([, then]) => then)).toFixed(2)} px`);
  }
  // (and the picture that a rest has painted waits for its parts, which are asked for by what is seen meanwhile)
  const S = sheet('3333', 0); notches(S, 9, [560, 440]); const own = finerParts(S.told, PANE, { size: SIZE, now: () => ({ seen: 1 }) }), any = finerParts(S.told, PANE, { size: SIZE });
  assert.ok(Math.max(...softness(S, own).map(([, seen]) => seen)) <= Math.max(...softness(S, any).map(([, seen]) => seen)) + 1e-9);
});

test('what the card shows at a place of the pane is what the page takes it to, by the lines of the program and the numbers that it is told: the same place of the picture, and as much of the same finer parts, wherever a hand has slid it', () => {
  // (In the disc the copies at rest are one mesh from 0.56 of the way on, read where it lies, and until Fri 25 Dec 2026 they were taken to be read off the tile: the parts were painted for that place, and at eight times an edge was as soft with
  // them as without. The copies on their way are read off the one nearest the picture's middle. On the plane, slid by nine repeats, the card gave no part a share of anything; and where two of them lie over one another it had the first in the list,
  // and the page the finest)
  // (once all of the plane is there a hand may slide it as far as it likes. And a ball goes round as far as it is turned: the tile of 532 is out of the pane after three strokes as long as the others')
  const FAR = { fenced: false }; let parted = 0, laid = 0;
  for (const [sig, how, tiles, to] of [['3333', {}, [0.3, 0.6, 0.7, 0.78, 0.95]], ['*237', { chart: 'klein' }, [0.3, 0.6, 0.78]], ['oo', {}, [0.3, 0.7, 0.78], [700, 300]], ['237', {}, [0.3, 0.7]], ['532', {}, [0, 0.4, 1 - 1e-9]], ['3*2', {}, [0.4]], ['442', {}, [0, 0.3, 0.7]], ['442', FAR, [0.85, 0.95]], ['632', FAR, [0.95]], ['o', {}, [0, 0.7]], ['o', FAR, [0.95]], ['22i', FAR, [0.9]], ['23f', {}, [0.4, 0.9]]]) for (const tile of tiles) for (const far of [0, 3, 6]) {
    const S = sheet(sig, tile, how), says = `${sig} at ${tile}, slid ${far} times`; for (let n = 0; n < far; n++) { drag(S, [200, 440], to ?? (how === FAR ? [1150, 700] : S.told.shape.kappa < 0 ? [236, 445] : [820, 540]), { moves: 12, stay: 6 })(); S.frames(60); S.print.rested(); S.frames(3); }
    notches(S, 5, [560, 440]); S.frames(60); S.print.rested(); S.frames(3);
    // (far out and near enough that mesh would lie off, and each comes by itself: open-landed.js, meshOff)
    for (const told of far === 6 && tile === 0.78 && sig === 'oo' ? [S.told, ...[[-20, 0], [0, -20], [-20, -8]].map((off) => ({ ...S.told, zoom: 30, off }))] : [S.told]) {
      const parts = finerParts(told, PANE, { size: SIZE }), frame = { ...told, parts: parts.length ? parts : null, ...(far === 3 && { partsMuch: 0.4 }) }, look = sightOf(frame, PANE, SIZE), f = printFrame(told, PANE.width, PANE.height, PANE.openW);
      const { rest, way, none, draws, resting, ...more } = besideThePage(frame, PANE, SIZE); laid += more.laid; assert.ok(!none, `${says}, ${told.zoom.toFixed(1)} times nearer: ${none}`);
      if (parts.length) { parted++; assert.ok(draws.every(({ uniforms }) => uniforms.uParts === parts.length), `${says}: the card is told of ${draws[0].uniforms.uParts} parts of ${parts.length}`); }
      // (and slid far enough the copies at rest are drawn each by itself as well)
      const byThemselves = tile < 0.56 || meshOff(f.camera, (f.x * PANE.width * PANE.density) / 2);
      if (told === S.told) assert.ok(rest + way > (far ? 8 : 20) && (!told.shape.landed || f.full || (resting ? rest > 20 : byThemselves)), `${says}: ${resting} at rest, ${rest} and ${way}`); else { assert.ok(!resting && way > 40, `${says}: ${resting}, ${rest} and ${way}`); continue; }
      // (the meter asks one place, that is nearest to the disc's middle, and with a hand on the sheet counts what the parts make of it)
      const got = createPrintMeter()({ lies: f, frame, size: SIZE }, PANE.width * PANE.density, PANE.height * PANE.density).ppt, [mx, my] = f.shift.map((s) => Math.max(-1, Math.min(1, s)) || 0), seen = f.kappa > 0 && look(mx, my);
      if (seen) assert.ok(Math.abs(got / seen.seen - 1) < 1e-6, `${says}: the meter has ${got.toFixed(2)} px to one there, and it is ${seen.seen.toFixed(2)}`);
    }
  }
  assert.ok(parted > 40 && laid > 3000, `${parted} pictures with parts, and ${laid} places read off one`);
});

test('where two finer parts lie over one another the finest is seen, and by its border the one under it comes in, and not the picture', () => {
  const part = (k, x) => ({ at: [x, 0.5], k, turn: 0, room: 1, mid: [x, 0.5], by: [k, 0, 0, k] }), two = [part(8, 0.5), part(3, 0.52)];
  for (const [x, want] of [[0.5, [1, 8]], [0.55, [1, 8]], [0.5 + 0.475 / 8, [1, 5.5]], [0.58, [1, 3]], [0.52 + 0.475 / 3, [0.5, 1.5]], [0.75, [0, 0]]]) { const { much, k } = partsAt(two, { disc: true }, [x, 0.5]); assert.ok(Math.abs(much - want[0]) < 1e-9 && Math.abs(k - want[1]) < 1e-9, `at ${x}: ${much} of it, ${k} times finer`); }
});

test('the finer parts lie close together in their texture, and none over another, however large each is', () => {
  let q = 5; const rnd = () => ((q = (q * 48271) % 2147483647) / 2147483647), room = () => [1, 2].map(() => Math.ceil(2048 * Math.max(0.125, rnd())) / 2048), more = [];
  for (let n = 1; n <= PARTS; n++) for (let t = 0; t < 40; t++) {
    const parts = Array.from({ length: n }, () => ({ room: t % 8 ? room() : [1, 1] })), { wide, high, at } = packed(parts, 2048), px = at.reduce((s, [, , w, h]) => s + w * h, 0), says = `${n}: ${at}, in ${wide} by ${high}`; assert.ok(wide <= 8192 && high <= 8192 && at.length === n, says);
    at.forEach(([x, y, w, h], i) => { assert.ok(x >= 0 && y >= 0 && x + w <= wide && y + h <= high && w === 2048 * parts[i].room[0] && h === 2048 * parts[i].room[1], says); at.slice(i + 1).forEach(([a, b, c, d]) => assert.ok(a >= x + w || x >= a + c || b >= y + h || y >= b + d, `${says}: two lie over one another`)); });
    assert.ok(wide * high <= 2048 * 2048 * (n === 5 ? 6 : n), `${says}: more than as many whole ones would take`); more.push((wide * high) / px);
  }
  more.sort((a, b) => a - b); assert.ok(more[more.length >> 1] < 1.3, `half of them take ${more[more.length >> 1]} times the px that they have`);
  // And of several each is as large as what is asked of it, with a border
  const pane = { width: 1376, height: 838, openW: 1376, density: 2 }; let all = 0, whole = 0; for (const [sig, n] of [['ooo', 6], ['3333', 8], ['442', 8], ['oo', 5]]) { const S = sheet(sig, 0.24, { size: [1376, 838] }); notches(S, n, [560, 440]); drag(S, [700, 480], [560, 262])(); S.frames(60); const parts = finerParts({ ...S.told, parts: null }, pane, { size: SIZE }), { wide, high } = packed(parts, SIZE); all += wide * high; whole += parts.length * SIZE * SIZE; }
  assert.ok(all < 0.88 * whole, `${(all / whole).toFixed(2)} of what they were as whole ones`);
});

test('a picture that is fine enough has no parts, and what stands on edge at the rim of a globe\'s picture asks for none', () => {
  for (const [sig, tile] of [['3333', 0], ['3333', 0.5], ['532', 0], ['*237', 0]]) assert.deepEqual(finerParts(sheet(sig, tile).told, PANE, { size: SIZE }), [], `${sig} at ${tile}, at home`);
  // (the cross-cap's tile is half a globe, seen from over its middle: a px at its rim covers any number of the screen's, and until Fri 25 Dec 2026 a part 260,000 times finer was painted for that)
  for (const n of [0, 5, 9]) {
    const S = sheet('x', 0.5); if (n) { notches(S, n, [560, 440]); S.frames(60); }
    const parts = finerParts(S.told, PANE, { size: SIZE }), all = softness(S, parts);
    if (n < 9) assert.ok(Math.max(...all.map(([own]) => own)) > 1000, 'its rim is in sight');
    assert.ok(parts.every(({ k }) => k <= 6 * S.told.zoom), `${S.told.zoom.toFixed(1)} times nearer: ${parts.map(({ k }) => k)}`);
    assert.ok(partOf(all, ([, read]) => read > 1.7) < 0.08, `${S.told.zoom.toFixed(1)} times nearer: ${all.filter(([, read]) => read > 1.7).length} of ${all.length} are soft`);
  }
});

test('a picture of the plane\'s repeat begins again beside itself, and so do its parts, as far out as a hand has slid it; not across a strip', () => {
  const part = { at: [0.9, 0.5], k: 4, turn: 0, room: 1, mid: [0.98, 0.5], by: [4, 0, 0, 4] }, cell = { inverse: [1, 0, 0, 1], basis: [1, 0, 0, 1] };
  for (const [at, more, k] of [[[0.98, 0.5], {}, 4], [[0.05, 0.5], {}, 4], [[0.87, 0.5], {}, 4], [[0.5, 0.5], {}, 0], [[3.98, -1.5], {}, 4], [[41.98, -36.5], {}, 4], [[0.98, 0.63], {}, 0], [[0.05, 0.5], { ends: [1, 0] }, 0], [[0.98, 1.5], { ends: [1, 0] }, 4]]) assert.equal(partsAt([part], { ...cell, ...more }, at).k, k, `${at} ${JSON.stringify(more)}`);
  assert.equal(partsAt([part], { disc: true }, [0.05, 0.5]).k, 0, 'nor in the disc');
  // (which of them has all of a place is told with the repeat that it lies in there: between two repeats of one part a strip may lie, as between two parts)
  const one = (at, list = [part]) => partsAt(list, cell, at).one, other = { ...part, mid: [0.5, 0.5] }; assert.ok(one([0.98, 0.5]) > 0 && one([0.98, 0.5]) === one([0.95, 0.52]) && one([0.5, 0.5]) === 0);
  assert.equal(new Set([one([0.98, 0.5]), one([1.98, 0.5]), one([0.98, 1.5]), one([-0.02, 0.5]), one([0.5, 0.5], [part, other])]).size, 5);
});

test('the far corner of a large tile, slid to the middle of the pane, is painted as fine as the rest of it', () => {
  // (a px of the picture covers there six times what it does in the picture's middle, and more. Until Fri 25 Dec 2026 such a place was taken for one on edge at the rim of a globe: no part was painted for it, and of 94 surfaces 27 had a smear there)
  let far = 0;
  for (const [sig, n] of [['ooo', 3], ['ooo', 7], ['o2222', 7], ['oo', 7], ['222222', 9], ['*iii', 7]]) {
    const S = sheet(sig, 0, { fenced: false }), mid = [40 + PANE.width / 2, 60 + PANE.height / 2]; notches(S, n, mid); const { uv } = S.told.shape.flat, { lift } = PLANES[1]; let corner = [0, 0, 1]; for (let i = 0; i < uv.length; i += 2) { const q = lift(uv[i], uv[i + 1]); if (q[2] > corner[2] && q[2] < 60) corner = q; }
    for (let k = 0; k < 8; k++) { const p = S.at(corner), d = [mid[0] - p[0], mid[1] - p[1]], l = Math.hypot(...d), s = Math.min(1, 420 / l); if (l < 40) break; drag(S, mid.map((v, c) => v - (d[c] * s) / 2), mid.map((v, c) => v + (d[c] * s) / 2), { moves: 8, stay: 4 })(); S.frames(40); } S.frames(60);
    const parts = finerParts({ ...S.told, parts: null }, PANE, { size: SIZE }), all = softness(S, parts), over = partOf(all, ([, seen]) => seen > 1.7); far += partOf(all, ([own]) => own > 6 * S.told.zoom) > 0.05;
    assert.ok(all.length > 40 && over < 0.05, `${sig}, ${S.told.zoom.toFixed(1)} times nearer: ${(100 * over).toFixed(0)} % of what is seen is soft, one px to ${Math.max(...all.map(([, seen]) => seen)).toFixed(1)}; ${parts.length} parts`);
  }
  assert.ok(far >= 3, `${far} of them so far out`);
});

test('no place is left to a part that is so much finer than it has px for that it gives way there to the picture', () => {
  // (a tile that runs out to a cusp has places that want nine times finer beside places that want three, and one part for all of them would be read small at those: 6 % of the pane was soft on 26∞. Fri 25 Dec 2026)
  let uneven = 0;
  for (const [sig, n] of [['26∞', 8], ['2∞∞', 8], ['33∞', 5]]) {
    const pane = { width: 1376, height: 838, openW: 1376, density: 2 }, S = sheet(sig, 0.35, { size: [1376, 838] }); notches(S, n, [560, 440]);
    for (const to of [null, [560, 330], [900, 560]]) {
      if (to) { drag(S, [728, 479], to)(); S.frames(60); } const parts = finerParts({ ...S.told, parts: null }, pane, { size: SIZE }), look = sightOf({ ...S.told, parts }, pane, SIZE); let all = 0, soft = 0;
      for (let i = 0; i < 60; i++) for (let j = 0; j < 38; j++) { const p = look(-1 + (i + 0.5) / 30, -1 + (j + 0.5) / 19); if (!p || p.soft > 6 * S.told.zoom) continue; all++; soft += p.seen > 1.65; uneven += parts.some(({ k }) => k > 2 * p.soft) && p.soft > 1.3; }
      assert.ok(all > 500 && soft < 0.012 * all, `${sig}, ${n} notches, ${to}: ${soft} of ${all} places are soft, ${parts.length} parts`);
    }
  }
  assert.ok(uneven > 100, `${uneven} places want much less than some part of their pane has`);
});

test('where its finer parts are known to end none is painted beyond that, and it is asked for by no place there', () => {
  const S = sheet('3333', 0.95); notches(S, 6, [560, 440]); const bare = { ...S.told, parts: null }, any = finerParts(bare, PANE, { size: SIZE }), look = sightOf(bare, PANE, SIZE), out = (p) => Math.hypot(p.s[0] - 0.5, p.s[1] - 0.5);
  const farthest = Math.max(...Array.from({ length: 40 * 26 }, (_, i) => look(-1 + (i % 40) / 19.5, -1 + Math.floor(i / 40) / 12.5)).filter(Boolean).map(out)), ends = [0.5 * farthest, 0.6 * farthest], some = finerParts(bare, PANE, { size: SIZE, ends }), worn = sightOf({ ...bare, parts: some }, PANE, SIZE); assert.ok(any.length && any.every((part) => !('ends' in part)));
  assert.ok(some.length && some.every((part) => part.ends === ends), 'each is told where it ends');
  let inside = 0, beyond = 0; for (let i = 0; i < 40; i++) for (let j = 0; j < 26; j++) { const p = worn(-1 + i / 19.5, -1 + j / 12.5); if (!p) continue; if (out(p) < ends[0]) { inside++; assert.ok(p.seen < 1.7, `${p.seen}`); } else if (out(p) > ends[1]) { beyond++; assert.equal(p.seen, p.soft); } }
  assert.ok(inside > 50 && beyond > 50, `${inside} places within, ${beyond} beyond`); assert.equal(finerParts({ ...bare, parts: some }, PANE, { size: SIZE, ends }), some, 'and those that are worn do, though what lies beyond is soft');
  assert.deepEqual(finerParts(bare, PANE, { size: SIZE, ends: [0, 1e-9] }), []);
});

test('whether the finer parts that are worn still do is asked closely only where a strip can lie between them, and not all over the pane', () => {
  // (six thousand places three times as close as those that a part is chosen for, in one turn of the page at every rest: 40 ms of a lab machine on 4∗3, and a finger that came down then waited. Found Fri 25 Dec 2026)
  for (const [sig, tile, n, most] of [['237', 0.94, 7, 0.3], ['*iii', 0.7, 6, 0.4], ['532', 0.6, 9, 0.6], ['442', 0.95, 12, 0.4]]) {
    const pane = { width: 1376, height: 894, openW: 1376, density: 2 }, S = sheet(sig, tile, { size: [1376, 894] }); notches(S, n, [590, 430]); S.frames(60); S.print.rested(); S.frames(3); const bare = { ...S.told, parts: null, partsIn: null }, parts = finerParts(bare, pane, { size: SIZE }); let reads = 0;
    const cell = Object.create(Object.getPrototypeOf(bare.cell), { ...Object.getOwnPropertyDescriptors(bare.cell), pole: { get: () => { reads++; return bare.cell.pole; }, enumerable: true } }), look = sightOf({ ...bare, cell }, pane, SIZE), nx = Math.ceil(1376 / 44), ny = Math.ceil(894 / 44);
    for (let i = 0; i <= 3 * nx; i++) for (let j = 0; j <= 3 * ny; j++) look(-1 + (2 * i) / nx / 3, -1 + (2 * j) / ny / 3); const all = reads; reads = 0;
    const now = finerParts({ ...bare, cell, parts }, pane, { size: SIZE }); assert.ok(parts.length && now === parts, `${sig}: ${parts.length} parts, and they do`); assert.ok(S.m.kind === 'E' || (all > 5000 && reads < most * all), `${sig}: ${reads} places are read, of ${all}`);
  }
});
