// chain-gl-sheets.test.js — what a frame of the Quotient, the Fan or the Pants asks of the card (src/chain-gl-sheets.js).
//
// His notes: "I'm looking at Klein Quartic in the quotient view, and it's kind of slow" (Tue 22 Dec 2026, 14:07); "the
// quotient view looks nice, but it's extremely slow; it's like 29 frames per second on my iPad" (Sat 19 Dec, 15:15).
// Until then Klein's shape was 1917 draws and 76 million corners a frame at his laptop's size, and 432 buffers made and
// thrown away in each. Counted here against a context that draws nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { chartGeom, scaleMax } from '../src/chart.js';
import { apply, mul, toOrigin } from '../src/hyp.js';
import { subtilingOf } from '../src/subtiling.js';
import { pantsOf } from '../src/pants-print.js';
import { cullHypBall } from '../src/chain-gl-insts.js';
import { createTileSheets, levelOf, meanInk } from '../src/chain-gl-sheets.js';
import { enterDeepFromChart, deepProjectInto, deepViewRadius } from '../src/hyp-deep-zoom.js';
import { radialEnds } from '../src/radial-chart.js';
import { indexAt, sheetOf, sheetLevelFor, stepAt } from '../src/tile-sheet.js';
import { lightIn, lightOut, parseHexRgb } from '../src/gl-math.js';
import { lineRoom, markMost } from '../src/marks.js';
import { createProxyMockGl } from './_gl-mock.js';

const KLEIN = 'k=ooo&p=adC.beA.cfB.def&c=3.93594624883_0.375_1_o0/3.93594624883_0.375_2_o1/3.93594624883_0.375_3_o2/3.93594624883_0.375_0/3.93594624883_0.375_0/3.93594624883_0.375_0';
const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const slide = (d) => [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];

/** A context that draws nothing and counts, and the painter's own things as chain-gl.js hands them over. */
function card() {
  const gl = createProxyMockGl(), did = { made: 0, places: [], draws: [], fade: null, lineFade: null }, u = new Proxy({}, { get: (_t, k) => k });
  let bound = null, prog = null;
  Object.assign(gl, {
    createBuffer: () => { did.made++; return { made: did.made }; },
    bindBuffer: (what, b) => { if (what === gl.ARRAY_BUFFER) bound = b; },
    bufferSubData: (_w, _o, v) => { if (bound === ctx.sheetInstVbo) did.places.push(v.length / 9); },
    useProgram: (p) => { prog = p; },
    uniform2f: (u, x, y) => { if (u === 'uFadeZ') did[prog === 'line' ? 'lineFade' : 'fade'] = [x, y]; },
    drawElementsInstanced: (_m, many, _t, from, n) => did.draws.push({ prog, many, from, n }),
  });
  const ctx = {
    gl, sheetInstVbo: { places: true }, sheetFillP: { prog: 'fill', u }, sheetLineP: { prog: 'line', u }, setChartUniforms() {},
    ribbonWmax: (poly, z) => (poly.wmax || 11) * z, bindCommaInstAttrib: (slot) => gl.bindVertexArray(slot.vao),
  };
  return { gl, ctx, did, clear: () => { did.made = 0; did.places = []; did.draws = []; } };
}

/** A frame as chain-gl.js lays it out for its layers: the view V before the model's own copies, the chart, the picture's size. */
function frameOf(m, collar, { chart = 'disc', W = 1212, H = 1082, dpr = 2, V = null, R = 6 } = {}) {
  const G = chartGeom(chart, W, H), sc = scene(m, R, { cache: false, onlyLines: true });
  const tiles = sc.tiles.map((t) => ({ ...t, Mc: V ? mul(V, t.Mc || mul(t.M, m.geo.C[t.y])) : t.Mc }));
  return {
    G, W, H, fboDpr: dpr, chartRpx: G.Rpx, sceneR: null, collar, scene: { ...sc, tiles }, model: m, useCull: true, isEuclid: false, noLines: false,
    isDisc: chart === 'disc', isUhp: chart === 'uhp', isBand: chart === 'band', isKlein: chart === 'klein', sharpLinear: true, edgeRgb: [255, 255, 255], zWmax: 1, ribbon: 0.075, most: markMost(W, H), lineRoom: lineRoom(m),
  };
}

// (his three views, a surface with a cusp, whose tiles run out to the rim, and the Pants, which have other pieces on a tile's
// back; with the most draws and the most corners a frame of theirs may take in any chart. Before, in the disc: 1917 and 76
// million, 721 and 34, 11 and 8, 11 and 152)
const CASES = [
  ['Klein\'s shape in the Quotient', () => decode(KLEIN), subtilingOf, 200, 9e6],
  ['ooooooo in the Quotient', () => makeModel('ooooooo'), subtilingOf, 220, 7e6],
  ['*842 in the Quotient', () => makeModel('*842'), subtilingOf, 12, 1.5e6],
  ['23∞ in the Quotient', () => makeModel('23i'), subtilingOf, 20, 9e6],
  ['3333 in the Pants', () => makeModel('3333'), (m) => pantsOf(m, 'own'), 60, 9e6],
];
const R = 5.6;

test('a frame writes one place for a tile that is in sight, sends them once, and draws the copies of one kind and fineness together', () => {
  for (const [name, model, print, mostDraws, mostCorners] of CASES) for (const chart of ['disc', 'uhp', 'klein', 'band']) {
    const m = model(), collar = print(m), sheets = createTileSheets(), { ctx, did } = card(), f = frameOf(m, collar, { chart, R });
    assert.equal(sheets.draw(ctx, f), true, `${name}, ${chart}`);
    // the tiles in sight, by the rule the painter's culls go by: none is left out, none is drawn twice
    const back = collar.byPar | 0, seen = f.scene.tiles.filter((t) => { if (t.y < 0) return false; const e = collar[back && t.par ? t.y + back : t.y]; return e && e.length && t.Mc && cullHypBall(f, sheetOf(e).bounds, t.Mc, 0.92, 24) >= 0; }).length;
    assert.ok(seen > 50, `${name}, ${chart}: ${seen} tiles`);
    assert.equal(sheets.last().tiles, seen, `${name}, ${chart}`);
    assert.deepEqual(did.places, [seen], `${name}, ${chart}: sent ${did.places}`);
    assert.equal(did.draws.filter((d) => d.prog === 'fill').reduce((n, d) => n + d.n, 0), seen, `${name}, ${chart}: every copy's pieces are laid once`);
    assert.ok(did.draws.length <= mostDraws, `${name}, ${chart}: ${did.draws.length} draws`);
    assert.ok(sheets.last().corners < mostCorners, `${name}, ${chart}: ${(sheets.last().corners / 1e6).toFixed(1)} million corners`);
    // (the pieces of every kind lie under every line: no neighbour's piece covers half of one)
    const first = did.draws.findIndex((d) => d.prog === 'line');
    assert.ok(first > 0 && did.draws.slice(first).every((d) => d.prog === 'line'), `${name}, ${chart}: the lines come after the pieces`);
    // (a tile may come by its place alone, without the frame at its middle: a scene that was not walked by the tiler)
    const bare = createTileSheets(), was = sheets.last();
    bare.draw(card().ctx, { ...f, scene: { tiles: f.scene.tiles.map(({ y, par, Mc }) => (y < 0 ? { y } : { y, par, M: mul(Mc, m.geo.Ci[y]) })) } });
    assert.ok(bare.last().tiles === was.tiles && Math.abs(bare.last().corners / was.corners - 1) < 0.01, `${name}, ${chart}: ${bare.last().tiles} tiles by their places, and ${was.tiles}`);
  }
});

// (the drags of Sat 19 Dec 2026 on his iPad, where these views lost a picture in three, and the same on his laptop. Before, at this size and reach: 30 draws and
// 2.80 million corners; 117 and 2.58; 129 and 1.00; 96 and 4.93)
test('a drag of the Quotient on his iPad asks the card for half the corners it asked for until 24 Dec 2026, and for few draws', () => {
  for (const [name, model, chart, mostDraws, mostCorners] of [['oo', () => makeModel('oo'), 'band', 40, 1.6e6], ['ooooooo', () => makeModel('ooooooo'), 'disc', 110, 1.8e6], ['ooooooo', () => makeModel('ooooooo'), 'klein', 50, 0.8e6], ['Klein\'s shape', () => decode(KLEIN), 'disc', 100, 3.2e6]]) {
    const m = model(), collar = subtilingOf(m), sheets = createTileSheets(), { ctx, did, clear } = card(), at = { chart, R, W: 1376, H: 894 };
    sheets.draw(ctx, frameOf(m, collar, at));
    sheets.warm(ctx);
    clear();
    for (let i = 1; i <= 4; i++) {
      did.draws = [];
      sheets.draw(ctx, frameOf(m, collar, { ...at, V: mul(turn(0.2 * i), slide(0.1 * i)) }));
      assert.ok(did.draws.length <= mostDraws && sheets.last().corners < mostCorners, `${name}, ${chart}: ${did.draws.length} draws and ${(sheets.last().corners / 1e6).toFixed(2)} million corners for ${sheets.last().tiles} tiles`);
    }
    assert.equal(did.made, 0, `${name}, ${chart}`);
  }
});

// (A few copies that want a fineness of their own are laid with those of the next finer one. Their places go there too: sent where their own group had stood they lay among
// others, and nothing here said so until 24 Dec 2026.)
test('every copy is drawn once, where it stands, with the mesh of its own kind, and with none that is coarser than it asks for', () => {
  let merged = 0;
  for (const [name, model, print] of [['642 in the Quotient', () => makeModel('642'), subtilingOf], ...CASES.slice(1)]) for (const chart of ['disc', 'band', 'klein']) {
    const m = model(), collar = print(m), sheets = createTileSheets(), { ctx } = card(), f = frameOf(m, collar, { chart, R: 5 }), back = collar.byPar | 0, groups = [], said = `${name}, ${chart}`;
    let sent = null, first = 0;
    ctx.gl.bufferSubData = (_w, _o, v) => { sent = v.slice(); }; ctx.gl.drawElementsInstanced = (_m, many, _t, from, n) => { if (from === 0) groups.push([many, first, n]); };
    ctx.bindCommaInstAttrib = (_slot, _vbo, offset) => { first = offset / 36; };
    sheets.draw(ctx, f);
    // (a frame is sent by its columns: chain-gl-insts.js, writeInstMat3)
    const at = new Map(), key = (x, y, z) => [x, y, z].map(Math.fround).join(' ');
    for (const t of f.scene.tiles) if (t.y >= 0) { const sheet = sheetOf(collar[back && t.par ? t.y + back : t.y]); if (sheet) at.set(key(t.Mc[2], t.Mc[5], t.Mc[8]), { sheet, level: levelOf(f, sheet, t.Mc), drawn: 0 }); }
    for (const [many, start, n] of groups) for (let i = start; i < start + n; i++) {
      const c = at.get(key(...sent.slice(9 * i + 6, 9 * i + 9)));
      assert.ok(c, `${said}: something is drawn where no copy stands`);
      // (in Klein's chart the pieces are their corners, for every copy)
      const l = chart === 'klein' ? 0 : c.sheet.counts.findIndex((q, k) => k >= c.level && q && q.fills === many);
      assert.ok(l >= 0 && indexAt(c.sheet, l).fills === many, `${said}: a copy that asks for level ${c.level} is drawn with ${many} numbers, no mesh of its own that is as fine`);
      c.drawn++; if (l > c.level) merged++;
    }
    for (const c of at.values()) assert.equal(c.drawn, c.level < 0 ? 0 : 1, `${said}: a copy at level ${c.level} is drawn ${c.drawn} times`);
  }
  assert.ok(merged > 300, `${merged} copies went with a finer group`);
});

test('while the picture moves nothing is made: what a view can come to need is made at rest', () => {
  for (const [name, model, print] of CASES) for (const chart of ['disc', 'klein']) {
    const m = model(), collar = print(m), sheets = createTileSheets(), { ctx, did, clear } = card();
    sheets.draw(ctx, frameOf(m, collar, { chart, R }));
    sheets.warm(ctx);
    clear();
    for (let i = 1; i <= 6; i++) sheets.draw(ctx, frameOf(m, collar, { chart, R, V: mul(turn(0.3 * i), slide(0.18 * i)) }));
    assert.equal(did.made, 0, `${name}, ${chart}: ${did.made} buffers were made under a drag`);
    assert.equal(did.places.length, 6);
    // (a zoom asks for finer ones: each is made once)
    sheets.draw(ctx, frameOf(m, collar, { chart, R, W: 4848, H: 4328 }));
    clear();
    sheets.draw(ctx, frameOf(m, collar, { chart, R, W: 4848, H: 4328 }));
    assert.equal(did.made, 0);
  }
});

test('a copy is as fine as it is large: the far ones are the corners of their pieces', () => {
  const m = makeModel('*842'), collar = subtilingOf(m), sheets = createTileSheets(), { ctx, did } = card(), f = frameOf(m, collar, { R: 6 });
  sheets.draw(ctx, f);
  const fills = did.draws.filter((d) => d.prog === 'fill'), least = Math.min(...fills.map((d) => d.many)), small = fills.filter((d) => d.many === least).reduce((n, d) => n + d.n, 0);
  assert.ok(fills.length >= 3, `${fills.length} finenesses`);
  assert.ok(small > 0.5 * sheets.last().tiles, `${small} of ${sheets.last().tiles} copies are at the coarsest`);
  // (his card of 22 Dec: 1848 corners a copy whatever its size)
  assert.ok(sheets.last().corners < 300 * sheets.last().tiles, `${(sheets.last().corners / sheets.last().tiles).toFixed(0)} corners a copy`);
});

test('in a radial view a copy is as fine as the largest scale at any of its places asks for, though that is read off a table', () => {
  const m = makeModel('ooo'), collar = subtilingOf(m);
  for (const chart of ['equi', 'log', 'area', 'soft']) {
    // (three of the four end at a rim, and what lies beyond it is not seen)
    const f = frameOf(m, collar, { chart, R: 5 }), seen = radialEnds(f.G.rk) ? Math.cosh(f.G.ra) : Infinity, px = (p) => (p[2] <= seen ? scaleMax(f.G, p) : 0);
    let many = 0, finer = 0;
    for (const t of f.scene.tiles) {
      const sheet = t.y < 0 ? null : sheetOf(collar[t.y]), level = sheet ? levelOf(f, sheet, t.Mc) : -1;
      if (level < 0) continue;
      const most = sheet.pieces.reduce((k, p) => p.rim.reduce((q, e) => [0, 0.25, 0.5, 0.75].reduce((r, u) => Math.max(r, px(apply(t.Mc, e.side.at(e.t0 + (e.t1 - e.t0) * u)))), q), k), 0), asked = sheetLevelFor(sheet, most * f.fboDpr);
      many++;
      if (level > asked) finer++;
      assert.ok(level >= asked, `${chart}: level ${level} at ${most.toFixed(1)} px to the unit, which asks for ${asked}`);
      if (chart !== 'area') assert.ok(level <= asked + 1, `${chart}: level ${level}, and ${asked} would do`);
    }
    assert.ok(many > 100 && (chart === 'area' || finer < 0.2 * many), `${chart}: ${finer} of ${many} copies are finer than they need to be`);
  }
});

test('zoomed in past 16 a copy is as fine as it is large there, a tile that runs out to the rim too', () => {
  for (const [name, model, print] of [CASES[2], CASES[3]]) for (const chart of ['disc', 'uhp', 'band', 'klein']) for (const [zoom, dir] of [[24, 1.6], [300, 1.6]]) {
    const m = model(), collar = print(m), W = 1212, H = 1082, { deep, T_enter } = enterDeepFromChart(chartGeom(chart, W, H), W, H, Math.log(zoom));
    // (the hand has gone some way before it zoomed: to a place of the plane that lies `dir` round)
    const f = frameOf(m, collar, { chart, R: 6.4, V: mul(T_enter, mul(turn(dir), mul(slide(1.1), turn(0.7 - dir)))) }), G = chartGeom(chart, W, H, 0, zoom, W, 0, 0, deep);
    const back = collar.byPar | 0, entryOf = (t) => (t.y < 0 ? null : collar[back && t.par ? t.y + back : t.y]), sheets = createTileSheets(), { ctx, did } = card();
    // (the walk goes as far as the window sees: page-scene-reach.js)
    f.scene.tiles = f.scene.tiles.filter((t) => entryOf(t) && Math.acosh(Math.max(1, t.Mc[8])) < deepViewRadius(deep, W, H) + sheetOf(entryOf(t)).bounds.maxR);
    assert.equal(sheets.draw(ctx, { ...f, G }), true);
    // (the old mesh had 1848 corners to a copy of ∗842 and eleven thousand to one of 23∞, whatever its size)
    const { corners, tiles } = sheets.last();
    assert.ok(tiles > 0 && corners < 9e6, `${name}, ${chart} at ${zoom}, ${dir}: ${(corners / 1e6).toFixed(1)} million corners for ${tiles} copies`);
    // (Klein's chart bends no line, and its pieces are their corners alone; but far inside the deep camera shows it by a disc about its own middle, and
    // until 24 Dec 2026 they were drawn from their corners there too)
    const straight = chart === 'klein' && deep.mode !== 2, finest = new Map();
    if (chart === 'klein') assert.equal(deep.mode, zoom === 24 ? 3 : 2, 'by the rim, and far inside');
    for (const t of f.scene.tiles) { const sheet = sheetOf(entryOf(t)), level = levelOf({ ...f, G }, sheet, t.Mc); if (level >= 0) finest.set(sheet, Math.max(level, finest.get(sheet) || 0)); }
    for (const [sheet, level] of finest) assert.ok(did.draws.some((d) => d.prog === 'fill' && d.many === indexAt(sheet, straight && sheet.straight ? 0 : level).fills), `${name}, ${chart} at ${zoom}: pieces of level ${level}`);
    // no chord of a copy stands off its side by more than a quarter of a pixel where it is seen
    const asked = [];
    for (const t of f.scene.tiles) {
      const T = t.Mc, sheet = sheetOf(entryOf(t)), level = levelOf({ ...f, G }, sheet, T);
      if (level < 0 || sheet.pieces.length > 12 || (asked[level] = (asked[level] || 0) + 1) > 5) continue;       // (some copies of each fineness)
      const h = stepAt(sheet, level), out = [0, 0, 0], xy = (p) => { deepProjectInto(deep, W, H, p, out); return [out[0], out[1], out[2]]; };
      for (const p of sheet.pieces) for (const e of p.rim) {
        const n = Math.max(1, Math.ceil(e.size / h));
        for (let i = 0; i < Math.min(n, 12); i++) {
          const u = (q) => e.t0 + ((e.t1 - e.t0) * q) / n, a = xy(apply(T, e.side.at(u(i)))), b = xy(apply(T, e.side.at(u(i + 1)))), c = xy(apply(T, e.side.at(u(i + 0.5)))), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (!(c[0] > 0 && c[0] < W && c[1] > 0 && c[1] < H)) continue;
          const off = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / (len || 1);
          assert.ok(off < 0.25 / 2, `${name}, ${chart} at ${zoom}, ${dir}, level ${level}: a chord stands ${off.toFixed(2)} px off`);
        }
      }
    }
  }
});

test('the pieces fade toward the end of a walked scene, and not in a window deep in a zoom: until 22 Dec 2026 it was bare ground there, with the lines on it', () => {
  const m = makeModel('*842'), collar = subtilingOf(m), W = 1212, H = 1082, { deep, T_enter } = enterDeepFromChart(chartGeom('disc', W, H), W, H, Math.log(40)), sheets = createTileSheets(), { ctx, did } = card();
  const f = frameOf(m, collar, { V: mul(T_enter, slide(1.1)) });
  sheets.draw(ctx, { ...f, sceneR: 6 });
  assert.ok(did.fade[1] > did.fade[0] && did.fade[0] > 100, `${did.fade}`);
  // (a list of tiles ends in whole lines, and one of stars in lines that go out over the way it goes on: stars-kept.js, past)
  assert.deepEqual(did.lineFade, [0, 0]);
  sheets.draw(ctx, { ...f, sceneR: 6, scene: { tiles: Object.assign([...f.scene.tiles], { end: 5, past: 0.5 }) } });
  assert.deepEqual(did.lineFade, [Math.cosh(5), Math.cosh(5.5)]);
  did.fade = null;
  sheets.draw(ctx, { ...f, sceneR: 6, G: chartGeom('disc', W, H, 0, 40, W, 0, 0, deep) });
  assert.deepEqual(did.fade, [0, 0]);
});

test('a copy that has a corner on the very middle of a round picture is drawn, however its height there is rounded: on ∗222222 in the log-radial view a white piece stood until a hand moved the picture (24 Dec 2026)', () => {
  for (const [sig, chart] of [['*842', 'log'], ['642', 'equi'], ['23i', 'soft'], ['3333', 'area'], ['237', 'disc'], ['642', 'klein']]) {
    const m = makeModel(sig), collar = subtilingOf(m), f = frameOf(m, collar, { chart }), sheet = sheetOf(collar[0]), { x, y, z, n } = sheet.hull;
    for (let k = 0; k < n; k++) {
      // (the middle lies a billionth beyond the corner, off the tile)
      const T0 = toOrigin([x[k], y[k], z[k]]), [u, v] = apply(T0, [0, 0, 1]), a = Math.atan2(v, u), T = mul(mul(turn(a), mul(slide(1e-9), turn(-a))), T0), low = T.map((w, i) => (i < 6 ? w : w * (1 - 4e-12)));
      assert.ok(levelOf(f, sheet, T) >= 0 && levelOf(f, sheet, low) === levelOf(f, sheet, T), `${sig}, ${chart}, corner ${k}: level ${levelOf(f, sheet, low)}, and ${levelOf(f, sheet, T)}`);
    }
  }
});

test('the band\'s picture and the half-plane\'s lie on the print\'s own colour, whatever list the tiles come from, and go out into it along the edge: until 24 Dec 2026 it was the page\'s ground there, black by night, white by day', () => {
  const W = 1376, H = 894, seen = (sig, chart, more = {}) => {
    const m = makeModel(sig), { ctx, did } = card(), sheets = createTileSheets(), f = { ...frameOf(m, subtilingOf(m), { chart, W, H, R: 3 }), sceneR: 3, edgeRgb: parseHexRgb('#17212b'), noLines: true, ...more };
    const under = sheets.ground(ctx, f);
    sheets.draw(ctx, f);
    return { under, fade: did.fade };
  };
  for (const chart of ['band', 'uhp']) for (const sig of ['642', '3333', '23i', '*642']) {
    const { under, fade } = seen(sig, chart);
    assert.ok(under && under.every((v) => v > 0 && v < 1), `${sig}, ${chart}: ${under}`);
    assert.ok(fade[0] > 1 && fade[1] > fade[0] && fade[1] < 1.5, `${sig}, ${chart}: the pieces go out between ${fade}`);
  }
  // (with the group's mirrors over it the edge has their ink in it, as close as they lie there: a quarter of the plane is under them, marks.js, lineRoom. Until Mon 28 Dec 2026 they were as wide there as in the middle, and the edge was all but wholly their gray, over 0.5)
  const grey = (more) => { const [r, g, b] = seen('*642', 'band', more).under, v = lightOut(0.2126 * r + 0.7152 * g + 0.0722 * b); return v; }, ink = 'rgba(150,160,168,0.62)';
  assert.ok(grey({ drawLines: true, segs: [[]], mirrorInk: ink }) > 0.32 && grey({ drawLines: true, segs: [], mirrorInk: ink }) < 0.3, `${grey({ drawLines: true, segs: [[]], mirrorInk: ink })} and ${grey({})}`);
  // (a round picture has its end elsewhere, an open end parts the tiles to show the ground, and the plane is none of this)
  for (const [sig, chart, more] of [['642', 'disc'], ['642', 'klein'], ['222f', 'band'], ['222f', 'uhp'], ['642', 'band', { isEuclid: true, isBand: false }]]) {
    const { under, fade } = seen(sig, chart, more);
    assert.equal(under, null, `${sig}, ${chart}`);
    assert.ok(!fade || !(fade[0] > 0 && fade[0] < 2), `${sig}, ${chart}: ${fade}`);
  }
});

test('the colour of pieces too small to be told apart is the mean of their light, and of the lines over them', () => {
  const light = (rgb) => rgb.map(lightIn), as = { ribbon: 0.075, zWmax: 1, edgeRgb: [0, 0, 0] }, wmax = (p, z) => (p.wmax || 11) * z, near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  for (const [sig, print] of [['642', subtilingOf], ['3333', subtilingOf], ['2223', (m) => pantsOf(m, 'own')]]) {
    const sheets = Array.from(print(makeModel(sig)), sheetOf), pieces = sheets.flatMap((s) => s.pieces.map((p) => ({ ...p, inks: s.inks }))), area = pieces.reduce((a, p) => a + p.area, 0), sum = [0, 0, 0];
    for (const p of pieces) for (const i of [p.ink, p.flip]) light(parseHexRgb(p.inks[i].hex)).forEach((v, c) => { sum[c] += (v * p.area) / 2 / area; });
    const bare = meanInk(sheets.map((s) => ({ ...s, lines: [] })), 2, as, wmax), at = (kPx) => meanInk(sheets, kPx, as, wmax), y = (rgb) => { const [r, g, b] = light(rgb); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    assert.ok(near(bare, sum.map(lightOut)), `${sig}: the pieces alone`);
    // (a line is as wide as it was and a piece half as wide: the smaller, the darker, until the lines go out)
    assert.ok(y(at(1.3)) < y(at(2)) && y(at(2)) < y(at(8)) && y(at(8)) < y(bare), `${sig}: ${[1.3, 2, 8].map((k) => y(at(k)).toFixed(3))}, and ${y(bare).toFixed(3)}`);
    assert.ok(near(at(1), bare), `${sig}: there are no lines where a unit has one pixel`);
  }
});

test('a layer that is not laid by tiles, one with a strand that is no part of a sheet, the plane, and a card without the programs are left to the painter there was', () => {
  const m = makeModel('*842'), collar = subtilingOf(m), { ctx } = card(), sheets = createTileSheets(), f = frameOf(m, collar);
  assert.equal(sheets.lays(ctx, collar), true);
  assert.equal(sheets.draw(ctx, { ...f, isEuclid: true }), false);
  assert.equal(sheets.draw(ctx, { ...f, collar: Object.assign([...collar], { byTile: false }) }), false);
  assert.equal(sheets.draw({ ...ctx, sheetFillP: null }, f), false);
  const other = Object.assign([Object.assign([Object.assign([[0, 0, 1], [0.1, 0, Math.hypot(1, 0.1)]], { look: 'fill', color: '#123456' })], { strands: true })], { byTile: true });
  assert.equal(sheets.lays(ctx, other), false);
  assert.equal(sheets.draw(ctx, { ...f, collar: other }), false);
  // what was on the card is forgotten with it (webglcontextlost), and the next frame lays everything again
  sheets.draw(ctx, f);
  const next = card();
  sheets.forget();
  assert.equal(sheets.draw(next.ctx, f), true);
  assert.ok(next.did.made > 0);
});
