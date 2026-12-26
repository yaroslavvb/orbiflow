// The print on the figure of a surface with a cross-cap is one print: made even once, on the surface as it opens, and carried from there by the scissors' own map (src/skin-cross.js, src/body-places.js). So it goes as
// evenly as a slider does, it is the same with the scissors on, and what was shown before has no part in it. And its body is laid by its ends' names (src/skin-caps.js), however many there are: each mirror at its own hole.
//
// Every case here is one that a reader of the first version found, Thu 24 Dec 2026; the lists are of the class that each belongs to.
// His ask of Wed 23 Dec 2026, 22:45: "if you can make it consistent with the Fenchel–Nielsen cuts … Ideally, use the same shape, and the cut functionality works with it."
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, makeModel, parseSignature, setLen } from './_skin-helpers.js';
import { createBodyFigure } from '../src/body-figure.js';
import { bodyFor, placesOf } from '../src/body-map.js';
import { createFigureMesh } from '../src/gl3-figure.js';
import { doCut } from '../src/model.js';
import { createRailPass, createRails } from '../src/open-rims.js';
import { makeOpen, openOf } from '../src/open-unfold.js';
import { createPageGuests } from '../src/page-guests.js';
import { cornerSpots } from '../src/rim.js';
import { openScene } from '../src/skin-open.js';
import { wornShape } from '../src/skin-sheet.js';

const model = (sig) => makeModel(parseSignature(sig));
/** The surface with every one of its Lengths, or the cut `id` alone, so long. */
const long = (sig, len, id = null) => { const m = model(sig); for (const c of cutsOf(m)) if (m.st.cuts[c.id] && (id === null || c.id === id)) setLen(m, c.id, len); return m; };
/** The place b as one sees it who stands at a: two coordinates, and the cosh of how far off it is (in the pattern's home frames both have too many digits before the point). */
function from(P, i, j) {
  const [a, b] = [3 * i, 3 * j], r = Math.hypot(P[a], P[a + 1]), c = r ? P[a] / r : 1, s = r ? P[a + 1] / r : 0, x = c * P[b] + s * P[b + 1], y = c * P[b + 1] - s * P[b], z = P[a + 2], w = P[b + 2];
  return [z * x - r * w, y, z * w - r * x];
}
const apart = (P, i, j) => { const [x, y] = from(P, i, j); return Math.asinh(Math.hypot(x, y)); };
/** The share of the print that is turned over. */
function turned({ places: P, tri }) {
  let up = 0, down = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const [x, y, c] = from(P, tri[t], tri[t + 1]), [u, v, d] = from(P, tri[t], tri[t + 2]), area = 2 * Math.atan2(x * v - y * u, 1 + c + d + c * d - x * u - y * v);
    if (area > 0) up += area; else down -= area;
  }
  return Math.min(up, down) / (up + down);
}
/** The longest side of a triangle on the figure, of the figure's size. */
function longest({ mesh, radius }) {
  const { pos, tri } = mesh.at(1);
  let far = 0;
  for (let t = 0; t < tri.length; t++) { const a = 3 * tri[t], b = 3 * tri[t % 3 === 2 ? t - 2 : t + 1]; far = Math.max(far, Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2])); }
  return far / radius;
}

test('no step of a slider makes the print jump: it goes as evenly as the slider', () => {
  // (how much the sides of the triangles change in the pattern from one step to the next, one with another. It was a hundred times as much at the step where the first triangle would have turned over)
  for (const [sig, id, at] of [['2*2x', '2', 5.42], ['i*2x', '2', 6.04], ['2*x', '1', 5.5], ['23x', '1', 4.9], ['33x', '1', 6.3], ['2ix', '1', 1.15], ['o*x', '1', 6.6]]) {
    const m = model(sig), cut = cutsOf(m).find((c) => String(c.id) === id)?.id ?? cutsOf(m)[0].id, steps = [];
    let was = null;
    for (let k = -3; k <= 3; k++) {
      setLen(m, cut, at + 0.02 * k);
      const { places: P, tri } = wornShape(m).mesh.at(1), now = Float64Array.from({ length: Math.floor(tri.length / 21) }, (_, j) => apart(P, tri[21 * j], tri[21 * j + 1]));
      if (was) steps.push(Math.sqrt(now.reduce((s, v, j) => s + (v - was[j]) ** 2, 0) / now.length));
      was = now;
    }
    const most = Math.max(...steps), least = Math.min(...steps);
    assert.ok(most < 1.5 * least + 1e-6, `${sig} at ${at}: steps of ${steps.map((x) => x.toExponential(1)).join(', ')}`);
  }
});

test('the scissors change nothing of the print by being taken up, at whatever Length: what is cut wears what the figure wore', () => {
  for (const [sig, len] of [['33x', 6.5], ['23x', 4.8], ['ox', 4.4], ['2ix', 3.2], ['22xx', 1.2]]) {
    const m = long(sig, len, cutsOf(model(sig))[0].id), shape = wornShape(m), own = shape.mesh.at(1), body = bodyFor(m), { places } = placesOf(body, m, { places: new Float64Array(3 * body.n), whole: true });
    // the points that the one mesh and the other have once: each pair of them is as far apart in the one print as in the other
    const once = (X) => { const at = new Map(); for (let i = 0; i < X.length / 3; i++) { const k = [0, 1, 2].map((q) => Math.round(1e5 * X[3 * i + q])).join(); at.set(k, at.has(k) ? -1 : i); } return at; };
    const [a, b] = [once(own.pos), once(body.X)], both = [...a].filter(([k, i]) => i >= 0 && b.get(k) >= 0).map(([k, i]) => [i, b.get(k)]);
    assert.ok(both.length > 1500, `${sig}: ${both.length} points in both`);
    let off = 0;
    for (let k = 0; k < both.length; k += 7) for (const q of [0, both.length >> 1]) { const x = apart(own.places, both[q][0], both[k][0]), y = apart(places, both[q][1], both[k][1]); off = Math.max(off, Math.abs(x - y)); }
    assert.ok(off < 1e-5, `${sig} at ${len}: two points of it are ${off.toFixed(4)} farther apart in the one print than in the other`);
  }
});

test('cut by hand it wears its print on the shape that is cut, and what was shown before has no part in it', () => {
  // (one that is cut another way than it opens has no sheet of its own, and the page shows it on that shape: body-figure.js)
  const cut = (sig, ...ways) => { const m = model(sig); for (const [x, y] of ways) doCut(m, x, y); return m; }, A = [{ f: 0 }, { f: 1 }], B = [{ f: 2 }, { c: 1 }];
  const lies = (m, name) => {
    assert.ok(createBodyFigure(m), name);
    const body = bodyFor(m), { places } = placesOf(body, m, { places: new Float64Array(3 * body.n), whole: true });
    assert.ok(turned({ places, tri: body.tri }) < 1e-4, name);
    return places;
  };
  const about = 'the cut about the third cone and the cross-cap', first = lies(cut('2223x', B), about);
  lies(cut('2223x', A, B), about + ', and one about the two others before it');
  assert.deepEqual(lies(cut('2223x', B), about + ' again'), first);
  for (const [sig, x, y] of [['2223x', { f: 1 }, { f: 2 }], ['2223x', { f: 0 }, { f: 3 }], ['**2*x', { c: 1 }, { c: 2 }], ['**2*x', { c: 2 }, { c: 4 }], ['o2x', { f: 0 }, { c: 2 }], ['222fx', { f: 0 }, { f: 2 }]]) lies(cut(sig, [x, y]), `${sig} cut about ${JSON.stringify([x, y])}`);
});

test('each mirror stands at its own hole of the body, each cone at its own tip, and no triangle runs from the one to another, however many there are', () => {
  // (a plain mirror before one with corners beside a cross-cap; and seven and eight ends, a handle counted as one)
  for (const sig of ['***2x', '27**2x', '39**2x', '***ix', 'o**ix', 'ooooo*2x', 'oooo*2xx', 'oooo7*2x', 'ooooxxx', 'oo354*xxx']) {
    const m = model(sig), shape = wornShape(m), { pos } = shape.mesh.at(1);
    // (a mirror with one corner at infinity is a line and no ring)
    assert.equal(shape.rails.length, m.st.B, `${sig}: ${shape.rails.length} red rings for its mirrors`);
    assert.ok(longest(shape) < 0.16, `${sig}: a triangle is ${longest(shape).toFixed(2)} of the figure long`);
    assert.ok(turned(shape.mesh.at(1)) < 1e-3, `${sig}: ${turned(shape.mesh.at(1)).toExponential(1)} is turned over`);
    for (const e of shape.sheet.pose.pieces.flatMap((p) => p.ends || [])) {
      if (e.f === undefined || !e.tip) continue;
      let off = Infinity;
      for (let i = 0; i < pos.length; i += 3) off = Math.min(off, Math.hypot(pos[i] - e.tip[0], pos[i + 1] - e.tip[1], pos[i + 2] - e.tip[2]));
      assert.ok(off < 2e-3 * shape.radius, `${sig}: the cone ${e.f} is ${(off / shape.radius).toFixed(3)} off its tip`);
    }
  }
});

test('a band with four corners and more is whole at the shortest Lengths, and every corner of it is sharp', () => {
  for (const sig of ['*22222x', '*54554x', '*25i3ix', '*62426x', '*i3i2ix', '*234x', '*2323x']) {
    const m = long(sig, 0.6), shape = wornShape(m);
    assert.ok(shape, `${sig}: no figure`);
    assert.ok(turned(shape.mesh.at(1)) < 1e-6, `${sig}: ${turned(shape.mesh.at(1)).toExponential(1)} is turned over`);
    assert.equal(cornerSpots(shape.sheet.pose.pieces[0]).length, m.st.corners.filter(Number.isFinite).length, sig);
  }
});

test('a band opens at its shortest Lengths too: the search for the copies of its tile comes to an end', () => {
  // (the way over a side goes sixteen and more far there, and its numbers have given out. The page made such an opening without end, a slice of it in every picture. Where the tile itself has no digit left
  // it does not open into the Pattern: the sheet of paper does, open-unfold.js, sideBySide)
  for (const [sig, len, opens] of [['*22222x', 1.3, true], ['*234x', 0.6, true], ['*25i3ix', 0.6, false]]) {
    const m = long(sig, len), steps = makeOpen(m), till = process.cpuUsage().user + 12e6;
    let done = false;
    while (!done && process.cpuUsage().user < till) done = steps.next().done;
    assert.ok(done && (openOf(m) || !opens), `${sig} with its Lengths at ${len}`);
  }
});

test('where the numbers of a tile have given out there is no opening, and nothing throws', () => {
  // (which Length it is depends on the last digits of the machine: in Chrome it was ∗25∞3∞× at .6 whose side carried no place of the tile to a place of the plane, and in Node it is ∗∞3∞2∞× at .66. At .63 that
  // one opened as a tile without a place)
  for (let len = 0.6; len < 0.72; len += 0.01) {
    const m = long('*i3i2ix', len), name = `∗∞3∞2∞× with its Lengths at ${len.toFixed(2)}`;
    assert.doesNotThrow(() => { for (const _ of makeOpen(m)); }, name);
    const o = openOf(m);
    assert.ok(!o || (o.places.every(Number.isFinite) && Number.isFinite(o.reach) && o.copies.count > 1), name);
  }
});

/** The outline of a mesh as it is seen along an axis: in a square of N dots about the middle, `size` across. */
function outline({ pos, tri }, axis, middle, size, N = 220) {
  const [u, v] = [[1, 2], [0, 2], [0, 1]][axis], on = new Uint8Array(N * N), dot = (i) => [((pos[3 * i + u] - middle[u]) / size + 0.5) * N, ((pos[3 * i + v] - middle[v]) / size + 0.5) * N];
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [dot(tri[t]), dot(tri[t + 1]), dot(tri[t + 2])], d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!d) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(N - 1, Math.max(a[1], b[1], c[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(N - 1, Math.max(a[0], b[0], c[0])); x++) {
      const p = x + 0.5 - a[0], q = y + 0.5 - a[1], s = (p * (c[1] - a[1]) - q * (c[0] - a[0])) / d, r = (q * (b[0] - a[0]) - p * (b[1] - a[1])) / d;
      if (s >= 0 && r >= 0 && s + r <= 1) on[y * N + x] = 1;
    }
  }
  return on;
}
test('where a surface does not open as it stands, and has no sheet of paper either, Unfold says so before a press; at other Lengths it has its key', () => {
  const page = { print: {}, view: { m: long('*25i3ix', 0.62) } }, { unfoldKey, unfoldWhy } = createPageGuests({ page, ask: {}, parts: { stage: { setTorusUnfold() {} } }, dom: { $: () => null } });
  assert.ok(unfoldKey(), 'before it has been tried');
  for (const _ of makeOpen(page.view.m));
  assert.equal(unfoldKey(), null);
  assert.equal(unfoldWhy(), 'No unfolding at these Lengths');
  page.view.m = model('*25i3ix');
  for (const _ of makeOpen(page.view.m));
  assert.ok(unfoldKey() && openOf(page.view.m), 'at home');
  assert.equal(unfoldWhy(), '');
  // (and one with a sheet of paper keeps its key: that opens in its stead)
  page.view.m = long('33x', 0.6);
  for (const _ of makeOpen(page.view.m));
  assert.ok(unfoldKey());
});

test('one that does not open and has no Length to change is not told of its Lengths: a thin triangle of mirrors has one shape only', () => {
  const page = { print: {}, view: { m: null } }, { unfoldKey, unfoldWhy } = createPageGuests({ page, ask: {}, parts: { stage: { setTorusUnfold() {} } }, dom: { $: () => null } });
  for (const sig of ['*23(80)', '*23(99)', '*2(99)(99)', '*(97)(98)(99)']) {
    page.view.m = model(sig);
    for (const _ of makeOpen(page.view.m));
    assert.equal(cutsOf(page.view.m).length, 0, `${sig}: no card with a Length`);
    assert.deepEqual([unfoldKey(), unfoldWhy()], [null, 'No unfolding yet'], sig);
  }
});

test('a handle, a mirror and a funnel beside a cross-cap leave the body by the neck that the bare figure has: the outline of the two is one', () => {
  const theme = { front: [1, 1, 1], back: [1, 1, 1], ink: [0, 0, 0], hi: [1, 1, 0], mirror: [1, 0, 0] }, N = 220;
  for (const sig of ['ox', 'o2x', '2*x', '**x', 'ffx', '3fx', 'o4fxx']) {
    const shape = wornShape(model(sig)), { pose } = shape.sheet, fig = createFigureMesh(), middle = shape.centre, size = 2.1 * shape.radius;
    fig.clear(); fig.lay(pose, {}, theme, { cuff: 0, coarse: false, printed: null, tubeLines: [] });
    const bare = { pos: Float64Array.from({ length: 3 * fig.pn }, (_, i) => fig.pverts[12 * ((i - (i % 3)) / 3) + (i % 3)]), tri: fig.pidx.slice(0, fig.pi) }, own = shape.mesh.at(1);
    for (const axis of [0, 1, 2]) {
      const [a, b] = [outline(own, axis, middle, size, N), outline(bare, axis, middle, size, N)];
      for (const { c, R } of fig.balls.map((x) => ({ c: x.c, R: x.R }))) { const [u, v] = [[1, 2], [0, 2], [0, 1]][axis]; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(((x + 0.5) / N - 0.5) * size + middle[u] - c[u], ((y + 0.5) / N - 0.5) * size + middle[v] - c[v]) < R) b[y * N + x] = 1; }
      // (the one beyond the other by more than one dot anywhere? 220 of them across: one is four and a half of a picture of a thousand. And the other way round: a funnel's bell was laid flat on the ball, and gone)
      const beyond = (one, two) => { let sum = 0; for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) if (one[y * N + x] && ![-1, 0, 1].some((q) => [-1, 0, 1].some((p) => two[(y + q) * N + x + p]))) sum++; return sum; };
      assert.ok(beyond(a, b) < 3, `${sig} along the axis ${axis}: ${beyond(a, b)} dots of the painted figure stand out of the bare one`);
      assert.ok(beyond(b, a) < 3, `${sig} along the axis ${axis}: ${beyond(b, a)} dots of the bare figure stand out of the painted one`);
    }
  }
});

test('the figure that the scissors ask for comes, or there is none: it never fails, on what is all funnel or a triangle either', () => {
  for (const sig of ['22f', 'ff', 'f*', 'fx', '237', '642', '3ii', '33i', '*2x', 'ix']) { let made; assert.doesNotThrow(() => { made = createBodyFigure(model(sig)); }, sig); assert.equal(made, null, sig); }
});

test('the sheet of a strip lies close to its figure all over, the cone of 2∗∞ too: no edge of it cuts across, and gives the outline teeth', () => {
  for (const key of ['e:ii', 'e:ix', 'e:i*', 'e:*ii', 'e:22i', 'e:2*i', 'e:*22i']) {
    const { M: { xy, tri }, hyp: { W } } = openScene(key), at = (x, y) => { const q = [0, 0, 0]; W.pose(1, x, y, q, 0); return q; };
    let off = 0;
    for (let t = 0; t < tri.length; t++) {
      const a = 2 * tri[t], b = 2 * tri[t % 3 === 2 ? t - 2 : t + 1], A = at(xy[a], xy[a + 1]), B = at(xy[b], xy[b + 1]), m = at((xy[a] + xy[b]) / 2, (xy[a + 1] + xy[b + 1]) / 2);
      off = Math.max(off, Math.hypot(...m.map((v, k) => v - (A[k] + B[k]) / 2)));
    }
    assert.ok(off < 0.015, `${key}: an edge runs ${off.toFixed(4)} from the figure`);
  }
});

test('a red line that pales does so evenly: only its near side is seen, and not here and there its far one through it', () => {
  const told = [], gl = new Proxy({}, { get: (_, name) => (typeof name === 'string' && /^[a-z]/.test(name) ? (...a) => { if (/^(colorMask|drawElements|depthFunc)$/.test(name)) told.push(name === 'drawElements' ? 'draw' : name === 'colorMask' ? (a[0] ? 'seen' : 'unseen') : a[0]); return {}; } : name) });
  const line = [{ points: [0, 1, 2], closed: false }], mesh = (left) => ({ pos: Float32Array.of(0, 0, 0, 1, 0, 0, 2, 0, 0), norm: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, left) }), draw = createRailPass(gl);
  draw(createRails(line), mesh(1), 1, 0.1, 0.1, [1, 0, 0], 0);
  assert.deepEqual(told.splice(0), ['draw'], 'one that is all there is drawn once');
  draw(createRails(line), mesh(0.4), 1, 0.1, 0.1, [1, 0, 0], 0);
  assert.deepEqual(told.splice(0), ['unseen', 'draw', 'seen', 'LEQUAL', 'draw', 'LESS'], 'of one that pales the depth is laid first');
});

test('a red line that runs all round is nowhere wrung: as thick where its end meets its beginning as at a corner', () => {
  // (the frame that goes round with it comes back turned, by 179 degrees on ∗2225, where a hundredth of the thickness was left)
  const SIDES = 8, WIDE = 12, thick = 0.02;
  for (const sig of ['*2225', '*238', '*237', '*3456']) {
    const m = model(sig);
    for (const _ of makeOpen(m));
    const { rails, mesh, rims } = openOf(m);
    assert.ok(rims.some((r) => r.closed), sig);
    for (const t of [0.95, 0.9, 0.8, 0.6, 0.3]) {
      rails.lay(mesh.at(t), thick, thick, [1, 0, 0]);
      const at = (v) => rails.verts.subarray(WIDE * v, WIDE * v + 3), middle = (r) => [0, 1, 2].map((k) => { let sum = 0; for (let j = 0; j < SIDES; j++) sum += at(SIDES * r + j)[k]; return sum / SIDES; }), wide = new Map();
      // (half-way from each ring to the next, along the sides that the card is told of: how far the farthest stands from the line's middle)
      for (let i = 0; i < rails.tri.length; i += 6) {
        const [a, b] = rails.tri.subarray(i, i + 2), [A, B] = [a, b].map((v) => middle(Math.floor(v / SIDES))), off = Math.hypot(...[0, 1, 2].map((k) => (at(a)[k] + at(b)[k] - A[k] - B[k]) / 2)) / thick, key = Math.floor(a / SIDES);
        wide.set(key, Math.max(off, wide.get(key) || 0));
      }
      const least = Math.min(...wide.values());
      assert.ok(least > 0.7, `${sig}, ${t} shut: ${(100 * least).toFixed(0)} % of the thickness is left at one place`);
    }
  }
});
