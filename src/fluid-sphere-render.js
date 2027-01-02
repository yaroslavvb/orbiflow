// fluid-sphere-render.js — the ball's fluid on the screen, in each of the sphere's charts: still, or exposed along the way it
// turned since the frame before (two passes through a small sheet, or one pass of several moments).

import { sphereChartGeom, createSheetLut, LUT_SPECS, isSheetChart, sheetStep } from './sphere-chart.js';
import { dyeFaceRes, shutterMoments, shutterMapSide, directMoments, peirceTaps } from './plan-fluid-sphere.js';
import { inkSide, SOFTER } from './plan-late.js';
import { toColMajor3, mul3, transpose3 } from './gl-math.js';
import { softEnd, exposureWeights, radialTravelPx } from './exposure.js';
import { TAP_PITCH_PX } from './chain-gl-geom.js';
import { fluidDarkMode } from './fluid-shaders-common.js';
import { programsAhead, programsAtOnce } from './programs-ahead.js';
import { nameOfTexts, turnsOf } from './first-draw.js';
import { theLinks } from './card-programs.js';
import { turnFor } from './tc-turn.js';
import { APPLE_MAX_RE, readGlRenderer } from './device-profile.js';
import { GLOBE_ID, STEREO_ID, PEIRCE_ID, PROJDISC_ID, LAMBERT_ID, LEE_ID } from './chart-ids.js';

function expSO3(ux, uy, uz, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const t = 1 - c;
  return [
    c + t * ux * ux, t * ux * uy - s * uz, t * ux * uz + s * uy,
    t * uy * ux + s * uz, c + t * uy * uy, t * uy * uz - s * ux,
    t * uz * ux - s * uy, t * uz * uy + s * ux, c + t * uz * uz,
  ];
}

// (The moments of the two passes of the moving sphere's shutter, and how they are counted: the plan's shutterMoments.)
// With a soft end of `soft` steps behind the step (exposure.js) they stand along both, the last pass weighs them by the
// exposure's shape, and its count is even (exposureWeights). Where the longer way needs more of them to stand no
// further than TAP_PITCH_PX apart, the first pass takes more, which paints the smaller picture; then the last; and
// beyond the 14 a pass that the shaders take (a step of 132 CSS px) the soft end is cut to what they carry. `effective`
// is the moments in one step, which is what the meter is told. `even` is the plan's shutterMoments for the frame (never
// null here): its n1 is the even step's, by device and level, and with no soft end the moments are its own.
export const SPHERE_FLUID_MAX_TAPS = 14;
export function softSphereTentPlan(even, travelPx, soft = 0) {
  let n1 = even.n1;
  let e = soft > 0 ? Math.min(1, soft) : 0;
  if (!(e > 0)) return { n1, n2: n1 + 1, effective: n1 * (n1 + 1), soft: 0 };
  let n2 = n1 + 1 + ((n1 + 1) & 1);
  const need = travelPx * (1 + e) / TAP_PITCH_PX;
  if (n1 * n2 < need) n1 = Math.min(SPHERE_FLUID_MAX_TAPS, Math.ceil(need / n2));
  while (n1 * n2 < need && n2 < SPHERE_FLUID_MAX_TAPS) n2 += 2;
  if (n1 * n2 < need) e = Math.max(0, n1 * n2 * TAP_PITCH_PX / travelPx - 1);
  return { n1, n2, effective: Math.max(1, Math.floor(n1 * n2 / (1 + e) + 1e-9)), soft: e };
}

// A point that began on the visible hemisphere can reach at most
// z = -sin(angle) during a turn of less than a quarter revolution.
// The equal-area sheet has radius sqrt(1-z). Allow for filtering at
// its edge even on the smallest (512 px) temporary target.
export function globeSheetRadius(angle) {
  return Math.sqrt(1 + Math.sin(Math.min(Math.PI / 2, angle))) + 0.012;
}

/** The charts that show the ball as a disc: the globe, and the two of Poincaré's kind. */
const isDisc = (chartId) => chartId === GLOBE_ID || chartId === PROJDISC_ID || chartId === LAMBERT_ID;

/**
 * `ball`: what the engine's parts share (fluid-sphere-gl.js); `baseDyeRes`: the side of the ink's faces before a view asks for
 * more; `setDyeRes`: gives them another; `tent`: fluid-sphere-tent.js; `vao`: the engine's; `asyncCompile`: no frame waits for a program.
 */
export function createSphereRender(gl, ball, { dev, baseDyeRes, formats, targets, programs, tent, vao, setDyeRes, setPassState, asyncCompile = false }) {
  const mat3Scratch = new Float32Array(9);
  const mat3View = new Float32Array(9);   // (the frame's view matrix, kept through it: see openFrame)
  const tapLightBuf = new Float32Array(SPHERE_FLUID_MAX_TAPS);
  // (what the plan's levers of a frame are handed, and what the last of them answers: records kept here and filled
  //  before each call, so that a frame allocates nothing for them; src/plan-fluid-sphere.js)
  const renderFacts = {
    curLowTier: false, tier: 0, G: 1, Gs: null, wPx: 0, BASE_DYE_RES: baseDyeRes, reversed: false, vast: APPLE_MAX_RE.test(readGlRenderer(gl)), dark: false, canTentChart: false, travelPx: 0,
    plan: null, sLen: 0, globe: false, directTaps: 0, peirceTravelPx: 0, peirceStepPx: 0, nTaps: 0, dispTaps: 0, dispNoJit: false,
  };
  const peirceOut = { dispTaps: 0, dispNoJit: false };
  let lastBlurStats = null;

  // The tables by which Peirce's square and Lee's triangle are read (sphere-chart.js). In the page each is made between two pictures by the first who
  // asks for it, be it whoever sees a press coming that may bring its chart (prepareTables) or a frame in that chart; and until it is there the frames work
  // the map out at every pixel. (Until Sun 27 Dec 2026 the chart's first frame had its program linked, asked the card twice and drew the table: 22 pictures on his iPad)
  const tables = new Map([PEIRCE_ID, LEE_ID].map((id) => {
    let lut = null;
    const texts = LUT_SPECS[id], name = nameOfTexts(...texts), made = (asyncCompile ? programsAhead : programsAtOnce)({
      context: () => gl, specs: [texts], furnish([table]) { lut = createSheetLut(gl, id, vao, table.prog); return []; },
    });
    return [id, {
      ask: () => (made.ask() ? lut : null),
      mayComeAhead: (isPressNear) => (isPressNear ? theLinks.mayBeAhead(...texts) : turnsOf(gl).isMet(name)),
      letGo() { made.forget(); lut?.dispose(); lut = null; },
    }];
  }));
  /** Those that this card has made on an earlier visit, which cost next to nothing now; and where a press may be about to bring one of these charts both, as far as the card can (card-programs.js). */
  const prepareTables = (isPressNear) => { for (const it of tables.values()) if (it.mayComeAhead(isPressNear)) it.ask(); };

  /** The side of the ink's faces that a frame wants, in the chart `Gs`, on a picture `wPx` wide, at the level `tier`, and so much `softer` as the page has made it (plan-late.js). */
  function wantDyeRes(Gs, wPx, tier, softer = SOFTER[0]) {
    renderFacts.curLowTier = ball.lowTier;
    renderFacts.tier = tier;
    renderFacts.G = Array.isArray(ball.domain.group) ? ball.domain.group.length : 1;
    renderFacts.Gs = Gs;
    renderFacts.wPx = wPx / softer.size;
    renderFacts.reversed = !!turnFor(ball.domain);
    return inkSide(dyeFaceRes(dev, renderFacts), softer.ink);
  }

  // One frame, written anew at each: what the caller asks (render), and what follows from it (openFrame).
  const f = {
    wPx: 0, hPx: 0, across: 0, W: 0, H: 0, fitW: 0, cx: 0, cy: 0, Rpx: 0, chart: 'globe', zoom: 1, dark: false, jets: false, picToDom: null, before: null,
    nTaps: 0, open: 0, exposed: 0, shutter: 0, stepBeforePx: 0, turn: 0, filter: 0, targetFbo: null, tier: 0, softer: SOFTER[0], overlay: false, shown: null,
    cover: null,                                  // where a window of finer ink will hide the picture ({ B, halfR }, fluid-sphere-zoom-gl.js, covers), or null
    Gs: null, lut: null, outFbo: null, dpr: 1, meshR: 1, V: null, Vt: null, Vcol: null, darkMode: 0,
    tentT: 0,                                     // the part of the way back to the frame before that it is exposed over
  };
  // How far the picture went since the frame before: about the axis x, y, z (as long as `sLen`) by the angle `th`; in pixels, over
  // the exposure, in all (`travelPx`), by Peirce's slide (`panPx`), by the scale in the middle of the view (`stepPx`); the
  // soft end that such a frame wants; and the zoom's part.
  const way = { x: 0, y: 0, z: 0, sLen: 0, th: 0, travelPx: 0, panPx: 0, stepPx: 0, soft: 0, radial: 0 };

  function openFrame() {
    const { wPx, across, W, H, picToDom, open, exposed, targetFbo } = f;
    // The part of the way back to `before` the frame is exposed over: the step itself, or less; never beyond it.
    // `exposed` is the caller's word for it (fluid-shutter.js); without one it is read from `open`, how
    // long the shutter stands open in steps, as it always was: the first half of two steps, or `open` itself.
    // Behind it a fast frame has a soft end (exposure.js), by `shutter`, the motion setting in frames, and
    // `stepBeforePx`, the step of the frame drawn before; a caller that names no setting gets the even step.
    f.tentT = Math.min(1, exposed > 0 ? exposed : (open > 1.25 ? 0.5 * open : open));
    const Gs = f.Gs = sphereChartGeom(f.chart, W, H, picToDom && picToDom.peircePan, f.zoom, f.fitW || W);
    ball.chart = Gs.chart || 'globe';
    const dyeRes = wantDyeRes(Gs, across, f.tier, f.softer);
    if (dyeRes !== ball.dyeRes) setDyeRes(dyeRes);
    ball.inkPart = f.softer.ink;
    f.lut = tables.get(Gs.chartId)?.ask() ?? null;
    f.outFbo = targetFbo && targetFbo.fbo ? targetFbo.fbo : null;
    f.dpr = wPx / W;
    f.meshR = (f.Rpx + 3.0 / f.dpr) / 0.9659258262890683;
    f.V = (picToDom && picToDom.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
    f.Vt = transpose3(f.V);
    // (the view's matrix has an array of its own. In mat3Scratch it was overwritten by the first tent pass's two
    //  matrices before the second pass read it as uPicToDom, so what that pass samples from the dye itself, the part
    //  of the sphere the first pass's sheet does not reach, was turned wrongly: in the stereographic view under Play
    //  a circle, with the picture inside it and the picture outside it out of step. His note of Fri 11 Dec 2026,
    //  10:27: "I have a circular thing in the middle and the thing outside ... a sharp transition".)
    f.Vcol = toColMajor3(f.Vt, mat3View);
    f.darkMode = fluidDarkMode(f.dark, f.jets);
  }

  /** The ink that is shown: the fluid's own, or, handed in for this frame, the picture of it with a film (as large as the ink: fitInk, fluid-sphere-gl.js). */
  const shownInk = () => f.shown || ball.dyeCube.read;

  /** What a pass onto the screen is told of the view. `light`: its moments are averaged in linear light. */
  function bindView({ prog, u }, light) {
    const { Gs, W, H } = f;
    gl.useProgram(prog);
    gl.uniform1i(u.uMeshMode, Gs.chartId === GLOBE_ID ? 1 : 0);
    gl.uniform1f(u.uMeshR, f.meshR);
    gl.uniform1i(u.uSphereChart, Gs.chartId);
    gl.uniform1f(u.uSphereScale, Gs.S);
    gl.uniform2f(u.uCenter, f.cx, f.cy);
    gl.uniform1f(u.uRpx, f.Rpx);
    gl.uniform1f(u.uDpr, f.dpr);
    gl.uniform2f(u.uSize, W, H);
    gl.uniform2f(u.uInvPxScale, W / f.wPx, H / f.hPx);
    gl.uniformMatrix3fv(u.uPicToDom, false, f.Vcol);
    gl.uniform1f(u.uDark, f.darkMode);
    if (u.uOverlay != null) gl.uniform1f(u.uOverlay, f.overlay ? 1.0 : 0.0);
    if (u.uLinearLight != null) gl.uniform1f(u.uLinearLight, (light && !f.overlay) ? 1.0 : 0.0);
  }
  function openScreen() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.outFbo);
    gl.viewport(0, 0, f.wPx, f.hPx);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  /** The turn by `ang` about the frame's axis u as the matrix a uniform takes. */
  const turnCol = (ux, uy, uz, ang) => toColMajor3(expSO3(ux, uy, uz, ang), mat3Scratch);
  function bindPeirceLut(u, unit) {
    if (u.uPeirceLut != null) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, f.lut ? f.lut.tex : null);
      gl.uniform1i(u.uPeirceLut, unit);
    }
    if (u.uUsePeirceLut != null) gl.uniform1i(u.uUsePeirceLut, f.lut ? f.lut.useLut() : 0);
  }
  function unbind(unit, target) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, null); }
  /** The ball as a mesh on the globe, the whole screen in the other charts. */
  const drawBall = () => gl.drawArrays(gl.TRIANGLES, 0, f.Gs.chartId === GLOBE_ID ? 30 : 3);

  /** How far the picture went since the frame `before`: into `way`. */
  function readWay() {
    const { Gs, W, H, Rpx, before, tentT } = f;
    const Rrel = mul3(f.V, transpose3(before.view));
    const cosTh = Math.max(-1, Math.min(1, 0.5 * (Rrel[0] + Rrel[4] + Rrel[8] - 1)));
    way.x = Rrel[7] - Rrel[5]; way.y = Rrel[2] - Rrel[6]; way.z = Rrel[3] - Rrel[1];
    way.sLen = Math.hypot(way.x, way.y, way.z);
    const th = way.th = Math.atan2(0.5 * way.sLen, cosTh);
    const radialPx = way.radial ? radialTravelPx(way.radial, isDisc(Gs.chartId) ? Rpx : Infinity, f.cx, f.cy, W, H, before.zoomOffsetX, before.zoomOffsetY) * tentT : 0;
    const spScale = Gs.chartId === GLOBE_ID ? Rpx : (Gs.chartId === PROJDISC_ID || Gs.chartId === LAMBERT_ID ? (Gs.originScale || 0.5 * Rpx) : Gs.S);
    way.travelPx = th * spScale * tentT + radialPx;
    way.panPx = 0;
    if (isSheetChart(Gs.chartId)) {
      const [dux, duy] = sheetStep(Gs.chartId, [Gs.ox, Gs.oy], before.peircePan || [Gs.ox, Gs.oy]);
      way.panPx = Math.hypot(dux, duy) * Gs.S * tentT;
    }
    // (the step by the scale in the middle of the view, as the other prints' shutter on the sphere measures it)
    way.stepPx = th * (Gs.originScale || spScale) * tentT + way.panPx + radialPx;
    way.soft = f.shutter > 0 ? softEnd(way.stepPx, f.shutter, f.stepBeforePx, Math.min(W, H)) : 0;
  }

  /**
   * 2-pass SO(3) shutter on Globe/Stereo (and Peirce rotation when peircePan is stationary):
   * the even average of the dye along the step, from the view of the frame before to this one (30..90 moments).
   * The moments of it, or null where the frame has none: the plan's even moments, carried over the soft end (softSphereTentPlan, above).
   */
  function planTent() {
    const { chartId } = f.Gs;
    const canTent = !way.radial && (chartId === GLOBE_ID || chartId === STEREO_ID || chartId === PROJDISC_ID || chartId === LAMBERT_ID || (isSheetChart(chartId) && way.panPx < 0.25));
    renderFacts.canTentChart = canTent;
    renderFacts.travelPx = way.travelPx;
    renderFacts.tier = f.tier;
    const even = shutterMoments(dev, renderFacts);
    return even ? softSphereTentPlan(even, way.travelPx, way.soft) : null;
  }

  /**
   * The two passes. One step's way, evenly (tentT, in steps: 1 is the whole way back to `before`), and its soft end. Pass 2 lays
   * n2 moments over [0, reachT] looking back, at the middles of n2 equal parts, and weighs them by the
   * exposure's shape; pass 1 fills one such part (span1, centred on its moment) with n1. The n1 * n2 moments
   * then stand at equal distances over exactly [0, reachT]: nothing ahead of this view, and nothing before the
   * last one but the soft end. (Both passes over the whole of tentT, the first centred, made a tent over
   * [-0.5, 1.5] of the step with its ends in clusters: bands across a fast turn.)
   */
  function drawTent(plan, side) {
    const { th, sLen } = way, ux = way.x / sLen, uy = way.y / sLen, uz = way.z / sLen, chartId = f.Gs.chartId, globe = chartId === GLOBE_ID;
    const reachT = f.tentT * (1 + plan.soft);
    const rMax = globe ? globeSheetRadius(th * reachT)
      : chartId === PROJDISC_ID ? 1.35 : (isSheetChart(chartId) || chartId === LAMBERT_ID ? 2.5 : 2.0);
    // A moving frame's moments are averaged in linear light, each coloured first. On the dark ground the averaged dye
    // kept 77 to 85 % of the light at Play x16 and this keeps 99 to 104 % (the pixel measure of Sat 12 Dec 2026). On
    // the light ground too since Sun 13 Dec: against the mean of 72 sharp pictures of the Jets, weighed by the
    // exposure, the averaged dye stood 2.0 to 5.2 % of white away and this 0.6 to 1.7 (tools/lib/jets-bench.js, the
    // globe at 14 and 50 px a frame, the stereographic and Peirce's charts at 14). A phone has it too since that day:
    // the two passes colour a moment in the small sheet. That sheet holds light then, and the dark ground's is 0.003
    // of the whole, which eight bits cannot hold: where the card has no half floats the two passes average the dye,
    // as they did. The one pass (a short turn of the globe, Peirce's chart sliding, and where the sheet cannot be
    // made) keeps no sheet and sums in the shader's own numbers: it has the light on every card.
    const sheetLight = !!formats.isFloat && !f.overlay;

    const span1 = reachT / plan.n2;
    const dt1 = span1 / plan.n1;
    const startCan1 = mul3(f.Vt, expSO3(ux, uy, uz, (-0.5 * span1 + 0.5 * dt1) * th));
    const stepCan1 = mul3(mul3(f.Vt, expSO3(ux, uy, uz, dt1 * th)), f.V);
    const p1 = tent.pass1(), u1 = p1.u;
    setPassState();
    gl.bindFramebuffer(gl.FRAMEBUFFER, tent.sheet().fbo);
    gl.clear(gl.COLOR_BUFFER_BIT);   // (as drawFullscreen, gl-utils.js, which has why)
    gl.viewport(0, 0, side, side);
    gl.useProgram(p1.prog);
    gl.uniform1i(u1.uDyeCube, shownInk().attach(0));
    gl.uniformMatrix3fv(u1.uStartCan, false, toColMajor3(startCan1, mat3Scratch));
    gl.uniformMatrix3fv(u1.uStepCan, false, toColMajor3(stepCan1, mat3Scratch));
    gl.uniform1i(u1.uTaps, plan.n1);
    gl.uniform2f(u1.uDstInv, 1 / side, 1 / side);
    if (u1.uRmax) gl.uniform1f(u1.uRmax, rMax);
    gl.uniform1i(u1.uGlobe, globe ? 1 : 0);
    if (u1.uDark != null) gl.uniform1f(u1.uDark, f.darkMode);
    if (u1.uOverlay != null) gl.uniform1f(u1.uOverlay, f.overlay ? 1.0 : 0.0);
    if (u1.uLinearLight != null) gl.uniform1f(u1.uLinearLight, sheetLight ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    targets.countPass();

    const dt2 = reachT / plan.n2;
    const p2 = tent.pass2(), u2 = p2.u;
    openScreen();
    bindView(p2, sheetLight);
    gl.uniform1i(u2.uTmp, tent.sheet().attach(0));
    gl.uniform1i(u2.uDyeCube, shownInk().attach(1));
    bindPeirceLut(u2, 2);
    if (u2.uPeircePan != null) gl.uniform2f(u2.uPeircePan, f.Gs.ox, f.Gs.oy);
    gl.uniformMatrix3fv(u2.uStartRot, false, turnCol(ux, uy, uz, 0.5 * dt2 * th));
    gl.uniformMatrix3fv(u2.uStepRot, false, turnCol(ux, uy, uz, dt2 * th));
    gl.uniform1i(u2.uTaps, plan.n2);
    if (u2.uInvSpan) gl.uniform1f(u2.uInvSpan, 0.5 / rMax);
    if (u2.uShaped != null) gl.uniform1f(u2.uShaped, plan.soft > 0 ? 1.0 : 0.0);
    if (plan.soft > 0 && u2.uTapW != null) gl.uniform1fv(u2.uTapW, exposureWeights(plan.n2, plan.soft, plan.n2, tapLightBuf));
    drawBall();
    targets.countPass();
    gl.bindVertexArray(null);
    unbind(2, gl.TEXTURE_2D); unbind(1, gl.TEXTURE_CUBE_MAP); unbind(0, gl.TEXTURE_2D);
    ball.lastFbo = null;
    lastBlurStats = { n1: plan.n1, n2: plan.n2, total: plan.n1 + plan.n2, effective: plan.effective, passes: 2, jitter: false, tentTravel: way.travelPx, stepPx: way.stepPx, steps: 1 + plan.soft, coveredSteps: reachT };
  }

  // The moments of the frame that is drawn in one pass, its soft end, and whether they stand close enough to need no jitter.
  const one = { taps: 0, noJit: false, soft: 0 };
  function readOnePass() {
    // (the soft end where Peirce's chart slides or any spherical chart zooms; the plan's taps are handed the way over
    //  the whole exposure where they were handed the slide's, and the slide's beside it)
    const { nTaps } = f, { chartId } = f.Gs, stepPx = isSheetChart(chartId) ? way.travelPx + way.panPx : way.travelPx;
    one.soft = (isSheetChart(chartId) || way.radial) && stepPx > 0.35 ? way.soft : 0;
    const reachPx = stepPx * (1 + one.soft);
    renderFacts.peirceTravelPx = reachPx;
    renderFacts.peirceStepPx = stepPx;
    renderFacts.nTaps = nTaps;
    renderFacts.dispTaps = one.taps;
    renderFacts.dispNoJit = one.noJit;
    peirceTaps(dev, renderFacts, peirceOut);
    one.taps = peirceOut.dispTaps;
    one.noJit = peirceOut.dispNoJit;
    if (way.radial && !isSheetChart(chartId) && reachPx > 0.35) {
      const cap = dev.isPhone ? 24 : 64;
      const countedPx = (dev.isPhone || dev.isTouch) && reachPx >= 1.5 * stepPx ? stepPx : reachPx;
      one.taps = Math.max(nTaps, Math.min(cap, Math.ceil(countedPx / TAP_PITCH_PX)));
      one.noJit = (reachPx / one.taps) <= 1.8;
    }
    lastBlurStats = { n1: one.taps, n2: 0, total: one.taps, effective: Math.floor(one.taps / (1 + one.soft) + 1e-9), passes: 1, jitter: !one.noJit, stepPx: way.stepPx, steps: 1 + one.soft, coveredSteps: f.tentT * (1 + one.soft), ...(stepPx > 0 ? { tentTravel: stepPx } : null) };
  }

  /** The frame in one pass: still, or by its moments. `directTaps`: a short turn of the globe exposed directly, in so many. */
  function drawOnePass(directTaps) {
    const p = programs.display(), u = p.u, { Gs, before } = f;
    openScreen();
    setPassState();
    bindView(p, true);
    gl.uniform1i(u.uDyeCube, shownInk().attach(0));
    bindPeirceLut(u, 1);
    gl.uniform2f(u.uPeircePan, Gs.ox, Gs.oy);
    gl.uniform1i(u.uTaps, one.taps);
    // (the one pass reads its exposure from uOpen by the rule above: handed the part itself, it keeps it)
    gl.uniform1f(u.uOpen, f.open > 0 ? f.tentT : 0);
    if (u.uZoomLogDelta != null) gl.uniform1f(u.uZoomLogDelta, way.radial);
    if (u.uZoomAbout != null) gl.uniform2f(u.uZoomAbout, way.radial ? -(f.before.zoomOffsetX || 0) / f.Gs.S : 0, way.radial ? (f.before.zoomOffsetY || 0) / f.Gs.S : 0);
    // (the ball is drawn as far as its edge has gone since the shutter opened: at the far end of the exposure it was so much larger, and lay aside of here)
    if (way.radial) { const was = Math.exp(-way.radial * f.tentT * (1 + one.soft)), aside = Math.hypot(f.before.zoomOffsetX || 0, f.before.zoomOffsetY || 0); gl.uniform1f(u.uMeshR, f.meshR + Math.max(0, f.Rpx * (was - 1) + aside * Math.abs(1 - was)) / 0.9659258262890683); }
    if (u.uSoft != null) gl.uniform1f(u.uSoft, one.soft);
    gl.uniform1f(u.uTurn, f.turn);
    if (u.uNoJit != null) gl.uniform1f(u.uNoJit, one.noJit ? 1.0 : 0.0);
    if (u.uDyeFaceRes != null) gl.uniform1f(u.uDyeFaceRes, ball.dyeRes);
    if (u.uFilter != null) gl.uniform1i(u.uFilter, f.filter ? 1 : 0);
    if (u.uWinHalf != null) gl.uniform1f(u.uWinHalf, f.cover ? f.cover.halfR : 0);
    if (f.cover && u.uWinInv != null) gl.uniformMatrix3fv(u.uWinInv, false, toColMajor3(transpose3(f.cover.B), mat3Scratch));
    gl.uniform1i(u.uDirect, directTaps ? 1 : 0);
    if (directTaps) {
      const dt = way.th * f.tentT / directTaps;
      const x = way.x / way.sLen, y = way.y / way.sLen, z = way.z / way.sLen;
      gl.uniformMatrix3fv(u.uStartRot, false, toColMajor3(mul3(f.Vt, expSO3(x, y, z, 0.5 * dt)), mat3Scratch));
      gl.uniformMatrix3fv(u.uStepRot, false, toColMajor3(mul3(mul3(f.Vt, expSO3(x, y, z, dt)), f.V), mat3Scratch));
    } else if (f.nTaps > 1 && before && before.view) {
      // (the view's own rows: it is the way from the ball to the picture, and this is asked the way back, by columns)
      mat3Scratch.set(before.view);
      gl.uniformMatrix3fv(u.uPicToDomPrev, false, mat3Scratch);
      const [dux, duy] = sheetStep(Gs.chartId, [Gs.ox, Gs.oy], before.peircePan || [Gs.ox, Gs.oy]);
      gl.uniform2f(u.uPeircePanPrev, Gs.ox + dux, Gs.oy + duy);
    } else {
      gl.uniform2f(u.uPeircePanPrev, Gs.ox, Gs.oy);
    }
    gl.bindVertexArray(vao);
    drawBall();
    gl.bindVertexArray(null);
    unbind(1, gl.TEXTURE_2D); unbind(0, gl.TEXTURE_CUBE_MAP);
    ball.lastFbo = null;
  }

  function render(options = {}) {
    if (!programs.isReady() || !ball.domain || !programs.display()) return false;
    ({
      wPx: f.wPx, hPx: f.hPx, across: f.across = options.wPx, W: f.W, H: f.H, fitW: f.fitW = 0, cx: f.cx, cy: f.cy, Rpx: f.Rpx, chart: f.chart = 'globe', zoom: f.zoom = 1,
      dark: f.dark = false, jets: f.jets = false, picToDom: f.picToDom = null, before: f.before = null, nTaps: f.nTaps = 0, open: f.open = 0,
      exposed: f.exposed = 0, shutter: f.shutter = 0, stepBeforePx: f.stepBeforePx = 0, turn: f.turn = 0, filter: f.filter = 0,
      targetFbo: f.targetFbo = null, tier: f.tier = 0, softer: f.softer = SOFTER[0], overlay: f.overlay = false, shown: f.shown = null, cover: f.cover = null,
    } = options);
    openFrame();
    lastBlurStats = null;
    const { before } = f, moving = f.nTaps > 1 && f.open > 0 && !!before;
    way.radial = moving && before.zoomLogDelta ? before.zoomLogDelta : 0;
    way.travelPx = way.panPx = way.stepPx = way.soft = 0;
    let directTaps = 0;
    if (moving && before.view) {
      readWay();
      const plan = planTent();
      // (a short turn of the globe, exposed directly: the plan's directMoments. It gives 0 where its test fails and 4
      //  or more where it holds. On a small picture the soft end begins under that: then the two passes have it, and
      //  the plan is not asked)
      renderFacts.plan = plan;
      renderFacts.sLen = way.sLen;
      renderFacts.globe = f.Gs.chartId === GLOBE_ID;
      renderFacts.directTaps = 0;
      if (!(plan && plan.soft > 0)) directTaps = directMoments(dev, renderFacts);
      const side = shutterMapSide(dev);
      if (!directTaps && plan && way.sLen > 1e-6 && tent.ensure(side)) {
        drawTent(plan, side);
        return true;
      }
    }
    one.taps = directTaps || f.nTaps;
    one.noJit = directTaps > 0;
    one.soft = 0;
    if (moving) readOnePass();
    drawOnePass(directTaps);
    return true;
  }

  return {
    render, wantDyeRes, prepareTables,
    lastBlurStats: () => lastBlurStats,
    /** The table of the sheet that the last frame showed, Peirce's or Lee's; null for a chart that reads none. (The shock filter
     *  reads the flow through it, after the picture: fluid-display-sphere.js.) */
    sheetLut: () => f.lut,
    destroy() { for (const it of tables.values()) it.letGo(); },
  };
}
