// clocks-fold.test.js — the Clocks and the Scrolls of a hyperbolic surface at every pixel (src/clocks-fold-gl.js): what a pixel is told
// to be is what the walk over the copies has there. His notes of Sat 19 Dec 2026, 13:05 and 14:42 (Hub #532): "I see significant
// skips when I'm rotating in the band view", and "scrolling in the band mode is extremely slow".
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, picToPieceRaw, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { CLOCK_MAX_INDEX, tcGroup, tcLocate } from '../src/tc-kernel.js';
import { apply3, invIso } from '../src/tc-group.js';
import { CLOCK_PERIOD, clocksOn, clockCopies, inScroll } from '../src/clocks.js';
import { scrollToPiece } from '../src/scroll-frame.js';
import { pieceFrames } from '../src/print-canvas.js';
import { kindsAt } from '../src/clocks-paint.js';
import { carrier } from '../src/chart-carrier.js';
import { CHARTS, chartGeom, project, unproject } from '../src/chart.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { canFold, canFoldPiece, drawFold, foldAt, foldLines, foldOf, foldPicture } from '../src/clocks-fold-gl.js';
import { KIND_WIDE, packKinds } from '../src/clocks-ball-gl.js';
import { MAX_FLUID_WALLS } from '../src/domain-capacity.js';
import { SCREEN_TO_Q_GLSL } from '../src/domain-gl-shaders.js';
import { mdot } from '../src/hyp.js';
import { scene } from '../src/pattern.js';
import { createClocksView } from '../src/clocks-view.js';
import { shaderCompile } from '../src/shader-compile.js';
import { loop } from '../src/loop.js';
import { made } from './support/made.js';
import { precoded } from '../tools/jets-list.mjs';

tcSetRetryMs(0);
const NO_EXPO = { open: 0, dPhi: 0, soft: 0, nSlices: 0 };
const SIZES = [[1705, 1082], [1376, 894], [443, 771]];
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

/** A surface as the page has it under the Clocks: its scrolls, the picture's frame against the piece's, and the chart. */
function clocksOf(sig, { tc = '', chart = 'band', size = SIZES[0] } = {}) {
  const m = makeModel(sig);
  tcClear();
  if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
  const base = baseFluidDomain(m), plan = tc ? tcPlanOn(m, base) : null, on = plan && plan.tc ? plan.tc : null;
  const set = clocksOn(base, tcGroup(base), on), F = pieceFrames({ rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece }, m, base, on);
  tcClear();
  const G = chartGeom(chart, size[0], size[1], 0.4, 1);
  return { m, base, set, F, G };
}
const pictureOf = ({ set, F, G }, more = {}) => foldPicture({ set, G, T: F.toPieceM, W: G.W, H: G.H, dark: true, bg: [19, 19, 23], still: false, cls: kindsAt(set, false, 1.7), expo: NO_EXPO, closed: true, mirrors: true, ...more });

const MANY = 'c6.0.1.0_t8.0.0.1';                           // (on o∗, which has mirrors too: 48 kinds of copy)
const CASES = [['*238', 'g1_c2.0.1_t2.1.1'], ['3333', ''], ['3333', 't3.1.0.0'], ['*237', 't2.1.1.1'], ['*642', 'c2.0.0.1_t2.0.0.1'], ['of', ''], ['oo', ''], ['23i', ''], ['*23i', ''], ['4*3', ''], ['22f', ''], ['o*', MANY]];

test('a pixel is folded into the copy that the walk finds it in: the same place of the piece, the same kind', () => {
  let n = 0, inside = 0, walls = 0, worst = 0, kinds = new Set();
  for (const [sig, tc] of CASES) for (const chart of ['band', 'disc', 'klein', 'uhp']) {
    const S = clocksOf(sig, { tc, chart }), pic = pictureOf(S), toss = tosses(7 + n);
    assert.ok(pic, `${sig} ${chart}`);
    for (let k = 0; k < 160; k++) {
      const x = toss() * S.G.W, y = toss() * S.G.H, u = unproject(S.G, x, y);
      if (!u || u.p[2] > 120) continue;
      const got = foldAt(pic, x, y), loc = tcLocate(S.set.tc, apply3(S.F.toPieceM, u.p)), home = apply3(loc.f, apply3(S.F.toPieceM, u.p));
      assert.ok(got && got.home, `${sig} ${chart} at ${x | 0}, ${y | 0}: not folded home`);
      // (a pixel that a wall goes through may be told to lie on either side of it: the card's numbers place it to a tenth of a pixel)
      const px = S.set.r / got.size, room = Math.min(...S.set.walls.map((wl) => (mdot(home, [0, 0, 1]) - mdot(home, wl.w)) / Math.sqrt(2 * (wl.w[2] - 1))));
      if (room < 0.1 * px) { walls++; continue; }
      assert.equal(got.kind, loc.vi, `${sig} ${tc} ${chart}: the kind, ${room / px} px from a wall`);
      // (the same place of the piece: seen from the scroll's own place)
      const A = mdot(home, S.set.fr[0]), B = mdot(home, S.set.fr[1]), sh = Math.hypot(A, B), f = sh > 1e-9 ? Math.asinh(sh) / sh : 1;
      const off = got.size * Math.hypot(got.at[0] - (f * A) / S.set.r, got.at[1] + (f * B) / S.set.r);
      worst = Math.max(worst, off);
      if (Math.hypot(...got.at) < 0.98) { const is = inScroll(got.at[0], got.at[1]), edge = Math.abs(foldEdge(got)); if (edge > 0.02) assert.equal(got.inside, is); inside += is; }
      n++; kinds.add(sig + got.kind);
    }
  }
  assert.ok(n > 4000 && inside > 200 && walls < 0.02 * n && kinds.size > 14, `${n} pixels, ${inside} on a scroll, ${walls} on a wall, ${kinds.size} kinds`);
  assert.ok(worst < 0.05, `a place is ${worst} px off`);
});
const foldEdge = (got) => (inScroll(got.at[0] * 0.98, got.at[1] * 0.98) === inScroll(got.at[0] * 1.02, got.at[1] * 1.02) ? 1 : 0);

test('a copy is one size all over, the size the walk draws it at', () => {
  for (const [sig, tc] of CASES) for (const chart of ['band', 'disc', 'klein', 'uhp']) {
    const S = clocksOf(sig, { tc, chart }), pic = pictureOf(S), T = invIso('H', S.F.toPieceM), o = [0, 0, 0, 0];
    const C = carrier({ hypGeom: () => S.G }, 'H'), list = clockCopies(S.set, (M, p) => (C.put(T, p, o) && o[0] > 0 && o[0] < S.G.W && o[1] > 0 && o[1] < S.G.H && S.set.r * o[2] > 3 ? S.set.r * o[2] : 0), null, 300);
    assert.ok(list.length > 2, `${sig} ${chart}: ${list.length} copies`);
    for (const c of list) {
      C.put(T, c.p, o);
      const at = [o[0], o[1]], px = S.set.r * o[2], got = foldAt(pic, at[0], at[1]);
      assert.equal(got.kind, c.vi);
      assert.ok(Math.hypot(...got.at) < 0.02, 'the scroll\'s own place');
      assert.ok(Math.abs(got.size / px - 1) < 2e-3, `${sig} ${chart}: ${got.size} px for ${px}`);
      // (and a little way off, still on the same copy; Klein's chart is pressed towards its rim, and so far off may be the next one)
      const near = chart === 'klein' ? null : foldAt(pic, at[0] + 0.3 * px, at[1]);
      if (near && near.home) assert.ok(Math.abs(near.size / px - 1) < 2e-3, `${sig} ${chart}: ${near.size} px for ${px}`);
      // (a dot is round on the screen, about the scroll's place, in every chart; on the band it is told as in the half-plane)
      for (const w of [0.5, 2, 4.5]) {
        const by = foldAt(pic, at[0] + 0.3 * px * Math.cos(w), at[1] + 0.3 * px * Math.sin(w));
        if (by && by.home && Math.abs(by.size / px - 1) < 2e-3) assert.ok(Math.abs(by.way - 0.3 * px) < (chart === 'band' ? 0.02 : 0.002) * px + 0.02, `${sig} ${chart}: ${by.way} px for ${0.3 * px}`);
      }
    }
  }
});

test('the mirrors: every wall that is one is told with what makes a distance of it, and where two meet at a cusp the ideal point stands as the pane has it', () => {
  const S = clocksOf('*238'), F = foldOf(S.set), stride = 4 * MAX_FLUID_WALLS;
  assert.equal(F.mirrors, true);
  assert.equal(F.wallCount, 3);
  // (how much room its inner circle has: by it and the lines' width the shader knows how much of the plane they cover where they are too close to be told apart)
  assert.ok(F.inner > 0.07 && F.inner < 0.28, `${F.inner}`);
  for (let i = 0; i < 3; i++) assert.ok(F.buf[2 * stride + 4 * i + 3] > 0);
  assert.equal(foldOf(clocksOf('3333').set).mirrors, false);
  assert.equal(foldOf(clocksOf('3333').set).inner, Infinity);
  // (∗23∞: two of its three mirrors run to the cusp, and one of them on its own to none)
  const I = clocksOf('*23i'), E = foldOf(I.set), tips = [];
  for (let i = 0; i < E.wallCount; i++) for (let j = 0; j < 2; j++) if (E.tips[4 * (2 * i + j) + 3] > 0) tips.push([...E.tips.subarray(4 * (2 * i + j), 4 * (2 * i + j) + 3)]);
  assert.equal(tips.length, 2);
  for (const X of tips) { assert.ok(Math.abs(mdot(X, X)) < 1e-5 * X[2] * X[2]); assert.ok(X[2] > 0); }
  // (as long as the pane's: the corner's ideal point in the scene, carried into the piece's frame, is one of the copies of these)
  const own = scene(I.m, 3, { cache: false }).tips.map((t) => apply3(I.F.toPieceM, t.X));
  assert.ok(own.some((X) => tips.some((Y) => Math.hypot(X[0] - Y[0], X[1] - Y[1], X[2] - Y[2]) < 1e-3 * Y[2])), `${JSON.stringify(tips[0])} among ${JSON.stringify(own.slice(0, 6))}`);
});

test('a finer part of a picture that the Surface wears has each scroll as large to the card as that picture has it, so a dot is one in both and an outline as wide', () => {
  let n = 0, dots = 0, walls = 0;
  for (const sig of ['3333', '*237', 'oo']) for (const chart of ['disc', 'klein']) for (const [k, dx, dy] of [[1.6, 40, -90], [3, -1050, 0], [5, 1350, 1100], [14, -2600, 1500]]) {
    const size = [900, 900], S = clocksOf(sig, { chart, size }), whole = pictureOf(S, { still: true }), G = chartGeom(chart, ...size, 0.4, k, size[0], dx, dy), part = foldPicture({ ...S, G, T: S.F.toPieceM, W: 900, H: 900, dark: true, bg: [19, 19, 23], still: true, cls: kindsAt(S.set, true, 1.7), expo: NO_EXPO, closed: true, finer: k }), toss = tosses(31 + n);
    assert.ok(Math.abs(part.W * k - 900) < 1e-9 && Math.abs(part.G.Rpx - whole.G.Rpx) < 1e-9, `${sig} ${chart}: its px are the picture's`);
    for (let i = 0; i < 120; i++) {
      const x = toss() * part.W, y = toss() * part.H, X = x - part.G.cx + whole.G.cx, Y = y - part.G.cy + whole.G.cy, now = foldAt(part, x, y), was = foldAt(whole, X, Y);
      if (!now || !was || !now.home || !was.home || Math.hypot(X - whole.G.cx, Y - whole.G.cy) > 0.97 * whole.G.Rpx || was.way > 3 * was.size) continue;
      // (on a mirror, or on another wall of the piece, a pixel may be told to lie on either side of it)
      const same = Math.abs(now.size / was.size - 1) < 1e-3 && now.kind === was.kind && Math.hypot(now.at[0] - was.at[0], now.at[1] - was.at[1]) < 0.02;
      n++; walls += !same; dots += same && was.size < 6;
    }
  }
  assert.ok(n > 1500 && dots > 30 && walls < 0.01 * n, `${n} places, ${dots} on dots, ${walls} not the same`);
});

test('what is folded: every surface of the hyperbolic plane in all of its charts, and no deep view', () => {
  let n = 0, no = [];
  for (const sig of precoded()) {
    const p = parseSignature(sig);
    if (!p || !p.orders || makeModel(p).kind !== 'H') continue;
    const base = baseFluidDomain(makeModel(p));
    for (const chart of [...CHARTS, ...RADIAL_CHARTS]) if (canFoldPiece(base, chartGeom(chart, 1376, 894))) n++; else no.push(`${sig} ${chart}`);
  }
  assert.ok(n > 480);
  assert.deepEqual(no, [], 'left to the older painter');
  const S = clocksOf('3333');
  assert.equal(canFold(S.set, S.G), true);
  assert.equal(canFold(S.set, { ...S.G, deep: {} }), false);
  assert.equal(canFold(S.set, { ...S.G, chartId: 9 }), false, 'a chart that the shader has no word of');
});

test('as many kinds of copy as an assignment can have are folded, each with its own fill', () => {
  const S = clocksOf('o*', { tc: MANY });
  assert.equal(S.set.N, 48);
  assert.equal(canFold(S.set, S.G), true);
  // (a kind is a byte in the painter's table)
  assert.ok(CLOCK_MAX_INDEX < 256);
  assert.equal(canFold({ ...S.set, N: CLOCK_MAX_INDEX }, S.G), true);
  assert.equal(foldOf(S.set).times.length, 48 * 48);
  // (what the dots are lit by, of every kind: the part of the scroll that is full, in the row of that kind)
  const cls = kindsAt(S.set, false, 0.3 * CLOCK_PERIOD), rows = packKinds(cls, false);
  assert.equal(rows.length, 4 * KIND_WIDE * 48);
  assert.ok(new Set(cls.map((c) => c.part.toFixed(3))).size > 5);
  cls.forEach((c, v) => assert.ok(Math.abs(rows[4 * KIND_WIDE * v + 18] - c.part) < 1e-6, `kind ${v}`));
});

// ---- the view (src/clocks-view.js) on a card
/** A canvas's context that takes whatever it is asked. */
const canvas2D = () => new Proxy({}, { get: (_, k) => (k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
/**
 * A card that takes whatever it is asked, and counts what it draws and is sent; and a page with a surface on it. `builds`: it can make the program;
 * `tc`: an assignment on the surface; `bare`: a piece with no group to stand a scroll by.
 */
function pageOf(t, sig, { chart = 'band', builds = true, tc = '', bare = false } = {}) {
  const calls = { draws: 0, sent: 0, first: [] }, made = [], lost = new Set(), W = 900, H = 600;
  let view = null;
  t.after(() => view.setOn(false));
  const cardIn = (canvas) => new Proxy({
    canvas, isContextLost: () => lost.has(canvas), getExtension: () => null, getShaderParameter: () => true, ACTIVE_UNIFORMS: 0x8b86, getProgramParameter: (_p, what) => (what === 0x8b86 ? 0 : builds), getProgramInfoLog: () => 'no', getUniformLocation: (_p, name) => ({ name }), getUniformBlockIndex: () => 0,
    enable() { this.blends = true; }, disable() { this.blends = false; },
    drawArrays() { calls.draws++; const kind = (/clocks-(fold|lines)/.exec(canvas.className)?.[1] || 'pane') + (this.blends ? ', over what is there' : ''); if (!calls.first.includes(kind)) calls.first.push(kind); }, drawArraysInstanced() { calls.draws++; calls.old = true; }, bufferData(_t, d) { calls.sent += d?.byteLength || 0; }, checkFramebufferStatus: () => 1, FRAMEBUFFER_COMPLETE: 1,
    clientWaitSync() { return this.ALREADY_SIGNALED; },                    // (it is through at once with what it is given: first-draw.js waits for that)
  }, { get: (o, k) => (k in o ? o[k] : typeof k === 'string' && /^[A-Z][A-Z0-9_]*$/.test(k) ? 7 : (o[k] = () => ({}))) });
  const canvasOf = () => { const cv = { width: 300, height: 150, hidden: false, className: '', heard: {}, setAttribute() {}, addEventListener(type, f, o) { (this.heard[type] ||= []).push({ f, once: !!o?.once }); } }, gl = cardIn(cv), d2 = canvas2D(); return Object.assign(cv, { gl, getContext: (kind) => (kind === '2d' ? d2 : gl) }); };
  const globals = { document: { createElement: () => { const cv = canvasOf(); made.push(cv); return cv; } }, window: { devicePixelRatio: 1 }, getComputedStyle: () => ({ backgroundColor: 'rgb(19, 19, 23)' }), requestAnimationFrame: () => 1, cancelAnimationFrame() {} };
  for (const [k, v] of Object.entries(globals)) { const was = globalThis[k]; globalThis[k] = v; t.after(() => { if (was === undefined) delete globalThis[k]; else globalThis[k] = was; }); }
  const S = clocksOf(sig, { tc }), { m, base } = S, plan = S.set.on ? { tc: S.set.tc } : null, G = chartGeom(chart, W, H);
  if (bare) Object.defineProperty(base, '_tcGroup', { value: { ...tcGroup(base), faces: [] } });
  const pane = canvasOf(), under = Object.assign(canvasOf(), { parentElement: { insertBefore() {} } });
  const hand = { down: false }, disc = { canvas: { width: W, height: H }, chart, rect: () => ({ width: W, height: H }), moving: () => false, holding: () => false, hasHand: () => hand.down, hypGeom: () => G, toScreen: (p) => project(G, p), toPoint: (x, y) => unproject(G, x, y), getChainGL: () => ({ peekGL: () => pane.gl, isReady: () => true, prepareMeshTarget() {} }) };
  const asked = [], pops = [];
  view = createClocksView({ canvas: under, getModel: () => m, getBase: () => base, getPlan: () => plan, getDisc: () => disc, rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece, redraw: () => asked.push(1), pop: (d) => pops.push(d) });
  view.setOn(true);
  /** The context of the canvas `cv` is taken, or given back. */
  const hear = (cv, type) => { if (type === 'webglcontextlost') lost.add(cv); else lost.delete(cv); const all = cv.heard[type] || []; cv.heard[type] = all.filter((x) => !x.once); for (const x of all) x.f({ preventDefault() {} }); };
  return { view, calls, pane, made, asked, pops, hand, hear, W, H, sync: (more) => view.sync({ kind: 'H', chart, marks: true, rest: true, orders: [2, 3, 8], ...more }) };
}
/** Until the program is there, or cannot be: it is made off the page's thread, and the scroll is baked in slices. */
const settled = async () => { await shaderCompile.whenIdle(); for (let i = 0; i < 40; i++) await new Promise((r) => { setTimeout(r, 1); }); };

for (const chart of ['band', 'log']) test(`on the page (${chart}) the picture is one draw of the card, at rest and into the pane's shutter; its mirrors go with it once both can; and nobody walks the copies but who asks`, async (t) => {
  const P = pageOf(t, '*238', { chart });
  P.sync();
  assert.equal(P.view.foldsMirrors(), false, 'its program is not there yet, and the pane is to draw them');
  await settled();
  assert.ok(P.asked.length > 0, 'the page is asked for its picture anew');
  assert.equal(P.view.foldsMirrors(), true, 'in both contexts, its own and the pane\'s');
  P.view.beforePane({ scene: { mirrorsUnder: true } });
  P.calls.draws = P.calls.sent = 0;
  P.calls.old = false;                                   // (the painter of the older way is made too, and draws its first where nobody sees it)
  P.sync();
  assert.deepEqual([P.calls.draws, P.calls.sent, !!P.calls.old], [1, 0, false], 'at rest');
  assert.equal(P.made.at(-1).hidden, false);
  assert.ok(P.view.paintMesh(P.pane.gl, {}, 900, 600));
  assert.deepEqual([P.calls.draws, P.calls.sent, !!P.calls.old], [2, 0, false], 'and as it moves');
  assert.equal(P.made.at(-1).hidden, true, 'the canvas that stood is away while the pane has the picture');
  // (who asks how many copies are shown is told, and the meters hear nothing of it)
  const said = P.view.state();
  assert.equal(said.fold, true);
  assert.ok(said.copies > 1000 && said.drawn > 50 && said.dots > 100 && said.at.length === 400, JSON.stringify([said.copies, said.drawn, said.dots, said.at.length]));
  assert.deepEqual(P.pops, []);
  assert.ok(P.view.nearestAt(450, 300));
});

// (a program's first draw of each kind has the driver build a pipeline, and no picture of the page is shown meanwhile. A press under Play had this
// painter make three, where the pictures that followed used one)
test('under Play it makes the one first draw that the moving pictures need: the lines over a drawing are of the same kind, and its own canvas waits until the pattern stands', async (t) => {
  t.mock.method(loop, 'isActive', () => true);
  const P = pageOf(t, '*238'), { set, F } = clocksOf('*238'), G = chartGeom('band', P.W, P.H);
  P.sync(); await settled();
  assert.deepEqual(P.calls.first, ['pane, over what is there']);
  assert.ok(P.view.paintMesh(P.pane.gl, {}, P.W, P.H));
  assert.ok(drawFold(P.pane.gl, {}, P.W, P.H, foldLines({ set, G, T: F.toPieceM, W: P.W, H: P.H, dark: true })));
  assert.deepEqual(P.calls.first, ['pane, over what is there']);
  P.sync(); P.sync();                                    // (the first is the pane's own last picture of the motion)
  assert.deepEqual(P.calls.first, ['pane, over what is there', 'fold'], 'the picture that stands');
});
test('and where nothing moves, both', async (t) => {
  const P = pageOf(t, '*238');
  P.sync(); await settled();
  assert.deepEqual(P.calls.first.sort(), ['fold', 'pane, over what is there']);
});

// (whether the mirrors go with the scrolls is asked of the very scrolls that will be drawn: the two answers are one)
test('with 48 kinds of copy the scrolls are folded, and the mirrors with them', async (t) => {
  const P = pageOf(t, 'o*', { tc: MANY });
  P.sync(); await settled();
  assert.equal(P.view.foldsMirrors(), true);
  P.sync();
  const { fold, index } = P.view.state();
  assert.deepEqual([fold, index], [true, 48]);
});
test('where there is no scroll to draw, the pane has the mirrors from the first picture on', async (t) => {
  const P = pageOf(t, '*238', { bare: true });
  P.sync(); await settled();
  assert.equal(P.view.foldsMirrors(), false);
  P.sync();
  assert.equal(P.view.state().problem, 'no room');
  assert.equal(P.view.foldsMirrors(), false);
});

test('a program that comes while a hand is down waits for the hand: nothing changes in its picture but by it', async (t) => {
  const P = pageOf(t, '*238');
  P.sync();
  P.hand.down = true;
  await settled();
  assert.equal(P.view.foldsMirrors(), false);
  assert.ok(await made(() => P.view.paintMesh(P.pane.gl, {}, 900, 600)));
  assert.equal(!!P.calls.old, true, 'the older painter goes on');
  P.hand.down = false;
  P.sync(); P.sync();                                    // (the first is the pane's own last picture of the motion)
  assert.equal(P.view.state().fold, true, 'and at rest it is changed');
  P.hand.down = true; P.calls.old = false;
  assert.ok(P.view.paintMesh(P.pane.gl, {}, 900, 600));
  assert.equal(P.calls.old, false, 'for the next hand too');
});

// (an iPad takes the contexts of a page that was put away. The Scrolls draw nothing by themselves: the picture would have been empty until a hand came, and
// the mirrors, which the pane had left to this painter, would be nobody's)
for (const whose of ['its own', 'the pane\'s']) test(`a context that is lost, ${whose}, asks the page for its picture anew, by the older painter, and has it again when it is back`, async (t) => {
  const P = pageOf(t, '*238');
  P.sync(); await settled(); P.sync();
  assert.equal(P.view.foldsMirrors(), true);
  const cv = whose === 'its own' ? P.made.find((c) => /clocks-fold/.test(c.className)) : P.pane;
  let was = P.asked.length;
  P.hear(cv, 'webglcontextlost');
  assert.ok(P.asked.length > was, 'asked anew');
  assert.equal(P.view.foldsMirrors(), false, 'the pane has the mirrors');
  P.sync();
  assert.equal(P.made.find((c) => /clocks-fold/.test(c.className)).hidden, true);
  assert.equal(!!P.view.state().fold, false);
  was = P.asked.length;
  P.hear(cv, 'webglcontextrestored');
  P.sync(); await settled();
  assert.ok(P.asked.length > was, 'and when its program is there once more');
  assert.equal(P.view.foldsMirrors(), true);
});

// (that painter's mesh has round dots, and a radial view's are long and narrow: there the canvas lays the picture for the pane's shutter)
test('in a radial view the older painter hands the pane a canvas, and no mesh', async (t) => {
  const P = pageOf(t, '*238', { chart: 'log' });
  P.sync();
  P.hand.down = true;                                    // (as while a hand is down when the program comes)
  await settled();
  P.calls.old = false;
  assert.equal(P.view.paintMesh(P.pane.gl, {}, 900, 600), false);
  assert.equal(P.view.paintInto(canvas2D()), true);
  assert.equal(P.calls.old, false, 'nothing of the mesh is drawn');
  const said = P.view.state();
  assert.ok(!said.fold && said.copies > 100 && said.dots > 10, JSON.stringify([said.fold, said.copies, said.dots]));
});

test('a card that cannot make the program keeps the older painter, and the pane its mirrors', async (t) => {
  const P = pageOf(t, '*238', { builds: false }), warn = t.mock.method(console, 'warn', () => {});
  P.sync(); await settled(); P.sync(); await settled();
  assert.equal(P.view.foldsMirrors(), false);
  assert.ok(warn.mock.callCount() >= 1);
  const said = P.view.state();
  assert.equal(!!said.fold, false);
  assert.ok(said.copies > 1000);
});

test('the shader turns a pixel into a place by the folding pass\'s own words', async () => {
  const { DOMAIN_H_FS } = await import('../src/domain-gl-shaders.js');
  assert.ok(DOMAIN_H_FS.includes(SCREEN_TO_Q_GLSL));
});
