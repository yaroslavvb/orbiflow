// tape-play.mjs — plays one cell of the GL tape: the page's own engines from a tree of src/, on the stand-ins of
// tools/lib/gl-tape.mjs and tools/lib/tape-page.mjs, through a script of frames.
//
// playCell(cell, { root }) takes every module of src/ from `root` (the tree you stand in, or a base tree that
// tools/plan-tape.mjs has checked out beside it) and everything else from here: the same cells and the same stand-in
// play both trees. It is meant to run once in a process or a worker of its own: the page's modules keep state.
//
// What it mirrors of the page, and from where (a player is the page around an engine, no more):
//   the Fluid and the Jets: createFluidLoop (src/fluid-loop.js) with the page's own createDisc, as src/page-fluid.js wires
//   them; a surface is loaded as page-load.js sets the disc up; a frame is page-loop.js's stage 'fluid.step' (the
//   pacer's beat, the step the camera made, what the hand does); the level is the governor's (src/governor.js
//   createGovernor as page-governor.js makes it, `?tier=` for a level held), told what the page tells it: a load, each
//   zoom step, the pointers, every moving frame and the rest after it, every picture with the skip meter's counts
//   (tools/lib/tape-governor.mjs), and what a script says (a level set, a hard motion, a rest forced).
//
// One cell to a thread (tools/plan-tape.mjs playAll makes a Worker for each): a dressed row's module hook, the module
// cache and the modules' own state (knobs, flags, caches) stay in a thread, and a second cell played in it is not the
// cell played alone (the tape's review, F10: a dressed cell then a plain one gave the plain one another tape).

import fs from 'node:fs';
import path from 'node:path';
import module from 'node:module';
import { pathToFileURL } from 'node:url';
import { createTape, fnum } from './gl-tape.mjs';
import { installPage } from './tape-page.mjs';
import { resolveCell } from './tape-cells.mjs';
import { playClocks } from './tape-play-clocks.mjs';
import { pageGovernor } from './tape-governor.mjs';
import { flatOf } from './flat-of.mjs';

const ISSUE = (msg) => { throw new Error('tape-play: ' + msg); };

/** What the address says for a cell: the level it holds (`tier`; none for 'auto'), its flags (`opt`) and its knobs (`q`). */
function addressOf(c) {
  const parts = [];
  if (c.level === 0 || c.level === 1 || c.level === 2) parts.push('tier=' + c.level);
  if (c.opt) parts.push('opt=' + encodeURIComponent(c.opt));
  if (c.q) parts.push('q=' + encodeURIComponent(c.q));
  return parts.length ? '?' + parts.join('&') : '';
}

/**
 * A dressed row: the engine is handed a class as a unit test hands it (`createFluidGL(canvas, { gpuClass })`), where no
 * renderer gives that class to the row's form. The page's own fluid-loop.js makes the engine with no class, so the
 * thread's import of src/fluid-gl.js from src/fluid-loop.js is answered by a module that is the real one in all but
 * createFluidGL, which adds the class to the options. Nothing of src/ is changed; the player checks afterwards that
 * the engine took the class (a tree whose loop makes the engine another way fails the cell instead of passing it).
 */
function installDress(root, dress) {
  // (the loader names a module by its real path: a tree in a temporary folder is reached through a link on macOS)
  const at = fs.realpathSync(path.join(root, 'src'));
  const real = pathToFileURL(path.join(at, 'fluid-gl.js')).href;
  const loop = pathToFileURL(path.join(at, 'fluid-loop.js')).href;
  const wrap = real + '?tape-dress';
  globalThis.__tapeDress = { ...dress };
  module.registerHooks({
    resolve(spec, ctx, next) {
      const r = next(spec, ctx);
      if (r && r.url === real && ctx.parentURL === loop) return { ...r, url: wrap, shortCircuit: true };
      return r;
    },
    load(url, ctx, next) {
      if (url !== wrap) return next(url, ctx);
      const at = JSON.stringify(real);
      return {
        format: 'module', shortCircuit: true,
        source: `import * as real from ${at};\nexport * from ${at};\nexport function createFluidGL(canvas, opts) { return real.createFluidGL(canvas, { ...(opts || {}), ...globalThis.__tapeDress }); }\n`,
      };
    },
  });
}

/** Numbers of a record as the tape writes them, so that a line of facts is the same on every machine. */
function facts(o, depth = 0) {
  if (o == null || typeof o === 'boolean' || typeof o === 'string') return o;
  if (typeof o === 'number') return Number.isInteger(o) ? o : Number(fnum(o));
  if (Array.isArray(o) || ArrayBuffer.isView(o)) return depth > 3 ? '[…]' : Array.prototype.map.call(o, (x) => facts(x, depth + 1));
  if (typeof o === 'object') {
    if (depth > 3) return '{…}';
    const out = {};
    for (const k of Object.keys(o).sort()) { const v = o[k]; if (typeof v !== 'function') out[k] = facts(v, depth + 1); }
    return out;
  }
  return String(o);
}

/**
 * Play one cell. Gives { id, digest, stats, facts, lines (if keep) }. Throws what the engine or a stand-in throws:
 * a cell that cannot run is the caller's to report, never a tape.
 */
export async function playCell(cellIn, { root, keep = false } = {}) {
  if (!root) ISSUE('no tree to play: give { root }');
  const c = resolveCell(cellIn);
  const tape = createTape({ keep });
  const dev = c.dev;
  const page = installPage({
    win: dev.win, screen: dev.screen, dpr: dev.dpr, coarse: dev.coarse, ua: dev.ua, maxTouchPoints: dev.maxTouchPoints,
    dark: c.theme !== 'light', search: addressOf(c), caps: dev.caps, picture: c.size || dev.win, seed: 20261213,
    noWebGL2: !!c.noWebGL2,
  }, tape);
  if (dev.dress) installDress(root, dev.dress);
  const src = (rel) => import(pathToFileURL(path.join(root, 'src', rel)).href);
  page.mark(`cell ${c.id}`);
  const player = PLAYERS[c.engine] || ISSUE('no player for the engine ' + c.engine);
  const out = await player(c, { page, tape, src });
  if (tape.refusals.length) ISSUE(`the stand-in refused ${tape.refusals.length} thing${tape.refusals.length > 1 ? 's' : ''} in this cell, and an engine may have gone on without them:\n  ` + tape.refusals.join('\n  '));
  tape.push('# facts ' + JSON.stringify(facts(out)));
  return { id: c.id, digest: tape.digest(), stats: tape.stats(), facts: facts(out), lines: tape.lines };
}

// ---- the script of frames --------------------------------------------------------------------------------------------

/**
 * The beats of a motion: one record a refresh of the screen, with what the script does at it. A device of 120 Hz has
 * two beats to a picture (the pacer says which is a picture's turn). A late picture is a picture's refreshes left out:
 * the browser, its frame missed, calls the page next a picture's time later, and the pacer finds the gap (p.gap >
 * p.div). (Until Sun 13 Dec 2026 the left-out refreshes were handed to the page as beats of their own, so the pacer
 * drew on them and no cell ever had a late picture: the fixer of the tape's review, F1.)
 */
function* beatsOf(script, hz) {
  const P = 1000 / hz, per = Math.max(1, Math.round(hz / 60));
  let t = 0, picture = 0;
  for (let si = 0; si < script.length; si++) {
    const seg = script[si];
    for (let k = 0; k < seg.n; k++) {
      const late = !!(seg.late && k > 0 && k % seg.late === 0);
      if (late) t += per * P;
      for (let b = 0; b < per; b++) {
        t += P;
        yield { t, seg, si, k, first: k === 0 && b === 0, last: b === per - 1, picture, late };
      }
      picture++;
    }
  }
}

// ---- a surface on the page's disc ------------------------------------------------------------------------------------

/**
 * A surface is loaded onto the page's disc as src/page.js load() sets it up: the chart (a frieze's, a rosette's or a
 * wallpaper's own list), the default view of the ball, the rosette's whole or its cover, the cell's
 * scale, the zoom. Gives what the players read back.
 */
function loadSurface(m, view, disc, c, { chartMod, euc, eucChart }) {
  const isRosette = m.kind === 'E' && !!m.st && !!m.st.rosette, isFrieze = m.kind === 'E' && !!m.st && !!m.st.frieze;
  const sub = m.kind === 'E' ? (eucChart.euclidSubtype(m) || 'wallpaper') : null;
  const chart = m.kind === 'E' ? eucChart.normEuclidChart(view.chart, sub) : view.chart;
  if (chart !== view.chart) ISSUE(`the chart ${view.chart} is not one of a ${sub}'s`);
  const riemannView = m.kind === 'E' ? eucChart.defaultRiemannView(sub) : null;
  const uhpAngle = m.kind === 'H' ? chartMod.defaultUhpAngle(m) : 0;
  if (m.kind === 'E') { disc.setEuclidSubtype(sub); disc.setRiemannView(riemannView); }
  disc.kind = m.kind;
  const opensWhole = isRosette && euc.rosetteWhole(m.st.rosette);
  disc.setWhole(opensWhole ? euc.ROSETTE_WHOLE : 0);
  disc.setCover(isRosette && !opensWhole ? euc.ROSETTE_VIEW : 0);
  let cellScale = 1;
  if (m.kind === 'E' && m.euclid && !isRosette && !isFrieze) { const em = euc.modelOfEuclid(m.st); if (em && em.det > 4.01) cellScale = 2 / Math.sqrt(em.det); }
  disc.setCellScale(cellScale);
  disc.setChart(chart, uhpAngle);
  if (m.kind === 'S') disc.setPeircePan(m.st.peircePan);
  const zoom = Number.isFinite(c.zoom) && c.zoom > 0 ? c.zoom : 1;
  disc.setZoom(zoom);
  return { isRosette, isFrieze, sub, chart, riemannView, uhpAngle, zoom, cellScale };
}

// ---- the Fluid and the Jets ------------------------------------------------------------------------------------------

async function playFluid(c, { page, tape, src }) {
  const dev = c.dev, view = c.viewSpec;
  const [modelMod, hyp, chartMod, euc, eucChart, motionMod, psuMod, govMod, loopMod, discMod, tcStore, domainMod, sphereMod] = await Promise.all([
    src('model.js'), src('hyp.js'), src('chart.js'), flatOf(src), src('euclid-chart.js'), src('vendor/motion/motion-60hz.js'),
    src('vendor/psu.js'), src('governor.js'), src('fluid-loop.js'), src('disc.js'), src('tc-store.js'), src('fluid-domain.js'), src('sphere.js'),
  ]);
  const { makeModel, parseSignature, shift, pan, cutsOf, setLen } = modelMod;
  const m = makeModel(parseSignature(view.sig));
  if (m.kind !== view.kind) ISSUE(`the view ${c.view} says ${view.kind} and the model of ${view.sig} is ${m.kind}`);
  if (c.tc) { tcStore.tcClear(); tcStore.tcSet({ ...tcStore.tcParse(c.tc), sig: domainMod.tcSigOf(m) }); }

  // the page's two canvases of the pattern, and its disc (src/page.js)
  const canvas = page.makeCanvas({ id: 'c2' });
  const stage2 = canvas.parentElement;
  const disc = discMod.createDisc(canvas, {});
  const chainGl = page.contexts[0] || null;

  // a surface is loaded: src/page-load.js load()
  const surf = loadSurface(m, view, disc, c, { chartMod, euc, eucChart });
  const { isFrieze, chart, uhpAngle } = surf;
  let { riemannView, zoom } = surf;

  // the loop of the Fluid and the Jets, as src/page.js makes it
  const slack = [];
  let governor = null, requests = 0;
  const printKind = c.print === 'fluid' ? 'fluid' : 'jets';
  const pacer = motionMod.createMotionPacer(motionMod.parseMotionConfig(globalThis.location.search, globalThis.location.hash));
  const fluid = loopMod.createFluidLoop({
    canvas, stage2, fluidBarEl: null, fluidBtns: [],
    getModel: () => m,
    getPrintKind: () => printKind,
    getProgramme: () => (c.print === 'waves' ? 'waves' : 'jets'),
    isPrintPaused: () => false,
    getChartKind: () => chart,
    getUhpAngle: () => uhpAngle,
    getRiemannView: () => riemannView,
    getCellScale: () => disc.cellScale,
    getMotionShutter: () => pacer.getConfig().shutter,
    isDark: () => c.theme !== 'light',
    getTier: () => (governor ? governor.tier : 0),
    isShown2: () => true,
    isDecomposing: () => false,
    getDisc: () => disc,
    hitAt: () => null, choose: () => {}, promote: (x) => x,
    onSetPrint: () => {}, onPaneOff: () => {}, onJetsLook: () => {},
    request: () => { requests++; },
    later: (key, fn) => { const at = slack.findIndex((e) => e.key === key); if (at >= 0) slack[at].fn = fn; else slack.push({ key, fn }); },
    cancelLater: (key) => { const at = slack.findIndex((e) => e.key === key); if (at >= 0) slack.splice(at, 1); },
  });
  const initStats = fluid.stats();
  if (dev.dress && dev.dress.gpuClass && !c.noWebGL2 && initStats && initStats.gpuClass !== dev.dress.gpuClass) {
    ISSUE(`the row dresses the engine as ${dev.dress.gpuClass} and it says ${initStats.gpuClass}: src/fluid-loop.js no longer makes it through createFluidGL of src/fluid-gl.js, and the player's hook must learn the new way`);
  }
  // the governor, as src/page-governor.js makes it
  governor = govMod.createGovernor({
    getGl: () => (fluid.getGlContext() && fluid.getGlContext().gl) || (fluid.gl && fluid.gl.gl) || chainGl,
    isPhone: initStats && initStats.isPhone ? true : undefined,
    isTouch: initStats && initStats.isMobile ? true : undefined,
    baseIters: initStats && Number.isFinite(initStats.pressureIters) ? initStats.pressureIters : undefined,
    onTierChange: () => { fluid.markDirty(); },
  });
  // (what the page tells the governor: tools/lib/tape-governor.mjs; page.js load() begins with it)
  const gov = pageGovernor({ governor, page, isFluid: true, by: c.meterBy, workloadKey: `${view.sig}|${chart}|${printKind}`, genLog: motionMod.genLog });
  gov.atLoad();
  fluid.resetOnLoad();
  fluid.applyOnLoad();
  if (c.motion === 'paint' && printKind === 'jets') fluid.setMode('draw');

  // frames: src/page-loop.js, stage 'fluid.step'
  let lateSeen = false, moved = 0, drawn = 0, painting = null, lastBeat = 0;
  const t0 = page.clock.now();
  const [W0, H0] = page.picture;
  let picW = W0, picH = H0;
  const setCard = (patch) => { for (const gl of page.contexts) gl.__tape.set(patch); };
  // (the hand of the beat played last, which the governor's rest timer asks about when it fires; the hand before it)
  let handNow = null, speedNow = 0, handWas = null, movedLast = false;
  gov.setMoving(() => !!(handNow && handNow !== 'coast' && handNow !== 'fling') || speedNow > 0);
  for (const beat of beatsOf(c.script, dev.hz || 60)) {
    const t = t0 + beat.t;
    lastBeat = beat.t;
    page.advanceTo(t);
    const seg = beat.seg, hand = seg.hand || null;
    handNow = hand; speedNow = seg.v || 0;
    if (beat.first) { gov.hand(handWas, hand); handWas = hand; }
    if (beat.first && seg.do) {
      const d = seg.do;
      if (d.gpuMs !== undefined || d.fenceLagMs !== undefined) setCard({ ...(d.gpuMs !== undefined ? { gpuMs: d.gpuMs } : null), ...(d.fenceLagMs !== undefined ? { fenceLagMs: d.fenceLagMs } : null) });
      if (d.tierUp) { const want = Math.max(0, Math.min(2, governor.tier + d.tierUp)); page.mark(`the level is set to ${want}`); governor.setTier(want); }
      if (d.noteMotion) { const went = governor.noteMotion(page.clock.now(), { workloadKey: `${view.sig}|${chart}|${printKind}`, hardMotion: true, isFluid: true }); page.mark(`the governor is told of a hard motion: ${went ? 'it moved to ' + governor.tier : 'it stays at ' + governor.tier}`); }
      if (d.noteRest) { const went = governor.noteRest(page.clock.now(), { force: true }); page.mark(`the governor is told of a rest: ${went ? 'it moved to ' + governor.tier : 'it stays at ' + governor.tier}`); }
      if (d.lose) {
        // (a reset of the card: every context of the page is lost, then each canvas hears of it, as a browser tells it)
        for (const gl of page.contexts) if (!gl.__tape.isLost()) gl.__tape.lose();
        for (const gl of page.contexts) if (gl.canvas && gl.canvas.dispatchEvent) gl.canvas.dispatchEvent({ type: 'webglcontextlost', statusMessage: '', preventDefault() {} });
        page.mark('the contexts are lost');
      }
      if (d.restore) {
        for (const gl of page.contexts) if (gl.__tape.isLost()) gl.__tape.restore();
        for (const gl of page.contexts) if (gl.canvas && gl.canvas.dispatchEvent) gl.canvas.dispatchEvent({ type: 'webglcontextrestored' });
        page.mark('the contexts are restored');
      }
      if (d.resize) { picW = Math.round(picW * d.resize); picH = Math.round(picH * d.resize); page.setPicture([picW, picH]); disc.invalidateSize(); fluid.invalidateSize(); fluid.markDirty(); page.mark(`the picture is ${picW}x${picH}`); }
      if (d.tap) {
        const x = d.tap[0] * picW, y = d.tap[1] * picH, at = disc.toPoint(x, y);
        if (at) { fluid.onPaintStart(at, 7, [x, y], page.clock.now()); fluid.onPaintEnd(7, true, at, disc.unitAt(at.p), [x, y]); }
      }
    }
    const playing = hand === 'play';
    const p = pacer.step(t, { policy: playing ? 'step' : 'catch' });
    if (!p.draw) continue;
    const dtSec = p.stepSec > 0 ? p.stepSec : 1 / 60;

    // the camera's step of this picture, and what the hand does (page-camera.js movePattern, moveStep; camera-accumulator.js)
    const fm = { deltaH: psuMod.psuI(), deltaE: motionMod.eI(), prevView: m.kind === 'S' && m.st.view ? m.st.view.slice() : null, prevPeircePan: m.kind === 'S' && chart === 'peirce' && m.st.peircePan ? [m.st.peircePan[0], m.st.peircePan[1]] : null };
    const speed = seg.v || 0;
    if (speed > 0) {
      const px = speed * dtSec, a = seg.dir || 0, R = disc.Rpx();
      if (m.kind === 'H') {
        const S = hyp.mul(hyp.mul(hyp.rot(a), hyp.tx((2 * px) / R)), hyp.rot(-a));
        shift(m, S);
        fm.deltaH = psuMod.psuMul(motionMod.so21StepToPSU(S), fm.deltaH);
      } else if (m.kind === 'E') {
        if (chart === 'riemann') {
          const ang = px / R, co = Math.cos(ang), si = Math.sin(ang), V = riemannView;
          riemannView = [co * V[0] + si * V[6], co * V[1] + si * V[7], co * V[2] + si * V[8], V[3], V[4], V[5], -si * V[0] + co * V[6], -si * V[1] + co * V[7], -si * V[2] + co * V[8]];
          disc.setRiemannView(riemannView);
        } else {
          const dx = (px * Math.cos(a)) / disc.scaleE, dy = chart === 'ring' || isFrieze ? 0 : (px * Math.sin(a)) / disc.scaleE;
          pan(m, [0, 0], [dx, dy]);
          fm.deltaE = motionMod.eMul([1, 0, dx, dy], fm.deltaE);
        }
      } else if (m.kind === 'S') {
        if (chart === 'peirce') {
          // (page-camera.js movePattern: under Peirce's square a drag pans the square, in its own units, G.S pixels each)
          const Gs = disc.sphereGeom ? disc.sphereGeom() : null, unit = Gs && Gs.S > 0 ? Gs.S : R;
          sphereMod.panPeirce(m.st, (px * Math.cos(a)) / unit, (px * Math.sin(a)) / unit);
          disc.setPeircePan(m.st.peircePan);
        } else {
          const ang = Math.min(0.9, px / R);
          pan(m, [0, 0], [Math.sin(ang) * Math.cos(a), Math.sin(ang) * Math.sin(a)]);
        }
      }
      moved++;
    }
    if (seg.zoom && seg.zoom !== 1) { zoom *= Math.pow(seg.zoom, 1 / seg.n); disc.setZoom(zoom); zoom = disc.zoom; gov.zoomStep(); }
    if (seg.each && seg.each.slider && m.kind !== 'S') {
      const cuts = cutsOf(m);
      if (cuts.length) setLen(m, cuts[0].id, cuts[0].len + seg.each.slider);
    }
    if (seg.each && seg.each.paint) {
      const x = (0.3 + seg.each.paint[0] * beat.k) * picW, y = (0.42 + seg.each.paint[1] * beat.k) * picH, at = disc.toPoint(x, y);
      if (at) {
        if (!painting) { fluid.onPaintStart(at, 3, [x, y], page.clock.now()); painting = { at, x, y }; }
        else { fluid.onPaintMove(painting.at, at, 3, [x, y], page.clock.now()); painting = { at, x, y }; }
      }
    } else if (painting) {
      fluid.onPaintEnd(3, false, painting.at, disc.unitAt(painting.at.p), [painting.x, painting.y]);
      painting = null;
    }
    const touch = hand === 'touch' || hand === 'fling';
    const paintingNow = !!fluid.isPainting();
    fm.playing = playing;
    fm.painting = paintingNow;
    fm.movingTouch = !!(touch && !playing && !paintingNow);
    fm.swiping = !!((hand === 'mouse' || hand === 'coast' || touch) && speed > 0 && !playing && !paintingNow);
    fm.holding = !!((hand === 'mouse' || hand === 'touch') && !(speed > 0));
    if (p.gap > p.div) lateSeen = true;

    // (page-lod.js: a frame in which the camera moved tells the governor before the draw; the first still one after it
    // starts the lod governor again from rest)
    if (speed > 0) { gov.moved(t, { kind: m.kind, chart, deltaH: fm.deltaH, stepSec: p.stepSec, Rpx: disc.Rpx(), B: m.st && m.st.B }); movedLast = true; }
    else if (movedLast) { gov.still(); movedLast = false; }
    page.mark(`picture ${beat.picture} t=${fnum(t)} ${hand || 'rest'}${speed ? ' v=' + speed : ''}${seg.zoom ? ' zoom=' + fnum(zoom) : ''} level=${governor.tier} step=${fnum(dtSec)} gap=${p.gap}/${p.div}`);
    if (fluid.hasDomain() && fluid.isActive()) {
      fluid.stepAndRender(dtSec, p, fm);
      drawn++;
      if (drawn === 1) { const gl = fluid.getGlContext() && fluid.getGlContext().gl; if (gl) { governor.reclassify(gl); governor.reclassify(govMod.readGlRenderer(gl)); } }
    }
    // (page-fidelity.js afterFrameFidelity: the meter counts the picture, then the governor samples)
    gov.drawn(t, p, seg.cause);
    page.flush2D();
    // what was put off to after the frame (loop.js later): each has one turn a picture, and stays while it says so
    for (const e of slack.splice(0, slack.length)) { if (e.fn(8) === true && !slack.some((x) => x.key === e.key)) slack.push(e); }
    await page.settle();
  }
  const st = fluid.stats(), fmx = fluid.getFidelityMetrics(), snap = governor.snapshot();
  const pick = (o, keys) => (o ? Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]])) : null);
  return {
    engine: pick(st, ['ready', 'active', 'mode', 'simRes', 'dyeRes', 'pressureIters', 'maxFoldSteps', 'sphereSimFaceRes', 'sphereDyeFaceRes', 'sphereMrtWidth', 'drsScale', 'isPhone', 'isMobile', 'gpuClass', 'multiscale', 'hypZoomActive', 'sphereZoomActive', 'zoomActive', 'bloomActive', 'stepCount', 'format', 'frames', 'shutFrames', 'cuspCadence', 'cuspCount', 'gpuHot', 'swipeSurrogateFrames', 'movingTouch']),
    fidelity: pick(fmx, ['simRes', 'dyeRes', 'wPx', 'hPx', 'bloomLevels', 'childActive', 'tier', 'displayFilter', 'shutTaps', 'drsScale']),
    governor: pick(snap, ['tier', 'mode', 'gpuClass', 'reason', 'floorTier', 'maxTier', 'transitions', 'isTouch', ...(c.meter ? ['latched', 'recentGpuSkipPct', 'learnedMotionTier', 'motionAnticipated'] : [])]),
    shutter: fluid.fluidShutter(),
    played: { pictures: drawn, moved, lateSeen, requests, contexts: page.contexts.length, zoom },
    // (a cell with a scripted meter says what the meter counted; the others' last line is as it was)
    ...(c.meter ? { meter: gov.meter.stats() } : null),
  };
}

// ---- the Clocks and the Scrolls ---------------------------------------------------------------------------------------

async function playClocksCell(c, ctx) {
  const [chartMod, euc, eucChart] = await Promise.all([ctx.src('chart.js'), flatOf(ctx.src), ctx.src('euclid-chart.js')]);
  const setupView = async (m, view, disc, cell) => { const s = loadSurface(m, view, disc, cell, { chartMod, euc, eucChart }); return { chart: s.chart, zoom: s.zoom }; };
  return playClocks(c, { ...ctx, setupView, beatsOf, fnum });
}

const PLAYERS = { fluid: playFluid, clocks: playClocksCell };
