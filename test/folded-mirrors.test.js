// The mirrors' lines as the folding painter's shader draws them on the disc and on Klein's chart (src/domain-gl-shaders.js, DOMAIN_H_FS), where they are in no atlas (src/domain-gl.js, marksOf): the shader's own text run
// at pixels, by the walls of a surface's piece. On a surface with a mirror up a cusp it draws them at every zoom, as the atlas would have them but none much wider than the pen; the others once they have gone over.
// And the lines at the funnels' waists, which it lays over the bands where those come from a field of distances and would hide the atlas's own; and the thin lines of a print of figures, where it lays them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shader } from './_glsl-card.js';
import { glsl } from './_glsl-lines.js';
import { fadeZ } from '../src/chain-gl-insts.js';
import { listedOf } from '../src/chain-gl-rim.js';
import { chartGeom, project } from '../src/chart.js';
import { computeHypBakeZoom, packDomainWalls, SWOLLEN } from '../src/domain-bake.js';
import { discCell, packCuffs } from '../src/domain-cell.js';
import { LINE_FIELD_FS } from '../src/chain-gl-shaders.js';
import { BAND_FIELD_SIZE, DOMAIN_H_FS, DOMAIN_MAX_WALLS } from '../src/domain-gl-shaders.js';
import { buildFluidDomain, foldPoint, picToDomMatrix } from '../src/fluid-domain.js';
import { toColMajor3 } from '../src/gl-math.js';
import { apply, inv, mcross, mdot, mul, rot, tx, unitPt } from '../src/hyp.js';
import { crowdedAt, lineRoom, markMost, mirrorPen, screenScaleAt } from '../src/marks.js';
import { cuspDepth, makeModel, parseSignature, settle, shift } from '../src/model.js';
import { scene } from '../src/pattern.js';

const W = 700, H = 700, dpr = 2, INK = 0.62, MOST = markMost(W, H), PEN = mirrorPen(false, MOST);

/** The surface with its picture's middle so many units deep in the nearest cusp, a little to the side of a mirror, and that cusp's corner straight up. */
function inCusp(sig, depth) {
  const m = makeModel(parseSignature(sig)), nearest = () => scene(m, 3, { cache: false }).tips.map((c) => c.X).sort((a, b) => a[2] - b[2])[0], X = nearest(), turn = Math.atan2(X[1], X[0]), aside = rot(turn - Math.PI / 2);
  shift(m, mul(rot(turn), mul(tx(-depth - Math.log(X[2])), rot(-turn)))); shift(m, mul(aside, mul(tx(0.06), inv(aside)))); const Y = nearest(); shift(m, rot(Math.PI / 2 - Math.atan2(Y[1], Y[0]))); settle(m);
  assert.ok(Math.abs(cuspDepth(m) - depth) < 0.02, `${sig}: ${cuspDepth(m)} deep`); return m;
}
/** The shader over that picture, on a black ground: how strong a white ink of INK comes out at a place, css px. gone: how far the marks have gone over; steps: how many times a pixel may be folded; room: how wide a line is at the most on the surface (marks.js, lineRoom), or as wide as the pen everywhere. */
function inked(m, { chart = 'disc', zoom = 1, gone = 0, lays = 0, steps = 56, room = 1e6, more = {}, text = DOMAIN_H_FS } = {}) {
  const G = chartGeom(chart, W, H, 0, zoom), dom = buildFluidDomain(m), { buf, wallCount, inradiusCosh } = packDomainWalls(dom), P = new Float32Array(9); toColMajor3(picToDomMatrix(m, dom).M, P);
  const row = (k) => Array.from({ length: DOMAIN_MAX_WALLS }, (_, i) => Array.from(buf.subarray(4 * (k * DOMAIN_MAX_WALLS + i), 4 * (k * DOMAIN_MAX_WALLS + i) + 4))), black = () => [0, 0, 0, 1];
  const told = {
    uWallW: row(0), uWallInv0: row(1), uWallInv1: row(2), uWallInv2: row(3), uWallCount: wallCount, uInradiusCosh: inradiusCosh, uMaxFoldSteps: steps, uPicToDom: Array.from(P), uDeepAxis: [0, 1, 0, 0], uDeepRim: [0, 0, 0, 0],
    uChart: G.chartId, uUhp: [0, 1, 1, 0], uCenter: [G.cx, G.cy], uRpx: G.Rpx, uDpr: dpr, uSize: [W, H], uInvPxScale: [1 / dpr, 1 / dpr], uOpaqueRim: 0, uBakeTex: black, uBakeSize: 2048, uBakeZoom: 1, uBakeLinear: 1, uDstLinear: 1, uGroundLin: [0, 0, 0], uGroundSrgb: [0, 0, 0],
    uColorSym: 0, uColorPerm0: [0, 1, 2], uDark: 1, uBands: 0, uLines: 0, uCuffs: 0, uBandLaw: [0, 0, 1, 1], uMarked: 0, uMarkedTex: black, uPrintMean: [0, 0, 0, 0], uPast: [1, 0, 1, 0], uGoes: 0, uMirror: [1, 1, 1, INK], uMirrorInk: [1, 1, 1, INK], uMirrorPen: [PEN, lays, G.Rpx / zoom, gone], uMirrorLaw: [PEN / 2, crowdedAt(MOST).lo, room], uFadeZ: [0, 0], gl_FragCoord: [0, 0, 0, 1], ...more,
  }, run = glsl(text, told), srgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  const at = (x, y) => { told.gl_FragCoord = [x * dpr, (H - y) * dpr, 0, 1]; const got = run('main'); return !got ? 0 : gone > 0.5 ? srgb(got.o[0]) : got.o[0]; };
  // (how many times as large as in its piece the picture shows the place p of the plane, whichever copy it lies in)
  const M = picToDomMatrix(m, dom).M, larger = (p) => { const q = foldPoint(dom, apply(M, p)).q; return ((chart === 'klein' ? 2 : 1) * zoom * (1 + q[2])) / (1 + p[2]); };
  return { G, at, larger, told, gone };
}
/** Where the surface's mirrors cross the picture's row y: { x, p: the place of the plane, lean: how much longer than across it the row goes over a line, up: it runs up a cusp }, from left to right. */
function crossings(m, G, y, far = 4.6) {
  const out = [], at = (p) => { const [x, h] = project(G, p); return [x, h]; };
  for (const [a, b, , tips] of scene(m, far, { cache: false }).segs) {
    const n = mcross(a, b), l = Math.sqrt(mdot(n, n)), k = n.map((v) => v / l), h = Math.hypot(k[0], k[1]), pt = (s) => { const c = Math.cosh(s) / h, t = Math.sinh(s) / h; return [k[2] * k[0] * c + k[1] * t, k[2] * k[1] * c - k[0] * t, h * h * c]; }, along = (p) => Math.asinh((k[1] * p[0] - k[0] * p[1]) / h);
    let s0 = Math.max(-9, Math.min(along(a), along(b))), s1 = Math.min(9, Math.max(along(a), along(b))); const N = 24;
    for (let i = 0; i < N; i++) { let u = s0 + ((s1 - s0) * i) / N, v = s0 + ((s1 - s0) * (i + 1)) / N; if ((at(pt(u))[1] - y) * (at(pt(v))[1] - y) > 0) continue; for (let j = 0; j < 40; j++) { const w = (u + v) / 2; if ((at(pt(u))[1] - y) * (at(pt(w))[1] - y) <= 0) v = w; else u = w; } const p = pt(u), [x] = at(p), [x2, y2] = at(pt(u + 1e-4)), dx = x2 - x, dy = y2 - y; if (x > 4 && x < W - 4) out.push({ x, p, lean: Math.hypot(dx, dy) / Math.max(1e-12, Math.abs(dy)), up: !!tips }); }
  }
  return out.sort((a, b) => a.x - b.x).filter((c, i, l) => !i || c.x - l[i - 1].x > 1e-4);
}
/** The lines that stand by themselves in that row, `clear` px and more from the next, farther than where they begin to go out for it: how wide each comes out, css px across it, by all of its ink. */
function widths(m, look, y, clear = SWOLLEN * crowdedAt(MOST).hi) {
  const all = crossings(m, look.G, y), out = [], reach = (o) => (0.5 * SWOLLEN * PEN + 1 / dpr) * Math.min(40, o.lean);
  for (const [i, c] of all.entries()) {
    // (as the atlas has them they go out by how far apart they stand in it, where a copy that is larger here has them nearer)
    const near = clear * (look.gone ? 1 : Math.max(1, look.larger(c.p))), beside = [all[i - 1], all[i + 1]].filter(Boolean), apart = Math.min(99, ...beside.map((o) => Math.abs(o.x - c.x))), half = Math.min(9, apart / 2, ...beside.map((o) => Math.abs(o.x - c.x) - reach(o))); if (apart < near || half < reach(c) || c.lean > 1.6 || Math.hypot(c.x - look.G.cx, y - look.G.cy) > 0.87 * look.G.Rpx) continue;
    let sum = 0; for (let k = Math.ceil((c.x - half) * dpr); k < (c.x + half) * dpr; k++) sum += look.at((k + 0.5) / dpr, y) / dpr;
    out.push({ ...c, wide: sum / (INK * c.lean), larger: look.larger(c.p) });
  }
  return out;
}

test('beside a cusp a mirror comes out as wide as the atlas would have it, but by a fifth wider than the pen at the most, however deep the picture stands in it: each by its own place', () => {
  let lines = 0, held = 0, thin = 0, others = 0;
  // (zoomed in, as the page has it a little before the marks go over, the lines that run up no cusp are larger than their piece too)
  for (const [sig, depth, zoom] of [['*23∞', 0.1, 1], ['*23∞', 1, 1], ['*23∞', 1.9, 1], ['*∞∞∞', 1.4, 1], ['22*∞', 1.2, 1], ['*23∞', 0.05, 1.7]]) {
    const m = inCusp(sig, depth), look = inked(m, { zoom, lays: sig === '*∞∞∞' ? 1 : 0 });
    for (const y of zoom > 1 ? [170.25, 250.25, 352.25, 430.25, 520.25, 600.25] : [352.25, 520.25]) for (const l of widths(m, look, y)) {
      const want = PEN * Math.min(SWOLLEN, l.larger); lines++; if (l.larger > SWOLLEN) { held++; if (!l.up) others++; } if (l.larger < 0.9) thin++;
      assert.ok(Math.abs(l.wide - want) < 0.07 * want + 0.035, `${sig}, ${depth} deep, at ${l.x.toFixed(1)}, ${y}: ${l.wide.toFixed(2)} px wide, where the copy is ${l.larger.toFixed(2)} times as large as its piece and the pen ${PEN}`);
    }
  }
  assert.ok(lines > 60 && held > 15 && others > 3 && thin > 10, `${lines} lines, ${held} of them held to the pen, ${others} of those up no cusp, and ${thin} thinner than that`);
});

test('once they have gone over the mirrors are as wide as the pen wherever they stand, on the disc and on Klein\'s chart, and go out up the cusp', () => {
  let lines = 0;
  for (const [sig, chart, zoom] of [['*23∞', 'disc', 1], ['*23∞', 'klein', 1], ['*∞∞∞', 'disc', 2.2], ['22*∞', 'klein', 1.3]]) {
    const m = inCusp(sig, 1.1), look = inked(m, { chart, zoom, gone: 1 });
    // (of a row that has the pattern's unit 14 px wide and more, and the lines past where they begin to go out up the cusp)
    for (const y of [352.25, 480.25]) for (const l of widths(m, look, y)) { if (project(look.G, l.p)[2] < 28) continue; lines++; assert.ok(Math.abs(l.wide / PEN - 1) < 0.08, `${sig}, ${chart} at ${zoom} times, at ${l.x.toFixed(1)}, ${y}: ${l.wide.toFixed(2)} px wide, the pen ${PEN}`); }
    // (the corner at infinity is right over the middle: up to it the lines close in, and where they are a px apart none is left)
    const { G } = look, tip = chart === 'klein' ? null : G.cy - G.Rpx, light = (d) => { let s = 0; for (let x = -3; x < 3; x += 0.25) s += look.at(G.cx + 0.06 * G.Rpx * (d / G.Rpx) + x, tip + d) / 24; return s; };
    if (tip !== null && tip > 0) assert.ok(light(0.02 * G.Rpx) < 0.01 && light(0.62 * G.Rpx) > 0.05, `${sig}: ${light(0.02 * G.Rpx)} of the ink by the tip, ${light(0.62 * G.Rpx)} far down`);
  }
  assert.ok(lines > 40, `${lines} lines`);
});

// (his note of Thu 17 Dec 2026: "as everything around it shrinks, the generator size should also shrink")
test('and none is wider than so much of a copy: toward the rim they are as narrow as the other painters have them', () => {
  let narrow = 0, whole = 0;
  for (const [m, chart, zoom] of [[makeModel(parseSignature('*237')), 'disc', 1.4], [makeModel(parseSignature('*642')), 'klein', 1], [inCusp('*23∞', 1.1), 'disc', 1], [makeModel(parseSignature('*2223')), 'klein', 1.3]]) {
    const room = lineRoom(m), { G, at } = inked(m, { chart, zoom, gone: 1, room }), lines = scene(m, 4.4, { cache: false }).segs.map(([a, b, , tips]) => { const n = mcross(a, b), l = Math.sqrt(mdot(n, n)); return { a, b, n: n.map((v) => v / l), up: !!tips }; });
    // (each stretch of a mirror in its middle, where no other one is near)
    for (const { a, b, n, up } of lines) {
      const p = unitPt([0, 1, 2].map((i) => a[i] + b[i])), [x, y] = project(G, p), k = screenScaleAt('H', G, x, y), want = Math.min(PEN, room * k); if (!(x > 12 && y > 12 && x < W - 12 && y < H - 12 && k > 12) || up) continue;
      if (lines.some((o) => { const c = Math.abs(mdot(n, o.n)); return Math.abs(c - 1) > 1e-6 && Math.asinh(Math.abs(mdot(p, o.n))) * k < 9; })) continue;
      // (straight across it on the screen, by the way along it: Klein's chart keeps no angle)
      const [x2, y2] = project(G, unitPt(p.map((v, i) => v + 1e-4 * (b[i] - a[i])))), l = Math.hypot(x2 - x, y2 - y); let wide = 0; for (let s = -4; s < 4; s += 0.125) wide += (0.125 * at(x - (s * (y2 - y)) / l, y + (s * (x2 - x)) / l)) / INK;
      if (want < 0.95 * PEN) narrow++; else whole++;
      assert.ok(Math.abs(wide - want) < 0.09 * want + 0.05, `${chart} at ${zoom} times, at ${x.toFixed(1)}, ${y.toFixed(1)}: ${wide.toFixed(2)} px wide for ${want.toFixed(2)}, the unit ${k.toFixed(0)} px`);
    }
  }
  assert.ok(narrow > 12 && whole > 25, `${narrow} narrower than the pen, ${whole} as wide`);
});

// (Most of the picture lies in the arms of the cusps, and only by their tips do the lines come close: elsewhere the shader spares itself the rest)
test('that the lines up a cusp are one grating is worked out where they come close alone, and changes no ink', () => {
  const whole = DOMAIN_H_FS.replace(/if \(uChart == 2 \|\| near < -1\.0 \|\| apart < [^{]*\{/, 'if (true) {'); let inky = 0; assert.notEqual(whole, DOMAIN_H_FS);
  for (const [sig, depth, zoom, gone] of [['*23∞', 1.1, 1, 0], ['*23∞', 1.9, 1.25, 0.5], ['*∞∞∞', 1.6, 1.3, 1], ['22*∞', 0.6, 1, 0]]) {
    const m = inCusp(sig, depth), a = inked(m, { zoom, gone, lays: 1 }), b = inked(m, { zoom, gone, lays: 1, text: whole });   // (laid twice, each way)
    for (let y = 9.25; y < H; y += 47) for (let x = 7.25; x < W; x += 17) { const v = a.at(x, y), w = b.at(x, y); if (w > 0.05) inky++; assert.ok(Math.abs(v - w) < 0.02, `${sig}, ${depth} deep at ${zoom} times, at ${x}, ${y}: ${v.toFixed(3)} of the ink, ${w.toFixed(3)} where it is worked out everywhere`); }
  }
  assert.ok(inky > 150, `${inky} places with ink`);
});

// (By fixed px of a unit they went out sooner than the other painter's lines: where that took the picture over, a sixth of the light changed by day in the crowded strip between two cusps, in one picture)
test('toward the rim they go out where the other painter\'s lines do, by how far the page\'s list goes', () => {
  const m = inCusp('*23∞', 0.4); let places = 0;
  for (const chart of ['disc', 'klein']) {
    const fade = chart === 'klein' ? [3.5, 8] : [30, 70], whole = inked(m, { chart, gone: 1 }), some = inked(m, { chart, gone: 1, more: { uFadeZ: fade } }), { G } = whole;
    for (const y of [352.25, 430.25, 500.25]) for (const c of crossings(m, G, y, 5)) {
      const z = c.p[2], a = whole.at(c.x, y), b = some.at(c.x, y), t = Math.min(1, Math.max(0, (z - fade[0]) / (fade[1] - fade[0]))), want = 1 - t * t * (3 - 2 * t); if (!(a > 0.1) || G.Rpx - Math.hypot(c.x - G.cx, y - G.cy) < 2) continue; if (t > 0.05) places++;
      assert.ok(Math.abs(b - want * a) < 0.05, `${chart}, ${z.toFixed(0)} high, at ${c.x.toFixed(1)}, ${y}: ${b.toFixed(3)} of the ink, where all of it is ${a.toFixed(3)} and ${want.toFixed(2)} of that is wanted`);
    }
  }
  assert.ok(places > 12, `${places} places on the way out`);
});

test('while the marks go over the picture is the atlas that has them and the one without, by turns of so much', () => {
  const m = makeModel(parseSignature('*642')), grey = (v) => () => [v, v, v, 1];
  for (const share of [0, 0.35, 1]) { const { at } = inked(m, { more: { uMirror: [0, 0, 0, 0], uMirrorPen: [0, 0, 1, 1], uBakeTex: grey(0.2), uMarkedTex: grey(0.8), uMarked: share } }); assert.ok(Math.abs(at(W / 2 + 40.25, H / 2 - 30.25) - (0.2 + 0.6 * share)) < 1e-6, `${share}: ${at(W / 2 + 40.25, H / 2 - 30.25)}`); }
});

// (The other painter lays a mirror that runs up a cusp once for each of the two copies that share it: src/marks-kept.js, holdSpecial.)
test('a mirror up a cusp is laid twice where the surface is one side of a mirror, as the other painter lays it, and the others once', () => {
  const m = inCusp('*23∞', 0.9), once = inked(m, { gone: 1 }), twice = inked(m, { gone: 1, lays: 1 }), seen = { up: 0, other: 0 };
  for (const y of [352.25, 470.25, 540.25]) for (const [i, c, all] of ((l) => l.map((c, i) => [i, c, l]))(crossings(m, once.G, y))) {
    if (project(once.G, c.p)[2] < 50 || all.some((o, j) => j !== i && Math.abs(o.x - c.x) < 7)) continue; const [a, b] = [once, twice].map((l) => l.at(c.x, y)); seen[c.up ? 'up' : 'other']++;
    assert.ok(Math.abs(a - INK) < 0.03 && Math.abs(b - (c.up ? 1 - (1 - INK) ** 2 : INK)) < 0.03, `${c.up ? 'up the cusp' : 'another'} at ${c.x.toFixed(1)}, ${y}: ${a.toFixed(3)} and ${b.toFixed(3)}`);
  }
  assert.ok(seen.up > 6 && seen.other > 3, JSON.stringify(seen));
});

// (The rims of the Pebbles came from the atlas: as wide as the cell has them in its middle, thinner in every copy farther out, and in the middle of Klein's chart twice as wide. In the picture in which the other painter took over all of
// them changed at once, by 1 to 7 px, until Sun 27 Dec 2026.)
test('the thin lines of a print of figures, where the shader lays them, are first as wide as the atlas has them and at last as the other painter does, by the way across them on Klein\'s chart too', () => {
  const sh = shader(DOMAIN_H_FS), RIB2 = 0.028, MOST = 1.5, d = [Math.cos(0.7), Math.sin(0.7)], n = [-d[1], d[0]], clamp = (v, a, b) => Math.max(a, Math.min(b, v)), seen = { disc: 0, klein: 0 };
  // (one line in the piece, a diameter of the atlas's disc: the place so far along it and so far off, and the way to it from a place of the atlas with its own way, whose y goes down)
  const place = (s, off) => [0, 1].map((i) => Math.cosh(off) * Math.sinh(s) * d[i] + Math.sinh(off) * n[i]).concat(Math.cosh(off) * Math.cosh(s));
  const uLineWay = (at, _lod, isPlace) => { const [u, v] = isPlace ? at.map((i) => (i + 0.5) / BAND_FIELD_SIZE) : at, a = (2 * u - 1) * n[0] + (2 * v - 1) * n[1]; return [-a * n[0], a * n[1], d[0], -d[1]]; };
  for (const [sig, chart, zoom] of [['3333', 'disc', 1.8], ['*642', 'disc', 3.6], ['3333', 'klein', 1.1], ['*642', 'klein', 1.3]]) for (const law of [0.004, 0.5, 1]) {
    const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m), M = picToDomMatrix(m, dom).M, R1 = chartGeom(chart, W, H, 0, 1).Rpx, room = Math.acosh(packDomainWalls(dom).inradiusCosh);
    const { G, told } = inked(m, { chart, zoom, more: { uMirror: [0, 0, 0, 0], uLines: 2, uLineWay, uLineInk: () => [1, 1, 1, 1], uLineLaw: [RIB2, MOST * zoom], uBandLaw: [law, 1, zoom, R1] } });
    sh.set({ ...told, uPicToDom: [0, 1, 2].map((c) => told.uPicToDom.slice(3 * c, 3 * c + 3)) });
    const at = (x, y) => sh.run({ gl_FragCoord: [x * dpr, (H - y) * dpr, 0, 1] })?.o[0] ?? 0, copies = new Map();
    // (the copies that stand about the picture, each by the place of its middle)
    for (let y = 40; y < H; y += 62) for (let x = 40; x < W; x += 62) {
      const u = (x - G.cx) / G.Rpx, v = (G.cy - y) / G.Rpx, r2 = u * u + v * v; if (r2 > 0.9) continue;
      const p = chart === 'klein' ? [u, v, 1].map((w) => w / Math.sqrt(1 - r2)) : [2 * u, 2 * v, 1 + r2].map((w) => w / (1 - r2)), T = inv(mul(foldPoint(dom, apply(M, p)).M, M)); copies.set(apply(T, [0, 0, 1]).map((w) => w.toFixed(3)).join(), T);
    }
    for (const T of copies.values()) {
      const to = (s, off) => project(G, apply(T, place(s, off))), [x, y, k0] = to(0.02, 0), [x1, y1] = to(0.021, 0), l = Math.hypot(x1 - x, y1 - y), nx = (y1 - y) / l, ny = (x - x1) / l; if (!(x > 14 && y > 14 && x < W - 14 && y < H - 14 && k0 > 30)) continue;
      const [x2, y2] = to(0.02, 1e-3), k = 1000 * Math.abs((x2 - x) * nx + (y2 - y) * ny), kA = R1 / (1 + Math.cosh(0.02)), w0 = RIB2 * k;
      // (either painter's is no thinner than it can be seen: under that it pales)
      const as = clamp(RIB2 * kA, 0.8, MOST) * (k / kA) * (1 - law) + clamp(w0, 0.8, MOST * zoom) * law, want = as * (1 - law + law * Math.min(1, Math.max(0.2, w0) / 0.8)), half = Math.ceil(as / 2 + 2); if (!(room * k0 > half + 1)) continue;   // (a copy with room for it: beside it lies the next one's)
      let wide = 0; for (let t = -half; t < half; t += 0.125) wide += at(x + t * nx, y + t * ny) * 0.125;
      seen[chart]++; assert.ok(Math.abs(wide - want) < 0.06 * want + 0.06, `${sig} on ${chart} at ${zoom} times, ${law} of the way: ${wide.toFixed(2)} px wide at ${x.toFixed(0)}, ${y.toFixed(0)}, for ${want.toFixed(2)}`);
    }
  }
  assert.ok(seen.disc > 30 && seen.klein > 8, JSON.stringify(seen));
});

// (The way to a line was read between the field's texels. Where the outlines of the pieces come together, twelve of them on 222222, it turns round from texel to texel, and there was a ragged star, some 10 px wide, at every cone point of the figures' pictures:
// found Mon 28 Dec 2026, before it was out)
test('where thin lines come together, and between two that run side by side, each is whole and there is nothing between them', () => {
  const sh = shader(DOMAIN_H_FS), m = makeModel(parseSignature('222222')), R1 = chartGeom('disc', W, H, 0, 1).Rpx, zoom = 1.2, WIDE = 1.4, seen = { on: 0, off: 0 };
  // (six lines through a place and six beside them, straight in the atlas's disc: [a place on it, its way])
  const lines = Array.from({ length: 12 }, (_, i) => { const a = (Math.PI * Math.floor(i / 2)) / 6 + 0.13, w = [Math.cos(a), Math.sin(a)], aside = i % 2 ? 0.02 : 0; return [[0.05 - aside * w[1], 0.03 + aside * w[0]], w]; });
  const nearest = (x, y) => lines.map(([p, w]) => { const s = (x - p[0]) * w[0] + (y - p[1]) * w[1], to = [p[0] + s * w[0] - x, p[1] + s * w[1] - y]; return [...to, ...w]; }).sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]))[0];
  const uLineWay = ([i, j]) => { const [x, y, a, b] = nearest(...[i, j].map((v) => (2 * (v + 0.5)) / BAND_FIELD_SIZE - 1)); return [x, -y, a, -b]; };
  const { G, told } = inked(m, { zoom, more: { uMirror: [0, 0, 0, 0], uPicToDom: [1, 0, 0, 0, 1, 0, 0, 0, 1], uWallCount: 0, uLines: 2, uLineWay, uLineInk: () => [1, 1, 1, 1], uLineLaw: [1e-6, WIDE], uBandLaw: [1, 1, zoom, R1] } });
  sh.set({ ...told, uPicToDom: [0, 1, 2].map((c) => told.uPicToDom.slice(3 * c, 3 * c + 3)) }); let worst = 0, wrong = 0;
  for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) {
    const x = G.cx + 0.05 * G.Rpx + i / dpr, y = G.cy - 0.03 * G.Rpx - j / dpr, [a, b] = nearest((x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx), off = Math.hypot(a, b) * G.Rpx;
    // (0.8 px wide, a fifth of its ink, and an edge of one of the screen's px)
    const want = Math.min(1, Math.max(0, 0.5 + (0.4 - off) * dpr)) * 0.25, got = sh.run({ gl_FragCoord: [x * dpr, (H - y) * dpr, 0, 1] }).o[0]; worst = Math.max(worst, Math.abs(got - want)); if (Math.abs(got - want) > 0.05) wrong++; if (want > 0.2) seen.on++; if (!want) seen.off++;
  }
  assert.ok(wrong <= 12 && worst < 0.2 && seen.on > 200 && seen.off > 2000, `${wrong} pixels are wrong about the place where they meet, by ${worst.toFixed(3)} of an ink of 0.25 in the worst; ${JSON.stringify(seen)}`);
});

test('into the field of the inks goes the ink of each line that lies on the nearest one, and of one copy once', () => {
  const sh = shader(LINE_FIELD_FS), NEAR = 0.0008;
  /** A place of the field after both passes over these pieces, [from, to, the line's number, its copy]: the way to the nearest, and whose inks were laid there. */
  const laid = (at, pieces) => {
    let way = [9, 9, 9, 9], depth = 1; const on = [], draw = (uInk) => pieces.map(([vA, vB, uTurn, vCopy]) => { sh.set({ uInk, uNear: NEAR, uTurn, uWay: () => way }); return sh.run({ vAt: at, vA, vB, vCopy, gl_FragCoord: [0.5, 0.5, 0, 1] }); });
    for (const got of draw([0, 0, 0, 0])) if (got && got.gl_FragDepth < depth) { depth = got.gl_FragDepth; way = got.o; }
    depth = 1; draw([0.1, 0.1, 0.1, 0.4]).forEach((got, i) => { if (got && got.gl_FragDepth < depth) { depth = got.gl_FragDepth; on.push(i); } });
    return { way, on };
  };
  const line = (y, turn, copy = 0) => [[-0.1, y], [0.1, y], turn, copy], far = laid([0.02, 0.001], [line(0.004, 0), line(-0.004, 1)]);
  assert.deepEqual([far.on, far.way.map((v) => +v.toFixed(5))], [[0], [0, 0.003, 1, 0]], 'the nearer of two');
  assert.equal(laid([0.02, 0], [line(0.004, 0), line(-0.004, 1)]).on.length, 1, 'half way between them the one of them that is kept, and not both');
  assert.deepEqual([laid([0.02, 0.001], [line(0.004, 0), line(0.004 + 1e-6, 1)]).on, laid([0.02, 0.001], [line(0.004, 0, 0), line(0.004, 0, 1)]).on], [[0, 1], [0, 1]], 'two neighbours\' outlines along the edge that they share, and those of two copies of one');
  // (a bend: on its outer side both pieces have the corner for the nearest place, and both strips come over it)
  assert.deepEqual(laid([0.003, 0.003], [[[-0.1, 0], [0, 0], 0, 0], [[0, 0], [0, -0.1], 0, 0]]).on, [0], 'and a bend\'s own two pieces lay it once');
});

// (Until Sun 27 Dec 2026 the chart's measure was taken where the pixel stands, and not on the way to the band. Near the rim it halves within a band's width: by that rule's formulas a side lay 4.6 px off its line, and the other 2.6, where the other
// painter has 3.4 on both, and jumped as that one took over)
test('on Klein\'s chart a band lies as far to the one side of its line as to the other, and as wide as the chart has it at the line, as the other painter lays it: near the rim too', () => {
  const sh = shader(DOMAIN_H_FS), RIB2 = 0.3, MOST = 11, d = [Math.cos(0.7), Math.sin(0.7)], n = [-d[1], d[0]]; let sides = 0, steep = 0;
  const place = (s, off) => [0, 1].map((i) => Math.cosh(off) * Math.sinh(s) * d[i] + Math.sinh(off) * n[i]).concat(Math.cosh(off) * Math.cosh(s));
  const uField = ([u, v]) => { const x = 2 * u - 1, y = 2 * v - 1; return [Math.abs(Math.asinh((2 * (x * n[0] + y * n[1])) / (1 - x * x - y * y))), 9, 9, 9]; };
  for (const [sig, zoom] of [['3333', 1.1], ['3333', 1.8], ['*642', 1.4]]) {
    const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m), M = picToDomMatrix(m, dom).M, room = Math.acosh(packDomainWalls(dom).inradiusCosh);
    const { G, told } = inked(m, { chart: 'klein', zoom, more: { uMirror: [0, 0, 0, 0], uBands: 1, uField, uField2: uField, uField3: uField, uField4: uField, uBand: [[RIB2 / 2, MOST, 0.5]], uBandInk: [[1, 1, 1], [0, 0, 0]], uBandLeast: 0.1, uBandOver: 0, uBandLaw: [1, 1, zoom, 300] } });
    sh.set({ ...told, uPicToDom: [0, 1, 2].map((c) => told.uPicToDom.slice(3 * c, 3 * c + 3)) });
    const at = (x, y) => sh.run({ gl_FragCoord: [x * dpr, (H - y) * dpr, 0, 1] })?.o[0] ?? 0, copies = new Map();
    for (let y = 30; y < H; y += 41) for (let x = 30; x < W; x += 41) {
      const u = (x - G.cx) / G.Rpx, v = (G.cy - y) / G.Rpx, r2 = u * u + v * v; if (r2 > 0.98) continue;
      const T = inv(mul(foldPoint(dom, apply(M, [u, v, 1].map((w) => w / Math.sqrt(1 - r2)))).M, M)); copies.set(apply(T, [0, 0, 1]).map((w) => w.toFixed(3)).join(), T);
    }
    for (const T of copies.values()) {
      const to = (s, off) => project(G, apply(T, place(s, off))), [x, y, k0] = to(0.02, 0), [x1, y1] = to(0.021, 0), l = Math.hypot(x1 - x, y1 - y), nx = (y1 - y) / l, ny = (x - x1) / l; if (!(x > 24 && y > 24 && x < W - 24 && y < H - 24)) continue;
      const [x2, y2] = to(0.02, 1e-3), k = 1000 * Math.abs((x2 - x) * nx + (y2 - y) * ny), w = Math.min(MOST * zoom, Math.max(0.5, RIB2 * k)), half = Math.ceil(w / 2 + 4); if (!(w > 5 && room * k0 > 1.4 * half)) continue;
      for (const side of [1, -1]) {
        const lean = side * ((x - G.cx) * nx + (y - G.cy) * ny) / G.Rpx; let far = 0; for (let t = 0.0625; t < half; t += 0.125) far += at(x + side * t * nx, y + side * t * ny) * 0.125;
        sides++; if (Math.abs(lean) > 0.8) steep++;
        assert.ok(Math.abs(far - w / 2) < 0.005 * w + 0.05, `${sig} at ${zoom} times, at ${x.toFixed(0)}, ${y.toFixed(0)}: ${far.toFixed(2)} px to the side that lies ${lean > 0 ? 'out' : 'in'}ward (${lean.toFixed(2)}), for ${(w / 2).toFixed(2)}`);
      }
    }
  }
  assert.ok(sides > 40 && steep > 6, `${sides} sides, ${steep} of them of bands across the radius near the rim`);
});

// (Its list of copies ends a little before the rim, and there the strands' painter lets its picture go, beside a funnel and a cusp into the bare ground; what it has there of any other print, and the folding one with it: test/disc-rim.test.js.
// The folding one has its own to the last pixel: until Sun 27 Dec 2026 a ring of it went, or came, in the one picture in which they changed places)
test('by the rim the folded picture of a print that has no light of its own there goes out as the other painter\'s, as far as the widths have gone over, and not before', () => {
  const sh = shader(DOMAIN_H_FS), step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (const chart of ['disc', 'klein']) for (const law of [0, 0.4, 1]) {
    const m = makeModel(parseSignature('3333')), R = chart === 'klein' ? 3.1 : 5.2, fade = [Math.cosh(R - 0.65), Math.cosh(R - 0.03)], { G, told } = inked(m, { chart, zoom: 1.7, more: { uMirror: [0, 0, 0, 0], uBakeTex: () => [1, 1, 1, 1], uFadeZ: fade, uPast: listedOf(null, R).past, uGoes: 1, uBandLaw: [law, 1, 1.7, 300] } });
    sh.set({ ...told, uPicToDom: [0, 1, 2].map((c) => told.uPicToDom.slice(3 * c, 3 * c + 3)) }); let bare = 0, whole = 0;
    for (let i = 0; i < 60; i++) {
      const rho = R - 1.2 + i / 45, [x, y] = project(G, [Math.sinh(rho) * Math.cos(0.8), Math.sinh(rho) * Math.sin(0.8), Math.cosh(rho)]); if (Math.hypot(x - G.cx, y - G.cy) > G.Rpx - 0.6) continue;
      const got = sh.run({ gl_FragCoord: [x * dpr, (H - y) * dpr, 0, 1] }).o[0], want = 1 - law * step(fade[0], fade[1], Math.cosh(rho)); if (want < 0.1) bare++; if (want > 0.99) whole++;
      assert.ok(Math.abs(got - want) < 0.02, `${chart}, ${law} of the way, ${rho.toFixed(2)} out: ${got.toFixed(3)} of the picture, for ${want.toFixed(3)}`);
    }
    assert.ok(whole > 5 && (law < 1 || bare > 0), `${chart}, ${law}: ${whole} whole and ${bare} bare`);
  }
});

// (With the atlas's own bands under them the field's could only grow, and the line at a waist had one width over a band and another beside it: 9 % of white in 28 cells of 23f changed in one picture as the other painter took over, on Klein's
// chart all of them. Until Sun 27 Dec 2026.)
test('beside a funnel\'s tint, from an atlas that has neither, the bands go over to the other painter\'s width also where that is the thinner, and the line at the waist is one line, beside them and over them: on Klein\'s chart too', () => {
  const sh = shader(DOMAIN_H_FS), RIB2 = 0.15, MOST = 11, R1 = 329, d = [Math.cos(0.7), Math.sin(0.7)], n = [-d[1], d[0]], seen = { thinner: 0, waists: 0 };
  const uField = ([u, v]) => { const x = 2 * u - 1, y = 2 * v - 1; return [Math.abs(Math.asinh((2 * (x * n[0] + y * n[1])) / (1 - x * x - y * y))), 9, 9, 9]; }, none = () => [9, 9, 9, 9];
  for (const [sig, chart, zoom] of [['23f', 'klein', 1.2], ['of', 'klein', 1.1], ['23f', 'disc', 1.8], ['fff', 'disc', 1.2]]) {
    const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m), M = picToDomMatrix(m, dom).M, { funnels } = discCell({ kind: 'H', model: m, W, H, dpr, chart: 'disc', marks: false, collar: [], zoom: 1, Rpx: R1 }, dom, 2048, true, computeHypBakeZoom(dom));
    const cuffs = packCuffs({ funnels, colors: Array(9).fill('#ffffff'), ground: '#000000' }, true), three = (l) => Array.from({ length: cuffs.n }, (_, i) => Array.from(l.slice(3 * i, 3 * i + 3)));
    for (const law of [0.05, 0.5, 1]) {
      const look = (field, lines, ground) => {
        const { G, told } = inked(m, { chart, zoom, more: { uMirror: [0, 0, 0, 0], uBakeTex: () => [ground, ground, ground, 1], uBands: 1, uField: field, uField2: field, uField3: field, uField4: field, uBand: [[RIB2 / 2, MOST, 0.5]], uBandInk: [[1, 1, 1], [ground, ground, ground]], uBandLeast: 0.1, uBandOver: 2, uBandLaw: [law, 1, zoom, R1], uCuffs: lines, uCuff: three(cuffs.way), uCuffInk: three(cuffs.ink) } });
        const held = { ...told, uPicToDom: [0, 1, 2].map((c) => told.uPicToDom.slice(3 * c, 3 * c + 3)) }; return { G, wide: (x, y, nx, ny, half) => { sh.set(held); let sum = 0; for (let t = -half; t < half; t += 0.125) sum += (((sh.run({ gl_FragCoord: [(x + t * nx) * dpr, (H - y - t * ny) * dpr, 0, 1] })?.o[0] ?? ground) - ground) / (1 - ground)) * 0.125; return sum; } };
      };
      /** Across a line of the plane at p, whose next place is p2 and one 0.001 beside it p3: { x, y, nx, ny, k: how many px a unit has across it }. */
      const across = (G, p, p2, p3) => { const [x, y] = project(G, p), [x1, y1] = project(G, p2), [x2, y2] = project(G, p3), l = Math.hypot(x1 - x, y1 - y), nx = (y1 - y) / l, ny = (x - x1) / l; return { x, y, nx, ny, k: 1000 * Math.abs((x2 - x) * nx + (y2 - y) * ny) }; }, inside = ({ x, y }) => x > 24 && y > 24 && x < W - 24 && y < H - 24;
      // (one band, a diameter of the atlas's disc, in the piece that the middle of the picture lies in)
      const bands = look(uField, 0, 0), place = (s, off) => apply(inv(M), [0, 1].map((i) => Math.cosh(off) * Math.sinh(s) * d[i] + Math.sinh(off) * n[i]).concat(Math.cosh(off) * Math.cosh(s)));
      for (const s of [-0.1, 0.02, 0.12]) {
        const at = across(bands.G, place(s, 0), place(s + 1e-3, 0), place(s, 1e-3)); if (!inside(at)) continue;
        const kb = R1 / (1 + Math.cosh(s)), atlas = Math.min(MOST, RIB2 * kb) * (at.k / kb), other = Math.min(MOST * zoom, RIB2 * at.k), want = atlas * (1 - law) + other * law, got = bands.wide(at.x, at.y, at.nx, at.ny, want / 2 + 5);
        if (other < atlas - 2) seen.thinner++; assert.ok(Math.abs(got - want) < 0.02 * want + 0.1, `${sig} on ${chart} at ${zoom} times, ${law} of the way: a band ${got.toFixed(2)} px wide, for ${want.toFixed(2)} between ${atlas.toFixed(1)} and ${other.toFixed(1)}`);
      }
      const bare = look(none, cuffs.n, 0.2);
      for (const { n: l } of scene(m, 2.6, { cache: false }).funnels) for (const s of [-0.9, -0.2, 0.4, 1.2]) {
        const h = Math.hypot(l[0], l[1]), to = (t, off) => { const c = Math.cosh(t) / h, u = Math.sinh(t) / h, p = [l[2] * l[0] * c + l[1] * u, l[2] * l[1] * c - l[0] * u, h * h * c]; return p.map((v, i) => Math.cosh(off) * v + Math.sinh(off) * l[i]); }, p = to(s, 0);
        const at = across(bare.G, p, to(s + 1e-3, 0), to(s, 1e-3)); if (!inside(at) || !(at.k > 40)) continue;
        const want = 1.6 * (((at.k * (1 + foldPoint(dom, apply(M, p)).q[2])) / R1) * (1 - law) + law), got = bare.wide(at.x, at.y, at.nx, at.ny, 7); seen.waists++;
        assert.ok(Math.abs(got - want) < 0.05 * want + 0.05, `${sig} on ${chart} at ${zoom} times, ${law} of the way: the line at a waist ${got.toFixed(2)} px wide at ${at.x.toFixed(0)}, ${at.y.toFixed(0)}, for ${want.toFixed(2)}`);
      }
    }
  }
  assert.ok(seen.thinner > 8 && seen.waists > 40, JSON.stringify(seen));
});

// (By the line's own form and its slope no place is farther from it than a unit of the plane, and a unit has a px or two there: until Mon 28 Dec 2026 the whole rim of `of` had a ring of the waist's ink in the Pebbles, from two thirds of the
// zoom on at which the painters change, and it went in the one picture in which they do. On Klein's chart the other painter has such a ring, the levels of the wide ends' tints: there it stays, and stood under what is let go of the bands)
test('by the rim of the disc no waist\'s line lies where the waist is far, and those there are go out as the other painter\'s; on Klein\'s chart the last px has their ink, and nothing else', () => {
  const sh = shader(DOMAIN_H_FS); let far = 0, gone = 0, ring = 0, bare = 0;
  for (const [sig, chart, zoom] of [['of', 'disc', 1.1], ['23f', 'disc', 1.3], ['22f', 'disc', 1.2], ['fff', 'disc', 1.4], ['of', 'klein', 1.1], ['23f', 'klein', 1.2]]) {
    const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m), { M } = picToDomMatrix(m, dom), { funnels } = discCell({ kind: 'H', model: m, W, H, dpr, chart: 'disc', marks: false, collar: [], zoom: 1, Rpx: 329 }, dom, 2048, true, computeHypBakeZoom(dom));
    const cuffs = packCuffs({ funnels, colors: Array(9).fill('#ffffff'), ground: '#000000' }, true), three = (l) => Array.from({ length: cuffs.n }, (_, i) => Array.from(l.slice(3 * i, 3 * i + 3)));
    // (the atlas black, and only the lines white: what a pixel has is their share of it. The page's list goes six units out; and on Klein's chart all that is laid by bands is let go by the rim)
    const isKlein = chart === 'klein', { G, told } = inked(m, { chart, zoom, more: { uMirror: [0, 0, 0, 0], uField: () => [9, 9, 9, 9], uBandOver: 2, uBandLaw: [1, 1, zoom, 329], uCuffs: cuffs.n, uCuff: three(cuffs.way), uCuffInk: three(cuffs.ink), uFadeZ: fadeZ(chartGeom(chart, W, H, 0, zoom), 6), uPast: [1, 0, Math.cosh(6), isKlein ? 1 : 0], uGoes: isKlein ? 1 : 0 } });
    sh.set({ ...told, uPicToDom: [0, 1, 2].map((c) => told.uPicToDom.slice(3 * c, 3 * c + 3)) });
    for (let a = 0.013; a < 6.28; a += 0.043) for (const from of isKlein ? [0.25, 4, 7] : [0.4, 0.9, 1.3, 1.7, 5, 7]) {
      const r = G.Rpx - from, x = G.cx + r * Math.cos(a), y = G.cy + r * Math.sin(a); if (!(x > 1 && y > 1 && x < W - 1 && y < H - 1)) continue;
      const u = r / G.Rpx, z = isKlein ? 1 / Math.sqrt(1 - u * u) : (1 + u * u) / (1 - u * u), h = Math.sqrt(z * z - 1), { q } = foldPoint(dom, apply(M, [h * Math.cos(a), -h * Math.sin(a), z])), isFar = Math.min(...three(cuffs.way).map((l) => Math.abs(mdot(q, l)))) > 1.5;
      const got = sh.run({ gl_FragCoord: [x * dpr, (H - y) * dpr, 0, 1] })?.o[0] ?? 0, told_ = `${sig} on ${chart}, ${from} px from the rim at ${x.toFixed(0)}, ${y.toFixed(0)}: ${got.toFixed(2)} of its ink`;
      if (isKlein && from < 1) { ring++; assert.ok(got > 0.9, told_); }
      else if (from < 2) { gone++; assert.ok(got < 0.01, told_); }
      else if (isFar) { if (isKlein) bare++; else far++; assert.ok(got < 0.01, `${told_}, and none is near`); }
    }
  }
  assert.ok(gone > 700 && far > 100 && ring > 150 && bare > 50, `on the disc ${gone} places by the rim and ${far} far from every waist, on Klein's chart ${ring} and ${bare}`);
});

// The folding has 56 steps, and beside a cusp each brings a pixel nearer by one mirror. Pixels farther to its side were left with no line: two black lobes stood at every cusp by the rim, and broken arcs in them.
test('by the rim beside a cusp the lines go on where a pixel lies more mirrors from its piece than the folding has steps', () => {
  let far = 0, inky = 0;
  for (const [sig, zoom, gone] of [['*23∞', 1, 0], ['*∞∞∞', 1, 0], ['22*∞', 1.4, 0.5]]) {
    const m = inCusp(sig, 0.8), all = inked(m, { zoom, gone, steps: 64 }), few = inked(m, { zoom, gone, steps: 7 }), { G } = all, u = (p) => p[0] / (p[2] - p[1]), segs = [...scene(m, 4.4, { cache: false }).segs];
    // (in the half-plane that has the cusp up at infinity: the mirrors that run up it stand at even steps, and above the highest of the others nothing else is)
    const at = segs.filter((g) => g[3] && Math.abs(u(g[0]) - u(g[1])) < 1e-3).map((g) => u(g[0])).filter((v) => Math.abs(v) < 1.6).sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 1e-4), step = (at[at.length - 1] - at[0]) / (at.length - 1), one = at.find((v) => Math.abs(v) <= 0.51 * step), top = Math.max(...segs.filter((g) => Math.abs(u(g[0]) - u(g[1])) > 1e-3).map(([a, b]) => { const n = mcross(a, b); return Math.sqrt(mdot(n, n)) / Math.abs(n[2] - n[1]); }));
    assert.ok(at.length > 5 && at.every((v, i) => !i || Math.abs(v - at[i - 1] - step) < 1e-4) && top > 0.01, `${sig}: ${at.length} mirrors up the cusp, ${step} apart, the others below ${top}`);
    // (a place on a line and one halfway between two, by turns)
    for (const h of [1.3, 1.6, 2.4, 4]) for (let j = 9; j < 60; j += 4.5) for (const side of [-1, 1]) {
      const x = one + side * j * step, v = h * top, [sx, sy] = project(G, [x / v, (x * x + v * v - 1) / (2 * v), (x * x + v * v + 1) / (2 * v)]); if (!(sx > 2 && sy > 2 && sx < W - 2 && sy < H - 2)) continue;
      const mean = (l) => { let sum = 0; for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) sum += l.at(sx + 0.4 * i, sy + 0.4 * k) / 9; return sum; }, [want, got] = [mean(all), mean(few)]; far++; if (want > 0.05) inky++;
      assert.ok(Math.abs(want - got) < 0.02, `${sig}, ${j} mirrors to the side and ${h} times as high as the others, at ${sx.toFixed(0)}, ${sy.toFixed(0)}: ${want.toFixed(3)} of the ink with all the steps, ${got.toFixed(3)} with seven`);
    }
  }
  assert.ok(far > 150 && inky > 30, `${far} places, ${inky} of them with ink`);
});

// (The first cure of the line that slipped behind the bands laid it as strong as those had come in, over an atlas that had it under them by so much: half way there it was a quarter paler. And by the rim, where a copy has a px or two, the
// line of every one was as wide as the pen.)
test('over the bands of the field the line at a funnel\'s waist is whole from the first on, and goes from the atlas\'s width to the other painter\'s; beside them, and by the rim, there is no more of it than the atlas has', () => {
  const sh = shader(DOMAIN_H_FS); let places = 0, rim = 0, thin = 0;
  for (const [sig, zoom] of [['23f', 2.2], ['33f', 1.8], ['fff', 1.3], ['f*23', 2.6]]) {
    const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m), { funnels } = discCell({ kind: 'H', model: m, W, H, dpr, chart: 'disc', marks: false, collar: [], zoom: 1, Rpx: 329 }, dom, 2048, true, computeHypBakeZoom(dom)), { n, way, ink } = packCuffs({ funnels, colors: Array(9).fill('#ffffff'), ground: '#000000' }, true), three = (l) => Array.from({ length: n }, (_, i) => Array.from(l.slice(3 * i, 3 * i + 3)));
    // (a band everywhere, or nowhere, grey; a white line in the atlas at the place asked for, and of the atlas elsewhere another grey)
    let line = 1, band = 0; const atlas = () => [line, line, line, 1], look = (law, near = zoom) => {
      const { told, ...is } = inked(m, { zoom: near, more: { uMirror: [0, 0, 0, 0], uBakeTex: atlas, uBands: 1, uField: () => [band, 9, 9, 9], uBand: [[0.075, 11, 0]], uBandInk: [[0.2, 0.2, 0.2], [0.2, 0.2, 0.2]], uBandLeast: 0.075, uBandOver: 1, uBandLaw: [...law, near, 329], uCuffs: n, uCuff: three(way), uCuffInk: three(ink) } });
      sh.set({ ...told, uPicToDom: [0, 1, 2].map((c) => told.uPicToDom.slice(3 * c, 3 * c + 3)) }); return { ...is, at: (x, y) => sh.run({ gl_FragCoord: [x * dpr, (H - y) * dpr, 0, 1] })?.o[0] ?? 0 };
    };
    // (the law: how far the widths have gone over, and how much of the field is seen. [0, 1] is a finer part's, whose atlas has no line)
    for (const law of [[0.004, 0.3], [0.02, 0.6], [0.1, 1], [0.5, 1], [1, 1], [0, 1]]) {
      const { G, at, larger } = look(law);
      for (const { n: l } of scene(m, 3.4, { cache: false }).funnels) for (const s of [-1.6, -0.9, -0.2, 0.4, 1.2, 1.9]) {
        const h = Math.hypot(l[0], l[1]), to = (t) => { const c = Math.cosh(t) / h, u = Math.sinh(t) / h; return [l[2] * l[0] * c + l[1] * u, l[2] * l[1] * c - l[0] * u, h * h * c]; }, p = to(s), [x, y, k] = project(G, p), [x2, y2] = project(G, to(s + 1e-3)), d = Math.hypot(x2 - x, y2 - y), nx = (y2 - y) / d, ny = (x - x2) / d; if (!(x > 12 && y > 12 && x < W - 12 && y < H - 12 && k > 40)) continue;
        places++; line = 1; const on = at(x, y); assert.ok(on > 0.97, `${sig} at ${zoom} times, ${law}: ${on.toFixed(3)} of its ink at ${x.toFixed(1)}, ${y.toFixed(1)}`);
        line = 0.2; let wide = 0; for (let t = -9; t < 9; t += 0.125) wide += ((at(x + t * nx, y + t * ny) - 0.2) / 0.8) * 0.125; const want = 1.6 * (larger(p) * (1 - law[0]) + law[0]) * law[1]; assert.ok(Math.abs(wide - want) < 0.05 * want + 0.05, `${sig} at ${zoom} times, ${law}: ${wide.toFixed(2)} px of ink across it at ${x.toFixed(1)}, ${y.toFixed(1)}, for ${want.toFixed(2)}`);
        band = 9; line = 0.6; const beside = at(x, y); band = 0; assert.ok(law[0] ? Math.abs(beside - 0.6) < 1e-6 : beside > 0.97, `${sig} at ${zoom} times, ${law}: ${beside.toFixed(3)} beside the bands, where the atlas has 0.6`);
      }
    }
    // (far out, where a copy has a dozen px, the line is a tenth of one wide: as pale as that, and no wider than a pixel has it)
    line = 0.2; const far = look([0.02, 1], 0.7);
    for (const { n: l } of scene(m, 4.8, { cache: false }).funnels) for (const s of [-0.8, 0, 0.8]) {
      const h = Math.hypot(l[0], l[1]), to = (t) => { const c = Math.cosh(t) / h, u = Math.sinh(t) / h; return [l[2] * l[0] * c + l[1] * u, l[2] * l[1] * c - l[0] * u, h * h * c]; }, p = to(s), [x, y, k] = project(far.G, p), [x2, y2] = project(far.G, to(s + 1e-3)), d = Math.hypot(x2 - x, y2 - y), nx = (y2 - y) / d, ny = (x - x2) / d, want = 1.6 * (far.larger(p) * 0.98 + 0.02);
      if (!(x > 6 && y > 6 && x < W - 6 && y < H - 6 && k > 6 && want < 0.25)) continue;   // (nearer to the rim the band itself pales)
      thin++; let wide = 0; for (let t = -1.5; t < 1.5; t += 1 / 32) wide += (far.at(x + t * nx, y + t * ny) - 0.2) / 0.8 / 32; assert.ok(Math.abs(wide - want) < 0.1 * want + 0.004, `${sig}: ${wide.toFixed(3)} px of ink across a line at ${x.toFixed(1)}, ${y.toFixed(1)}, for ${want.toFixed(3)}`);
    }
    line = 0.37; const { G, at } = look([1, 1]);
    for (let a = 0; a < 6.28; a += 0.11) { const r = G.Rpx - 1.3, x = G.cx + r * Math.cos(a), y = G.cy + r * Math.sin(a); if (!(x > 0 && y > 0 && x < W && y < H)) continue; rim++; assert.ok(Math.abs(at(x, y) - 0.37) < 1e-6, `${sig}: ${at(x, y)} by the rim, where the atlas has 0.37`); }
  }
  assert.ok(places > 60 && thin > 30, `${places} places on the lines, ${thin} where they are thin, ${rim} by the rim`);
});
