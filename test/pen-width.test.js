// The pencil's width on a flat pattern (his note of Mon 7 Dec 2026, 16:04, painting 632 with a finger on a phone:
// "it's way too thick"): no wider than an eighth of the tile's inradius, as on the small hyperbolic tiles.
// The wallpapers of high order (632, 3*3, *333, 4*2, *442, *632) have a narrower bound of their own, the other
// session's of the same evening (viewSplatRadius, "High-order Euclidean wallpapers"; tested in fluid-gl.test.js):
// there that one rules, and this one everywhere else on a flat pattern, where one stroke flooded the tiles as well.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFluidDomain, viewSplatRadius, viewScale, strokeSplats, FLAT_PEN, flatTileInradius } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { fromDisc } from '../src/hyp.js';
import { createFluidLoop, JETS_PEN, JETS_PEN_LOOK, JETS_PEN_LEAST_PX } from '../src/fluid-loop.js';
import { flag, flagDefs, setFlags, resetFlags } from '../src/flags.js';
import { swipeGain, speedAfter } from '../src/swipe-force.js';

const WALLPAPERS = ['o', '2222', '333', '442', '632', '**', '*x', 'xx', '22*', '22x', '2*22', '*2222', '3*3', '*333', '4*2', '*442', '*632'];
const HIGH = ['632', '3*3', '*333', '4*2', '*442', '*632'];      // (the wallpapers whose own, narrower bound rules)
const dom = (sig) => buildFluidDomain(makeModel(parseSignature(sig)));
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
// (the scale a wallpaper opens with on a phone's picture, 426 px across: 45 px to the unit; the screen asks for a
// brush of 11 px there, and the pencil of the Jets is 0.7 of the brush)
const OPEN = { targetPx: 11, scaleE: 45 }, JETS = 0.7;

test('every wallpaper\'s tile has one area, and its inradius is taken as 0.4 of the square root of it', () => {
  for (const sig of WALLPAPERS) {
    const d = dom(sig);
    assert.equal(d.kind, 'E', sig);
    const cell = Math.abs(d.e1[0] * d.e2[1] - d.e1[1] * d.e2[0]), n = Math.max(1, d.syms.length);
    assert.ok(near(cell / n, 2, 1e-9), `${sig}: a tile of area ${cell / n}`);
    assert.ok(near(flatTileInradius(d), 0.4 * Math.SQRT2, 1e-9), `${sig}: inradius ${flatTileInradius(d)}`);
  }
  // (what the 0.4 stands for: the inradius of the shapes a tile of area 2 has)
  const right = (a, b) => (a + b - Math.hypot(a, b)) / 2;
  const a632 = Math.sqrt(4 / Math.sqrt(3)), a442 = 2, side333 = Math.sqrt(8 / Math.sqrt(3));
  const real = [right(a632, a632 * Math.sqrt(3)), right(a442, a442), side333 / (2 * Math.sqrt(3)), 0.5];
  for (const r of real) assert.ok(Math.abs(r - 0.4 * Math.SQRT2) < 0.09, `a real tile's inradius ${r.toFixed(3)} is near ${(0.4 * Math.SQRT2).toFixed(3)}`);
});

test('as a wallpaper opens, the brush stays bounded inside the tile and keeps zoomed-out pencil visibility; the pencil of the Jets is 0.7 of the brush', () => {
  for (const sig of WALLPAPERS) {
    const d = dom(sig), cap = FLAT_PEN * flatTileInradius(d);
    const brush = viewSplatRadius(d, [0.3, 0.2, 1], OPEN), pencil = viewSplatRadius(d, [0.3, 0.2, 1], { ...OPEN, radiusScale: JETS });
    assert.ok(near(pencil, JETS * brush), `${sig}: the pencil ${pencil} is 0.7 of the brush ${brush}`);
    assert.ok(near(brush, cap), `${sig}: the brush ${brush} equals the tile bound ${cap}`);
    // on the phone screen: ~6.1 px brush and ~4.3 px pencil (proportional rather than a < 2.3 px hairline)
    assert.ok(brush * OPEN.scaleE < 6.5 && pencil * OPEN.scaleE < 4.5 && pencil * OPEN.scaleE > 4.0);
    // against the tile: even the full brush leaves >65% of the tile clear (does not flood)
    const tile = Math.SQRT2;
    assert.ok((3.4 * brush) / tile < 0.35, `${sig}: the stroke is ${(3.4 * brush / tile).toFixed(2)} of the tile`);
    assert.ok((3.4 * (OPEN.targetPx / OPEN.scaleE)) / tile > 0.5, 'the screen\'s brush would be over half the tile');
  }
});

test('zoomed in, where the tile is large on the screen, the screen\'s measure rules again; the bound never widens a brush', () => {
  const d = dom('442'), cap = FLAT_PEN * flatTileInradius(d);
  // the two measures meet where 11 px is the bound: 11 / cap px to the unit
  const meet = OPEN.targetPx / cap;
  assert.ok(meet > 75 && meet < 90, `they meet at ${meet.toFixed(0)} px to the unit`);
  for (const k of [20, 45, 70]) assert.ok(near(viewSplatRadius(d, [0, 0, 1], { targetPx: 11, scaleE: k }), cap), `at ${k} px to the unit the tile's bound rules`);
  for (const k of [100, 160, 240, 400, 900]) assert.ok(near(viewSplatRadius(d, [0, 0, 1], { targetPx: 11, scaleE: k }), 11 / k), `at ${k} px to the unit the screen's 11 px rule`);
  // (the pencil of the Jets: 0.7 of either)
  assert.ok(near(viewSplatRadius(d, [0, 0, 1], { targetPx: 11, scaleE: 400, radiusScale: JETS }), (JETS * 11) / 400));
  // (far in, the least a brush is still holds)
  assert.equal(viewSplatRadius(d, [0, 0, 1], { targetPx: 11, scaleE: 1e5 }), 0.006);
  // a brush asked wider than the print's own, the splash of a tap: the bound is wider by as much
  assert.ok(near(viewSplatRadius(d, [0, 0, 1], { ...OPEN, radiusScale: 1.5 }), 1.5 * cap));
});

test('a frieze has the bound too; a rosette, whose fluid is one square, has none', () => {
  for (const sig of ['ii', '22i', '*ii', '*22i', 'i*', 'ix', '2*i']) {
    const d = dom(sig);
    assert.equal(d.kind, 'E', sig);
    const rin = flatTileInradius(d);
    assert.ok(rin > 0.3 && rin < 1.2, `${sig}: inradius ${rin}`);
    assert.ok(near(viewSplatRadius(d, [0.1, 0.1, 1], OPEN), FLAT_PEN * rin), `${sig}: the brush is the tile's bound`);
  }
  for (const sig of ['5.', '*5.']) {
    const d = dom(sig);
    assert.ok(d.rosette, `${sig} is a rosette`);
    assert.equal(flatTileInradius(d), 0);
    // (as it was: the screen's measure, held under the print's own most)
    const most = Math.min(0.32, Math.max(d.splatRadius * 1.8, 0.16));
    assert.ok(near(viewSplatRadius(d, [0.1, 0.1, 1], OPEN), Math.min(most, OPEN.targetPx / OPEN.scaleE)), `${sig}: no bound of a tile`);
  }
  assert.equal(flatTileInradius(null), 0);
  assert.equal(flatTileInradius(dom('3333')), 0);
  assert.equal(flatTileInradius(dom('532')), 0);
});

test('a stroke on a wallpaper is laid with the bounded brush, and one on a large hyperbolic tile as it was', () => {
  const m = makeModel(parseSignature('442')), d = buildFluidDomain(m), cap = FLAT_PEN * flatTileInradius(d);
  const pk = strokeSplats(m, d, { z: [0, 0], p: [0, 0, 1] }, { z: [0.5, 0.2], p: [0.5, 0.2, 1] }, [1, 0.5, 0.1], { ...OPEN, radiusScale: JETS });
  assert.ok(pk.length >= 2 && pk.every((p) => near(p.radius, JETS * cap)), `442: ${pk.length} splats of radius ${pk[0].radius}`);
  // (a stroke of half a unit takes more splats than the wide brush's two or three did: the splats stand 0.45 of a radius apart, eight to a move at most)
  assert.equal(pk.length, 8);
  const mh = makeModel(parseSignature('3333')), dh = buildFluidDomain(mh);
  const rh = viewSplatRadius(dh, fromDisc(0.05, 0.02), { targetPx: 11, scaleAt: () => 102 });
  assert.ok(near(rh, 11 / 102), `3333: the brush is the screen's 11 px (${rh})`);
});

// His note of Fri 11 Dec 2026, 23:05, drawing in the Jets with the pencil on the iPad: "the drawing turbulence are
// kind of diffuse. I want to have it behave more like the jets ... sharper edges ... instead of having a flow go
// from the thing, so maybe it should follow the tip a little bit." A jet's ink is laid narrower than its nozzle's
// push; the pencil's is as wide as its push. The pencil's size is his (the notes above, and 6 and 8 Dec), so the
// pencil is as it was; a stroke CAN be laid with its ink a part of the push's reach (inkScale), never narrower on
// the screen than a line that is seen (inkLeastPx) nor wider than the push, and the address asks for it
// (opt=pen.ink:0.5), for him to try.
const LOOK = JETS_PEN_LOOK;
const TRY = 0.5;                                          // (the ink the address is asked for in his link)
const LEAST = JETS_PEN_LEAST_PX;

test('the Jets\' pencil: its ink is laid narrower than its push, on the plane, the hyperbolic plane and the sphere; a stroke that asks for nothing is as it was', () => {
  // [surface, from, to, the view's scale]
  const cases = [
    ['442', { z: [0, 0], p: [0, 0, 1] }, { z: [0.5, 0.2], p: [0.5, 0.2, 1] }, { targetPx: 20, scaleE: 400 }],
    ['3333', { p: fromDisc(0.05, 0.02) }, { p: fromDisc(0.17, 0.09) }, { targetPx: 20, scaleAt: () => 400 }],
    ['532', { p: [0.05, 0.02, Math.sqrt(1 - 0.05 * 0.05 - 0.02 * 0.02)] }, { p: [0.16, 0.09, Math.sqrt(1 - 0.16 * 0.16 - 0.09 * 0.09)] }, { targetPx: 20, scaleS: 400 }],
  ];
  for (const [sig, from, to, view] of cases) {
    const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m);
    const was = strokeSplats(m, d, from, to, [1, 0.5, 0.1], { ...view, radiusScale: JETS });
    assert.ok(was.length >= 1 && was.every((p) => p.dyeRadius === undefined), `${sig}: no width of its own for the ink where none is asked`);
    for (const ink of [0.3, 0.5, 0.8]) {
      const pk = strokeSplats(m, d, from, to, [1, 0.5, 0.1], { ...view, radiusScale: JETS, inkScale: ink });
      assert.equal(pk.length, was.length, `${sig}: as many splats`);
      assert.ok(pk.every((p, i) => near(p.radius, was[i].radius) && near(p.dyeRadius, ink * p.radius, 1e-12)), `${sig}: the ink ${ink} of the push's reach, the push as it was`);
    }
    // (1 and more, 0 and less: as wide as the push, as it was)
    for (const ink of [1, 1.5, 0, -1, NaN]) assert.ok(strokeSplats(m, d, from, to, [1, 0.5, 0.1], { ...view, radiusScale: JETS, inkScale: ink }).every((p) => p.dyeRadius === undefined), `${sig}: inkScale ${ink} changes nothing`);
  }
});

test('the pencil\'s ink is never a hair on the screen, and never wider than its push', () => {
  const m = makeModel(parseSignature('442')), d = buildFluidDomain(m), from = { z: [0, 0], p: [0, 0, 1] }, to = { z: [0.5, 0.2], p: [0.5, 0.2, 1] };
  assert.ok(LOOK && Object.isFrozen(LOOK) && LEAST > 0, 'the loop names the pencil\'s numbers');
  // (a phone's wallpaper as it opens: 45 px to the unit; the iPad's: some 105; zoomed far in: 900)
  for (const k of [20, 45, 70, 105, 240, 900]) {
    const view = { targetPx: k >= 100 ? 20 : 11, scaleE: k };
    assert.equal(viewScale(d, [0.5, 0.2, 1], view), k);
    const pk = strokeSplats(m, d, from, to, [1, 0.5, 0.1], { ...view, radiusScale: JETS * LOOK.reach, inkScale: TRY, inkLeastPx: LEAST });
    for (const p of pk) {
      const push = p.radius * k, ink = p.dyeRadius * k;
      assert.ok(ink <= push + 1e-9, `at ${k} px to the unit: the ink (${ink.toFixed(2)} px) is no wider than the push (${push.toFixed(2)} px)`);
      assert.ok(ink >= Math.min(push, LEAST) - 1e-9, `at ${k}: the ink is ${ink.toFixed(2)} px, a line that is seen`);
      assert.ok(near(ink, Math.max(TRY * push, Math.min(push, LEAST)), 1e-9), `at ${k}: half the push where that is wide enough`);
    }
  }
  // (on the iPad's picture the pencil is wide enough for the part alone to rule; on a phone's wallpaper the least does)
  const ipad = strokeSplats(m, d, from, to, [1, 0.5, 0.1], { targetPx: 20, scaleE: 240, radiusScale: JETS * LOOK.reach, inkScale: TRY, inkLeastPx: LEAST })[0];
  assert.ok(near(ipad.dyeRadius, TRY * ipad.radius, 1e-12) && ipad.dyeRadius * 240 > LEAST, `the iPad: ${(ipad.dyeRadius * 240).toFixed(2)} px`);
  const phone = strokeSplats(m, d, from, to, [1, 0.5, 0.1], { ...OPEN, radiusScale: JETS * LOOK.reach, inkScale: TRY, inkLeastPx: LEAST })[0];
  assert.ok(near(phone.dyeRadius * OPEN.scaleE, LEAST, 1e-9) && phone.radius * OPEN.scaleE > 3, `a phone: push ${(phone.radius * OPEN.scaleE).toFixed(2)} px, ink ${(phone.dyeRadius * OPEN.scaleE).toFixed(2)} px`);
  // (no view's scale known: the part alone)
  assert.equal(viewScale(d, [0, 0, 1], null), 0);
  assert.equal(viewScale(null, [0, 0, 1], OPEN), 0);
});

/**
 * The Jets' loop on a page that draws nothing, with a card that cannot read its picture back (so a stroke's colour is
 * the wheel's, at once). `stroke(id, fast)` lays one stroke of the hand from `from` to `to` (fast: 60 px in 10 ms) and
 * gives what the loop says the stroke was laid with (painted(): the radius of its push, of its ink, its force);
 * `slow(id)` lays one of 6 px in 100 ms, whose push is below 1.
 */
function pencilLoop(sig, view) {
  let id = 1;
  const names = new Map(), known = {
    getExtension: () => ({}), getParameter: () => 16384, getError: () => 0, isContextLost: () => false,
    getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '', getUniformBlockIndex: () => 0,
    shaderSource: (sh, src) => { sh.uniforms = [...src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[[^\]]+\])?\s*;/g)].map((m) => m[1]); },
    attachShader: (p, sh) => { p.uniforms = [...new Set([...(p.uniforms || []), ...(sh.uniforms || [])])]; },
    getProgramParameter: (p, what) => (what === gl.ACTIVE_UNIFORMS ? (p.uniforms || []).length : true),
    getActiveUniform: (p, i) => ({ name: p.uniforms[i] }), getUniformLocation: (p, name) => ({ name }),
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    fenceSync: undefined, clientWaitSync: undefined, getBufferSubData: undefined,
  };
  const gl = new Proxy(known, {
    get(t, k) {
      if (k in t || typeof k !== 'string') return t[k];
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) { if (!names.has(k)) names.set(k, 0x4000 + names.size); return names.get(k); }
      return k.startsWith('create') ? () => ({ id: id++ }) : () => {};
    },
  });
  const canvas = { style: {}, width: 0, height: 0, setAttribute() {}, getAttribute() {}, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? gl : null) };
  const before = globalThis.document;
  globalThis.document = { createElement: () => canvas };
  const m = makeModel(parseSignature(sig));
  const state = { print: 'jets' };
  const loop = createFluidLoop({
    canvas: { parentElement: { insertBefore() {} }, setAttribute() {} }, getModel: () => m, getPrintKind: () => state.print, getChartKind: () => 'disc',
    getUhpAngle: () => 0, isDark: () => true, isShown2: () => true, isDecomposing: () => false, request: () => {},
    getDisc: () => ({ rect: () => ({ width: view.W, height: view.H }), stop: () => {}, paintView: () => view, toPoint: () => null }),
  });
  loop.applyOnLoad();
  const from = { z: [0, 0], p: [0, 0, 1] }, to = { z: [0.5, 0.2], p: [0.5, 0.2, 1] };
  let t = 1000;
  const stroke = (pid, fast = false) => {
    if (fast) {
      t += 500;
      loop.onPaintStart(from, pid, [100, 100], t);
      loop.onPaintMove(from, to, pid, [160, 100], t + 10);
    } else {
      loop.onPaintStart(from, pid);
      loop.onPaintMove(from, to, pid);
    }
    loop.onPaintEnd(pid, false, to);
    return loop.painted();
  };
  const slow = (pid) => {
    t += 500;
    loop.onPaintStart(from, pid, [100, 100], t);
    loop.onPaintMove(from, to, pid, [106, 100], t + 100);
    loop.onPaintEnd(pid, false, to);
    return loop.painted();
  };
  // (what a stroke laid with `brush` is: the last splat's push, its ink, as strokeSplats lays it)
  const laid = (brush) => { const sp = strokeSplats(m, loop.getDomain(), from, to, [1, 0.5, 0.1], { ...view, ...brush }); const last = sp[sp.length - 1]; return { radius: last.radius, inkRadius: last.dyeRadius || last.radius }; };
  // (the push of the fast stroke: 60 px in 10 ms, the picture's least side its measure, swipe-force.js)
  const fastPush = swipeGain(speedAfter(null, 60, 10), Math.min(view.W, view.H));
  // (and of the slow one: 6 px in 100 ms)
  const slowPush = swipeGain(speedAfter(null, 6, 100), Math.min(view.W, view.H));
  return { loop, state, stroke, slow, laid, fastPush, slowPush, restore() { if (before === undefined) delete globalThis.document; else globalThis.document = before; } };
}

test('the pencil is as he approved it; the address can ask for a narrower ink, in the Jets alone; a tool may try other numbers', () => {
  assert.deepEqual(LOOK, { ink: 1, reach: 1, push: 1 }, 'the pencil\'s ink is as wide as its push, and its push as it was');
  assert.ok(Object.isFrozen(LOOK), 'and stays so');
  assert.ok(LEAST >= 2 && LEAST <= 3.5, `the least ${LEAST} px`);
  const def = flagDefs()['pen.ink'];
  assert.ok(def && def.def === 1 && def.type === 'number' && def.min === 0.3 && def.max === 1, `the option is the ink's part of the push, 1 where it is not asked for, never a thread (${JSON.stringify(def)})`);
  const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-12, `${what}: ${a} against ${b}`);
  const pen = pencilLoop('442', { W: 800, H: 600, targetPx: 20, scaleE: 240, originScale: 200 });
  try {
    resetFlags();
    pen.loop.setMode('draw');
    const is = (got, brush, force, what) => {
      const want = pen.laid(brush);
      near(got.radius, want.radius, `${what}: the push`);
      near(got.inkRadius, want.inkRadius, `${what}: the ink`);
      near(got.force, force, `${what}: the force`);
    };
    assert.ok(pen.fastPush > 1.5, `a fast stroke pushes harder (${pen.fastPush})`);
    // the Jets' pencil has them, and every stroke of the hand is laid with them
    is(pen.stroke(1), { radiusScale: JETS_PEN, forceScale: 1, inkScale: 1, inkLeastPx: LEAST }, 1, 'the Jets, as approved');
    is(pen.stroke(2, true), { radiusScale: JETS_PEN, forceScale: pen.fastPush, inkScale: 1, inkLeastPx: LEAST }, pen.fastPush, 'the Jets, a fast stroke');
    // (and a slow one pushes by its own push, below 1: swipe-force.js)
    assert.ok(pen.slowPush > 0 && pen.slowPush < 1, `a slow stroke pushes less (${pen.slowPush})`);
    is(pen.slow(9), { radiusScale: JETS_PEN, forceScale: pen.slowPush, inkScale: 1, inkLeastPx: LEAST }, pen.slowPush, 'the Jets, a slow stroke');
    // the address asks for a narrower ink (opt=pen.ink:0.5), never a thread, never wider than the push
    setFlags({ 'pen.ink': TRY });
    is(pen.stroke(3), { radiusScale: JETS_PEN, forceScale: 1, inkScale: TRY, inkLeastPx: LEAST }, 1, 'the Jets, the address\'s ink');
    setFlags({ 'pen.ink': 0.1 });
    assert.equal(flag('pen.ink'), 0.3, 'never a thread');
    is(pen.stroke(4), { radiusScale: JETS_PEN, forceScale: 1, inkScale: 0.3, inkLeastPx: LEAST }, 1, 'the Jets, the thinnest ink');
    setFlags({ 'pen.ink': 2 });
    assert.equal(flag('pen.ink'), 1, 'never wider than the push');
    resetFlags();
    // jetsTune({ pen }) tries others: each of the three above 0, at most 4; and the tool's ink rules over the address's
    const tried = pen.loop.jetsTune({ pen: { ink: 0.6, reach: 1.25, push: 0.75 } }).pen;
    assert.deepEqual(tried, { ink: 0.6, reach: 1.25, push: 0.75 }, 'a tool tries other numbers');
    setFlags({ 'pen.ink': TRY });
    is(pen.stroke(5, true), { radiusScale: JETS_PEN * 1.25, forceScale: pen.fastPush * 0.75, inkScale: 0.6, inkLeastPx: LEAST }, pen.fastPush * 0.75, 'the Jets, a tool\'s pencil');
    resetFlags();
    assert.deepEqual(pen.loop.jetsTune({ pen: { ink: 0, reach: -1, push: 'x' } }).pen, tried, 'nothing at or below 0, nor what is no number');
    assert.deepEqual(pen.loop.jetsTune({ pen: { ink: 9, reach: '2', push: 4.5 } }).pen, { ink: 4, reach: 2, push: 4 }, 'at most 4');
    assert.deepEqual(pen.loop.jetsTune({ pen: { ...LOOK } }).pen, { ...LOOK }, 'and back as he approved it');
    is(pen.stroke(6), { radiusScale: JETS_PEN, forceScale: 1, inkScale: 1, inkLeastPx: LEAST }, 1, 'the Jets, as approved again');
    // another print's brush is as it was: the whole brush, pushed by the hand alone, its ink as wide as its push,
    // whatever the address and a tool asked of the Jets' pencil
    pen.loop.jetsTune({ pen: { ink: 0.6, reach: 1.25, push: 0.75 } });
    setFlags({ 'pen.ink': TRY });
    // (told by its name, as the page tells it, print-apply.js. No name is no print of the fluid's: since Wed 16 Dec 2026 the loop then puts its engine and its piece away, and there is nothing to lay a stroke on)
    pen.state.print = 'fluid'; pen.loop.applyOnPrintChange('fluid', true); pen.loop.setMode('draw');
    is(pen.stroke(7), { radiusScale: 1, forceScale: 1 }, 1, 'the Fluid print');
    is(pen.stroke(8, true), { radiusScale: 1, forceScale: pen.fastPush }, pen.fastPush, 'the Fluid print, a fast stroke');
    assert.equal(pen.loop.painted().inkRadius, pen.loop.painted().radius, 'the Fluid print\'s ink is as wide as its push');
    is(pen.slow(10), { radiusScale: 1, forceScale: pen.slowPush }, pen.slowPush, 'the Fluid print, a slow stroke');
  } finally {
    pen.restore();
    resetFlags();
  }
  // (on a phone's wallpaper as it opens the least rules the address's ink: the stroke is laid with it)
  const phone = pencilLoop('442', { W: 426, H: 900, ...OPEN, originScale: 45 });
  try {
    resetFlags();
    phone.loop.setMode('draw');
    setFlags({ 'pen.ink': TRY });
    const got = phone.stroke(1), want = phone.laid({ radiusScale: JETS_PEN, forceScale: 1, inkScale: TRY, inkLeastPx: LEAST });
    assert.ok(Math.abs(got.inkRadius - want.inkRadius) <= 1e-12 && Math.abs(got.radius - want.radius) <= 1e-12, `a phone: push ${got.radius}, ink ${got.inkRadius}`);
    assert.ok(Math.abs(got.inkRadius * OPEN.scaleE - LEAST) < 1e-9 && got.inkRadius > TRY * got.radius, `a phone: the ink is the least seen (${(got.inkRadius * OPEN.scaleE).toFixed(2)} px)`);
  } finally {
    phone.restore();
    resetFlags();
  }
});
