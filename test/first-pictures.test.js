// first-pictures.test.js — the first pictures of a visit and of a press are the 2D canvas's, until the graphics card has its painter a moment later; and they are to be the ones that stay. A second pass over the live page (Thu 31 Dec 2026) found two
// that were not: each stone of the Pebbles that a crosscap closes had a black line through its middle, and on Klein's disc the Voronoi's bands doubled their width a second after they came up. The class is every print that the canvas lays first, on every
// chart of every kind of surface. All of it was swept in a browser, the canvas's picture beside the card's of the same moment (REQUESTS.md, that day, has the table); here, in plain Node, is what makes each part of it so:
//   - all that is filled in one ink runs round the same way (src/paint-2d.js, runsBack), and nothing that comes into the picture is left out of it;
//   - a band is as wide as the painter that is to come has it: the folding painter's by the piece it lies in (src/canvas-bands.js), a funnel's lines too; the strands' painter's by how many px a unit has across the way that it runs;
//   - a figure's straight side is bent where the chart bends it, and the stone up a cusp is whole;
//   - a strip's bands end where the strip does; the bands of the inverted plane grow with it, and its middle has the print's own light, as far in as the list goes;
//   - by day a dark line has the ink that the card's linear light leaves it (src/paint-2d.js, ribbonByDay);
//   - the ground is the tiles' own mean, the rim has the light of the copies that no list has, and where the list ends the picture goes out by and by.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apply, dist } from '../src/hyp.js';
import { chartGeom, project, projectInto, scalesAt, unproject } from '../src/chart.js';
import { BAND_ID, UHP_ID } from '../src/chart-ids.js';
import { euclidChartGeom, euclidScaleAt, invertedAt, projectEuclidInto, riemannConeRadius, unprojectEuclid } from '../src/euclid-chart.js';
import { figureOutline } from '../src/chain-gl-geom.js';
import { figuresFor, sizesFor } from '../src/commas.js';
import { packMarks } from '../src/domain-cell.js';
import { flatMarksOf } from '../src/flat-marks.js';
import { foldPoint, picToDomMatrix, buildFluidDomain } from '../src/fluid-domain.js';
import { resolveHypTargetRpx } from '../src/domain-bake.js';
import { foldedBands, foldsAs } from '../src/canvas-bands.js';
import { DOMAIN_H_FS } from '../src/domain-gl-shaders.js';
import { GROUND_FS } from '../src/chain-gl-shaders.js';
import { listEnd } from '../src/euclid-far.js';
import { collars, rims, scene } from '../src/pattern.js';
import { DASH_LAP, dashPen, euclidLineCoord, glowInk, glowOver, markGlowInk, markMost, mirrorInk, mirrorPen, planeGlideInk, screenScaleAt } from '../src/marks.js';
import { smoothstep } from '../src/gl-math.js';
import { GLOW_WIDE, conesByFeature, collarPlaces } from '../src/paint-2d.js';
import { printOf, voronoiOutlineOf } from '../src/prints.js';
import { mirrorCorners } from '../src/scene-by-feature.js';
import { rimsMapToCollar, startsOf } from '../src/page-scene.js';
import { bandOf, linesOf, weave } from '../src/weave.js';
import { WEAVE } from '../src/flat-weave.js';
import { looseWeave } from '../src/page-weave.js';
import * as rim from '../src/chain-gl-rim.js';
import { linChanToSrgb, parseHexRgb, rgbToLin } from '../src/gl-math.js';
import { Path, draw, pane, strands, surface } from './support/pane-2d.js';
import { shader } from './_glsl-card.js';
import { glsl } from './_glsl-lines.js';

const SIDE = 800, GROUND = '#000000', RIB = 0.075, INKS = ['#0072b2', '#d55e00', '#009e73', '#8b2f7a', '#e69f00', '#56b4e9', '#777777', '#aa8855'];
const known = new Map(), on = (sig, far = 5) => { const key = `${sig} ${far}`; if (!known.has(key)) known.set(key, surface(sig, far)); return known.get(key); };
/** A print's strands on a surface, feature by feature, as the page hands them to a painter (page-scene.js, chainOf); 'cells': the lines round the cells that the figures of a hidden print lie in. */
function strandsOf(S, print) {
  const { m, feats } = S;
  if (m.kind !== 'H') return print === 'chain' ? collars(m, undefined, null) : printOf(m, null, print);
  const starts = startsOf(feats, []);
  if (print === 'chain') return rimsMapToCollar(rims(m, starts), feats);
  const made = print === 'cells' ? voronoiOutlineOf(m, starts) : printOf(m, starts, print);
  if (made.byTile) return made;
  const out = feats.map((x) => made[x.key] || null);
  if (made.k0) out.push(...mirrorCorners(m).map((_, k) => made[`k${k}`] || null));
  return out;
}
/** The Voronoi with each ribbon as wide as one ever is: those of a surface with little room are thinner. */
const broad = (sig) => ({ collar: strandsOf(on(sig), 'chain').map((strand) => strand && Object.assign(strand, { rib: RIB, fine: false })) });
/** The canvas's first picture of it: `folds`, one that the folding painter is to take over at rest. W, H: of a pane of another shape. */
function first(t, sig, chart, print, { zoom = 1, folds = false, far = 5, marks = false, W = SIDE, H = SIDE, ...more } = {}) {
  const S = on(sig, far), P = pane(t, W, H); if (chart === 'inverted') P.D.riemannView = euclidChartGeom(chart, W, H, { zoom, subtype: 'wallpaper' }).riemannView;
  const got = draw(P, S, chart, { collar: strandsOf(S, print), print, marks, colors: Array.from({ length: S.n }, (_, i) => INKS[i % INKS.length]), sceneR: far, ...(folds && { folds: 'stands' }), ...more }, zoom);
  const laid = { fills: [...got.fills], strokes: [...got.strokes] };
  P.end();
  return { S, D: P.D, G: S.m.kind === 'H' ? chartGeom(chart, W, H, 0, zoom) : null, ...laid, made: got.made };
}
const NEAR = 4, boxOf = (row) => row.reduce(([a, b, c, d], [x, y]) => [Math.min(a, x), Math.max(b, x), Math.min(c, y), Math.max(d, y)], [Infinity, -Infinity, Infinity, -Infinity]);
/** The way from a place to the nearest of the outlines [{ row, box }…], px, where that is no more than NEAR; else Infinity, or more than that. */
const offOf = (rows, [x, y]) => { let least = Infinity; for (const { row, box } of rows) if (x > box[0] - NEAR && x < box[1] + NEAR && y > box[2] - NEAR && y < box[3] + NEAR) for (let i = 1; i < row.length; i++) { const [p, q] = row[i - 1], dx = row[i][0] - p, dy = row[i][1] - q, l = dx * dx + dy * dy, s = l ? Math.max(0, Math.min(1, ((x - p) * dx + (y - q) * dy) / l)) : 0; least = Math.min(least, Math.hypot(x - p - s * dx, y - q - s * dy)); } return least; };
const area = (row) => row.reduce((sum, [x, y], i) => { const [u, v] = row[(i + 1) % row.length]; return sum + x * v - u * y; }, 0) / 2;
/** Is the place inside of what these rows fill together: does their line go round it, all in all? */
const covers = (rows, [x, y]) => rows.reduce((turns, row) => {
  for (let i = 0, [ax, ay] = row.at(-1); i < row.length; i++) { const [bx, by] = row[i], side = (bx - ax) * (y - ay) - (x - ax) * (by - ay); if (ay <= y && by > y && side > 0) turns++; else if (ay > y && by <= y && side < 0) turns--; ax = bx; ay = by; }
  return turns;
}, 0) !== 0;

const TURNED = [
  ['×××', ['disc', 'klein', 'band', 'uhp', 'log', 'equi', 'soft']], ['2××', ['disc', 'klein']], ['33×', ['disc', 'band']], ['4*3', ['disc', 'uhp']], ['22*2', ['disc', 'band', 'log']], ['22*∞', ['disc', 'uhp']], ['o*∞', ['disc']], ['433', ['disc', 'klein']],
  ['22×', ['plane', 'proj', 'inverted']], ['××', ['plane', 'proj']], ['*×', ['plane', 'proj', 'inverted']], ['3*3', ['plane', 'proj', 'inverted']], ['*442', ['plane', 'proj']], ['∞×', ['plane', 'ring']], ['∞*', ['plane', 'ring']],
];
test('all that the canvas fills of the Pebbles in one ink runs round the same way, mirrored copies too: no stone has a line through its middle', (t) => {
  for (const [sig, charts] of TURNED) for (const chart of charts) {
    const ways = new Map();
    for (const { row, ink } of first(t, sig, chart, 'pebbles').fills) { const a = area(row); if (ink === GROUND || !(Math.abs(a) > 1)) continue; const by = ways.get(ink) || ways.set(ink, [0, 0]).get(ink); by[a > 0 ? 0 : 1]++; }
    assert.ok(ways.size, `${sig}, ${chart}: something is filled`);
    for (const [ink, [one, other]] of ways) assert.equal(Math.min(one, other), 0, `${sig}, ${chart}, ${ink}: ${one} outlines run one way and ${other} the other`);
  }
});

test('so do the bands of the Weave, whichever way a line\'s normal shows, and those that stand upright in the half-plane: where two of them cross there is no hole', (t) => {
  const ink = INKS[0];
  for (const [sig, charts] of [['×××', ['disc', 'klein', 'band', 'uhp', 'log', 'soft']], ['4*3', ['disc', 'klein', 'uhp']], ['3333', ['uhp', 'band']], ['*642', ['uhp', 'area']]]) {
    const S = on(sig), one = weave(S.m, null, WEAVE), W = one.lmin > 0 && one.classes.length > 1 ? one : looseWeave(S.m), lines = linesOf(S.m, W, S.sc.tiles, 5).map(({ n, k }, i) => ({ n: i & 1 ? n.map((v) => -v) : n, half: bandOf(W, k).half })).filter(({ half }) => half > 0);
    for (const chart of charts) {
      const ways = [0, 0]; for (const { row, ink: own } of first(t, sig, chart, 'chain', { collar: [], weave: [{ color: ink, lines }], print: 'weave' }).fills) { const a = own === ink ? area(row) : 0; if (Math.abs(a) > 1) ways[a > 0 ? 0 : 1]++; }
      assert.ok(Math.max(...ways) > 8 && !Math.min(...ways), `${sig}, ${chart}: ${ways[0]} bands run one way and ${ways[1]} the other`);
    }
  }
});

test('nothing that comes into the picture is left out of it, also where a ring or a cell is so large that every eighth of its points lies beyond the edge: on the half-plane and on the band', (t) => {
  const near = (rows, [x, y]) => rows.some((row) => row.some(([u, v], i) => { const [p, q] = row[i ? i - 1 : row.length - 1], dx = u - p, dy = v - q, long = dx * dx + dy * dy, s = long ? Math.max(0, Math.min(1, ((x - p) * dx + (y - q) * dy) / long)) : 0; return Math.hypot(x - p - s * dx, y - q - s * dy) < 1.5; }));
  let asked = 0;
  for (const sig of ['33×', '4*3', '433', '×××']) for (const chart of ['uhp', 'band']) for (const print of ['chain', 'cells']) for (const zoom of [2, 8, 14]) {
    const { strokes, G, S } = first(t, sig, chart, print, { zoom }), rows = strokes.map(({ row }) => row), byF = conesByFeature(S.sc, S.n), at = [0, 0, 0];
    strandsOf(S, print).forEach((got, f) => { for (const strand of got.strands ? got : [got]) for (const { T } of collarPlaces(S.sc, byF, f)) {
      const seen = []; for (const q of strand) { projectInto(G, apply(T, q), at); if (Math.min(at[0], at[1], SIDE - at[0], SIDE - at[1]) > 6 && at[2] > 12) seen.push([at[0], at[1]]); }
      if (!seen.length) continue;
      const place = seen[seen.length >> 1]; asked++; assert.ok(near(rows, place), `${sig}, ${print}, ${chart} at ${zoom}: a ring goes through ${place.map((v) => v.toFixed(0))}, and is not there`);
    } });
  }
  assert.ok(asked > 160, `${asked} rings are in the pictures`);
});

test('on a pane of any shape the first picture has each copy where the chart has it: the band stands upright on one that is higher than wide, as his phones\' are, and until Thu 31 Dec 2026 all that this canvas laid by its own formula lay across it', (t) => {
  for (const [W, H] of [[443, 771], [1376, 894]]) for (const [sig, charts] of [['4*3', ['band', 'disc', 'klein', 'uhp', 'log']], ['23f', ['band']]]) for (const chart of charts) for (const print of ['chain', 'pebbles', 'pinwheels']) {
    const S = on(sig), size = print === 'pinwheels' ? sizesFor(S.m, print) : null, figures = size && figuresFor(S.m, size, print), more = figures ? { collar: [], commas: { ...figures, frames: S.frames, size } } : {};
    const { fills, strokes, G } = first(t, sig, chart, figures ? 'chain' : print, { W, H, ...more, print }), rows = [...fills, ...strokes].filter(({ row }) => row.length > 1).map(({ row }) => ({ row, box: boxOf(row) })), byF = conesByFeature(S.sc, S.n), at = [0, 0, 0]; let asked = 0;
    const look = (f, lines, copies, frame) => { for (const strand of lines || []) for (const { T, p } of copies) {
      projectInto(G, p, at); if (at[2] < 20) continue;
      const places = Array.from(strand, (q) => { projectInto(G, apply(T, frame ? apply(frame, q) : q), at); return [at[0], at[1], at[2]]; }).filter(([x, y, k]) => k > 26 && Math.min(x, y, W - x, H - y) > 8);
      if (!places.length) continue;
      asked++; const far = offOf(rows, places[places.length >> 1]); assert.ok(far < 2.5, `${sig}, ${chart}, ${print} on ${W} by ${H}: a copy of the ${f}th feature is ${far < NEAR ? far.toFixed(1) : 'more than ' + NEAR} px from its place`);
    } };
    if (figures) figures.polys.forEach((polys, f) => look(f, polys, byF[f] || [], S.frames[f])); else strandsOf(S, print).forEach((got, f) => got && look(f, got.strands ? got : [got], collarPlaces(S.sc, byF, f)));
    assert.ok(asked > 3, `${sig}, ${chart}, ${print} on ${W} by ${H}: ${asked} copies`);
  }
});

const card = glsl(DOMAIN_H_FS, {});
/**
 * The stretches of a picture's bands, each beside the width that it is to have: { wide, asked, at (how far out, 0 to 1) }. asked(p, across): px, at the place p of the plane, where the plane's unit has so many px across the stretch.
 * (Of a stretch at the angle φ to the radius, in a chart with one scale along that and another across it, the two change places)
 */
function bandsOf({ strokes, G, S }, asked) {
  const out = [], inks = new Set(INKS.slice(0, S.n)), mid = [G.cx, G.cy], end = G.chart === 'band' || G.chart === 'uhp' ? SIDE / 2 : G.Rpx;
  for (const { row, width, ink } of strokes) if (inks.has(ink)) for (let i = 1; i < row.length; i++) {
    const [ax, ay] = row[i - 1], [bx, by] = row[i], x = (ax + bx) / 2, y = (ay + by) / 2, l = Math.hypot(bx - ax, by - ay), p = l > 1.5 && x > 0 && x < SIDE && y > 0 && y < SIDE ? unproject(G, x, y)?.p : null;
    if (!p) continue;
    const r = Math.hypot(x - mid[0], y - mid[1]) || 1, along = Math.abs((bx - ax) * (x - mid[0]) + (by - ay) * (y - mid[1])) / (l * r), [kr, kt] = scalesAt(G, p), across = Math.sqrt((along * kt) ** 2 + (1 - along * along) * kr * kr);
    out.push({ wide: width, asked: asked(p, across, Math.sqrt(kr * kt)), at: r / end });
  }
  return out;
}
const worst = (list) => list.reduce((far, { wide, asked }) => Math.max(far, Math.abs(Math.log(wide / asked))), 0);

test('a band that the folding painter is to have is as wide in the first picture as that one lays it, by its own lines: on Klein\'s disc twice as wide in the middle as on Poincaré\'s', (t) => {
  for (const [sig, chart, zoom] of [['433', 'klein', 1], ['433', 'klein', 2], ['433', 'disc', 1], ['2××', 'klein', 1], ['4*3', 'klein', 1], ['*642', 'klein', 1], ['×××', 'klein', 1]]) {
    const got = first(t, sig, chart, 'chain', { zoom, folds: true, ...broad(sig) }), { m } = got.S, piece = buildFluidDomain(m), { M } = picToDomMatrix(m, piece), R = resolveHypTargetRpx({ Rpx: got.G.Rpx, zoom, model: m }, piece);
    // (kb: the px of a unit in that painter's picture of one piece, at the place that this one is folded to)
    const list = bandsOf(got, (p, across) => { const kb = R / (1 + foldPoint(piece, apply(M, p)).q[2]); return (card('bandWide', 2 * RIB * kb, 11, 0.5)[0] * across) / kb; }).filter(({ at }) => at < 0.6);
    assert.ok(list.length > 100, `${sig}, ${chart} at ${zoom}: ${list.length} stretches`);
    const most = Math.max(...list.map((b) => b.wide)), want = Math.max(...list.map((b) => b.asked));
    assert.ok(Math.abs(most / want - 1) < 0.12, `${sig}, ${chart} at ${zoom}: the widest band has ${most.toFixed(1)} px, and is to have ${want.toFixed(1)}`);
    assert.ok(worst(list) < Math.log(1.2), `${sig}, ${chart} at ${zoom}: a band is ${Math.exp(worst(list)).toFixed(2)} times as wide as it is to be, or as thin`);
    // (its dark edge is a third of the band besides, in every copy: by px a small copy had half of it, and by day a dark ring stood round the disc)
    const both = new Map(); for (const { row, width } of got.strokes) both.set(row, [...(both.get(row) || []), width]);
    const wider = [...both.values()].filter((w) => w.length === 2).map(([edge, band]) => edge / band - 1); assert.ok(wider.length > 100 && Math.min(...wider) > 0.33 && Math.max(...wider) < 0.36, `${sig}, ${chart} at ${zoom}: the dark edge is ${Math.min(...wider).toFixed(2)} to ${Math.max(...wider).toFixed(2)} of the band`);
  }
});

test('near the zoom at which the strands\' painter takes over the widths go over to that one\'s, but only where the folding one lays them from its field, and that is where no mark is shown: a page opens with the marks', (t) => {
  const { G, S: { m } } = first(t, '×××', 'klein', 'chain'), collar = strandsOf(on('×××'), 'chain'), [zoom, dpr] = [1.8, 2.44], at = { G: chartGeom('klein', 443, 771, 0, zoom), zoom, dpr }, wide = (marks) => foldedBands({ o: { model: m, collar, marks, chart: 'klein' }, Rpx: at.G.Rpx, ...at });
  assert.ok(G && foldsAs({ Rpx: at.G.Rpx, ...at }, buildFluidDomain(m)).crisp, 'the folding painter has this picture');
  assert.ok(wide(false).gone > 0.2 && wide(false).gone < 1, `with no marks they are ${wide(false).gone.toFixed(2)} of the way`); assert.equal(wide(true).gone, 0, 'with the marks they are the piece\'s own');
  // (as that painter says it: domain-gl.js, mayField. On the band the marks make no difference)
  assert.match(readFileSync(new URL('../src/domain-gl.js', import.meta.url), 'utf8'), /mayField = \(opts, domain\) => domain\.kind === 'H' && \(straightRim\(opts\.chart\) \? !domain\.hasFunnel : opts\.marks === false\)/);
});

test('so are the lines at an open funnel\'s waist and beyond it: 1.6 px and 1 px in the piece\'s picture, and at twice the size on Klein\'s disc four times as many in this one', (t) => {
  for (const [sig, chart, zoom] of [['23f', 'klein', 1], ['23f', 'klein', 2], ['22f', 'klein', 2], ['23f', 'disc', 2], ['23f', 'log', 1]]) {
    const got = first(t, sig, chart, 'chain', { zoom, folds: true, collar: [] }), { m } = got.S, piece = buildFluidDomain(m), { M } = picToDomMatrix(m, piece), R = resolveHypTargetRpx({ Rpx: got.G.Rpx, zoom, model: m }, piece);
    for (const [px, strokes] of [[1.6, got.strokes.filter(({ alpha }) => alpha === 1)], [1, got.strokes.filter(({ alpha }) => alpha < 1)]]) {
      const list = bandsOf({ ...got, strokes }, (p, across) => (px * across * (1 + foldPoint(piece, apply(M, p)).q[2])) / R).filter(({ asked }) => asked > 0.5);
      assert.ok(list.length > (px > 1 ? 12 : 2) && worst(list) < Math.log(px > 1 ? 1.3 : 1.5), `${sig}, ${chart} at ${zoom}: a line of ${px} px is ${Math.exp(worst(list)).toFixed(2)} times as wide as it is to be, or as thin (${list.length} stretches)`);
    }
  }
});

test('where the strands\' painter keeps the picture a band has its px across the way that it runs, in a chart that draws one way longer than the other', (t) => {
  for (const [sig, chart] of [['oo', 'area'], ['oo', 'equi'], ['×××', 'area'], ['×××', 'soft'], ['433', 'log']]) {
    const list = bandsOf(first(t, sig, chart, 'chain', broad(sig)), (p, across) => Math.max(0.5, Math.min(11, 2 * RIB * across))).filter(({ at }) => at < 0.92), far = list.filter(({ at }) => at > 0.6);
    // (told by the mean of the two scales a band that runs out to the rim of the equal-area disc was up to twice as wide)
    assert.ok(far.length > 40 && worst(list) < Math.log(1.25), `${sig}, ${chart}: a band is ${Math.exp(worst(list)).toFixed(2)} times as wide as it is to be, or as thin (${far.length} stretches by the rim)`);
  }
});

test('a figure\'s straight side is bent as the chart bends it: the planks of a Pinwheel', (t) => {
  for (const [sig, chart, zoom] of [['433', 'uhp', 1], ['433', 'uhp', 3], ['433', 'disc', 2], ['433', 'band', 2], ['23∞', 'uhp', 3], ['2222×', 'uhp', 2]]) {
    const S = on(sig), size = sizesFor(S.m, 'pinwheels'), got = first(t, sig, chart, 'chain', { zoom, collar: [], commas: { ...figuresFor(S.m, size, 'pinwheels'), frames: S.frames, size }, print: 'pinwheels' });
    let off = 0, sides = 0;
    for (const { row, ink } of got.fills) if (typeof ink === 'string' && ink !== GROUND) for (let i = 1; i < row.length; i++) {
      const [ax, ay] = row[i - 1], [bx, by] = row[i], a = unproject(got.G, ax, ay)?.p, b = unproject(got.G, bx, by)?.p; if (!a || !b || Math.hypot(bx - ax, by - ay) < 4) continue;
      // (the middle of the straight line of the plane between the two, beside the middle of the chord)
      const w = 1 / Math.sqrt(2 + 2 * Math.cosh(dist(a, b))), [x, y] = project(got.G, a.map((v, k) => (v + b[k]) * w));
      sides++; off = Math.max(off, Math.hypot(x - (ax + bx) / 2, y - (ay + by) / 2));
    }
    assert.ok(sides > 30 && off < 0.25, `${sig}, ${chart} at ${zoom}: a side stands ${off.toFixed(2)} px off its true way (${sides} pieces)`);
  }
  // (and a large comma is led by all of its points, as the card's is: by the few that a small one needs one of 300 px stood 2 px off that)
  const S = on('433'), size = sizesFor(S.m, 'commas'), figures = figuresFor(S.m, size, 'commas'), { fills, G } = first(t, '433', 'disc', 'chain', { zoom: 4, collar: [], commas: { ...figures, frames: S.frames, size }, print: 'commas' }), rows = fills.filter(({ row }) => row.length > 100).map(({ row }) => ({ row, box: boxOf(row) })), at = [0, 0, 0]; let asked = 0, off = 0;
  for (const [f, list] of conesByFeature(S.sc, S.n).entries()) for (const poly of figures.polys[f] || []) {
    const pts = figureOutline(poly, true).at(8);
    for (const { T } of list) {
      const places = Array.from({ length: pts.length / 3 }, (_, i) => { projectInto(G, apply(T, apply(S.frames[f], [pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]])), at); return [at[0], at[1], at[2]]; });
      if (places[0][2] * size[f] > 90 && places.every(([x, y]) => Math.min(x, y, SIDE - x, SIDE - y) > 0)) for (let i = 0; i < places.length; i += 5) { asked++; off = Math.max(off, offOf(rows, places[i])); }
    }
  }
  assert.ok(asked > 100 && off < 0.3, `a large comma stands ${off.toFixed(2)} px off its true outline (${asked} places)`);
});

test('the stone up a cusp is whole: it has the ground from its rim to the cusp, also where the cusp\'s own point lies far beside the picture', (t) => {
  for (const [sig, chart] of [['23∞', 'disc'], ['23∞', 'klein'], ['23∞', 'band'], ['23∞', 'soft'], ['*23∞', 'area'], ['22*∞', 'disc'], ['22*∞', 'uhp'], ['23∞', 'uhp']]) {
    const S = on(sig), collar = strandsOf(S, 'pebbles'), got = first(t, sig, chart, 'pebbles'), rows = got.fills.filter(({ ink }) => ink !== GROUND).map(({ row }) => row), long = collar.map((got) => Math.max(0, ...(got ? Array.from(got, (s) => s.cuspE || 0) : [])));
    let asked = 0, bare = 0; const at = [0, 0, 0];
    for (const { f, X } of S.sc.ideal) for (const up of [0.05, 0.8, 2, 3.5]) for (const turn of [-2, -0.4, 0, 0.7, 3]) {
      // (a place so far up the cusp from where the strips have run together, and so many turns of it beside the one nearest the middle)
      const N = X.map((v) => (v * Math.exp(up)) / long[f]), z = N[2], [ex, ey] = [N[0] / z, N[1] / z], sh = 0.5 * (z - 1 / z), ch = 0.5 * (z + 1 / z), s = turn * Math.exp(-up), u = 0.5 * s * s;
      const p = [sh * ex - s * ey + u * N[0], sh * ey + s * ex + u * N[1], ch + u * z]; projectInto(got.G, p, at);
      const { chartId, cx, cy, Rpx } = got.G, isRound = chartId !== UHP_ID && chartId !== BAND_ID;
      if (!(at[0] > 1 && at[0] < SIDE - 1 && at[1] > 1 && at[1] < SIDE - 1) || at[2] < 6 || (isRound && Math.hypot(at[0] - cx, at[1] - cy) > Rpx - 1)) continue;
      asked++; if (!covers(rows, at)) bare++;
    }
    assert.ok(asked > 8 && !bare, `${sig}, ${chart}: ${bare} of ${asked} places up a cusp are bare`);
  }
});

test('the bands of a strip with ends stop there, in the Kagome as in the plain weave', (t) => {
  const line = (x, dx) => ({ p: [x, 0], t: [dx / Math.hypot(dx, 1), 1 / Math.hypot(dx, 1)], a: [x - dx / 2, -0.5], b: [x + dx / 2, 0.5], half: 0.05 });
  const weave = [{ color: INKS[0], over: [], lines: [line(-1, 0.6), line(1, 0.6)] }, { color: INKS[1], over: [], lines: [line(-1, -0.6), line(1, -0.6)] }];
  for (const woven of [false, true]) {
    const { fills } = first(t, '*∞∞', 'plane', 'chain', { collar: [], weave, woven, gap: 0.5, print: 'weave' }), bands = fills.filter(({ ink }) => ink === INKS[0] || ink === INKS[1]), high = Math.max(...bands.map(({ row }) => Math.max(...row.map(([, y]) => Math.abs(y - SIDE / 2)))));
    assert.ok(bands.length >= 4 && high < 0.3 * SIDE, `${woven ? 'the Kagome' : 'the plain weave'}: a band of a strip one unit high goes ${high.toFixed(0)} px from its middle line`);
  }
});

test('on the inverted plane a band grows with the chart, from px to screens, as the card has it; and what lies past the list has the print\'s own light', (t) => {
  for (const sig of ['2222', '442', '*442', '333']) {
    const zoom = 1, G = euclidChartGeom('inverted', SIDE, SIDE, { zoom, subtype: 'wallpaper' }), { fills, strokes, S } = first(t, sig, 'inverted', 'chain', { far: riemannConeRadius(G), zoom }), { x, y } = invertedAt(G);
    // (the widest thing near a corner of the pane, where a unit has four times the px that it has on the plane: how far across is a band there? Told by its filled outline, which goes out on the one side of it and back on the other)
    const outlines = fills.filter(({ row, ink }) => INKS.includes(ink) && row.length > 20), out = projectEuclidInto(G, [1, 0, 1], [0, 0, 0]);
    assert.ok(out[2] > 300 && outlines.length >= S.n, `${sig}: ${outlines.length} bands are laid by their outlines`);
    const across = outlines.map(({ row }) => { const n = row.length >> 1; let most = 0; for (let i = 0; i < n; i++) { const [ax, ay] = row[i], [bx, by] = row[row.length - 1 - i]; if (ax > 0 && ax < SIDE && ay > 0 && ay < SIDE) most = Math.max(most, Math.hypot(ax - bx, ay - by)); } return most; });
    assert.ok(Math.max(...across) > 18, `${sig}: the widest band in the pane has ${Math.max(...across).toFixed(1)} px, and 11 on the plane`);
    // (infinity: from where the last copies stand, a colour that is not the ground's)
    const mean = fills.filter(({ row }) => covers([row], [x + 1, y + 1]) && !INKS.includes(fills.ink));
    assert.ok(strokes.length > 100 && mean.some(({ ink }) => String(ink).startsWith('rgb(')), `${sig}: the middle has a light of its own (${mean.map(({ ink }) => ink).join(', ')})`);
  }
  // (that light is the mean of a small picture, whose bands are as wide by the plane as this one's, at whichever zoom it is first asked for)
  const [near, far] = [1, 8].map((zoom) => { const { made } = first(t, '2222', 'inverted', 'chain', { far: 16, zoom }); return Math.max(...made.at(-1).strokes.map(({ width }) => width)); });
  assert.ok(near > 1 && Math.abs(far / near - 1) < 0.01, `2222: the bands of the small picture have ${near.toFixed(2)} px, and ${far.toFixed(2)} where it is made at 8 times`);
  // (the line round a stone grows as it does, where it has an ink of its own as well: those of ×× have, for a side of them is a mirror image's)
  for (const sig of ['2222', '××', '*×']) { const { strokes } = first(t, sig, 'riemann', 'pebbles', { far: 6, zoom: 8 }), most = Math.max(...strokes.map(({ width }) => width)); assert.ok(most > 20, `${sig} at 8 times: the line round a stone has ${most.toFixed(1)} px at the most`); }
  // (a thin line round a cell with the plane's origin in it is two long arcs with next to nothing between them: it inks no more than that, and not all that lies on the one side of it)
  for (const sig of ['333', '2*22', '442', '*632']) for (const zoom of [1, 1.4, 3]) {
    const S = on(sig, 16), { fills } = first(t, sig, 'inverted', 'chain', { zoom, far: 16, print: 'commas', collar: Object.assign(voronoiOutlineOf(S.m, null), { outlineOnly: true }) }), rows = fills.filter(({ ink }) => typeof ink === 'string' && ink !== GROUND).map(({ row }) => row), places = Array.from({ length: 400 }, (_, i) => [((i % 20) + 0.5) * (SIDE / 20), (Math.floor(i / 20) + 0.5) * (SIDE / 20)]);
    if (zoom === 3) assert.ok(rows.some((row) => row.length > 20), `${sig}: its cells' lines are laid by their outlines`);
    const share = places.filter((at) => covers(rows, at)).length / places.length; assert.ok(share < 0.25, `${sig} at ${zoom}: ${(100 * share).toFixed(0)} % of the pane is inked by the lines round its cells`);
  }
  // (and the bands along lines are listed as far out as the points are: they ended at 9.5 units at every zoom)
  for (const zoom of [1, 8]) {
    const G = euclidChartGeom('inverted', SIDE, SIDE, { zoom, subtype: 'wallpaper' }), S = on('*×', 4), sc = scene(S.m, 9.45, { cache: false, coneR: riemannConeRadius(G) }), collar = strandsOf(S, 'chain'), end = listEnd({ o: { collar }, G, sc, byF: conesByFeature(sc, S.n) });
    assert.ok(collarPlaces(sc, conesByFeature(sc, S.n), 0).length && end > 0.95 * riemannConeRadius(G), `*× at ${zoom} times: the list of its bands ends ${end.toFixed(1)} units out, and that of the points ${riemannConeRadius(G).toFixed(1)}`);
  }
});

test('the dark edge of the Weave grows with a ball and with the projective disc as the band does, for the folding painter lays it so many px wide in its piece; but where the canvas keeps the Kagome it has them in the picture', (t) => {
  // (half a line of a wallpaper through the middle: how many px its edge has beyond the band, told across the pane's middle)
  const beyond = (chart, zoom, more) => {
    const { fills } = first(t, '442', chart, 'chain', { zoom, collar: [], weave: [{ color: INKS[0], over: [], lines: [{ p: [0, 0], t: [1, 0], half: 0.05 }] }], print: 'weave', ...more });
    const [rim, body] = fills.filter(({ row, ink }) => ink !== GROUND && row.length > 3).map(({ row }) => {
      const ys = row.flatMap(([x, y], i) => { const [u, v] = row[(i + 1) % row.length], at = SIDE / 2; return x < at !== u < at ? [y + ((v - y) * (at - x)) / (u - x)] : []; });
      return (Math.max(...ys) - Math.min(...ys)) / 2;
    });
    return rim - body;
  };
  for (const chart of ['riemann', 'proj']) {
    const one = beyond(chart, 1), eight = beyond(chart, 8);
    assert.ok(one > 0.5 && Math.abs(eight / one / 8 - 1) < 0.05, `${chart}: the edge has ${one.toFixed(2)} px, and ${eight.toFixed(2)} at 8 times`);
    const kept = beyond(chart, 8, { woven: true, gap: 0.5, print: 'kagome' }) - beyond(chart, 1, { woven: true, gap: 0.5, print: 'kagome' });
    assert.ok(kept < eight - one - 2, `${chart}: the Kagome of 442, which the canvas keeps, has its half px`);
  }
});

test('a wallpaper\'s marks and mirrors are as large in the first picture as the card has them: a zoom is a magnifying glass for them, and toward the corners of the inverted plane a mark grows with the chart', (t) => {
  // (the page opens with the marks shown. Until Thu 31 Dec 2026 a mark had 7.5 px here at every zoom, and at twice the size 15 on the card, at eight times 60)
  let asked = 0;
  for (const sig of ['2*22', '*632']) for (const chart of ['plane', 'riemann', 'proj', 'inverted']) for (const [zoom, W, H] of [[1, SIDE, SIDE], [2, SIDE, SIDE], [chart === 'plane' ? 0.7 : 8, SIDE, SIDE], [1, 443, 771]]) {
    const G = euclidChartGeom(chart, W, H, { zoom, subtype: 'wallpaper' }), far = chart === 'inverted' ? riemannConeRadius(G) : 5, { D, strokes, S } = first(t, sig, chart, 'chain', { zoom, W, H, far, marks: true, collar: [] }), most = markMost(W, H), largest = Object.values(D.marks().big).sort((a, b) => b.r - a.r)[0];
    let mark, line;
    if (chart === 'plane') { const card = strands(S, G, W, H, { cones: S.sc.cones, zoom }); mark = Math.max(...card.marks.map((row) => row[2])); line = 2 * Math.max(...card.lines.map((row) => row[3])); }
    else {
      const marks = packMarks(flatMarksOf(S.m, buildFluidDomain(S.m)), G, { cssScale: G.scaleE / zoom, groundSrgb: [0, 0, 0], groundLin: [0, 0, 0] }), share = Array.from({ length: marks.points }, (_, i) => marks.pt[4 * i + 3]), at = [0, 0, 0];
      // (how many px the plane's unit has where the canvas's largest mark lies)
      mark = largest ? Math.max(...share) * Math.max(...S.sc.cones.map(({ p }) => { projectEuclidInto(G, p, at); return Math.hypot(at[0] - largest.x, at[1] - largest.y) < 0.5 ? at[2] : 0; })) : 0; line = Math.min(marks.pen[1], marks.pen[0] * (chart === 'inverted' ? invertedAt(G).past ** 2 / invertedAt(G).k : euclidScaleAt(G, [0, 0, 1])));
    }
    const got = largest?.r || 0, wide = Math.max(...strokes.filter(({ ink }) => ink === mirrorInk(true)).map(({ width }) => width)), said = `${sig}, ${chart} at ${zoom} on ${W} by ${H}`;
    if (mark > 0) { asked++; assert.ok(Math.abs(got / mark - 1) < 0.12, `${said}: the largest mark has ${got.toFixed(1)} px, and the card's ${mark.toFixed(1)}`); }
    assert.ok(Math.abs(wide / line - 1) < 0.2, `${said}: a mirror is ${wide.toFixed(1)} px wide, and the card's ${line.toFixed(1)}`);
    assert.ok(!(mark > 0) || zoom <= 1 || chart === 'inverted' || got > 1.5 * most, `${said}: larger than at zoom 1`);
  }
  assert.ok(asked > 22, `${asked} pictures with a point in them`);
  // (the Kagome on the round charts this canvas keeps, and its marks are as they were)
  const [one, two] = [1, 2].map((zoom) => Math.max(...Object.values(first(t, '442', 'riemann', 'chain', { zoom, marks: true, collar: [], woven: true, gap: 0.5, print: 'kagome', weave: [{ color: INKS[0], over: [], lines: [{ p: [0, 0], t: [1, 0], half: 0.05 }] }] }).D.marks().big).map(({ r }) => r)));
  assert.ok(Math.abs(two / one - 1) < 0.01, `the Kagome of 442: ${one.toFixed(1)} px, and ${two.toFixed(1)} at twice the size`);
});

test('nor are its dashed lines wider than the card has them where the copies are small, and each dash and arrowhead lies where that has it: at eight times the first picture of 22× on the inverted plane was a brown net, and as it opens the projective disc had a ring of dashes by its rim', (t) => {
  const SIZES = [[1, SIDE, SIDE], [2, SIDE, SIDE], [8, SIDE, SIDE], [1, 443, 771]], INK = planeGlideInk(true), PART = 7 / 12;
  for (const sig of ['22×', '4*2']) for (const chart of ['riemann', 'proj', 'inverted']) for (const [zoom, W, H] of SIZES) {
    const G = euclidChartGeom(chart, W, H, { zoom, subtype: 'wallpaper' }), far = chart === 'inverted' ? riemannConeRadius(G) : 5, { strokes, fills, S } = first(t, sig, chart, 'chain', { zoom, W, H, far, marks: true, collar: [] }), said = `${sig}, ${chart} at ${zoom} on ${W} by ${H}`;
    const { pen: [room, pen, lap, apart], arrow } = packMarks(flatMarksOf(S.m, buildFluidDomain(S.m)), G, { cssScale: G.scaleE / zoom, groundSrgb: [0, 0, 0], groundLin: [0, 0, 0] }), unitAt = (x, y) => (x > 0 && x < W && y > 0 && y < H ? screenScaleAt('E', G, x, y, G.scaleE) : 0);
    // (the way of each line of the group, for a dash is told by how many laps along its own its ends are)
    const ways = [...S.sc.lines.filter((l) => l.cross), ...S.sc.glides], view = S.m.st.view, off = ([a, b], l) => { const n = Math.hypot(...l.t), d = [a[0] - l.p[0], a[1] - l.p[1], b[0] - l.p[0], b[1] - l.p[1]]; return Math.max(Math.abs(d[0] * l.t[1] - d[1] * l.t[0]), Math.abs(d[2] * l.t[1] - d[3] * l.t[0])) / n; };
    // (near by a line is thousands of px long: what is not in the picture, by a piece of 20 px, is not laid)
    const out = pen + 21, beyond = strokes.filter(({ ink, row }) => ink === INK && (row.every(([x]) => x < -out) || row.every(([x]) => x > W + out) || row.every(([, y]) => y < -out) || row.every(([, y]) => y > H + out))); assert.equal(beyond.length, 0, `${said}: ${beyond.length} dashes beyond the picture`);
    let dashes = 0, whole = 0, heads = 0;
    for (const { row, width, ink } of strokes) if (ink === INK) for (let i = 1; i < row.length; i++) {
      const [a, b] = [row[i - 1], row[i]], long = Math.hypot(b[0] - a[0], b[1] - a[1]), k = unitAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), due = Math.min(pen, room * k), at = [a, b].map(([x, y]) => unprojectEuclid(G, x, y)?.z); if (!(due > 0.3) || !(long > 1) || !at[0] || !at[1]) continue;
      const line = ways.reduce((best, l) => (off(at, l) < off(at, best) ? l : best)), [from, to] = at.map(([x, y]) => euclidLineCoord(view, line, x, y) / lap).sort((x, y) => x - y), fits = (much) => Math.abs(width / (much * due) - 1) < 0.2, px = long / (to - from), isWhole = px < 4.5 && fits(PART); (isWhole ? whole++ : dashes++);
      // (laps of under 3 px are a whole line, with as much ink. A line comes in stretches of 30 px and more, each with one width, and by the edge the scale changes under them)
      assert.ok(isWhole || (px > 2 && fits(1)), `${said}: a dashed line is ${width.toFixed(2)} px wide where the card's is ${due.toFixed(2)}, with a lap of ${px.toFixed(1)}`);
      // (to two px and a half, or a tenth of a lap)
      const by = Math.max(0.1, (2.5 * (to - from)) / long); if (!isWhole) assert.ok(to - Math.floor(from + by) < PART + by, `${said}: a dash goes from ${from.toFixed(2)} to ${to.toFixed(2)} laps, and the card's from a whole one on, ${PART.toFixed(2)} long`);
    }
    // (an arrowhead of the size r has 0.343 r r px; and all of a line's go at once as they crowd)
    for (const { row, ink } of fills) if (ink === INK) { const [x, y] = [0, 1].map((c) => row.reduce((sum, q) => sum + q[c] / row.length, 0)), k = unitAt(x, y), due = arrow * k * smoothstep(24, 40, apart * k); if (!(due > 0.5)) continue; heads++; const r = Math.sqrt(Math.abs(area(row)) / 0.3432); assert.ok(Math.abs(r / due - 1) < 0.1, `${said}: an arrowhead of ${r.toFixed(1)} px, and the card's ${due.toFixed(1)}`); }
    assert.ok(dashes && (whole || chart !== 'inverted') && (heads || zoom === 8), `${said}: ${dashes} dashes, ${whole} whole stretches, ${heads} arrowheads`);
  }
  // (and in a picture that this canvas keeps they are as wide everywhere, as they were)
  const { strokes } = first(t, '22×', 'riemann', 'chain', { zoom: 2, marks: true, collar: [], woven: true, gap: 0.5, print: 'kagome', weave: [{ color: INKS[0], over: [], lines: [{ p: [0, 0], t: [1, 0], half: 0.05 }] }] }), kept = strokes.filter(({ ink }) => ink === INK), most = markMost(SIDE, SIDE);
  assert.ok(kept.length); assert.deepEqual([...new Set(kept.map(({ width, dash }) => [width, dash[0] + dash[1]].map((px) => px.toFixed(3)).join()))], [[dashPen(false, most), DASH_LAP * most].map((px) => px.toFixed(3)).join()], 'the Kagome of 22×');
});

test('what is chosen is seen in the first picture as it stays: a band\'s glow has one tone however often its width steps, and a mark\'s lies over the marks that a zoom has made larger', (t) => {
  // (found by a second reader, Thu 31 Dec 2026: since a band has many widths along its way the clear glow of a chosen one lay twice wherever two met, a necklace of bright lenses; and at twice the size a chosen mark's glow lay under the mark)
  const sel = { cones: new Set([0]), cuts: new Set() }, isClear = (ink) => /^rgba/.test(ink), YELLOW = [glowInk(true), glowOver(true, GROUND)];
  for (const [sig, chart, zoom] of [['433', 'klein', 1], ['433', 'disc', 2], ['4*3', 'klein', 1], ['442', 'riemann', 1], ['442', 'riemann', 2], ['*632', 'proj', 1], ['442', 'inverted', 1], ['433', 'log', 1], ['433', 'uhp', 1]]) {
    const far = chart === 'inverted' ? 9 : 5, { strokes } = first(t, sig, chart, 'chain', { zoom, sel, far, folds: (sig === '433' || sig === '4*3') && (chart === 'klein' || chart === 'disc') }), lit = strokes.filter(({ ink }) => YELLOW.includes(ink)), widths = [...new Set(lit.map(({ width }) => +width.toFixed(3)))].sort((x, y) => x - y);
    assert.ok(widths.length > 6, `${sig}, ${chart} at ${zoom}: its glow has ${widths.length} widths`); assert.ok(lit.every(({ ink, alpha }) => !isClear(ink) && alpha === 1), `${sig}, ${chart} at ${zoom}: the glow is in clear ink`);
    // (and it goes by steps that nobody sees: half a px to either side, or two of them)
    if (chart === 'klein') { const step = Math.max(...widths.slice(1).map((w, i) => w - widths[i])); assert.ok(step < 2, `${sig}, ${chart} at ${zoom}: a step of ${step.toFixed(2)} px`); }
  }
  // (a picture that this canvas keeps has it as it was)
  assert.ok(first(t, '22∞', 'ring', 'chain', { sel }).strokes.some(({ ink }) => ink === glowInk(true)));
  let seen = 0, asOne = 0;
  for (const sig of ['442', '632', '2222']) for (const [chart, zoom] of [['plane', 1], ['plane', 2], ['plane', 0.7], ['riemann', 2], ['proj', 2], ['inverted', 1]]) {
    const { strokes, fills } = first(t, sig, chart, 'chain', { zoom, sel, marks: true, collar: [], far: chart === 'inverted' ? 9 : 5 }), size = (row) => { const [a, b, c, d] = boxOf(row); return Math.max(b - a, d - c); }, at = (row) => { const [a, b, c, d] = boxOf(row); return [(a + b) / 2, (c + d) / 2]; }, glows = strokes.filter(({ ink }) => ink === markGlowInk(true));
    for (const { row, n, width } of glows) { const [x, y] = at(row), own = size(row) + width; seen++;
      // (over the card's picture it is as large at every zoom)
      if (chart === 'plane') { if (zoom === 1) asOne = own; assert.ok(Math.abs(own - asOne) < 0.1, `${sig}, the plane at ${zoom}: a glow of ${own.toFixed(1)} px, and of ${asOne.toFixed(1)} at 1`); }
      for (const f of fills) if (f.n > n) { const [u, v] = at(f.row); assert.ok(Math.hypot(u - x, v - y) > 2 || size(f.row) < own, `${sig}, ${chart} at ${zoom}: a mark of ${size(f.row).toFixed(1)} px lies over the glow of ${own.toFixed(1)}`); } }
  }
  assert.ok(seen > 40, `${seen} glows`);
  // (a chosen line of the flat plane is the strands' there, as wide as its zoom makes the others)
  for (const zoom of [1, 2]) { const { strokes } = first(t, '*442', 'plane', 'chain', { zoom, sel: { cones: new Set(), cuts: new Set(['mirror']) }, marks: true, collar: [] }), pen = zoom * mirrorPen(false, markMost(SIDE, SIDE)), wide = strokes.filter(({ ink }) => ink === glowInk(true)).map(({ width }) => width); assert.ok(wide.length && wide.every((w) => Math.abs(w - pen - zoom * GLOW_WIDE) < 0.01), `*442 at ${zoom}: ${wide[0]}`); }
});

test('the first picture has the card\'s ground: the tiles\' own mean where a print is laid by tiles, and by the disc\'s rim the light of the copies that the list leaves out', (t) => {
  // (that has it in every chart where the surface has cusps, whose tiles grow as small there as one likes, and else in the half-plane and on the band alone)
  for (const [sig, chart, own] of [['23∞', 'disc', true], ['∞∞∞', 'klein', true], ['*23∞', 'soft', true], ['433', 'disc', false]]) {
    const [under] = first(t, sig, chart, 'quotient').fills;
    assert.equal(under.ink !== GROUND, own, `${sig}, ${chart}: the ground under the tiles is ${under.ink}`);
    assert.match(under.ink, /^#[0-9a-f]{6}$/i);
  }
  // (rimRing in numbers, beside the ground of the strands' painter by its own lines)
  for (const [sig, print] of [['433', 'chain'], ['433', 'pebbles'], ['*642', 'chain']]) {
    const S = on(sig), collar = strandsOf(S, print), edgeRgb = parseHexRgb('#0c1211'), gRgb = parseHexRgb(GROUND), G = chartGeom('disc', SIDE, SIDE, 0, 1), sceneR = 5, frame = { collar, colors: INKS, ribbon: RIB, edgeRgb, gRgb, model: S.m, isDisc: true, G, sceneR, sharpLinear: false };
    const ring = rim.rimRing(frame), told = {}, gl = { uniform4f: (u, ...v) => { told[u] = v; }, uniform2f: (u, ...v) => { told[u] = v; }, uniform3f: (u, ...v) => { told[u] = v; }, uniform1i: (u, v) => { told[u] = v; } };
    rim.tellRim(gl, { uPast: 'uPast', uFadeZ: 'uFadeZ', uByCopy: 'uByCopy', uRound: 'uRound' }, frame);
    const ground = shader(GROUND_FS), lin = rgbToLin(gRgb);
    assert.ok(ring && ring.length > 4 && ring[0][0] > 0.5 && ring.at(-1)[0] > 1 - 1e-9, `${sig}, ${print}: a ring by the rim`);
    for (const [r, rgb] of ring) {
      const z = (1 + r * r) / Math.max(1e-9, 1 - r * r), gone = 1 - ground.call('listedAt', z, told.uPast.slice(0, 3), told.uFadeZ, !!told.uByCopy), want = lin.map((g, c) => linChanToSrgb(Math.max(0, g + gone * told.uRound[c])));
      assert.ok(rgb.every((v, c) => Math.abs(v - want[c]) < 0.004), `${sig}, ${print}, ${r.toFixed(4)} of the way out: ${rgb.map((v) => v.toFixed(3))}, and the card has ${want.map((v) => v.toFixed(3))}`);
    }
    assert.ok(first(t, sig, 'disc', print).fills.some(({ ink }) => ink?.stops?.length === ring.length), `${sig}, ${print}: the canvas lays it`);
  }
});

/** How much is gone from the ground `g`, summed across a line, a channel at a time, where a stroke `W` points wide in the ink `e` lies there and one of `w` in the ink `b` over it: mixed in linear light, as the card has it; and in the screen's numbers, the two so strong (se, sb), as a canvas does. */
const COVERED = (w, u) => Array.from({ length: 17 }, (_, j) => Math.max(0, Math.min(j - 7, u + w / 2) - Math.max(j - 8, u - w / 2)));
const acrossOf = (mix) => { const sum = [0, 0, 0]; for (let i = 0; i < 8; i++) mix((i + 0.5) / 8).forEach((v, c) => { sum[c] += v / 8; }); return sum; };
const byCard = (g, e, b, W, w) => acrossOf((u) => { const C = COVERED(W, u), B = COVERED(w, u); return g.map((v, c) => C.reduce((s, x, j) => s + linChanToSrgb((1 - x) * rgbToLin(g)[c] + (x - B[j]) * rgbToLin(e)[c] + B[j] * rgbToLin(b)[c]) - v, 0)); });
const byCanvas = (g, e, b, W, w, se, sb) => acrossOf((u) => { const C = COVERED(W, u), B = COVERED(w, u); return g.map((v, c) => C.reduce((s, x, j) => { const under = v + se * x * (e[c] - v); return s + under + sb * B[j] * (b[c] - under) - v; }, 0)); });
test('by day a thin dark stroke is as pale in the first picture as the card has it, which mixes a point of the screen that a line covers in part in linear light; and a broad one as narrow', (t) => {
  const DAY = { theme: 'light', dark: false, ground: '#f3faf8', ink: '#22222a' }, asRgb = (ink) => (ink[0] === '#' ? parseHexRgb(ink) : ink.match(/[\d.]+/g).slice(0, 3).map((v) => v / 255)), g = parseHexRgb(DAY.ground);
  for (const [sig, chart, print] of [['433', 'disc', 'chain'], ['433', 'klein', 'chain'], ['433', 'disc', 'pebbles'], ['442', 'riemann', 'chain']]) {
    // (how wide each is by its own law the picture of the night says, whose strokes are laid as they are: in the same order, along the same ways)
    const [day, night] = [DAY, {}].map((look) => first(t, sig, chart, print, { ...look, folds: true }).strokes.filter(({ alpha, ink, row }) => alpha > 0 && row.length > 1 && typeof ink === 'string')), bands = new Map(); let most = 0, was = 0, thin = 0;
    assert.equal(day.length, night.length, `${sig}, ${chart}, ${print}: the same strokes by day`);
    day.forEach((one, i) => { const known = bands.get(one.row), both = { one, own: night[i] }; if (known) known.push(both); else bands.set(one.row, [both]); });
    for (const [edge, band] of bands.values()) {
      const [W, w] = [edge, band].map((it) => (it ? it.own.width * it.own.alpha : 0)), e = asRgb(edge.one.ink), b = band ? asRgb(band.one.ink) : e; if (W > 12) continue;
      const card = byCard(g, e, b, W, w), off = (sum) => Math.max(...sum.map((v, c) => Math.abs(v - card[c])));
      most = Math.max(most, off(byCanvas(g, e, b, edge.one.width, band ? band.one.width : 0, edge.one.alpha, band ? band.one.alpha : 0))); was = Math.max(was, off(byCanvas(g, e, b, edge.own.width, band ? band.own.width : 0, edge.own.alpha, band ? band.own.alpha : 0))); if (W < 1.5) thin++;
    }
    assert.ok(thin > 20 && was > 0.25 && most < 0.15, `${sig}, ${chart}, ${print}: a stroke is ${most.toFixed(2)} px of white off (${was.toFixed(2)} laid as it is by night), of ${thin} thin ones`);
  }
});

test('where the list of the copies ends the picture goes out by and by, as the strands\' painter has it; but what runs up a cusp goes on to the rim, and where the folding painter is to have the picture nothing goes out', (t) => {
  const ends = (got) => got.fills.findIndex(({ ink }) => ink?.stops && /^rgba\(/.test(ink.stops[0]) && /,0\.0000\)$/.test(ink.stops[0]) && /,1\.0000\)$/.test(ink.stops.at(-1)));
  for (const [sig, chart] of [['433', 'soft'], ['433', 'klein'], ['23∞', 'soft']]) {
    const got = first(t, sig, chart, 'pebbles'), at = ends(got);
    assert.ok(at > 0, `${sig}, ${chart}: the ground comes over the last copies`);
    const later = got.fills.slice(at + 1).filter(({ ink }) => INKS.includes(ink));
    assert.equal(later.length > 0, sig === '23∞', `${sig}, ${chart}: ${later.length} outlines are laid once more over that`);
    assert.equal(ends(first(t, sig, chart, 'pebbles', { folds: true })), -1, `${sig}, ${chart}: not where the folding painter comes`);
  }
  // (what is laid there once more is what the picture has already: each copy is worked out once. Until a second reader timed it that took the soft disc of oo twice as long as before, 45 ms in place of 24 on an Intel Mac)
  for (const [sig, print] of [['oo', 'chain'], ['23∞', 'pebbles']]) {
    const put = Path.prototype.put, count = (folds) => { let n = 0; Path.prototype.put = function (...a) { n++; return put.apply(this, a); }; try { first(t, sig, 'soft', print, { folds }); } finally { Path.prototype.put = put; } return n; }, [once, ended] = [true, false].map(count);
    assert.ok(once > 3000 && ended < 1.05 * once, `${sig}, ${print}: ${ended} places are laid, and ${once} where no list ends`);
  }
  // (two points and an open funnel have no Kagome, and what the canvas paints then it keeps: the ground and the funnel's tint, out to the rim)
  for (const chart of ['soft', 'disc', 'klein']) { const { fills } = first(t, '22f', chart, 'chain', { collar: [], weave: [], woven: true, print: 'kagome' }); assert.ok(fills.length > 1 && !fills.some(({ ink }) => ink?.stops), `22f, ${chart}: nothing is laid over a picture with no print in it`); }
});
