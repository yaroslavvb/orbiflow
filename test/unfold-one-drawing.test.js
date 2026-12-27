// One picture of Unfold's sheet is one drawing of it, whatever the beat asked it for.
//
// The telemetry of Wed 23 Dec 2026: with the Jets on *642 and Unfold open his laptop lost 111 pictures in 11 s. Three parts of the page
// each had the sheet drawn in one beat: the loop's stage that had painted the print (which sent all of the sheet to the card again as
// well), the Surface's eye that a hand had turned, and the journey's own step. The Surface under the sheet, which nobody sees then, took
// every picture of the print too. And since each of those counted as another surface to the shutter, a turn of the sheet under the
// Jets was a row of sharp copies.
//
// The class: every way in which a beat asks for the sheet (a print painted anew, a turn of the eye, a step of the journey, the strip's
// thumb, each with each), at rest and in a play, whichever of the page's two loops comes first, on surfaces of every geometry, in a
// print and in plain paper. The view runs here as page-guests.js makes it, with its renderer, on a WebGL that draws nothing and counts
// what it is asked for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProxyMockGl } from './_gl-mock.js';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { unfoldKeyOf } from './_unfold-start-helpers.js';
import { createUnfoldView } from '../src/unfoldview.js';
import { createRenderer } from '../src/vendor/zipper/render3d.js';
import { LINE_STRIDE } from '../src/vendor/zipper/render3d-lines.js';
import { createStage3 } from '../src/gl3.js';
import { createUnfoldSeamMeter } from '../src/unfold-seam-meter.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { exposureSteps } from '../src/exposure.js';
import { requestFrame, isFrameHandoverPending } from '../src/ahead.js';
import { makeModel, parseSignature, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { wornShape } from '../src/skin-sheet.js';
import { skinPrint } from '../src/skin-print.js';

const calm = { matches: false, addEventListener() {} };
/** An element of the page, as much of it as the view and its renderer touch. fire: what it listens for happens. */
function element(own = {}) {
  const attrs = new Map(), heard = new Map();
  return {
    style: { setProperty() {} }, dataset: {}, clientWidth: 800, clientHeight: 600, offsetTop: 540,
    addEventListener(type, f) { heard.set(type, [...(heard.get(type) || []), f]); },
    setAttribute: (k, v) => attrs.set(k, v), getAttribute: (k) => attrs.get(k) ?? null, hasAttribute: (k) => attrs.has(k), removeAttribute: (k) => attrs.delete(k),
    querySelectorAll: () => [], closest: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    fire(type, own) { for (const f of heard.get(type) || []) f({ type, preventDefault() {}, stopPropagation() {}, ...own }); },
    ...own,
  };
}
/** A canvas whose WebGL counts: arrays sent (geometry, and the latest of them), pictures taken, mipmaps, and which picture the last drawing onto the canvas was made with. */
function countingCanvas(refuses = false) {
  const gl = createProxyMockGl(), n = { geometry: 0, sent: null, taken: 0, mipmaps: 0, last: null, shown: null };
  let target = null;
  if (refuses) { const { getProgramParameter } = gl; gl.getProgramParameter = (p, what) => what !== gl.LINK_STATUS && getProgramParameter(p, what); }
  gl.bindFramebuffer = (_, f) => { target = f; };
  gl.bufferData = (to, data, usage, from = 0, length) => { n.geometry++; n.sent = data?.slice?.(from, from + (length ?? data.length)); };
  gl.generateMipmap = () => { n.mipmaps++; };
  gl.texSubImage2D = (...a) => { const s = a.at(-1); if (s && 'picture' in s) { n.taken++; n.last = s.picture; } };
  for (const f of ['drawElements', 'drawArrays', 'drawArraysInstanced', 'drawElementsInstanced']) gl[f] = () => { if (!target) n.shown = n.last; };
  const canvas = element({ width: 0, height: 0, getContext: (k) => (k === 'webgl2' ? gl : null) });
  gl.canvas = canvas;
  return { canvas, n };
}
/** The page's clock, and as much of its window as is asked for. */
function pageClock(document = undefined) {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']);
  const page = swapGlobals({ window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => calm }, ...(document && { document }) });
  return { clock, restore() { clock.uninstall(); page.restore(); } };
}
/** The page about it with the card of its controls over the right of the picture (open-space.js), until its bars are put away. */
const documentWith = (bars) => ({
  documentElement: { classList: { contains: (c) => c === 'bleed' || (c === 'full' && bars.away) } }, getElementById: () => null,
  querySelector: () => element({ getBoundingClientRect: () => ({ left: 500, width: 300 }) }), createElement: () => element({ firstChild: { style: {} } }),
});
const figureOf = (m) => { const v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }; return pose(build(v), v); };

/** The figure whose print the sheet of paper can wear, as the page asks for it (page-guests.js, coat): one with a sheet of its own (skin-cross.js) has no place on Unfold's flat tile, and the paper stays as it is. */
const coatOf = (m) => { const worn = wornShape(m); return worn && worn.mesh.at(1).tile ? worn : null; };

/** Unfold open on a surface, with the page's loop beside it: beat() is one beat of the page. bars: with the page's card beside the picture, its marks over it, and the page's own stage under it. */
function openSheet(sig, { at = 1, bars = null, refuses = false } = {}) {
  const { clock, restore } = pageClock(bars && documentWith(bars));
  const m = makeModel(parseSignature(sig)), shape = coatOf(m), rule = shape && skinPrint(m, 'quotient'), fig = { pose: shape?.sheet.pose ?? figureOf(m), feats: featuresOf(m) };
  const { canvas, n } = countingCanvas(refuses), figure = element(), range = element({ min: 0, max: 1, value: 0 }), picture = { picture: 0, width: 64, height: 64 }, told = [];
  let angle = 0, jumps = 0, want = {}, turnOf = 0, inLoop = 0, looks = 0, framed = null, stage = null;
  const marks = [];
  const meter = createUnfoldSeamMeter({ inspect: () => ({ expected: 1, missing: 0, faint: 0, sites: [{}] }), probe: (gl, w, h, sites, done) => { looks++; done({ sampled: 1, weak: 0 }); } });
  const view = createUnfoldView({ root: element(), canvas, labels: bars && element({ appendChild: (el) => marks.push(el) }), nav: element(), next: element(), scrub: element(), range, under: [figure] }, {
    onFrame: (t) => told.push(t),
    host: {
      figure: () => fig, frame: (f) => { framed = f; if (f) stage?.frame(f.c, f.r, true, { defer: true, cut: true }); }, inspectSeams: meter.frame, moving: () => !!want.coast,
      camera: () => ({ ...(stage?.camera() ?? { q: [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)], target: [...(framed?.c ?? fig.pose.centre)], radius: framed?.r ?? fig.pose.radius, zoom: 1, fov: 0.5, margin: 1.02, openAspect: 4 / 3 }), jumps }),
      wear: () => (!shape ? null : want.rule ? { key: 'a rule', shape, rule, cell: null, picture: null } : { key: 'picture ' + picture.picture, shape, rule: null, cell: null, picture }),
    },
  });
  // (as page-loop.js has it: the print is painted, the stage takes its turn, and the sheet is drawn for the two)
  const paint = () => {
    if (want.print) { picture.picture++; view.wearAnew(); }
    if (want.turn) angle += 0.06;
    if (want.jump) { angle -= 1; jumps++; }
    if (want.turn && stage) { stage.view = { ...stage.view, az: angle }; stage.request(); } else if (want.turn) view.eye();
    stage?.tick(clock.now(), { draw: true, stepSec: 1 / 60 });
  };
  if (bars) { stage = createStage3(countingCanvas().canvas, null, { loop: { request() {} }, pacer: createMotionPacer({ rate: '60hz' }), onChange: () => view.eye() }); stage.veil(true); stage.render(clock.now()); }
  /** The page's loop, from now on the last to ask for the browser's next frame. */
  function run() {
    const mine = ++turnOf;
    const loop = () => { if (mine !== turnOf) return; requestFrame(loop); const was = told.length; view.once(paint); inLoop = told.length - was; };
    requestFrame(loop);
  }
  async function step(asked = {}) {
    want = asked;
    if (asked.strip !== undefined) { range.value = String(asked.strip); range.fire('input'); }
    if (asked.away !== undefined) { bars.away = asked.away; stage.invalidateRect(); }
    clock.frame();
    while (isFrameHandoverPending()) await new Promise((r) => setImmediate(r));
  }
  /** One beat: what the hand does (asked.strip: the thumb to that place; asked.coast: the turn goes on by itself; asked.jump: the view is set, by a key or an address; asked.away: the page's bars, away or back), then both loops in one task, in the order in which they asked. -> what it cost, and what the shutter said */
  async function beat(asked = {}) {
    const before = { ...n, frames: view.state().stats.frames, told: told.length, looks };
    await step(asked);
    const { stats, blur } = view.state();
    return { drawings: stats.frames - before.frames, geometry: n.geometry - before.geometry, taken: n.taken - before.taken, mipmaps: n.mipmaps - before.mipmaps,
      why: blur.why, moments: stats.moments, told: told.length - before.told, inLoop, looks: looks - before.looks, newest: !shape || n.shown === picture.picture };
  }
  const beats = async (k, asked) => { const all = []; for (let i = 0; i < k; i++) all.push(await beat(asked)); return all; };
  assert.equal(view.open(unfoldKeyOf(m), { at }), true, sig);
  /** Where the sheet and its marks stand. */
  const stands = () => { const { view: eye, room } = view.state(); return { eye, room, marks: marks.filter((el) => el.style.visibility !== 'hidden').map((el) => el.style.transform) }; };
  return { view, beat, step, beats, run, wears: !!shape, rules: !!rule, canvas, figure, stands, sent: () => n.sent, close() { turnOf++; view.close({ now: true }); restore(); } };
}
/** test() over surfaces, each with a sheet of its own. */
const onEach = (sigs, name, opts, run) => test(name, async () => { for (const sig of sigs) { const u = openSheet(sig, opts); try { await run(u, sig); } finally { u.close(); } } });
const total = (all, k) => all.reduce((s, b) => s + b[k], 0);

const SURFACES = ['*642', '246', '532', '2*22', '22x', '3*x', '5.', '22i'], WORN = SURFACES.filter((sig) => coatOf(makeModel(parseSignature(sig))));
const ASKS = [{ print: true }, { turn: true }, { print: true, turn: true }, {}], COAST = { turn: true, coast: true };
const words = (a) => [a.print && 'a print', a.turn && (a.coast ? 'a turn that goes on from a hand' : 'a turn')].filter(Boolean).join(' and ') || 'nothing';

onEach(SURFACES, 'at rest a beat draws the sheet once for the print, the turn, or both, and sends no geometry for the print', { at: 1 }, async (u, sig) => {
  u.run();
  await u.beats(3);
  // (a sheet that one can see through has its triangles sorted for each view of it)
  const sorted = (await u.beats(3, { turn: true })).at(-1).geometry;
  for (const asked of ASKS) {
    const [, ...all] = await u.beats(4, asked), print = !!(asked.print && u.wears), title = `${sig}, ${words(asked)}`;
    for (const b of all) {
      // (nothing asked, after a turn: the still that follows a motion, once, is the renderer's own)
      assert.ok(b.drawings === 1 || (!b.drawings && !print && !asked.turn), `${title}: ${b.drawings} drawings`);
      assert.equal(b.geometry, asked.turn ? sorted : 0, `${title}: geometry sent again`);
      assert.deepEqual([b.taken, b.mipmaps], print ? [1, 2] : [0, 0], `${title}: the print taken and laid once`);
      assert.ok(b.newest, `${title}: the newest print is on the sheet`);
      if (asked.turn) assert.ok(!b.why && b.moments > 1, `${title}: the turn is exposed (${b.why || b.moments})`);
    }
  }
  assert.equal(total((await u.beats(20)).slice(-10), 'drawings'), 0, `${sig}: and at rest nothing is drawn`);
});

onEach(WORN, 'before the journey\'s first step, where the figure stands alone, the sheet is clear: no next picture and no turn has it drawn, and the first step has the newest of both', { at: 0 }, async (u, sig) => {
  u.run();
  await u.beats(20);
  // (a surface that is its own tile, a plate between mirrors, has its sheet in sight from the start)
  const clear = sig !== '*642';
  assert.equal(u.view.clear(), clear, sig);
  for (const asked of ASKS) for (const b of (await u.beats(4, asked)).slice(1)) if (clear) assert.deepEqual([b.drawings, b.taken, b.geometry], [0, 0, 0], `${sig}, ${words(asked)}`);
  // (a print of another kind is laid all the same: the first step would have to make its texture. A rosette has none that is a rule: skin-print.js)
  if (u.rules) for (const [kind, laid] of [[{ print: true, rule: true }, 1], [{ print: true }, 2]]) { const b = await u.beat(kind); assert.deepEqual([b.drawings, b.mipmaps], [1, laid], `${sig}, ${kind.rule ? 'a rule' : 'and a picture again'}`); }
  if (clear) assert.equal(total(await u.beats(3, { print: true }), 'drawings'), 0, `${sig}: and its next pictures are not`);
  u.view.play('pattern');
  let first = null;
  for (let k = 0; k < 4; k++) { const b = await u.beat({ print: true, turn: true }); if (b.drawings) first ??= b; }
  assert.deepEqual([first?.drawings, first?.newest, u.view.clear()], [1, true, false], `${sig}: the first step`);
  if (clear) assert.equal(first.moments, 0, `${sig}: it is drawn sharp, not smeared from where the eye was when the sheet was last drawn`);
  u.view.pause();
  const seen = u.view.state().view;
  u.view.to(u.view.pos());
  assert.deepEqual(u.view.state().view, seen, `${sig}: through the eye as it stands`);
});

for (const first of ['the loop', 'the journey']) onEach(SURFACES, `in a play each beat draws the sheet once, ${first} first, and what a hand turns is exposed over the journey's step, where a key's jump is sharp`, { at: 0 }, async (u, sig) => {
  for (const j of [0, 0.3, 0.8]) {
    u.view.to(j);
    u.run();
    u.view.play('pattern');
    if (first === 'the journey') u.run();
    await u.beats(3);
    const step = (await u.beat()).geometry;
    for (const asked of [{ print: true }, COAST, { print: true, ...COAST }, { turn: true }, {}]) {
      const [, ...all] = await u.beats(3, asked), title = `${sig} at ${j}, ${words(asked)}`;
      for (const b of all) {
        assert.equal(b.drawings, 1, `${title}: ${b.drawings} drawings`);
        assert.equal(b.told, 1, `${title}: the page is told of one picture`);
        // (the step before the loop: the picture is drawn, and told of, as the loop's stage ends, before the loop makes its books)
        assert.equal(b.inLoop, first === 'the journey' ? 1 : 0, `${title}: drawn as soon as both have come`);
        assert.ok(b.geometry <= step, `${title}: ${b.geometry} arrays sent, ${step} for a step`);
        assert.ok(b.newest, `${title}: the newest print is on the sheet`);
        if (asked.coast) assert.ok(!b.why && b.moments > 1, `${title}: the turn is exposed (${b.why || b.moments})`);
        else assert.equal(b.moments, 0, `${title}: the journey's own step is drawn sharp, and so is a turn that no hand has made`);
      }
    }
    u.view.pause();
    await u.beats(2);
  }
});

onEach(WORN, 'the strip\'s thumb: each step is drawn once, with the print where one flows, and none is left undrawn', { at: 0 }, async (u, sig) => {
  u.run();
  await u.beats(2);
  // (0.05 to 0.95: the first leg, the sheet, and the copies of the tile)
  for (const [title, asked] of [['a still print', {}], ['a print that flows', { print: true }], ['a print that has just stood still', {}], ['the figure going on from a hand', COAST], ['that under a print that flows', { print: true, ...COAST }]]) {
    if (asked.print || asked.turn) await u.beats(2, asked);
    const sharp = [];
    for (let k = 1; k < 20; k++) {
      const b = await u.beat({ ...asked, strip: k / 20 });
      assert.equal(b.drawings, 1, `${sig}, ${title}, at ${k / 20}: ${b.drawings} drawings`);
      assert.ok(b.newest, `${sig}, ${title}, at ${k / 20}: the newest print is on the sheet`);
      assert.ok(Math.abs(u.view.pos() - k / 20) < 0.05, `${sig}: the thumb's place`);
      if (!(b.moments > 1)) sharp.push(k / 20);
    }
    // (sharp all the same: the first step, and the one where the copies of the tile, another surface, take the sheet's place)
    if (asked.turn) assert.ok(sharp.length <= 2, `${sig}, ${title}: the turn is exposed, but at ${sharp.join(', ')}`);
  }
});

onEach(['*642', '22x'], 'a hand that had stood still, and turns the figure and lets go between two pictures: that turn is exposed too, and one that no hand made is not', { at: 1 }, async (u, sig) => {
  u.run();
  for (const print of [false, true]) {
    u.figure.fire('pointerdown', { pointerId: 1 });
    await u.beats(20, { print });
    u.figure.fire('pointermove', { pointerId: 1 }); u.figure.fire('pointerup', { pointerId: 1 });
    const thrown = await u.beat({ print, turn: true });
    assert.ok(thrown.moments > 1, `${sig}: ${thrown.why}`);
    // (a pointer that passes over it with nothing pressed leads nothing)
    await u.beats(20, { print });
    u.figure.fire('pointermove', { pointerId: 2 });
    assert.equal((await u.beat({ print, turn: true })).moments, 0, sig);
    await u.beats(20, { print });
  }
});

onEach(SURFACES, 'a view that is set, by a key or an address, is drawn sharp also as the figure goes on from a hand, and the next turn is exposed again', { at: 1 }, async (u, sig) => {
  u.run();
  for (const play of [false, true]) {
    if (play) { u.view.to(0.3); u.view.play('pattern'); }
    for (const print of [false, true]) {
      const turn = { print, ...COAST }, title = `${sig}, ${print ? 'under a print that flows' : 'a still print'}, ${play ? 'in a play' : 'at rest'}`;
      const [, before] = await u.beats(2, turn), set = await u.beat({ ...turn, jump: true }), after = await u.beat(turn);
      assert.deepEqual([before.moments > 1, set.moments, after.moments > 1], [true, 0, true], title);
      assert.equal(set.drawings, 1, title);
    }
    if (play) u.view.pause();
  }
});

test('the stage counts the views that are set, by a key or an address, and no turn of a hand, no zoom and no frame', () => {
  const { clock, restore } = pageClock();
  try {
    const { canvas } = countingCanvas(), S = createStage3(canvas, null, { loop: { request() {} }, pacer: createMotionPacer({ rate: '60hz' }) });
    S.veil(true);
    const eye = () => { const { jumps, ...where } = S.camera(); return { jumps, where: JSON.stringify(where) }; };
    /** What `act` made of the view, half a second later. */
    const after = (act) => { const was = eye(); act(); for (let k = 0; k < 30; k++) { clock.tick(17); S.render(clock.now()); } const now = eye(); return [now.where !== was.where, now.jumps !== was.jumps]; };
    for (const [title, set] of [['an address', () => { S.view = { az: 1, el: 0.2, zoom: 1.3 }; }], ['the round key', () => S.resetView()], ...['ArrowUp', '+', '0'].map((key) => [`the key ${key}`, () => canvas.fire('keydown', { key })])])
      assert.deepEqual(after(set), [true, true], `${title}: a jump`);
    for (const [title, go] of [['two fingers', () => canvas.fire('wheel', { deltaX: 40, deltaY: 10, deltaMode: 0 })], ['the strip\'s zoom', () => S.zoomBy(1.2)], ['another frame', () => S.frame([0, 0, 1], 3, true, { cut: true })]])
      assert.deepEqual(after(go), [true, false], `${title}: none`);
  } finally { restore(); }
});

test('the page\'s bars go, and come back: the sheet has another part of the canvas in one sharp drawing, its marks at their points and the room that a view drawn anew has', async () => {
  for (const sig of ['*642', '2*22', '532']) {
    const u = openSheet(sig, { at: 1, bars: { away: false } });
    try {
      u.run();
      for (const [title, asked, play] of [['at rest', {}], ['under a print that flows', { print: true }], ['as the figure goes on from a hand', { print: true, ...COAST }], ['in a play', { print: true, ...COAST }, true]]) {
        if (play) { u.view.to(0.3); u.view.play('pattern'); }
        await u.beats(4, asked);
        for (const away of [true, false]) {
          const was = u.stands(), b = await u.beat({ ...asked, away }), now = u.stands();
          assert.deepEqual([b.drawings, b.moments], [1, 0], `${sig}, ${title}, the bars ${away ? 'away' : 'back'}: one drawing, and a jump`);
          assert.ok(now.marks.length > 1 && now.marks.every((m, i) => m !== was.marks[i]) && now.room !== was.room, `${sig}, ${title}: the marks and the room are others`);
          if (play) u.view.pause();
          u.view.to(u.view.pos());
          assert.deepEqual(now, u.stands(), `${sig}, ${title}, the bars ${away ? 'away' : 'back'}: where a view drawn anew has them`);
          if (play) u.view.play('pattern');
          await u.beats(3, asked);
        }
        if (play) u.view.pause();
      }
    } finally { u.close(); }
  }
});

onEach(['532', '2*22', '22x', '3*x'], 'a place of the journey has one picture, wherever one comes from: its dashed lines too', { at: 1 }, async (u, sig) => {
  let longest = 0;
  for (const j of [0.5, 0.2]) {
    // (the lines are the last to be sent; each piece of them says how long a dash and its gap are)
    const [first, again] = [0, 1].map(() => { u.view.to(j); return u.sent().filter((_, i) => i % LINE_STRIDE === 21); });
    assert.deepEqual(first, again, `${sig} at ${j}`);
    longest = Math.max(longest, ...first);
  }
  assert.ok(longest > 0, `${sig}: there are dashes`);
});

onEach(['*642', '22x'], 'the card is asked how the lines look once as the sheet comes to rest, and not again for a print that flows over it', { at: 1 }, async (u, sig) => {
  const flow = { print: true }, looks = async (k, asked) => total(await u.beats(k, asked), 'looks');
  u.run();
  await u.beats(60, flow);
  assert.equal(await looks(60, flow), 0, `${sig}: a second of the print over the sheet`);
  assert.equal(await looks(5, { print: true, turn: true }) + await looks(30, flow), 0, `${sig}: nor for a turn of it`);
  let moving = 0;
  for (let k = 0; k < 30; k++) moving += (await u.beat({ ...flow, strip: 0.6 + k / 100 })).looks;
  assert.deepEqual([moving, await looks(40, flow)], [0, 1], `${sig}: not under the thumb, and once when it rests`);
  u.view.play('surface');
  assert.equal(await looks(20, flow), 0, `${sig}: not in a play`);
  u.view.pause();
  assert.equal(await looks(40, flow), 1, `${sig}: and once when it stands`);
  await u.beats(20);
  await u.beats(5, { turn: true });
  assert.equal(await looks(30), 1, `${sig}: under a still print the picture after a turn is looked at, as before`);
});

test('the shutter takes a turn that is said to be one over a step of the same surface, and no other surface or print for a step', () => {
  const { clock, restore } = pageClock();
  try {
    const { canvas } = countingCanvas(), R = createRenderer(canvas, {}), square = Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0), indices = [0, 1, 2, 0, 2, 3];
    const surface = () => R.setSurface({ positions: square, indices, uv: Float32Array.of(0, 0, 1, 0, 1, 1, 0, 1) }), line = { points: Float32Array.of(-1, 0, 0, 1, 0, 0), width: 2 };
    let angle = 0;
    /** The next frame, after `change`, with the view turned and `said` of it: what became of the turn. */
    const turned = (change, said) => { clock.tick(200); R.render(); clock.tick(16); change?.(); angle += 0.1; R.setView({ q: [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)], zoom: 1 }, said); R.render(); const { why, moments } = R.blurInfo(); return why || moments > 1; };
    surface();
    const step = () => R.updatePositions(square), lines = () => R.setLines([line]), colours = () => R.setStyle({ front: '#112233' }), marks = () => R.setMarkers([{ p: [0, 0, 0], color: [1, 0, 0] }]);
    for (const [title, change] of [['nothing else', null], ['its points', step], ['its lines', lines], ['its colours', colours], ['its markers, as a zip that plays has them', marks], ['all four', () => { step(); lines(); marks(); colours(); }]]) {
      assert.equal(turned(change, 'move'), true, `${title}: exposed`);
      assert.equal(turned(change), change ? 'content' : 'cut', `${title}, and nothing said of the turn: sharp`);
      assert.equal(turned(change, 'cut'), change ? 'content' : 'cut', `${title}, and a jump: sharp`);
    }
    for (const [title, change] of [['another surface', surface], ['another print', () => R.setStyle({ print: { mode: 4, tex: {}, box: [0, 0, 1, 1] } })], ['no print', () => R.setStyle({ print: null })]])
      assert.equal(turned(change, 'move'), 'content', `${title}: sharp`);
    // (what was said holds for one frame, and is not kept for the next)
    turned(null, 'move');
    assert.equal(turned(step), 'content');
    // (and who lays signs over it is told before a picture that is exposed, and not before a sharp one: they go with what has just moved)
    const told = []; R.onExpose(() => told.push('before')); R.onDraw(() => told.push('after'));
    turned(step, 'move'); assert.deepEqual(told.splice(0), ['after', 'before', 'after']);
    turned(step); assert.deepEqual(told, ['after', 'after']);
  } finally { restore(); }
});

test('a turn is exposed by the page\'s one rule: the first step after a rest over itself, the next with a soft end no longer than the one before it, and a slow one evenly', () => {
  const { clock, restore } = pageClock();
  try {
    const { canvas } = countingCanvas(), R = createRenderer(canvas, {}), square = Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0);
    R.setSurface({ positions: square, indices: [0, 1, 2, 0, 2, 3] });
    let angle = 0;
    /** The next frame, the picture turned by so much about its middle: what the shutter says of it. */
    const turn = (by, how = 'move') => { clock.tick(1000 / 60); angle += by; R.setView({ q: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)], zoom: 1 }, how); R.render(); return R.blurInfo(); };
    /** So many steps the rule asks for. */
    const asked = (now, before) => exposureSteps(now.travel, 2, before, 600);
    turn(0); clock.tick(400); R.render();
    const first = turn(0.09), next = turn(0.09), slower = turn(0.03), faster = turn(0.09);
    assert.ok(first.blurActive && first.travel > 24 && first.steps === 1, `the first, ${first.travel} px: ${first.steps}`);
    assert.equal(next.steps, asked(next, first.travel), `the next, ${next.travel} px`);
    assert.ok(next.steps > 1.9, `a soft end as long as the step: ${next.steps}`);
    assert.equal(slower.steps, asked(slower, next.travel));
    assert.equal(faster.steps, asked(faster, slower.travel), 'no further back than the picture came');
    assert.ok(faster.steps < 1.5, `${faster.steps}`);
    // a jump is no step to reach back along, nor is a rest
    turn(1, 'cut');
    assert.equal(turn(0.09).steps, 1);
    clock.tick(400); R.render();
    assert.equal(turn(0.09).steps, 1);
    // (and by the page's own shutter: off, less than a frame, a frame, two)
    for (const [frames, most] of [[0, 0], [0.5, 0.5], [1, 1], [2, 2]]) { R.setShutter(frames); turn(0.09); const { steps } = turn(0.09); assert.ok(steps <= most && steps > 0.9 * most - 1e-9, `${frames}: ${steps}`); }
  } finally { restore(); }
});

onEach(['*642'], 'the shutter is made ready under a print that flows, as it is over a still', { at: 1 }, async (u) => {
  u.run();
  assert.equal(u.view.blurInfo().warm, false);
  await u.beats(40, { print: true });
  assert.equal(u.view.blurInfo().warm, true, 'so the first frame of a turn waits for no buffer');
});

test('the stage under the sheet takes no picture that nobody sees, and the newest one as the veil lifts', () => {
  const { clock, restore } = pageClock();
  try {
    const { canvas, n } = countingCanvas(), S = createStage3(canvas, null, { loop: { request() {} }, pacer: createMotionPacer({ rate: '60hz' }) }), m = makeModel(parseSignature('*642'));
    S.setPose(figureOf(m), { color: () => [0, 0, 0], name: () => '', order: () => 0, port: () => null, twisting: null, selected: new Set(), loop: null, cutNo: () => '', cutSide: () => -1, guest: false });
    const tile = { picture: 1, width: 64, height: 64 }, frame = () => { clock.tick(17); S.render(clock.now()); }, taken = (f) => { const was = n.taken; f(); return n.taken - was; };
    assert.equal(taken(() => S.setTorusTile(tile)), 1, 'in sight, each picture is taken');
    frame();
    S.veil(true);
    assert.equal(taken(() => { for (tile.picture = 2; tile.picture < 9; tile.picture++) { S.setTorusTile(tile); frame(); } }), 0, 'veiled, none is');
    tile.picture = 8;
    assert.equal(taken(() => { S.veil(false); frame(); }), 1, 'the veil lifts: one is');
    assert.deepEqual([n.last, n.shown], [8, 8], 'the newest, and before the figure is drawn');
    S.veil(true);
    // (the fluid's own canvas is cleared by the browser after its frame: it is taken while it stands)
    assert.equal(taken(() => S.setTorusTile({ picture: 9, width: 64, height: 64, classList: { contains: (c) => c === 'fluid-gl' } })), 1);
    assert.equal(taken(() => { S.setTorusTile(tile); S.setTorusTile(null); S.veil(false); frame(); }), 0, 'a print taken off under the veil does not come back with it');
  } finally { restore(); }
});

onEach(['*642', '22x'], 'a view shut in the middle of a play follows the eye as it fades, and is not told of as a step; a lost context comes back whole', { at: 0.4 }, async (u, sig) => {
  const both = { print: true, turn: true };
  u.run();
  u.view.play('pattern');
  await u.beats(5, both);
  u.view.close();
  const fade = await u.beats(5, both);
  assert.deepEqual(fade.map((b) => [b.drawings, b.taken, b.told]), Array(5).fill([1, 0, 0]), `${sig}: the closing fade`);
  u.view.open(unfoldKeyOf(makeModel(parseSignature(sig))), { at: 1 });
  await u.beats(3, both);
  u.canvas.fire('webglcontextlost');
  assert.equal(total(await u.beats(3, both), 'drawings'), 0, `${sig}: nothing is drawn without a context`);
  u.canvas.fire('webglcontextrestored');
  const [first, ...rest] = await u.beats(4, both);
  assert.ok(first.newest && rest.every((b) => b.drawings === 1 && b.newest && b.taken === 1), `${sig}: the print and the sheet are there again, drawn once a beat`);
});

test('on a card that does not make the sheet\'s programs the page\'s own figure stays in sight, wherever the thumb stands', async (t) => {
  const said = [];
  t.mock.method(console, 'error', (...a) => said.push(String(a[0])));
  for (const sig of SURFACES) for (const at of [null, 0, 0.3, 1]) {
    const u = openSheet(sig, { at, refuses: true });
    try {
      u.run();
      for (let i = 0; i < 8; i++) await u.step();
      for (const strip of [undefined, 0.2, 0.7, 1, 0]) {
        await u.step({ strip, print: true, turn: true });
        const { drawn, playing } = u.view.state();
        assert.deepEqual([u.canvas.style.opacity, u.figure.style.opacity, drawn, playing], ['0', '', false, false], `${sig}, opened at ${at}, the thumb at ${strip}`);
      }
    } finally { u.close(); }
  }
  assert.equal(said.length, SURFACES.length * 4, 'and it is said once for each');
});
