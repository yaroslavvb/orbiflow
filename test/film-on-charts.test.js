// film-on-charts.test.js — what is seen of a film ("Time + Color" with a time reversal, the Jets) where a chart bends the plane: Riemann's sphere, the inverted plane, the projective disc, a strip's ring.
//
// "Time + Color" makes a piece many times as long as it is wide, six in sixths of a period, and until Thu 31 Dec 2026 the picture of its film was a square on these charts: every edge that ran across the long way had teeth like a comb's. By the numbers the whole class stands in
// test/plan-film.test.js; here the edges themselves are looked at, as a zoom's window draws them. The shaders' own text is run (_glsl.js), and the page's engine on a card that keeps what it is told (_fluid-card.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { flatEngine } from './_fluid-card.js';
import { streams } from './_film.js';
import { glsl } from './_glsl.js';
import { FILM_EDGE, edgeTexel, steepFrom } from '../src/fluid-shaders-common.js';
import { ZOOM_TURN_SHOW_FS } from '../src/fluid-flat-zoom-shaders.js';
import { LIGHT_PROGRAM } from '../src/fluid-display-mip.js';
import { SHOCK_SHADERS, computeShockPlan } from '../src/fluid-shock-gl.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { filmAlways, filmSides, shownSides } from '../src/plan-film.js';
import { deviceView } from '../src/device-profile.js';
import { buildFluidDomain, picToDomMatrix, tcSigOf } from '../src/fluid-domain.js';
import { JET_ENGINE, buildJets, jetPackets } from '../src/jets.js';
import { makeModel } from '../src/model.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { TURN_WALKS, turnSlots } from '../src/tc-turn.js';

const windowPicture = glsl(ZOOM_TURN_SHOW_FS), NONE = { size: [1, 1], at: () => [0, 0, 0, 0], fetch: () => [0, 0, 0, 0] };

/** A picture of w by h texels that goes round, read between them: each texel is `of` its place on the piece, [0, 1) both ways. */
function sheet([w, h], of) {
  const kept = new Map(), round = (i, m) => ((i % m) + m) % m;
  const cell = (i, j) => { const x = round(i, w), y = round(j, h), k = y * w + x; if (!kept.has(k)) kept.set(k, of([(x + 0.5) / w, (y + 0.5) / h])); return kept.get(k); };
  const at = ([u, v]) => { const x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, [p, q, r, s] = [cell(i, j), cell(i + 1, j), cell(i, j + 1), cell(i + 1, j + 1)]; return p.map((_, c) => (1 - b) * ((1 - a) * p[c] + a * q[c]) + b * ((1 - a) * r[c] + a * s[c])); };
  return { size: [w, h], at, fetch: ([i, j]) => cell(i, j) };
}
/**
 * One straight edge of a film with `film` cells to a unit, two and a half of them wide, laid in a layer of `sides` texels for a piece `long` = [along, up], as a window draws it that has `fine` pixels to a unit. It rises by `slope` for each unit along. Over `count` columns of the window's pixels: `off`, how far it goes to and fro
 * about its own line, and `wide`, how many pixels it takes, both measured across it.
 */
function edgeIn({ long: [along, up], sides, film, fine, slope, bends = 0, count = 30 }) {
  const N = Math.hypot(1, slope), ink = ([u, v]) => { const a = 0.5 + 0.5 * Math.tanh(((((v - 0.5) * up - slope * (u - 0.5) * along) / N) * film) / 1.1); return [a, a, a, a]; };
  const size = 4096, span = size / fine, cells = sides.map((n, i) => Math.min(n, film * [along, up][i])), offs = []; let wide = 0;
  const told = { uInk: NONE, uSize: [size, size], uOrigin: [0.5 * along - span / 2, 0.5 * up - span / 2], uSpan: span, uInv: [1 / along, 0, 0, 1 / up], uDomainType: 0, uRosette: [0, 0], uBlown: sheet(sides, ink), uCaught: NONE, uMuch: [1, 0], uGain: 1, uCell: cells.map((n) => 1 / n), uGrid: [cells[0] / fine / along, 0, 0, cells[1] / fine / up], uBends: bends };
  for (let k = 0; k < count; k++) {
    const x = size / 2 - count / 2 + k + 0.5, mid = size / 2 + slope * (x - size / 2), from = Math.floor(mid - 7 * N), col = Array.from({ length: Math.ceil(14 * N) }, (_, i) => windowPicture(told, [x, from + i + 0.5]).o[3]);
    const i = col.findIndex((c, i) => i && col[i - 1] < 0.5 && c >= 0.5); assert.ok(i > 0, 'the edge is there');
    offs.push((from + i - 0.5 + (0.5 - col[i - 1]) / (col[i] - col[i - 1]) - mid) / N);
    wide += 1 / N / Math.max(...col.slice(1).map((c, i) => c - col[i])) / count;
  }
  return { off: Math.max(...offs) - Math.min(...offs), wide };
}

/** His laptop, with one of the largest cards, a laptop with another card, and his iPad: the engine's own ink on a piece, and how many pixels to a unit the window has over a flat picture at home, or on the tablet, whose window comes with a zoom, at three times. */
const DEVICES = {
  'his laptop': { dev: { ...deviceView({}, 'desktop_high'), level: 0, vast: true }, ink: 1024, fine: 377 }, 'another laptop': { dev: { ...deviceView({}, 'desktop_high'), level: 0, vast: false }, ink: 1024, fine: 377 },
  'his iPad': { dev: { ...deviceView({ isTouch: true }, 'tablet_high'), level: 0, vast: false }, ink: 1024, fine: 300 },
};
/** Pieces that "Time + Color" makes long, and one that is as long as it is wide: how long and wide, on which chart, and how a picture of a film may lie on it (test/plan-film.test.js has them all). */
const PIECES = [['∗2222 in sixths', [2 * Math.SQRT2, 12 * Math.SQRT2]], ['2222 in sixths', [2 * Math.SQRT2, 6 * Math.SQRT2]], ['his strip ∗∞∞ in sixths, on its ring', [12, 3]], ['a piece twice as long as wide', [2, 4]], ['442', [2, 2]]];

test('on a chart that bends the plane a straight edge of a film is as straight in the picture where it crosses the long way of its piece as where it runs along it', () => {
  // (before, with a square of 640 to 1024 texels a side for every piece, an edge across the long way of ∗2222 went one to two pixels to and fro)
  for (const [device, { dev, ink, fine }] of Object.entries(DEVICES)) for (const [name, long] of PIECES) {
    const most = filmSides(dev, long, turnSlots(6), ink), shown = shownSides(dev, { need: null, long, ink, film: most }), film = dev.vast ? filmAlways(dev, long, turnSlots(6), ink, 'E') : filmSides(dev, long, turnSlots(6), ink, shown);
    // (an edge that runs nearly along the one side, and nearly along the other: the piece laid on its side is the same picture)
    const cells = Math.min(...film.map((n, i) => n / long[i])), [a, b] = [[long, shown], [long.slice().reverse(), shown.slice().reverse()]].map(([long, sides]) => edgeIn({ long, sides, film: cells, fine, slope: 0.3, bends: 1 }).off);
    assert.ok(Math.max(a, b) < 0.5, `${device}, ${name}: a picture of ${shown} texels for a film of ${film}, and an edge goes ${a.toFixed(2)} px to and fro one way and ${b.toFixed(2)} the other`);
  }
});

test('a window makes a film\'s edges as short on a chart that bends the plane from 0.9 of its pixels to a cell on, where one of them may be as large as three of the screen\'s; in the plane, and wherever a cell is wide, as before', () => {
  // (his strip on its ring in sixths of a period has 1.31 of them to a cell: half of its edges were 2.6 px of the screen wide with a film that was half as fine along it, and 3.8 with the whole one)
  const wide = (cell, bends) => edgeIn({ long: [4, 4], sides: [400, 400], film: 100, fine: 100 * cell, slope: 0.3, bends, count: 12 }).wide;
  assert.deepEqual([steepFrom(false), steepFrom(true)], [[1.2, 2], [0.9, 1.3]]);
  const [plane, bent] = [0, 1].map((bends) => wide(1.31, bends)); assert.ok(plane > 2.8 && bent < 2, `${plane.toFixed(2)} px in the plane, ${bent.toFixed(2)} on a chart that bends it`);
  for (const cell of [0.6, 0.9, 2, 5]) assert.equal(wide(cell, 1), wide(cell, 0), `${cell} pixels to a cell`);
});

test('the page tells how sharp a film is under a window by the edges that the window draws: as many texels of the fluid\'s own ink, whose edges are four of them wide, as make an edge that wide', () => {
  assert.equal(FILM_EDGE, 2.5 / 4);
  for (const bends of [false, true]) for (const cell of [1, 1.31, 2, 4.5, 9]) {
    const { wide } = edgeIn({ long: [4, 4], sides: [400, 400], film: 100, fine: 100 * cell, slope: 0.3, bends: +bends }), told = 4 * edgeTexel(cell, 1, bends);
    assert.ok(Math.abs(told / wide - 1) < 0.1, `${bends ? 'bent' : 'the plane'}, ${cell} pixels to a cell: ${wide.toFixed(2)} px wide, and told as ${told.toFixed(2)}`);
  }
  // (a film that is finer than the window is not seen finer than that; and by whatever unit both are told the answer is in the same)
  assert.equal(edgeTexel(0.1, 1), edgeTexel(1, 1)); assert.ok(Math.abs(edgeTexel(0.03, 0.01, true) / edgeTexel(3, 1, true) - 0.01) < 1e-9);
});

/** The page's engine as on his laptop, on a card that keeps what it is told, with the whole film of `text` on the surface `sig`: the passes of its last two pictures in `chart`, by their texts, and the piece; `stops`: of a print that has stopped by then; `then`: and gone over to another chart, [its name, the zoom]. */
function pictureOf(sig, text, chart, zoom = 1, stops = false, then = null) {
  const e = flatEngine('desktop', undefined, undefined, 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)'), { f, draws, size: [W, H] } = e, m = makeModel(sig);
  tcClear(); tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  try {
    const d = buildFluidDomain(m), set = buildJets(m, d), back = set.jets.map((j) => !!d.tc.vals[j.tcv].r); let clock = 0, gain = 0, paused = false;
    const tell = () => { f.setHoldClock(clock); f.setTurn({ on: true, films: true, clock, gain, nozzle: set.radius, jets: set }); };
    const next = () => {
      if (!paused) { clock += 1 / 60; jetPackets(set, clock, 1 / 60, undefined, true).forEach((p, i) => { if (!back[i]) f.queueSplat(p); }); tell(); f.step(1 / 60, { tier: 0 }); }
      e.wait(1000 / 60);
      f.render({ W, H, dpr: 2, chart, zoom, picToDom: picToDomMatrix(m, d), paused, dark: true, jets: true, tier: 0, kind: 'E', subtype: d.frieze ? 'frieze' : d.rosette ? 'rosette' : 'wallpaper' });
    };
    f.setTuning({ ...JET_ENGINE, multiscale: false }); f.setDomain(d, { preserve: false, burst: false, chart });
    for (let k = 0; k < 3; k++) next();
    assert.ok(f.giveTurnFilm({ ...streams(16, 16, 36), start: clock }), 'the film takes the flow'); for (let k = 0; k < TURN_WALKS; k++) assert.ok(f.walkTurn(k, TURN_WALKS));
    gain = 1; tell(); for (let k = 0; k < 40; k++) next();
    paused = stops; if (stops) for (let k = 0; k < 10; k++) next();
    if (then) { [chart, zoom] = then; for (let k = 0; k < 4; k++) next(); }
    draws.length = 0; next(); next();
    const by = (text) => draws.filter((x) => x.src.endsWith(text.slice(-400))).map((x) => x.u), long = [Math.hypot(...d.e1), Math.hypot(...d.e2)];
    const { shownSides: shown, inkSides } = f.turnStats(), px = 2 * euclidChartGeom(chart, W, H, { subtype: 'wallpaper', zoom }).scaleE;
    return { long, shown, cell: px / Math.min(...shown.map((n, i) => Math.min(n, inkSides[i]) / long[i])), word: f.getFidelityMetrics().centerPpt, windows: by(ZOOM_TURN_SHOW_FS), lights: by(LIGHT_PROGRAM[1]), filters: by(SHOCK_SHADERS.SHOCK_STEP_FS) };
  } finally { tcClear(); e.restore(); }
}

test('in the page\'s own engine the inks of a film lie as the piece does on every one of these charts, and its window is told that the chart bends the plane; on the plane it is told that it does not', () => {
  for (const [sig, text, chart, zoom] of [['*2222', 't6.0.r1.r0.0', 'riemann', 1], ['*2222', 't6.0.r1.r0.0', 'inverted', 1], ['2222', 't6.r1.r0.r0', 'proj', 3], ['*∞∞', 't6.r1.r0', 'ring', 1], ['*2222', 't6.0.r1.r0.0', 'plane', 9], ['*∞∞', 't6.r1.r0', 'plane', 9]]) {
    const { long, shown, windows } = pictureOf(sig, text, chart, zoom), at = `${sig} ${text}, ${chart}`;
    assert.ok(Math.abs((shown[0] / long[0]) / (shown[1] / long[1]) - 1) < 0.03, `${at}: ${shown} texels for ${long.map((x) => x.toFixed(2))}`);
    assert.ok(windows.length > 0, `${at}: a window shows it`);
    for (const { uBends } of windows) assert.equal(uBends, chart === 'plane' ? 0 : 1, at);
  }
});

test('a print that has stopped keeps its window as it goes over to another chart, and the window is told of that one: the plane is drawn as it always was, and Riemann\'s sphere as it is while the print runs', () => {
  // (found by the second reader, Fri 1 Jan 2027: the window was told of its chart as it is placed, and on a stopped print it is placed no more. ∗2222 brought from Riemann's sphere to the plane had its edges made short as on the sphere, until Play)
  for (const [sig, text, from, zoom, then] of [['*2222', 't6.0.r1.r0.0', 'riemann', 1, ['plane', 9]], ['*2222', 't6.0.r1.r0.0', 'plane', 9, ['inverted', 1]]]) {
    const { windows } = pictureOf(sig, text, from, zoom, true, then); assert.ok(windows.length > 0, `${sig}, ${from} and then ${then[0]}: a window shows it`);
    for (const { uBends } of windows) assert.equal(uBends, then[0] === 'plane' ? 0 : 1, `${sig}, ${from} and then ${then[0]}`);
  }
});

test('where Riemann\'s sphere shrinks the plane the small picture of its light takes in all of a long film picture: what is as thin as two of its texels counts for as much wherever it lies', () => {
  // (four places to a cell, a texel of the ink apart. A film's picture that lies as the piece does may have four texels to a cell the long way, and two of the four were left out)
  const { shown, lights } = pictureOf('*2222', 't6.0.r1.r0.0', 'riemann'), told = lights.at(-1), light = glsl(LIGHT_PROGRAM[1]), [w, h] = shown, side = told.uSide;
  assert.ok(h > 3 * side && w < side, `${shown} texels, in ${side} by ${side} cells`);
  const lines = Array.from({ length: Math.ceil(h / side) }, (_, k) => 100 * Math.round(h / side) + k).map((row) => {
    const ink = sheet(shown, ([, v]) => (Math.floor(v * h) === row || Math.floor(v * h) === row + 1 ? [0.6, 0.6, 0.6, 1] : [0, 0, 0, 0])); let sum = 0;
    for (let j = 95; j < 110; j++) sum += light({ uSrc: ink, uStars: NONE, uStarGain: 0, uSide: side, uDarkMode: 1, uSubStep: told.uSubStep }, [20.5, j + 0.5]).o[3];
    return sum;
  });
  assert.ok(Math.min(...lines) > 0.8 * Math.max(...lines), `a line two texels high, laid a texel higher each time, is so much of the light: ${lines.map((x) => x.toFixed(3))}`);
  // (and the fluid's own ink, a square, is read as it was)
  const square = pictureOf('442', 't2.r0.0', 'riemann'), its = square.lights.at(-1);
  assert.deepEqual(its.uSubStep, square.shown.map((n) => (n > its.uSide ? 1 / n : 0)));
});

test('the filter that sharpens a stopped picture goes by the cells of the film, as it did, and not by the edges that a window draws: 442 at eight times has it as strong as before', () => {
  // (the page's word on that view goes by those edges since Thu 31 Dec 2026, and says sharp. With its number the filter would have gone out, and the stopped picture would have been another)
  for (const zoom of [5, 8]) {
    const { cell, word, filters } = pictureOf('442', 't2.r0.0', 'plane', zoom, true), was = FILM_EDGE * cell, { strength, maxRadius } = computeShockPlan({ ppt: was, paused: true });
    assert.ok(word < 1 && was > 2, `${zoom} times: ${word} px to a texel by the edges, and ${was} by the cells`);
    assert.ok(filters.length > 0 && Math.abs(filters[0].uStride - maxRadius) < 1e-3 * maxRadius && Math.abs(filters[0].uShockGain - 0.62 * strength) < 1e-3, `${zoom} times: a reach of ${filters[0]?.uStride} and ${filters[0]?.uShockGain}, for ${maxRadius} and ${0.62 * strength} by ${was.toFixed(2)} px to a texel of the fluid's`);
  }
});
