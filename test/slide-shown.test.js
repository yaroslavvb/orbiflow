// slide-shown.test.js — a slider on a hyperbolic surface is seen in the ink at every picture (src/fluid-loop-slide.js, and dress in src/fluid-slide-gl.js). His note of Fri 18 Dec 2026, 10:09, of a Twist under the Jets: "they're jerky. Find a way to move this
// motion with less jerkiness". The class: a Length and a Twist, on every kind of end that has a slider, as a surface opens and cut by a hand; a running print and a stopped one; the slider pulled slowly, leaping, let go of; and who asks for the piece of now
// meanwhile. And what cannot be shown so keeps the old way. The engine is the page's, on a stand-in card that counts what it is asked to draw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockGl, mountCanvas } from './_gl-mock.js';
import { pageOf } from './_tc-page.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { theLine } from '../src/card-line.js';
import { cutsOf, doCut, makeModel, parseSignature, piecesOf, refresh, setLen, setTw, shift } from '../src/model.js';
import { chartGeom } from '../src/chart.js';
import { ORIGIN, apply, dist, tx } from '../src/hyp.js';
import { buildFluidDomain, domainShapeKey, foldPoint, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { isSlid, middleOf, slideBetween } from '../src/fluid-domain-slide.js';
import { picToDomMatrix } from '../src/fluid-domain-frame.js';
import { waysBetween } from '../src/tc-inks.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { SLIDE_DRAWN, SLIDE_MS, SLIDE_REST, slideWait } from '../src/slider-pace.js';
import { FLARE_STEP, veilMap } from '../src/fluid-veil.js';
import { ringRest, ringRound, setRingRound } from '../src/ring-chart.js';
import { standOnBand, waistLength } from '../src/band-line.js';

/** The Jets on a surface: slide(kind, value), and picture() → what that picture showed. The slack after a picture is worked off, one slice of it. `slow`: the clock goes so many ms from one look at it to the next, else it stands. `watch(gl)`: who looks on from the first call that the engine makes, and `watched` what that one keeps. */
function jetsOn(sig, { cut = false, tc = '', stopped = false, level = 0, print = 'jets', programme = print, slow = 0, shutter = 0, geom = () => chartGeom('disc', 800, 600), watch = null } = {}) {
  const { W, H } = geom();
  const { gl } = createMockGl({ own: () => ({ uniformBlockBinding() {}, bufferSubData() {}, blitFramebuffer() {}, generateMipmap() {}, drawBuffers() {}, uniform3i() {}, READ_FRAMEBUFFER: 0x8ca8, DRAW_FRAMEBUFFER: 0x8ca9 }) }), env = mountCanvas(gl), m = makeModel(parseSignature(sig)), at = { stopped, level, programme, scissors: true, queue: null };
  env.overlayCanvas.setAttribute = () => {};
  const watched = watch?.(gl);
  const clock = performance.now; let time = 1000; performance.now = () => (time += slow);
  tcSetRetryMs(0); tcClear(); if (cut) doCut(m, { f: 0 }, { f: 1 }); refresh(m); if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
  const loop = createFluidLoop({
    canvas: env.overlayCanvas, getModel: () => m, getPrintKind: () => print, getProgramme: () => at.programme, handNear: (what) => what === 'sliders' && at.scissors, getChartKind: () => geom().chart, getUhpAngle: () => 0, isDark: () => true, isShown2: () => true, isDecomposing: () => true, getTier: () => at.level, isPrintPaused: () => at.stopped, getMotionShutter: () => shutter,
    getDisc: () => ({ rect: () => ({ width: W, height: H, left: 0, top: 0 }), stop() {}, zoom: geom().zoom, toPoint: () => ({ p: [0.1, 0.05, Math.hypot(1, 0.1, 0.05)] }), paintView: () => ({ W, H, targetPx: 20, originScale: 200, geom: geom() }) }),
    request() {}, later: (key, fn) => { if (key === 'fluid.domain') at.queue = fn; return () => {}; }, cancelLater: (key) => { if (key === 'fluid.domain') at.queue = null; },
  });
  loop.applyOnLoad();
  const c = { ...cutsOf(m)[0] };
  return {
    m, at, loop, c, gl, watched, restore() { performance.now = clock; tcClear(); resetFlags(); env.restore(); },
    slide(kind, v) { const was = loop.captureOldPicToDom(); (kind === 'Length' ? setLen : setTw)(m, c.id, v, true); refresh(m); loop.ensureDomain(true, was); },
    /** One picture: whether the shape of now was shown in the place of the fluid's own piece, and whether the fluid went over after it. */
    picture() {
      const { slidPictures } = loop.stats(), own = loop.getDomain();
      loop.stepAndRender(1 / 60);
      const shows = loop.stats().slidPictures - slidPictures, fn = at.queue; at.queue = null; if (fn?.()) at.queue = fn;
      return { shows, wentOver: loop.getDomain() !== own };
    },
    /** One picture as a hand slides it by the motion `by`, under a shutter of two pictures: how far that has it exposed, CSS px. */
    slidBy(by) { shift(m, by); refresh(m); loop.stepAndRender(1 / 60, { openSec: 2 / 60, stepSec: 1 / 60 }, { S: by }); return loop.stats().flowTaps?.tentTravel ?? 0; },
    isAtRest: () => !loop.stats().slackQueued && loop.getDomainKey() === domainShapeKey(m),
  };
}
/** Has its first cut a Twist? */
const twists = ({ m, c }) => !(m.st.elementary || c.mir !== undefined || c.cross !== undefined || c.arc !== undefined || c.halfFunnel !== undefined);
const SURFACES = [['oo'], ['o2'], ['*2223'], ['oi'], ['22*i'], ['off'], ['23x'], ['3333', { cut: true }], ['ff'], ['oo', { tc: 'c2.1.0.0.0' }], ['oof', { tc: 'c2.0.1.0.0' }], ['ooo'], ['*|*|*'], ['o2', { tc: 't2.r0' }], ['ff', { tc: 't2.r0' }], ['oi', { tc: 't2.r0.0' }], ['*2223', { tc: 't2.r0.r0.r0.r0' }]];

test('of 36 pictures of a slow stroke all show the shape of now, a running print and a stopped one, while the fluid goes over to a new piece no more than once or twice; and once the slider has stood it is on the piece of its shape', () => {
  // (until Tue 29 Dec 2026 four or five of 36: the piece was made anew after six pictures and three slices of it)
  for (const [sig, how = {}] of SURFACES) for (const kind of ['Length', 'Twist']) for (const stopped of [false, true]) {
    const S = jetsOn(sig, { ...how, stopped }), says = `${sig}${how.cut ? ', cut' : ''}${how.tc ? ` ${how.tc}` : ''}, a ${kind}${stopped ? ', stopped' : ''}`;
    try {
      const { c } = S; if (kind === 'Twist' && !twists(S)) continue;
      for (let i = 0; i < 6; i++) S.picture();
      let shown = 0, over = 0;
      for (let i = 1; i <= 36; i++) { S.slide(kind, kind === 'Length' ? c.len * (1 + 0.008 * i) : (c.tw || 0) + 0.004 * i); const p = S.picture(); shown += p.shows; over += p.wentOver; assert.ok(S.loop.isRunning(), `${says}: a picture more is asked for`); }
      assert.equal(shown, 36, `${says}: ${shown} of 36`); assert.ok(over <= 2, `${says}: went over ${over} times`);
      let still = 0; while (!S.isAtRest() && still < 60) { S.picture(); still++; assert.ok(S.isAtRest() || S.loop.isRunning(), says); }
      assert.ok(still >= SLIDE_REST && still <= SLIDE_REST + 6, `${says}: at rest after ${still} pictures`);
      assert.equal(S.picture().shows, 0, `${says}: the fluid's own piece is shown again`);
      // (a film that a stopped print has yet to solve waits for the clock, which stands here)
      if (stopped && !/^t/.test(how.tc)) assert.equal(S.loop.isRunning(), false, `${says}: and no picture more is asked for`);
    } finally { S.restore(); }
  }
});

test('a slider that leaps is shown at once, and the fluid goes over in the next pictures; and back at the shape that the fluid is on its own piece is shown', () => {
  const S = jetsOn('oo');
  try {
    for (let i = 0; i < 6; i++) S.picture();
    S.slide('Length', 2 * S.c.len);
    const row = Array.from({ length: 5 }, () => S.picture()); assert.deepEqual([row[0].shows, row.some((p) => p.wentOver)], [1, true]);
    assert.equal(S.loop.getDomainKey(), domainShapeKey(S.m));
    S.slide('Twist', 0.01); assert.equal(S.picture().shows, 1); S.slide('Twist', S.c.tw || 0); assert.equal(S.picture().shows, 0);
    assert.ok(S.isAtRest());
  } finally { S.restore(); }
});

test('a picture that a hand slides while a slider goes, or right after it, is exposed along the way of that hand and no other', () => {
  // (a finger on the slider and another on the picture. The picture's last place was told on the fluid's own piece, and the picture itself on the one that is shown: so it was smeared along the way from the one to the other too, farther with every step of the
  // slider, over 80 px where the hand had gone 12. Found Tue 29 Dec 2026)
  for (const [sig, how] of [['oo'], ['o2'], ['*2223'], ['oi'], ['ff'], ['oo', { tc: 'c2.1.0.0.0' }]]) for (const kind of ['Length', 'Twist']) {
    const S = jetsOn(sig, { ...how, shutter: 2 }), says = `${sig}, a ${kind}`, by = tx(0.02);
    try {
      const { c } = S; if (kind === 'Twist' && !twists(S)) continue;
      for (let i = 0; i < 6; i++) S.picture();
      S.slidBy(by); const own = S.slidBy(by); assert.ok(own > 2, `${says}: exposed over ${own}`);
      for (let i = 1; i <= 12; i++) {
        S.slide(kind, kind === 'Length' ? c.len * (1 + 0.012 * i) : (c.tw || 0) + 0.006 * i);
        const { slidPictures } = S.loop.stats(), px = S.slidBy(by); assert.equal(S.loop.stats().slidPictures, slidPictures + 1, says);
        assert.ok(Math.abs(px - own) < 0.02 * own, `${says}, step ${i}: exposed over ${px.toFixed(1)} px, and the hand went ${own.toFixed(1)}`);
      }
      for (let i = 0; i < 4; i++) { const px = S.slidBy(by); assert.ok(Math.abs(px - own) < 0.02 * own, `${says}, let go of: ${px.toFixed(1)} px, and the hand went ${own.toFixed(1)}`); }
    } finally { S.restore(); }
  }
});

test('a print that is stopped comes to rest under the scissors: the Jets once what a slider is shown with is made, and the Ripples and the Waves after them at once, whose renderers have no need of it', () => {
  // (the page asked for a picture at every beat for as long as the Ripples stood there, stopped, and drew none that anybody could tell from the last. Found Tue 29 Dec 2026)
  for (const programme of ['jets', 'waves', 'fields']) {
    const S = jetsOn('oo');
    try {
      S.at.scissors = false; for (let i = 0; i < 12; i++) S.picture();
      // (the Waves' field goes on forming whatever is stopped: they rest once it has)
      if (programme !== 'jets') { S.at.programme = programme; S.loop.applyOnPrintChange('jets', true); for (let i = 0; i < 4 || (S.loop.getOwnGL().isForming?.() && i < 900); i++) S.picture(); }
      S.at.scissors = S.at.stopped = true; assert.equal(S.loop.isRunning(), programme === 'jets', `${programme}: is there something to make?`);
      for (let i = 0; i < 12; i++) S.picture();
      assert.equal(S.loop.isRunning(), false, `${programme}: and it rests`);
    } finally { S.restore(); }
  }
});

test('a cut and a join that come right after a slider begin from the piece of the shape that it has made, on which the ink was shown already', (t) => {
  // (the ink goes over with them by one motion. From the piece of the shape before it leapt by 8 to 12 levels of 255 in the picture of the press, and again a few pictures later: the slider is a third of a second ahead of the fluid. Found Tue 29 Dec 2026)
  for (const what of ['join', 'cut']) {
    const it = pageOf(t, '22222', 'c2.0.1.1.0', true), { m, fluid } = it, was = [];
    try {
      it.take('jets'); const [{ id, len }] = cutsOf(m), set = fluid.gl.setDomain, ends = piecesOf(m).find((p) => p.ends.length > 3).ends;
      for (let i = 1; i <= 5; i++) { const stood = fluid.captureOldPicToDom(); setLen(m, id, len * (1 + 0.02 * i), true); refresh(m); fluid.ensureDomain(true, stood); }
      const made = domainShapeKey(m); assert.notEqual(fluid.getDomainKey(), made, `${what}: the fluid is behind`);
      fluid.gl.setDomain = (d, how) => { was.push([d.key, !!how.over?.slide]); return set(d, how); };
      if (what === 'join') it.join(); else it.cutRound(ends[0], ends[1]);
      assert.deepEqual(was[0], [made, true], `${what}: first it goes over to the slider's shape, tile by tile`);
      fluid.ensureDomain(true, null, { force: true });
      assert.ok(was.length > 1 && was.slice(1).every(([key]) => key !== made) && fluid.getDomainKey() === domainShapeKey(m), `${what}: and then to its own: ${was.length} pieces`);
    } finally { it.end(); }
  }
});

test('a Twist that goes on from the piece that it had been taken back to leaves what stands in the middle of the pane then, and not what stood there before a hand slid the picture', () => {
  const S = jetsOn('oo'), own = () => S.loop.getDomain();
  try {
    for (let i = 0; i < 6; i++) S.picture();
    const piece = own(); for (const tw of [0.004, 0.008, S.c.tw || 0]) { S.slide('Twist', tw); S.picture(); }
    const was = piece.middle; assert.ok(was && own() === piece && S.isAtRest());
    shift(S.m, tx(0.5)); refresh(S.m); S.picture(); S.slide('Twist', 0.004); assert.equal(S.picture().shows, 1); assert.equal(own(), piece);
    const now = middleOf(S.m); assert.ok(piece.middle.y !== was.y || dist(piece.middle.p, was.p) > 0.1); assert.ok(piece.middle.y === now.y && dist(piece.middle.p, now.p) < 0.05, 'and it is that of now');
  } finally { S.restore(); }
});

test('where the ink goes to a finer grid with its new piece, the share that its average light has goes over in a second of the print, as at the end of a zoom, and is not another from one picture to the next', () => {
  // (that average is the brighter of the two where the ink is thin. On a desk, in a window that is not large, the grid goes by how large the piece is, and the picture leapt as the fluid went over: by 2.65 levels of 255 between pictures of 1.64 on
  // 3∗22 at a Length of 1.3 at the laptop's window, and by 2.8 between pictures of .6 on ∗2223 at 6.8 in one of a pixel to a CSS px. Found Tue 29 Dec 2026)
  const S = jetsOn('22*i', { stopped: true }); let share = null; const { uniform1f } = S.gl, rest = () => { for (let i = 0; i < 30; i++) S.picture(); return [S.loop.stats().dyeRes, share]; };
  S.gl.uniform1f = (l, x) => { if (l?.name === 'uCoarser') share = x; uniform1f(l, x); };
  try {
    for (let i = 0; i < 6; i++) S.picture();
    S.slide('Length', 5.4); const [had, was] = rest(); for (let i = 1; i <= 10; i++) { S.slide('Length', 5.4 + 0.1 * i); S.picture(); }
    const [has, now] = rest(); assert.deepEqual([had, has], [512, 1024]); assert.ok(Math.abs(now - was - 1) < 1e-6, `a stopped print keeps the share of 512 texels: ${was}, then ${now}`);
    S.at.stopped = false; const row = [now]; for (let i = 0; i < 70; i++) { S.picture(); row.push(share); }
    assert.ok(row.every((x, i) => !i || (x <= row[i - 1] && row[i - 1] - x < 0.05)) && Math.abs(row.at(-1) - was) < 1e-6, `and one that runs goes over by and by: ${row.filter((_, i) => i % 10 === 0).map((x) => x.toFixed(2))}`);
  } finally { S.restore(); }
});

const strip = () => chartGeom('geodesic', 1300, 800), ring = (z) => () => chartGeom('ring', 1300, 800, 0, z, 1300, 0, ringRest(z) * chartGeom('ring', 1300, 800).RpxBase), ring1 = ring(1);
/** A short line of the pencil over Swirls, whose ink the fluid has. */
function drawnOver(S) { const at = (x) => [x, 0.05, Math.hypot(1, x, 0.05)]; S.loop.setMode('draw'); S.loop.onPaintStart(at(0.1), 1, [10, 10], 1000); S.picture(); S.loop.onPaintMove(at(0.1), at(0.14), 1, [18, 10], 1016); S.picture(); S.loop.onPaintEnd(1, false); }

test('on a tube\'s strip and on its ring every repeat stands where the surface has it in every picture of a pull, a running print and a stopped one, in colors, under a film of time that runs backwards, in the ink over Swirls and at the lowest level of quality: and nothing is made for a picture', () => {
  // (these two views show the fluid\'s own piece as long as the surface is by now, src/fluid-ring-round.js, ownScale. The fluid went over to a new one in every ninth picture all the same: a stopped print had half of its edges left after 14 steps of the slider, and a
  // film was given up with each. Wed 30 Dec 2026)
  const waistOf = (d) => { const own = d.tc ? d.tc.base : d; return own.waist ?? own.len; };
  for (const [sig, geom, how = {}] of [['ff', strip], ['fx', strip], ['f*', strip], ['22f', strip], ['ff', strip, { tc: 'c3.1', rounds: 3 }], ['ff', strip, { level: 2 }], ['ff', ring1], ['22f', ring1], ['ff', ring(2.2)], ['f*', ring(3)], ['fx', ring(2.2), { tc: 'c2.1' }], ['ff', ring1, { tc: 't2.r0' }], ['f*', strip, { tc: 't2.r0.0' }], ['ff', ring1, { print: 'clocks' }], ['fx', strip, { print: 'clocks' }]]) for (const stopped of [true, false]) {
    const S = jetsOn(sig, { ...how, geom }), says = `${sig}${how.tc ? ` ${how.tc}` : ''}${how.level ? ', the lowest level' : ''}${how.print ? ', over Swirls' : ''} ${geom === strip ? 'on its strip' : `on its ring at ${geom().zoom}`}, ${stopped ? 'stopped' : 'running'}`, { uniform1f, uniform2f, uniform3f } = S.gl; let own = 0, round = null, weight = 0, anew = 0;
    S.gl.uniform1f = (l, x) => { if (l?.name === 'uRingOwn') own = x; uniform1f(l, x); }; S.gl.uniform2f = (l, x, y) => { if (l?.name === 'uHypChildParams') weight = y; if (l?.name === 'uWinSize') anew++; uniform2f(l, x, y); }; S.gl.uniform3f = (l, x, y, z) => { if (l?.name === 'uHypChildRound') round = y / z; uniform3f(l, x, y, z); };
    const waist = () => { const len = waistLength(S.m); setRingRound(len, ringRound().repeats); return len; };
    try {
      standOnBand(S.m); refresh(S.m); waist(); if (how.tc) assert.ok(S.loop.getDomain().tc && !!S.loop.getDomain().tc.turn === /r/.test(how.tc), says);
      if (how.print) drawnOver(S); for (let i = 0; i < 90; i++) S.picture();
      S.at.stopped = stopped; round = null; S.picture(); const many = round === null ? 0 : Math.round(round / waist()), first = S.loop.getDomain(), share = () => { const { half, round } = S.loop.stats().hypZoomWin; return (2 * half[0]) / round; }, high = () => { const { half, dyeH } = S.loop.stats().hypZoomWin; return (2 * half[1]) / dyeH; }, had = many && share(), fine = many && high(); let over = 0;
      for (let i = 1; i <= 45; i++) {
        if (i <= 14) S.slide('Length', S.c.len * (1 + 0.012 * i)); waist(); own = 0;
        const piece = S.loop.getDomain(), p = S.picture(); over += p.wentOver; assert.equal(p.shows, 0, `${says}: a picture has something made for it`);
        if (i <= 14) assert.ok(piece === first && Math.abs(own * waist() - waistOf(piece)) < 1e-6 && own < 1, `${says}, step ${i}: a repeat is told as ${own} of the surface's`);
        // (and so is the window of finer ink, where there is one: it lies over a round of the piece that the fluid is on, and is there all the time)
        if (many) assert.ok(weight > 0.999 && Math.abs(round - many * waist()) < 1e-6, `${says}, picture ${i}: the window, there at ${weight}, comes again after ${round}, and the surface after ${waist()}`);
        // (over as much of a round as before: a stopped print lacked the two ends of it once the fluid had gone over, for as long as it was stopped)
        if (many && stopped) assert.ok(Math.abs(share() - had) < 1e-9, `${says}, picture ${i}: the window lies over ${share()} of a round, and lay over ${had}`);
      }
      // (its window is drawn out with the waist, and no ink of it is sampled)
      assert.equal(anew, 0, `${says}: the window is laid anew`);
      // (a running print's is laid as the page lays any, in the next picture: by texels as small as before, or by one of the steps in which they go larger with a longer round)
      if (many) assert.ok(high() < 1.13 * fine, `${says}: a texel of the window is ${(high() / fine).toFixed(3)} times as high as it was, for a waist ${(waistOf(S.loop.getDomain()) / waistOf(first)).toFixed(3)} times as long`);
      assert.ok(over === 1 && S.isAtRest() && Math.abs(waistOf(S.loop.getDomain()) - waistLength(S.m)) < 1e-9 && waistLength(S.m) > 1.15 * waistOf(first), `${says}: it went over ${over} times`);
      if (!how.level && !how.print && !how.tc?.startsWith('t') && geom !== ring1) assert.equal(many, how.rounds ?? 1, `${says}: so many repeats in a round of the window`);
    } finally { S.restore(); }
  }
  setRingRound(2.4);
});

test('and in a long pull the fluid goes over there as well once the ink is drawn out by a quarter: its jets are never seen much farther from round', () => {
  for (const [geom, by] of [[ring1, 0.02], [strip, -0.014]]) {
    const S = jetsOn('ff', { geom }), { uniform1f } = S.gl; let own = 1, most = 1, over = 0; S.gl.uniform1f = (l, x) => { if (l?.name === 'uRingOwn') own = x; uniform1f(l, x); };
    try {
      standOnBand(S.m); refresh(S.m); setRingRound(waistLength(S.m)); for (let i = 0; i < 12; i++) S.picture();
      for (let i = 1; i <= 30; i++) { S.slide('Length', S.c.len * (1 + by * i)); setRingRound(waistLength(S.m), ringRound().repeats); over += S.picture().wentOver; most = Math.max(most, own, 1 / own); }
      assert.ok(over >= 1 && over <= 3 && most > SLIDE_DRAWN && most < 1.12 * SLIDE_DRAWN, `${geom === strip ? 'its strip' : 'its ring'}: ${over} times, and drawn out by ${most.toFixed(3)} at the most`);
    } finally { S.restore(); setRingRound(2.4); }
  }
});

test('nor does the fluid go over there before the card has the programs for it, however long the slider stands: by one stiff motion, as without them, what stands aside would leap', () => {
  // (they are made once the scissors are on, and who pulls the slider at once may be before them. Elsewhere the old way does till then: fluid-gl.js, canDress)
  const S = jetsOn('ff', { geom: strip, stopped: true }); let awaited = true, over = 0; S.loop.gl.slidesAwaited = () => awaited;
  try {
    standOnBand(S.m); refresh(S.m); setRingRound(waistLength(S.m)); for (let i = 0; i < 12; i++) S.picture();
    for (let i = 1; i <= 60; i++) { if (i <= 30) S.slide('Length', S.c.len * (1 + 0.012 * i)); setRingRound(waistLength(S.m), ringRound().repeats); over += S.picture().wentOver; }
    assert.equal(over, 0); awaited = false; const { slid } = S.loop.stats(); for (let i = 0; i < 8; i++) over += S.picture().wentOver;
    assert.deepEqual([over, S.loop.stats().slid, S.isAtRest()], [1, slid + 1, true]);
  } finally { S.restore(); setRingRound(2.4); }
});

test('and where a tube is taken from its ring or its strip to another view in the middle of a pull, or back, the fluid goes over with the view, and has nothing to go over to once the slider has stood', () => {
  // (its window of finer ink lies over a round of the waist on those two, and over what is seen on the others. Shown on another view before the fluid had gone over it was as long as before the pull, and the stars were out: a stopped picture leapt by 1.7 levels of 255 a
  // third of a second after the press, on f× from its band to its strip by .45. Found Wed 30 Dec 2026)
  for (const [one, other] of [[ring1, () => chartGeom('band', 1300, 800)], [strip, () => chartGeom('disc', 1300, 800)], [strip, () => chartGeom('uhp', 1300, 800)]]) for (const sig of ['ff', 'fx']) {
    let geom = one; const S = jetsOn(sig, { geom: () => geom() }), says = `${sig}, ${one().chart} and ${other().chart}`;
    try {
      standOnBand(S.m); refresh(S.m); for (let i = 0; i < 12; i++) S.picture();
      const row = [], over = []; for (let i = 1; i <= 12; i++) { geom = i % 6 < 3 ? one : other; if (i % 3) S.slide('Length', S.c.len * (1 + 0.012 * i)); setRingRound(waistLength(S.m), ringRound().repeats); const p = S.picture(); row.push(p.shows); over.push(+p.wentOver); }
      assert.deepEqual(row, [0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0], says); assert.deepEqual(over, [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], says);
      const piece = S.loop.getDomain(); assert.ok(S.isAtRest(), says); for (let i = 0; i < 30; i++) S.picture(); assert.equal(S.loop.getDomain(), piece, says);
      // (and a picture that is drawn once more, for where another view stands, has the piece of now made for it there and then: page-loop.js, drawApart)
      S.slide('Length', S.c.len); assert.equal(S.picture().shows, 0, says); geom = other; const { slidPictures } = S.loop.stats(); assert.ok(S.loop.drawAgain(), says); assert.equal(S.loop.stats().slidPictures, slidPictures + 1, says);
    } finally { S.restore(); setRingRound(2.4); }
  }
});

/** How far out in the funnels the display is told that the ink goes: { shown, own }, the bytes of the veil that it asks for in a picture, and of the one that the fluid's own steps have. */
function veilsIn(gl) {
  const { texImage2D, bindTexture, activeTexture, uniform1i } = gl, bytes = new Map(), units = [], seen = { shown: null, own: null }; let unit = 0, isVeiled = false;
  gl.activeTexture = (u) => { unit = u - gl.TEXTURE0; activeTexture.call(gl, u); }; gl.bindTexture = (kind, tex) => { units[unit] = tex; bindTexture.call(gl, kind, tex); };
  gl.texImage2D = (...a) => { if (a.at(-1) instanceof Uint8Array && a[3] === 512 && a[4] === 512) bytes.set(units[unit], a.at(-1)); texImage2D.apply(gl, a); };
  gl.uniform1i = (l, x) => { if (l?.name === 'uCuspCount') { isVeiled = x === -1; if (!isVeiled) seen.shown = null; } else if (isVeiled && l?.name === 'uCuspDye0') seen.shown = bytes.get(units[x]); else if (l?.name === 'uVeil') seen.own = bytes.get(units[x]); uniform1i.call(gl, l, x); };
  return seen;
}

test('a piece of several copies shows its ink as far out in the funnels as the surface of now has room for, by and by in the pictures of a pull, on a tube\'s strip and its ring and on every other view; with a shorter waist it comes out again in the same way, also once the fluid has gone over, and then a stopped print rests', () => {
  // (the strip and the ring show the fluid's own piece, and that was seen with the ink that it had when the hand began: the outer rows went out at a stroke as the fluid went over, a third of a second after the hand, by 13.6 levels of 255 on ff's strip under a time
  // reversal, where a picture of the pull changed 1.5; and where the Length was pulled out and back they stayed away. On the others it went by steps of 0.06, once in two to five pictures: the rims of ff on the Surface went out by jerks. Found Wed 30 Dec 2026)
  const isSame = (map, piece, flare) => !!map && !Buffer.compare(Buffer.from(map), Buffer.from(veilMap({ ...piece, flare }))), band = () => chartGeom('band', 1300, 800), disc = () => chartGeom('disc', 800, 600);
  for (const [sig, tc, geom, stopped] of [['ff', 'c2.1', strip, false], ['fx', 'c3.1', strip, true], ['f*', 'c2.0.1', ring1, false], ['ff', 't2.r0', strip, true], ['22f', 't2.r0.0', ring1, true], ['ff', 'c2.1', band, true], ['f*', 'c2.0.1', disc, false]]) {
    const S = jetsOn(sig, { tc, geom, stopped, watch: veilsIn }), says = `${sig} ${tc} in the ${geom().chart}, ${stopped ? 'stopped' : 'running'}`, { render } = S.loop.gl; let told = null; S.loop.gl.render = (frame) => { told = frame.slide; return render(frame); };
    const pull = (x) => { S.slide('Length', S.c.len * x); setRingRound(waistLength(S.m), ringRound().repeats); };
    try {
      standOnBand(S.m); refresh(S.m); setRingRound(waistLength(S.m)); S.at.stopped = false; for (let i = 0; i < 12; i++) S.picture(); S.at.stopped = stopped; S.picture();
      const first = S.loop.getDomain(), row = [first.flare]; let over = 0; assert.ok(first.cuffs.length && isSame(S.watched.shown, first, first.flare), `${says}: at rest all of it is shown`);
      for (let i = 1; i <= 120; i++) {
        if (i <= 12) pull(1 + 0.015 * i); else if (i > 45 && i <= 57) pull(1.18 - 0.015 * (i - 45));
        const piece = S.loop.getDomain(), { wentOver } = S.picture(), had = row.at(-1), reach = told?.flare ?? piece.flare, step = reach - had, where = `${says}, picture ${i}`; over += wentOver; row.push(reach);
        if (i % 4 === 1 || wentOver) assert.ok(isSame(S.watched.shown, told?.domain ?? piece, reach) && (stopped || isSame(S.watched.own, piece, piece.flare)), `${where}: the display has another veil than out to ${reach}, or the fluid itself another than its own`);
        if (stopped && (reach < S.loop.getDomain().flare || !S.isAtRest())) assert.ok(S.loop.isRunning(), `${where}: a picture more is asked for`);
        // (from piece to piece the room is less by steps of 0.06, and the ink goes there by a quarter of the way in each picture; on a piece that is made for the picture it begins no farther out than the grid of that one has it)
        if (i <= 45) { const most = Math.min(first.flare, buildFluidDomain(S.m).flare), from = Math.min(had, told?.domain ? most + 0.1 : had); assert.ok(step <= 1e-9 && Math.abs(reach - from - (most - from) / 4) < 1e-3, `${where}: out to ${reach}, from ${had}, where there is room to ${most}`); }
        else assert.ok(step > -0.02 && step < FLARE_STEP + 1e-9, `${where}: from ${had} to ${reach} at a stroke`);
      }
      assert.ok(over === 2 && S.isAtRest() && row[45] < first.flare - 0.2 && row.at(-1) > first.flare - 0.03 && row.at(-1) === S.loop.getDomain().flare, `${says}: it went over ${over} times, and the ink goes out to ${row.at(-1)}, from ${row[45]}, as it did to ${first.flare}`);
      if (stopped) assert.equal(S.loop.isRunning(), false, `${says}: and it rests`);
    } finally { S.restore(); setRingRound(2.4); }
  }
});

test('and what is still to come of that ink is there at once where the view changes meanwhile, or the colors do', () => {
  for (const what of ['view', 'colors']) {
    let geom = strip, told = null; const S = jetsOn('ff', { tc: 'c2.1', geom: () => geom(), stopped: true }), { render } = S.loop.gl; S.loop.gl.render = (frame) => { told = frame.slide?.flare; return render(frame); };
    try {
      standOnBand(S.m); refresh(S.m); for (let i = 1; i <= 80; i++) { if (i <= 12) S.slide('Length', S.c.len * (1 + 0.015 * i)); else if (i > 45 && i <= 57) S.slide('Length', S.c.len * (1.18 - 0.015 * (i - 45))); setRingRound(waistLength(S.m), ringRound().repeats); S.picture(); }
      const { flare } = S.loop.getDomain(); assert.ok(S.isAtRest() && told < flare - 0.05, `${what}: ${told} of ${flare}`);
      if (what === 'view') geom = () => chartGeom('band', 1300, 800); else { tcSet({ ...tcParse('c3.1'), sig: tcSigOf(S.m) }); S.loop.ensureDomain(true, S.loop.captureOldPicToDom()); assert.ok(S.loop.getDomain().flare > told, what); }
      S.picture(); assert.equal(told, undefined, what);
    } finally { S.restore(); setRingRound(2.4); }
  }
});

test('what lies beside the ink goes the same way: in every picture a copied piece has the veil of its own cuffs, and beyond what is laid there is what lay there; and as the fluid goes over the sparks and the specks go by where each place has gone, while a cusp\'s own ink lies as it lay', () => {
  // (each of them left out was seen by no other check. Found Wed 30 Dec 2026)
  for (const [sig, kind, how] of [['oo', 'Length'], ['oi', 'Length'], ['oi', 'Twist'], ['oof', 'Length', { tc: 'c2.0.1.0.0' }]]) {
    const S = jetsOn(sig, how), says = `${sig}, a ${kind}`, { uniform1i, uniform1f, blitFramebuffer } = S.gl; let told = [], laid = 0, under = 0, over = 0;
    S.gl.uniform1i = (l, x) => { if (l?.name === 'uAsk') laid++; if (l?.name) told.push(`${l.name} ${x}`); uniform1i.call(S.gl, l, x); };
    S.gl.uniform1f = (l, x) => { if (l?.name === 'uShiftX') told.push('a cusp is turned'); uniform1f.call(S.gl, l, x); };
    S.gl.blitFramebuffer = (...a) => { under++; blitFramebuffer?.(...a); };
    try {
      for (let i = 0; i < 40; i++) { told = []; S.picture(); }
      const { cuffs, cusps } = S.loop.getDomain(), isVeiled = () => told.includes('uCuspCount -1'), v0 = kind === 'Length' ? S.c.len : S.c.tw || 0; assert.deepEqual([!!cusps?.length, !!cuffs?.length, isVeiled()], [sig === 'oi', sig === 'oof', sig === 'oof'], says);
      for (let i = 1; i <= 40; i++) {
        if (i <= 6) S.slide(kind, v0 + 0.01 * i);
        told = []; laid = under = 0; const p = S.picture();
        assert.equal(isVeiled(), sig === 'oof', `${says}, picture ${i}: the veil`);
        if (p.shows) assert.ok(laid > 0 && under >= laid - (p.wentOver ? 4 : 0), `${says}, picture ${i}: ${laid} pictures laid, ${under} of them over what lay there`);
        if (p.wentOver) { over++; assert.ok(told.includes('uByPlaces 1'), `${says}: the sparks and the specks are left behind`); }
        assert.ok(!told.includes('a cusp is turned'), `${says}, picture ${i}`);
      }
      assert.equal(over, 1, says);
    } finally { S.restore(); }
  }
});

test('the fluid goes over from where the picture lies then, also where a hand has slid it between the slices in which the new piece is made', () => {
  // (two or three pictures go by between the two, and the ink fell back by as much as the hand had gone)
  const S = jetsOn('oo'), { setDomain } = S.loop.gl; let far = null;
  S.loop.gl.setDomain = (d, how) => { const a = S.loop.getDomain(), [told, is] = [how.over.from, S.loop.captureOldPicToDom().M].map((M) => foldPoint(a, apply(M, ORIGIN)).q); far = dist(told, is); return setDomain(d, how); };
  try {
    for (let i = 0; i < 8; i++) S.picture();
    for (let i = 1; i <= 5; i++) { S.slide('Length', S.c.len + 0.01 * i); S.picture(); }
    for (let i = 0; i < 40; i++) { shift(S.m, tx(0.02)); refresh(S.m); S.picture(); }
    assert.ok(far !== null && far < 0.02, `the picture lies ${far} away from where it is taken to lie`);
  } finally { S.restore(); }
});

test('a pencil and a snapshot have the piece of now', () => {
  for (const what of ['pencil', 'snapshot']) {
    const S = jetsOn('oo');
    try {
      for (let i = 0; i < 6; i++) S.picture();
      for (let i = 1; i < 5; i++) { S.slide('Length', S.c.len + 0.02 * i); S.picture(); }
      assert.notEqual(S.loop.getDomainKey(), domainShapeKey(S.m));
      if (what === 'pencil') { S.loop.onPaintStart({ pointerId: 1, x: 10, y: 10 }, [0.1, 0.05, Math.hypot(1, 0.1, 0.05)]); assert.ok(S.loop.hasActiveBrush()); S.picture(); } else S.loop.stepForShot({ width: 800, height: 600 }, 2);
      assert.equal(S.loop.getDomainKey(), domainShapeKey(S.m), what);
    } finally { S.restore(); }
  }
});

// (a picture of another quality waits for a card that is behind, on a sheet laid over the canvas that is there: fluid-gl-canvas.js. A snapshot of a lower level came scaled so)
test('a snapshot is as fine as the highest level has it, however far its card is behind', () => {
  const S = jetsOn('oo', { level: 1, geom: () => chartGeom('disc', 1600, 900) }), canvas = document.createElement('canvas');
  try {
    for (let i = 0; i < 3; i++) S.picture();
    const low = canvas.width; globalThis.WebGL2RenderingContext = class { drawArrays() {} };
    const pane = new WebGL2RenderingContext(); theLine.hears(pane); theLine.pictureBegins(); pane.drawArrays(4, 0, 3); theLine.pictureEnds();
    S.loop.setNeedsRender(true); S.loop.stepForShot({ width: 1600, height: 900 }, 1);
    assert.deepEqual([low < 1600, canvas.width], [true, 1600], `${low} px wide at that level`);
  } finally { theLine.cameTo(theLine.end()); delete globalThis.WebGL2RenderingContext; S.restore(); }
});

// (the size of a canvas is a question to the card, and the page stands behind all that the card was given before: fluid-gl-canvas.js)
test('a picture that another level makes coarser has its size before the card is given anything of it, at rest and while a slider has the piece of another shape', () => {
  for (const isSlid of [false, true]) {
    const S = jetsOn('oo', { geom: () => chartGeom('disc', 1600, 900) }), canvas = document.createElement('canvas'), told = [], { drawArrays } = S.gl;
    try {
      for (let i = 0; i < 4; i++) S.picture();
      const wide = canvas.width; let width = wide;
      Object.defineProperty(canvas, 'width', { configurable: true, get: () => width, set(px) { if (px !== width) told.push('size'); width = px; } });
      S.gl.drawArrays = (...a) => { if (told.at(-1) !== 'passes') told.push('passes'); drawArrays.call(S.gl, ...a); };
      S.at.level = 1; if (isSlid) S.slide('Length', S.c.len * 1.03);
      assert.equal(S.picture().shows, isSlid ? 1 : 0);
      assert.deepEqual([width < wide, told], [true, ['size', 'passes']], isSlid ? 'under a slider' : 'at rest');
    } finally { S.restore(); }
  }
});

test('what cannot be shown so keeps the old way: the lowest level of quality, the ink over Swirls, the Ripples, the Waves; and a machine that has no room for it', () => {
  for (const [says, sig, how] of [['the lowest level', 'oo', { level: 2 }], ['the Ripples', 'oo', { programme: 'waves' }], ['the Waves', 'oo', { programme: 'fields' }], ['the ink over Swirls', 'oo', { print: 'clocks' }], ['the flag', 'oo', { flag: false }]]) {
    if (how.flag === false) setFlags({ 'fluid.slideShown': false });
    const S = jetsOn(sig, how);
    try {
      if (how.flag === false) setFlags({ 'fluid.slideShown': false });
      if (says === 'the ink over Swirls') { const at = (x) => [x, 0.05, Math.hypot(1, x, 0.05)]; S.loop.setMode('draw'); S.loop.onPaintStart(at(0.1), 1, [10, 10], 1000); S.picture(); S.loop.onPaintMove(at(0.1), at(0.14), 1, [18, 10], 1016); S.picture(); S.loop.onPaintEnd(1, false); }
      for (let i = 0; i < 8; i++) S.picture();
      let shown = 0, over = 0; for (let i = 1; i <= 36; i++) { S.slide('Length', S.c.len + 0.01 * i); const p = S.picture(); shown += p.shows; over += p.wentOver; }
      assert.equal(shown, 0, says); assert.ok(over >= 2, `${says}: ${over} pieces`);
    } finally { S.restore(); }
  }
  // (one on which the shape of now takes 6 ms shows a new one in every second picture; one of 20 ms has the old way, and is asked again after a while)
  for (const [slow, least, most] of [[0.5, 36, 36], [6, 36, 36], [20, 1, 14]]) {
    const S = jetsOn('oo', { slow });
    try {
      for (let i = 0; i < 8; i++) S.picture();
      let shown = 0; for (let i = 1; i <= 36; i++) { S.slide('Length', S.c.len + 0.02 * i); shown += S.picture().shows; }
      assert.ok(shown >= least && shown <= most, `${slow} ms: ${shown} of 36`);
    } finally { S.restore(); }
  }
  assert.deepEqual([0, SLIDE_MS[0], SLIDE_MS[0] + 0.1, SLIDE_MS[2], SLIDE_MS[2] + 1].map((ms) => slideWait(ms)), [0, 0, 1, 2, null]);
  assert.equal(slideWait(0, 2), null);
});

test('the ink is drawn out no farther than so before the fluid goes over', () => {
  const m = makeModel(parseSignature('oo')), [c] = cutsOf(m), a = buildFluidDomain(m), drawn = [];
  for (let i = 1; i < 60; i++) { setTw(m, c.id, 0.01 * i, true); refresh(m); const b = buildFluidDomain(m), pa = picToDomMatrix(m, a), pb = picToDomMatrix(m, b); assert.ok(isSlid(a, b)); drawn.push(slideBetween(m, a, pa, b, pb, waysBetween(a, pa, b, pb)).map.drawn); }
  assert.ok(drawn.every((x, i) => !i || x >= drawn[i - 1]) && drawn[0] < 1.02 && drawn.findIndex((x) => x > SLIDE_DRAWN) > 10, `${drawn.slice(0, 20).map((x) => x.toFixed(2))}`);
});
