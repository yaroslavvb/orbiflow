// The net that finds what rides sharp over a moving picture (tools/sharp-layers.mjs), on pictures made here: discs, stripes and a word-like patch that slide, with a layer among them that is exposed, sharp, fixed on the
// screen, half as strong, or laid as a comb. What the page itself does is for the browser's section (tools/check/motion/no-layer-rides-sharp-over-a-moving-picture.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { LATER_PRINTS, fineOf, gridOf, lightOf, partOf, placeOnWay, readSharp, sharpOver, toldBy, wayOf, weightsOf } from '../tools/lib/sharp-layers.mjs';
import { listsOf } from '../tools/lib/sharp-layers-lists.mjs';

const W = 360, H = 240, STEP = [37, 16], N = 20;
// (by a table, and no Math.hypot: some four hundred pictures are made here)
const LIN = Float32Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), lin = (v) => LIN[(v * 4096 + 0.5) | 0], far = (x, y) => Math.sqrt(x * x + y * y);
/** How much of a pixel a disc about (cx, cy) covers, by its distance from the side. */
const disc = (x, y, cx, cy, r) => Math.min(1, Math.max(0, r - far(x - cx, y - cy) + 0.5));
const ring = (x, y, cx, cy, r, half) => Math.min(1, Math.max(0, half - Math.abs(far(x - cx, y - cy) - r) + 0.5));
/** A picture `s` steps back on its way, as light: a pattern of discs that slides; over it a layer of rings that goes along with it (`rings`: how strong, and how far back that layer is drawn), and a square that stands on the screen. */
function made(s, { rings = 1, back = s, square = true } = {}) {
  const light = new Float32Array(3 * W * H), at = (k) => [-k * STEP[0], -k * STEP[1]], [px, py] = at(s), [rx, ry] = at(back), mod = (v, m) => ((v % m) + m) % m;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x - px, v = y - py, a = disc(mod(u, 90), mod(v, 90), 45, 45, 32), i = 3 * (y * W + x), col = [0.06 + 0.5 * a, 0.05 + 0.2 * a, 0.07 + 0.1 * (1 - a)];
    const q = rings * ring(mod(x - rx, 150), mod(y - ry, 150), 75, 75, 40, 1), b = square && x > 20 && x < 60 && y > 170 && y < 210 && (x + y) % 8 < 4 ? 1 : 0;
    for (let c = 0; c < 3; c++) light[i + c] = lin(b ? 0.8 : col[c] * (1 - q) + 0.95 * q);
  }
  return { w: W, h: H, light };
}
const at = Array.from({ length: 2 * N + 1 }, (_, i) => i / N), sharp = at.map((s) => made(s));
const mean = (pictures, weights) => { const out = new Float32Array(3 * W * H); pictures.forEach((p, k) => { if (weights[k]) for (let i = 0; i < out.length; i++) out[i] += weights[k] * p.light[i]; }); return { w: W, h: H, light: out }; };
const weights = weightsOf(at), truths = Object.values(weights).map((w) => mean(sharp, w)), way = wayOf(sharp.slice(0, 5), at.slice(0, 5)), told = toldBy(truths, way);
const read = (moving) => readSharp({ moving, sharp: sharp[0], way, told });
/** What a page would show whose rings are drawn `how`: the pattern through its exposure, and over it the rings. */
const shown = (o, w = weights.soft) => mean(at.map((s) => made(s, o(s))), w);

test('the weights of an exposure: each is whole, and is where it should be', () => {
  for (const [name, w] of Object.entries(weights)) { const sum = w.reduce((a, b) => a + b, 0), centre = at.reduce((a, s, i) => a + s * w[i], 0); assert.ok(Math.abs(sum - 1) < 1e-9, name); assert.ok(Math.abs(centre - (name === 'step' ? 0.5 : 1)) < 0.02, `${name} ${centre}`); }
  const uneven = weightsOf([2, 0, 0.7, 0.1, 1.5]); assert.ok(Object.values(uneven).every((w) => Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9));
});

test('which way the picture goes is read off its first sharp pictures', () => {
  // (there or back: a line is a line. A tile in which hardly anything is seen may be off)
  const l = Math.hypot(...STEP), along = Array.from(way.x, (x, i) => Math.abs(x * STEP[0] + way.y[i] * STEP[1]) / l).sort((a, b) => a - b);
  assert.ok(along[Math.floor(0.05 * along.length)] > 0.95, `along the way: ${along.slice(0, 9).map((v) => v.toFixed(2)).join(' ')}`);
});

test('… and how far, in a step', () => {
  const most = Array.from(way.px).sort((a, b) => a - b)[way.px.length >> 1]; assert.ok(Math.abs(most - Math.hypot(...STEP)) < 6, `${most.toFixed(1)} px`);
});

test('at the side that the picture goes to, where its way begins outside of the window, a place is told apart', () => {
  // (the pixels of the edge drawn out, as a painter does that has nothing else)
  const got = shown((s) => ({ back: s })), light = got.light.slice(); for (let y = 0; y < H; y++) for (let x = W - 60; x < W; x++) for (let c = 0; c < 3; c++) light[3 * (y * W + x) + c] = (x + y) % 6 < 3 ? 0.5 : 0.02;
  const { places, score } = read({ w: W, h: H, light }); assert.ok(places.length && places.every((p) => p.edge) && score === 0, JSON.stringify(places));
});

test('a picture that is exposed as a whole is quiet, by any exposure that the page has, and so is what is fixed on the screen', () => {
  for (const [name, w] of Object.entries(weights)) { const got = read(shown((s) => ({ back: s }), w)); assert.deepEqual(got.places, [], `${name}: ${JSON.stringify(got.places)}`); }
});

test('a layer that rides sharp over it is found where it is, and all of it is there', () => {
  const { places } = read(shown(() => ({ back: 0 })));
  assert.ok(places.length >= 1 && places[0].kept > 0.85 && places[0].strong > 10, JSON.stringify(places));
  // (a ring of the made picture stands about 75, 75)
  assert.ok(places.some((p) => p.x <= 40 && p.x + p.w >= 110 && p.y <= 40 && p.y + p.h >= 110), JSON.stringify(places));
});

test('… a faint one too, and one that stands a frame behind the picture it belongs to', () => {
  const faint = at.map((s) => made(s, { rings: 0.25, back: 0 })), truth = at.map((s) => made(s, { rings: 0.25 })), told2 = toldBy(Object.values(weights).map((w) => mean(truth, w)), way);
  const got = readSharp({ moving: mean(faint, weights.soft), sharp: truth[0], way, told: told2 });
  assert.ok(got.places.length && got.places[0].kept > 0.6, JSON.stringify(got.places));
  assert.ok(read(shown(() => ({ back: 1 }))).places.length, 'a layer of the frame before');
});

test('a layer in four copies, a comb, is told from one that is exposed', () => {
  const comb = mean([0, 0.5, 1, 1.5].map((s) => mean(at.map((t) => made(t, { back: s })), weights.soft)), [0.25, 0.25, 0.25, 0.25]);
  assert.ok(read(comb).places.length, 'four copies ten px apart');
});

test('a still picture of a moving one, with no exposure at all, is found all over', () => {
  const got = read(sharp[0]);
  assert.ok(got.places[0].w === W && got.places[0].kept > 0.99, JSON.stringify(got.places));
});

test('the fine structure is that along the way: the sides of a smear are none', () => {
  const most = (p) => { const f = fineOf(p, way, 3); let m = 0; for (let y = 20; y < 160; y++) for (let x = 80; x < W - 20; x++) m = Math.max(m, f[y * W + x]); return m; }, bare = { rings: 0, square: false }, smear = shown(() => bare);
  assert.ok(most(smear) < 0.33 * most(made(0, bare)), `the discs' smears have ${most(smear).toFixed(1)} and the discs ${most(made(0, bare)).toFixed(1)}`); assert.ok(sharpOver(smear, way, told).every((v) => v === 0));
});

test('a pose is placed on the way of three, and one beside it is told', () => {
  const now = [2, 1, 0], was = [1, 0.5, 0], before = [0, 0, 0];
  assert.deepEqual(placeOnWay([1.5, 0.75, 0], now, was, before), { at: 0.5, off: 0 });
  assert.ok(Math.abs(placeOnWay([0.25, 0.125, 0], now, was, before).at - 1.75) < 1e-9);
  assert.ok(placeOnWay([2.2, 1.1, 0], now, was, before).at < 0);
  assert.ok(placeOnWay([1.5, 0.2, 0], now, was, before).off > 0.4);
});

test('the light of a CSS pixel is the mean of the screen\'s own in it', () => {
  const px = new Uint8Array(4 * 4 * 2).fill(255); px.fill(0, 0, 4); const { w, h, light } = lightOf(px, 4, 2, 2);
  assert.deepEqual([w, h, light[0], light[3]], [2, 1, 0.75, 1]);
});

// (a line in the middle of the list of prints gave every view after it another motion, and every stage of the Surface another print: with the Waves behind the Jets 69 of the 352 views were gone and 61 were new, and none of those had a budget)
test('a print that came to the list later has views of its own in every chart and on the Surface, under every motion, and leaves each view of the others as it was', async () => {
  const lists = await listsOf(), later = Object.keys(LATER_PRINTS), views = gridOf(lists), known = { ...lists, prints: lists.prints.filter((p) => !later.includes(p)) }, before = gridOf(known);
  assert.deepEqual(later.filter((p) => !lists.prints.includes(p)), [], 'each of them is a line of the page\'s list');
  // (wherever in the list it stands; and theirs come behind the others', which keep their places)
  for (const at of [0, 1, 5, known.prints.length]) assert.deepEqual(gridOf({ ...lists, prints: known.prints.toSpliced(at, 0, ...later) }).slice(0, before.length), before, `at place ${at}`);
  for (const p of later) {
    const own = views.filter((v) => v.name.endsWith(`/${p}`)), patterns = own.filter((v) => v.name.startsWith('pattern/')), stages = new Set(own.filter((v) => !v.name.startsWith('pattern/')).map((v) => v.name.split('/')[0]));
    assert.equal(patterns.length, views.filter((v) => /^pattern\/.*\/jets$/.test(v.name)).length); assert.deepEqual([...new Set(patterns.flatMap((v) => v.motions))].sort(), ['place', 'play', 'scroll', 'turn', 'zoom']);
    assert.deepEqual([...stages].sort(), ['surface', 'surface-scissors', 'unfold-copies', 'unfold-end', 'unfold-opens', 'unfold-tile', 'zip'], p);
  }
});

test('the grid has every print of the page\'s menu in every chart of every kind, and every stage', async () => {
  const lists = await listsOf(), views = gridOf(lists), has = (re) => views.some((v) => re.test(v.name));
  assert.ok(lists.prints.length >= 9 && lists.prints.includes('pebbles'), lists.prints.join(' '));
  for (const [sig, kind] of [['3333', 'H'], ['632', 'wallpaper'], ['\\*532', 'centro'], ['22i', 'frieze'], ['5\\.', 'rosette'], ['ff', 'tube']]) for (const chart of lists.chartsOf(kind)) for (const print of lists.prints) assert.ok(has(new RegExp(`^pattern/${sig}/${chart}/${print}$`)), `${sig} ${chart} ${print}`);
  for (const stage of ['surface', 'surface-scissors', 'zip', 'unfold-opens', 'unfold-tile', 'unfold-copies', 'unfold-end', 'scissors', 'lit']) assert.ok(has(new RegExp(`^${stage}/`)), stage);
  // (and under every motion that a hand has, that which takes the whole picture along by Alt among them: src/place-hand.js)
  for (const [sig, kind] of [['3333', 'H'], ['632', 'wallpaper'], ['*532', 'centro'], ['22i', 'frieze'], ['5.', 'rosette'], ['ff', 'tube']]) for (const chart of lists.chartsOf(kind)) assert.deepEqual(views.find((v) => v.name === `pattern/${sig}/${chart}/pebbles`).motions, ['scroll', 'turn', 'zoom', 'place', 'play'], `${sig} ${chart}`);
  for (const stage of ['surface', 'surface-scissors', 'zip', 'unfold-opens', 'unfold-end', 'scissors']) assert.ok(views.filter((v) => v.name.startsWith(`${stage}/`)).every((v) => v.motions.includes('place')), stage);
  assert.equal(new Set(views.map((v) => v.name)).size, views.length, 'no view twice');
  const parts = Array.from({ length: 7 }, (_, i) => partOf(views, `${i + 1}/7`)); assert.equal(parts.flat().length, views.length); assert.throws(() => partOf(views, '8/7'));
});
