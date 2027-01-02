// gl3.js — draws a pose of the figure (figure.js) with WebGL2: balls with holes, spikes, open necks; picks; labels.
//
//   const S = createStage3(canvas, labelLayer, { onTap(key | null), onChange(), pacer, loop });
//                             pacer, loop: the page's motion pacer and frame loop (loop.js), both required for a stage
//                             that draws: it asks loop.request('surface') for a turn and draws in S.tick(t, pace)
//   S.setPose(pose, deco)     deco: { color(f) -> [r,g,b], name(f), order(f) (a cone point's, for its mark), port(key) -> { name, color, order } (an end of a handle, a crown, a mirror's corner), selected: Set(keys), cutNo(c) -> text, cutSide(c) -> piece id,
//                                     loop: { piece, a, b, n, total, cap: [x, y, z, angle] | null } | null }   (the arc from a to b in the plane across n; the loop Cut will pinch)
//   S.eye()                   the direction from the figure to the eye;  S.eyeAtRest(): and what it will be once the figure has run on from a hand
//   S.view                    where the eye is, in the numbers the page's address holds: { az, el, zoom, roll }, and x, y, where the figure stands in its
//                             pane (place-hand.js, placeUnit); and lean, where a hand has brought it nearer about a place of it (figure-hold.js), what of that
//                             is the zoom's, right and down, and the zoom at which nothing of it is left; and rolled, how much of `roll` a hand has given a figure that stands part of the way open. Read whole, or set whole;  S.place()  where a hand has
//                             put it there, without that;  S.another()  another surface stands there from now on: that was about a place of the one before, and goes
//   S.frame(centre, radius, immediate)   what must stay in view (eased)
//   S.render()                draw now;  S.resetView();  S.ok (false without WebGL2)
//   S.setFine(k, canvas)      one of the sharp pictures that a figure at rest is read off (fine-coat.js); null gives back the k-th and all after it
//   S.setPart(k, canvas, places)   the k-th of the finer parts of the picture that what lies open wears, and where they are to lie on the card (open-picture.js, finerParts, packed); null gives them all back, and with a word for the last those that are not all there yet;  S.wearParts()  all are there, and are worn: where they lie is told with the journey
//   S.figurePx()              how many pixels of the canvas the figure's own radius has, as the eye stands
//   S.keyRoom()               how much lower, px, and how much smaller it stands at home for the key over it (key-room.js); keyOver, of what it is made with, says where that key is, and roomStays whether it keeps what it has, for another thing goes over it
//   S.whenLarger(px, fn)      fn is called once, when the figure is drawn with more of them than that
//   S.whenAnew(fn)            fn is called when the card, which had lost all that it had of this stage, is there again: with none of the pictures of setFine and setPart
//   S.side()                  the shorter side of the stage, CSS px
//   S.setTorusTile(canvas)    copy the Pattern tile onto the torus now, or, while a sheet covers it, as that goes (null for the unpainted surface)
//   S.setSkin(rule, world)    the print as a rule (skin-print.js) in the tile's place (null: none); world: from the torus's own
//                             two coordinates to the model's home frame (a printed shape brings its own, shape.home)
//   S.keepLast(moving, goes, under)  what stands there is to give way to other pictures of the figure, and (moving) to another pane: not at a stroke. under: with what is seen under the stage;  S.dropLast()  it is, after all
//   S.recolour(ms)            the next picture of the tile is the same print in other colours, and comes out of the one of now on the sheet itself, which goes on as it goes
//   S.card()                  the class of the graphics card (device-profile.js)
//   S.blurInfo()              what the shutter did at the last frame (blur3.js);  S.setMotion({ rate, shutter })
//   S.aside()                 where a hand has put the figure in its pane: { at: how far from its usual place, middle: that place, r: its radius, size: the pane's }, CSS px; null: nowhere else
//   S.slid()                  how a hand has what lies open, and how far it took it in that frame; null: nothing lies open there
//   S.edges()                 how the edges of the tiles went through their shutter in that frame, where the stage has these alone, over the Pattern at the end of Unfold; null: it has none there
//   S.askAhead()              what is asked of the card for it, at once: where the page opens on it
//   S.sizeAhead(box)          the canvas has the size that it will have in front, of the pane `box`, while the Pattern still stands there (page-boot.js)
//   S.warm(torus, free)       a little of what the stage is made of, ahead of its first figure (page-boot.js); true while there may be more. free: also what would hold a card that links in its line longer
//                             than a picture;  S.isHeld(torus)  some of that is left;  S.isComing(torus)  some of its programs are not there yet;  S.near()  a hand is about to press the tab: all of it is begun
//   S.awaiting()              the figure to be drawn waits for its programs, and the canvas shows what it showed
//   S.parting()               the pieces of a shape that is cut go apart, or together, in the picture that is shown
//   S.canOpen()               is the program there that a surface opens with (it is asked for where it is not)
//   S.firstDraw(torus, free)  once all of it is there: the first draw with one of its programs, with nothing to see; true while there may be more. free: with any, or else with one that this card has made on an
//                             earlier visit;  S.hasFirstDraws()  some are left
//
// A ball is one unit sphere mesh, moved and scaled; where an end stands on it the fragments are dropped (a clean
// round hole at every size), and the end's own surface (a spike, a neck: surfaces of revolution about the end's axis)
// is built on the CPU each frame and meets the ball along that hole's rim. Both sides of every surface are shaded:
// the outside teal, the inside sand, as on the Classification page.

import { handleSilhouetteError } from './handle-faceting.js';
import { cutBandStats } from './cut-band-jagged.js';
import { createTurner, viewOf, azElRollOf, axesOf, qangle, qmul, qconj, qpow, qunit, swing, flingVelocity, SPIN_TURN } from './turn.js';
import { calmMotion, screenDensity } from './browser.js';
import { stampOf, stepCoastingTail, trimTrail, GEST_R, createGestureTracker, createTwinTracker, createStepClock, twinReleaseVelocities, TWIN_LIFT, RUN_TAU, ZOOM_RUN_TAU, RUN_END, CATCH_SPEED, CATCH_LEFT } from './release.js';
import { createBlur3, createGuard, fineTaps, FINE_TAPS, MAX_TAPS, MOST, momentHullParts, hullSegmentCount, gatherTapCount, tooSwift, BLUR3_PROGRAM_SPECS } from './blur3.js';
import { shaderCompile } from './shader-compile.js';
import { createSurfaceAliasProbe, upperTrack } from './surface-alias.js';
import { perf as defaultPerf } from './perf.js';
import { defineFlag, flag, onFlagsChange } from './flags.js';
import { defineKnob, knob, onKnobsChange } from './knobs.js';
import { HOME_EYE } from './round-plate.js';
import { icosphere, shadeOf, mirrorCol, chosen, CORNER_BEAD, RAIL } from './gl3-mesh.js';
import { SEAM } from './drawing-lines.js';
import { lerp, smooth, wrapTurn } from './gl-math.js';
import { createFigureMesh, MAXE } from './gl3-figure.js';
import { leansIn } from './gl3-model.js';
import { createFigureNames, labelCovered, nudgeIn } from './gl3-names.js';
import { createSigns, SIGN_PROGRAM } from './signs-gl.js';
import { createPrintPass, leansAsTile, linesOnPrint, printedHullCamera, PRINTED_VERTEX, sheetOnScreen, sizeOf } from './gl3-printed.js';
import { backTo, clearOf, farthest, printFrame } from './printed-unfold.js';
import { between, wentUnder } from './open-hand.js';
import { isInSight, wallOf, clearOfPane, reachesFar } from './open-wall.js';
import { roundsOf } from './open-ball.js';
import { softEnd } from './exposure.js';
import { createRailPass } from './open-rims.js';
import { REACHES } from './strand-rails.js';
import { createEdgePass, EDGE_FRAGMENT, EDGE_VERTEX, WIDE as EDGE } from './open-edges.js';
import { createEdgeShutter, planOf, SHUT_FRAGMENT, SHUT_VERTEX } from './edge-shutter.js';
import { edgesSwift } from './plan-surface.js';
import { blurOnsetRamp } from './chain-gl-geom.js';
import { createPlainPass, PLAIN_FRAGMENT, PLAIN_VERTEX } from './open-plain.js';
import { slideTurn, wheelTurn, wheelUnit, wheelZoom } from './wheel-kind.js';
import { createWheelReader } from './wheel-route.js';
import { asksForPlace, createPlaceHand, placePx, placeUnit } from './place-hand.js';
import { asksForTurn, createTurnHand } from './turn-hand.js';
import { figureTurns } from './turn-stops.js';
import { ALL_ROOM, GAP, roomUnderKey } from './key-room.js';
import { NOT_ASIDE, PINCH_SLACK, asZoomed, asideAt, createFigureHold, createPair, createTwist, offMiddle } from './figure-hold.js';
import { leftAt as leftOfEnd } from './rim.js';
import { createApproach, createTaps, GIVES } from './two-taps.js';
import { classifyGpu, readGlRenderer, detectGovernorDevice } from './governor.js';
import { GLSL_HEAD, QUAD_VS, createGlBuffer, sizeCanvas } from './gl-utils.js';
import { askBack, openContext } from './rooms.js';
import { createGpuFenceTracker, fenceMetrics, finishGl } from './gpu-monitor.js';
import { cardIsBusy, mayDrawFirst, nameOfTexts, thePace, turnsOf } from './first-draw.js';
import { theLine } from './card-line.js';
import { theLinks } from './card-programs.js';
import { openCanvasBounds, restingBox } from './open-space.js';
import { boxOnItsWay, heldPlace, onItsWay } from './picture-place.js';
import { createLastPicture, LAST_FRAGMENT, LAST_VERTEX } from './last-picture.js';
import { createGlobeShutter, FAR, GLOBE_GATHER } from './globe-shutter.js';
import { createUprightPass, layOn, seenIn, UPRIGHT_FRAGMENT, UPRIGHT_VERTEX } from './open-upright.js';
import { BEFORE_UNIT, TORUS_UNIT, fluidTile, createFineTiles, createFinerTiles, createTorusTile } from './gl3-torus-tile.js';
import { VS_BALL, FS_BALL, VS_PATCH, patchFragment, VS_BEAD, FS_BEAD } from './gl3-shaders.js';
import { createSkinWear } from './skin-shaders.js';
import { skinStart } from './skin-print.js';
import { createScrollWear, noScrolls } from './skin-scrolls.js';
import { meetsFirst, pickFeature, rayAt } from './gl3-pick.js';

defineFlag('gl3.fastSliderMesh', true, {
  desc: 'Use coarse 3D surface tessellation while scrubbing sliders and snap back to full mesh at rest',
});
defineKnob('gl3.meshLod', ['full', 'coarse'], 'full');

/** The stage's programs, by their texts: those of every figure, its shutter and its signs; those of a figure that wears the print of its own shape; and the one of a torus that wears a rule. */
const PLAIN = [[VS_BALL, FS_BALL], [VS_PATCH, patchFragment(false)], [VS_BEAD, FS_BEAD], ...BLUR3_PROGRAM_SPECS, SIGN_PROGRAM];
const PRINT = [
  [GLSL_HEAD + PRINTED_VERTEX, patchFragment(true)], [GLSL_HEAD + EDGE_VERTEX, GLSL_HEAD + EDGE_FRAGMENT], [GLSL_HEAD + PLAIN_VERTEX, GLSL_HEAD + PLAIN_FRAGMENT],
  [GLSL_HEAD + LAST_VERTEX, GLSL_HEAD + LAST_FRAGMENT], [GLSL_HEAD + SHUT_VERTEX, GLSL_HEAD + SHUT_FRAGMENT], [GLSL_HEAD + UPRIGHT_VERTEX, GLSL_HEAD + UPRIGHT_FRAGMENT],
  [QUAD_VS, GLOBE_GATHER],
];
const RULE = [[VS_PATCH, patchFragment(false, true)]];

export { MAXE, labelCovered, nudgeIn };

/** How long a handle's cuffs take to come or go, ms (createStage3, S.setCuff). */
const CUFF_MS = 360;

/** How sound a mesh is: how many of its points are no place, how many of its triangles have no area (or a corner that is none), and how far a tube of the pose stands off the rims that it joins. */
export const computeMeshSanity = (verts, vertCount, idx, idxCount, pose = null) => ({ ...unsoundIn(verts, vertCount, idx, idxCount), maxCuffGap: cuffGapOf(pose) });
function unsoundIn(verts, vertCount, idx, idxCount) {
  let nonFiniteVerts = 0;
  let zeroAreaTris = 0;
  const vCount = Math.max(0, Math.min(vertCount | 0, verts ? Math.floor(verts.length / 12) : 0));
  for (let i = 0; i < vCount; i++) {
    const o = i * 12;
    if (
      !Number.isFinite(verts[o]) || !Number.isFinite(verts[o + 1]) || !Number.isFinite(verts[o + 2])
      || !Number.isFinite(verts[o + 3]) || !Number.isFinite(verts[o + 4]) || !Number.isFinite(verts[o + 5])
    ) {
      nonFiniteVerts++;
    }
  }
  const iCount = Math.max(0, Math.min(idxCount | 0, idx ? idx.length : 0));
  for (let i = 0; i + 2 < iCount; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    if (a >= vCount || b >= vCount || c >= vCount) {
      zeroAreaTris++;
      continue;
    }
    const oa = a * 12, ob = b * 12, oc = c * 12;
    const ux = verts[ob] - verts[oa], uy = verts[ob + 1] - verts[oa + 1], uz = verts[ob + 2] - verts[oa + 2];
    const vx = verts[oc] - verts[oa], vy = verts[oc + 1] - verts[oa + 1], vz = verts[oc + 2] - verts[oa + 2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const area2 = cx * cx + cy * cy + cz * cz;
    if (!Number.isFinite(area2) || area2 <= 1e-18) zeroAreaTris++;
  }
  return { nonFiniteVerts, zeroAreaTris };
}
function cuffGapOf(pose) {
  let maxCuffGap = 0;
  if (pose && typeof pose === 'object') {
    const tubes = Array.isArray(pose.tubes) ? pose.tubes : [];
    for (let ti = 0; ti < tubes.length; ti++) {
      const t = tubes[ti];
      if (!t || !Array.isArray(t.path) || t.path.length < 2) continue;
      const p0 = t.path[0], p1 = t.path[t.path.length - 1];
      if (t.a && Array.isArray(t.a.rimC) && p0) {
        const d = Math.hypot(p0[0] - t.a.rimC[0], p0[1] - t.a.rimC[1], p0[2] - t.a.rimC[2]);
        if (Number.isFinite(d) && d > maxCuffGap) maxCuffGap = d;
      }
      if (t.b && Array.isArray(t.b.rimC) && p1) {
        const d = Math.hypot(p1[0] - t.b.rimC[0], p1[1] - t.b.rimC[1], p1[2] - t.b.rimC[2]);
        if (Number.isFinite(d) && d > maxCuffGap) maxCuffGap = d;
      }
      if (t.a && Number.isFinite(t.a.rimR) && Number.isFinite(t.rho)) {
        const dr = Math.abs(t.a.rimR - t.rho);
        if (dr > maxCuffGap) maxCuffGap = dr;
      }
      if (t.b && Number.isFinite(t.b.rimR) && Number.isFinite(t.rho)) {
        const dr = Math.abs(t.b.rimR - t.rho);
        if (dr > maxCuffGap) maxCuffGap = dr;
      }
    }
    const pieces = Array.isArray(pose.pieces) ? pose.pieces : [];
    for (let pi0 = 0; pi0 < pieces.length; pi0++) {
      const p = pieces[pi0];
      if (!p || !Array.isArray(p.c) || !Array.isArray(p.ends)) continue;
      for (let ei = 0; ei < p.ends.length; ei++) {
        const e = p.ends[ei];
        if (!e || !Array.isArray(e.dir) || !Array.isArray(e.rimC) || !Number.isFinite(e.rimH)) continue;
        const ex = p.c[0] + e.dir[0] * e.rimH;
        const ey = p.c[1] + e.dir[1] * e.rimH;
        const ez = p.c[2] + e.dir[2] * e.rimH;
        const d = Math.hypot(ex - e.rimC[0], ey - e.rimC[1], ez - e.rimC[2]);
        if (Number.isFinite(d) && d > maxCuffGap) maxCuffGap = d;
      }
    }
  }
  return Math.round(maxCuffGap * 10000) / 10000;
}

/** So long the eye goes to another home round a figure that is in sight: S.homeAt. And so near home it is there, for an address has the eye to the thousandth of a radian; and so near, however its picture is turned, that one sees the figure as at home. */
const HOMING_MS = 800, AT_HOME = 2e-3, NEAR_HOME = 0.1;
/** The stage's view at home (its first view, S.resetView, the 0 and Home keys): round-plate.js's eye, at zoom 1. (S.homeAt has it elsewhere for a print whose ink is on another side) */
export const EYE0 = { az: HOME_EYE.az, el: HOME_EYE.el, zoom: 1 };

/** The angle (radians) between two views. */
const angleBetween = (p, q) => 2 * Math.acos(p && q ? Math.min(1, Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3])) : 1);

export function createStage3(canvas, labelLayer, { onTap = () => {}, onChange = () => {}, onFrame = null, onIdle = null, onStill = null, pacer = null, loop = null, perf: perfHooks = defaultPerf, isWheelZoomKey = () => false, sideKeysShift = () => false, keyOver = () => null, roomStays = () => false, onShadersReady = null, isUsed = () => true } = {}) {
  const isDomCanvas = typeof HTMLCanvasElement !== 'undefined' && canvas instanceof HTMLCanvasElement;
  const gl = canvas && typeof canvas.getContext === 'function' ? openContext(canvas, 'surface', { antialias: true, alpha: true, premultipliedAlpha: true }, { isUsed, isDear: true, lost: contextLost, back: contextBack }) : null;
  // What has to be asked of the graphics card is asked here, before anything is being made (openContext, by askAhead of gl-utils.js); and the name it
  // goes by, for its class.
  const stage3GpuClass = gl ? classifyGpu(readGlRenderer(gl), detectGovernorDevice(typeof window !== 'undefined' ? window : undefined, gl)).gpuClass : 'desktop_high';
  let glFailed = false;
  const S = { ok: !!gl, gl: gl || null, canvas, pose: null, deco: null, tubeLines: [], theme: { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.80, 0.16] }, times: { meshMs: 0, drawMs: 0, labelMs: 0 } };
  // Where the eye is: any view at all (turn.js), and how near. Until Thu 3 Dec 2026 it was an azimuth and an
  // elevation, the elevation stopped short of each pole (his note that day: "I can't rotate the shape freely, when I
  // scroll vertically it rotates until hitting some kind of wall at which point rotation stops").
  // S.view tells it in the numbers the page's address holds: the eye's azimuth and elevation, the zoom, and how far
  // the picture is turned about the line of sight (`roll`, counter-clockwise; 0 for every view the page could show
  // before). It is read whole and set whole: S.view = { az, el, zoom, roll, x, y }.
  const clampZoom = (x) => Math.max(0.45, Math.min(3.5, x));
  const turner = createTurner(viewOf(EYE0.az, EYE0.el));
  // (viewSet: the view was set from outside, not turned by a hand: the next frame is drawn sharp, with no smear from where the eye was.
  //  jumps: how often it was, by a key or an address, for a picture that is seen through this eye: S.camera)
  // (setting it draws nothing, as before: the page asks for the frame when the rest of what it shows is ready)
  // (a view that is set stands still: a run or a swipe still being played out ends there. stopMotion is given its
  // work where the run and the smoother are, further down; a stage that cannot draw never has any)
  let home = EYE0, zoom = EYE0.zoom, told = null, toldQ = null, toldZoom = 0, viewSet = true, jumps = 0, stopMotion = () => {};
  // (where the figure stands in its pane: how far its middle is from where it would be, right and down, in placeUnit)
  let place = [0, 0];
  /** The figure stands there in its pane, and no eye has turned: a hand has put it so, or the patch of Zip it up, which has the same place. */
  S.putAt = (x, y) => { place = [x, y]; told = null; };
  S.place = () => place.slice();
  // (a hand that brings it nearer, or turns it in its picture, holds the place of it that is under the hand (`hold`), and takes its middle aside for that, in the same measure: `aside`, figure-hold.js. tapFrom: how near it was as the second of two taps came)
  let aside = NOT_ASIDE, tapFrom = 0;
  const nearer = createApproach(calmMotion()), leansBy = (now) => { aside = now; told = null; };
  // (rolled: so much of the eye's roll a hand has given it while the figure stood part of the way open, radians. Of the eye's turns such a figure has the less the farther it has opened, 3 degrees of 5 half-way, and past half a turn it comes from the other side, and leaps: so by this one
  //  it goes round as a body, as far as the hand does: gl3-printed.js, printAxes.  rolledAt: { by, t }, how far that was as the hand let go of it, and where on its way the figure stood then; null: an address has it, and the next place that is told is the one)
  let rolled = 0, rolledAt = null;
  const rollTo = (by) => { turner.roll(by - rolled); rolled = by; told = null; };
  /** It is to be so near: by a key, or by a hand, and where that holds a place it has the last word (keepHold). */
  const zoomTo = (z) => { const was = zoom; zoom = clampZoom(z); if (zoom !== was) leansBy(asZoomed(aside, was, zoom)); };
  S.another = () => { hold.drop(); if (asideAt(aside, zoom).some(Boolean)) viewSet = true; rolled = 0; rolledAt = null; leansBy(NOT_ASIDE); };
  // (veiled: Unfold's sheet stands over the figure, which is not seen. The eye goes on as a hand and its run move it,
  // and nothing of the figure is drawn: S.veil, and the frame function below)
  let veiled = false, veiledFrames = 0, aliasEpoch = 0;
  Object.defineProperty(S, 'view', {
    enumerable: true,
    get() {
      if (!told || toldQ !== turner.q || toldZoom !== zoom) {
        const { lean, stood } = aside, [x, y] = asideAt(aside, zoom);
        toldQ = turner.q; toldZoom = zoom; told = { ...azElRollOf(toldQ), zoom, x: place[0] + x, y: place[1] + y, ...(lean[0] || lean[1] ? { lean: [...lean, stood] } : null), ...(rolled ? { rolled } : null) };
      }
      return told;
    },
    set(v) {
      if (!v) return;
      aliasEpoch++;
      const num = (x, d) => (Number.isFinite(x) ? x : d);
      stopMotion();
      turner.set(viewOf(num(v.az, EYE0.az), Math.max(-Math.PI / 2, Math.min(Math.PI / 2, num(v.el, EYE0.el))), num(v.roll, 0)));
      rolled = num(v.rolled, 0); rolledAt = null;
      zoom = clampZoom(num(v.zoom, EYE0.zoom));
      const [x, y, z] = v.lean?.length === 3 && v.lean.every(Number.isFinite) && v.lean[2] < zoom ? v.lean : [0, 0, 1];
      leansBy({ ...NOT_ASIDE, lean: [x, y], stood: z });
      S.putAt(num(v.x, 0) - x, num(v.y, 0) - y); viewSet = true; jumps++;
    },
  });
  /** The direction from the figure to the eye. */
  S.eye = S.eyeAtRest = () => axesOf(turner.q).e;
  /** The view as it is held: the unit quaternion [x, y, z, w] that takes the world to the eye (turn.js). A copy, for the checks. */
  Object.defineProperty(S, 'q', { enumerable: false, get: () => turner.q.slice() });
  // (with no WebGL, or shaders that will not compile, the page still asks these of the stage)
  S.rect = () => ({ left: 0, top: 0, width: 2, height: 2 }); S.wheeling = S.awaiting = S.parting = () => false; S.invalidateRect = () => {};
  S.blurInfo = () => ({ ok: false, blurActive: false, travel: 0, taps: 0, shutter: 0, draws: 0, smears: 0 }); S.setMotion = S.sheetSeen = S.ballSeen = S.slid = S.aside = S.lyingAt = () => null;
  S.loopState = () => ({ wantTick: false, dirty: false, animating: false, autonomous: false, smeared: false, grace: false, shaping: false });
  S.tick = () => false;
  S.stop = () => {};
  S.camera = () => null;                // (a stage that cannot draw has no eye to lend: unfoldview.js then looks from its own)
  S.homeAt = () => {}; S.isHome = () => true;
  // (the page hands the stage its colours as it opens. A stage that cannot draw had no setTheme, so in a browser with
  // no WebGL2 the page stopped there and never came up: found on Sat 5 Dec 2026. It keeps the colours and draws nothing)
  let meshDiag = { nonFiniteVerts: 0, zeroAreaTris: 0, maxCuffGap: 0, glErr: 0 }, isLookedAt = true;
  /** The mesh's points and triangles are gone through when somebody asks how sound it is, as an episode does now and then, or before a part of it is laid anew. (Until Wed 30 Dec 2026 that was done for every mesh of a slider, a tenth of a picture of 22∗) */
  const lookAtMesh = () => { if (!isLookedAt) Object.assign(meshDiag, unsoundIn(fig.pverts, fig.pn, fig.pidx, fig.pi)); isLookedAt = true; };
  S.meshStats = () => { lookAtMesh(); return { ...meshDiag }; };
  S.handleStats = () => null;
  S.cutBandInfo = () => null;
  S.getGpuMetrics = () => null;
  S.resetGpuMonitor = () => {};
  S.setTheme = (t) => { Object.assign(S.theme, t); };
  S.setTorusTile = S.setSkin = S.setFine = S.setPart = S.wearParts = S.recolour = S.keepLast = S.dropLast = S.setUpright = () => {};
  S.figurePx = S.side = () => 0; S.keyRoom = () => ALL_ROOM; S.whenLarger = S.whenAnew = () => {};
  S.card = () => '';
  // (nor had it cuffs to set: there a press of the scissors threw, before the pattern was drawn anew and the address
  //  written, and so did an address with the scissors on, as the page opened: found on Sat 12 Dec 2026)
  S.setCuff = () => {}; S.cuff = () => ({ at: 0, to: 0, ms: CUFF_MS });
  const blind = () => { S.setPose = S.frame = S.render = S.resetView = S.near = S.sizeAhead = () => {}; S.pick = () => null; S.warm = S.askAhead = S.firstDraw = S.isHeld = S.isComing = S.hasFirstDraws = () => false; return S; };
  if (!gl) return blind();
  const IDENT3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  /** The picture's own places, and its middle: for what is drawn on it and not in the figure's space. */
  const STRAIGHT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), NOWHERE = new Float32Array(3);
  const DEFAULT_CAP = new Float32Array([0, 0, 1, 0]);
  const STRIDE = 12 * 4;
  let gpuFence = null, gpuFrameSeq = 0;
  let ball = null, patch = null, bead = null, printPass = null, railPass = null, skinPatch = null, wear = null, scrolls = null, lastPicture = null, edgeShutter = null, uprightPass = null, globeShutter = null;
  let ico = null, ballMesh = null, hullMesh = null, beadMesh = null, everywhere = null;
  let pvao = null, pvb = null, prevPvb = null, pib = null;
  const fig = createFigureMesh(), { balls: cachedBallDraws, beads: cachedBeads, cutBands, faintEnds } = fig;
  let prevPverts = null;
  let uploadTorus = null;
  let blur = null, signs = null, aliasProbe = null;
  const NOOP_GPU = () => {};
  const gl3Finish = () => finishGl(gl);
  const spanOf = (name) => (perfHooks && typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage(name) : -1);
  const spanMesh = spanOf('gl3.mesh'), spanDraw = spanOf('gl3.draw'), spanBlur = spanOf('blur'), spanLabels = spanOf('gl3.labels');
  // ---- what the stage is made of, and when
  // While the Pattern alone is up it is made a step at a time, each in a turn of the page's spare time (S.warm; page-boot.js).
  // What is still to be made when a figure is to be seen is made then, at once (ensureGl). A question to the card waits, and
  // the page's pictures behind it, for all that was sent to the browser's card process before it. So what has to be asked is
  // asked before the first program is begun, and no step is taken before that process has come as far as the last one. Until
  // Wed 23 Dec 2026 all of it was one turn, 0.6 s into an opening, and the canvas was given its size, which asks, right behind
  // eight programs: 10 to 35 ms on a Mac that had made every one of them before, and 500 on one that had made none, where the
  // fluid's first pictures were still being got ready (his ask of that day: "drops in frames, hitches").
  const mkMesh = (m) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    createGlBuffer(gl, gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    createGlBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: m.idx.length };
  };
  // The programs: those of every figure and its shutter (plainProgs); the one of a figure that wears the print of its own shape
  // (printProg: gl3-printed.js) and the one of a torus that wears a rule (skinProg: skin-print.js). Those two are large, a tenth
  // to a quarter of a second on a machine that sees them first. awaited: the last frame was turned away for want of one of them.
  // life: the context's, between two losses of it (null while it is lost). What was being linked as it went is nobody's. hasStood: a figure has been drawn here.
  let plainProgs = null, printProg = null, skinProg = null, awaited = false, life = {}, hasStood = false;
  const programs = (specs, take) => {
    const of = life;
    return shaderCompile.compileAside(gl, specs.map(([vs, fs]) => [vs, fs, { label: 'gl3' }]), {
      label: 'Compiling 3D surface shaders',
      priority: 0,
      atOnce: () => !hasStood,
      onReady(made, errors) {
        if (of !== life) return;
        take(made.map((c) => c && { p: c.prog, u: c.u }), errors);
        if (!awaited || glFailed) return;
        request();
        if (typeof onShadersReady === 'function') onShadersReady();
      },
    });
  };
  // Before any of them is begun: what has to be asked.
  const toAsk = () => [
    () => {                                      // (nothing yet: this one waits for no other)
      gpuFence ??= createGpuFenceTracker(gl);
      if (perfHooks && typeof perfHooks.registerGl === 'function') perfHooks.registerGl('gl3', gl);
      uploadTorus ??= createTorusTile(gl, () => { tileDirty = true; request(); });   // (it comes back from a loss by itself)
      aliasProbe = createSurfaceAliasProbe(gl);
      plainProgs = programs(PLAIN, (made, errors) => {
        const err = errors[0] || errors[1] || errors[2];
        if (err) { S.ok = false; S.error = String(err.message || err); glFailed = true; return; }
        [ball, patch, bead] = made;
        gl.useProgram(ball.p); gl.uniformMatrix3fv(ball.u.uF, false, IDENT3); gl.useProgram(null);
        blur.attachPrograms(made.slice(3)); signs.give(made.at(-1));
      });
      printProg = programs(PRINT, ([made, edge, plain, over, shut, lit, globe]) => { lastPicture = over && createLastPicture(gl, over); edgeShutter = made && shut && createEdgeShutter(gl, shut); uprightPass = lit && createUprightPass(gl, lit); globeShutter = globe && createGlobeShutter(gl, globe); if (made) printPass = createPrintPass(gl, made, TORUS_UNIT, edge && createEdgePass(gl, edge), plain && createPlainPass(gl, plain)); });
      skinProg = programs(RULE, ([made]) => { skinPatch = made; });
    },
    () => { signs = createSigns(gl); blur = createBlur3(gl, null, { perf: perfHooks, deferPrograms: true, card: stage3GpuClass }); blur.ask(); },
  ];
  // While they are being linked: what asks nothing.
  const toMesh = () => [
    () => { beadMesh = mkMesh(icosphere(2)); everywhere = mkMesh({ pos: Float32Array.of(-1, -1, 1, 3, -1, 1, -1, 3, 1), idx: Uint32Array.of(0, 1, 2) }); },   // (and one triangle that has all of the picture, behind all there is: paleBeside)
    () => { hullMesh = mkMesh(icosphere(3)); },
    () => { ico = icosphere(4); ballMesh = mkMesh(ico); },
    () => {
      pvao = gl.createVertexArray(); pvb = gl.createBuffer(); prevPvb = gl.createBuffer(); pib = gl.createBuffer();
      gl.bindVertexArray(pvao); gl.bindBuffer(gl.ARRAY_BUFFER, pvb);
      gl.bufferData(gl.ARRAY_BUFFER, 3 * STRIDE, gl.DYNAMIC_DRAW);   // (three corners of nothing, for the first draws: firsts, below)
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, STRIDE, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, STRIDE, 24);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, STRIDE, 40);
      gl.bindBuffer(gl.ARRAY_BUFFER, prevPvb);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 12, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 12, gl.DYNAMIC_DRAW); gl.bindVertexArray(null);
      prevPverts = new Float32Array(3 * 4096);
    },
  ];
  // And while no picture is due (S.firstDraw), the first draw with each program. One that is linked cannot draw yet: the driver
  // builds what it draws with at its first draw, once for each layout of the corners and each way it is laid over what is there, on
  // the thread that puts the pictures of every page on the screen: 150 ms for the print's, on a card that never saw it, in the first
  // press of the Surface's tab. Nothing is seen of them. They let nothing through (NEVER); and the figure is painted first, as it
  // stands, for a canvas in sight is empty again once its picture is on the screen. (key: the program's texts and the way it draws, by which the next visit knows it.)
  // (`smears`: where it is a draw into the shutter's frame, is the figure that is up smeared with it?)
  const first = ([vs, fs], way, draw, smears = null) => ({
    key: nameOfTexts(vs, fs) + way, smears,
    make() {
      paint(cam);
      gl.depthFunc(gl.NEVER); draw(); gl.depthFunc(gl.LESS);
      gl.disable(gl.BLEND); gl.bindVertexArray(null);
    },
  });
  /**
   * Before the picture that goes through every pass (openShutter, warming), what it is drawn with for the first time: one behind each picture, once the card is through with the one before. A card that builds it anew at each visit has one program of 38,000 signs among it, and all of it in one picture
   * held a phone's for 0.05 s, right behind the first picture of a figure (Wed 30 Dec 2026). Not where they are new to it: each is a quarter of a second then, and the pane beside waits for its own. (And none that another figure is smeared with: on the second visit a press of the tab had three of
   * those made for the first time of all, 57 ms and 8 pictures on the played phone's card.) true while there is any.
   */
  function isPreparing() {
    const i = thePace.isBack() ? firsts.findIndex(({ smears }) => smears?.()) : -1;
    if (i < 0) return false;
    if (mayDrawFirst(turnsOf(gl).isMet(firsts[i].key))) { const [one] = firsts.splice(i, 1); one.make(); turnsOf(gl).sent(one.key); }
    request();
    return true;
  }
  const firstWith = ({ p }, vao) => { gl.useProgram(p); gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, 3, gl.UNSIGNED_INT, 0); };
  const print = (n) => () => printPass?.first(wearing(false).wear, n), laid = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); firstWith(patch, pvao); }, pale = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA); firstWith(bead, everywhere.vao); };
  const toDraw = () => [                         // (those of a torus last: it takes them from the end)
    // (what the first picture of a print is drawn with, and the lines on it; and the same as it is smeared, which the second picture tries: openShutter, warming)
    first(PRINT[0], 'print0', print(0)), first(PLAIN[1], 'laid', laid),
    first(PRINT[0], 'smeared', () => blur.first(print(0)), () => printed()), first(PLAIN[1], 'laid smeared', () => blur.first(laid), () => printed() && (fig.linesFrom >= 0 && fig.piSolid > fig.linesFrom || !!torusUnfold.shape.rims)),
    ...[[1, 1], [1, 2], [2, 3], [2, 4], [0, 5], [0, 6]].map(([of, n]) => first(PRINT[of], 'print' + n, print(n))),
    first(PLAIN[0], '3d', () => firstWith(ball, ballMesh.vao)),
    first(PLAIN[2], '3d', () => firstWith(bead, beadMesh.vao)),
    first(PLAIN[2], 'pale', pale), first(PLAIN[2], 'pale smeared', () => blur.first(pale)),   // (leaveBehind: paleBeside, and tellFar, of one moment and of several)
    first(PRINT[3], '3d', () => lastPicture?.draw(-1, -1, 1, 1, 0)), first(PRINT[5], '3d', () => uprightPass?.first()), first(PRINT[6], 'blocks', () => globeShutter?.first('blocks')), first(PRINT[6], '3d', () => globeShutter?.first()), first(PRINT[6], 'sums', () => blur.first(() => globeShutter?.first('sums'), true)),
    first(PRINT[6], 'laid', () => globeShutter?.first('laid')), first(PRINT[6], 'laid smeared', () => blur.first(() => globeShutter?.first('laid'))),
    ...[1, 2].map((n) => first(PRINT[1], 'shut' + n, () => edgeShutter?.first(0, () => printPass?.first(wearing(false).wear, n)))), ...[1, 2].map((n) => first(PRINT[4], 'shut' + n, () => edgeShutter?.first(n))),
    first(PLAIN[1], '3d', () => firstWith(patch, pvao)),
    first(RULE[0], '3d', () => { if (skinPatch) { gl.useProgram(skinPatch.p); wearing(false).wear.look(skinPatch.u); firstWith(skinPatch, pvao); } }),
  ];
  let asks = toAsk(), meshes = toMesh(), firsts = toDraw();
  const ways = new Set();                        // (in which ways a picture has been drawn on this context)
  const step = (list) => list.length > 0 && (list.shift()(), true);
  /** All of it is there, but for the programs, which are asked for. false where they cannot be made, and while the context is lost. */
  const ensureGl = () => {
    if (!life) { askBack(gl); return false; }
    while (step(asks) || step(meshes));
    plainProgs.want();
    return !glFailed;
  };
  if (!isDomCanvas && !ensureGl()) return blind();
  S.resetGpuMonitor = () => { if (gpuFence) gpuFence.reset(); };
  S.getGpuMetrics = () => {
    if (!gpuFence) return null;
    const m = fenceMetrics('gl3', gpuFence, gpuFrameSeq);
    m.fboPasses = smeared ? Math.max(1, lastK) : 0; m.drawCalls = draws > 0 ? 1 : 0;
    m.shutTaps = lastTaps || 0;
    m.renderW = canvas?.width || 0; m.renderH = canvas?.height || 0;
    return m;
  };
  let pvbCap = 0, prevPvbCap = 0, pibCap = 0;
  let prevPn = 0, prevPi = 0, prevTopo = 0, topoMatches = false;
  let prevBalls = [], prevBeads = [];
  // ---- camera, cached bounds, cached mesh, and 120 Hz wheel smoother
  let target = [0, 0, 0], radius = 2, goal = { c: [0, 0, 0], r: 2 }, dirty = true;
  let rectLeft = 0, rectTop = 0, rectW = 2, rectH = 2, openW = 2, shiftX = 0, sizeDirty = true, rectDirty = true;
  let meshDirty = true, meshLaid = 0, laidPose = null;                     // (and how often it has been laid, and for whom)
  let tileDirty = false, torusUnfold = null, printMotion = null;
  // (the last picture of Unfold goes in so many ms over the Pattern itself: torus-print.js, edgesOver)
  const LEAVES_MS = 340;
  let leftAt = -1;
  const foldedPrint = frame => frame?.t === 1 && !frame.tile ? frame.shape : undefined;
  /** The closed shape that the figure's own mesh is made of. (One that opens in its own figure's place, open-unfold.js, has it still: no mesh is made as it begins to open, nor as it has shut. The donut and
   *  the strip, which open by formulas of their own, have it for as long as the closed figure's lines stand: STILL_SHUT) */
  const closedPrint = frame => (frame?.bare ? undefined : frame?.shape?.closed ?? (frame?.t > 1 - STILL_SHUT && !frame.tile ? frame.shape : undefined)), bodyOf = (frame) => (frame?.bare ? 'bare' : closedPrint(frame)?.mesh);
  /** Is it a shape that is cut, and under Plain? Its mirrors and corners are drawn as the bare figure has them then (body-tints.js, layBare). */
  const cutBare = (frame) => !!(frame?.plain && closedPrint(frame)?.figure && closedPrint(frame).sheet?.pose);
  /** Does the figure wear the print of its own shape (gl3-printed.js)? Or is it a torus that wears a rule (skin-print.js), or works out its scrolls for itself (skin-scrolls.js)? */
  const printed = () => !!torusUnfold?.shape && torusUnfold.shape.id === S.pose?.model;
  const ruled = () => (!!wear?.on || !!torusUnfold?.scrolls) && S.pose?.model === 'torus';
  /** Plain, the page's own figure is drawn bare (S.pose.named), and has a sheet only for as long as it opens (torus-print.js). How much of the bare one is there still as that begins, and again as it is shut:
   *  what it alone has, the tips' colours and the necks' rims, has gone before anything has moved far, and the press itself changes nothing. */
  const BARE_TILL = 0.02, bareLeft = () => { const x = torusUnfold?.bare && S.pose?.named ? Math.max(0, 1 - (1 - torusUnfold.t) / BARE_TILL) : 0; return x * x * (3 - 2 * x); };
  /** The closed figure's own lines, its mirrors' rails, stand on it as it begins to open, for so much of the way: a rail is a tube of eight sides, and those of the opening's stand another way round. There was a
   *  hair along ∗22∗'s, 2∗∞∞'s and ∗∗'s at the press. */
  const STILL_SHUT = 0.002;
  /**
   * Are the programs there that this figure is drawn with? Those that are not are asked for, all at once. Until they have come
   * the stage goes on showing what it shows: the page does not wait, and no plain figure is seen before the painted one. (One
   * that cannot be made leaves the figure plain.)
   */
  const dressed = () => {
    const plain = plainProgs.want(), worn = printed() ? printProg.want() : !ruled() || skinProg.want();
    return plain && worn;
  };
  /** Is one of them still to come? (Nothing is asked for) */
  const lacks = () => !plainProgs?.isThere() || (printed() ? !printProg.isThere() : ruled() && !skinProg.isThere());
  /** Is the program there that a surface opens with? It is asked for where it is not: before the first figure in a print it may not have come yet. */
  S.canOpen = () => ensureGl() && printProg.want();
  // A fully open printed sheet and all of its tiles use screen coordinates.
  // No eye turns them, and a hand on them is not the eye's but the Pattern's (page-open-hand.js): until Thu 24 Dec 2026 it turned the closed figure and brought it nearer, unseen, and that one stood so as it was folded back.
  const screenFixed = () => printed() && (torusUnfold.t === 0 || torusUnfold.tile > 0);
  /** Does it stand part of the way open? */
  const opensNow = () => printed() && torusUnfold.t < 1 && !screenFixed();
  /**
   * A figure that a hand has turned as it stood part of the way open goes on. As it comes to lie flat, as its tile lies, that goes, over the last half of the way, and the eye has it no more; to there and back it is the same again. On its way shut it keeps it, and once it is shut
   * that is the eye's own. opened: did it stand part of the way open?
   */
  const ROLLS_BACK = 0.5, rollLeft = (t) => smooth(t / ROLLS_BACK);
  function goesOn(opened) {
    if (!opensNow()) {
      if (screenFixed()) rollTo(0);
      if (rolledAt && opened) { rolled = 0; rolledAt = null; told = null; }
      return;
    }
    rolledAt ??= { by: rolled, t: torusUnfold.t };
    const left = rolledAt.by * Math.min(1, rollLeft(torusUnfold.t) / rollLeft(rolledAt.t));
    if (left !== rolled) { rollTo(left); homed = true; }
  }
  // (quietly: no other picture is asked for. What stands on the stage stays, though it is not what is told now, until something asks for the next one)
  let unseen = false;
  S.setTorusUnfold = (journey, quietly = false) => {
    if (!journey && !torusUnfold) return;
    // (a slide of the pattern moves the print on the same mesh)
    if (bodyOf(journey) !== bodyOf(torusUnfold)) meshDirty = true;
    if (cutBare(journey) !== cutBare(torusUnfold)) { meshDirty = true; laidBody = null; }
    // (and a rail goes aside for a strand of the weave that runs along it: strand-rails.js)
    if (journey?.beside?.word !== torusUnfold?.beside?.word) { meshDirty = true; laidBody = null; }
    // (what a hand does with what lies open is none of it: S.slid)
    if (journey?.t !== torusUnfold?.t || journey?.tile !== torusUnfold?.tile) openedOn = true;
    const flat = screenFixed(), opened = opensNow();
    if (torusUnfold?.lines && !journey?.lines) edgeShutter?.drop();
    if (journey?.t !== torusUnfold?.t) roundHand.anew();
    torusUnfold = journey;
    // (what still ran on of a hand's turn was the figure's, and there is none to be turned)
    if (!flat && screenFixed()) { endHoming(); run = null; wStop(); roundHand.drop(); }
    if (rolled) goesOn(opened);
    leftAt = -1;
    tileDirty = true;
    if (quietly) unseen = true; else request();
  };
  // (isLaid: it is one that has been laid in parts, and has not as many px to a unit the one way as the other)
  let tileWidth = 0, tileHeight = 0, tileSide = 0, fluidInk = false, tileLate = null, isLaid = false;
  S.setTorusTile = (source, w = source?.width, h = source?.height) => {
    tileWidth = source ? Math.min(source.width, w) : 0;
    tileHeight = source ? Math.min(source.height, h) : 0;
    tileSide = source ? Math.sqrt(source.width * source.height) : 0; isLaid = false;
    fluidInk = fluidTile(source);
    // (veiled: nobody sees the figure, and under the Jets each picture was sent to the card all the same, with its mipmaps, until Wed 23 Dec 2026. The
    //  canvas keeps its picture, and is taken as the veil lifts, below. The fluid's own does not, and is taken at once)
    if (veiled && uploadTorus && source && !fluidInk) tileLate = source; else takeTile(source);
  };
  /** A picture that is laid in parts (flat-coat.js), `it`: the k-th of them, a canvas that lies there from x and y on;  and it is worn, all of it, until the next one comes by setTorusTile. */
  S.layTile = (k, canvas, x, y, it) => { if (ensureGl() && uploadTorus) uploadTorus.lay(k, canvas, x, y, it.wide, it.high); };
  S.wearLaid = ({ wide, high }) => { if (!uploadTorus?.laid()) return false; recolours = null; tileWidth = wide; tileHeight = high; tileSide = Math.sqrt(wide * high); return (isLaid = true); };
  // ---- what stands there takes another look, and another place
  // (kept: the last picture of before, the box it was drawn for, where the figure stood in it, how the open tile lay there if it was one, the eye it was seen by, and since when it goes. moves: from where the figure goes to its place, and since when.
  // stands: where it was in the last picture, on the page)
  // (seen: of one that goes for the key over it, when the last picture was. The scissors stand the page still for half a second on a surface with many cuts, and one that is so late takes no more than LATE_MS of the way with it)
  const GOES_OVER_MS = 320, MOVES_MS = 420, MOVES_WITHIN_MS = 1200, LATE_MS = 100;
  let kept = null, moves = null, stands = null;
  /** So much higher than the pane's middle, of half its height, an opened figure stands, clear of the strip of keys. */
  const lift = () => (printed() ? clearOf(torusUnfold, rectW, rectH, openW).up : 0) - (2 * keyRoom.down * placeShare()) / Math.max(1, rectH);
  /** How much of its own place a figure has: a printed one that opens goes from there to the middle, for what lies open there is the Pattern, which has a place of its own. */
  const placeShare = () => { const t = printed() ? torusUnfold.t : 1; return t * t * (3 - 2 * t); };
  /** The room that a closed figure has under the key over it (key-room.js), and what that went by; and how much of its size is left for that. It goes with the figure's own place as that opens. (isAnew: what is framed is another thing than the last picture had, or has been out of sight since) */
  let keyRoom = ALL_ROOM, keyRoomBy = '', overKey = null, isAnew = true;
  const sizeLeft = () => 1 - (1 - keyRoom.size) * placeShare();
  const figureR = () => (S.figurePx() * rectH) / Math.max(1, canvas.height);
  /** Where its middle would stand with none, and how far a hand has taken it from there, px of the pane. */
  const bareMiddle = () => [(rectW * (1 + shiftX)) / 2, (rectH * (1 - lift())) / 2], paneEnds = () => [openW > 2 ? openW : rectW, rectH];
  const placedBy = () => { const by = asideAt(aside, zoom); return placePx([place[0] + by[0], place[1] + by[1]], placeShare(), bareMiddle(), paneEnds(), [rectW, rectH], Math.hypot(...by) * placeUnit(...paneEnds())); };
  S.aside = () => { const at = placedBy(); return at.some(Boolean) ? { at, middle: bareMiddle(), r: figureR(), size: [rectW, rectH] } : null; };
  /** Where the figure is to stand in the pane as that is now: its middle and its radius, px of the page. */
  const placeInPane = () => { const [x, y] = bareMiddle(), [dx, dy] = placedBy(); return { x: rectLeft + x + dx, y: rectTop + y + dy, r: figureR() }; };
  /** Where it stands in the picture at the time `at`, and how much of the last picture is there still. */
  function standAt(at) {
    const to = placeInPane(), far = moves && Math.max(Math.abs(moves.from.x - to.x), Math.abs(moves.from.y - to.y), Math.abs(moves.from.r - to.r));
    const soft = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); }, share = (since, ms) => soft((at - since) / ms);
    if (moves && moves.since < 0 && far > 0.5) moves.since = at;
    if (moves?.seen !== undefined) { if (moves.since >= 0) moves.since += Math.max(0, at - moves.seen - LATE_MS); moves.seen = at; }
    const s = moves ? (moves.since < 0 ? +(at - moves.asked > MOVES_WITHIN_MS) : share(moves.since, MOVES_MS)) : 1;
    if (s >= 1) moves = null;
    stands = moves?.since >= 0 ? onItsWay(moves.from, to, s) : to;
    if (!kept) return;
    const { until } = kept, tile = torusUnfold?.tile ?? 0;
    if (kept.since < 0) { kept.since = at; kept.from = tile; }
    // (one that goes by the way as well is all there in its first picture, however far that has come by then, and has gone by `until`)
    kept.much = (1 - share(kept.since, kept.goes)) * (until === undefined ? 1 : kept.from > until ? soft((tile - until) / (kept.from - until)) : 0);
    // (a hand that turns the figure meanwhile turns the new one alone)
    if (!kept.much || kept.q !== turner.q) letGo();
  }
  function letGo() { kept = null; lastPicture?.drop(); }
  /** How the open tile and its copies lie in the picture: flat, in one plane, disc or globe. null while nothing of that is there. */
  const lies = () => (screenFixed() ? printFrame(torusUnfold, rectW, rectH, openW) : null);
  /** And as they are seen there. (The tile alone is as large as it is with its first copies, which its own frame does not say: gl3-printed.js) so: what of it is to be otherwise */
  const liesSeen = (so = null) => (screenFixed() ? printFrame({ ...torusUnfold, tile: torusUnfold.tile || 1e-9, ...so }, rectW, rectH, openW) : null);
  /**
   * Where their picture stands on the page, for a hand on it (page-open-hand.js): the pane, px of the window; the picture's middle in that; the radius of its disc or its globe, px; and the disc's name.
   * front, own: of a ball the radius that it has where nobody has turned it, and that of all of it as it has room in the pane, 0 where it is no larger (open-ball.js);  up: how high the picture's middle is above the pane's
   * wall: how much farther it may be thrown, px, and what is wanting where it has gone too far (open-wall.js, wallOf, which has `given`); null where no hand has a part in it, and on a ball
   */
  S.sheetSeen = (given) => {
    getRect();
    const f = liesSeen(), hand = f && torusUnfold.hand;
    // (what is clear of the pane: neither the panel stands there, nor the strip of keys)
    const wall = hand ? wallOf(torusUnfold.shape, torusUnfold.tile || 1e-9, f, liesSeen({ hand: null, zoom: hand.zoom, off: hand.off }), { ...clearOfPane(rectW, openW, torusUnfold.foot), px: rectW / 2 }, given) : null;
    return f && { wall, left: rectLeft, top: rectTop, width: rectW, height: rectH, openW: openW > 2 ? openW : rectW, x: (rectW * (1 + f.shift[0])) / 2, y: (rectH * (1 - f.shift[1])) / 2, r: (f.x * rectW) / 2, front: (f.front * rectW) / 2, own: (f.own * rectW) / 2, up: (f.shift[1] * rectH) / 2, chart: f.pole ? 'disc' : 'klein' };
  };
  /** Of a ball that lies open there, with a hand's part and a zoom as `so` has them: its radius, how high its middle is, and `own` as above, px. null: none does */
  S.ballSeen = (so) => { const f = liesSeen(so); return f?.ball ? { r: (f.x * rectW) / 2, up: (f.shift[1] * rectH) / 2, own: (f.own * rectW) / 2 } : null; };
  /**
   * What stands upright under a hand that turns what lies open, to be shown for as long as that is down (page-open-hand.js): { rings, rows, glow }, by px of the pane as it lies there now; null: nothing. It goes with the picture from there on
   * (open-upright.js)
   */
  let upright = null;
  S.setUpright = (sign) => { const f = sign && liesSeen(), had = upright; upright = f ? layOn(sign, f, rectW, rectH) : null; if (upright || had) request(); };
  S.upright = () => upright;
  /** p → [x, y]: at which px of the pane a place of the tile's plane is seen, as what lies open lies there now; null of what is behind a ball. */
  S.lyingAt = () => { getRect(); return seenIn(liesSeen(), rectW, rectH); };
  /** Over the picture that has just been painted, as it lies in that. */
  const paintUpright = (small) => { if (upright && screenFixed()) uprightPass?.draw(upright, liesSeen(), rectW, rectH, (small ? blur.mw : canvas.width) / Math.max(1, rectW)); };
  /** The last picture over the one that has just been painted. */
  function layLast() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    const { left, top, width, height } = boxOnItsWay(kept.box, kept.stood, stands), x = (v) => (2 * (v - rectLeft)) / rectW - 1, y = (v) => 1 - (2 * (v - rectTop)) / rectH;
    // (the picture has moved on under it, and each place of the last one goes with its place in that)
    const moved = kept.lies && !moves ? backTo(kept.lies, lies()) : null;
    if (moved) lastPicture.draw(-1, -1, 1, 1, kept.much, moved, kept.over); else lastPicture.draw(x(left), y(top + height), x(left + width), y(top), kept.much, null, kept.over);
  }
  /**
   * What stands on the stage is about to become another picture of the figure: the one of now goes over the next ones, and does not make place for them at a stroke. moving: its pane becomes another one, too,
   * and the figure goes from here to its place in that. It is asked before anything is changed, and may be asked again while the last one goes: the two together are the picture that goes then. goes: the ms
   * that it takes to go, less where the copies are on their way, which would be seen twice. under: { lay(g, box, k), alone, until }: what is seen under the stage goes with it, as `lay` puts it on a canvas, `box` of the page at k of its pixels to a CSS
   * px; alone: the stage has nothing over it that is seen; over: and that is nothing but what lies over a flow, which goes on under it in the pictures to come; until: it goes by the way back from the end as well, and has gone by that
   * place of the copies' way, however quick that is.
   */
  S.keepLast = (moving = false, goes = GOES_OVER_MS, under = null) => {
    if (!cam || !S.pose || unseen || veiled || awaited || glFailed || gl.isContextLost() || calmMotion()) return;
    ensureSize();
    if (!(rectW > 2 && rectH > 2)) return;
    const at = lastRenderedAt;
    standAt(at);
    if (moving) moves = { from: stands, since: -1, asked: performance.now() };
    // (one that runs on from a hand's turn is another picture in every frame, and no hand or eye sees it change. One that goes home by itself waits for the picture that goes over it: stepRun)
    if (!lastPicture || !ball || (run && !run.goes)) { letGo(); request(); return; }
    cam = matrices();
    if (under?.alone) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } else paintSharp();
    if (kept) layLast();
    if (under) {
      const o = document.createElement('canvas'), g = o.getContext('2d');
      o.width = canvas.width; o.height = canvas.height;
      if (g) { under.lay(g, { left: rectLeft, top: rectTop, width: rectW, height: rectH }, canvas.width / rectW); lastPicture.under(o); }
      // (the card has its copy, and this one is given back: 20 MB on a laptop, one each time a thumb leaves the end, which a browser would hold until it next sweeps)
      o.width = o.height = 0;
    }
    lastPicture.take(canvas.width, canvas.height);
    kept = { box: { left: rectLeft, top: rectTop, width: rectW, height: rectH }, stood: stands, lies: under?.alone && !under.over ? null : lies(), over: !!under?.over, q: turner.q, since: -1, much: 1, goes, until: under?.until };
    request();
  };
  S.dropLast = () => { letGo(); moves = null; request(); };
  /**
   * The next picture of the tile (setTorusTile) is the same print in other colours: it comes out of the one of now in so many ms, on the sheet itself, which goes on as it goes. Asked again half way it turns back from there. It goes by the
   * way as well, and is over when the tile lies flat, however quick the thumb: the copies come then, in a picture of their own. 0: that has come, or another print, and none comes out of this one. (Not the stage's last picture over the next ones, as keepLast has it: under a thumb the sheet was seen twice, 30 to 90 px apart, and under a hand that turned it all colours changed at a stroke)
   */
  let recolours = null;
  S.recolour = (ms) => {
    const sheet = cam && S.pose && !unseen && !veiled && !awaited && !glFailed && uploadTorus, left = recolours?.much ?? 0;
    if (!ms || !sheet || !uploadTorus.keep()) { uploadTorus?.drop(); recolours = null; return; }
    recolours = { since: -1, ms, from: 1 - left, at: torusUnfold?.t || 1, much: 1 - left };
    request();
  };
  function stepRecolour(at) {
    if (!recolours) return;
    if (recolours.since < 0) recolours.since = at;
    const x = Math.min(1, Math.max(0, (at - recolours.since) / recolours.ms));
    recolours.much = recolours.from * (1 - x * x * (3 - 2 * x)) * Math.min(1, (torusUnfold?.t ?? 1) / recolours.at);
    // (nor is there any of it on a card that has lost what it had, or where the print has been taken off meanwhile)
    if (x >= 1 || !uploadTorus.keeps) { uploadTorus.drop(); recolours = null; }
  }
  let sharp = null;
  S.setFine = (k, picture) => { if (picture) { if (ensureGl()) (sharp ??= createFineTiles(gl)).put(k, picture); } else sharp?.drop(k); };
  let finer = null;
  S.setPart = (k, picture, places) => { if (picture) { if (ensureGl()) (finer ??= createFinerTiles(gl)).put(k, picture, places); } else finer?.drop(!places); };
  S.wearParts = () => finer?.wear();
  S.figurePx = () => { ensureSize(); return (canvas.height / 2) * zoom * sizeLeft() * Math.cos(FOV / 2) / 1.02 / Math.max(1, 1 / Math.min(1, openW > 2 && rectH > 2 ? openW / rectH : canvas.width / Math.max(1, canvas.height))); };
  S.side = () => { ensureSize(); return Math.min(rectW, rectH); };
  S.keyRoom = () => ({ ...keyRoom });
  let larger = null;
  S.whenLarger = (px, fn) => { larger = { px, fn }; };
  const anew = [];
  S.whenAnew = (fn) => { anew.push(fn); };
  function takeTile(source) {
    tileLate = null;
    if (uploadTorus || (source && ensureGl() && uploadTorus)) uploadTorus(source);   // (a picture that comes first makes the stage's programs)
  }
  /** The class of the graphics card (device-profile.js), for one who chooses the size of a picture it is handed (plan-surface.js). */
  S.card = () => stage3GpuClass;
  let skinWorld = null;
  S.setSkin = (rule, world = null) => {
    if (!wear && !rule) return;
    wear ??= createSkinWear(gl);
    if (wear.rule === rule && String(skinWorld) === String(world)) return;
    wear.set(rule); skinWorld = world;
    tileDirty = true;
    request();
  };
  /** What the program that wears the print is told of it: the pixels of the picture being drawn to a CSS pixel, and the most that a line may be wide, which grows as the figure is brought near and does not shrink with it, as in the Pattern. */
  const wearing = (small) => ({ wear: wear ??= createSkinWear(gl), px: (small ? blur.mw : canvas.width) / Math.max(1, rectW), near: Math.max(1, zoom), theme: S.theme, chosen: (key) => chosen(S.deco || {}, key), sharp, scrolls: scrolls ??= createScrollWear(gl), finer, runs: fluidInk, old: recolours && { unit: BEFORE_UNIT, much: recolours.much } });
  // The figure's sheets that are no balls, coarse (gl3-mesh.js, shadeOf). One hides a point when it is nearer to the eye by
  // more than a corner's bead stands out of its own sheet.
  let shade = null;
  // A handle's cuffs (the cut at its waist: the gap, the two inked rims, the two beads) are there only while the
  // scissors are on; without them a handle is a smooth tube. His note, Sat 5 Dec 2026, 00:02: "the handles should
  // only have cuff rotators only when cut mode is activated. When cut mode is not active, they should just be smooth
  // handles. And when I press the cut mode, they should animate ... smoothly go to what they currently are".
  // cuff: 0 the smooth tube, 1 the cuffs as they were; it goes from one to the other in CUFF_MS (S.setCuff).
  let cuff = 1, cuffFrom = 1, cuffTo = 1, cuffAt = -1;
  const FOV = 0.5;
  const names = createFigureNames(labelLayer, FOV);
  // In a frame that is exposed the stage draws the names and marks itself, into every moment of it (signs-gl.js). signed: those of that frame (names.signs), null in a sharp one
  let signed = null;
  /** How the sheet that opens lies in the picture that the eye has, for the marks on it (names.look); null where none opens. lay: where not as it is now */
  const sheetFor = (eye, lay = torusUnfold) => (printed() && lay?.shape.opens && (lay.t < 1 || lay.tile > 0) ? sheetOnScreen(lay, eye, rectW, rectH, openW) : null);
  /** The signs over what has just been drawn for that eye. */
  const paintSigns = (eye) => { if (signed) signs.paint(signed.list, signed.at(eye, sheetFor(eye)), rectW, rectH); };
  /** And the ways that they went, times `much`, among the figure's: from where the one eye saw them to where the other does. small: for the picture of one moment */
  const signWays = (from, to, small, much, lay) => {
    if (signed) signs.ways(blur.prog, signed.list, signed.at(from, sheetFor(from, lay)), signed.at(to, sheetFor(to)), rectW, rectH, small ? [blur.mw / 2, blur.mh / 2] : [blur.w / 2, blur.h / 2], much);
  };
  const mkCamSlot = () => ({
    VP: new Float32Array(16), P: new Float32Array(16),
    eye: new Float32Array(3), r: new Float32Array(3), u: new Float32Array(3), e: new Float32Array(3), f: new Float32Array(3), tg: new Float32Array(3),
    q: null, interpQ: [0, 0, 0, 1], dist: 0, at: [0, 0],     // (at: the place that a hand has given the figure, of half the picture's width and height, up is up)
    rolled: 0,
  });
  const _camCur = mkCamSlot(), _camHand = mkCamSlot(), _camOne = mkCamSlot(), _camTwo = mkCamSlot(), _camStart = mkCamSlot(), _camMoment = mkCamSlot(), _camSeg0 = mkCamSlot(), _camSeg1 = mkCamSlot();
  const _scratchV = new Float32Array(16), _scratchLight = new Float32Array(3), _lineEye = { VP: new Float32Array(16), r: new Float32Array(3), u: new Float32Array(3), eye: new Float32Array(3), light: new Float32Array(3) };
  const _scratchTg = [0, 0, 0];
  /** The last pictures: the eye of each, when it was drawn, how far it went from the one before it (step, CSS px; 0: it stood, or was set there), and that one (was). */
  const pictures = [0, 1, 2].map(() => ({ q: null, dist: 0, left: 1, tg: new Float32Array(3), at: [0, 0], t: 0, shape: 0, w: 0, h: 0, lay: null, step: 0, was: null }));
  function axesInto(q, r, u, e) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const xx = x * x, yy = y * y, zz = z * z;
    const xy = x * y, xz = x * z, yz = y * z;
    const wx = w * x, wy = w * y, wz = w * z;
    r[0] = 1 - 2 * (yy + zz); r[1] = 2 * (xy - wz); r[2] = 2 * (xz + wy);
    u[0] = 2 * (xy + wz); u[1] = 1 - 2 * (xx + zz); u[2] = 2 * (yz - wx);
    e[0] = 2 * (xz - wy); e[1] = 2 * (yz + wx); e[2] = 1 - 2 * (xx + yy);
  }
  /** Is the picture that stands drawn for another size of the pane? It then stands where it stood, in its own shape, until the next one is there (picture-place.js). (Nothing is said at rest: there the two are the same but for a part of a pixel, over which "contain" would draw the whole picture anew.) */
  let otherSize = false;
  function standAsDrawn(on) {
    const held = on ? heldPlace({ left: rectLeft, top: rectTop, width: rectW, height: rectH }, restingBox(canvas), [openW / (2 * rectW), 0.5]) : null;
    if (!held && !otherSize) return;
    otherSize = !!held;
    canvas.style.objectFit = held ? held.fit : ''; canvas.style.objectPosition = held ? `${held.x.toFixed(2)}px ${held.y.toFixed(2)}px` : '';
  }
  // (the size of a canvas is a question to the card: nobody asks it while a figure waits for programs that the card is linking in its line, for nothing is drawn until they are there. And a canvas that is given another size is
  // empty: where a picture stands on it that one stays, in its own place, until the next is drawn. The donut in the Jets needs none of the programs that it is cut with: at the first press of the scissors on a card that never saw
  // them the Surface stood empty until they had come, found Sun 27 Dec 2026)
  function syncRect() {
    if (awaited && draws) { rectDirty = true; return; }
    const rect = restingBox(canvas), isPutOff = awaited && cardIsBusy();
    rectLeft = rect.left; rectTop = rect.top;
    rectDirty = isPutOff;
    if (isPutOff) { if (rectW <= 2) { rectW = rect.width; rectH = rect.height; sizeDirty = true; } }
    else if (sizeDirty || Math.abs(rect.width - rectW) > 0.25 || Math.abs(rect.height - rectH) > 0.25) {
      sizeFor(rect);
      rectW = rect.width; rectH = rect.height;
      sizeDirty = false; standAsDrawn(false);
    }
    const ob = openCanvasBounds(canvas, rectW, rectH);
    openW = ob.openW || rectW; shiftX = ob.shiftX || 0;
    overKey = keyOver();
  }
  /** The canvas has as many pixels as the screen has over a pane that large, CSS px. */
  const sizeFor = ({ width, height }) => { const dpr = screenDensity(); sizeCanvas(canvas, Math.max(2, Math.round(width * dpr)), Math.max(2, Math.round(height * dpr))); };
  /**
   * It has them before it comes to the front, as a hand is about to bring it there: `box`, of the pane that is there now. In the press of the tab the page stood for that question, behind all that the running Jets had in the card's line: 38 ms on his laptop (Wed 30 Dec 2026), and three of
   * five first openings of a visit lost two and three pictures so.
   */
  S.sizeAhead = (box) => { if (box?.width > 2 && box.height > 2) sizeFor(box); };
  function ensureSize() {
    if (sizeDirty || rectDirty || rectW <= 2 || rectH <= 2) syncRect();
  }
  function getRect() {
    if (rectDirty || sizeDirty || rectW <= 2 || rectH <= 2) syncRect();
    return { left: rectLeft, top: rectTop, width: rectW, height: rectH };
  }
  S.rect = getRect;
  /**
   * The canvas may have moved on the page, or another part of it be open (the page says so when what stands above it changed its size, or its bars
   * go or come): its place is read anew at its next use. Under a sheet (veiled) that is at once, for the sheet is seen through this camera.
   */
  S.invalidateRect = () => { rectDirty = true; if (veiled) request(); };
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => { sizeDirty = true; rectDirty = true; request(); }, { passive: true });
    window.addEventListener('scroll', () => { rectDirty = true; }, { passive: true });
  }
  /**
   * The eye's matrices. As the figure stands now: matrices(). Or for another view q from `dist` away that looks at
   * tg, through a projection P already made (the eye as it was when the shutter opened is drawn through the frame's own).
   */
  function matrices(q = turner.q, dist = 0, tg = target, P = null, slot = _camCur) {
    axesInto(q, slot.r, slot.u, slot.e);
    const r = slot.r, u = slot.u, e = slot.e;
    if (!P) {
      const fullAspect = canvas.width / Math.max(1, canvas.height);
      const openAspect = openW > 2 && rectH > 2 ? openW / rectH : fullAspect;
      const fit = Math.max(1, 1 / Math.min(1, openAspect));
      dist = ((radius * fit) / Math.sin(FOV / 2)) * 1.02 / (zoom * sizeLeft());
      const boundR = Math.max(radius, goal.r);
      const near = Math.max(0.05, dist - boundR * 3.5), farP = dist + boundR * 3.5, ft = 1 / Math.tan(FOV / 2);
      P = slot.P;
      P[0] = ft / fullAspect; P[1] = 0; P[2] = 0; P[3] = 0;
      P[4] = 0; P[5] = ft; P[6] = 0; P[7] = 0;
      const [ownX, ownY] = placedBy();
      slot.at[0] = (2 * ownX) / rectW; slot.at[1] = (-2 * ownY) / rectH;
      P[8] = -shiftX - slot.at[0]; P[9] = -lift() - slot.at[1];
      // (it is on its way from the place that it had in another pane)
      if (moves?.since >= 0) {
        const k = stands.r / placeInPane().r;
        P[0] *= k; P[5] *= k; P[8] = 1 - (2 * (stands.x - rectLeft)) / rectW; P[9] = (2 * (stands.y - rectTop)) / rectH - 1;
      }
      P[10] = (farP + near) / (near - farP); P[11] = -1;
      P[12] = 0; P[13] = 0; P[14] = (2 * farP * near) / (near - farP); P[15] = 0;
    } else if (P !== slot.P) {
      slot.P.set(P);
      P = slot.P;
    }
    slot.tg[0] = tg[0]; slot.tg[1] = tg[1]; slot.tg[2] = tg[2];
    slot.f[0] = -e[0]; slot.f[1] = -e[1]; slot.f[2] = -e[2];
    const ex = tg[0] + e[0] * dist, ey = tg[1] + e[1] * dist, ez = tg[2] + e[2] * dist;
    slot.eye[0] = ex; slot.eye[1] = ey; slot.eye[2] = ez;
    const V = _scratchV;
    V[0] = r[0]; V[1] = u[0]; V[2] = e[0]; V[3] = 0;
    V[4] = r[1]; V[5] = u[1]; V[6] = e[1]; V[7] = 0;
    V[8] = r[2]; V[9] = u[2]; V[10] = e[2]; V[11] = 0;
    V[12] = -(r[0] * ex + r[1] * ey + r[2] * ez);
    V[13] = -(u[0] * ex + u[1] * ey + u[2] * ez);
    V[14] = -(e[0] * ex + e[1] * ey + e[2] * ez);
    V[15] = 1;
    const VP = slot.VP;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      VP[i * 4 + j] = P[j] * V[i * 4] + P[4 + j] * V[i * 4 + 1] + P[8 + j] * V[i * 4 + 2] + P[12 + j] * V[i * 4 + 3];
    }
    slot.dist = dist;
    slot.q = q; slot.rolled = rolled;
    return slot;
  }
  let cam = null;
  // The pose and backing actually drawn. The flat and partially opened
  // meshes have different derivatives from the closed torus.
  S.torusSampling = () => cam && S.pose?.model === 'torus' && tileWidth && tileHeight && !wear?.on &&
    (!torusUnfold || (torusUnfold.t === 1 && !torusUnfold.scrolls)) ? { vp: cam.VP, width: tileWidth, height: tileHeight } : null;
  /** And of a printed figure, closed, that wears a picture: its corners as they stand, and the frame that says where each is read (fidelity-printed.js). null where it wears none. */
  S.printSampling = () => {
    if (!(tileSide > 0) || wear?.on || torusUnfold?.scrolls) return null;
    // (on the plane one repeat fills the picture, and of a flow that has as many texels as its sides are long: 1120 by 2520 of o. In the disc and on the globe the picture is of all of it, and square)
    if (last?.lay) { const { lies, frame } = last.lay; return { lies, frame, size: lies.kappa ? tileSide : tileWidth, high: lies.kappa ? tileSide : tileHeight }; }
    // (not before its own mesh is laid: until then the corners are those of the figure before)
    return cam && !meshDirty && foldedPrint(torusUnfold) && !torusUnfold.shape.opens && torusUnfold.shape.id === S.pose?.model && fig.pn > 0 ? { vp: cam.VP, laid: meshLaid, corners: fig.pverts, stride: STRIDE / 4, frame: torusUnfold, size: tileSide, ...(isLaid && { texels: [tileWidth, tileHeight] }), fine: sharp?.sound(torusUnfold.fine?.pictures.length ?? Infinity) ? torusUnfold.fine : null } : null;
  };
  /** css px of a world point, and its depth along the view; null behind the eye */
  function project(p) {
    const m = cam.VP, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w <= 1e-6) return null;
    return { x: (x / w * 0.5 + 0.5) * rectW, y: (1 - (y / w * 0.5 + 0.5)) * rectH, w };
  }
  S.project = project;
  /** css px of a place of the flat picture that a printed surface opens into, as it was last drawn (gl3-printed.js, `spot`). */
  S.spot = (p) => (printed() ? printPass?.spot(p) : null) ?? null;
  /** Its seams in the picture just drawn, for the telemetry, which reads them from the canvas in the same task: { gl, width, height, outline }, the last worked out when it is asked for (gl3-printed.js, `seams`); or null. */
  S.seams = () => (printed() && printPass ? { gl, width: rectW, height: rectH, get outline() { return printPass.seams(); } } : null);

  const WHEEL_TAU = 26, WHEEL_EPS = 1e-4;
  // (what is still to be played out: H, the front of the figure to the right; V, down; Ro, the picture turned
  // counter-clockwise; Zm, nearer. All in radians but Zm, which is a logarithm.)
  let wRemH = 0, wRemV = 0, wRemRo = 0, wRemZm = 0, wLeadH = 0, wLeadV = 0, wLeadRo = 0, wLeadZm = 0;
  // (and of the way that two fingers take the place with them that they hold, px)
  let wRemAt = [0, 0], wLeadAt = [0, 0];
  const wayLeft = () => Math.abs(wRemAt[0]) + Math.abs(wRemAt[1]) + Math.abs(wLeadAt[0]) + Math.abs(wLeadAt[1]), turnLeft = () => Math.abs(wRemH) + Math.abs(wRemV) + Math.abs(wLeadH) + Math.abs(wLeadV);
  // (wheeling: is any of it on its way, or the way nearer after two taps, which no other hand stops)
  const wStop = () => { wRemH = wRemV = wRemRo = wRemZm = wLeadH = wLeadV = wLeadRo = wLeadZm = 0; wRemAt = [0, 0]; wLeadAt = [0, 0]; wheeling = nearer.isOn(); wPrev = 0; };
  const clock = createStepClock(16.6667);
  let wPrev = 0, wheeling = false;
  const kick = () => { if (!wheeling) { wheeling = true; wPrev = 0; } request(); };
  function stepWheel(now, dtOverrideMs = NaN) {
    if (!wheeling) return false;
    const dt = clock.step(now, wPrev, dtOverrideMs);
    const at = Number.isFinite(now) ? now : performance.now();
    wPrev = at;
    const a = 1 - Math.exp(-dt / WHEEL_TAU);
    const mH = wRemH * a, mV = wRemV * a, mRo = wRemRo * a, mZm = wRemZm * a;
    wRemH -= mH; wRemV -= mV; wRemRo -= mRo; wRemZm -= mZm;
    wLeadH += mH; wLeadV += mV; wLeadRo += mRo; wLeadZm += mZm;
    let sH = wLeadH * a, sV = wLeadV * a, sRo = wLeadRo * a, sZm = wLeadZm * a;
    wLeadH -= sH; wLeadV -= sV; wLeadRo -= sRo; wLeadZm -= sZm;
    let sAt = wLeadAt.map((v, i) => (v + wRemAt[i] * a) * a);
    wLeadAt = wLeadAt.map((v, i) => v + wRemAt[i] * a - sAt[i]); wRemAt = wRemAt.map((v) => v - v * a);
    const more = Math.abs(wRemH) + Math.abs(wRemV) + Math.abs(wRemRo) + Math.abs(wRemZm) + Math.abs(wLeadH) + Math.abs(wLeadV) + Math.abs(wLeadRo) + Math.abs(wLeadZm) + TURN * wayLeft() >= WHEEL_EPS;
    if (!more) {
      sH += wRemH + wLeadH; sV += wRemV + wLeadV; sRo += wRemRo + wLeadRo; sZm += wRemZm + wLeadZm; sAt = sAt.map((v, i) => v + wRemAt[i] + wLeadAt[i]);
      wStop();
    }
    turner.turn(sH, sV, at); if (sH || sV) hold.turns();
    rolls(sRo);
    if (sZm && !screenFixed()) zoomTo(zoom * Math.exp(sZm));
    if (sAt[0] || sAt[1]) hold.goes(...sAt);
    if (nearer.isOn()) stepNearer(dt);
    if (!more) wheeling = nearer.isOn();
    return more || nearer.isOn();
  }
  /** A frame of the way nearer. At its end the figure gives way a little and comes back, for no tap is dead. */
  function stepNearer(dt) {
    const by = nearer.step(dt), was = zoom;
    if (screenFixed()) { nearer.clear(); return; }                             // (it lies flat by now, and that is the Pattern's to bring nearer: page-open-hand.js)
    zoom = clampZoom(zoom * Math.exp(by));
    if (by > 0 && zoom === was) { if (zoom < (1 + GIVES) * tapFrom) { tapFrom = 0; nearer.give(); } else nearer.clear(); }
  }

  // ---- a hand holds the place of the figure that is under it (figure-hold.js)
  /** The frame that the figure is seen in: its middle, how far the eye is from that at a zoom of 1, and how large a length of 1 is seen from 1 away, along and up the picture. */
  function frameNow() {
    const shape = canvas.width / Math.max(1, canvas.height), open = openW > 2 && rectH > 2 ? openW / rectH : shape, high = rectH / (2 * Math.tan(FOV / 2) * placeUnit(...paneEnds()));
    return { middle: target.slice(), far: ((radius * Math.max(1, 1 / Math.min(1, open))) / Math.sin(FOV / 2)) * 1.02 / sizeLeft(), wide: (high * rectW) / rectH / shape, high };
  }
  /** How far from the figure's middle a place of it is seen at any zoom, as it is turned now, in the measure of its own place. (By the eye itself, and not by the last picture: nothing adds up so, however long a hold is) */
  function offOf(p, { middle, ...eye } = frameNow()) {
    const { r, u, e } = axesOf(turner.q), along = (axis) => axis.reduce((sum, v, i) => sum + v * (p[i] - middle[i]), 0);
    return offMiddle({ right: along(r), up: along(u), near: along(e), ...eye });
  }
  const hold = createFigureHold({
    // (by the eye as it stands now, which may be ahead of the picture that is up: a mouse turns it at once)
    placeOn: (x, y) => (cam && !screenFixed() ? placeOn(x, y, matrices(turner.q, 0, target, null, _camHand)) : null), off: offOf,
    pane: () => { const { width, height } = getRect(); return [width, height, placeUnit(...paneEnds())]; },
    // (kind: whose mesh is there? Of one on its way to lie open there is none: it is bent on the card alone)
    stands: () => ({ zoom, aside, kind: placeShare() < 1 ? 'opens' : laidPose, frame: frameNow(), by: [turner.q, place, meshLaid, radius, rectW, rectH, openW, keyRoom, placeShare()] }),
    isAtWork: () => wheeling || nearer.isOn() || !!run?.turn || pts.size > 1, isTurning: () => turnLeft() > 1e-3,
  });
  /** The figure's middle goes aside by as much as keeps the place where the hand has it. (One that Unfold holds half open goes aside there as it would closed, and shows a part of that: or it would stand far out of the pane once it is) */
  function keepHold() { if (screenFixed() || !(placeUnit(...paneEnds()) > 0)) hold.drop(); else hold.keep(leansBy); }
  /** A hand that is at no place of the figure, or turns it, lets go of the one that is held. (But for the one that two taps have on its way nearer, 0.3 s: that is held under a key and a trackpad as it was before the others) */
  const letsGo = () => { if (!nearer.isOn()) hold.drop(); };
  /** The place of the window, in the pane. */
  const inPane = (x, y) => { const { left, top } = getRect(); return [x - left, y - top]; };
  /** How far along that line of sight from the eye the closed figure is first met. */
  const meets = (way, { eye } = cam) => meetsFirst(eye, way, { at: fig.pverts, stride: STRIDE / 4, corners: fig.pidx, n: fig.piSolid, balls: cachedBallDraws });
  /**
   * The place of the figure at (x, y) of the pane, in its own space, as that eye sees it: of its mesh, where that is what is seen. In a hole of it and close by its rim there is nothing, a figure that opens is bent on the card alone, and one under a sheet
   * of paper is not seen: there it is the place in the plane of the middle. null: out of the round frame that it is fitted into, and it comes nearer about its middle, as about a place far beside it a few taps would take it out of the pane.
   */
  function placeOn(x, y, from) {
    const { eye, f, tg, dist } = from, way = rayAt(x, y, from, rectW, rectH, FOV), at = (far) => way.map((v, i) => eye[i] + far * v);
    const seen = veiled || (printed() && torusUnfold.t < 1) ? Infinity : meets(way, from);
    if (seen < Infinity) return at(seen);
    const flat = at(dist / way.reduce((s, v, i) => s + v * f[i], 0));
    return Math.hypot(...flat.map((v, i) => v - tg[i])) < radius ? flat : null;
  }

  let meshBuiltCoarse = false, meshSnapTimer = 0, lastPoseChangeAt = 0;
  onKnobsChange((changed) => {
    if ('gl3.meshLod' in changed) { meshDirty = true; request(); }
  });
  onFlagsChange((changed) => {
    if ('gl3.fastSliderMesh' in changed) { meshDirty = true; request(); }
  });

  /** A number for how many points, triangles, balls and beads the mesh has: two meshes of one number go point by point. */
  const topologyNow = () => fig.pn * 131071 + fig.pi * 131 + cachedBallDraws.length * 17 + cachedBeads.length;
  function snapshotPrevMesh(topoSig) {
    const { pn, pi, pverts } = fig;
    if (prevPverts.length < pn * 3) prevPverts = new Float32Array(Math.max(prevPverts.length * 2, pn * 3));
    for (let i = 0; i < pn; i++) {
      const o12 = i * 12, o3 = i * 3;
      prevPverts[o3] = pverts[o12]; prevPverts[o3 + 1] = pverts[o12 + 1]; prevPverts[o3 + 2] = pverts[o12 + 2];
    }
    prevBalls = cachedBallDraws.map((bd) => ({ c: [bd.c[0], bd.c[1], bd.c[2]], R: bd.R }));
    prevBeads = cachedBeads.map((b) => ({ c: [b.c[0], b.c[1], b.c[2]], r: b.r }));
    prevPn = pn; prevPi = pi;
    prevTopo = topoSig;
  }

  function uploadDynBuf(target, buf, data, count, cap) {
    gl.bindBuffer(target, buf);
    if (count > cap) { gl.bufferData(target, data, gl.DYNAMIC_DRAW); return data.length; }
    if (count > 0) gl.bufferSubData(target, 0, data, 0, count);
    return cap;
  }

  // (a printed surface with handles has one body at all its Lengths and Twists, double-mesh.js: while a slider moves the
  // pattern on it, it stays on the card as it is)
  let laidBody = null, laidLit = '';
  /** ... but for what comes last in the mesh, the line and the beads of a Twist (gl3-figure.js, again): they go with the slider, and are a thousand points by themselves. */
  function layAgain(printed) {
    lookAtMesh();
    const from = fig.again(S.deco || {}, S.theme, { printed });
    if (!from) return;
    const { pn, pi, pverts, pidx } = fig, tail = (target, buf, data, at, count, cap) => {
      if (count > cap) return uploadDynBuf(target, buf, data, count, cap);
      gl.bindBuffer(target, buf);
      if (count > at) gl.bufferSubData(target, 4 * at, data, at, count - at);
      return cap;
    };
    gl.bindVertexArray(pvao);
    pvbCap = tail(gl.ARRAY_BUFFER, pvb, pverts, 12 * from.pn, 12 * pn, pvbCap);
    if (3 * pn > prevPvbCap) { if (prevPverts.length < 3 * pn) prevPverts = new Float32Array(6 * pn); prevPvbCap = uploadDynBuf(gl.ARRAY_BUFFER, prevPvb, prevPverts, 3 * pn, prevPvbCap); }
    pibCap = tail(gl.ELEMENT_ARRAY_BUFFER, pib, pidx, from.pi, pi, pibCap);
    gl.bindVertexArray(null);
  }
  function rebuildMesh(coarseMesh = false) {
    meshDirty = false; meshLaid++; laidPose = S.pose;
    meshBuiltCoarse = !!coarseMesh;
    const printed = closedPrint(torusUnfold), body = (printed && printed.id === S.pose?.model && printed.mesh.at(1).body) || null;
    const lit = S.pose?.named?.lit?.() ?? '';                                 // (the lines of what he has chosen on a shape that is cut: page-body.js)
    if (body && body === laidBody && lit === laidLit) { layAgain(printed); return; }
    laidBody = body; laidLit = lit;
    if (fig.pn > 0 && cachedBallDraws.length > 0) {
      snapshotPrevMesh(topologyNow());
    } else {
      prevTopo = 0; prevPn = 0; prevPi = 0;
      prevBalls = []; prevBeads = [];
    }
    if (!S.pose) lookAtMesh();                                                // (nothing comes in the place of the mesh that is taken away: what is said of it stays)
    fig.clear(); shade = null;
    if (S.tubeLines) S.tubeLines.length = 0; else S.tubeLines = [];
    shape = 0;
    topoMatches = false;
    if (!S.pose) return;
    fig.lay((torusUnfold?.bare && S.pose.named) || S.pose, { ...(S.deco || {}), openCusps: true }, S.theme, { cuff, coarse: coarseMesh, printed, beside: (printed && torusUnfold.beside?.shut) || null, bare: cutBare(torusUnfold), tubeLines: S.tubeLines });
    const { pn, pi, pverts, pidx } = fig;
    shade = shadeOf(fig.grids, pverts);
    // (a number for the figure's own shape, whatever its colours: for as long as it stays, only the eye has moved)
    let sig = pn * 31 + pi + 7 * cachedBeads.length;
    for (const bd of cachedBallDraws) sig = sig * 1.37 + bd.c[0] + 2 * bd.c[1] + 3 * bd.c[2] + 5 * bd.R;
    for (let o = 0, m = pn * 12; o < m; o += 12) sig += pverts[o] * 1.1 + pverts[o + 1] * 1.3 + pverts[o + 2] * 1.7;
    shape = sig;
    const curTopo = topologyNow();
    topoMatches = !!(prevTopo && prevTopo === curTopo && prevPn === pn && prevPi === pi && cachedBallDraws.length === prevBalls.length && cachedBeads.length === prevBeads.length);
    if (!topoMatches && pn > 0) snapshotPrevMesh(curTopo);
    gl.bindVertexArray(pvao);
    pvbCap = uploadDynBuf(gl.ARRAY_BUFFER, pvb, pverts, pn * 12, pvbCap);
    prevPvbCap = uploadDynBuf(gl.ARRAY_BUFFER, prevPvb, prevPverts, pn * 3, prevPvbCap);
    pibCap = uploadDynBuf(gl.ELEMENT_ARRAY_BUFFER, pib, pidx, pi, pibCap);
    gl.bindVertexArray(null);
    meshDiag = { nonFiniteVerts: 0, zeroAreaTris: 0, maxCuffGap: cuffGapOf(S.pose), glErr: 0 }; isLookedAt = false;
  }

  // ---- the shutter (blur3.js)
  // A frame in which only the eye has moved is exposed by the page's one rule (exposure.js): over the step that the eye
  // made since the picture before, along the way that it came, with the soft end where the step is long. It is the figure
  // as it was at several moments of that time, added up as light, and those copies joined into a smear along the way each point
  // went. His note, Thu 3 Dec 2026: "the blurring lessons from the poincare disk animations should be applied to
  // surface visualizer as well". Until Sat 26 Dec 2026 it was open for two steps at any speed, evenly: a slow turn was twice as
  // soft as the pattern is, a fast one had two hard ends, and the first picture of each motion reached a step behind the place
  // where the figure had stood. ("I thought there was a shared way of doing motion blur, or why do I keep finding new cases?")
  // The frames were on the 60 Hz grid already (the pacer, below); a drag with a mouse
  // is kept on it too now, for as long as the hand is down (it used to draw at whatever refresh a move came on).
  // What is not smeared: a frame in which the figure's own shape changes (Cut, Join, the way of Unfold: drawn sharp, as
  // before), a view that is set and not turned (an address, Reset view, a key), and anything that goes less than
  // SMEAR_MIN px. The names and marks are elements of the page, and in an exposed frame the stage draws them with the figure (signs-gl.js).
  // A turn is one moment, as fine as the canvas, for as long as its smear can be read off that: as each point goes nearly straight (BENT:
  // to about 24 CSS px a picture on the laptop and 14 on a phone, whose figure is smaller and turns further for them) and there are reads for the
  // way (fineTaps). A faster one is several, drawn small (blur3.js says why), and stays small until it has slowed to 0.6 of that, so that a turn at about
  // that speed does not go from the one to the other and back. Until Sat 26 Dec 2026 it was one up to 4 px alone, and so nearly every turn was drawn with a pixel to a CSS pixel, and
  // 800 across on an iPad. (Against the light of 48 sharp pictures, in levels of 255 where anything moved: at 6 to 8 px a picture the one is 1.6 to 5.5 off and the small ones 5.7 to 11.8.
  // At 24 px and more the small ones are as near or nearer, most of all on a ball, whose edge stands while its skin goes round behind it: 6.4 and 3.0 on 532 in one colour.)
  // Frames first: when the frames that follow smeared ones come late too often (five of sixty), less is drawn from
  // then on, and more is tried again a step at a time after a calm while (the guard, blur3.js). All of it comes back
  // at once when the canvas changes its size or the page sets the shutter anew.
  const guard = createGuard(), edgeGuard = createGuard();          // (and one for the shutter of the edges at the end of Unfold, whose drawings cost otherwise: openOnEdges)
  const SMEAR_MIN = 0.35;       // (canvas px) the least way that is smeared
  const SLOW = 4, SLOW_READS = 12;    // (css px) the way up to which one small picture will do, and its reads (readsOfOne)
  // (css px) one picture is smeared along the chord of each point's way, for as long as the arc is no farther from that: on a closed figure, whose edge stands while its skin goes
  // round behind it; and on one that opens, whose edges are its own and go with it
  const BENT = 0.6, BENT_OPEN = 1.5;
  const BENDS = 32;             // (css px) the way to each further moment drawn of a slide in the hyperbolic plane, whose way bends
  let shape = 0;                // a number that changes when the figure's own shape does (rebuildMesh)
  let last = null, ref = null;  // the eye at the latest frame drawn, and at the latest frame drawn before this one's time
  let smeared = false, warm = true, probe = null, draws = 0, smears = 0, lastFar = 0, lastTaps = 0, lastK = 0, lastSmall = false;
  let lastSteps = 0, lastSamples = 0;
  let slid = null;              // how a hand has taken what lies open since the frame before (slidSince)
  let edged = null;             // and how the edges of the tiles went through a shutter of their own, at the end of Unfold (openOnEdges)
  let swift = false;            // is the turn too fast for the larger picture of a moment (blur3.js, tooSwift)
  let coarse = false, before = null;   // (coarse: is the turn drawn small now; before: how the frame before this one was smeared, if it was, and came by the clock)
  /**
   * The furthest that anything on the sphere the figure is framed by goes on the screen between two eyes (canvas px). A figure that opens comes to face the eye as it does, and ever
   * less of a turn is seen of it: that is told in the figure's own space, as it is drawn there. (Until Sun 27 Dec 2026 it was told as if it stood: at 0.4 of the way of Unfold a figure that
   * went 3 px was drawn as one that goes 260, small and in several pictures, and was the softer the less it moved)
   */
  function travel(a, b) {
    const opens = printed() && torusUnfold.t < 1 ? printFrame(torusUnfold, rectW, rectH, openW) : null;
    return opens ? travelOn(printedHullCamera(opens, a, _openA), printedHullCamera(opens, b, _openB), ORIGIN, radius / sizeOf(opens, a)) : travelOn(a, b, a.tg, radius);
  }
  const _openA = mkCamSlot(), _openB = mkCamSlot(), ORIGIN = [0, 0, 0];
  /** Of the sphere about `mid`, as far as `radius` reaches, in the space that the eyes a and b are told in. */
  function travelOn(a, b, mid, radius) {
    const hw = canvas.width / 2, hh = canvas.height / 2;
    const aVP = a.VP, bVP = b.VP, [tx, ty, tz] = mid, f = [a.r[1] * a.u[2] - a.r[2] * a.u[1], a.r[2] * a.u[0] - a.r[0] * a.u[2], a.r[0] * a.u[1] - a.r[1] * a.u[0]];
    let far = 0;
    for (let k = 0; k < 3; k++) {
      const ax = k === 0 ? a.r : k === 1 ? a.u : f;
      for (let sg = -1; sg <= 1; sg += 2) {
        const px = tx + ax[0] * sg * radius, py = ty + ax[1] * sg * radius, pz = tz + ax[2] * sg * radius;
        const aw = aVP[3] * px + aVP[7] * py + aVP[11] * pz + aVP[15];
        const bw = bVP[3] * px + bVP[7] * py + bVP[11] * pz + bVP[15];
        const axc = (aVP[0] * px + aVP[4] * py + aVP[8] * pz + aVP[12]) / aw;
        const ayc = (aVP[1] * px + aVP[5] * py + aVP[9] * pz + aVP[13]) / aw;
        const bxc = (bVP[0] * px + bVP[4] * py + bVP[8] * pz + bVP[12]) / bw;
        const byc = (bVP[1] * px + bVP[5] * py + bVP[9] * pz + bVP[13]) / bw;
        const d = Math.hypot((axc - bxc) * hw, (ayc - byc) * hh);
        if (d > far) far = d;
      }
    }
    return far;
  }
  /** Max screen-px motion of vertices/balls/beads from previous topology-matched mesh (Twist / Length). */
  function poseTravel(c) {
    if (!topoMatches) return 0;
    const { pn, pverts } = fig;
    const VP = c.VP, hw = canvas.width * 0.5, hh = canvas.height * 0.5;
    let far = 0;
    const projShift = (ax, ay, az, bx, by, bz) => {
      const aw = VP[3] * ax + VP[7] * ay + VP[11] * az + VP[15];
      const bw = VP[3] * bx + VP[7] * by + VP[11] * bz + VP[15];
      if (Math.abs(aw) < 1e-9 || Math.abs(bw) < 1e-9) return 0;
      const axc = (VP[0] * ax + VP[4] * ay + VP[8] * az + VP[12]) / aw;
      const ayc = (VP[1] * ax + VP[5] * ay + VP[9] * az + VP[13]) / aw;
      const bxc = (VP[0] * bx + VP[4] * by + VP[8] * bz + VP[12]) / bw;
      const byc = (VP[1] * bx + VP[5] * by + VP[9] * bz + VP[13]) / bw;
      return Math.hypot((axc - bxc) * hw, (ayc - byc) * hh);
    };
    const step = Math.max(1, Math.floor(pn / 72));
    for (let i = 0; i < pn; i += step) {
      const o12 = i * 12, o3 = i * 3;
      const d = projShift(pverts[o12], pverts[o12 + 1], pverts[o12 + 2], prevPverts[o3], prevPverts[o3 + 1], prevPverts[o3 + 2]);
      if (d > far) far = d;
    }
    for (let i = 0; i < cachedBallDraws.length; i++) {
      const bd = cachedBallDraws[i], pb = prevBalls[i];
      if (!pb) continue;
      const dc = projShift(bd.c[0], bd.c[1], bd.c[2], pb.c[0], pb.c[1], pb.c[2]);
      const aw = Math.max(1e-6, Math.abs(VP[3] * bd.c[0] + VP[7] * bd.c[1] + VP[11] * bd.c[2] + VP[15]));
      const drPx = Math.abs(bd.R - pb.R) * (VP[0] * c.r[0] + VP[4] * c.r[1] + VP[8] * c.r[2]) * hw / aw;
      if (dc + drPx > far) far = dc + drPx;
    }
    for (let i = 0; i < cachedBeads.length; i++) {
      const b = cachedBeads[i], pb = prevBeads[i];
      if (!pb) continue;
      const d = projShift(b.c[0], b.c[1], b.c[2], pb.c[0], pb.c[1], pb.c[2]);
      if (d > far) far = d;
    }
    return far;
  }
  /** The turn that takes the view aq to the view bq, into _turn. */
  const _turn = new Float64Array(4);
  function turnBetween(aq, bq) {
    _turn[0] = -bq[3] * aq[0] + bq[0] * aq[3] - bq[1] * aq[2] + bq[2] * aq[1];
    _turn[1] = -bq[3] * aq[1] + bq[0] * aq[2] + bq[1] * aq[3] - bq[2] * aq[0];
    _turn[2] = -bq[3] * aq[2] - bq[0] * aq[1] + bq[1] * aq[0] + bq[2] * aq[3];
    _turn[3] = bq[3] * aq[3] + bq[0] * aq[0] + bq[1] * aq[1] + bq[2] * aq[2];
  }
  /** The eye a part t of the way from the eye a to the eye b (t beyond 1: further on, the same way), seen through the projection P. */
  function eyeBetween(a, b, t, P, slot = _camMoment) {
    const near = Math.max(0.5, Math.min(2, Math.pow(b.dist / a.dist, t)));
    const aq = a.q;
    turnBetween(aq, b.q);
    const dx = _turn[0], dy = _turn[1], dz = _turn[2], dw = _turn[3];
    const s = dw < 0 ? -1 : 1, w = Math.min(1, s * dw), l = Math.hypot(dx, dy, dz);
    let px = 0, py = 0, pz = 0, pw = 1;
    if (l >= 1e-12) {
      const ang = Math.atan2(l, w) * t, k = (s * Math.sin(ang)) / l;
      px = dx * k; py = dy * k; pz = dz * k; pw = Math.cos(ang);
    }
    let rx = pw * aq[0] + px * aq[3] + py * aq[2] - pz * aq[1];
    let ry = pw * aq[1] - px * aq[2] + py * aq[3] + pz * aq[0];
    let rz = pw * aq[2] + px * aq[1] - py * aq[0] + pz * aq[3];
    let rw = pw * aq[3] - px * aq[0] - py * aq[1] - pz * aq[2];
    const rl = Math.hypot(rx, ry, rz, rw);
    if (rl > 1e-300) { rx /= rl; ry /= rl; rz /= rl; rw /= rl; } else { rx = 0; ry = 0; rz = 0; rw = 1; }
    // matrices keeps the quaternion by reference. All moments and hull
    // endpoints must interpolate from the same, unmoved shutter opening.
    const q = slot.interpQ;
    q[0] = rx; q[1] = ry; q[2] = rz; q[3] = rw;
    _scratchTg[0] = a.tg[0] + t * (b.tg[0] - a.tg[0]);
    _scratchTg[1] = a.tg[1] + t * (b.tg[1] - a.tg[1]);
    _scratchTg[2] = a.tg[2] + t * (b.tg[2] - a.tg[2]);
    matrices(q, a.dist * near, _scratchTg, P, slot);
    // (P has the figure where it stands in this frame, and a hand that takes it along in its pane had it elsewhere then)
    for (const i of [0, 1]) slot.at[i] = a.at[i] + t * (b.at[i] - a.at[i]);
    slot.rolled = a.rolled + t * wrapTurn(b.rolled - a.rolled);
    if (slot.at[0] !== cam.at[0] || slot.at[1] !== cam.at[1]) movedBy(slot.VP, slot.at[0] - cam.at[0], slot.at[1] - cam.at[1]);
    return slot;
  }
  /**
   * The way that the eye came to this picture: one, the eye of the picture before; two, that of the one before it, or null where the figure stood there or was set;
   * pace: how many times longer the last step was than the one before. eyeBack(x): the eye x steps back. The soft end goes back along the step before as that came, and at the last one's pace.
   */
  const came = { one: null, two: null, pace: 1 };
  const eyeBack = (x, slot) => (x > 1 && came.two ? eyeBetween(came.one, came.two, (x - 1) * came.pace, cam.P, slot) : eyeBetween(cam, came.one, x, cam.P, slot));
  /** The figure as the eye c sees it, sharp: onto the canvas, or (small) into the shutter's small drawing. */
  function paint(c, small = false, first = true) {
    if (small) blur.begin(); else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    if (!S.pose) return;
    const th = S.theme;
    const lx = -c.f[0] + c.u[0] * 0.75 - c.r[0] * 0.5;
    const ly = -c.f[1] + c.u[1] * 0.75 - c.r[1] * 0.5;
    const lz = -c.f[2] + c.u[2] * 0.75 - c.r[2] * 0.5;
    const ll = Math.hypot(lx, ly, lz) || 1;
    _scratchLight[0] = lx / ll; _scratchLight[1] = ly / ll; _scratchLight[2] = lz / ll;
    // All moments of an exposure use the same mesh and inks. Uniforms stay with their
    // programs between moments. A plate has no balls, so it need never bind their shader.
    const bare = bareLeft();
    let gone = 0;
    const common = (pr) => {
      gl.uniform1f(pr.u.uGone, gone);
      gl.uniformMatrix4fv(pr.u.uVP, false, c.VP); gl.uniform3fv(pr.u.uEye, c.eye); gl.uniform3fv(pr.u.uLight, _scratchLight);
      if (first) { gl.uniform3fv(pr.u.uFront, th.front); gl.uniform3fv(pr.u.uBack, th.back); }
    };
    printMotion = null;
    if (printed() && printPass && bare < 1) {
      printMotion = printPass(torusUnfold, c, rectW, rectH, common, openW, { ...wearing(small), over: bare });
      const lines = fig.linesFrom >= 0 && fig.piSolid > fig.linesFrom, still = printMotion && !bare && torusUnfold.t > 1 - STILL_SHUT;
      if (lines && (still || (!printMotion && foldedPrint(torusUnfold)))) {
        gl.useProgram(patch.p); common(patch);
        gl.uniform1i(patch.u.uTorus, TORUS_UNIT);
        gl.bindVertexArray(pvao);
        // (a mirror fades where its corner is at infinity: a line has how much of it is left for its alpha. Its depth is laid first then, for only its near side is to be seen: open-rims.js)
        const lines = () => gl.drawElements(gl.TRIANGLES, fig.piSolid - fig.linesFrom, gl.UNSIGNED_INT, 4 * fig.linesFrom), pale = !!torusUnfold.shape.ends?.length;
        if (pale) { gl.colorMask(false, false, false, false); lines(); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); }
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        lines();
        gl.disable(gl.BLEND); gl.depthFunc(gl.LESS);
        gl.bindVertexArray(null);
      }
      const { t, shape: { opens, mesh, rims, rails = null, crossing = null } } = torusUnfold, along = opens ? rails : rims;
      if (printMotion && along && !(lines && still)) {
        // (as it opens they go with it: open-rims.js. And the line where the sheet passes through itself, where that is by now)
        crossing?.lay(t);
        const unit = linesOnPrint(printMotion.frame, c, _scratchLight, _lineEye), thin = (from, to) => { const x = Math.max(0, Math.min(1, (t - from) / (to - from))); return x * x * (3 - 2 * x); };
        gl.useProgram(patch.p); common(patch);
        gl.uniformMatrix4fv(patch.u.uVP, false, _lineEye.VP); gl.uniform3fv(patch.u.uEye, _lineEye.eye); gl.uniform3fv(patch.u.uLight, _lineEye.light);
        gl.uniform1i(patch.u.uTorus, TORUS_UNIT);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        (railPass ??= createRailPass(gl))(along, mesh.at(t), t, RAIL * thin(0, 0.7) / unit, SEAM * (crossing ? 1 : thin(0.86, 1)) / unit, mirrorCol(th), bare, torusUnfold.plain && !torusUnfold.shape.kappa, torusUnfold.beside?.open);
        gl.disable(gl.BLEND);
      }
      if (!bare) return;
      paleBeside(c, common, small, first, bare);
      // (the bare figure goes as one thing, and no part of it shows through another: its depth is laid first)
      gone = 1 - bare;
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.colorMask(false, false, false, false); paintBody(c, common, small, first, false); gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL);
    }
    paintBody(c, common, small, first);
    gl.disable(gl.BLEND); gl.depthFunc(gl.LESS);
    gl.bindVertexArray(null);
  }
  /**
   * The two bodies are not one to the last pixel: a crown stands off its neck in the bare figure, and is edged in glass where the other has its red. What the opening one has beside the bare one, which
   * still stands over it for the share `bare`, comes as that goes, and is not there at a stroke with the press.
   */
  function paleBeside(c, common, small, first, bare) {
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false); paintBody(c, common, small, first, 'depth'); gl.colorMask(true, true, true, true);
    leaveBehind(NOWHERE, 1 - bare);
  }
  /** Of all that stands behind that place, by the picture's own depth, so much is left. By one triangle that has all of the picture (NOWHERE: it stands behind all there is) */
  function leaveBehind(at, much) {
    gl.useProgram(bead.p);
    gl.uniformMatrix4fv(bead.u.uVP, false, STRAIGHT); gl.uniform3fv(bead.u.uC, at); gl.uniform1f(bead.u.uR, 1);
    gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, much); gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA); gl.depthFunc(gl.LEQUAL); gl.depthMask(false);
    gl.bindVertexArray(everywhere.vao); gl.drawElements(gl.TRIANGLES, everywhere.n, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.depthFunc(gl.LESS); gl.depthMask(true);
    // (an only bead stays told from one moment of an exposure to the next: paintBody)
    if (cachedBeads.length) { gl.uniform3fv(bead.u.uC, cachedBeads[0].c); gl.uniform1f(bead.u.uR, cachedBeads[0].r); }
  }
  /** Where a picture shows the far half of a ball it is told to the shutter (globe-shutter.js, FAR), and what is soft of the near one is made whole. All of the near half stands before that place, and all of the far one behind it (open-edges.js, globeDepth). */
  const BETWEEN = Float32Array.of(0, 0, 0.2 - 1), tellFar = () => { globeShutter.fill(blur.ground); leaveBehind(BETWEEN, FAR / 255); };
  /** The figure's own body: its balls, its ends and its beads, and (all) what fades where an end runs on for ever; of that with 'depth' its depth alone. */
  function paintBody(c, common, small, first, all = true) {
    const th = S.theme;
    // the balls
    if (cachedBallDraws.length) {
      const bMesh = meshBuiltCoarse ? hullMesh : ballMesh;
      gl.useProgram(ball.p); common(ball);
      if (ball.u.uF) gl.uniformMatrix3fv(ball.u.uF, false, IDENT3);
      gl.uniform3fv(ball.u.uInk, th.ink); gl.uniform3fv(ball.u.uCut, th.cut || th.ink);
      gl.bindVertexArray(bMesh.vao);
      for (const bd of cachedBallDraws) {
        gl.uniform3fv(ball.u.uC, bd.c); gl.uniform1f(ball.u.uR, bd.R);
        gl.uniform1i(ball.u.uN, bd.n); gl.uniform4fv(ball.u.uDirCos, bd.dirCos); gl.uniform4fv(ball.u.uRing, bd.rings);
        const lp = bd.lp;
        gl.uniform2f(ball.u.uLoop, lp ? 1 : 0, lp ? lp.total : 0);
        if (lp) { gl.uniform3fv(ball.u.uLoopA, lp.a); gl.uniform3fv(ball.u.uLoopN, lp.n); gl.uniform4fv(ball.u.uCap, lp.cap || DEFAULT_CAP); }
        gl.drawElements(gl.TRIANGLES, bMesh.n, gl.UNSIGNED_INT, 0);
      }
    }
    // the ends (cached VBO)
    if (fig.pi > 0) {
      const skinned = ruled() && !!skinPatch, skin = skinned ? skinPatch : patch;
      gl.useProgram(skin.p); common(skin);
      if (first) {
        gl.uniform1i(skin.u.uTorus, TORUS_UNIT);
        gl.uniform1f(skin.u.uCrisp, +fluidInk);
        if (skinned) {
          const { px, near } = wearing(small), on = !wear.on && torusUnfold?.scrolls;
          wear.look(skin.u, px, near);
          if (on) { scrolls.look(skin.u, on, px); scrolls.from(skin.u, on.starts[0]); } else noScrolls(gl, skin.u, TORUS_UNIT);
          if (wear.on) wear.from(skin.u, skinStart(wear.rule, skinWorld ?? undefined, [0.5, 0.5, 1]));
        }
      }
      gl.bindVertexArray(pvao);
      gl.drawElements(gl.TRIANGLES, fig.piSolid, gl.UNSIGNED_INT, 0);
    }
    // a bead on each rim
    if (cachedBeads.length) {
      gl.useProgram(bead.p); common(bead); gl.bindVertexArray(beadMesh.vao);
      for (const b of cachedBeads) {
        if (first || cachedBeads.length > 1) {
          gl.uniform3fv(bead.u.uC, b.c); gl.uniform1f(bead.u.uR, b.r); gl.uniform3fv(bead.u.uCol, b.col);
        }
        gl.drawElements(gl.TRIANGLES, beadMesh.n, gl.UNSIGNED_INT, 0);
      }
    }
    // What fades where an end runs on for ever, over all that stands behind it: the furthest end first, and of each end
    // only what is nearest the eye (its depth is laid first), so that it is as clear through its mirrors as through its
    // sheet.
    if (all && fig.pi > fig.piSolid) {
      const off = (f) => (f.at[0] - c.eye[0]) * c.f[0] + (f.at[1] - c.eye[1]) * c.f[1] + (f.at[2] - c.eye[2]) * c.f[2];
      gl.useProgram(patch.p); common(patch); gl.bindVertexArray(pvao);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL);
      for (const f of faintEnds.length > 1 ? faintEnds.slice().sort((a, b) => off(b) - off(a)) : faintEnds) {
        const at = 4 * (fig.piSolid + f.from);
        gl.colorMask(false, false, false, false); gl.drawElements(gl.TRIANGLES, f.n, gl.UNSIGNED_INT, at);
        if (all === 'depth') continue;
        gl.colorMask(true, true, true, true);
        gl.enable(gl.BLEND); gl.drawElements(gl.TRIANGLES, f.n, gl.UNSIGNED_INT, at); gl.disable(gl.BLEND);
      }
      gl.depthFunc(gl.LESS);
    }
  }
  /** One exposure, from the eye `start` to the eye `cam`: K moments of it drawn (small, or the one as fine as the canvas) and added up, and joined along each point's way. */
  function drawHullSpheres(mesh, list, prevList, isBall, usePosePrev, u) {
    if (!list.length) return;
    gl.bindVertexArray(mesh.vao);
    for (let i = 0; i < list.length; i++) {
      const cur = list[i], pb = usePosePrev ? prevList[i] : null;
      const r = isBall ? cur.R : cur.r;
      const pr = pb ? (isBall ? pb.R : pb.r) : r;
      gl.uniform4f(u.uBall, cur.c[0], cur.c[1], cur.c[2], r);
      gl.uniform4f(u.uPrevBall, pb ? pb.c[0] : cur.c[0], pb ? pb.c[1] : cur.c[1], pb ? pb.c[2] : cur.c[2], pr);
      gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_INT, 0);
    }
  }
  // Save the cameras actually painted. Interpolation scratch is reused
  // during the exposure, so replaying it later can give a different path.
  const exposureVP = Array.from({ length: MOST }, () => new Float32Array(16));
  /**
   * How far what is drawn over a printed figure stands out of its sheet, css px: the lines along the edges of one that opens by half their width, a mirror's rim by as much as it is thick, and the beads of a Twist by as much as they are. Its sheet alone said where
   * things go in a turn, and so that part of a line stood there as six sharp copies, one for each moment of the exposure (found Thu 24 Dec 2026, by the check of a drag beside the light of 72 sharp pictures).
   */
  function standsOut() {
    const { t, tile, shape } = torusUnfold ?? {}, rim = shape && (shape.opens ? shape.rails && t > 0 : shape.rims || fig.linesFrom >= 0) ? (Math.max(RAIL * (torusUnfold.beside ? REACHES : 1), ...fig.onRims.map((b) => b.r)) * S.figurePx() * rectH) / Math.max(1, canvas.height) / Math.max(1e-6, radius) : 0;
    const line = shape?.edges && (t < 1 || tile > 0) ? EDGE.own / 2 : 0;
    return rim || line ? 1 + Math.max(rim, line) : 0;
  }
  /** What the matrix VP shows, moved by x and y of the picture (−1 … 1 across it). */
  const movedBy = (VP, x, y) => { for (let i = 0; i < 16; i += 4) { VP[i] += x * VP[i + 3]; VP[i + 1] += y * VP[i + 3]; } };
  /** The sheet where it is, and then moved corner-wise by as much as that, each time from where it was before. */
  const ROUND_IT = [[0, 0], [1, 1], [0, -2], [-2, 0], [0, 2]];
  /**
   * A mesh that is drawn into the ways as far as it goes out on either side of its normals. The closed figures that wear a print have theirs pointing into them, most of them, and by those alone the ways
   * ended where the figure began: its outline stood sharp in every turn, a sixth of the way wide in a fast one and all of it in a slow one (found Sat 26 Dec 2026, by the light of 48 sharp pictures: 5.5 levels
   * of 255 off along the edge of 3333 where it is 1.4 now). And a sheet that opens shows both of its sides.
   */
  const bothWays = (u, draw) => { for (const out of [-1, 1]) { gl.uniform1f(u.uOut, out); draw(); } };
  function drawHullScene(end, start, clear, scale, small, back = 0) {
    figureWays(end, start, clear, scale, small, back);
    signWays(start, end, small, scale);
  }
  function figureWays(end, start, clear, scale, small, back) {
    const u = blur.prog.u;
    if (printMotion) {
      // The camera-dependent alignment changes within each segment.
      // Keep the mesh at its painted Unfold time for both endpoints.
      end = printedHullCamera(printMotion.frame, end, printMotion.to);
      start = printedHullCamera(printMotion.frame, start, printMotion.from);
      const out = standsOut(), x = (2 * out) / Math.max(1, rectW), y = (2 * out) / Math.max(1, rectH);
      for (let i = 0; i < (out ? ROUND_IT.length : 1); i++) {
        const [dx, dy] = ROUND_IT[i];
        movedBy(end.VP, dx * x, dy * y); movedBy(start.VP, dx * x, dy * y);
        if (small) blur.hullSmall(end, start.VP, clear && !i, scale); else blur.hull(end, start.VP, 0, clear && !i, scale);
        gl.uniform4f(u.uBall, 0, 0, 0, 0);
        bothWays(u, printMotion.draw);
        gl.uniform1f(u.uOut, 0); printMotion.sweep();
      }
      return;
    }
    if (small) blur.hullSmall(end, start.VP, clear, scale);
    else blur.hull(end, start.VP, back, clear, scale);
    drawHullSpheres(hullMesh, cachedBallDraws, prevBalls, true, back > 0, u);
    if (fig.pi > 0) {
      const ends = () => gl.drawElements(gl.TRIANGLES, fig.pi, gl.UNSIGNED_INT, 0);
      gl.uniform4f(u.uBall, 0, 0, 0, 0); gl.bindVertexArray(pvao);
      if (printed()) bothWays(u, ends); else ends();
    }
    drawHullSpheres(beadMesh, cachedBeads, prevBeads, false, back > 0, u);
  }
  /** What is behind the canvas: the page's own ground (page.css, --ground). */
  const GROUND = { dark: [19 / 255, 19 / 255, 23 / 255], light: [1, 1, 1] };
  function expose({ K, taps, small, posed, steps, soft }) {
    blur.ground = S.theme.ink[0] > 0.5 ? GROUND.dark : GROUND.light;
    blur.shape(K, taps, soft);
    // (the eye at a part x of the exposure, 0 as it opened and 1 now)
    const at = (x, slot) => (x >= 1 ? cam : eyeBack(steps * (1 - x), slot)), start = at(0, _camStart), turned = steps * angleBetween(came.one.q, cam.q);
    if (small && K >= 2 && !posed && blur.perMoment) {
      // Per-moment arc-hull gather in linear RGBA16F: each moment k smears ONLY its own picture along its own
      // local 1/K velocity (no cross-time depth overwriting on turning flanks, no chord sagitta gaps at tips).
      const parts = momentHullParts(K, turned);
      if (perfHooks) perfHooks.startSpan(spanDraw);
      try {
        let segA = start;
        for (let k = 0; k < K; k++) {
          const moment = at((k + 0.5) / K, _camMoment);
          const segB = at((k + 1) / K, (k & 1) ? _camSeg1 : _camSeg0);
          if (K >= 4) exposureVP[k].set(moment.VP);
          paint(moment, true, k === 0); paintSigns(moment);
          blur.resolve();
          if (parts === 2) {
            drawHullScene(moment, segA, true, 2, true);
            drawHullScene(segB, moment, false, 2, true);
          } else {
            drawHullScene(segB, segA, true, 1, true);
          }
          gl.bindVertexArray(null);
          blur.gatherMoment(k);
          segA = segB;
        }
      } finally {
        if (perfHooks) perfHooks.endSpan(spanDraw, gl3Finish);
      }
      if (perfHooks) perfHooks.startSpan(spanBlur);
      try {
        blur.present();
      } finally {
        if (perfHooks) perfHooks.endSpan(spanBlur, gl3Finish);
      }
      return;
    }
    if (perfHooks) perfHooks.startSpan(spanDraw);
    try {
      for (let k = 0; k < K; k++) {
        // (a figure that has moved by itself is drawn as it is now, and smeared behind that)
        const moment = posed ? cam : at((k + 0.5) / K, _camMoment);
        if (K >= 4) exposureVP[k].set(moment.VP);
        paint(moment, small, k === 0); paintSigns(moment);
        if (small) blur.end(k, K); else blur.take();
      }
    } finally {
      if (perfHooks) perfHooks.endSpan(spanDraw, gl3Finish);
    }
    if (perfHooks) perfHooks.startSpan(spanBlur);
    try {
      const segs = hullSegmentCount(K, turned, posed);
      if (segs <= 1) {
        drawHullScene(cam, start, true, 1, false, posed ? steps : 0);
        gl.bindVertexArray(null);
        blur.gather(K, small, K, posed);
      } else {
        // Segmented arc hull: cover the curved path of each 1/segs step and encode the exact 1/K local tangent
        // displacement so fast-spinning tips stay inside wayFbo with no chord sagitta gap or detached end slivers.
        const stepScale = segs / K;
        let prev = start;
        for (let m = 0; m < segs; m++) {
          const next = at((m + 1) / segs, (m & 1) ? _camSeg1 : _camSeg0);
          drawHullScene(next, prev, m === 0, stepScale, false);
          prev = next;
        }
        gl.bindVertexArray(null);
        blur.gather(K, small, 1);
      }
    } finally {
      if (perfHooks) perfHooks.endSpan(spanBlur, gl3Finish);
    }
  }
  /**
   * What the shutter did at the latest frame: was it smeared (blurActive), how far anything went (travel, canvas px),
   * in how many moments and taps, and were the moments drawn small (small; size: how small). most, fine: what the
   * guard on late frames allows now (the most moments; is a slow turn drawn as fine as the canvas; large: are the moments
   * drawn as large as the card is given). went: of a figure that stands part of the way open, which faces the eye as it opens, how far its picture went
   * from the one before it, CSS px, whether a shutter took it or not; null: it stands shut, or lies flat (S.slid).
   */
  S.blurInfo = () => ({ ok: blur ? blur.ok : S.ok, many: blur ? blur.many : false, blurActive: smeared, screenFixed: screenFixed(), travel: lastFar, moments: lastK, taps: lastTaps,
    steps: lastSteps, samples: lastSamples, went: last && !last.lay && printed() && torusUnfold.t < 1 ? last.step : null, small: lastSmall, size: blur ? [blur.mw, blur.mh] : [0, 0], most: guard.most, fine: guard.fine, large: guard.large, away: guard.away, shutter: pacer.getConfig().shutter, draws, smears });
  // Call just after drawing. Only a camera turn with four or more
  // moments can leave the repeated outline this probe can identify.
  S.probeAlias = (t, done, dark = false) => {
    if (!aliasProbe || !smeared || lastK < 4 || veiled || viewSet || !fig.pn || !aliasProbe.ready(t)) return false;
    const w = canvas.width, h = canvas.height, pose = S.pose, epoch = aliasEpoch;
    if (lastFar * rectW < 6 * (lastK - 1) * w) return false;
    const track = upperTrack(fig.pverts, fig.pn, exposureVP, lastK, w, h, w / rectW);
    return aliasProbe.sample(t, track, dark, () => !veiled && epoch === aliasEpoch && pose === S.pose
      && !meshDirty && w === canvas.width && h === canvas.height, done);
  };
  /** The pace and the shutter, as the page sets them for the pattern: { rate: '60hz' | 'native', shutter: 0 to 2 (frames) }; and `moments`, the most drawn for one exposure (1 to MOST). Whatever the guard on late frames had taken away is given back. */
  S.setMotion = (cfg) => { pacer.setConfig(cfg); guard.reset(cfg && Number.isFinite(cfg.moments) ? cfg.moments : undefined); edgeGuard.reset(); request(); return pacer.snapshot(); };
  // For the checks. S.expose(to) draws the view `to` sharp, now; S.expose(to, from) draws it as the shutter shows
  // it when the eye was at `from` as it opened, evenly; S.expose(to, from, before) as the page's rule has it, where those are
  // the views of two pictures one after another. S.viewBetween(a, b, s): the view a part s of the way from a to b.
  /** The marks at the latest frame (for the checks): how many were drawn as a smear, and the longest way, css px. */
  S.markInfo = names.info;
  S.expose = (to, from = null, before = null) => { S.view = to; probe = from && { from, before }; S.render(performance.now()); };
  /** The corners of the figure's mirrors (for the checks): the order of each, its colour, where it stands, and how large its bead is. */
  S.cornersAt = () => names.corners(S.pose.named || S.pose, S.deco).flat().filter((q) => !q.end).map((q) => ({ order: q.order, rgb: q.who && q.who.color ? q.who.color.map((v) => Math.round(255 * v)) : null, at: q.at, r: CORNER_BEAD }));
  /** And of the beads on the rims of its open cuts (gl3-figure.js, layTwists): where each stands in the stage's world, and how large it is. */
  S.rimBeads = () => fig.onRims.map((b) => ({ at: b.at.slice(), r: b.r }));
  S.viewBetween = (a, b, s) => {
    const qa = viewOf(a.az, a.el, a.roll || 0), qb = viewOf(b.az, b.el, b.roll || 0), by = a.rolled || 0;
    return { ...azElRollOf(qunit(qmul(qpow(qmul(qb, qconj(qa)), s), qa))), rolled: by + s * wrapTurn((b.rolled || 0) - by), zoom: a.zoom * Math.pow(b.zoom / a.zoom, s), x: lerp(a.x || 0, b.x || 0, s), y: lerp(a.y || 0, b.y || 0, s) };
  };

  let lastPoseAt = 0, poseIdleTicks = 0;
  let wantTick = false, lastRenderedAt = -1;
  const POSE_GRACE_MS = 45;
  const poseGraceActive = (at) => lastPoseAt > 0 && at >= lastPoseAt && (at - lastPoseAt) < POSE_GRACE_MS && poseIdleTicks < 8;
  const isEasing = () => Math.abs(goal.r - radius) > 1e-4 || Math.abs(goal.c[0] - target[0]) > 1e-4 || Math.abs(goal.c[1] - target[1]) > 1e-4 || Math.abs(goal.c[2] - target[2]) > 1e-4;
  const isHeld = () => (pts.size > 0 && moved > 5) || placeHand.held(), handGoes = () => placeHand.moving() || roundHand.moving();
  const isAnim = () => wheeling || !!run || isEasing() || isHeld() || handGoes();

  // Does the figure itself move, whatever the eye does: a cut under its slider, a cut that opens or closes, the way of Unfold on a printed
  // shape? Its shape was another one in two pictures within SHAPING_MS, and the last of them is no older. (One change is a step and no way.)
  const SHAPING_MS = 120;
  let shapedAt = -Infinity, shapedBefore = -Infinity, openedOn = false;
  const isShaping = (at) => at - shapedAt < SHAPING_MS && shapedAt - shapedBefore < SHAPING_MS;

  const endPoseGrace = () => { lastPoseAt = 0; poseIdleTicks = 0; };
  const idleSurface = () => {
    endPoseGrace();
    if (onIdle) onIdle();
  };

  /** Is a picture drawn in this turn of the loop, whose pace is p? Where it is not, another turn is asked for while there is a reason to. */
  function drawnIn(at, p) {
    const easing = isEasing();
    // (a hand that is down and has begun to drag: the frames keep to their grid for as long as it is down)
    const held = isHeld();
    const anim = wheeling || !!run || easing || held || handGoes();
    const poseGrace = poseGraceActive(at);
    // (every frame waits for its turn on the page's grid, the sharp one that follows a smeared one too: the pace that
    //  the page's loop hands S.tick)
    if (!p.draw) {
      if (anim || dirty || smeared || poseGrace) alive();
      else idleSurface();
      return false;
    }
    if (!dirty && !wheeling && !run && !easing && !smeared && !handGoes()) {              // (a hand that holds still: its turn passes, and nothing is drawn)
      if (held) {
        if (onIdle) onIdle();
        alive();
      } else if (poseGrace) {
        poseIdleTicks++;
        if (onStill) onStill(at);                                       // (the frame clock came, and nothing was drawn: the frame after it is not late for that)
        alive();
      } else {
        idleSurface();
      }
      return false;
    }
    // (did this frame come on time after a smeared one?)
    // (and how many frames of the grid after it: the guard tells a slow card from frames late whatever is drawn)
    if (before && !p.fresh) (before.edges ? edgeGuard : guard).heed(before, p.gap > p.div, p.gap / p.div);
    return true;
  }
  /** The frame a step nearer to where it is to stand. True while it is on its way. */
  function easeFrame() {
    const k = 0.18;
    let moving = false;
    for (let i = 0; i < 3; i++) { const d = goal.c[i] - target[i]; if (Math.abs(d) > 1e-4) { target[i] += d * k; moving = true; } else target[i] = goal.c[i]; }
    { const d = goal.r - radius; if (Math.abs(d) > 1e-4) { radius += d * k; moving = true; } else radius = goal.r; }
    return moving;
  }
  /** The eye of home on the figure, with all of the pane's room: for the key over it. (S.home: the one that a print gives it, where that has its ink on another side) */
  const _camHome = mkCamSlot(), homeEye = () => S.home ?? EYE0;
  function eyeAtHome() {
    const ft = 1 / Math.tan(FOV / 2), P = _camHome.P;
    P.set(cam.P); P[0] = (ft * rectH) / rectW; P[5] = ft; P[8] = P[9] = 0;
    return matrices(viewOf(homeEye().az, homeEye().el), ((goal.r * Math.max(1, rectH / (openW > 2 ? openW : rectW))) / Math.sin(FOV / 2)) * 1.02, goal.c, P, _camHome);
  }
  /**
   * The room under the key is found once for a figure in a pane, as its mesh is laid: true where it is another one now. (Not while the figure has no closed mesh: the donut and the strip have none as they open; nor under Unfold's sheet of
   * paper, which has a frame of its own. What it stood in before is kept then, and another surface that is put up so has all of the pane, until it shuts. Plain's opens with the bare figure's mesh, by which it is found as it is put up.) What is framed at once, another surface or another drawing, stands in its room at once. Everything else goes there by and by, from where it stands: its key goes
   * as the scissors come, or with the whole screen, and is back with the page; the pane may be another one then, as on a phone, whose page is laid out anew; and Plain has the bare figure, whose outline is not that of the shape that wears a
   * print (∗2225 has 14 px less room so). At a stroke each of these was a leap of up to 45 px on his phone, for a day: Thu 31 Dec 2026.
   */
  function findKeyRoom(at) {
    // (as Zip it up is pressed the figure goes out where it stood. That takes its print off, and the bare one has another outline: in one picture oo went 27 px down on his phone, ∗∗ as much up, and six more of 147 shapes by less. What is framed anew under
    // the patch has its room as that is shut: Thu 31 Dec 2026, before it was live)
    if (keyRoomBy && roomStays()) return false;
    const isIt = !isAnew, isThere = fig.pn > 0 || cachedBallDraws.length > 0, opens = printed() && !closedPrint(torusUnfold), hasNone = opens && !torusUnfold.bare;
    if (isThere || hasNone) isAnew = false;
    if (S.deco?.guest || (opens && isIt)) return false;
    if (hasNone) { const was = keyRoom; keyRoom = ALL_ROOM; keyRoomBy = ''; return was !== ALL_ROOM; }
    // (as the scissors go the mesh is another one in every picture, until its cuffs are in, and what was cut is whole: it is found as the key is back, and once more then. It took 1 to 5 ms of each of two dozen pictures)
    const closes = cuff !== cuffTo || (printed() && !!closedPrint(torusUnfold)?.figure?.moving);
    const by = overKey && S.pose && isThere && !cuffTo ? [closes ? '' : meshLaid, rectW, rectH, openW, goal.r, goal.c, overKey, homeEye().az, homeEye().el].join() : '';
    if (by === keyRoomBy) return false;
    keyRoomBy = by;
    const was = keyRoom;
    keyRoom = by ? roomNow() : ALL_ROOM;
    if (keyRoom.size === was.size && keyRoom.down === was.down) return false;
    if (draws && isIt && stands && !calmMotion()) { moves = { from: stands, since: -1, asked: at, seen: at }; standAt(at); request(); }
    return true;
  }
  function roomNow() {
    const eye = eyeAtHome(), m = eye.VP, { pverts, pidx, pi, pn } = fig, stride = STRIDE / 4, half = [rectW / 2, rectH / 2], at = new Float32Array(2 * pn), near = overKey[3] + GAP - half[1];
    // (px from the figure's middle. It is asked of all the points of a mesh, some tens of thousands, in the figure's first picture)
    for (let i = 0, o = 0; i < pn; i++, o += stride) {
      const x = pverts[o], y = pverts[o + 1], z = pverts[o + 2], w = m[3] * x + m[7] * y + m[11] * z + m[15];
      at[2 * i] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * half[0]; at[2 * i + 1] = -((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * half[1];
    }
    /** Where a ball about a place of the stage's world stands, and how large it is seen. */
    const round = ({ c: [x, y, z], R, r = R }) => {
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * half[0], -((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * half[1], (r * eye.P[5] * half[1]) / Math.sqrt(Math.max(1e-6, w * w - r * r))];
    };
    // (an end that runs on for ever fades, and what is as good as gone is under no key. A printed figure says itself where: rim.js, openEndsOf. Else by the kind of the point, gl3-shaders.js, patchFragment: 3 a colour of its own, 7 a
    // cusp's horn, 4 a drawing's sheet)
    const { ends } = (printed() && !torusUnfold.bare && torusUnfold.shape) || {};
    const gone = (i) => { const o = stride * i, kind = pverts[o + 11]; return (ends?.length ? leftOfEnd(ends, pverts.subarray(o, o + 3)) : kind === 4 ? pverts[o + 10] : kind === 3 || kind === 7 ? pverts[o + 9] : 1) < 0.1; };
    /** Each triangle, or each that has a point higher than `to`, which is there to be seen. */
    const triangles = (tell, to = Infinity) => { for (let k = 0; k + 2 < pi; k += 3) { const a = pidx[k], b = pidx[k + 1], c = pidx[k + 2]; if ((at[2 * a + 1] < to || at[2 * b + 1] < to || at[2 * c + 1] < to) && !gone(a) && !gone(b) && !gone(c)) tell(a, b, c); } };
    const line = (a, b, tell) => tell(at[2 * a], at[2 * a + 1], at[2 * b], at[2 * b + 1]);
    names.look(eye, rectW, rectH, null);
    names.tell(S.pose.named || S.pose, S.deco, goal.r, S.pose.named?.shade?.() ?? shade);
    return roomUnderKey({
      key: overKey, mid: [(rectW * (1 + shiftX)) / 2, half[1]], high: rectH,
      edges: (tell) => triangles((a, b, c) => { line(a, b, tell); line(b, c, tell); line(c, a, tell); }, near),
      lowest: () => { let low = -Infinity; triangles((...abc) => { for (const i of abc) if (at[2 * i + 1] > low) low = at[2 * i + 1]; }); return low; },
      rounds: [...cachedBallDraws.map(round), ...cachedBeads.map(round)],
      signs: names.standing().map(([x, y, w, h]) => [x - half[0], y - half[1], w, h]),
    });
  }
  /** A frame with no figure drawn in it: the next to have one is sharp, with no smear from where the eye was. */
  function noFigure() {
    last = ref = null; smeared = coarse = false; probe = null;
    S.times.meshMs = 0; S.times.drawMs = 0; S.times.labelMs = 0;
  }
  /** The figure sharp on the canvas, as the eye stands now. */
  function paintSharp() {
    if (perfHooks) perfHooks.startSpan(spanDraw);
    try { paint(cam); paintUpright(false); } finally { if (perfHooks) perfHooks.endSpan(spanDraw, gl3Finish); }
  }
  /** The mesh, where it is stale: coarse for as long as a slider goes on changing it, and fine 150 ms after. True where it was built anew. */
  function freshMesh(at, pace) {
    const knobCoarse = knob('gl3.meshLod') === 'coarse';
    const allowFastSlider = stage3GpuClass !== 'desktop_high';
    const wantCoarse = knobCoarse || (allowFastSlider && !!flag('gl3.fastSliderMesh') && meshDirty && !!pace && lastPoseChangeAt > 0 && at >= lastPoseChangeAt && (at - lastPoseChangeAt) < 120);
    if (!meshDirty && !(meshBuiltCoarse !== wantCoarse && (knobCoarse || !pace))) { S.times.meshMs = 0; return false; }
    const t0 = performance.now();
    if (meshDirty) lastPoseChangeAt = at;
    if (meshSnapTimer) { clearTimeout(meshSnapTimer); meshSnapTimer = 0; }
    if (perfHooks) perfHooks.startSpan(spanMesh);
    try {
      rebuildMesh(wantCoarse);
      S.times.meshMs = performance.now() - t0;
    } finally {
      if (perfHooks) perfHooks.endSpan(spanMesh, gl3Finish);
    }
    if (wantCoarse && !knobCoarse) {
      meshSnapTimer = setTimeout(() => {
        meshSnapTimer = 0;
        lastPoseChangeAt = 0;
        if (meshBuiltCoarse && knob('gl3.meshLod') !== 'coarse') { meshDirty = true; request(); }
      }, 150);
    }
    return true;
  }
  // What the shutter sees of a frame, in one object that each frame fills anew: is it open; how far anything went since the picture before (step, CSS px),
  // how long that is exposed for, in such steps, and how much of one its soft end is (exposure.js); how far anything goes meanwhile (far, canvas px), in how many moments
  // and taps, drawn small or not; posed: the figure's own shape has moved, not the eye alone; warming: the first frame of all, that goes through every pass; w, h: the canvas.
  const shut = { open: false, step: 0, steps: 1, soft: 0, far: 0, K: 1, taps: 12, small: false, posed: false, warming: false, w: 0, h: 0 };
  /** The view v, as a check asks for it, as an eye. */
  const eyeOf = (v, slot) => Object.assign(matrices(viewOf(v.az, v.el, v.roll || 0), (cam.dist * zoom) / clampZoom(v.zoom), cam.tg, cam.P, slot), { rolled: v.rolled || 0 });
  const seenFrom = (one, two, before, step) => { came.one = one; came.two = before > 0 ? two : null; came.pace = before > 0 ? step / before : 1; };
  /** The shutter: from where the eye was at the picture before, if nothing but the eye has moved since. */
  function openShutter(at, pace, hadMesh, moving) {
    const w = canvas.width, h = canvas.height, cfg = pacer.getConfig(), dense = Math.max(1, w / Math.max(1, rectW)), span = Math.min(rectW, rectH);
    if (blur.w && (blur.w !== w || blur.h !== h)) guard.reset();
    if (last && at - last.t > 2) ref = last;                                // (a frame drawn twice over is measured from the frame before it both times)
    if (viewSet) ref = null;
    const isThumb = span < 350;
    // (how much of its size the key over it leaves a figure goes with its own place as Unfold opens it, and what a way itself moves is sharp)
    const camMoved = !!(ref && (ref.q !== cam.q || Math.abs(ref.dist * ref.left - cam.dist * sizeLeft()) > 1e-9 || ref.tg[0] !== cam.tg[0] || ref.tg[1] !== cam.tg[1] || ref.tg[2] !== cam.tg[2] || ref.at[0] !== cam.at[0] || ref.at[1] !== cam.at[1]));
    const poseChangedBlur = !!(hadMesh && ref && topoMatches && ref.shape !== shape);
    const went = !!(ref && ref.w === w && ref.h === h && ((ref.shape === shape && camMoved) || poseChangedBlur)), canStartBlur = !!(probe || (cfg.shutter > 0 && went));
    if (canStartBlur || (!hadMesh && !isThumb && (warm || (blur.w > 0 && (blur.w !== w || blur.h !== h))))) {
      blur.size(w, h, rectW, rectH);
    }
    Object.assign(shut, { open: false, step: 0, steps: 1, soft: 0, far: 0, K: 1, taps: 12, small: false, posed: false, w, h });
    shut.warming = warm && !probe && !hadMesh && !isThumb && blur.ok;
    if (warm && hadMesh && !isThumb && !moving && !isAnim()) {
      setTimeout(() => { if (warm && !dirty && !moving && !isAnim() && S.pose && Math.min(rectW, rectH) >= 350) request(); }, 180);
    }
    // (how far it went is told of a picture that no shutter took as well: that is what the page's meters count, S.blurInfo, went)
    if (went && !probe && !shut.warming && !screenFixed()) {
      shut.posed = poseChangedBlur;
      shut.step = Math.max(camMoved ? travel(cam, eyeBetween(cam, ref, 1, cam.P, _camOne)) : 0, poseChangedBlur ? poseTravel(cam) : 0) / dense;
    }
    if (canStartBlur && !shut.warming && !screenFixed() && blur.ok) {
      if (probe) {
        const one = eyeOf(probe.from, _camOne), two = probe.before && eyeOf(probe.before, _camTwo), before = two ? travel(one, two) / dense : 0;
        coarse = false;
        shut.step = travel(cam, one) / dense;
        seenFrom(one, two, before, shut.step);
        longOpen(1, before, cfg.shutter, span);
      } else {
        // (a shutter that is set to less than a frame is open for so much of the step)
        const { stepSec, openSec } = pace ?? { stepSec: 1, openSec: 1 };
        if (pace) shut.taps = pace.taps;
        seenFrom(ref, ref.was, ref.step, shut.step);
        if (stepSec > 1e-6 && openSec > 0) longOpen(Math.min(1, openSec / stepSec), ref.step, cfg.shutter, span);
      }
      shut.far = shut.step * shut.steps * dense;
      shut.open = shut.far >= SMEAR_MIN;
    }
    if (shut.open) {
      const { far, posed } = shut, k = coarse ? 1 / 0.6 : 1, r = S.figurePx();
      // (how far the arc of a point at the figure's edge bends away from its chord. A figure that opens is turned the less: by no more than it goes)
      const turned = k * Math.min(shut.steps * angleBetween(came.one.q, cam.q), far / r), bend = (r * turned * turned) / 8 / dense, one = bend <= (printed() && torusUnfold.t < 1 ? BENT_OPEN : BENT) ? readsOfOne(k * far, dense) : 0;
      coarse = !posed && !one;
      shut.K = coarse && blur.many ? guard.most : 1;
      shut.small = !posed && blur.small && (coarse || !guard.fine);
      swift = tooSwift(swift ? 1.25 * far : far, shut.K, blur.widest, w);
      blur.pick(guard.large && !swift);
      shut.taps = shut.small ? gatherTapCount(shut.taps, far, shut.K, true, blur.mw, w) : one || FINE_TAPS;
    } else coarse = false;
    return shut;
  }
  /** With how many reads one picture is smeared along `far` canvas px of its way; 0: it takes several. A card that is late with pictures as fine as the canvas (guard.fine) has one small one of a slow turn alone, and several of any other. */
  const readsOfOne = (far, dense) => (guard.fine ? fineTaps(far, dense) : far <= SLOW * dense ? SLOW_READS : 0);
  /** How long the shutter is open for, by the page's one rule: `open` of the step, and a soft end behind that. No more than a radian of a turn, in all. */
  function longOpen(open, before, shutter, span) {
    const turned = angleBetween(came.one.q, cam.q), most = turned > 0 ? 1 / turned : Infinity, by = Math.min(open, most);
    shut.soft = Math.min(softEnd(shut.step * by, shutter, before, span), Math.max(0, most / by - 1));
    shut.steps = by * (1 + shut.soft);
  }
  /**
   * Fifteen units of the hyperbolic plane away and more (their cosh is told here) two motions have no digit left to tell a third by, and the way between two pictures came out ten times too long. What lies so far out is drawn sharp, and the
   * meters are told nothing of its way. (One flick took a tile there until the night of Thu 24 Dec 2026. A hand goes no farther than eleven by now: page-open-hand.js)
   */
  const FAR_OUT = 1e6, farOut = (frame) => frame?.hand?.by[8] > FAR_OUT;
  /**
   * How a hand has taken what lies open since `was`, the picture before (keepFrame's lay): { lying: how it lay x of that way ago, gone: how far any of it has gone in so much of it, CSS px, step: and in all of it, nearer: the logarithm of how
   * much nearer it was brought, or farther away }; null where it has not. (What the way itself moves meanwhile is none of it)
   */
  function slidSince(was) {
    // (at the end the Pattern itself is moved, under the edges of its tiles, and those are sharp)
    const now = torusUnfold, moves = was && screenFixed() && !now.lines && was.frame.shape.mesh === now.shape.mesh && !farOut(was.frame) && !farOut(now) ? between(was.frame, now, now.shape.kappa ?? 0) : null;   // (o and ∗∗ do not say it: they are flat)
    if (!moves) return null;
    const lying = (x) => ({ ...now, ...moves(x) }), at = (x) => printFrame(lying(x), rectW, rectH, openW), gone = (x) => (farthest(backTo(at(x), at(0))) * rectW) / 2;
    // (a ball that draws back as it turns is a zoom, too)
    const is = at(0), had = is.own && at(1);
    return { lying, gone, step: gone(1), nearer: Math.abs(Math.log(had ? is.x / had.x : now.zoom / was.frame.zoom)) };
  }
  /**
   * What the page's meters ask of what lies open (surface-ghost.js, surface-quality.js), told of the picture that is there; null: nothing does.
   *   stepPx, zoomPx  how far a hand took it since the picture before, and how far of that by a zoom, CSS px, whether the shutter was open or not
   *   openPx          how far it went while that was open, CSS px: 0 of a sharp picture. (As a hand sets out it is open for one step, and then for two)
   *   wentPx          how far it went in all, whatever moved it: the way of Unfold too, what goes home at a stroke, and what should have moved nothing
   *   onePiece        a hand has brought it so many times nearer that one piece of the print, or its ground, may fill the pane, or a part of that
   *   inSight()       and has not taken it out of the pane, or to the rim of the disc where it is a speck (open-wall.js). It is asked of a picture that has been looked at, some ms later
   *   throughEye      the motion that takes a place of the Pattern to where it is seen (printed-unfold.js, eyeLeft); null: none
   */
  const ONE_PIECE = 3, inNumbers = ({ x, y, shift, camera }) => [x, y, ...shift, ...camera];
  S.slid = () => {
    if (!last?.lay) return null;
    // (in a pane of another size, or with another room beside the panel, it stands elsewhere of right)
    const { lay, w, h } = last, { hand, zoom, shape } = lay.frame, was = ref?.lay?.frame.shape.mesh === shape.mesh && ref.w === w && ref.h === h && ref.lay.openW === lay.openW && !farOut(lay.frame) && !farOut(ref.lay.frame) ? ref.lay.lies : null;
    return {
      stepPx: slid?.step ?? 0, zoomPx: slid ? (slid.nearer * Math.min(rectW, rectH)) / 2 : 0, openPx: smeared ? (lastFar * rectW) / w : 0, onePiece: !!hand && zoom > ONE_PIECE * hand.zoom, inSight: () => !hand || isInSight(shape, lay.frame.tile, lay.lies), throughEye: lay.lies.left,
      get wentPx() {
        // (a print that plays there asks this of every picture, and mostly nothing has moved)
        const now = inNumbers(lay.lies), way = !was || inNumbers(was).every((v, i) => v === now[i]) ? null : backTo(was, lay.lies);
        return way ? (farthest(way) * rectW) / 2 : 0;
      },
    };
  };
  /**
   * And of the edges of the tiles, where the stage has these alone, over the Pattern itself (torus-print.js, edgesOver): did they go through a shutter in the picture that is there, and for how many steps (exposed, steps), how far went the picture in one (step, CSS px), and were they drawn as fine as the canvas (fine).
   * null: it has none there. (For the Pattern's own ghosts, pattern-ghost.js, and for the page to know that a sharp picture is still to come, page-loop.js)
   */
  S.edges = () => (torusUnfold?.lines ? { exposed: !!edged && !!torusUnfold.went, step: edged?.step ?? 0, steps: edged?.plan.steps ?? 0, fine: !!edged && !edged.coarse } : null);
  /**
   * The shutter, where a hand slides what lies open (page-open-hand.js): the picture is flat, and each place of it has a way of its own on the screen, which is known (printed-unfold.js, backTo). It is open as long
   * as the Pattern's is at the end (exposure.js). What the way itself moves meanwhile, the copies that come and the picture that draws back, is sharp as ever.
   * → { lying: how it lay x steps ago, steps, soft, step: how far any of it went in one, CSS px, far: and in all of them, canvas px, K, taps, small }; null: it is drawn sharp
   */
  function openOnSlide() {
    const w = canvas.width, h = canvas.height, { shutter } = pacer.getConfig();
    if (!slid || !(shutter > 0) || !lastPicture || !blur.ok) return null;
    const { lying, gone, step: step1 } = slid, px = Math.max(1, w / Math.max(1, rectW)), soft = softEnd(step1, shutter, ref.step, Math.min(rectW, rectH)), steps = 1 + soft, far = gone(steps) * (w / rectW);
    if (!(far >= SMEAR_MIN)) return null;
    blur.size(w, h, rectW, rectH);
    blur.pick(guard.large);
    // It is one motion of one flat picture, and each pixel's own way through that is known: a second drawing is for what comes in at the pane's edge, and more are for a way that the gather has no taps for,
    // or that bends, in the hyperbolic plane. (Against an average of 24 drawings, at 40 px a picture, in levels of 255: two are 0.8 off on the globe and 1.2 on the plane, three are 2.5 off in the disc. As
    // many as a turn of the figure has, six, took twice the time of that turn)
    // (one: one drawing as fine as the canvas, while the gather has taps for its way, as the Pattern has it at the end. More of them are small ones, and until Fri 25 Dec 2026 nearly every slide on an iPad was
    // drawn 800 px wide for a canvas of 2752, and was crisp again at the end. Against the light of 64 sharp pictures, at 5 px a step: 2.4 levels of 255 off with the one, 12.8 with the two)
    const bends = torusUnfold.shape.kappa > 0 ? far / (BENDS * px) : 0, one = bends <= 1.5 ? readsOfOne(far, px) : 0, swift = (far * blur.mw) / w / (2 * MAX_TAPS);
    const K = blur.many && !one ? Math.max(1, Math.min(guard.most, Math.max(2, Math.ceil(bends), Math.ceil(swift)))) : 1, small = blur.small && (K >= 2 || !guard.fine);
    return { open: true, lying, steps, soft, step: step1, far, K, small, taps: small ? gatherTapCount(12, far, K, small, blur.mw, w) : one || FINE_TAPS };
  }
  function exposeSlide({ lying, steps, soft, K, small, taps }) {
    const now = torusUnfold, at = (x) => printFrame(lying(x), rectW, rectH, openW), mid = at(steps / 2), marks = !!signed?.list.length;
    // (one sees into a ball where something is open on its far half: globe-shutter.js. Of several moments each is smeared by itself then, for which half a pixel shows is another thing in each)
    const globe = mid.ball && !mid.full && (K < 2 || blur.perMoment) && reachesFar(now.shape, now.tile, mid) ? globeShutter : null, each = !!globe && small && K > 1;
    /** From where each place of the picture x steps ago had come there in half of that part of the exposure whose middle it is. */
    const way = (x) => backTo(at(x + steps / (2 * (each ? K : 1))), at(x));
    blur.ground = S.theme.ink[0] > 0.5 ? GROUND.dark : GROUND.light;
    blur.shape(K, taps, soft);
    // (the outline of a ball goes no way that any place of the ball goes: in and out as that draws back, or none. So it is laid over the picture at the end, wherever it was)
    const rounds = mid.ball ? roundsOf([at(0), mid, at(steps)], { soft, wide: rectW, high: rectH }) : null;
    try {
      for (let k = 0; k < K; k++) {
        const x = steps * (1 - (k + 0.5) / K);
        torusUnfold = { ...lying(x), outlined: !!rounds };
        paint(cam, small, k === 0); if (globe) tellFar(); paintSigns(cam); paintUpright(small);
        if (!small) blur.take(); else if (!each) blur.end(k, K);
        else {
          blur.resolve();
          torusUnfold = now; blur.flat(null, true); signWays(cam, cam, true, 1 / K, lying(steps));
          blur.gatherMoment(k, globe.along(way(x), marks));
        }
      }
    } finally { torusUnfold = now; }
    if (each) blur.present();
    else {
      // (each place of the picture in the middle of the exposure, and twice the way that it has come there from the start)
      const come = way(steps / 2);
      blur.flat(globe ? null : (x, y) => lastPicture.ways(come, 2 * x, 2 * y));
      signWays(cam, cam, false, 1, lying(steps));
      blur.gather(K, small, K, false, globe?.along(come, marks));
    }
    if (rounds) { gl.clear(gl.DEPTH_BUFFER_BIT); printPass.outline(rounds, { w: rectW, h: rectH, px: canvas.width / Math.max(1, rectW), theme: S.theme }, blur.ground); }
  }
  /** A step of the edges before this one counts for the soft end of this one for so long, ms, as in the pane that they lie over (chain-gl.js, stepBefore). */
  const RECENT_MS = 108;
  /**
   * The shutter of the edges of the tiles at the end of Unfold: the Pattern itself went so under them (torusUnfold.went: the motion of its plane, and how near and where it stood before), and they go the same way, for as long
   * as its own painter has it, by the one rule of the page (exposure.js, edge-shutter.js). They are drawn so for as long as that is what the stage is told: the Pattern keeps its last exposed picture under a hand that holds still, and
   * the sharp one of both comes together (page-loop.js).
   * → { lies: how the picture lay x steps ago, step: how far any of it went in one, CSS px, plan, dark, swift, coarse, at }; null: they are sharp
   */
  function openOnEdges(at) {
    const now = torusUnfold, { shutter } = pacer.getConfig();
    if (!now?.lines) return null;
    if (edgeShutter?.size(canvas.width, canvas.height, canvas.width / Math.max(1, rectW))) edgeGuard.reset();
    if (!now.went || !(shutter > 0) || !edgeShutter) return null;
    const moves = wentUnder(now, now.went, now.shape.kappa ?? 0);
    if (!moves) return null;
    const lies = (x) => printFrame(x ? { ...now, ...moves(x) } : now, rectW, rectH, openW), step = (farthest(backTo(lies(1), lies(0))) * rectW) / 2;
    // (a hand that sets out opens it by and by, as it does the Pattern's: chain-gl.js. What goes less than that in a picture is sharp in both)
    const open = Math.min(1, shutter) * blurOnsetRamp(step * shutter);
    if (!(open > 0)) return null;
    const soft = softEnd(step * open, shutter, edged && at - edged.at <= RECENT_MS ? edged.step : 0, Math.min(rectW, rectH));
    // (coarse: a card that comes late with fine ones is given those of a swift slide for a while, whatever the pace)
    const swift = edgesSwift(stage3GpuClass, step, !!edged?.swift), coarse = swift || !edgeGuard.fine;
    return { lies, step, plan: planOf(step, open, soft), dark: S.theme.ink[0] > 0.5, swift, coarse, at };
  }
  /** (Nothing is laid on the canvas before the last of its passes: one that is left for another picture and come back to is fetched again by the card, with every sample of every pixel) */
  const exposeEdges = () => printPass(torusUnfold, cam, rectW, rectH, () => {}, openW, { ...wearing(false), through: (draw) => edgeShutter.expose(edged, draw) });
  /** What the frame drawn at `at` leaves to the next one, and to those who ask how it was drawn. */
  function keepFrame(at, { far, K, taps, small, steps, w, h, step, lying = null }) {
    probe = null; viewSet = false;
    // (over the oldest of the three. The one before this is asked for the way that led to it)
    last = pictures.find((x) => x !== ref && x !== ref?.was);
    Object.assign(last, { q: cam.q, rolled: cam.rolled, dist: cam.dist, left: sizeLeft(), t: at, shape, w, h, step, was: ref, lay: screenFixed() ? { frame: torusUnfold, lies: liesSeen(), openW } : null });
    last.tg.set(cam.tg); for (const i of [0, 1]) last.at[i] = cam.at[i];
    draws++; hasStood = true; if (smeared) smears++;
    lastFar = far; lastTaps = smeared ? taps : 0; lastK = smeared ? K : 0; lastSmall = smeared && small;
    // Each picture is sampled over its own fraction of the exposure. With
    // no geometry in the motion pass the gather can only repeat that picture.
    // (a slide has no such pass, and knows the way of every pixel: exposeSlide)
    lastSteps = smeared ? steps : 0;
    lastSamples = lastK * (lying || printMotion || fig.pi || cachedBallDraws.length || cachedBeads.length ? taps : 1);
  }

  /** One frame. pace: the loop's for this turn, or null (a frame that something outside the loop asks for at once). */
  function draw(now, fromRaf = false, pace = null) {
    wantTick = false;
    const at = Number.isFinite(now) ? now : performance.now();
    if (fromRaf && !drawnIn(at, pace)) return;
    const dtOverrideMs = fromRaf ? pace.stepSec * 1000 : NaN;
    before = null;
    dirty = unseen = false;
    lastRenderedAt = at;
    if (!cardIsBusy() && (veiled || !draws || !lacks())) ensureSize();       // (before any program is begun, and not in the place of a picture that has to stand until they are there: syncRect)
    awaited = !veiled && (!ensureGl() || !dressed());
    ensureSize();
    const wasMoving = isAnim();
    itself = homed; homed = false;
    stepRun(now, dtOverrideMs); madeX = madeY = 0;
    const stillWheeling = stepWheel(now, dtOverrideMs), stillPlacing = stepPlace(now, dtOverrideMs), stillTurning = stepRound(now, dtOverrideMs), stillEasing = easeFrame();
    if (hold.isOn()) keepHold();
    standAt(at); stepRecolour(at);
    const moving = stillEasing || stillWheeling || stillPlacing || stillTurning || !!run || !!kept || !!recolours || moves?.since >= 0;
    cam = matrices();
    if (torusUnfold) torusUnfold.eye = { q: cam.q, rolled };               // (all of an exposure is of the side that this picture is on: gl3-printed.js, printAxes)
    if (veiled) {
      // (the sheet over the figure is seen through this camera: unfoldview.js, aimEye. It is told where the eye
      // stands now (onChange), and the figure is left as it was last drawn: no mesh, no drawing, no marks. A mesh
      // that is stale stays so until the figure is seen again, and that frame is drawn sharp, with no smear from
      // where the eye was.)
      veiledFrames++;
      noFigure(); viewSet = true;
      onChange();
      if (pace && (wasMoving || moving) && onFrame) onFrame(at, pace);
      if (moving) { endPoseGrace(); request(); }
      else if (isHeld()) alive();
      else idleSurface();
      return;
    }
    if (awaited) { noFigure(); idleSurface(); return; }
    if (!S.pose) { paintSharp(); noFigure(); idleSurface(); return; }
    if (cuff !== cuffTo) {
      if (cuffAt < 0) cuffAt = at;
      const u = Math.min(1, Math.max(0, (at - cuffAt) / CUFF_MS));
      cuff = u >= 1 ? cuffTo : cuffFrom + (cuffTo - cuffFrom) * u * u * (3 - 2 * u);
      meshDirty = true;
      if (cuff !== cuffTo) request();
    }
    // (finer parts that go by and by: how much of them there is is told anew in each picture, torus-print.js)
    if (torusUnfold?.partsGo) request();
    if (torusUnfold?.goes) {
      if (leftAt < 0) leftAt = at;
      const u = Math.min(1, Math.max(0, (at - leftAt) / LEAVES_MS));
      torusUnfold.gone = u * u * (3 - 2 * u);
      if (u < 1) request();
    }
    // (a shape that is cut comes apart as the cuffs come out, and a new cut opens on it in its own time: body-figure.js)
    const cutOn = printed() ? closedPrint(torusUnfold)?.figure : null;
    if (cutOn) {
      const was = cutOn.step;
      if (cutOn.stand(cuff, at)) request();
      if (cutOn.step !== was) tileDirty = meshDirty = true;
    }
    const hadMesh = freshMesh(at, pace);
    if (findKeyRoom(at)) { viewSet = true; cam = matrices(); }
    if ((hadMesh || openedOn) && at > shapedAt) { shapedBefore = shapedAt; shapedAt = at; }
    openedOn = false;
    const tTell0 = performance.now();
    names.look(cam, rectW, rectH, sheetFor(cam));
    names.tell(S.pose.named || S.pose, S.deco, radius, S.pose.named?.shade?.() ?? shade);
    const tDraw0 = performance.now();
    const { open } = openShutter(at, pace, hadMesh, moving), warming = shut.warming = shut.warming && !isPreparing();
    slid = ref && ref.w === canvas.width && ref.h === canvas.height ? slidSince(ref.lay) : null;
    const slides = open || warming ? null : openOnSlide();
    edged = warming ? null : openOnEdges(at);
    gpuFence.poll();
    signs.night = S.theme.ink[0] > 0.5;
    signed = open || slides || warming ? names.signs() : null;
    if (warming) {
      // (the first frame goes through every pass, with no way to go, and ends as the sharp frame it is: all is made ready before the first swipe)
      seenFrom(cam);
      signs.first();
      if (blur.small) expose({ ...shut, K: blur.many ? 2 : 1, small: true });
      signed = null;
      expose(shut);
      warm = false;
    } else if (open) {
      expose(shut);
    } else if (slides) exposeSlide(slides); else if (edged) exposeEdges(); else paintSharp();
    if (kept) layLast();
    // (what had no first draw ahead has it in the first picture that is drawn so, and the page's line to its card is told: what the meter asks as it looks at that picture the card would answer after it. A press
    // of the tab stood for 0.2 s so on his M5, and for 0.5 s on a visitor's card: 25 Dec 2026)
    const way = [open || slides ? 'smeared' : edged ? 'edges' : 'sharp', warming, printed(), ruled(), !!torusUnfold?.lines, kept ? 'over' : ''].join();
    if (firsts.length && !ways.has(way)) turnsOf(gl).sent();
    ways.add(way);
    gpuFence.push();
    gpuFrameSeq += 1;
    smeared = open || !!slides;
    if (larger && S.figurePx() > larger.px) { const { fn } = larger; larger = null; fn(); }
    const seen = slides ? { ...shut, ...slides } : shut;
    if (smeared && pace) before = { K: seen.K, small: seen.small, large: seen.small && blur.large };
    else if (edged && pace) before = { K: 1, small: edged.coarse, large: false, edges: true };
    keepFrame(at, seen);
    const tLabel0 = performance.now();
    S.times.drawMs = tLabel0 - tDraw0;
    if (perfHooks) perfHooks.startSpan(spanLabels);
    try {
      // (their pictures for the stage are made while nothing moves)
      if (smeared && signs.able) names.away(); else { signs.ready(names.signs().list); names.place(moving); }
      S.times.labelMs = performance.now() - tLabel0 + tDraw0 - tTell0;
    } finally {
      if (perfHooks) perfHooks.endSpan(spanLabels, NOOP_GPU);
    }
    const hadTile = tileDirty && (S.pose.model === 'torus' || printed());
    tileDirty = false;
    onChange();
    const activeMotion = wasMoving || moving || smeared || hadMesh || hadTile;
    if (pace && activeMotion && onFrame) onFrame(at, pace);
    if (hadMesh || hadTile) { lastPoseAt = at; poseIdleTicks = 0; }
    else if (moving || smeared) endPoseGrace();
    if (moving || smeared) request();
    else if (isHeld() || poseGraceActive(at)) alive();
    else idleSurface();
  }
  /** A frame is asked for: alive() one more turn of the loop (a hand is down, and the grid is kept); request() one in which there is something to draw. */
  function alive() {
    wantTick = true;
    loop.request('surface');
  }
  function request() { dirty = true; alive(); }
  S.loopState = (at) => ({
    wantTick,
    dirty,
    animating: isAnim(),
    autonomous: !!run && pts.size === 0,
    smeared,
    grace: poseGraceActive(at),
    shaping: isShaping(at),
  });
  S.tick = (now, pace) => {
    if (!wantTick) return false;
    // (drawn at this time already: the browser gave two turns of the loop one time. What was asked for stays asked for,
    //  and has the next turn. It was dropped here, and a handle's cuffs stopped at their first step)
    if (Number.isFinite(now) && lastRenderedAt === now) return true;
    draw(now, true, pace);
    return wantTick;
  };
  S.render = (now, pace = null) => {
    wantTick = false;
    if (!pace) idleSurface();
    draw(now, false, pace);
  };
  S.request = request;
  /**
   * Unfold's sheet stands over the figure (on), or the figure is seen again. While it is veiled the stage's eye
   * goes on: a hand turns it, a wheel zooms it, a run carries it on, a frame set is held; and the figure is not
   * drawn. S.veiled(): is it, and how many frames went by with nothing drawn.
   */
  S.veil = (on) => {
    on = !!on;
    if (veiled === on) return;
    veiled = on; aliasEpoch++;
    if (!on) { if (tileLate) takeTile(tileLate); viewSet = true; request(); }
  };
  S.veiled = () => ({ on: veiled, frames: veiledFrames });
  // Sample only on request, from a settled sharp Surface. Never compare
  // the open seam of a cut handle to the silhouette of a closed one.
  const settled = () => !(veiled || dirty || meshDirty || sizeDirty || smeared || isAnim());
  S.handleStats = () => {
    if (!cam || !S.pose?.tubes?.length || !S.tubeLines.length || !settled() || cuff || cuffTo) return null;
    const handleErrorPx = handleSilhouetteError(S.pose.tubes, fig.pverts, fig.pn, cachedBallDraws, cachedBeads, cam.VP, rectW, rectH);
    return handleErrorPx === null ? null : { handleErrorPx, handleSegments: 2 * (S.tubeLines[0].line.length - 1) };
  };
  S.cutBandInfo = () => {
    if (!cam || !S.pose || !settled() || viewSet || meshBuiltCoarse) return null;
    // (a shape that is cut has no ball for a neck to come through, and measures its bands itself: page-body.js)
    if (S.pose.named?.bandInfo) return S.pose.named.bandInfo({ cam, project, width: rectW, height: rectH, dpr: canvas.width / rectW, chosen: (key) => chosen(S.deco || {}, key) });
    if (!cutBands.length) return null;
    const { eye } = cam;
    return cutBandStats(cutBands, fig.pverts, ico, eye, project, rectW, rectH, canvas.width / rectW,
      (p, b) => labelCovered(eye[0], eye[1], eye[2], p[0], p[1], p[2], S.pose.pieces, S.pose.tubes, b.piece));
  };
  // (a frame was turned away; or one is due and will be. A context that is lost waits for nothing)
  S.awaiting = () => !glFailed && !veiled && !gl.isContextLost() && (awaited || (dirty && !(ball && (printed() ? printPass : !ruled() || skinPatch))));
  S.wheeling = () => wheeling || !!run || smeared;
  // (as the scissors come on or go, in CUFF_MS, and for each cut that is made or joined, in the shape's own time: body-figure.js. What is not drawn does not move: behind Unfold's sheet, and before its programs
  // are there, the pieces wait, and nobody is to wait for them. Until Thu 24 Dec 2026 the page said that nothing moved while a new cut still opened)
  S.parting = () => !veiled && !awaited && !glFailed && !!S.pose && (cuff !== cuffTo || (printed() && !!closedPrint(torusUnfold)?.figure?.moving));
  S.setPose = (pose, deco, opts = null) => { S.pose = pose; if (deco) S.deco = deco; meshDirty = true; if (!opts || !opts.defer) request(); };
  // (and a body that stays on the card has its lines in the colours of before: the dashes of an arc kept those of the night by day, till Thu 24 Dec 2026)
  S.setTheme = (t) => { Object.assign(S.theme, t); laidBody = null; meshDirty = true; request(); };
  /** The handles' cuffs come (on) or go, in CUFF_MS; at once with `now`. S.cuff(): how far they are out, and where they are going. */
  S.setCuff = (on, now = false) => {
    const to = on ? 1 : 0;
    if (to === cuffTo && !(now && cuff !== to)) return;
    cuffFrom = cuff; cuffTo = to; cuffAt = -1;
    if (now) cuff = to;
    meshDirty = true; request();
  };
  S.cuff = () => ({ at: cuff, to: cuffTo, ms: CUFF_MS });
  // (opts.cut: a frame set at a stroke by what is no motion of the eye, as Unfold's scrubber sets it, where it differs
  // from the frame held: the next frame is drawn sharp, with no smear from where the eye was)
  S.frame = (c, r, immediate = false, opts = null) => {
    goal = { c: c.slice(), r };
    if (immediate && !opts?.cut) isAnew = true;
    if (immediate) {
      if (opts && opts.cut && (radius !== r || target[0] !== c[0] || target[1] !== c[1] || target[2] !== c[2])) viewSet = true;
      target = c.slice();
      radius = r;
    } else if (r > radius * 1.65 && !isAnim()) {
      radius = Math.max(radius, r * 0.85);
    }
    if (!opts || !opts.defer) request();
  };
  /**
   * The eye as it stands now, for a picture laid over this one and seen through the same camera (unfoldview.js):
   * the view (S.q), what it looks at and how wide (the frame as eased so far), the zoom, the angle of view and the
   * room left round the frame. dist = radius * fit * margin / sin(fov / 2) / zoom, fit = max(1, height / width).
   * jumps: another number than before says that the view was set, and not turned.
   */
  S.camera = () => ({ q: turner.q.slice(), target: target.slice(), radius, zoom: zoom * sizeLeft(), fov: FOV, margin: 1.02, openAspect: (openW > 2 ? openW : rectW) / Math.max(1, rectH), shiftX, jumps, place: asideAt(aside, zoom).map((v, i) => place[i] + v + (i * keyRoom.down * placeShare()) / placeUnit(...paneEnds())) });
  S.resetView = () => { idleSurface(); S.view = home; request(); };
  /** Is the eye at home, or on its way there by itself: no hand has turned the figure, brought it nearer or put it aside? (An address says no eye then: page-url.js) */
  S.isHome = () => (!!run?.goes || (!run && !wheeling && qangle(turner.q, viewOf(home.az, home.el)) < AT_HOME && Math.abs(rolled) < AT_HOME)) && zoom === home.zoom && !place[0] && !place[1] && !asideAt(aside, zoom).some(Boolean);
  /**
   * The eye's home for the print that the figure wears is `eye`, { az, el } (ink-side.js), or the usual one (null). An eye that no hand has moved goes there: at once with a figure that comes into sight now, and round the one that is in
   * sight (soft) in HOMING_MS.
   */
  Object.defineProperty(S, 'home', { enumerable: false, get: () => home });
  S.homeAt = (eye, soft = false) => {
    const goes = S.isHome(); home = eye ? { ...EYE0, ...eye } : EYE0;
    const there = viewOf(home.az, home.el);
    if (!goes || qangle(turner.q, there) < AT_HOME) return;
    if (soft && !calm) run = { goes: turner.q, by: qmul(there, qconj(turner.q)), part: 0, prev: 0 }; else { S.view = home; homed = true; }
    request();
  };
  /** That way is cut short by what is no hand on the figure, the tab or another surface: the eye is there. (It stood half way round for good, a hand's as it seemed) */
  function endHoming() { if (run?.goes) { turner.set(viewOf(home.az, home.el)); run = null; viewSet = homed = true; jumps++; } }
  /** Has the eye gone so in this picture, by itself? Then no hand has turned the figure, and the page's record is not to say that one did (page-stage.js). */
  S.turnsItself = () => itself;
  S.zoomBy = (factor) => {
    if (!Number.isFinite(factor) || !(factor > 0) || screenFixed()) return;
    wRemZm += Math.log(factor); letsGo();                                    // (a key is at no place of it, and brings it nearer about its middle)
    if (!run?.goes) run = null;
    kick();
  };
  S.stop = () => {
    isAnew = true;
    if (meshSnapTimer) { clearTimeout(meshSnapTimer); meshSnapTimer = 0; }
    if (meshBuiltCoarse) meshDirty = true;
    wantTick = false;
    dirty = false;
    endHoming(); run = null; nearer.clear(); hold.drop();
    wStop();
    pts.clear(); placeHand.letGo(); roundHand.drop();
    trail = [];
    gest.reset();
    target = goal.c.slice();
    radius = goal.r;
    smeared = false;
    coarse = false;
    before = null;
    last = ref = null;
    probe = null;
    idleSurface();
  };

  // ---- picking: the end or visible feature label under a tap
  S.pick = (x, y, opts = null) => {
    if (!S.pose || !cam) return null;
    ensureSize();
    const labelBoxes = names.boxes(getRect);
    return pickFeature(x, y, { pose: S.pose.named || S.pose, cam, rectW, rectH, fov: FOV, tubeLines: S.tubeLines, project, labelBoxes, met: meets, aside: fig.aside, touch: !!(opts && opts.touch) });
  };

  // ---- turning: drag, two fingers on a trackpad (sliding, and in Safari turning), pinch, a finger on the glass
  // A finger or pencil on a touch screen turns the figure as two fingers sliding on a trackpad do. What it asks for
  // goes into the same store (wRem...) and is played out by the same filter (stepWheel), and when it lets go while it
  // moves the figure runs on and slows down, as a swipe on a trackpad does with the system's momentum. A mouse drags
  // strictly 1:1 while held down, and when let go while moving continues with the same inertia (RUN_TAU = 500 ms).
  // Two fingers on the glass pinch to zoom and turn to turn, as on Safari's trackpad
  // (figure-hold.js, createTwist: two fingers that pinch turn a little without meaning to).
  // Every one of them turns the figure through the turner (turn.js): a move of the hand to the right or down takes
  // the front of the figure that way, about the axis of the screen across the move, with no wall anywhere; a twist
  // of two fingers turns the picture as the fingers turn.
  // The run: the pointer's mean speed over its last 90 ms, by the share release.js gives of it: all where the hand
  // let go as it moved at one speed, less where it was slowing down, less the longer it had stood before it let go
  // (his note of Sun 6 Dec 2026, 13:03: "it basically stops and then starts going again"; until then the mean
  // speed, whole, after any rest under 70 ms). None where that is slower than SPIN_MIN px a ms; SPIN_MAX at most. It
  // falls to 1/e in RUN_TAU ms: 0.998 a millisecond, the rate of a scroll on the iPad. A
  // pointer that comes down stops the figure where it is, and that touch/click chooses nothing, unless the figure was
  // all but at rest (slower than CATCH_SPEED px a ms, with less than CATCH_LEFT px of its way still to be played out):
  // a tap/click on a figure that looks still chooses normally. None where motion is to be reduced.
  const pts = new Map();
  const TURN = SPIN_TURN, PINCH_SLACK_TWIST = 0.08;
  const stepTail = (speed, dt, tau, key) => stepCoastingTail(run, speed, dt, tau, key, RUN_END);
  const calm = calmMotion();
  // (homed: the eye has been put home by itself since the last picture;  itself: S.turnsItself)
  let homed = false, itself = false;
  let moved = 0, crossed = false, lastDeadPt = null, pinch0 = 0, downAt = null, run = null, trail = [], caught = false, pinchD = 0, twist = createTwist(), pinchGone = 0, pinchOn = false, many = false, twin = null, twinGo = null;
  // (hands: what the two fingers that are down have hold of, figure-hold.js, createPair;  gripped: have a finger and a pencil been asked)
  let hands = null, gripped = false;
  const pairNow = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) }; };
  const handsAt = (now) => createPair(now, { holds: (x, y) => hold.take(...inPane(x, y)), comes(x, y) { wRemAt = [x, y]; wLeadAt = [0, 0]; }, letsGo: () => hold.drop() });
  let madeX = 0, madeY = 0;                                                    // (how far a mouse or a pen has turned the figure since the last frame, px)
  stopMotion = () => { run = null; twinGo = null; nearer.clear(); hold.drop(); wStop(); placeHand.drop(); roundHand.drop(); if (onIdle) onIdle(); };
  // (two taps on one place, as over the Pattern: pattern-gestures.js, tap. takesBack: undoes what the first of them has chosen)
  const taps = createTaps();
  let takesBack = null;
  // Alt with a press, or a third finger beside two, takes the whole figure along in its pane, and the eye stays as it is (place-hand.js, as over the Pattern).
  const placeHand = createPlaceHand();
  let placePrev = 0;
  function takesPlace(ev) {
    if (!placeHand.held()) {
      if (screenFixed() || !(asksForPlace(ev) || (ev.pointerType === 'touch' && [...pts.values()].filter((p) => p.soft).length === 2))) return false;
      if ((run || wheeling) && !pts.size) { run = null; wStop(); idleSurface(); }
      rectDirty = true; twin = null; twinGo = null; trail = []; roundHand.drop();
      for (const [pointerId, { x, y }] of pts) placeHand.take({ pointerId, clientX: x, clientY: y, pointerType: 'touch' });
      pts.clear();
    }
    placeHand.take(ev);
    request();
    return true;
  }
  /** One frame of its way: as far as leaves some of it in sight. */
  function stepPlace(now, dtOverrideMs = NaN) {
    if (screenFixed()) placeHand.drop();                                       // (what lies flat is the Pattern, which has a hand of its own: page-open-hand.js)
    if (!placeHand.moving()) { placePrev = 0; return false; }
    const at = Number.isFinite(now) ? now : performance.now(), dt = clock.step(at, placePrev, dtOverrideMs);
    placePrev = at;
    return placeHand.play(dt, (...by) => {
      // (a printed figure that opens shows only a part of its place. With less than a quarter of it to be seen it stays behind the hand: closed again it would stand far out)
      const was = placedBy(), share = placeShare(), unit = placeUnit(...paneEnds()) * share, goes = by.map((v) => v * Math.min(1, 4 * share)), aids = asideAt(aside, zoom);
      S.putAt(...was.map((v, i) => (v + goes[i]) / unit - aids[i]));
      const now = placedBy();
      S.putAt(...now.map((v, i) => v / unit - aids[i]));
      return by.map((v, i) => v + now[i] - was[i] - goes[i]);
    });
  }
  // Shift or Cmd with a press turns the figure in its picture, about its own middle, as it does the Pattern, and it comes to rest where it stands upright (turn-hand.js). It stays as the hand leaves it. The eye's other two turns are as they were.
  const roundHand = createTurnHand();
  let roundPrev = 0;
  /** A hand turns the figure's picture by g about the line of sight, radians anticlockwise. */
  function rolls(g) {
    if (!g || !opensNow()) { turner.roll(g); return; }
    rollTo(wrapTurn(rolled + g));
    rolledAt = { by: rolled, t: torusUnfold.t };
  }
  /** How far the picture is turned from how the figure stands upright there, radians anticlockwise; of more than one the first is heard before the next. Once it has begun to turn to the eye on its way open that is as its tile will lie. Else it is by its own up, and where the eye has
   *  it as at home it is first of all as it stands there: some homes are beside it or behind it (S.homeAt), and there it leans. */
  function leansNow() {
    const f = opensNow() && printFrame(torusUnfold, rectW, rectH, openW), { az, el, roll } = azElRollOf(turner.q);
    if (f?.align > 0) return [leansAsTile(f, { q: turner.q, rolled })];
    return [...(Math.hypot(wrapTurn(az - home.az) * Math.cos(el), el - home.el) < NEAR_HOME ? [roll] : []), leansIn(S.pose, turner.q)];
  }
  function takesRound(ev) {
    getRect();
    const { x, y, r } = placeInPane();
    roundHand.take(ev, [ev.clientX, ev.clientY], [x, y], r, () => figureTurns(leansNow()));
  }
  /** One frame of its way. */
  function stepRound(now, dtOverrideMs = NaN) {
    if (!roundHand.moving()) { roundPrev = 0; return false; }
    const at = Number.isFinite(now) ? now : performance.now(), dt = clock.step(at, roundPrev, dtOverrideMs);
    roundPrev = at;
    rolls(roundHand.play(dt));
    return roundHand.moving();
  }
  canvas.addEventListener('pointerdown', (ev) => {
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* a pointer a test made up: the drag works without */ }
    if (takesPlace(ev)) return;
    const soft = ev.pointerType === 'touch', busy = !!run || (wheeling && !nearer.isOn());
    const runSpeed = run ? (run.turn ? Math.max(Math.abs(run.w) * run.r, Math.abs(run.z) * run.r) : Math.hypot(run.vx, run.vy)) : 0;
    const fast = runSpeed > CATCH_SPEED || (Math.abs(wRemH) + Math.abs(wRemV) + Math.abs(wLeadH) + Math.abs(wLeadV)) / TURN > CATCH_LEFT || Math.abs(wRemRo) + Math.abs(wLeadRo) > 0.05 || Math.abs(wRemZm) + Math.abs(wLeadZm) > 0.05;
    // (it stops where it is. But under a finger that turns it one more finger does not stop it: what it has still to go of that one's way comes with the next pictures. Until Wed 30 Dec 2026 it stood dead in the next picture, two steps short of the finger)
    if (busy && !pts.size) { run = null; wStop(); idleSurface(); request(); }
    // (turns: with Shift or Cmd held, from the press to its end, whatever the key does meanwhile)
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, soft, pen: ev.pointerType === 'pen', x0: ev.clientX, y0: ev.clientY, since: stampOf(ev), turns: !pts.size && asksForTurn(ev) });
    roundHand.drop();
    // (a hand that comes down begins its stroke anew: turn.js)
    if (pts.size === 1) { moved = 0; crossed = false; caught = busy && fast; many = false; twin = null; twinGo = null; rectDirty = true; turner.rest(); const t = performance.now(), s = stampOf(ev); downAt = { x: ev.clientX, y: ev.clientY, t }; lastDeadPt = { x: ev.clientX, y: ev.clientY, t, s }; trail = [lastDeadPt]; if (pts.get(ev.pointerId).turns && !screenFixed()) takesRound(ev); }
    if (pts.size === 2) {
      many = true;
      for (const p of pts.values()) p.turns = false;
      const ids = [...pts.keys()], a = pts.get(ids[0]), b = pts.get(ids[1]);
      const down = pairNow(); pinchD = down.d; pinch0 = pinchD / zoom; hands = handsAt(down); gripped = false;
      twist = createTwist(); pinchGone = 0; pinchOn = false; trail = []; twinGo = null;
      if (a.soft && b.soft) {
        hold.looks(...inPane(down.x, down.y));
        twin = { ids, tracker: createTwinTracker() };
        twin.tracker.mark(a.x, a.y, b.x, b.y, performance.now());
      } else {
        twin = null;
      }
    }
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (placeHand.has(ev)) { placeHand.goes(ev); request(); return; }
    const p = pts.get(ev.pointerId);
    if (!p) { hold.points(); return; }
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    p.x = ev.clientX; p.y = ev.clientY;
    if (pts.size === 1) {
      // (a pen's way is how far it is from where it came down: its tip trembles, and a tap of it is a tap. pattern-gestures.js)
      if (p.pen) moved = Math.max(moved, Math.abs(p.x - p.x0) + Math.abs(p.y - p.y0)); else moved += Math.abs(dx) + Math.abs(dy);
      if (moved <= 5) {
        lastDeadPt = { x: p.x, y: p.y, t: performance.now(), s: stampOf(ev) };
        return;
      }
      if (screenFixed()) { crossed = false; lastDeadPt = null; trail = []; return; }
      // (it turns under the hand, and holds no other place. But of two that let go in a flick one is down for a moment longer, and goes on as it lifts: what they had between them is held for the run that comes. Else a flick of a twist ran on about the
      //  figure's middle, and one that pinched as well threw it a pane's width away)
      if (!twinGo || performance.now() - twinGo.at >= TWIN_LIFT) hold.drop();
      // (one that came down on what lay open, and the thumb has folded that up again under it, takes hold of the figure here: page-open-hand.js has the same for the other way round)
      if (p.turns) { if (!roundHand.has(ev)) takesRound(ev); roundHand.goes([p.x, p.y]); request(); return; }
      if (!crossed) {
        crossed = true;
        trail = lastDeadPt ? [lastDeadPt] : [];
      }
      const t = performance.now();
      trail.push({ x: p.x, y: p.y, t, s: stampOf(ev) });
      trimTrail(trail, t, 120);
      if (p.soft) {
        wRemH += dx * TURN; wRemV += dy * TURN; kick();
      } else {
        turner.turn(dx * TURN, dy * TURN, t); madeX += dx; madeY += dy; request();
      }
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      moved = 99;
      if (screenFixed()) { pinchD = d; pinch0 = d / zoom; twist.anew(); return; }
      if (a.soft && b.soft) {
        // (what they hold goes with the place between them, a half of the way of each)
        const goes = hands.goes();
        if (goes && hold.isOn()) wRemAt = [wRemAt[0] + dx / 2, wRemAt[1] + dy / 2];
        wRemRo -= twist.goes({ d, a: Math.atan2(b.y - a.y, b.x - a.x) });  // (clockwise on the screen: the picture turns clockwise)
        if (d > 1 && pinchD > 1) {
          const dZm = Math.log(d / pinchD);
          if (pinchOn) {
            wRemZm += dZm;
          } else {
            pinchGone += dZm;
            const thr = twist.isOn() ? PINCH_SLACK_TWIST : PINCH_SLACK;
            if (Math.abs(pinchGone) > thr) {
              pinchOn = true;
              wRemZm += pinchGone;
              pinchGone = 0;
            }
          }
        }
        pinchD = d;
        if (twin && twin.ids.includes(ev.pointerId)) {
          const pa = pts.get(twin.ids[0]), pb = pts.get(twin.ids[1]);
          if (pa && pb) twin.tracker.mark(pa.x, pa.y, pb.x, pb.y, performance.now(), ev.pointerId);
        }
        if (!goes) hands.moves(ev.pointerId, pairNow(), { begun: pinchOn || twist.isOn(), turns: twist.isOn() });
        kick();
      } else {
        // (a finger and a pencil, or a mouse: at once, as those go. They hold what is between them, too)
        if (!gripped) { const { x, y } = pairNow(); gripped = true; hold.take(...inPane(x - dx / 2, y - dy / 2)); }
        hold.goes(dx / 2, dy / 2);
        zoomTo(d / pinch0); request();
      }
    }
  });
  /**
   * A pointer lets go while it moves: the figure runs on. True if it does. `up`: the letting go's own time.
   * All the times here are the events' own (`s`), not the times the page came to hear of them.
   */
  const fling = (direct = false, up = NaN, isPen = false) => {
    if (calm) return false;
    const fv = flingVelocity(trail, up, { isPen });
    if (!fv) return false;
    // (what a mouse or a pen has done in this very frame, as it let go, is so much of it that the run has not: the last step of the one and the first of the other were 14.6 degrees where the hand went 7.3)
    run = { vx: fv.vx, vy: fv.vy, prev: 0, direct, spent: direct ? (madeX * fv.vx + madeY * fv.vy) / (fv.vx * fv.vx + fv.vy * fv.vy) : 0 };
    if (direct) request();
    else kick();
    return true;
  };
  /** Two fingers let go, on the glass or on a trackpad: spin/pinch inertia matching Pattern's ball (n-1214-091547), handed off smoothly from the smoother. */
  const runPair = ({ w, z, r }) => {
    if (w) { wRemRo = 0; wLeadRo = 0; }
    if (z) { wRemZm = 0; wLeadZm = 0; }
    if (!wRemH && !wRemV && !wRemRo && !wRemZm && !wLeadH && !wLeadV && !wLeadRo && !wLeadZm && !wayLeft()) { wheeling = nearer.isOn(); wPrev = 0; }
    const reach = Math.max(GEST_R, 0.5 * Math.hypot(rectW || 400, rectH || 400));
    run = { vx: 0, vy: 0, prev: 0, turn: true, w, z, r, reach };
    request();
  };
  /** One frame of a run (now: the frame's time, ms; dtOverrideMs: paced nominal step): direct inertia updates S.view without filter startup lag. */
  function stepRun(now, dtOverrideMs = NaN) {
    // (home by itself, with the print that is its reason: where the one before goes from over that by and by, it sets out as that has gone)
    if (!run || (run.goes && kept)) return;
    const t = Number.isFinite(now) ? now : performance.now();
    let dt = clock.ofRun(run, t, dtOverrideMs);
    if (run.spent > 0) { dt = Math.max(0, dt - run.spent); run.spent = 0; if (!dt) return; }
    if (run.goes) {
      const { goes, by } = run, x = (run.part = Math.min(1, run.part + dt / HOMING_MS));
      turner.set(qmul(qpow(by, x * x * (3 - 2 * x)), goes)); itself = true;
      if (x === 1) run = null;
      return;
    }
    if (run.turn) {
      if (run.w) {
        const spin = stepTail(Math.abs(run.w) * run.reach, dt, RUN_TAU, 'spinTail');
        rolls(-run.w * spin.far);
        run.w *= spin.k;
      }
      if (run.z) {
        const zm = stepTail(Math.abs(run.z) * run.reach, dt, ZOOM_RUN_TAU, 'zoomTail');
        const was = zoom;
        if (!screenFixed()) zoomTo(zoom * Math.exp(run.z * zm.far));
        run.z = zoom === was ? 0 : run.z * zm.k;
      }
      if (!run.w && !run.z) run = null;
      return;
    }
    const k = Math.exp(-dt / RUN_TAU), far = RUN_TAU * (1 - k), h = run.vx * far * TURN, v = run.vy * far * TURN;
    // (a mouse's or a pencil's run turns the figure at once, as its drag did: there is no smoother to start up.
    // There is no pole to run against any more: it runs on round the figure until it has slowed down.)
    if (run.direct) turner.turn(h, v, t);
    else { wRemH += h; wRemV += v; if (!wheeling) { wheeling = true; wPrev = 0; } }
    run.vx *= k; run.vy *= k;
    if (Math.hypot(run.vx, run.vy) < RUN_END) run = null;
  }
  /** The direction to the eye once the figure has run on from the hand that let it go, and all that a hand has asked of it is played out; or once it has come round by itself. (As along one line from here. After a stroke that was bent it ends a few degrees from there) */
  S.eyeAtRest = () => {
    if (run?.goes) return axesOf(viewOf(home.az, home.el)).e;
    let h = wRemH + wLeadH, v = wRemV + wLeadV;
    if (run && !run.turn) { const far = RUN_TAU * TURN * Math.max(0, 1 - RUN_END / Math.hypot(run.vx, run.vy)); h += far * run.vx; v += far * run.vy; }
    return axesOf(qmul(swing(h, v), turner.q)).e;
  };
  /** The pointer p has come up where it went down. The second time on one place is no tap of its own: the figure comes nearer there, and what the first tap has chosen, or let go of, is as it was. */
  function tap(ev, p) {
    const { left, top } = getRect(), x = ev.clientX - left, y = ev.clientY - top, isMain = !(ev.pointerType === 'mouse' && (ev.button > 0 || ev.ctrlKey)), back = takesBack;
    takesBack = null;
    // (what lies flat is the Pattern, and so are the taps on it)
    if (isMain && !screenFixed() && cam && taps.isSecond({ type: ev.pointerType, x: ev.clientX, y: ev.clientY, at: stampOf(ev), held: stampOf(ev) - p.since })) {
      back?.();
      tapFrom = zoom;
      hold.take(x, y, { always: true, tapped: ev.pointerType !== 'mouse' });
      nearer.add();
      kick();
      return;
    }
    if (!caught) takesBack = onTap(S.pick(x, y, { touch: !!(p.soft || p.pen) })) ?? null;
  }
  const up = (ev) => {
    if (placeHand.has(ev)) { placeHand.lifts(ev); request(); return; }
    const p = pts.get(ev.pointerId);
    if (p && twin && twin.ids.includes(ev.pointerId)) {
      const lifts = ev.type === 'pointerup';
      twin.tracker.finish();
      const tv = lifts && !calm
        ? twinReleaseVelocities(twin.tracker.trail, { now: performance.now(), allowSpin: twist.isOn(), allowZoom: pinchOn })
        : null;
      twinGo = tv ? { at: performance.now(), w: tv.w, z: tv.z, r: tv.r } : null;
      twin = null;
    }
    pts.delete(ev.pointerId);
    if (!p) return;
    // (of two fingers one is left: it turns on from where it is, and its speed is measured from here. It was measured from where the other had come down, and a slip of a px at the lift threw the figure by 30 degrees.
    // Of three two are left: they pinch on from where they are)
    if (pts.size === 1) { trail = []; crossed = false; lastDeadPt = null; return; }
    if (pts.size === 2) { const left = pairNow(); hands = handsAt(left); pinchD = left.d; pinch0 = pinchD / zoom; twist.anew(); return; }
    if (pts.size !== 0) return;
    const pair = twinGo; twinGo = null;
    const pairRun = !!(many && pair && performance.now() - pair.at < TWIN_LIFT);
    if (many || moved > 5 || ev.type !== 'pointerup') taps.forget();
    if (many) {
      if (ev.type === 'pointerup' && p.soft && pairRun && (pair.w || pair.z)) {
        runPair(pair);
      } else if (ev.type === 'pointerup' && !pairRun && moved > 5) {
        fling(!p.soft, stampOf(ev), !!p.pen);
      }
      hold.lifts();
      return;
    }
    if (roundHand.has(ev)) { roundHand.lifts(); request(); }
    if (moved <= 5) { if (downAt && ev.type === 'pointerup') tap(ev, p); }
    else if (ev.type === 'pointerup') fling(!p.soft, stampOf(ev), !!p.pen);
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  const asked = createWheelReader({ zoomKey: isWheelZoomKey, shifted: 'turn' });
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    // (a mouse's wheel zooms with no key held, as on the pattern since his note of Mon 7 Dec 2026, 10:14; two fingers
    //  on a trackpad turn the figure as before)
    asked.read(ev, Number.isFinite(ev.timeStamp) ? ev.timeStamp : performance.now());
    const { does } = asked, unit = wheelUnit(ev);
    const dx = Math.max(-1600, Math.min(1600, ev.deltaX * unit)), dy = Math.max(-1600, Math.min(1600, ev.deltaY * unit));
    // (a zoom beside the eye's own way home leaves it that)
    if (!run?.goes || !/^(zoom|none)$/.test(does)) run = null;
    if (does === 'none' || screenFixed()) return;
    if (does === 'zoom') {
      // (round a place of it that a hand holds an eye on its way home would swing the figure aside, and so would a finger, or a button, that turns it meanwhile.  isBeside: the pointer is over the bar or a card: page-ui-input.js)
      if (run || pts.size || ev.isBeside) letsGo(); else hold.grip(...inPane(ev.clientX, ev.clientY));
      wRemZm += asked.mouse ? wheelZoom(ev) : asked.pinched(ev, dy) ? -dy * 0.012 : Math.max(-0.28, Math.min(0.28, -dy * 0.0025));
    } else if (does === 'turn') {
      // (with Shift, as over the Pattern: about the place under the cursor, as two fingers that twist have it. Not while a finger or a button has the figure)
      if (pts.size) return;
      hold.grip(...inPane(ev.clientX, ev.clientY));
      wRemRo += asked.kind === 'mouse' ? wheelTurn(ev) : slideTurn(ev);
    } else {
      letsGo();                                                              // (two fingers that slide on a trackpad turn it, as one on the glass does)
      wRemH -= dx * 0.0045;
      wRemV -= dy * 0.0045;
    }
    kick();
  }, { passive: false });
  // Safari tells of a trackpad's pinch, and of two fingers turning on it (a twist), in gesture events of its own;
  // Chrome and Firefox send a pinch as a wheel with ctrl (above) and are told nothing of a twist. His note, Wed 2 Dec
  // 2026: "add a two-finger rotation. I should be able to use two fingers on my trackpad to rotate the 3D diagram".
  // Two fingers sliding turned it already (the wheel, above). Here a twist turns it too: the picture turns as the
  // fingers turn, about the line of sight, by the angle they turn. (Until 3 Dec 2026 a twist turned the figure about
  // its upright axis, the only turn of that kind a view with a fixed up could make; a slide cannot make this one, so
  // with it the hand can reach every view.) And a pinch zooms the figure, where in Safari it used to zoom the whole page.
  // What the events tell is release.js createGestureTracker's to read. Both go through the wheel's smoother, a frame at
  // a time. Two fingers on a touch screen are pointers (above); their gesture events are let go.
  // A pinch and a twist made together both move the figure, each from its first event on. His note of Tue 8 Dec 2026,
  // 14:28, in Safari on the Mac: "I can rotate with fingers and I can zoom out, but there is no simultaneous zoom and
  // rotation, so it should handle the same way as, uh, is done on the iPad". From Fri 4 Dec to then each of the two
  // was held back while the other was on, until it had gone 7 degrees or 8 % by itself. A trackpad needs no such
  // slack from the page: macOS sends a pinch or a twist only once it has made out that the fingers are making one.
  // Held back twice, the one that came second seldom came at all. (Fingers on the glass are pointers, above, and
  // keep the slack the page gives them: there nobody else tells a pinch from a twist.)
  const gest = createGestureTracker();
  canvas.addEventListener('gesturestart', (ev) => {
    ev.preventDefault();
    if (gest.runs <= 0 && run) { run = null; if (onIdle) onIdle(); request(); }
    gest.start();
  }, { passive: false });
  canvas.addEventListener('gesturechange', (ev) => {
    ev.preventDefault();
    // (a finger that turns the figure while another one rests on a key or a card is a pointer too: until Thu 31 Dec 2026 an iPad made the figure larger and smaller under it, as the two went apart and nearer)
    if (pts.size >= 2 || placeHand.on() || [...pts.values()].some((p) => p.soft)) return;
    if (!gest.read(ev)) return;
    const { dZm, dRo } = gest;
    if ((!dZm && !dRo) || screenFixed()) return;
    const t = performance.now(), s = stampOf(ev);
    if (pts.size || ev.isBeside) letsGo(); else hold.grip(...inPane(ev.clientX, ev.clientY));
    if (dZm) { gest.zoomed(dZm, t, s); wRemZm += dZm; }
    if (dRo) { gest.turned(dRo, t, s); wRemRo -= dRo; }
    run = null;
    kick();
  }, { passive: false });
  canvas.addEventListener('gestureend', (ev) => {
    ev.preventDefault();
    gest.end();
    if (gest.runs > 0) return;
    const gv = !calm && pts.size < 2 ? gest.release(stampOf(ev)) : null;
    gest.reset();
    if (gv) runPair(gv);
  }, { passive: false });
  // (a run whose end never came here is not waited for: the pointer gone from the figure, or the window from the front, ends it)
  canvas.addEventListener('pointerleave', gest.reset);
  if (typeof window !== 'undefined') window.addEventListener('blur', gest.reset);
  canvas.addEventListener('keydown', (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    // (as before: Left and Right turn the figure as a hand moving that way does; Up and Down move the eye up and
    // down, so the figure's front goes the other way. A key's step is a jump, and is drawn sharp.
    // Where the page has the plain Left and Right for something of its own, they turn the figure with Shift only.)
    if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !ev.shiftKey && sideKeysShift()) return;
    if (screenFixed()) return;
    const step = 0.09, t = performance.now();
    if (run?.goes && /^Arrow/.test(ev.key)) run = null;
    if (ev.key === 'ArrowLeft') turner.turn(-step, 0, t); else if (ev.key === 'ArrowRight') turner.turn(step, 0, t); else if (ev.key === 'ArrowUp') turner.turn(0, step, t); else if (ev.key === 'ArrowDown') turner.turn(0, -step, t);
    else if (ev.key === '+' || ev.key === '=') zoomTo(zoom * 1.12); else if (ev.key === '-' || ev.key === '_') zoomTo(zoom / 1.12); else if (ev.key === '0' || ev.key === 'Home') S.view = home; else return;
    viewSet = true; jumps++; letsGo();
    ev.preventDefault(); ev.stopPropagation(); request();
  });
  // One thing made, one program begun, or, once none is being linked, one finished; behind it a fence, which is looked at, and not
  // waited for, before the next, as every other canvas's is (first-draw.js: the card has one thread for them all). (WebKit hands a fence
  // over only when its card's process has come to it: there the page stands for as long as a first draw takes, 150 to 220 ms for the
  // print's on a Mac that never saw it, and hardly at all for the rest.)
  // The programs are begun as soon as nothing is left to ask, those of the surface at hand first, and are linked beside the rest.
  // (torus: it is one, and may wear a rule. The canvas keeps the size it has: the one it stands at while the Pattern alone is up is
  // another than the figure's.)
  // (free: nobody would see that the card is held for longer than a picture, or a hand is about to ask for it. Else a card that links in its line is given only what is short, and what it has made before: on
  // his Pixel 10 the print's program stood there for 0.40 to 0.67 s, a third of a second after the Jets' first picture, at the first visit after each release of 24 to 26 Dec 2026; and of the first draws, which hold
  // every card, only those are made that this one has made on an earlier visit, in the turns between the pictures of a print that never rests)
  const inTurn = (work) => {
    if (glFailed) return false;
    // (nor while the context is lost: what is drawn then is made of nothing, and was taken for made when it came back)
    if (!life || cardIsBusy()) return true;
    return work();
  };
  const behindIt = (more) => { if (more) turnsOf(gl).sent(); return more; }, progsOf = (torus) => (torus ? [skinProg, plainProgs, printProg] : [printProg, plainProgs]);
  /**
   * One is finished, and as many after it as another millisecond has room for. The first question waits for all that the card's process has before it, under the Jets a picture's work, and the next ones find it free.
   * With one a turn, as until Mon 28 Dec 2026, a visit stood so for each of them, and each program that the stage came to have put the first draws of all off by 0.05 s.
   */
  const finishSome = (torus) => {
    const one = () => progsOf(torus).some((p) => p.finish());
    if (!one()) return false;
    for (const from = performance.now(); performance.now() - from < 1 && one(););
    return true;
  };
  // (what is asked of the card as the stage is made, five targets among it, is asked as a picture begins, and not behind one: card-line.js)
  const askNext = () => { if (life && !glFailed) behindIt(step(asks)); }, askEarly = () => { theLine.early(askNext); return true; };
  S.warm = (torus = false, free = true) => inTurn(() => (asks.length > 0 && askEarly()) || behindIt(progsOf(torus).some((p) => p.begin(free)) || step(meshes)
    || progsOf(torus).some((p) => p.linking()) || finishSome(torus)) || (theLinks.isFull() && progsOf(torus).some((p) => !p.isBegun())));     // (the hands of the card are full of others': it comes again as soon)
  /** The page opens on the figure: all of it is asked before the card is given anything. Its first picture stood for the answers, behind the first draws of the forty programs of the pane beside it: 0.19 s on a phone's card (Wed 30 Dec 2026). */
  S.askAhead = () => theLine.early(() => { while (life && !glFailed && step(asks)); });
  S.isHeld = (torus = false) => !glFailed && !!life && (asks.length > 0 || progsOf(torus).some((p) => !p.isBegun()));
  S.isComing = (torus = false) => !glFailed && !!life && (asks.length > 0 || progsOf(torus).some((p) => !p.isThere()));
  // (none is made where the browser cannot say when a program is linked, for then none is taken before a figure is to be seen; nor while the figure does not stand as it was drawn last)
  S.firstDraw = (torus = false, free = true) => inTurn(() => {
    if (!ball || (S.pose && !settled())) return false;
    const turns = turnsOf(gl), isMet = ({ key }) => turns.isMet(key), i = !free ? firsts.findIndex(isMet) : torus ? firsts.length - 1 : 0;
    if (!firsts[i]) return false;
    if (!mayDrawFirst(isMet(firsts[i]))) return true;
    const [one] = firsts.splice(i, 1);
    one.make();
    if (isMet(one)) { gl.flush?.(); turns.noted(one.key); } else turns.sent(one.key);
    return true;
  });
  S.hasFirstDraws = () => !!ball && firsts.length > 0;
  S.near = (torus = false) => { if (ensureGl()) for (const p of progsOf(torus).slice(0, 2)) p.want(); };
  // The browser takes a page's context away when the card is reset or short of memory, an iPad's also while the page is put away. It gives one back only
  // where it is asked to (rooms.js), and empty: all of the above is made again, and the figure drawn as soon as its programs are there. Until Thu 24 Dec
  // 2026 nobody asked, and the Surface stayed blank until the page was loaded anew.
  function contextLost() {
    life = null;
    gpuFence?.onContextLost();
  }
  function contextBack() {
    life = {};
    glFailed = false; S.ok = true;               // (a card that is reset says of a program that it did not link, before the page is told of the loss)
    gpuFence?.reinit(gl);
    ball = patch = bead = printPass = railPass = skinPatch = laidBody = lastPicture = edgeShutter = globeShutter = edged = kept = moves = null;
    asks = toAsk(); meshes = toMesh(); firsts = toDraw(); ways.clear();
    pvbCap = prevPvbCap = pibCap = prevTopo = 0;
    meshDirty = tileDirty = viewSet = warm = true;
    for (const fn of anew) fn();
    request();
  }
  // (it is told between the layout and the painting of one frame, and the stage draws in the next: where Unfold puts the scissors away, or a phone is turned, one picture stood drawn out)
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { sizeDirty = true; rectDirty = true; standAsDrawn(true); request(); }).observe(canvas);
  return S;
}
