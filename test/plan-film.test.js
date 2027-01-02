// How fine the inks are where time runs backwards ("Time + Color" with a time reversal, the Jets; src/plan-film.js). His word of Mon 28 Dec 2026, of a strip at 1.5 times: "mini version looks a lot sharper".
//
// A frame is a walk to a picture of the film. So it is as fine as the film's pictures, and as the picture that it is drawn on. The film had the fluid's own square grid for a piece that is half as high again as it is wide: a texel to 1.6 by 2.4
// pixels of his screen, where the top line called it sharp. And the picture that is shown had that grid too, whatever the zoom. For some hours of that day the film then took all the memory that its class may have, on every piece: of ∗642 pictures of 1440 by 1248
// texels were made for a shown one of 512 by 512, and a phone's film was three and four times as large as before. And a frame walks to the film at every place of that picture, twice: with one of 1280 by 1280 for 442 an iPad's card took two fifths longer for a frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { filmDev, filmSides, filmAlways, filmFlowMost, shownSides, windowSide } from '../src/plan-film.js';
import { inkPitchH } from '../src/fluid-ppt.js';
import { turnSlots } from '../src/tc-turn.js';
import { deviceView } from '../src/device-profile.js';
import { SOFTER } from '../src/plan-late.js';
import { dyeRes } from '../src/plan-fluid.js';
import { FAMOUS } from '../src/famous-data.js';
import { euclidChartsFor, euclidSubtype } from '../src/euclid-chart.js';
import { baseFluidDomain, buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { makeModel } from '../src/model.js';
import { tcTurnings } from '../src/tc-kernel.js';
import { TIME_PARTS } from '../src/tc-open.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { turnFor } from '../src/tc-turn.js';

/**
 * His devices, a laptop with another card than his, a desk with a weak one and a tablet with one: the picture's pixels, and how many a unit of the plane has there at a zoom of 1; how many cells a side the fluid's own ink has on a wallpaper, on a hyperbolic piece and on a face of the ball's cube (plan-fluid.js, dyeRes;
 * plan-fluid-sphere.js, dyeFaceRes), and its flow; and the room of the film's ink.
 */
const DEVICES = {
  'his laptop': { dev: { ...deviceView({}, 'desktop_high'), vast: true }, size: [3410, 2164], px: 363, ink: { E: 1024, H: 512, S: 768 }, flow: 256, room: 420e6 },
  laptop: { dev: deviceView({}, 'desktop_high'), size: [3410, 2164], px: 363, ink: { E: 1024, H: 512, S: 768 }, flow: 256, room: 210e6 },
  'weak desk': { dev: deviceView({}, 'desktop_igpu'), size: [1440, 900], px: 180, ink: { E: 512, H: 512, S: 512 }, flow: 256, room: 120e6 },
  iPad: { dev: deviceView({ isTouch: true }, 'tablet_high'), size: [2752, 1788], px: 358, ink: { E: 1024, H: 1024, S: 768 }, flow: 192, room: 48e6 },
  'weak tablet': { dev: deviceView({ isTouch: true }, 'mobile_mid'), size: [2160, 1620], px: 300, ink: { E: 1024, H: 512, S: 512 }, flow: 192, room: 48e6 },
  'Pixel 9': { dev: deviceView({ isPhone: true, isTouch: true }, 'mobile_mid'), size: [1008, 1969], px: 202, ink: { E: 384, H: 256, S: 256 }, flow: 128, room: 48e6 },
  'Pixel 10': { dev: deviceView({ isPhone: true, isTouch: true }, 'mobile_mid'), size: [1081, 1881], px: 216, ink: { E: 256, H: 256, S: 256 }, flow: 128, room: 48e6 },
};
/** Pieces of each kind, as long and as wide as the catalogue's are: his strip, 442, ∗632, the boxes of ∗642 and 23∞ in the disc, and the page of 432's ball. */
const PIECES = { strip: ['E', [2, 3]], 442: ['E', [4, 4]], '∗632': ['E', [2, 2 * Math.sqrt(3)]], '∗642': ['H', [0.4619, 0.4]], '23∞': ['H', [0.55, 0.67]], ball: ['S', [0.6, 0.4787]] };
/** What the screen asks for: a texel to a pixel in the plane; on a hyperbolic piece as many as its longer side takes in the middle of the disc, both ways; and on the ball as many as its cube has and a third more (fluid-sphere-turn.js, texelsShown). */
const needOf = (kind, long, { px, ink, size }, zoom) => (kind === 'E' ? long.map((x) => x * px * zoom) : kind === 'S' ? long.map((h) => (4 / 3) * ((4 * Math.SQRT2 * h) / Math.PI) * ink.S) : long.map(() => inkPitchH('disc', ...size, zoom, Math.max(...long), 1)));
/** A desk with a strong card, and how many texels a frame may walk there at the best level. */
const isStrong = (device) => /laptop/.test(device), frameOf = (device, piece) => ({ 'his laptop': piece === 'ball' ? 1.5e6 : 2.6e6, laptop: 0.7e6 })[device] ?? 0.43e6;
/** The sides of both, as the engine asks for them (fluid-turn-gl.js, sidesOf), and the finest that the film may be. */
function plan(device, piece, { zoom = 1, near = PIECES[piece][0] === 'E' && zoom > 1.25, was = null, T = 6, level = 0 } = {}) {
  const { ink } = DEVICES[device], dev = { ...DEVICES[device].dev, level }, [kind, long] = PIECES[piece], slots = turnSlots(T), most = filmSides(dev, long, slots, ink[kind]), need = needOf(kind, long, DEVICES[device], zoom);
  const shown = shownSides(dev, { need, ink: ink[kind], film: most, near, was, ball: kind === 'S' });
  return { most, need, shown, film: filmSides(dev, long, slots, ink[kind], shown), long, ink: ink[kind], slots };
}
const ALL = Object.keys(DEVICES).flatMap((device) => Object.keys(PIECES).map((piece) => [device, piece])), area = ([w, h]) => w * h;

test('the sides that each class of device gives the film, and the picture that is shown: of a piece of each kind as it opens, and of a strip and a wallpaper at one and a half times', () => {
  const by = (x) => x.join(' x '), said = (device, piece, zoom) => { const { film, shown } = plan(device, piece, { zoom }); return `${by(film)}, shown ${by(shown)}`; };
  assert.deepEqual(Object.fromEntries(Object.keys(DEVICES).map((d) => [d, Object.fromEntries(Object.keys(PIECES).map((p) => [p, said(d, p)]))])), {
    'his laptop': { strip: '864 x 1296, shown 854 x 1280', 442: '1632 x 1632, shown 1600 x 1600', '∗632': '752 x 1296, shown 740 x 1280', '∗642': '1040 x 896, shown 1024 x 1024', '23∞': '1328 x 1616, shown 1600 x 1600', ball: '1296 x 1040, shown 1280 x 1022' },
    laptop: { strip: '688 x 1040, shown 682 x 1024', 442: '816 x 816, shown 800 x 800', '∗632': '592 x 1040, shown 592 x 1024', '∗642': '816 x 704, shown 800 x 800', '23∞': '656 x 800, shown 800 x 800', ball: '800 x 640, shown 800 x 638' },
    'weak desk': { strip: '432 x 640, shown 426 x 640', 442: '592 x 592, shown 640 x 640', '∗632': '368 x 640, shown 370 x 640', '∗642': '400 x 352, shown 400 x 400', '23∞': '528 x 640, shown 640 x 640', ball: '640 x 512, shown 640 x 510' },
    iPad: { strip: '512 x 784, shown 534 x 800', 442: '640 x 640, shown 640 x 640', '∗632': '464 x 816, shown 462 x 800', '∗642': '640 x 560, shown 640 x 640', '23∞': '528 x 640, shown 640 x 640', ball: '640 x 512, shown 640 x 510' },
    'weak tablet': { strip: '512 x 784, shown 534 x 800', 442: '640 x 640, shown 640 x 640', '∗632': '464 x 816, shown 462 x 800', '∗642': '640 x 560, shown 640 x 640', '23∞': '528 x 640, shown 640 x 640', ball: '640 x 512, shown 640 x 510' },
    'Pixel 9': { strip: '336 x 512, shown 342 x 512', 442: '448 x 448, shown 512 x 512', '∗632': '336 x 592, shown 370 x 640', '∗642': '320 x 272, shown 320 x 320', '23∞': '256 x 320, shown 320 x 320', ball: '320 x 256, shown 320 x 256' },
    'Pixel 10': { strip: '240 x 368, shown 266 x 400', 442: '288 x 288, shown 320 x 320', '∗632': '224 x 384, shown 230 x 400', '∗642': '320 x 272, shown 320 x 320', '23∞': '256 x 320, shown 320 x 320', ball: '320 x 256, shown 320 x 256' },
  });
  // (a desk had a window of finer ink here, and a fluid of its own in it: now both are as fine as the film's room allows)
  assert.deepEqual([said('his laptop', 'strip', 1.548), said('his laptop', '442', 1.548)], ['1360 x 2048, shown 1366 x 2048', '1888 x 1888, shown 2048 x 2048']);
  assert.deepEqual([said('laptop', 'strip', 1.548), said('laptop', '442', 1.548), said('iPad', 'strip', 1.548), said('iPad', '442', 1.548)], ['1072 x 1616, shown 1066 x 1600', '1296 x 1296, shown 1280 x 1280', said('iPad', 'strip'), said('iPad', '442')]);
});

test('his laptop\'s card is known by its name, as every one of the largest of Apple\'s, and nothing else has as much', () => {
  const dev = deviceView({}, 'desktop_high'), called = (glRenderer, more = dev) => filmDev({ dev: more, glRenderer, lastRenderTier: 0 }).vast;
  for (const name of ['Apple M3 Max', 'Apple M1 Ultra', 'Apple M2 Ultra', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M12 Max, Unspecified Version)']) assert.equal(called(name), true, name);
  for (const name of ['Apple M4', 'Apple M5 Pro', 'Apple M1 Max', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)', 'Apple GPU', 'Intel(R) Arc(TM) 140T GPU', 'Maxwell', '', undefined]) assert.equal(called(name), false, String(name));
  assert.equal(called('Apple M5 Max', deviceView({ isTouch: true }, 'tablet_high')), false, 'a tablet, whatever its card is called');
  assert.deepEqual(filmDev({ dev, glRenderer: '', lastRenderTier: 2 }), { ...dev, level: 2, vast: false });
  // (and there alone, at the best level, a ball's window has a finer picture of the film than its ink is)
  assert.deepEqual(Object.values(DEVICES).map(({ dev: d }) => [0, 1].map((level) => windowSide({ ...d, level }))), [[2560, 0], ...Array(6).fill([0, 0])]);
});

test('on his laptop the film is as fine from its first picture as it is ever shown on such a piece, so that a print which he stops and goes near to is sharp', () => {
  const { dev, ink } = DEVICES['his laptop'], always = Object.fromEntries(Object.entries(PIECES).map(([piece, [kind, long]]) => [piece, filmAlways(dev, long, turnSlots(6), ink[kind], kind)]));
  assert.deepEqual(always, { strip: [1360, 2048], 442: [1888, 1888], '∗632': [1168, 2048], '∗642': [1632, 1408], '23∞': [1328, 1616], ball: [1296, 1040] });
  for (const [piece, film] of Object.entries(always)) for (let zoom = 0.3; zoom < 9; zoom *= 1.3) assert.ok(plan('his laptop', piece, { zoom }).film.every((n, i) => n <= film[i]), `${piece} at ${zoom.toFixed(1)}`);
});

test('the film is within the room of its class, on all but a strong desk with no more texels than the fluid\'s own ink and two fifths, and a texel of it is as long as it is wide on the surface', () => {
  for (const [device, piece] of ALL) for (const T of [3, 6, 12]) {
    const { most: [w, h], long, ink, slots } = plan(device, piece, { T }), bytes = 4 * w * h * slots, { room, dev } = DEVICES[device], own = 4 * 1.4 * ink * ink * slots, may = isStrong(device) ? room : Math.min(room, own), what = `${device}, ${piece}, ${T} s: ${w} x ${h}`;
    assert.ok(bytes <= may * 1.001 && (bytes > 0.88 * may || Math.max(w, h) === 2048), `${what} takes ${(bytes / 1e6).toFixed(0)} of ${(may / 1e6).toFixed(0)} MB`);
    assert.ok(Math.max(w, h) <= 2048 && w % 16 === 0 && h % 16 === 0, what);
    const a = w / long[0], b = h / long[1]; assert.ok(Math.abs(a / b - 1) < 16 / Math.min(w, h) + 1e-9, `${what}: ${a.toFixed(0)} and ${b.toFixed(0)} to a unit`);
    assert.ok(filmFlowMost(dev) <= 256);
  }
  // (a piece that is many times as long as it is wide has some texels across all the same)
  assert.deepEqual(filmSides(DEVICES.laptop.dev, [40, 1], turnSlots(6), 1024), [2048, 128]);
});

test('all that a film holds of a phone\'s or an iPad\'s memory is within one and a half times what it held before both inks were its own', () => {
  // (megabytes of the film alone in the build d93ca20, as an engine with a card that keeps account of its textures has them)
  const BEFORE = { iPad: { strip: 74, 442: 74, '∗642': 75, '23∞': 75, ball: 59 }, 'Pixel 9': { strip: 34, 442: 34, '∗642': 20, '23∞': 20, ball: 20 }, 'Pixel 10': { strip: 18, 442: 18, '∗642': 20, '23∞': 20, ball: 20 } };
  for (const [device, list] of Object.entries(BEFORE)) for (const [piece, was] of Object.entries(list)) for (const zoom of [1, 1.548, 4]) {
    // (the ink's pictures, two of it in its own numbers and on the ball a third, six pictures of the flow to each, and the layers with the picture that is of both, which on the ball is a cube of the fluid's)
    const { film, shown, slots } = plan(device, piece, { zoom }), S = piece === 'ball', grid = S || /∗642|23/.test(piece) ? Math.min(DEVICES[device].flow, 160) : DEVICES[device].flow;
    const now = (4 * slots * area(film) + 8 * (S ? 3 : 2) * area(film) + 6 * slots * 4 * grid ** 2 + 8 * (S ? 2 : 3) * area(shown)) / 1e6;
    assert.ok(now < 1.45 * was, `${device}, ${piece} at ${zoom}: ${now.toFixed(0)} MB, and ${was} before`);
  }
});

test('the film is as fine as the picture that is shown and no finer, and that one no finer than the film but for a step; and both go as fine as the screen asks where there is room', () => {
  for (const [device, piece] of ALL) for (let zoom = 0.2; zoom < 9; zoom *= 1.093) for (const near of piece === 'ball' ? [false] : [false, true]) {
    const { film, most, shown, need } = plan(device, piece, { zoom, near }), free = isStrong(device) && near, what = `${device}, ${piece} at ${zoom.toFixed(2)}${near ? ', near' : ''}: film ${film}, shown ${shown}`;
    // (from a fortieth more on a walk would read nine places of it for one, and what is seen has hardly shorter edges)
    if (Math.min(...film) > 128) assert.ok(film.every((n, i) => n <= 1.0201 * shown[i]), `${what}: finer than anybody sees`);
    assert.ok(film.every((n, i) => n <= most[i]), what);
    if (Math.min(...shown) > 128) assert.ok(area(shown) <= 1.36 * area(most), `${what}: more than there is to see`);
    // (a strong desk has more to walk in a frame where it had a window of finer ink until then, whose fluid took it longer)
    const frame = frameOf(device, piece);
    if (!free) assert.ok(area(shown) <= 1.005 * frame, `${what}: what a frame may walk`);
    // (a hyperbolic piece is shown in a square, whatever its box: there the film goes by the side on which that is the coarser)
    const [a, b] = film.map((n, i) => n / shown[i]); assert.ok(Math.max(a, b) >= 1 - 16 / Math.min(...film) || Math.max(...film.map((n, i) => n / most[i])) > 0.97, `${what}: softer than it need be`);
    const cap = Math.sqrt(Math.min(free ? Infinity : frame, 1.35 * area(most)) * (Math.max(...shown) / Math.min(...shown)));
    if (need && Math.max(...need) < cap / 1.26 && Math.min(...shown) > 128) assert.ok(shown.every((n, i) => n >= Math.floor(need[i]) - 1) && Math.max(...shown) <= Math.max(256, 1.29 * Math.max(...need)), `${what}: ${need.map((x) => x.toFixed(0))} asked`);
  }
});

/** How long and how wide the pieces are that a reversal makes of the catalogue's flat surfaces: every way in which their generators can turn time round, with some offsets in every part of the period that the card offers, and with a single step of one of them, which makes the longest (∗2222 in twelfths is twelve times as long as wide). Each shape once, with one assignment that has it, and the charts that bend it. */
function bentPieces() {
  const shapes = new Map();
  for (const { cat, ascii } of FAMOUS.entries) {
    if (!['wallpapers', 'friezes', 'rosettes'].includes(cat)) continue;
    const m = makeModel(ascii), base = baseFluidDomain(m), sig = tcSigOf(m), charts = euclidChartsFor(euclidSubtype(m)).filter((chart) => chart !== 'plane'); if (!base) continue;
    for (const rev of tcTurnings(base).list.filter((r) => r.some(Boolean))) for (const n of TIME_PARTS) for (const offsets of [...[0, 1, 2, 3].map((j) => Math.floor((j * n ** rev.length) / 4)), ...rev.map((_, i) => n ** i)]) {
      let x = offsets; const said = `t${n}.${rev.map((r) => { const v = x % n; x = Math.floor(x / n); return (r ? 'r' : '') + v; }).join('.')}`;
      tcClear(); tcSet({ ...tcParse(said), sig }); const d = buildFluidDomain(m); if (!turnFor(d)) continue;
      const long = [Math.hypot(...d.e1), Math.hypot(...d.e2)], key = `${long.map((v) => v.toFixed(3))}|${charts}`;
      if (!shapes.has(key)) shapes.set(key, { name: `${ascii} ${said}`, long, charts, domain: { kind: 'E', rosette: d.rosette, frieze: d.frieze, e1: d.e1, e2: d.e2 } });
    }
  }
  tcClear();
  return [...shapes.values()];
}

test('on every chart that bends the plane the picture of a film lies as the piece does, whatever a reversal makes of it: with as many texels as a square had there neither way of it is much coarser than the other, and it is as fine as the film where these are enough', () => {
  // (until Thu 31 Dec 2026 it was a square: of ∗2222 in sixths of a period, 2.83 long and 16.97 wide, it had 283 texels to a unit one way and 47 the other, where the film has 120. Every edge across that way had a comb of teeth, on Riemann's sphere, the inverted plane, the projective disc and a strip's ring)
  const pieces = bentPieces(), of = (long) => Math.max(...long) / Math.min(...long), seen = new Set(); let laid = 0;
  assert.ok(pieces.length >= 40 && pieces.some(({ long }) => of(long) > 11.9) && pieces.filter(({ long }) => of(long) > 1.3).length >= 30, pieces.map(({ name, long }) => `${name}: ${long.map((x) => x.toFixed(2))}`).join('; '));
  for (const { long, charts } of pieces) if (of(long) > 1.3) for (const chart of charts) seen.add(chart);
  assert.deepEqual([...seen].sort(), ['inverted', 'proj', 'riemann', 'ring'], 'long pieces are shown on all four');
  for (const [device, { dev: its }] of Object.entries(DEVICES)) for (const { name, long, charts, domain } of pieces) for (const chart of charts) for (const level of [0, 1, 2]) for (const near of [false, true]) {
    const dev = { ...its, level }, ink = dyeRes(its, { domain, chart, zoom: 1, tier: level, dyeOnlyNow: false, DYE_RES_FLAT: its.isPhone ? 256 : 512, DYE_RES: 512, domHx: 0.96, domHy: 0.96, displayFilter: 'catmull', stepRate: 1, lastCanvasW: 3434, lastCanvasH: 1816, powerVrD: device === 'Pixel 10', inkPitch: 0 });
    const most = filmSides(dev, long, turnSlots(6), ink), shown = shownSides(dev, { need: null, long, ink, film: most, near }), film = its.vast ? filmAlways(dev, long, turnSlots(6), ink, 'E') : filmSides(dev, long, turnSlots(6), ink, shown);
    const what = `${device}, level ${level}${near ? ', near' : ''}: ${name} on ${chart}, ${long.map((x) => x.toFixed(2))}, film ${film}, shown ${shown}`, [a, b] = shown.map((n, i) => n / long[i]), fine = film.map((n, i) => n / long[i]);
    // (as many texels as the picture of a square piece has there)
    const square = shownSides(dev, { need: null, ink, film: Array(2).fill(Math.sqrt(area(most))), near }), many = area(square), short = Math.min(...shown);
    // (neither way coarser than the film; or, where it has more than they are, than as many texels are laid evenly. His laptop alone, whose film does not go by the view, has a sixth fewer where a square took three readings of the film a place, and these take nine)
    const even = Math.sqrt(many / (long[0] * long[1])), less = its.vast && Math.min(...film) <= 1.024 * square[0] ? 0.9 : 0.97;
    for (const [i, n] of [a, b].entries()) assert.ok(n > less * Math.min(fine[i], even, 2048 / Math.max(...long)), `${what}: ${n.toFixed(0)} texels to a unit, and the film has ${fine[i].toFixed(0)} cells`);
    // (the sides of the film go by sixteens, and on his laptop the picture goes by those)
    if (short > 128) { assert.ok(Math.min(a, b) > (1 - Math.max(0.03, 16 / short)) * Math.max(a, b), `${what}: ${a.toFixed(0)} texels to a unit along, and ${b.toFixed(0)} up`); assert.ok(area(shown) <= (its.vast ? 1.05 : 1.01) * many, `${what}: ${square} in a square`); }
    if (of(long) < 1.001) assert.deepEqual(shown, square, what);
    laid++;
  }
  assert.ok(laid > 2000, `${laid}`);
});

test('at a lower level of the quality there is less to walk in a frame, and less to a picture of the film; and level 1, which every drag brings to a tablet or a phone, changes nothing there', () => {
  // (442 at one and a half times, at the levels 0 to 3)
  const said = (device) => [0, 1, 2, 3].map((level) => { const { film, shown } = plan(device, '442', { zoom: 1.548, level }); return `${film[0]}, shown ${shown[0]}`; });
  assert.deepEqual(['his laptop', 'laptop', 'weak desk', 'iPad', 'Pixel 9'].map(said), [
    ['1888, shown 2048', '816, shown 800', '640, shown 640', '400, shown 400'],
    ['1296, shown 1280', '640, shown 640', '400, shown 400', '320, shown 320'],
    ['592, shown 640', '592, shown 640', '400, shown 400', '320, shown 320'],
    ['640, shown 640', '640, shown 640', '400, shown 400', '320, shown 320'],
    ['448, shown 512', '448, shown 512', '400, shown 400', '320, shown 320'],
  ]);
  for (const [device, piece] of ALL) for (const zoom of [1, 1.548, 4]) {
    const desk = isStrong(device), all = [0, 1, 2, 3].map((level) => plan(device, piece, { zoom, level })), what = `${device}, ${piece} at ${zoom}`;
    all.forEach(({ film, shown }, level) => {
      // (his laptop's card has at level 1 what another strong one has at level 0)
      const down = desk ? level : Math.max(0, level - 1), part = [1, 0.6, 0.35, 0.2][device === 'his laptop' ? Math.max(0, down - 1) : down], was = all[Math.max(0, level - 1)];
      if (down) assert.ok(area(shown) <= 1.005 * (desk ? 0.7e6 : 0.43e6) * part, `${what}: ${shown} at level ${level}`);
      else assert.deepEqual([film, shown], [all[0].film, all[0].shown], what);
      assert.ok(area(shown) <= area(was.shown) && area(film) <= area(was.film), `${what}: more at level ${level}`);
    });
  }
});

// Mon 28 Dec 2026, 15:13: his 2222 on a warm iPad, every generator turning time round, walked to 640 by 640 places twice in each picture, and level 1 took nothing off. The last step of a softer picture (src/plan-late.js, SOFTER) is ink on a coarser grid, and this one's.
test('where a card that is late has a softer picture the one that is shown has the same part of its sides, on every device and piece, and is chosen as the whole one is', () => {
  const part = SOFTER.at(-1).ink;
  assert.deepEqual([filmDev({ dev: {}, softer: SOFTER.at(-1) }).part, 'part' in filmDev({ dev: {}, softer: SOFTER[1] }), 'part' in filmDev({ dev: {} })], [part, false, false]);
  for (const [device, piece] of ALL) for (const zoom of [1, 1.5, 3]) for (const level of [0, 1]) {
    const { most, need, shown, ink } = plan(device, piece, { zoom, level }), dev = { ...DEVICES[device].dev, level }, near = PIECES[piece][0] === 'E' && zoom > 1.25, ball = piece === 'ball', who = `${device}, ${piece} at ${zoom}, level ${level}`;
    // (the fluid's own ink has given up its part already, where nobody asks for more than it has)
    const of = (more) => shownSides({ ...dev, part }, { need, ink: ink * part, film: most, near, ball, ...more }), softer = of({}), least = Math.min(...shown) * part < 128;
    softer.forEach((side, i) => assert.ok(Math.abs(side - part * shown[i]) <= 2 || least, `${who}: ${softer} of ${shown}`));
    // it stays as it is while it is up, and has the whole one back
    assert.deepEqual([of({ was: softer }), shownSides(dev, { need, ink, film: most, near, ball })], [softer, shown], who);
    assert.deepEqual(of({ need: null }), shownSides(dev, { need: null, ink, film: most, near, ball }).map((x) => 2 * Math.round((x * part) / 2)), `${who}, with no more asked for than the ink has`);
  }
});

test('a zoom to and fro by 6 % about any size at all changes nothing, on any device; and one that goes in and out again and again finds the same sizes each time', () => {
  for (const [device, piece] of ALL) {
    for (let zoom = 0.2; zoom < 9; zoom *= 1.021) {
      // (whether a window would be there has two limits of its own, 1.25 and 1.08: plan-fluid-render.js, euclidChildEnter)
      let was = plan(device, piece, { zoom }).shown, near = zoom > 1.25, n = 0;
      for (let k = 0; k < 40; k++) { const z = zoom * (1 + 0.06 * Math.sin(k)); near = PIECES[piece][0] === 'E' && z > (near ? 1.08 : 1.25); const { shown } = plan(device, piece, { zoom: z, near, was }); n += shown.join() !== was.join(); was = shown; }
      assert.ok(n <= 1, `${device}, ${piece} about ${zoom.toFixed(2)}: ${n} changes`);
    }
    let was = null; const rounds = [0, 1, 2].map(() => { const sizes = []; for (let k = -40; k <= 40; k++) { const { shown, film } = plan(device, piece, { zoom: 8 * 1.06 ** -Math.abs(k), was }), now = `${film} ${shown}`; was = shown; if (sizes.at(-1) !== now) sizes.push(now); } return sizes; });
    assert.ok(rounds[1].length <= 13, `${device}, ${piece}: ${rounds[1].length - 1} changes from .8 to 8 and back`); assert.deepEqual(rounds[2], rounds[1], `${device}, ${piece}`);
  }
});
