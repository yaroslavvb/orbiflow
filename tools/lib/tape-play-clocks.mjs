// tape-play-clocks.mjs — the Clocks and the Scrolls for the GL tape: src/clocks-view.js createClocksView with its
// painters (clocks-mesh-gl.js, clocks-shutter-gl.js, clocks-ball-gl.js), wired as src/page-copies.js wires it, on the page's
// own disc (src/disc.js createDisc) and the stand-ins of tools/lib/gl-tape.mjs and tape-page.mjs.
//
// How near the page this is. The page calls the view from inside disc.draw (page.js wraps it): the pane draws, and
// while it moves its shutter takes the scrolls through the view's paintMesh into the pane's own GL context
// (chain-gl.js blurCanvas2D); then the view's sync draws what is left. Driving disc.draw needs page-loop.js's whole
// pattern stage (the scene, the commas, the weave), which the tape does not have yet. So this player calls the two
// in the order disc.draw does: paintMesh into the pane's GL context (the disc's chain-gl.js context, where there is
// one) while the picture moves and the chart has a mesh, then sync with what the pane would hand it. The camera's
// travel (page-camera.js clocksCam) is kept as the page keeps it. What the pane itself draws is not on this tape.
//
// The surface is set up by the caller's setupView (tools/lib/tape-play.mjs), the same as for the Fluid.
//
// The level is the governor's, as on the page (page-copies.js hands the view getTier: () => governor.tier): src/governor.js
// createGovernor made as page-governor.js makes it (its phone and touch are the row's form, as the page hands it the
// Fluid's), with `?tier=` for a level held, and told what the page tells it (tools/lib/tape-governor.mjs), the Clocks
// being no print of the Fluid's (page-ask.js fluidy()).

import { pageGovernor } from './tape-governor.mjs';

const ISSUE = (msg) => { throw new Error('tape-play-clocks: ' + msg); };

export async function playClocks(c, { page, tape, src, setupView, beatsOf, fnum }) {
  const [modelMod, hyp, discMod, viewMod, domainMod, tcStore, motionMod, matMod, sphereMod, govMod] = await Promise.all([
    src('model.js'), src('hyp.js'), src('disc.js'), src('clocks-view.js'), src('fluid-domain.js'), src('tc-store.js'),
    src('vendor/motion/motion-60hz.js'), src('scroll-frame.js'), src('sphere.js'), src('governor.js'),
  ]);
  const view = c.viewSpec, dev = c.dev;
  const { makeModel, parseSignature, shift, pan } = modelMod;
  const m = makeModel(parseSignature(view.sig));
  if (m.kind !== view.kind) ISSUE(`the view ${c.view} says ${view.kind} and the model of ${view.sig} is ${m.kind}`);
  tcStore.tcClear();
  if (c.tc) tcStore.tcSet({ ...tcStore.tcParse(c.tc), sig: domainMod.tcSigOf(m) });
  if (domainMod.tcSetRetryMs) domainMod.tcSetRetryMs(0);

  const pane = page.makeCanvas({ id: 'c2' });
  const disc = discMod.createDisc(pane, {});
  const paneGl = page.contexts[0] || null;
  const scene = await setupView(m, view, disc, c);
  const clocksCanvas = page.makeCanvas({ id: 'clocks' });

  // page.js: the piece the scrolls are laid on (scrollBase, with no scroll frame in the address), the plan, the camera
  let base = null;
  try { base = domainMod.baseFluidDomain(m); } catch { base = null; }
  if (!base) ISSUE('no piece for the scrolls on ' + view.sig);
  let plan = null;
  try { plan = domainMod.tcPlanOn(m, base); } catch { plan = null; }
  const cam = { M: [1, 0, 0, 0, 1, 0, 0, 0, 1], serial: 0 };
  const still = c.print === 'scrolls';
  const pacer = motionMod.createMotionPacer(motionMod.parseMotionConfig(globalThis.location.search, globalThis.location.hash));
  let moving = false, redraws = 0, pops = 0;
  // (the governor, as src/page-governor.js makes it; the page's own load() tells it of the load first)
  const governor = govMod.createGovernor({
    getGl: () => paneGl,
    isPhone: dev.form === 'phone' ? true : undefined,
    isTouch: dev.form !== 'desk' ? true : undefined,
    onTierChange: () => {},
  });
  const chartOf = () => (m.kind === 'H' ? disc.chart : m.kind === 'S' ? disc.sphereChart : view.chart);
  const gov = pageGovernor({ governor, page, isFluid: false, by: c.meterBy, workloadKey: `${view.sig}|${chartOf()}|${c.print}`, genLog: motionMod.genLog });
  gov.atLoad();
  const clocksView = viewMod.createClocksView({
    isShown: () => true, pictureDue: () => true,
    paneAnimating: () => moving,
    shutterFrames: () => pacer.getConfig().shutter, getTier: () => governor.tier,
    canvas: clocksCanvas, getModel: () => m, getBase: () => base, getPlan: () => plan, getDisc: () => disc,
    rawToPiece: domainMod.picToPieceRaw, foldedToPiece: matMod.scrollToPiece,
    dark: () => c.theme !== 'light',
    pop: () => { pops++; },
    redraw: () => { redraws++; },
    cameraTravel: () => cam.M,
    cameraMark: () => { const out = { M: cam.M, serial: cam.serial }; cam.M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; return out; },
  });
  clocksView.setOn(true, still);

  const t0 = page.clock.now();
  let drawn = 0, meshes = 0, lastT = t0;
  const [W0, H0] = page.picture;
  let handNow = null, speedNow = 0, handWas = null, movedLast = false;
  gov.setMoving(() => !!(handNow && handNow !== 'coast' && handNow !== 'fling') || speedNow > 0);
  for (const beat of beatsOf(c.script, dev.hz || 60)) {
    const t = t0 + beat.t;
    page.advanceTo(t);
    const seg = beat.seg, hand = seg.hand || null;
    handNow = hand; speedNow = seg.v || 0;
    if (beat.first) { gov.hand(handWas, hand); handWas = hand; }
    const p = pacer.step(t, { policy: hand === 'play' ? 'step' : 'catch' });
    if (!p.draw) continue;
    const dtSec = p.stepSec > 0 ? p.stepSec : 1 / 60;
    const speed = seg.v || 0;
    let omega = null, peirceVel = null, deltaH = null;
    if (speed > 0) {
      const px = speed * dtSec, a = seg.dir || 0, R = disc.Rpx();
      if (m.kind === 'H') {
        const S = hyp.mul(hyp.mul(hyp.rot(a), hyp.tx((2 * px) / R)), hyp.rot(-a));
        shift(m, S);
        cam.M = hyp.mul(S, cam.M);
        deltaH = motionMod.so21StepToPSU(S);
      } else if (m.kind === 'E') {
        const dx = (px * Math.cos(a)) / disc.scaleE, dy = (px * Math.sin(a)) / disc.scaleE;
        pan(m, [0, 0], [dx, dy]);
      } else if (disc.sphereChart === 'peirce') {
        // (page-camera.js movePattern: under Peirce's square a drag pans the square; the view's own shutter reads its velocity)
        const Gs = disc.sphereGeom ? disc.sphereGeom() : null, unit = Gs && Gs.S > 0 ? Gs.S : R;
        const dx = (px * Math.cos(a)) / unit, dy = (px * Math.sin(a)) / unit;
        sphereMod.panPeirce(m.st, dx, dy);
        disc.setPeircePan(m.st.peircePan);
        omega = { wx: 0, wy: 0, wz: 0, radPerSec: 0 };
        peirceVel = [dx / dtSec, dy / dtSec];
      } else {
        const ang = Math.min(0.9, px / R);
        pan(m, [0, 0], [Math.sin(ang) * Math.cos(a), Math.sin(ang) * Math.sin(a)]);
        omega = { wx: -Math.sin(a), wy: Math.cos(a), wz: 0, radPerSec: ang / dtSec };
      }
    }
    if (seg.zoom && seg.zoom !== 1) { disc.setZoom(disc.zoom * Math.pow(seg.zoom, 1 / seg.n)); gov.zoomStep(); }
    moving = speed > 0;
    if (moving) { gov.moved(t, { kind: m.kind, chart: chartOf(), deltaH, stepSec: p.stepSec, Rpx: disc.Rpx(), B: m.st && m.st.B }); movedLast = true; }
    else if (movedLast) { gov.still(); movedLast = false; }
    const motion = moving ? { kind: m.kind, open: dtSec, shutter: 1, frameT: dtSec, ...(omega ? { omega } : null), ...(peirceVel ? { peirceVel } : null) } : null;
    page.mark(`picture ${beat.picture} t=${fnum(t)} ${hand || 'rest'}${speed ? ' v=' + speed : ''} zoom=${fnum(disc.zoom)}`);
    // (the pane's shutter takes the scrolls through the mesh while the picture moves: page-copies.js underMesh, chain-gl.js)
    if (moving && paneGl && m.kind !== 'S') {
      const [w, h] = [Math.round(W0 * Math.min(2, dev.dpr || 1)), Math.round(H0 * Math.min(2, dev.dpr || 1))];
      if (clocksView.paintMesh(paneGl, null, w, h)) meshes++;
    }
    clocksView.sync({ kind: m.kind, chart: m.kind === 'H' ? disc.chart : undefined, sphereChart: m.kind === 'S' ? disc.sphereChart : undefined, rest: !moving, motion, ...(m.kind === 'S' ? { sphereOverlay: pane } : null) });
    page.frame(t);           // (the view's own frames: a still print's recovery, the Clocks' ticking)
    drawn++;
    if (drawn === 1 && paneGl) { governor.reclassify(paneGl); governor.reclassify(govMod.readGlRenderer(paneGl)); }
    // (page-fidelity.js afterFrameFidelity: the meter counts the picture, then the governor samples)
    gov.drawn(t, p, seg.cause);
    lastT = t;
    page.flush2D();
    await page.settle();
  }
  const st = clocksView.state(0);
  const snap = governor.snapshot();
  return {
    clocks: { on: st.on, still: st.still, copies: st.copies, drawn: st.drawn, dots: st.dots, shutter: st.shutter, why: st.why, classes: (st.classes || []).length },
    played: { pictures: drawn, meshes, redraws, pops, contexts: page.contexts.length, scene },
    // (a cell with a scripted meter says what the governor and the meter did; the others' last line is as it was)
    ...(c.meter ? { governor: { tier: snap.tier, mode: snap.mode, gpuClass: snap.gpuClass, reason: snap.reason, transitions: snap.transitions, latched: snap.latched, recentGpuSkipPct: snap.recentGpuSkipPct }, meter: gov.meter.stats() } : null),
  };
}
