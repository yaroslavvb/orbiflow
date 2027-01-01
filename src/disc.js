// disc.js — the pattern pane: the chainmail in the Poincare disc (or, for 2222, in the plane), on a 2D canvas.
//
//   const D = createDisc(canvas, { onTap(point), onPan(from, to, batch, anew), onPanEnd(), onMotion() });
//   D.wheel(ev)  D.pointer(ev)  D.step(now)   a drag, a swipe, a fling: taken in, then made a frame at a time
//                                             (onMotion says that there is something to make: ask for a frame)
//   D.draw({ kind, scene, collar, weave, levelGap, colors, sel: { cones: Set(f), cuts: Set(c) }, preview, names, ink, dark })
//   D.radius()   the distance from the centre out to which a scene is wanted
//   D.toPoint(x, y)  the picture's point under a css pixel (null outside the disc)
//
// The disc: a point p of the hyperboloid is drawn at its Poincare point; the plane (2222): model units scaled.
// Collars are drawn tier by tier (the last cone point lowest), each a dark-edged ribbon as wide as the pattern is
// large there. `collar` holds, for every feature, its rim (the chainmail) or the strands of another print (prints.js:
// ribbons, lines, filled shapes); `weave`, bands along lines, lies under them. (Until Wed 2 Dec 2026 the cuts could
// be drawn as dark belts on top, a tick box: he asked for it to go.)

import { apply, mdot, mul } from './hyp.js';
import { chartGeom, scaleAt as chartScaleAt, project, unproject, unprojectNearRim, viewRadius, cornerRadius, sightOf, normChart, isRadialChart } from './chart.js';
import { SPHERE_CHARTS, normSphereChart, openingZ, sphereChartGeom, projectSphere, unprojectSphere, sphereScaleAt, isSheetChart, sheetScreen } from './sphere-chart.js';
import { EUCLID_CHARTS, FLAT_BALL, EUCLID_RING_COPIES, normEuclidChart, defaultRiemannView, euclidChartGeom, ringRadius, projectEuclid, unprojectEuclid, euclidScaleAt, euclidViewRadius } from './euclid-chart.js';
import { flatFit, BAND } from './euclid-rosette.js';
import { createEuclidDrawer, ringEdges } from './euclid-draw.js';
import { createChainGL } from './chain-gl.js';
import { exposureSpan, ringTravelPx } from './chain-gl-geom.js';
import { psuInv, psuToSO21 } from './vendor/psu.js';
import { echartOf } from './e-chart-motion.js';
import { createDomainGLPass } from './domain-gl.js';
import { SWOLLEN, bakedSwell, canRenderDomainGL, freshModel, pieceOf } from './domain-bake.js';
import { shaderCompile } from './shader-compile.js';
import { cardIsBusy } from './first-draw.js';
import { theLinks } from './card-programs.js';
import { isBackAtHand } from './programs-ahead.js';
import { loop, soon } from './loop.js';
import { MARK_UNIT, beyondInk, isRingOrder, markMost, markRefScale, mirrorInk, plainMarkSize, themeOf } from './marks.js';
import { psuMaxTravel, eMaxTravelPx, eExp, eLog, eMul } from './vendor/motion/motion-60hz.js';
import { attachPatternGestures } from './pattern-gestures.js';
import { IN_SIGHT, keptInSight } from './place-hand.js';
import { intoPane, wentAt, zoomOrSlide } from './exposure.js';
import { setUhpViewport, setUhpCollarForTiles } from './pattern.js';
import { uhpCollarInfo } from './disc-uhp-collar.js';
import { createDrew, blurInfoOf, lodStateOf } from './pane-report.js';
import { createPainters } from './pane-painters.js';
import { ROWS, ask, planPane, planFlat, planPlane, planStrands, planShutter, planOverlay, firstOfPress, linkedForPress } from './plan-pane.js';
import { flag } from './flags.js';
import { setTexParams, sizeCanvas } from './gl-utils.js';
import { createStandIn } from './stand-in.js';
import { nowMs, density } from './browser.js';
import { createFeatureLabelTracker } from './feature-label-jump.js';
import { createSpherePainter } from './disc-paint-sphere.js';
import { createDiscPaint2D, layPlane } from './disc-paint-2d.js';
import { foldedBands, foldsAs } from './canvas-bands.js';
import { createPaneShutter, chartWent } from './pane-shutter.js';
import { nameAhead, hasNamesToCome } from './copy-labels.js';
import { computeMarkStatsFromArgs, featureCount, BAND_MIN, strokeRim, strokeHole, strokeDeepRim, strokeDisc, NONE } from './paint-2d.js';
import { isOutlineOnlyCollar } from './prints.js';
import { filterMarksForOmit, sphereSceneWithout } from './gen-omit.js';
import { isChosenLine } from './scene-by-feature.js';
import { openCanvasBounds, isOpenCenteredView, restingBox } from './open-space.js';
import { cornerFrom } from './chart-common.js';
import { GLOBE_ID, PROJDISC_ID, LAMBERT_ID, RIEMANN_ID } from './chart-ids.js';
import { straightRim, isOfTubes, liesLevel, roundRim, flatSphereDisc, isSphereDiscChart, asBall } from './chart-kinds.js';
import { isStripChart, isStripGeom, lineAside } from './strip-chart.js';
import { holeOfRing, isRingChart, ringHeld, ringKeptIn, ringRest, ringTurn, setRingRound } from './ring-chart.js';
import { goesByLine } from './radial-chart.js';
import { deepInPane, deepViewport } from './hyp-deep-zoom.js';
import { isHalfPlane } from './plan-pattern.js';
import { cusped, funnelled } from './tree.js';

const TAU = 2 * Math.PI, MIDDLE = Object.freeze([0, 0]);

export const PAT_TIER_FACTORS = [1.0, 0.85, 0.74];
export const PAT_MAX_SIDE = 1200;
export const PAT_PX_PER_CSS_MIN = 1.1;
/**
 * The pixels to the CSS pixel that a moving picture painted on a canvas is painted at, by its tier i. Its longer side
 * is PAT_MAX_SIDE at most, and it never falls under PAT_PX_PER_CSS_MIN. (The floor goes before the cap since the
 * picture has the whole of a wide window, his notes of Fri 11 Dec 2026, 16:38 and 18:24: at 1376 CSS px on the iPad
 * and 1705 on the laptop the cap alone would be 0.87 and 0.70. It was 1.30 and 1.50 at the picture's old sizes there.)
 */
export function patDprOf(i, dpr, W, H) {
  const d = Math.max(0.25, dpr || 1);
  const side = Math.max(1, W || 1, H || 1);
  const baseDpr = Math.min(d, Math.max(PAT_MAX_SIDE / side, PAT_PX_PER_CSS_MIN));
  const floorDpr = Math.min(baseDpr, PAT_PX_PER_CSS_MIN);
  const f = PAT_TIER_FACTORS[Math.max(0, Math.min(PAT_TIER_FACTORS.length - 1, i | 0))];
  return Math.max(floorDpr, baseDpr * f);
}

/** Whether a draw has names to write; whether anything of it is chosen (the scissors' points and cuts) or lit (o.mark); whether a cone point it shows has its order told by a ring. */
const hasNames = (o) => !!(o.names && o.names.some(Boolean));
const hasChosen = (o, selC, selK) => selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);
const NOT_CHOSEN = new Set();
/** What stands for a list of which nothing is known but that there is something in it (tellChain). (No line in it is an open edge: only strips have those, and none is folded. With one there the 2D canvas had the Pebbles of a wallpaper for two or three pictures, until the program of the tint beyond such edges was made) */
const SOMETHING = Object.freeze([Object.freeze({})]);
const hasRingOrders = (o, cones) => !!(o.orders && o.orders.some(isRingOrder)) && cones.length > 0;

export function createDisc(canvas, { onTap = () => {}, onPan = () => {}, onPanEnd = () => {}, onMotion = () => {}, onTurn = () => {}, onZoom = () => {}, onPlace = null, turnStops = () => null, levels, isWheelZoomKey = () => false, isPainting = () => false, onPaintStart = () => {}, onPaintMove = () => {}, onPaintEnd = () => {}, asyncCompile = false, onShadersReady = null, onAway = null } = {}) {
  // (how far a ball goes, out and in, is another number for each of its maps, and the page's to say: page-ask.js, patZoomMin)
  const clampPatZoom = (z) => (Number.isFinite(z) && z > 0 ? (D.kind === 'S' ? z : Math.max(0.35, aside || D.kind === 'H' || D.kind === 'E' ? z : Math.min(8.0, z))) : 1);
  let deepState = null;
  // Where a zoom about another place than the middle has brought the picture, and the deep camera, are the Pattern's own. While the disc paints what the Surface wears (torus-print.js, lay) they are put
  // aside, and that picture has its middle in the middle: the figure reads it so, and wore other parts of the pattern than belong there. { off, deep }, or null.
  let aside = null;
  // While a hand's call is under way on the Pattern as another stage shows it (seenAs): x, y, where its middle stands there but for viewOffX and viewOffY; and r, the radius of its disc or its globe at zoom 1, px (0 on the plane, which has its own measure there too).
  let elsewhere = null;
  let logZoom = 0;
  const collarWmax = (poly) => (poly.wmax || 11) * Math.max(1, D.zoom);
  const baseCtx = canvas.getContext('2d');
  let ctx = baseCtx;
  const patPools = PAT_TIER_FACTORS.map(() => {
    const c = document.createElement('canvas');
    return { canvas: c, ctx: c.getContext('2d') };
  });
  let pat2d = patPools[0].canvas;
  let pat2dCtx = patPools[0].ctx;
  let ringFullCanvas = null;
  let ringFullCtx = null;
  let lastRingRest = null;
  /** What the pane drew, kept from draw to draw (src/pane-report.js, DREW): the readers below answer from it. */
  const drew = createDrew();
  let c2RimKey = '';
  canvas.addEventListener('contextrestored', () => { c2RimKey = ''; onAway?.(); });
  // The last picture: its zoom, in logarithm (the number itself ends at 1e299), where the chart's middle stood in it, and what it showed (withZoomStep). And what a hand's zooms have made since: the
  // logarithm of the growth, and how far the middle went with it (setZoomAbout). A zoom that the page sets by itself is not in there: it is a leap.
  // (Past 16 times the chart's middle is far away, and it is how far what stands in the pane's middle has come: zoomedDeep. came: what of that the last picture was drawn with, for whoever asks where its places stood before; passed: it went through 16 times since)
  const noZoom = Object.freeze({ log: 0, x: 0, y: 0 });
  let drawn = { log: NaN, cx: 0, cy: 0, kind: '', chart: '', model: null, deep: false }, zoomed = noZoom, came = null, passed = false;
  // (onAway: its context has gone, or has just come back and holds nothing. The picture is painted on the 2D canvas until its programs are there again)
  canvas.addEventListener('contextrestored', () => { onAway?.(); });            // (and that canvas has come back empty)
  const chainGL = createChainGL(canvas, { asyncCompile, onReady: onShadersReady, onAway, onWanted: asyncCompile ? glSoon : null, isUnderHand: () => D.hasHand() || D.moving() });
  let domainGLPass = null, foldingAsked = false, glTask = null, isTold = false;
  /** The picture that stands on chain-gl's canvas, once more, over what `under` draws there. False where none stands there that could be: a picture painted on the 2D canvas has gone through the shutter onto it. */
  function paintAgain(under) {
    if (loop.isActive() || aside || !(drew.domainOpts || marksOver || chainGL.hasPicture())) return false;
    under();
    D.redrawGL();
    return true;
  }
  let euclidUploadTex = null, euclidUploadGL = null, euclidUploadW = 0, euclidUploadH = 0;
  function uploadEuclidCanvas(gl, srcCanvas) {
    if (!gl || typeof gl.createTexture !== 'function' || !srcCanvas) return null;
    if (euclidUploadGL !== gl) {
      euclidUploadTex = null;
      euclidUploadGL = gl;
      euclidUploadW = 0;
      euclidUploadH = 0;
    }
    if (!euclidUploadTex) {
      euclidUploadTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, euclidUploadTex);
      setTexParams(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, euclidUploadTex);
    }
    const w = srcCanvas.width | 0, h = srcCanvas.height | 0;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (euclidUploadW !== w || euclidUploadH !== h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
      euclidUploadW = w;
      euclidUploadH = h;
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return euclidUploadTex;
  }
  let lastDrawFluidNoMarks = false;
  /** The 2D canvas's picture until the card has its painter (stand-in.js). A part that the figure wears is none, nor what lies over another canvas. */
  const painterComes = () => !!glTask || !!chainGL?.isComing?.() || !!domainGLPass?.isComing?.(D.kind);
  const standIn = createStandIn({ comes: painterComes, ask: () => onShadersReady?.() });
  const paintStandIn = (o, f, draw) => {
    if (aside || apart || f.isFluid || f.over) { draw(false); return; }
    // (it was to be folded, so the page has made no scene for it, and hands it in again at once, with one: page-draw2-plane.js, paintWithScene. Painted here as well, a ball with nothing on it was the picture that stood, for four times as long as it had taken)
    if (o.comesAgain) return;
    const chart = o.kind === 'S' ? D.sphereChart : o.kind === 'E' ? D.euclidChart : f.chart;
    standIn.paint([o.kind, chart, o.st?.key, o.print, W, H, dpr, +f.dark, +f.marksOff].join('|'), draw);
  };
  let marksOver = null;                                  // (what the group's marks were drawn by, where chain-gl's canvas has them alone, over a print's own canvas: foldingProjected. The page's meters do not take it for the picture, D.isGlActive)
  let marksOnly = false;                                 // (whether that canvas has a turning ball's marks and nothing else, the print being on one of its own: rowSphere2D, D.marksOnly)
  /** The folding pass did not draw this frame: its last options and answer are forgotten (redrawGL and blurInfo read them). */
  const forgetDomain = () => { drew.domainOpts = null; drew.domainInfo = null; marksOver = null; marksOnly = false; };
  /** ... or it did: they are kept, chain-gl's sharp anchor is dropped, and its canvas, which the pass draws on, is shown. */
  const keepDomain = (domOpts, domRes) => {
    standIn.leave();
    drew.renderPath = ROWS.folding.path;
    drew.domainOpts = domOpts;
    drew.domainInfo = domRes;
    marksOver = null; marksOnly = false;
    if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();
    if (chainGL && chainGL.setVisible) chainGL.setVisible(true);
  };
  /** The picture was drawn in full detail, whatever the frame's lod and tier were. */
  const drewInFull = () => { drew.lod = 0; drew.drsTier = 0; drew.coarseCollar = false; };
  /** The commas were drawn as curves, every copy of them (D.commaStats). */
  const countRoundCommas = (o) => { if (o.commas && o.commas.polys) { drew.commaStats.round = o.commas.polys.reduce((s, p) => s + (p ? p.length : 0), 0); drew.commaStats.plain = 0; } };
  const ensureDomainGLPass = () => {
    if (!domainGLPass && chainGL && chainGL.isReady()) {
      foldingAsked = true;
      if (asyncCompile) glSoon(); else D.prepareGL();
    }
    return domainGLPass;
  };
  /**
   * The pane's WebGL2 context and its painters' programs are begun in a turn that draws no picture: the picture that asks
   * for them first is painted on the canvas, as while they compile. Opened in its draw, the context held it 5 to 380 ms.
   * While the canvas's pictures are slow there are few turns between them: a page opened under Play waited up to a second for
   * one in WebKit. So it takes one of its own when it has waited (loop.js, soon).
   */
  function glSoon() {
    if (glTask) return;
    glTask = shaderCompile.beginTask('Compiling pattern shaders', 1, { quiet: true });   // (from now on, for whoever waits for the programs)
    const asked = nowMs(), begin = () => soon('pane-gl', () => {
      if (!glTask) return false;
      // (a context opens when the card is through with what it has, 270 ms on an iPad with another painter's programs there. For a while only: that painter may have a row of them;
      //  and for longer behind those that a card links in its line, where the page stood for 1.1 s as the Fluid opened on a phone)
      if (cardIsBusy() && nowMs() - asked < (theLinks.isInLine() ? 4000 : 400)) { setTimeout(begin, 16); return false; }
      D.prepareGL();
      glTask.finish(); glTask = null;
      return false;
    });
    begin();
  }
  /**
   * While chain-gl has programs to be made it is told what this picture would be drawn with: those come first, and the painter is ready
   * for the picture with them (chain-gl-programs.js, foresee). Of a sphere, and of a fluid without marks, it draws nothing. `folds`: one that
   * the folding painter has, once it is there (plan-pattern.js, planPainter: none of whole pieces side by side, no weave and no marks over
   * another painter's print): 'after' the painter of the strands, or 'first' in a chart of the whole flat plane, which nobody else draws
   * on the card (planFlat).
   */
  function tellChain(o, f) {
    if (!chainGL || (chainGL.isInitialized() && !chainGL.hasFirstDraws())) return;
    isTold = true;
    const alone = !!o.fluid;
    if (o.kind === 'S' || (alone && !f.underPaint && f.marksOff)) { chainGL.foresee({ kind: '', alone, on: o.kind }); return; }
    const flat = o.kind === 'E', isProjected = flat && D.euclidChart !== 'plane';
    const folds = !f.over && (flat ? D.euclidSubtype === 'wallpaper' : !f.isRadial)
      && (isProjected || (!alone && !(o.weave && o.weave.length) && o.print !== 'quotient' && o.print !== 'pants'));
    // (Once the folding painter is there its picture comes without its scene. What the strands' draws the same print with, from the zoom on at which the two change places, is told by the surface then: its funnels, its cusps, its marks. As nobody told of
    // it, the 2D canvas had the first such zoom of a visit for some pictures, on the joined tree of Mon 28 Dec 2026: 33 % of white in a cell of 23f's Pebbles)
    const folded = folds && !isProjected && P.get('folding').caps(), st = folded && !flat ? o.model?.st : null, hasMarks = folded && !f.marksOff, or = (list, is) => (list?.length || !is ? list : SOMETHING);
    chainGL.foresee({
      kind: o.kind, chart: f.chart, alone, folds: !folds ? '' : isProjected ? 'first' : 'after',
      collar: o.collar, isChosen: f.selC?.size > 0, weave: o.weave, woven: o.woven, commas: o.commas, funnels: or(f.sc.funnels, st && funnelled(st)),
      cones: or(f.conesShown, hasMarks), lines: or(f.linesShown, hasMarks), segs: f.segsShown, glides: f.glidesShown, sceneIdeal: or(f.sc.ideal, st && cusped(st)),
    });
  }
  const canUseChainGL = (collar) => {
    if (!collar || !collar.length) return false;
    for (let i = 0; i < collar.length; i++) {
      const got = collar[i];
      if (!got || !got.strands) continue;
      for (let j = 0; j < got.length; j++) {
        const s = got[j];
        if (!s) continue;
        const look = s.look || 'mail';
        if (s.level !== undefined) {
          if (look !== 'plain' && look !== 'mail') return false;
        } else if (look !== 'plain' && look !== 'fill' && look !== 'edge' && look !== 'mail') {
          return false;
        }
      }
    }
    return true;
  };
  const buildDomOpts = (o, base) => ({
    ...base,
    collar: o.collar || NONE,
    weave: o.weave || null,
    woven: !!o.woven,
    commas: o.commas || null,
    scene: o.scene || null,
    domain: o.domain || o.fluidDomain || null,
    print: o.print || o.look || null,
    printKind: o.print || o.look || null,
    model: o.model || null,
    theta: o.theta || null,
    marks: o.marks !== false,
    sliding: !!o.sliding,
    over: !!o.over,
    fluid: !!o.fluid,
    sel: o.sel || null,
    preview: o.preview || null,
    names: o.names || null,
    cutInk: o.cutInk || null,
    st: o.st || (o.model && o.model.st) || null,
    omitGen: o.omitGen || null,
    canonicalRenderOpts: o.canonicalRenderOpts || null,
  });
  const resetBaseCtx = () => {
    lastRingRest = null;
    standIn.leave();                       // (the canvas is wiped: no picture stands on it that need not be painted again)
    baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    baseCtx.clearRect(0, 0, W, H);
  };
  /** #c2 wiped for a painting that is not a rim to keep, and what is painted from here on goes onto it. */
  const openBase = () => {
    c2RimKey = '';
    resetBaseCtx();
    ctx = baseCtx;
  };
  /** A length of the pane in the screen's own pixels. */
  const screenPx = (css) => Math.max(2, Math.round(css * dpr));
  const clearRingBaseOnce = () => {
    const emptyKey = `E|ring|empty|${W}|${H}|${dpr}`;
    if (c2RimKey !== emptyKey) {
      resetBaseCtx();
      c2RimKey = emptyKey;
    }
  };
  const syncChainGLSize = () => {
    const wPx = screenPx(W), hPx = screenPx(H);
    if (chainGL && chainGL.canvas) sizeCanvas(chainGL.canvas, wPx, hPx);
    return [wPx, hPx];
  };
  const themePalette = (o) => {
    const dark = !!o.dark, { ground, ink, edge } = themeOf(dark);
    return { dark, ground: o.ground || ground, ink: o.ink || ink, edge };
  };
  /** chain-gl's targets for a picture painted on a canvas: the first pool's size, the screen's (wPx, hPx) and every pool's. */
  const prepPools = (wPx, hPx) => chainGL.prepare2DTargets(patPools[0].canvas.width, patPools[0].canvas.height, wPx, hPx, dpr, patPools.map((p) => [p.canvas.width, p.canvas.height]));
  const prep2DPool = (lod, drsTier) => {
    const patTier = drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : (lod >= 0.65 ? 2 : lod >= 0.25 ? 1 : 0);
    const pool = patPools[patTier];
    const patScale = patDprOf(patTier, dpr, W, H) / Math.max(0.25, dpr || 1);
    pat2d = pool.canvas;
    pat2dCtx = pool.ctx;
    pat2dCtx.setTransform(pat2d.width / W, 0, 0, pat2d.height / H, 0, 0);
    pat2dCtx.clearRect(0, 0, W, H);
    return patScale;
  };
  const uhpCollarInfoCache = new WeakMap();
  const D = { canvas, kind: 'H', chart: 'disc', sphereChart: 'globe', peircePan: [0, 0], euclidChart: 'plane', euclidSubtype: 'wallpaper', riemannView: defaultRiemannView('wallpaper'), uhpAngle: 0, scaleE: 1, zoom: 1, cover: 0, whole: 0, kept: false, cellScale: 1, ringCopies: EUCLID_RING_COPIES, shutter: 2 };   // (shutter: how long a moving picture is exposed, in frames of a sixtieth: the page's setting, by which a zoom's exposure goes too)
  const labelTracker = createFeatureLabelTracker();
  D.takeLabelJump = labelTracker.take;
  const spherePainter = createSpherePainter(labelTracker);
  const painter2D = createDiscPaint2D();
  const drawEuclidProjected = createEuclidDrawer(labelTracker);
  const shutterOver = createPaneShutter(D);
  let W = 2, H = 2, openW = 2, dpr = 1, cx = 1, cy = 1, RpxBase = 1, Rpx = 1;
  let viewOffX = 0, viewOffY = 0; // screen-space chart center offset in units of RpxBase for pure Euclidean zoom
  let byHand = false;             // did a hand put the picture there (D.shiftBy)? Then no zoom draws it in again
  let rectLeft = 0, rectTop = 0, sizeDirty = true, rectDirty = true;
  /** Is the picture a frieze's strip? It has a place in the pane up and down alone, for across it goes on for ever. */
  const isStrip = () => D.kind === 'E' && D.euclidChart === 'plane' && D.euclidSubtype === 'frieze';
  /** Or the geodesic strip (strip-chart.js)? Its line has such a place too, or one to the sides where it stands upright; along itself it goes by a motion of the plane. */
  const isGeodesic = () => D.kind === 'H' && isStripChart(D.chart);
  const isRing = () => D.kind === 'H' && isRingChart(D.chart);
  // (the sheets of the ball, a flat pattern, the half-plane and the band fill the pane from rim to rim, and have no place of their own in it)
  const hasViewOffset = () => !!aside || (D.kind === 'H' && !straightRim(D.chart)) || (D.kind === 'S' && !isSheetChart(D.sphereChart))
    || (D.kind === 'E' && (D.euclidChart !== 'plane' || D.euclidSubtype !== 'wallpaper'));
  const fitWidth = () => (isOpenCenteredView({
    kind: D.kind,
    chart: D.chart,
    sphereChart: D.sphereChart,
    euclidChart: D.euclidChart,
    kept: D.kept,
  }) ? openW : W);
  /**
   * A flat pattern's pixels to the plane's unit: 2.35 units in the disc's radius (so 2.5 to the nearer edge of the
   * picture), as on the pane of Two features, two handles, scaled by D.cellScale (<= 1) for high-order wallpapers
   * whose translation torus is wider than 2222's (area 4) so starting feature size & fluid sharpness match 2222.
   * A rosette is fitted the other way, by what the page sets (euclid-rosette.js, flatFit). The plain plane by its corners
   * (D.cover > 0): they stand D.cover units from the picture's middle, whatever its shape, so that all of the
   * picture lies in the plane the page holds for it. A rosette kept by its point by its nearer side (D.whole > 0),
   * which stands D.whole units from the middle: all of the rosette is in the picture (his note of Mon 7 Dec 2026,
   * 21:30).
   */
  const scaleEOf = (fw = fitWidth(), disc = RpxBase) => flatFit(fw, H, { whole: D.whole, cover: D.cover, cellScale: D.cellScale, disc }) * D.zoom;
  /** The picture's middle, where nothing has shifted it. */
  const middleAt = (fw = fitWidth()) => (elsewhere ? [elsewhere.x, elsewhere.y] : [fw / 2, H / 2]);
  /** Where a zoom or a hand has shifted that to: some of the picture stays in sight (place-hand.js), in a window of another shape too. */
  const shiftedTo = ([x, y], base) => {
    if (!hasViewOffset()) return [x, y];
    // (so much of it above the line, or to its left: the same in a pane of another shape)
    if (isGeodesic()) { const [right, down] = lineAside(W, H, D.zoom, (viewOffX + viewOffY) * base); return [x + right, y + down]; }
    const at = [x + (isStrip() ? 0 : viewOffX * base), y + viewOffY * base];
    return aside || elsewhere || deepState ? at : inSight(at, base);
  };
  /** A picture's middle that would stand at c, or as near to that as leaves some of it in the pane: of a tube's ring, some of the ring round its hole. */
  const inSight = (c, base = RpxBase) => { const at = keptInSight(c, mostOut(base), [W, H]); return isRing() ? ringKeptIn(at, holeOfRing() * base * D.zoom, IN_SIGHT, [W, H]) : at; };
  /** How many times larger than the picture the ball is that it is drawn from (euclid-chart.js, FLAT_BALL). */
  const ballSize = () => (D.kind === 'E' && D.euclidChart === 'inverted' ? FLAT_BALL : 1);
  /**
   * How far beside the pane its middle may stand, px. A disc's or a ball's goes out as far as leaves IN_SIGHT px of it in sight. What is printed on a rosette's plane and in a frieze's ring does not reach that disc's rim,
   * and by the same measure a hand could take all of it out: there the middle, and a strip's own line, stay in the pane. (A ring's goes out as far as a zoom about a place of the ring takes it, or no wheel could go in there.
   * So does that of a disc or a ball on another stage, where Unfold lays it open: there is the tile, and as many of its copies as have come, and nothing as yet by the rim. The stereographic map has no rim: it goes as far as when it opened
   * smaller, for a link may have it there: sphere-chart.js, openingZ)
   */
  const mostOut = (base) => {
    const round = D.kind !== 'E' || roundRim(D.kind, D.euclidChart);
    return round && !elsewhere ? base * D.zoom * ballSize() * (D.kind === 'S' ? openingZ(D.sphereChart) : 1) - IN_SIGHT : round || D.euclidChart === 'ring' ? base * (D.zoom - 1) : 0;
  };
  /**
   * A hand has its middle at the place c of the pane, or as near to that as leaves some of it in sight: the shift is what is seen of it. (`slides`: by a slide, { far }: whether its print goes out to the ends of the geodesic strip. A zoom about a place may go
   * nearer to one that is far off that strip's line: strip-chart.js, lineAside)
   */
  const standAt = (c, slides = null) => {
    const [x, y] = middleAt(), at = isGeodesic() ? null : inSight(c), lineOf = ([a, b]) => (W < H ? a - x : b - y);
    const [right, down] = at ? [at[0] - x, at[1] - y] : lineAside(W, H, D.zoom, lineOf(c), slides && { from: lineOf([cx, cy]), far: slides.far });
    viewOffX = right / RpxBase; viewOffY = down / RpxBase;
    bumpLayout();
  };
  /** How far that is, px. */
  const shifted = () => (hasViewOffset() ? [cx - fitWidth() / 2, cy - H / 2] : MIDDLE);
  const syncCenter = () => {
    if (!(W > 2) || !(H > 2)) return;
    const fw = fitWidth();
    const nextRpxBase = elsewhere?.r || Math.max(10, (0.94 * Math.min(fw, H)) / 2);
    const [nextCx, nextCy] = shiftedTo(middleAt(fw), nextRpxBase);
    const nextRpx = nextRpxBase * D.zoom * ballSize();
    const nextScaleE = scaleEOf(fw, nextRpxBase);
    if (Math.abs(nextCx - cx) > 1e-6 || Math.abs(nextCy - cy) > 1e-6 || Math.abs(nextRpx - Rpx) > 1e-6 || Math.abs(nextScaleE - D.scaleE) > 1e-6) {
      drawG = null;
      c2RimKey = '';
    }
    cx = nextCx;
    cy = nextCy;
    RpxBase = nextRpxBase;
    Rpx = nextRpx;
    D.scaleE = nextScaleE;
  };
  const bumpLayout = () => {
    syncCenter();
    drawG = null;
    c2RimKey = '';
  };
  const setFit = (key) => (r) => {
    const v = Number.isFinite(r) && r > 0 ? r : 0;
    if (v === D[key]) return;
    D[key] = v;
    bumpLayout();
  };
  /** Fit the plane by the picture's corners (r units from the middle to a corner at zoom 1), or as every flat pattern is (0). */
  D.setCover = setFit('cover');
  /** Fit the plane by the picture's nearer side (r units from the middle to it at zoom 1): it goes before the corners' fit. 0: not so. */
  D.setWhole = setFit('whole');
  /** Is the pattern kept by a point that stays in the picture's middle, a rosette? Then that stands in the middle of the room beside the controls (open-space.js). */
  D.setKept = (is) => { if (is !== D.kept) { D.kept = is; bumpLayout(); } };
  /** Normalize Euclidean wallpaper display scale relative to 2222 (1 = unscaled, < 1 = zoomed out for wider tori like *632). */
  D.setCellScale = (s) => {
    const v = Number.isFinite(s) && s > 0 ? Math.min(1, Math.max(0.25, s)) : 1;
    if (Math.abs(v - D.cellScale) < 1e-9) return;
    D.cellScale = v;
    bumpLayout();
  };
  /** Set the conformal ring copy count so colored/timed friezes close seamlessly at theta = +-pi. */
  D.setRingCopies = (copies) => {
    const v = Number.isFinite(copies) && copies >= 1 ? Math.round(copies) : EUCLID_RING_COPIES;
    if (v === D.ringCopies) return;
    D.ringCopies = v;
    bumpLayout();
  };
  /** And what goes round the ring of a tube: `repeats` of `len` units each (ring-chart.js). `held`: a slider has changed that, and what stands in the middle of the pane stays there. */
  D.setRingRound = (len, repeats, held = false) => {
    const rn = ringTurn();
    if (!setRingRound(len, repeats) || !isRing()) return;
    if (held) { const by = ringHeld(Math.hypot(viewOffX, viewOffY) / D.zoom, rn); viewOffX *= by; viewOffY *= by; }
    bumpLayout();
  };
  /** The picture's half-width and half-height in a flat pattern's own measure, as it now stands. */
  D.halfE = () => { ensureSize(); return [W / (2 * D.scaleE), H / (2 * D.scaleE)]; };
  // The chart of the hyperbolic plane (the disc, the half-plane, Klein's disc) and the half-plane's turn belong to a
  // hyperbolic picture alone. D.chart keeps the choice while a flat or a round surface is up, for the next hyperbolic
  // one; the drawing of the flat one was handed it all the same, and after a surface that stood in the half-plane a
  // flat pattern in motion was not drawn at all (his notes of Mon 7 Dec 2026, 09:39 and 09:40, on the torus after
  // `ff`: "I just opened the O animation, and the screen is rendered as black", "when I pressed play, everything
  // disappeared"). So whatever is not hyperbolic is drawn as if the choice were the disc, which it was when this
  // was written and tested.
  const hypChart = () => (D.kind === 'H' ? D.chart : 'disc');
  const hypAngle = () => (D.kind === 'H' ? D.uhpAngle : 0);
  const geom = () => {
    const off = D.kind === 'H' && D.chart !== 'uhp' && !deepState ? shifted() : MIDDLE;
    return asElsewhere(chartGeom(hypChart(), W, H, hypAngle(), D.zoom, fitWidth(), ...off, D.kind === 'H' ? deepState : null));
  };
  /** A disc's own numbers, or a globe's, or those with the middle and the radius that it has on another stage. */
  const asElsewhere = (G) => { if (!elsewhere) return G; const k = Rpx / G.Rpx; return { ...G, cx, cy, Rpx, RpxBase, S: k * G.S, originScale: k * G.originScale }; };
  const isSphereChartName = (c) => flatSphereDisc(c) || SPHERE_CHARTS.includes(c);
  const sphereGeom = () => {
    const G = asElsewhere(sphereChartGeom(D.sphereChart, W, H, D.peircePan, D.zoom, fitWidth(), ...shifted()));
    if (aside) { G.cx = cx; G.cy = cy; }                  // (a part of what the figure wears: setPart)
    if (G.chartId === GLOBE_ID && flatSphereDisc(D.sphereChart)) {
      return {
        ...G,
        chart: D.sphereChart,
        chartId: D.sphereChart === 'projdisc' ? PROJDISC_ID : LAMBERT_ID,
        originScale: G.Rpx * 0.5,
        rVis: 1,
        zCut: D.sphereChart === 'projdisc' ? 0 : -0.995,
      };
    }
    return G;
  };
  D.sphereGeom = () => { ensureSize(); return sphereGeom(); };
  /** The hyperbolic chart as it stands, for chart.js's projectInto (the Clocks print carries thousands of points a frame by it). */
  D.hypGeom = () => { ensureSize(); return came ? { ...geom(), came } : geom(); };
  D.setPeircePan = (pan) => { D.peircePan = Array.isArray(pan) && pan.length >= 2 ? [pan[0] || 0, pan[1] || 0] : [0, 0]; };
  // The pane supplies both values on every draw, including while panning.
  function setEuclidChart(chart, subtype = D.euclidSubtype) {
    const next = normEuclidChart(chart, subtype);
    if (next !== D.euclidChart || subtype !== D.euclidSubtype) c2RimKey = '';
    D.euclidSubtype = subtype;
    D.euclidChart = next;
    syncCenter();
    drawG = null;
  }
  D.setEuclidSubtype = (sub) => setEuclidChart(D.euclidChart, sub === 'rosette' || sub === 'frieze' ? sub : 'wallpaper');
  D.setRiemannView = (R) => { if (Array.isArray(R) && R.length === 9) D.riemannView = R.slice(); };
  D.euclidGeom = () => {
    ensureSize();
    const [panX, panY] = shifted();
    return euclidChartGeom(D.euclidChart, W, H, {
      subtype: D.euclidSubtype,
      zoom: D.zoom,
      scaleE: D.scaleE,
      cellScale: D.cellScale,
      riemannView: D.riemannView,
      ringCopies: D.ringCopies,
      fitW: fitWidth(),
      panX,
      panY,
    });
  };
  function syncUhpViewport(G0 = null) {
    if (deepState && straightRim(hypChart()) && W > 2 && H > 2) setUhpViewport(deepViewport(deepState, W, H));
    else if (hypChart() === 'band' && W > 2 && H > 2) {
      const G = G0 || geom();
      setUhpViewport({ band: true, upright: !!G.upright, W: G.W, H: G.H, cx: G.cx, cy: G.cy, S: G.S, cosA: 1, sinA: 0, xHalf: (G.upright ? G.H : G.W) / (2 * G.S), cMin: Math.cos(Math.min(Math.PI / 2, (G.upright ? G.W : G.H) / (2 * G.S))) });
    } else if (hypChart() === 'uhp' && W > 2 && H > 2) {
      const G = G0 || geom();
      setUhpViewport({
        W: G.W, H: G.H, cx: G.cx, y0: G.y0, S: G.S, cosA: G.cosA, sinA: G.sinA,
        xMin: -G.cx / G.S, xMax: (G.W - G.cx) / G.S, yMin: Math.max(0, (G.y0 - G.H) / G.S), yMax: G.y0 / G.S,
      });
    } else {
      setUhpViewport(null);
    }
  }
  D.deep = () => deepState;
  /** The deep camera goes with the pane's size (hyp-deep-zoom.js, deepInPane). */
  const fitDeep = () => { if (!deepState || !(W > 2) || !(H > 2)) return; const G = geom(); deepState = deepInPane(deepState, hypChart() === 'band' ? G.SBase : RpxBase, !!G.upright); };
  /** How far right of the pane's middle the picture's own stands in this chart where nothing has shifted it, px: 0, or less where the panel lies over the pane and the picture is in the middle of what that leaves free (open-space.js). */
  D.freeMid = () => { ensureSize(); return 0.5 * (fitWidth() - W); };
  D.setDeep = (d) => {
    if (aside) { aside.deep = d || null; return; }
    deepState = d || null;
    if (d && Number.isFinite(d.logZ)) {
      logZoom = d.logZ;
      D.zoom = Math.exp(Math.min(690, d.logZ));
    }
    bumpLayout();
    fitDeep();
    syncUhpViewport();
  };
  D.RpxBase = () => { ensureSize(); return RpxBase; };
  D.SBase = () => { ensureSize(); return geom().SBase; };
  D.setZoom = (z) => {
    const nz = clampPatZoom(z);
    if (Math.abs(nz - D.zoom) < 1e-9 && (!deepState || Math.abs(Math.log(nz) - logZoom) < 1e-9)) return D.zoom;
    const rests = isRing() && !viewOffX && Math.abs(viewOffY - ringRest(D.zoom)) < 1e-9;
    D.zoom = nz;
    if (rests) viewOffY = ringRest(nz);
    logZoom = Math.log(nz);
    bumpLayout();
    syncUhpViewport();
    return D.zoom;
  };
  /** A hand's zoom, one of the screen, about the CSS pixel (x, y), or about the middle where none is given or the chart's middle stays: what a shutter is opened for. */
  D.setZoomAbout = (z, x, y) => {
    ensureSize();
    const prevZ = D.zoom;
    const nz = clampPatZoom(z);
    if (Math.abs(nz - prevZ) < 1e-9) return D.zoom;
    const prevCx = cx, prevCy = cy;
    let line = null;
    // (a ball that a hand has taken so far that its middle is out of the pane comes in as it grows smaller: about its own middle it would leave a strip of itself at the edge)
    if (!Number.isFinite(x + y) && nz < prevZ && !(cx >= 0 && cx <= W && cy >= 0 && cy <= H)) [x, y] = middleAt();
    if (hasViewOffset() && Number.isFinite(x) && Number.isFinite(y) && RpxBase > 0 && prevZ > 0) {
      const f = nz / prevZ;
      const [baseCx, baseCy] = middleAt();
      // (what stands farther aside already than it may below, as it comes out of the deep camera, comes in as it grows smaller, and does not leap)
      const over = Math.max(0, Math.hypot(cx - baseCx, cy - baseCy) / RpxBase - Math.max(1, prevZ)) * Math.min(1, f) ** 2;
      const nextCx = x + f * (cx - x);
      const nextCy = y + f * (cy - y);
      if (isGeodesic()) line = [nextCx, nextCy];
      viewOffX = (nextCx - baseCx) / RpxBase;
      viewOffY = (nextCy - baseCy) / RpxBase;
      // (the pane keeps its middle on the picture, or, of one that is smaller than at zoom 1, in the disc that it was then. A zoom in about one place and out again about another, three times, had taken it out of the
      // pane, where no hand reaches it. From zoom 1 on no place of the picture is held back by this on the way in, and on the way out only once the rim is at the pane's middle.
      // What a hand has put where it stands goes by the pointer alone, and only stays in sight)
      const far = Math.hypot(viewOffX, viewOffY), most = Math.max(1, nz) + over;
      if (far > most && !byHand) { viewOffX *= most / far; viewOffY *= most / far; }
    }
    D.zoom = nz;
    logZoom = Math.log(nz);
    if (line) standAt(line); else bumpLayout();
    if (byHand && !line) standAt([cx, cy]);
    zoomed = { log: zoomed.log + Math.log(nz / prevZ), x: zoomed.x + cx - prevCx, y: zoomed.y + cy - prevCy };
    syncUhpViewport();
    return D.zoom;
  };
  /** The page has set the zoom by itself: the picture came to it by no way that a shutter could show. */
  D.leapt = () => { zoomed = noZoom; };
  /** A hand has zoomed the deep camera by `by`, in logarithm, about the place (x, y) px from the pane's middle; or, by nothing, it has taken the whole picture (x, y) px along. */
  D.zoomedDeep = (by, x, y) => {
    const back = Math.exp(-zoomed.log), way = by ? Math.expm1(-by) : 1;
    zoomed = { log: zoomed.log + by, x: zoomed.x + back * way * x, y: zoomed.y + back * way * y };
  };
  /**
   * A hand's zoom goes through 16 times, into the deep camera d or out of it (null) to the chart at the zoom z with its middle shifted by `off`: what its zooms have made since the last picture goes over with it, and so
   * does that picture. For a zoom about a place is the same to both, whether it is told by the chart's middle or by the pane's. (A straight chart has a middle of its own, about which it is zoomed: there what was made is
   * taken for a zoom about the hand, (x, y) px from the pane's middle.)
   */
  D.passDeep = (d, { z = D.zoom, off = MIDDLE, x = 0, y = 0 } = {}) => {
    const { log, x: wasX, y: wasY } = zoomed, grown = -Math.expm1(-log), round = !straightRim(D.chart);
    const goOver = (side) => ({ log, x: round ? wasX + side * grown * (0.5 * W - cx) : 0, y: round ? wasY + side * grown * (0.5 * H - cy) : 0 });
    if (d) {
      const made = goOver(1);
      D.setDeep(d);
      zoomed = round ? made : { log, x: -grown * x, y: -grown * y };
    } else {
      D.setDeep(null);
      D.setViewOffset(...off);
      D.setZoom(z);
      zoomed = goOver(-1);
    }
    drawn = { ...drawn, log: logZoom - log, cx: cx - zoomed.x, cy: cy - zoomed.y, deep: !!d };
    passed = true;
  };
  D.viewOffset = () => [viewOffX, viewOffY];
  /** The geodesic strip's line: how far off it the middle of the pane is, in the plane's unit (above it, or to its left where it stands upright). */
  D.lineAside = () => { ensureSize(); const G = geom(); return isStripGeom(G) ? (cx - W / 2 + cy - H / 2) / G.S : 0; };
  /** The middle of the pane, px: where the picture's own stands that nothing has shifted. */
  D.paneMiddle = () => { ensureSize(); return middleAt(); };
  /** Has the whole picture a way to go in its pane, [across, up and down]? */
  D.goesIn = () => { const goes = hasViewOffset(); return isGeodesic() ? [W < H, W >= H] : [goes && !isStrip(), goes]; };
  /** A hand takes the whole picture along in its pane, (dx, dy) px (place-hand.js); `far`: its print goes out to the ends of a tube (page-camera.js, movePlace). → how far that went: at the edge some of it stays in sight */
  D.shiftBy = (dx, dy, far = false) => {
    ensureSize();
    // (it goes on from where it is seen. In a pane that has become narrower that is nearer than the place that is kept, and the hand had that way to make up first: nothing moved, and then the picture leapt)
    const was = [cx, cy];
    byHand = true;
    standAt([cx + dx, cy + dy], { far });
    const went = [cx - was[0], cy - was[1]];
    zoomed = { log: zoomed.log, x: zoomed.x + went[0], y: zoomed.y + went[1] };
    return went;
  };
  /** How the Pattern stands in its pane, also while that is put aside: { off, deep, byHand }, viewOffset's and deep's, and whether a hand put it there. */
  D.placed = () => aside ?? { off: [viewOffX, viewOffY], deep: deepState, byHand };
  // (opens: the picture is of what lies open, whose tile has little of the ball. That is painted from as near as it is seen: sphere-gl.js, discSight. A closed figure's is painted as it was before)
  let opens = false;
  D.putAside = (open = false) => {
    opens = open;
    if (aside) return;
    aside = D.placed();
    viewOffX = viewOffY = 0;
    zoomed = noZoom;
    deepState = null;
    bumpLayout();
    syncUhpViewport();
  };
  /**
   * Put aside, the disc paints a part of the picture that the figure wears (torus-print.js, paintParts), `finer` times as large as the picture itself is painted: the picture's own middle stands `off` from the pane's then, in
   * the radius that the disc has at zoom 1. What a painter holds to so many px is as wide on the figure as in the picture itself: it has `finer` times as many here (chain-gl-layers.js, pen). Without a word: all of the picture.
   * (A flow's picture has its disc aside too, for what the closed figure reads of it to fill it: coat-place.js, laidOver)
   */
  // (folded: the folding painter drew that picture, whose bands and lines go by its cell's own disc. It draws the part as well, where it can as finely: plan-pattern.js, planPainter)
  D.finer = 1; D.folded = false;
  D.setPart = (finer = 1, off = MIDDLE, folded = false) => {
    if (!aside || (finer === D.finer && folded === D.folded && off[0] === viewOffX && off[1] === viewOffY)) return;
    D.finer = finer; D.folded = folded;
    [viewOffX, viewOffY] = off;
    bumpLayout();
  };
  /** How far out in the hyperbolic plane the last picture has its print whole: the strands' painter lets go of it from there to the end of its list (chain-gl-insts.js, setFadeZUniform), and the folding painter has it to the rim. */
  D.wholeTo = () => (D.kind === 'H' && drew.renderPath !== ROWS.folding.path && drew.sceneR > 2.5 ? drew.sceneR - 0.65 : Infinity);
  /** The disc is the Pattern's again, in the chart that it is in now and so near. */
  D.takeBack = (zoom) => {
    const was = aside;
    aside = null;
    if (was) { D.setViewOffset(...was.off); byHand = !!was.byHand; if (was.deep) { D.setDeep(was.deep); return; } }
    if (!deepState) D.setZoom(zoom);
  };
  /**
   * A hand on the Pattern where another stage shows it: from its flat tile on, a surface that Unfold has opened is a picture as flat as this one, but larger as yet, and higher up (page-open-hand.js).
   * While `act` runs, which is what that hand does, this disc is the picture as it is seen there: its places, its px and its middle. What `act` zooms and shifts is the Pattern as it is to stand at the end.
   *   seen   the pane there, px of the window, { left, top, width, height, openW }; the middle of the picture in it, { x, y }; r, the radius of its disc or globe, px; its chart; and the Pattern's own zoom
   *          of a ball also front, the radius that it has where nobody has turned it, by which it is told how far a hand has put it aside; and own, that of all of it, where it is drawn larger and draws back as it turns (open-ball.js)
   * On the plane a px of the hand is a px of the Pattern, however large the tile is drawn: the picture's middle alone stands elsewhere.
   */
  D.seenAs = (seen, act) => {
    if (elsewhere) return act();
    ensureSize();
    const was = { W, H, openW, cx, cy, RpxBase, Rpx, rectLeft, rectTop, rectDirty, viewOffX, viewOffY, byHand, deepState, aside, zoomed, logZoom, drawG, c2RimKey }, { chart, uhpAngle, sphereChart, euclidChart, lockY, zoom, scaleE } = D;
    const { left, top, width, height } = seen, at = D.placed();
    aside = deepState = null;
    [W, H, openW] = [width, height, seen.openW];
    [viewOffX, viewOffY] = at.off;
    byHand = !!at.byHand;
    [rectLeft, rectTop] = [left, top];
    Object.assign(D, D.kind === 'H' ? { chart: seen.chart, uhpAngle: 0 } : D.kind === 'S' ? { sphereChart: 'globe' } : { euclidChart: 'plane', lockY: D.euclidSubtype === 'frieze' }, { zoom: seen.zoom });
    logZoom = Math.log(seen.zoom);
    // (where its middle is, less what it is shifted by already)
    elsewhere = { x: 0, y: 0, r: D.kind === 'E' ? 0 : seen.r / seen.zoom, own: (D.kind === 'S' && seen.own) || 0 };
    elsewhere.draws = elsewhere.own > 0;
    syncCenter();
    Object.assign(elsewhere, { x: seen.x - cx, y: seen.y - cy });
    syncCenter();
    try { return act(); } finally {
      // (px: so far a hand has taken the ball aside in this call. That is told by the size that it has in front)
      const { draws } = elsewhere, px = [viewOffX, viewOffY].map((v, i) => v * RpxBase - (at.off[i] * seen.r) / seen.zoom), off = [viewOffX, viewOffY].map((v, i) => (!draws ? v : Math.abs(px[i]) < 1e-6 ? at.off[i] : at.off[i] + (px[i] * seen.zoom) / seen.front)), nearer = D.zoom, put = byHand;
      ({ W, H, openW, cx, cy, RpxBase, Rpx, rectLeft, rectTop, rectDirty, viewOffX, viewOffY, byHand, deepState, aside, zoomed, logZoom, drawG, c2RimKey } = was);
      Object.assign(D, { chart, uhpAngle, sphereChart, euclidChart, lockY, zoom, scaleE });
      elsewhere = null;
      // (where the disc is laid for a picture that the figure wears, it stays so. In two colours nothing is laid, and it is the Pattern's own all the while)
      if (aside) aside = { ...aside, off, byHand: put }; else if (off.some((v, i) => v !== at.off[i]) || nearer !== seen.zoom) { D.setViewOffset(...off); byHand = put; D.setZoom(nearer); }
    }
  };
  /** Is this disc another stage's picture now, for a hand there? */
  D.isElsewhere = () => !!elsewhere;
  /** And is that a ball that is drawn larger than all of it has room for, and draws back as it turns? The radius of all of it, px; else 0. */
  D.ownBall = () => elsewhere?.own ?? 0;
  /** Such a ball has turned, or was brought nearer, and is another by that: its radius, px, how much higher its middle stands, and the radius of all of it. So what the hand does next in the same call finds it as it is. (Two fingers slide, part and turn in one call: by the size of before the first the place
   * between them was another at the second, and the ball leapt from one end of its way to the other) */
  D.ballIs = ({ r, up, own }) => {
    if (!elsewhere || !(r > 0)) return;
    const base = r / D.zoom;
    viewOffX *= RpxBase / base; viewOffY *= RpxBase / base;
    Object.assign(elsewhere, { r: base, y: elsewhere.y - up, own, draws: true });
    syncCenter();
  };
  // (linked: the zoom of the address that has it so, 0 where none has. What stands farther aside there than so near a zoom leaves it was put there by a hand, and no zoom draws it in)
  D.setViewOffset = (ox = 0, oy = 0, linked = 0) => {
    if (aside) { aside.off = [ox, oy].map((v) => (Number.isFinite(v) ? v : 0)); aside.byHand = false; return; }
    const off = hasViewOffset();
    byHand = off && linked > 0 && Math.hypot(ox, oy) > Math.max(1, linked) + 1e-3;
    const nx = off && Number.isFinite(ox) ? ox : 0;
    // (a tube's ring that no hand has put aside stands so that some of it is in the middle: ring-chart.js, ringRest)
    const ny = off && Number.isFinite(oy) && (nx || oy) ? oy : isRing() ? ringRest(D.zoom) : 0;
    if (Math.abs(nx - viewOffX) < 1e-12 && Math.abs(ny - viewOffY) < 1e-12) return;
    viewOffX = nx;
    viewOffY = ny;
    zoomed = noZoom;
    bumpLayout();
  };
  // (the page says the chart before every picture. A chart that stands keeps what a zoom about a point has moved its middle by: until
  // Thu 24 Dec 2026 that was forgotten here, and no picture of such a zoom had a shutter, though a draw by itself had one)
  D.setChart = (chart, uhpAngle = 0) => {
    const said = () => `${D.chart} ${D.uhpAngle} ${D.euclidChart} ${D.sphereChart}`, was = said();
    if (isSphereChartName(chart)) {
      D.sphereChart = chart;
      syncCenter();
    } else if (EUCLID_CHARTS.includes(chart) && !(D.kind === 'H' && isRingChart(chart))) {
      setEuclidChart(chart);
    } else {
      D.chart = normChart(chart);
      D.uhpAngle = Number.isFinite(uhpAngle) ? uhpAngle : 0;
      syncCenter();
      drawG = null;
      syncUhpViewport();
    }
    if (said() !== was) zoomed = noZoom;
  };
  function syncRect() {
    if (elsewhere) { sizeDirty = rectDirty = false; return; }
    const r = restingBox(canvas);
    rectLeft = r.left; rectTop = r.top;
    rectDirty = false;
    const nextOpenW = openCanvasBounds(canvas, r.width, r.height).openW;
    const resized = Math.abs(r.width - W) > 0.25 || Math.abs(r.height - H) > 0.25 || Math.abs(nextOpenW - openW) > 0.25;
    if (sizeDirty || resized) {
      dpr = density();
      const w = screenPx(r.width), h = screenPx(r.height);
      sizeCanvas(canvas, w, h);
      W = r.width; H = r.height; openW = nextOpenW;
      if (resized) zoomed = noZoom;             // (a level that takes the size anew in the middle of a pinch moves nothing)
      syncCenter();
      fitDeep();
      for (let i = 0; i < patPools.length; i++) {
        const pd = patDprOf(i, dpr, W, H);
        const bw = Math.max(2, Math.round(W * pd));
        const bh = Math.max(2, Math.round(H * pd));
        if (patPools[i].canvas.width !== bw || patPools[i].canvas.height !== bh) {
          patPools[i].canvas.width = bw;
          patPools[i].canvas.height = bh;
        }
      }
      if (chainGL && (!chainGL.isInitialized || chainGL.isInitialized())) {
        if (chainGL.prepare2DTargets) prepPools(w, h);
        if (chainGL.prewarmAll) chainGL.prewarmAll(w, h, dpr);
        ensureDomainGLPass();
      }
      // (the disc is as large as on the pane of Two features, two handles, which lies under this canvas: 0.94 of the half)
      D.scaleE = scaleEOf();
      c2RimKey = '';
      drawG = null;
      sizeDirty = false;
      syncUhpViewport();
    }
  }
  function ensureSize() {
    if (sizeDirty || W <= 2 || H <= 2) syncRect();
  }
  function getRect() {
    if (rectDirty || sizeDirty || W <= 2 || H <= 2) syncRect();
    return { left: rectLeft, top: rectTop, width: W, height: H };
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { sizeDirty = true; rectDirty = true; }).observe(canvas);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => { sizeDirty = true; rectDirty = true; }, { passive: true });
    window.addEventListener('scroll', () => { rectDirty = true; }, { passive: true });
  }
  D.resize = () => { sizeDirty = true; rectDirty = true; syncRect(); };
  D.invalidateSize = () => { sizeDirty = true; rectDirty = true; };
  D.rect = getRect;
  /** The canvas may have moved on the page (the page says so when what stands above it changed its size): its place is read anew at its next use. */
  D.invalidateRect = () => { rectDirty = true; };
  /** How far out a scene is needed: to where a collar is about a pixel and a half across (the chart), or to the canvas's corners (the plane). */
  D.radius = () => {
    ensureSize();
    if (D.kind === 'H') return viewRadius(geom());
    if (D.kind === 'S' || D.kind === 'B') return 2;
    if (D.kind === 'E' && D.euclidChart !== 'plane') return euclidViewRadius(D.euclidGeom());
    return cornerFrom(cx, cy, W, H) / D.scaleE + 0.5;
  };
  /** How far the canvas's farthest corner lies from the middle of the hyperbolic plane's picture, Infinity where that does not go so far. */
  D.cornerAt = () => { ensureSize(); return D.kind === 'H' ? cornerRadius(geom()) : Infinity; };
  D.toPoint = (x, y) => {
    ensureSize();
    if (D.kind === 'B') return null;
    if (D.kind === 'H') return unproject(geom(), x, y);
    if (D.kind === 'S') return unprojectSphere(sphereGeom(), x, y);
    if (D.kind === 'E' && D.euclidChart !== 'plane') return unprojectEuclid(D.euclidGeom(), x, y);
    const u = (x - cx) / D.scaleE, v = -(y - cy) / D.scaleE;
    return { z: [u, v], p: [u, v, 1] };
  };
  /** Map a pointer on or just outside a hyperbolic horizon boundary to an interior point for cusp hit-testing. */
  D.toRimPoint = (x, y) => {
    ensureSize();
    return D.kind === 'H' ? unprojectNearRim(geom(), x, y) : null;
  };
  /**
   * Where a point of the picture is drawn, in css pixels of the canvas: [x, y]. Null where the chart does not show
   * it (the far side of a globe). The other way round from toPoint. (tc-over.js draws a generator over the picture.)
   */
  D.toScreen = (p, near = null) => {
    ensureSize();
    if (D.kind === 'B' || !p) return null;
    let out;
    if (D.kind === 'H') out = project(geom(), p);
    else if (D.kind === 'S') {
      if ((D.sphereChart === 'globe' || D.sphereChart === 'projdisc') && p[2] < 0) return null;
      const Gs = sphereGeom();
      // (a sheet shows the ball over and over: the copy nearest to the middle of the picture, or to `near`. It was the
      // one of the square the page opens on, wherever a hand had slid the sheet since)
      if (isSheetChart(Gs.chartId)) { out = sheetScreen(Gs, p, near); if (!out) return null; } else out = projectSphere(Gs, p);
    }
    else if (D.kind === 'E' && D.euclidChart !== 'plane') out = projectEuclid(D.euclidGeom(), p);
    else out = [cx + p[0] * D.scaleE, cy - p[1] * D.scaleE];
    return Number.isFinite(out[0]) && Number.isFinite(out[1]) ? [out[0], out[1]] : null;
  };
  let drawG = null;
  /** css pixels per unit of length at a point. */
  const scaleAt = (p) => {
    if (D.kind === 'H') return chartScaleAt(drawG || geom(), p);
    if (D.kind === 'S') return sphereScaleAt(sphereGeom(), p);
    if (D.kind === 'E' && D.euclidChart !== 'plane') return euclidScaleAt(D.euclidGeom(), p);
    return D.scaleE;
  };
  D.unitAt = (p) => 1 / scaleAt(p);
  /** How far from the middle a line may pass for a band of that half-width along it still to be that wide somewhere. */
  D.sightOf = (half) => { ensureSize(); return sightOf(geom(), half, BAND_MIN); };

  // The names in the picture (his note, Wed 2 Dec 2026: "when I scroll, my corner point indicators are rapidly moving,
  // which is distracting. Instead, they should fade in when I stop moving. So the original ones should just scroll
  // off, and the new ones fade in after the movement stops"). Until then a name was drawn, each frame, on the copy of
  // its feature then nearest the middle, and jumped from copy to copy as they passed. Now a name is a tag on one copy:
  //   kind 'p' a point (a cone point, an end of a handle), 'x' a cusp (a point of the rim), 'n' an open funnel (a line)
  //   v    where that copy is, in the picture (the page carries it along with every move it makes: D.carry)
  //   a    how far in it has come (0 to 1), goal: where that is going
  // While the pattern moves, the tags ride; when it rests (the page says so: o.rest), they are picked anew.
  const MAX_NAME_CARRY = 60;
  const tags = { list: [], fresh: true, picked: false, force: false, at: 0, carried: 0 };
  /** A picture with no names to put up (the sphere, the projected flat charts, a bad orbifold): none shown, none owed. */
  const clearTags = () => { tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false; };
  // Only carry settled point labels inside the region the full walk always
  // keeps (pattern.js, UHP_CORE_R). Re-match at least once a second at 60 Hz
  // so a long pan never relies on an unbounded product of camera matrices.
  D.canCarryNames = () => {
    if (D.kind !== 'H' || tags.fresh || tags.force || tags.carried >= MAX_NAME_CARRY) return false;
    const near = Math.cosh(Math.min(2.6, D.radius() - 0.05));
    return tags.list.every((t) => t.kind === 'p' && t.c && !t.c.port && t.a === t.goal &&
      t.v[2] >= 1 - 1e-9 && t.v[2] <= near && Math.abs(mdot(t.v, t.v) + 1) < 1e-8);
  };
  /** The page has moved the picture by the motion S (the hyperbolic plane): the names go with their copies. */
  D.carry = (S) => { for (const t of tags.list) t.v = apply(S, t.v); tags.picked = false; };
  /** ... or by a slide of the flat plane. */
  D.carryFlat = (dx, dy) => { for (const t of tags.list) if (t.kind === 'p') t.v = [t.v[0] + dx, t.v[1] + dy, 1]; tags.picked = false; };
  /** ... or by any motion of the flat plane (a turn under two fingers): at(point) is where the point comes to. */
  D.carryFlatBy = (at) => { for (const t of tags.list) if (t.kind === 'p') t.v = at(t.v); tags.picked = false; };
  /** The pattern has changed under the names (a slider): they are picked anew when it rests. */
  D.namesMoved = () => { tags.picked = false; tags.carried = MAX_NAME_CARRY; };
  /** Another surface, or a jump of the picture: the names are put up afresh, at once. */
  D.resetNames = () => { labelTracker.reset(); tags.list = []; tags.fresh = true; tags.picked = false; };
  /** The next picture shows the names as they will stand at rest, at once (for a picture that is to be read). */
  D.settleNames = () => { tags.force = true; };
  /** Is a name still coming up or going? Is a pick still owed (the pattern has moved and not yet rested)? */
  D.fading = () => tags.list.some((t) => t.a !== t.goal);
  let apart = false;
  /** `draw`, for a picture that is no frame of the page's (torus-print.js, paintFine): the names, and what a frame goes by of the last one, are as they were when it is done. */
  D.apart = (draw) => {
    const { list, ...had } = tags, names = list.map((t) => ({ ...t }));
    apart = true;
    try { return draw(); } finally { apart = false; Object.assign(tags, had, { list: names }); }
  };
  D.namesPending = () => !tags.picked || tags.force || tags.list.some((t) => t.a !== t.goal);

  /** What the last picture marked (for the checks): { n: { order: how many shapes }, big: { order: the largest, { x, y, r, ang } in CSS px }, dots }. */
  D.marks = () => {
    if (drew.pendingMarkStats) {
      drew.markStats = computeMarkStatsFromArgs(drew.pendingMarkStats);
      drew.pendingMarkStats = null;
    }
    return drew.markStats;
  };
  /**
   * What of the group's marks the last picture was handed to draw (for the checks; WebGL2 and the 2D path draw from
   * the same lists): { off: the marks' key is off, cones: points with a mark, lit: more of all these, those of a generator that is lit (gen-omit.js), mirrors, crosses: lines of crosscaps,
   * segs: a crown's stretches of mirror, glides, ideal: dots of points at infinity }. Where a flat surface's whole plane is in the
   * picture, those of one cell of its lattice, a family of parallel lines as one (flat-marks.js): there the painter lists no more.
   */
  D.marksShown = () => {
    const cell = drew.shownRef && drew.shownRef.cell;
    if (cell) {
      const of = (kind) => cell.lines.filter((l) => l.kind === kind).length, mirrors = of('mirror'), trans = of('slide'), lit = cell.points.filter((p) => p.lit).length;
      return { off: false, cones: cell.points.length - lit, lit: lit + of('lit'), lines: mirrors + trans, mirrors, crosses: 0, arcs: 0, trans, open: 0, segs: 0, glides: of('glide'), ideal: 0 };
    }
    const r = drew.shownRef, count = (a, key) => { let k = 0; if (a) for (const l of a) if (l[key] && !l.lit) k++; return k; }, lit = (a) => (Array.isArray(a) ? a.filter((l) => l?.lit).length : 0), len = (a) => (a ? a.length - lit(a) : 0);
    return r ? { off: r.off, cones: len(r.cones), lit: lit(r.cones) + lit(r.lines) + lit(r.segs), lines: len(r.lines), mirrors: count(r.lines, 'mirror'), crosses: count(r.lines, 'cross'), arcs: count(r.lines, 'arc'), trans: count(r.lines, 'trans'), open: count(r.lines, 'open'), segs: len(r.segs), glides: len(r.glides), ideal: len(r.ideal) } : null;
  };
  let markPen = () => 1, litSize = null;
  /**
   * How many times as large as at zoom 1 the pane's last picture has the marks of the group and its mirrors: the zoom of a wallpaper is a magnifying glass (chain-gl-layers.js, pen; domain-cell.js, packMarks), but over a print on a canvas of its own they keep their size, as on every other surface. 1 as well
   * where none are shown. On the round charts a mirror is so much wider at the most, and less where all is smaller: k, how many px a unit of the plane has there. What is lit is laid over them, and is no smaller (tc-over.js)
   */
  D.markPen = (k) => markPen(k);
  /** How large the pane laid the marks of a turn of the plane that is lit in that picture (gen-omit.js): (p) → the radius of one at the point p of the picture, px, less where they go out, or a little more where it does not know which they are; null: it laid none, or it is another geometry. */
  D.litSize = () => litSize;
  /** How the last picture drew its commas (for the checks): { round: copies drawn as curves, plain: with straight sides, sizes: how large each feature's print is }. */
  D.commaStats = () => drew.commaStats;
  /** For the checks: the names as last drawn. */
  D.names = () => tags.list.map((t) => ({ kind: t.kind, f: t.f, x: t.x, y: t.y, a: t.a, goal: t.goal, seen: t.seen }));

  /** Has a zoom a shutter as the picture stands? (Past 16 times too, since Mon 28 Dec 2026: chain-gl-deep.js) */
  D.exposesZoom = (kind = D.kind) => kind === 'H' || kind === 'S' || kind === 'E';

  /**
   * A frame's motion with the zoom made since the frame drawn before it (`zoomLog`, and its way on the screen), where
   * a zoom has a shutter (`shuts`); and the frame noted as drawn at the zoom it has. Every frame the pane shows goes
   * through here, the ones that are the last picture moved (reprojectGL) too: until Sat 12 Dec 2026 those neither had
   * the zoom's shutter nor were noted, so that the frame after one took two frames' zoom for its own, and the Weave
   * stood sharp and soft by turns as a zoom began. On a round chart a zoom about a point carries the chart's middle along,
   * and `zoomAbout` is that point, CSS px from the middle: there the picture stands still, and everything goes away from it.
   */
  function withZoomStep(motion, shuts, kind, chartKey, model) {
    if (apart) return motion;
    // (put aside, the disc is laid nearer or farther for the figure that reads it, and no hand has zoomed: until Thu 24 Dec 2026 the Pebbles and the Kagome were smeared from the middle outward for one
    // picture, at the place of Unfold where the figure goes over from the tile's own picture to the Pattern's)
    const stepped = aside ? motion : zoomStep(motion, shuts, kind, chartKey, model);
    // Advance the Cut meter on the same frame boundary, even when this
    // picture has no labels. Never compare across a change of surface.
    if (drawn.model !== model) labelTracker.reset();
    labelTracker.begin(kind, chartKey, W, H);
    came = kind === 'H' && (deepState || passed) && stepped?.zoomAbout ? { by: Math.exp(-stepped.zoomLog), x: (deepState ? 0.5 * W : cx) + stepped.zoomAbout[0], y: (deepState ? 0.5 * H : cy) + stepped.zoomAbout[1] } : null;
    passed = false;
    drawn = { log: logZoom, cx, cy, kind, chart: chartKey, model, deep: !!deepState }; zoomed = noZoom;
    return stepped;
  }
  /** The motion with that zoom in it, over the step and no longer, and nothing noted: for the pane of the Commas, which draws just before this one (page-loop.js, syncPane). */
  D.zoomStep = (motion) => {
    ensureSize();
    const m = zoomStep(motion, D.exposesZoom('H'), 'H', 'disc', drawn.model), span = m?.zoomLog ? exposureSpan(m) : 0;
    return span ? { ...m, open: span, zoomTravelPx: (m.zoomTravelPx * span) / m.open } : m;
  };
  function zoomStep(motion, shuts, kind, chartKey, model) {
    // (past 16 times by the pane's middle, whose way is a hand's alone)
    const was = drawn, made = zoomed, inDeep = !!deepState && kind === 'H', grew = logZoom - was.log || 0, dx = inDeep ? made.x : cx - was.cx, dy = inDeep ? made.y : cy - was.cy;
    // (a hand that takes the whole picture along, shiftBy: exposure.js has its way as a zoom's. A flat surface's globes, which may have their middle far outside, are told from a place of the pane, wentAt)
    const globe = kind === 'E' && roundRim(kind, chartKey), from = globe ? intoPane(cx, cy, W, H) : MIDDLE, went = wentAt(grew, dx, dy, ...from), zoomLog = zoomOrSlide(grew, ...went, (globe || inDeep ? 0 : 2 * Rpx) + W + H);
    // (a picture that no hand has brought into the deep camera or out of it, passDeep, is another one, and stands sharp)
    if (was.deep !== !!deepState && Math.abs(zoomLog) > 1e-4) return null;
    // (only the zoom that a hand made, and the whole of it: Reload under Play takes the zoom back at once, and that is no way to show.
    // And a middle that went anywhere but with that zoom belongs to a pane of another size)
    if (!shuts || !(D.shutter > 0) || Math.abs(zoomLog) <= 1e-4 || Math.abs(grew - made.log) > 1e-6 || Math.hypot(dx - made.x, dy - made.y) > 0.25
      || was.kind !== kind || was.chart !== chartKey || was.model !== model) return motion;
    const given = motion && motion.open > 0 ? motion : { kind, X: { k: 0, br: 0, bi: 0 }, open: D.shutter / 60, step: 1 / 60, shutter: D.shutter, frameT: 1 / 60, tent: true, passes: 2, taps: 12 };
    // (round: a chart whose middle a zoom about a point carries along, as a ball's and the flat plane's two globes)
    // (and past 16 times every chart: there the place is told from the pane's middle)
    const grown = 1 - Math.exp(-zoomLog), round = inDeep || (kind === 'E' ? roundRim(kind, chartKey) : !straightRim(chartKey)), plane = kind === 'E' && !round, [ox, oy] = inDeep ? [0.5 * W, 0.5 * H] : [cx, cy];
    const zoomAbout = round ? went.map((v, i) => from[i] - v / grown) : null, px = round ? ox + zoomAbout[0] : 0, py = round ? oy + zoomAbout[1] : 0;
    // (how far the farthest thing in sight goes: the far side of the disc, or of the window; over the whole time that the shutter is open, as the way of a slide is given)
    const zoomVisR = round ? Math.min(kind !== 'S' && !isStripChart(chartKey) || isSphereDiscChart(chartKey) ? Rpx + Math.hypot(...zoomAbout) : Infinity, Math.hypot(Math.max(px, W - px), Math.max(py, H - py)))
      : Math.min(plane ? Infinity : Math.hypot(0.5 * W, isHalfPlane(chartKey) ? H : 0.5 * H), 0.46 * Math.hypot(fitWidth(), H));
    const zoomTravelPx = Math.abs(grown) * zoomVisR * (given.open / (given.step > 1e-6 ? given.step : 0.5 * given.open));
    if (Math.max(zoomTravelPx, plane ? Math.hypot(dx, dy) : 0) < 1.5) return motion;
    const out = { ...given, zoomLog, zoomTravelPx, zoomAbout };
    // (a rosette in the plane is kept by its point, and a zoom about the hand carries that along, as it carries a disc's middle: to the plane's shutter it is a slide)
    if (plane && (dx || dy)) out.X = eLog(eMul(eExp(given.X, given.step), [1, 0, (Math.exp(zoomLog) * dx) / D.scaleE, (-Math.exp(zoomLog) * dy) / D.scaleE]), given.step);
    return out;
  }

  /**
   * The frame's record, kept by the disc and filled by each draw, so that a draw makes no object to hand its names on:
   * D.draw's own names that its four worlds read (the walk, drawSphere, drawProjected, drawPlane, below it); the
   * projected world's names that its GL try reads; the answers of the plane's GL try, for its pieces after it; and
   * what a world hands its painters (the rows below it): which world draws (a painter of two worlds asks), the
   * sphere's scene, view and count, and where chain-gl drew it the scene its marks are of and its chart, the ring's
   * shutter, the 2D shutter's scale and overlay, the plane's GL options and what it asks chain-gl to draw.
   */
  const f = {
    G: null, lod: 0, drsTier: 0, fastLod: false, chart: '', uhpAngle: 0, isUhp: false, isBand: false, isKlein: false, isRadial: false, isDisc: false,
    dark: false, ground: '', ink: '', edge: '', isFluid: false, marksOff: false, effMotion: null, underPaint: null,
    over: false, sc: null, n: 0, selC: null, selK: null, byF: null, chosen: false, conesShown: null, linesShown: null,
    segsShown: null, glidesShown: null, idealShown: null, RIB: 0, hasAnyWeaveE: false, hasAnyCollarE: false,
    euclidBaseOpts: null, usedGL: false, glWeave: false, glCommas: false, funnels: null, showRungs: false,
    hasRingOrder: false, glInfo: null, glDrewCones: false, glDrewLines: false, glDrewSegs: false,
    world: '', scS: null, viewS: null, nS: 0, omitS: null, refSc: null, marksRefSc: null, useViewOnRef: false, Gs: null,
    blur: null, ringBase: '', hasRingBase: false, patScale: 1,
    p2d: null, commonGLOpts: null, glChain: false, glKagome: false, o: null, Ge: null, viewE: null, onTop: false, ringGoes: false, tintOver: false,
  };
  /** What the pane's plan is told of a frame (src/plan-pane.js planPane): plain facts, filled by each draw. */
  const view = {
    kind: '', euclidChart: '', isFluid: false, sphereCanonScene: false, chainReady: false, rendersSphere: false,
    over: false, hasAnyWeaveE: false, hasAnyCollarE: false, useDomainGL: undefined, wallpaper: false, marksShown: false, underPaint: false, underLent: false, underMesh: false,
    motion: null, marksOff: false, chosen: false, preview: false, hasNames: false,
    hasAnyWeave: false, hasAnyCommas: false, commasGl: false, hasAnyCollar: false, tags: 0, hasRingOrder: false,
    showRungs: false, hasSelOverlay: false, funnels: false, motionOpen: false, woven: undefined, weaveGl: false,
    commasGlRest: false, effMotion: null, chartScale: 0, exposeGenerators: undefined, usedGL: false, waits: false,
  };
  /** What the plane's GL drew and what #c2 would lay over it, for its rim's choice (src/plan-pane.js planOverlay). */
  const planeDrew = {
    usedGL: false, glDrewCones: false, glDrewLines: false, glDrewSegs: false, glInfo: null,
    marksOff: false, conesShown: null, linesShown: null, glidesShown: null, segsShown: null,
    captureSharp: undefined, kind: '', over: false, showRungs: false, preview: null, rest: true, names: null, tags: 0,
    tagsFresh: false, tagsForce: false, hasRingOrder: false, hasSelOverlay: false,
  };
  /**
   * The questions the pane's plan asks (src/plan-pane.js), each answered of the frame in hand where the old lines asked
   * it: whether chain-gl can draw the collar's strands (canUseChainGL walks it); the folding pass made, the first time it
   * is asked for; whether it can be asked and render, or render and is ready (the row's caps); whether the shutter for a
   * finished picture opens on the ring's turn, or on the plane's motion; whether the collar is outlines alone; how far the
   * frame's motion, with its zoom's step, carries a point (px on a flat plane, the chart's unit on the hyperbolic one).
   */
  const questions = {
    collarGL: () => canUseChainGL(f.o.collar),
    'folding.pass': () => { ensureDomainGLPass(); },
    'folding.asks': () => !!(domainGLPass && domainGLPass.canRender && domainGLPass.render),
    ringOpens: () => chainGL.opens2D(ringShutter(f.o)),
    roundOpens: () => chainGL.opens2D(roundShutter()),
    'folding.ready': () => P.get('folding').caps(),
    outlineOnly: () => isOutlineOnlyCollar(f.o.collar),
    effTravelE: () => eMaxTravelPx(f.effMotion.X, f.effMotion.open, W, H, cx, cy, D.scaleE),
    effTravelPsu: () => psuMaxTravel(f.effMotion.X, f.effMotion.open),
    shutterOpens: () => chainGL.opens2D(planeShutter(f.o)),
  };
  /** What chain-gl's shutter for a finished picture (blurCanvas2D, opens2D) is told of the frame in hand: on the plane, and in the ring. */
  const planeShutter = (o) => ({ W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, deep: deepState, drsTier: f.drsTier, kind: o.kind, chart: f.chart, uhpAngle: f.uhpAngle, motion: f.effMotion, pictureKey: o.pictureKey });
  // (the ring's turn, how far its middle went, and a zoom are one motion of the plane that it lies in: chain-gl-geom.js, fillPlaneTapMats)
  const ringShutter = (o, motion = f.effMotion) => ({ W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: 'E', chart: 'plane', euclidChart: 'ring', euclidGeom: f.Ge, uhpAngle: 0,
    motion, travelPx: Math.hypot(ringTravelPx(motion.X, motion.open, f.Ge, W, H, cx, cy, 1.5, f.viewE?.[5] || 0) + Math.hypot(motion.X.br || 0, motion.X.bi || 0) * motion.open * D.scaleE, motion.zoomTravelPx || 0) });
  /** … and on the projective chart and Riemann's sphere, whose way that shutter works out by the chart's own geometry. */
  const roundShutter = () => ({ W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: 'E', chart: 'plane', euclidChart: D.euclidChart, euclidGeom: f.Ge, uhpAngle: 0, motion: f.effMotion });
  /** The pane's painters, one row each (src/pane-painters.js; their rows are added at the end of createDisc). */
  const P = createPainters();
  D.painters = P;
  D.draw = (o) => {
    drew.usedRimOnly = false; drew.sceneR = o.sceneR || 0;
    drew.unblurredMarks = false; f.tintOver = false;
    D.kind = o.kind;
    lastDrawFluidNoMarks = !!(o && o.fluid && !o.underPaint && o.marks === false && !o.exposeGenerators);
    drew.commaStats = { round: 0, plain: 0, sizes: o.commas && o.commas.size ? Array.from(o.commas.size) : [], maxSpanFrac: 0 };
    if (o.euclidSubtype !== undefined) D.setEuclidSubtype(o.euclidSubtype);
    if (o.riemannView !== undefined) D.setRiemannView(o.riemannView);
    if (o.chart !== undefined) {
      if (isSphereChartName(o.chart)) D.sphereChart = o.chart;
      else if (o.kind === 'E' && EUCLID_CHARTS.includes(o.chart)) setEuclidChart(o.chart);
      else D.chart = normChart(o.chart);
    }
    if (o.euclidChart !== undefined) setEuclidChart(o.euclidChart);
    if (o.sphereChart !== undefined) D.sphereChart = flatSphereDisc(o.sphereChart) ? o.sphereChart : normSphereChart(o.sphereChart);
    if (o.peircePan !== undefined) D.setPeircePan(o.peircePan);
    if (o.uhpAngle !== undefined) D.uhpAngle = Number.isFinite(o.uhpAngle) ? o.uhpAngle : 0;
    if (o.zoom !== undefined) D.setZoom(o.zoom);
    ensureSize();
    syncCenter();
    const G = geom();
    drawG = G;
    syncUhpViewport(G);
    const lod = Math.max(0, Math.min(1, o.lod || 0));
    const drsTier = o.drsTier || 0;
    const fastLod = lod >= 0.25;
    const collarFast = !!(o.collar && (o.collar.fast || (Array.isArray(o.collar) && o.collar.some((c) => c && c.fast))));
    drew.lod = lod;
    drew.drsTier = drsTier;
    drew.coarseCollar = collarFast || !!o.coarseCollar;
    const chart = hypChart(), uhpAngle = hypAngle(), isUhp = chart === 'uhp', isBand = chart === 'band', isKlein = chart === 'klein', isRadial = isRadialChart(chart) || isOfTubes(chart);
    // (isDisc: a point's place is the plain disc's. Past 16 times the picture has a camera of its own)
    const isDisc = !isUhp && !isKlein && !isBand && !isRadial && !G.deep;
    const { dark, ground, ink, edge } = themePalette(o);
    const isFluid = !!o.fluid;
    const marksOff = o.marks === false;
    const activeChartKey = o.kind === 'S' ? D.sphereChart : o.kind === 'E' ? D.euclidChart : chart;
    // (at every zoom: until Thu 24 Dec 2026 not up to 1.05 on the disc and on Klein's, where the last picture is shown again, moved, in
    // turn with a drawn one, and moved had the blur that the drawn one lacked)
    const zoomShuts = !o.over && D.exposesZoom(o.kind);
    // (past 16 times the picture has a shutter of its own: made at rest from three times on, and else on the way, for a hand goes there from ten times on in half a second)
    if (o.kind === 'H' && D.zoom > (o.rest === false ? 10 : 3) && !isRadial) chainGL?.prepareDeepShutter?.();
    const effMotion = withZoomStep(o.motion || null, zoomShuts, o.kind, activeChartKey, o.model || null);
    if (o.underPaint) o.shown = effMotion;            // (what a print with a canvas of its own exposes there on a ball: clocks-view.js, draw-view.js)
    // (what is laid over the picture on #c2 goes through a shutter of its own: pane-shutter.js. A rim that was laid so is laid anew)
    if (shutterOver(apart ? null : o, effMotion)) c2RimKey = '';
    f.G = G; f.lod = lod; f.drsTier = drsTier; f.fastLod = fastLod; f.chart = chart; f.uhpAngle = uhpAngle;
    f.isUhp = isUhp; f.isBand = isBand; f.isKlein = isKlein; f.isRadial = isRadial; f.isDisc = isDisc; f.dark = dark; f.ground = ground; f.ink = ink;
    f.edge = edge; f.isFluid = isFluid; f.marksOff = marksOff; f.effMotion = effMotion; f.o = o;
    const glass = o.kind === 'E' && D.euclidSubtype === 'wallpaper' && !isFluid && !o.over;
    if (!apart) {
      const most = glass && !marksOff ? Math.max(1, D.zoom) : 1, first = D.scaleE / D.zoom;
      markPen = most === 1 || D.euclidChart === 'plane' ? () => most : (k = Infinity) => Math.max(1, Math.min(most, k / first));
      litSize = null;
    }
    // which world draws, and the bad orbifold's and the sphere's painters in turn (src/plan-pane.js planPane)
    view.kind = o.kind; view.euclidChart = D.euclidChart; view.isFluid = isFluid; view.sphereCanonScene = !!o.sphereCanonScene;
    if (o.kind === 'S') tellChain(o, f);
    view.chainReady = !!(chainGL && chainGL.isReady()); view.rendersSphere = !!(chainGL && typeof chainGL.renderSphere === 'function');
    const plan = planPane(view);
    f.world = plan.world;

    // ---- Thurston bad orbifolds ('B'): lifted-cover holonomy obstruction diagram
    if (plan.world === 'bad') return walk(o, f, plan);

    // ---- Spherical orbifolds ('S'): 3D globe (orthographic), Stereographic, or Peirce Quincuncial
    if (plan.world === 'sphere') return drawSphere(o, f, plan);

    // o.underPaint(ctx): a print that has a canvas of its own under this one, and no fluid (the Clocks,
    // clocks-view.js). While the picture moves it is asked to draw itself onto the pattern's canvas here, so that it
    // goes through the picture's shutter with the marks, as every other print does (his note of Fri 11 Dec 2026,
    // 12:04, of the Clocks on 24∞: "I'm seeing a lot of ghosting").
    const underPaint = isFluid && !o.over && typeof o.underPaint === 'function' ? o.underPaint : null;
    if (isFluid) {
      if (chainGL && !underPaint) chainGL.setVisible(false);
      drew.renderPath = ROWS['2d'].path;
      if (o.fluidOverlaySkip) { f.underPaint = underPaint; tellChain(o, f); return; }
    }
    // o.over: the print is drawn by the pane under this canvas; here only what is said about it (what is chosen, the
    // names, the cuts as lines, what Cut would do)
    const over = !!o.over;
    const sc = o.scene, n = o.colors.length && o.names ? o.names.length : o.collar.length, selC = (o.sel && o.sel.cones) || new Set(), selK = (o.sel && o.sel.cuts) || new Set();
    const byF = Array.from({ length: n }, () => []);
    for (const c of sc.cones) byF[c.f].push(c);
    // (what of the scene is drawn as marks: all of it; or, with the marks off, what the scissors have chosen)
    const lit = o.mark || null, chosen = marksOff && (selC.size > 0 || selK.size > 0 || !!(lit && lit.size));
    let conesShown = !marksOff ? sc.cones : chosen ? sc.cones.filter((c) => selC.has(c.f) || !!(lit && lit.has(c.f))) : NONE;
    // (with the marks off no line of the group is drawn, a dashed one no more than a mirror's: his notes of Sat 5 Dec
    // 2026, of 2*32 and of the friezes in the Jets, "marks like this are only drawn when I turn on the generator
    // visualization setting". Until then the arcs of a surface and the open edges of a frieze stayed, dashed.)
    // (the open edges of a frieze are no longer drawn as lines at all: his note of Mon 7 Dec 2026, 17:02, "I don't
    // understand what this dashed line means. Does it need to be there? It's not a generator". They stay in this
    // list for the tint beyond the band, which goes with the marks.)
    const its = (list, kind) => (!marksOff || !list ? list || null : (selK.size ? [...list].filter((l) => isChosenLine(selK, l, kind)) : null));
    let linesShown = !marksOff || !sc.lines ? sc.lines || null : sc.lines.filter((l) => isChosenLine(selK, l));
    if (linesShown && sc.mirrorsUnder) linesShown = linesShown.filter((l) => !l.mirror);                 // (they are in the print's own picture: clocks-fold-gl.js)
    // (with the marks off a flat surface shows what is chosen of its stretches and its glides as well, as it does of its lines)
    let segsShown = marksOff && o.kind !== 'E' ? null : its(sc.segs, 'mirror'), glidesShown = marksOff && o.kind !== 'E' ? null : its(sc.glides, 'cross');
    if (!marksOff && o.omitGen && o.omitGen.omit) {
      const filtered = filterMarksForOmit(o.omitGen.omit, o.omitGen.fromMat, {
        cones: conesShown, lines: linesShown, segs: segsShown, glides: glidesShown, selC, selK, lit,
      });
      conesShown = filtered.cones;
      linesShown = filtered.lines;
      segsShown = filtered.segs;
      glidesShown = filtered.glides;
      if (o.kind === 'E' && !apart && !over && o.omitGen.omit.hasCentre) {
        // (where the folding painter lays a whole plane its scene lists none of them: a mark has no more room than MARK_UNIT anyway. On the plane itself they shrink with a zoom as well)
        const f = conesShown?.find((c) => c?.lit)?.f, Ge = D.euclidGeom(), { scaleE } = D, flat = D.euclidChart === 'plane', kRef = markRefScale('E', Ge, scaleE, !isFluid), unit = (o.markUnit && o.markUnit[f]) || MARK_UNIT, pen = !glass ? 1 : flat ? D.zoom : markPen();
        litSize = (p) => { const { r, alpha } = plainMarkSize(flat ? scaleE : euclidScaleAt(Ge, p), kRef, unit, o.mark || null, markMost(W, H), pen); return r * alpha; };
      }
    }
    const idealShown = !marksOff ? sc.ideal || null : chosen && sc.ideal ? sc.ideal.filter((c) => selC.has(c.f)) : null;
    drew.shownRef = { off: marksOff, cones: conesShown, lines: linesShown, segs: segsShown, glides: glidesShown, ideal: idealShown };
    const RIB = o.ribbon || 0.075;
    f.underPaint = underPaint; f.over = over; f.sc = sc; f.n = n; f.selC = selC; f.selK = selK; f.byF = byF;
    f.chosen = chosen; f.conesShown = conesShown; f.linesShown = linesShown; f.segsShown = segsShown;
    f.glidesShown = glidesShown; f.idealShown = idealShown; f.RIB = RIB;
    tellChain(o, f);
    view.chainReady = !!(chainGL && chainGL.isReady());                  // (for this picture, now that it has been told of it)

    if (plan.world === 'projected') return drawProjected(o, f);
    return drawPlane(o, f);
  };

  /**
   * Where each entry of a print that is laid tile by tile stands (the Quotient, the Pants: collar.byTile), for a painter
   * that takes a print's copies entry by entry: the copies of each, or null where the print is laid by features.
   * (byPar: the print has an entry for a pair of pants' front tiles and another, that many further on, for its back
   * tiles: the Pants layer, whose ready-made cuts lie otherwise in the two. pants-print.js)
   */
  function copiesByTile(o, sc) {
    const C = o.collar && o.collar.byTile && sc.tiles && o.model && o.model.geo ? o.model.geo.C : null;
    if (!C) return null;
    const out = Array.from({ length: o.collar.length }, () => []), back = o.collar.byPar | 0;
    for (const t of sc.tiles) {
      if (!t || t.y < 0 || !C[t.y]) continue;
      const k = back && t.par ? t.y + back : t.y;
      if (k >= out.length) continue;
      const T = t.Mc || (t.M ? mul(t.M, C[t.y]) : (t.Ma ? mul(t.Ma, C[t.y]) : null));
      if (T) out[k].push({ f: k, T, p: [T[2], T[5], T[8]] });
    }
    return out;
  }

  /**
   * A world's walk (src/plan-pane.js): the rows the plan tries in turn, the first that draws ending it, and the plan's
   * last row where none did. The bad orbifold's world is its walk alone (its one row, bad); the sphere's begins with what
   * its two rows share (drawSphere).
   */
  function walk(o, f, plan) {
    for (const name of plan.tries) if (P.get(name).draw(o, f)) return;
    P.get(plan.last).draw(o, f);
  }

  /**
   * The globe's phone rules, one for each choice it controls (src/plan-pane.js leaves them here: they read the screen).
   * phoneForGlobeDraw: whether chain-gl's renderSphere is told it draws on a phone, a small screen, or a coarse pointer
   * in a small window. phoneForGlobeWarm: the same for its warmSphereMarks, a small window. Not one rule (spec-painters.md,
   * section 8): his to decide (disc-13). Each is the old expression, word for word.
   */
  const phoneForGlobeDraw = () => typeof window !== 'undefined' && (
    (typeof screen !== 'undefined' && Math.min(screen.width || 9999, screen.height || 9999) <= 500) ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500)
  );
  const phoneForGlobeWarm = () => typeof window !== 'undefined' && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500;

  /** The row 'bad': a bad orbifold's diagram on #c2. D.draw's lines of that world as they stood. */
  function rowBad(o, f) {
    const { dark, ground, ink } = f;
    clearTags();
    forgetDomain();
    if (chainGL) chainGL.setVisible(false);
    drew.renderPath = ROWS.bad.path;
    drew.patScale = 1.0;
    openBase();
    spherePainter.paintBad(ctx, { o, W, H, cx, cy, Rpx, dark, ground, ink });
    return true;
  }

  /**
   * D.draw's world of a spherical orbifold ('S'): the globe, the stereographic and Peirce's charts, the projective
   * and equal-area discs. What its two painters share; then its walk (the plan's rows: sphere-gl where chain-gl can
   * draw the sphere, and sphere-2d last).
   */
  function drawSphere(o, f, plan) {
    forgetDomain();
    clearTags();
    const scS = o.scene, viewS = o.sphereView || (scS && scS.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
    f.scS = scS; f.viewS = viewS; f.nS = featureCount(o);
    f.omitS = !f.marksOff && o.omitGen && o.omitGen.omit ? o.omitGen : null;

    walk(o, f, plan);
  }

  /** The scene whose marks are drawn: without those left out by f.omitS, which are looked for in the picture's frame or, in the canon's scene, in its own. */
  const sphereMarksSc = (f, sc, isCanon) => (!sc || !f.omitS ? sc : sphereSceneWithout(sc, f.omitS.omit, isCanon ? null : f.omitS.fromMat));
  /** What of it is shown (D.marksShown): with the marks off, none; and none of it counted yet. */
  function setSphereShown(f, ref) {
    const { marksOff } = f;
    drew.shownRef = { off: marksOff, cones: marksOff ? null : ref && ref.cones, lines: null, segs: marksOff ? null : ref && ref.segs, glides: marksOff ? null : ref && ref.glides, ideal: null };
    drew.pendingMarkStats = null;
    drew.markStats = { n: {}, big: {}, dots: 0 };
  }
  /** What the kept rim of the sphere's round charts depends on. */
  const sphereRimKey = (dark) => `${D.sphereChart}|${W}|${H}|${dpr}|${cx.toFixed(1)}|${Rpx.toFixed(2)}|${dark}`;
  /**
   * chain-gl has drawn the sphere (the two rows below ask it, each in its own words): its marks shown and counted, from
   * the picture's scene, or from the canon's, which the view still has to turn (f.useViewOnRef).
   */
  function countSphereGL(o, f) {
    standIn.leave();
    const { marksOff, scS, viewS } = f;
    drew.renderPath = ROWS['sphere-gl'].path;
    drew.patScale = 1.0;
    const refSc = scS && scS.cones && scS.cones.length ? scS : o.sphereCanonScene;
    const useViewOnRef = refSc === o.sphereCanonScene;
    const marksRefSc = sphereMarksSc(f, refSc, useViewOnRef);
    setSphereShown(f, marksRefSc);
    const Gs = D.sphereChart === 'globe' ? null : sphereGeom();
    spherePainter.computeSphereGLMarkStats({ o, refSc: marksRefSc, useViewOnRef, viewS, sphereChart: D.sphereChart, G: Gs, W, H, cx, cy, Rpx, marksOff, markStats: drew.markStats });
    f.refSc = refSc; f.marksRefSc = marksRefSc; f.useViewOnRef = useViewOnRef; f.Gs = Gs;
  }
  /** ... and #c2 over it (src/plan-pane.js planOverlay): its rim alone, kept from frame to frame, or the names, and the marks unless they are in chain-gl's picture (skipMarksDraw). */
  function layOverSphereGL(o, f, skipMarksDraw) {
    const { dark, ground, ink, edge, isFluid, viewS, nS, refSc, marksRefSc, useViewOnRef, Gs } = f;
    const hasNamesS = hasNames(o);
    // (chain-gl's picture of a globe has the rim in it. Over a fluid it has the marks alone, and the rim is that of the rest,
    // rowSphere2D: from 17 to 24 Dec 2026 the globe's went out in every turn, and Lambert's disc, which has none there, got one)
    const rim = isFluid ? D.sphereChart === 'globe' || D.sphereChart === 'projdisc' : flatSphereDisc(D.sphereChart);
    if (planOverlay('sphere', { skipMarksDraw, hasNamesS }) === 'rim') {
      const rimKey = rim ? sphereRimKey(dark) : `SGL|${W}|${H}|${dpr}`;
      if (c2RimKey !== rimKey) {
        resetBaseCtx();
        if (rim) spherePainter.drawSphereDiscRim(baseCtx, cx, cy, Rpx, dark, D.sphereChart === 'projdisc');
        c2RimKey = rimKey;
      }
      return;
    }
    openBase();
    spherePainter.paintSphereGLOverlay(ctx, { o, refSc, marksRefSc, useViewOnRef, viewS, nS, sphereChart: D.sphereChart, G: Gs, W, H, cx, cy, Rpx, dark, ground, edge, ink, skipMarksDraw, hasNamesS, rim, commaStats: drew.commaStats, markStats: drew.markStats });
  }

  /**
   * The row 'sphere-gl': chain-gl draws the sphere (renderSphere); then #c2 keeps its rim alone, or the marks and the
   * names are laid over it. True where chain-gl drew.
   */
  function rowSphereGL(o, f) {
    const { dark, ground, ink, edge, marksOff, viewS } = f;
    const drewSphereGL = chainGL.renderSphere({
      o: { ...o, ground, edge, ink, mirrorInk: o.mirrorInk || mirrorInk(dark, false) },
      canonScene: o.sphereCanonScene, viewS, W, H, fitW: fitWidth(), dpr, cx, cy, Rpx, RpxBase,
      sphereChart: D.sphereChart, peircePan: o.peircePan || D.peircePan, zoom: o.zoom || D.zoom,
      worn: !!aside && opens, motion: f.effMotion, isPhone: phoneForGlobeDraw(),
    });
    if (!drewSphereGL) return false;
    countSphereGL(o, f);
    if (o.sphereCommas && o.sphereCommas.polys) { drew.commaStats.round = o.sphereCommas.polys.length; drew.commaStats.plain = 0; }
    const sphereInfo = chainGL.blurInfo ? chainGL.blurInfo() : null;
    const sphereBlurActive = !!(sphereInfo && sphereInfo.blurActive && sphereInfo.marksInTex !== false);
    const skipMarksDraw = marksOff || sphereBlurActive;
    drew.unblurredMarks = !!(!skipMarksDraw && sphereInfo && sphereInfo.blurActive);
    layOverSphereGL(o, f, skipMarksDraw);
    return true;
  }

  /**
   * The row 'sphere-2d': the sphere's charts painted on #c2, the rim kept from frame to frame where nothing on it moves;
   * or, over a fluid that turns, its marks by chain-gl, through the shutter. Who exposes the print exposes the marks over
   * it: the Clocks, the Scrolls and Draw (o.underPaint) have a shutter of their own, which takes them from #c2, and its
   * canvas is opaque and lies over chain-gl's. From 17 to 23 Dec 2026 chain-gl had these prints' marks too, and nobody saw
   * them ("the generators disappear while I'm turning": his note of Wed 23 Dec, 12:51).
   */
  function rowSphere2D(o, f) {
    const { dark, ground, ink, edge, isFluid, marksOff, scS, viewS, nS } = f;
    if (isFluid && !o.underPaint && !marksOff && o.exposeGenerators !== false && !o.captureSharp && !o.fluidOverlaySkip && f.effMotion && f.effMotion.open > 0 && chainGL && chainGL.isReady() && typeof chainGL.renderSphere === 'function' && o.sphereCanonScene) {
      const drewFluidSphereGL = chainGL.renderSphere({
        o: { ...o, fluid: true, fluidMarks: true, ground, edge, ink, mirrorInk: o.mirrorInk || mirrorInk(dark, true) },
        canonScene: o.sphereCanonScene, viewS, W, H, fitW: fitWidth(), dpr, cx, cy, Rpx, RpxBase,
        sphereChart: D.sphereChart, peircePan: o.peircePan || D.peircePan, zoom: o.zoom || D.zoom,
        motion: f.effMotion, isPhone: phoneForGlobeDraw(),
      });
      const sphereInfo = drewFluidSphereGL && chainGL.blurInfo ? chainGL.blurInfo() : null;
      if (drewFluidSphereGL && sphereInfo && sphereInfo.blurActive && sphereInfo.marksInTex !== false) {
        countSphereGL(o, f); marksOnly = true;
        const { marksRefSc, useViewOnRef } = f;
        const zLimS = D.sphereChart === 'globe' ? 0 : (D.sphereChart === 'projdisc' ? -0.02 : (D.sphereChart === 'lambert' ? -0.995 : -1.1));
        const hasConesS = !!(marksRefSc && marksRefSc.cones && marksRefSc.cones.some((c) => {
          if (!c || !c.p) return false;
          if (zLimS <= -1) return true;
          const pz = useViewOnRef && viewS ? (viewS[6] * c.p[0] + viewS[7] * c.p[1] + viewS[8] * c.p[2]) : c.p[2];
          return pz >= zLimS;
        }));
        const hasMarksS = !!(hasConesS || (marksRefSc && ((marksRefSc.mirrors && marksRefSc.mirrors.length) || (marksRefSc.segs && marksRefSc.segs.length) || (marksRefSc.glides && marksRefSc.glides.length))));
        layOverSphereGL(o, f, true);
        o.onGeneratorDraw?.(hasMarksS, true, null);
        return true;
      }
    }
    if (chainGL) chainGL.setVisible(false);
    drew.renderPath = ROWS['sphere-2d'].path;
    drew.patScale = 1.0;
    const scSMarks = sphereMarksSc(f, scS, false);
    // The globe (or projective/Lambert disc) turns under a fixed rim. When the print has its own canvas
    // and no marks or names are visible, the rim (or empty overlay) is cached across frames. (On Lambert's disc a fluid has none.)
    // (over a print with a shutter of its own it is none that is kept while a hand zooms the ball or takes it along: it goes with it then, and is laid by D.strokeBallRim, once that shutter has opened. Here it would
    // stand sharp, and as the ball grew smaller the ends of the scrolls came out over it)
    const isDiscRimChart = isSphereDiscChart(D.sphereChart), rimGoes = !!o.underPaint && !!f.effMotion?.zoomLog;
    const rimKey = isDiscRimChart && isFluid && !o.fluidOverlaySkip && marksOff && !hasNames(o) && !rimGoes ? sphereRimKey(dark) + (o.underPaint ? '|copies' : '') : '';
    if (rimKey && c2RimKey === rimKey) { setSphereShown(f, scSMarks); return true; }
    openBase();
    // (what goes through a print's own shutter is #c2, and the rim does not turn with the ball: D.strokeBallRim)
    const rim = !o.underPaint || !!rimKey;
    rimLeft = rim ? null : { dark };
    if (D.sphereChart !== 'globe') {
      setSphereShown(f, scSMarks);
      spherePainter.paintSphereProjected(ctx, sphereGeom(), o, { ground, edge, ink, dark, isFluid, marksOff, rim, commaStats: drew.commaStats, markStats: drew.markStats });
      c2RimKey = rimKey;
      return true;
    }
    if (isFluid && o.fluidOverlaySkip) return true;
    setSphereShown(f, scSMarks);
    spherePainter.paintSphereGlobe(ctx, { o, scS, viewS, nS, W, H, cx, cy, Rpx, dark, ground, edge, ink, isFluid, marksOff, rim, commaStats: drew.commaStats, markStats: drew.markStats });
    c2RimKey = rimKey;
    return true;
  }
  let rimLeft = null;                                    // (the theme of a ball that #c2 has no rim of yet)
  /**
   * The rim of a ball's round picture, over what #c2 holds, where rowSphere2D has left it out: the page asks for it once the
   * print has taken #c2 through its shutter, or left it (page-copies.js). Exposed with the marks it was soft, and a quarter
   * of its light was gone, as long as the ball turned; with the marks off it stood.
   */
  D.strokeBallRim = () => {
    const left = rimLeft;
    rimLeft = null;
    if (!left || !isSphereDiscChart(D.sphereChart)) return;
    baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    spherePainter.drawSphereDiscRim(baseCtx, cx, cy, Rpx, left.dark, D.sphereChart === 'projdisc');
  };

  /**
   * D.draw's world of a flat surface in a chart other than the plane ('E'): what its rows share, and its rows as the plan
   * has them (src/plan-pane.js planFlat): the folding pass where it can draw the chart; else, in the ring while it
   * turns, the print's own mesh, then the picture made on the pool, through chain-gl's shutter; else the plan's last row.
   */
  function drawProjected(o, f) {
    const { lod, drsTier, dark, ground, ink, edge, isFluid, marksOff, underPaint, over, sc, n, selC, selK, byF } = f;
    const { conesShown, linesShown, segsShown, glidesShown, RIB } = f;
    clearTags();
    const Ge = D.euclidGeom();
    const hasAnyWeaveE = !!(o.weave && o.weave.length);
    const hasAnyCollarE = !!(o.collar && o.collar.length);
    const viewE = o.view || (o.model && o.model.st && o.model.st.view) || (sc && sc.view) || null;
    const euclidBaseOpts = {
      W, H, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, dpr, dark, ground, edge, ink,
      mirrorInk: o.mirrorInk || null, ribbon: RIB,
      euclidGeom: Ge, euclidChart: D.euclidChart, euclidSubtype: D.euclidSubtype,
      view: viewE, scene: sc, byF, n, colors: o.colors, orders: o.orders || null,
      markUnit: o.markUnit || null, selC, selK, mark: o.mark || null, marksOff,
      conesShown, linesShown, segsShown, glidesShown,
      collar: o.collar || NONE, commas: o.commas || null, weave: o.weave || null, woven: !!o.woven, print: o.print, model: o.model || null,
      names: o.names || null, over,
      preview: o.preview || null, cutInk: o.cutInk || null,
      levelGap: o.levelGap || 0, lod,
      onGeneratorDraw: o.onGeneratorDraw,
      markStats: drew.markStats, commaStats: drew.commaStats,
    };
    f.hasAnyWeaveE = hasAnyWeaveE; f.hasAnyCollarE = hasAnyCollarE; f.euclidBaseOpts = euclidBaseOpts;
    f.Ge = Ge; f.viewE = viewE;
    view.over = over; view.hasAnyWeaveE = hasAnyWeaveE; view.hasAnyCollarE = hasAnyCollarE; view.useDomainGL = o.useDomainGL;
    view.underPaint = !!underPaint; view.underLent = !!o.underLent; view.underMesh = !!o.underMesh; view.motion = f.effMotion; view.marksOff = marksOff;
    view.wallpaper = D.euclidSubtype === 'wallpaper'; view.marksShown = !marksOff && !o.fluidOverlaySkip;
    view.chosen = f.chosen; view.preview = !!o.preview; view.hasNames = hasNames(o);
    const plan = ask(planFlat(view), questions);
    f.marksAlone = plan.marks; f.onTop = false;
    if (plan.round ? blurRound(o, f, plan) : (plan.folding || plan.marks) && P.get('folding').draw(o, f)) return;
    forgetDomain();
    drew.renderPath = ROWS['flat-2d'].path;
    // (zoomed, or taken along whole, the ring goes with all that is about it, and the ground's tint through the shutter too)
    f.ringGoes = !!(f.effMotion && f.effMotion.zoomLog);
    // (what #c2 has over a ring that turns in the shutter: the tint of the ground beyond the strip, if the strip is open, and nothing else. layRingBase)
    f.ringBase = `ring|${dark ? 1 : 0}|${(linesShown || NONE).filter((l) => l && l.open).length}`;
    f.hasRingBase = c2RimKey === f.ringBase;
    c2RimKey = '';
    const isRingChart = D.euclidChart === 'ring';
    const hasRingNames = hasNames(o);
    const hasRingPreview = !!(o.preview && o.preview.a);
    const hasRingOrdE = hasRingOrders(o, conesShown);
    const hasRingSel = hasChosen(o, selC, selK);
    const ringY = viewE?.[5] || 0;
    const rOuterRing = isRingChart ? ringRadius(Ge, BAND + ringY) : 0;
    const ringAnchorable = !!(
      isRingChart && !isFluid && !underPaint && !over && (rOuterRing + 4 <= Math.min(cx, cy))
      && !hasRingPreview && !hasRingSel && !hasRingNames && !(marksOff && f.chosen)
      && Array.isArray(viewE) && viewE.length >= 6
    );
    const ringAnchorKey = ringAnchorable
      ? [
          'ringA', W, H, dpr, cx.toFixed(2), cy.toFixed(2), D.zoom.toFixed(5), (D.cellScale || 1).toFixed(4),
          dark ? 1 : 0, marksOff ? 1 : 0, o.print || '', o.woven ? 1 : 0,
          (o.gap || 0.5).toFixed(4), (o.levelGap || 0).toFixed(4), RIB.toFixed(4),
          o.st?.key || '',
          (o.theta || []).map((v) => Number(v || 0).toFixed(4)).join(','),
          (o.colors || []).join(','),
          (o.orders || []).join(','),
          viewE[0].toFixed(5), viewE[1].toFixed(5), viewE[3].toFixed(5), viewE[4].toFixed(5), viewE[5].toFixed(5),
        ].join('|')
      : '';
    const ringTx = ringAnchorable ? viewE[2] : 0;
    f.isRingChart = isRingChart; f.ringAnchorable = ringAnchorable; f.ringAnchorKey = ringAnchorKey; f.ringTx = ringTx;
    if (plan.ring) {
      // The source is already projected into the ring. Turn it about
      // the screen centre using the same angular shutter on either path.
      // Clocks render mesh + analytic ring marks directly into the shutter FBO;
      // static frieze prints anchor once at rest and rotate purely on GPU.
      const canMeshMarksRing = marksOff ? !f.chosen : (!hasRingOrdE && !hasRingSel);
      f.blur = ringShutter(o); f.hasRingNames = hasRingNames;
      f.ringMarksOpts = marksOff ? null : {
        ground, edge, dark, ribbon: RIB, byF, colors: o.colors, selC, selK, n,
        cones: conesShown, mark: o.mark || null, ink, mirrorInk: o.mirrorInk || null,
        orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,
        lines: linesShown, segs: segsShown, glides: glidesShown, lod: 0, sceneR: o.sceneR || 0,
        onGeneratorDraw: o.onGeneratorDraw, openTint: f.ringGoes,
      };
      if (plan.mesh && P.get('mesh').draw(o, f)) return;
      if (underPaint && o.underMesh && canMeshMarksRing && !hasRingPreview && meshRing(o, f)) return;
      if (P.get('2d-blur').draw(o, f)) return;
    }
    // (over the Clocks and the Scrolls the ring has laid them with the print; on Riemann's sphere, where a rosette's are painted, those two expose themselves alone, clocks-ball-gl.js, and say nothing of the marks)
    if (isFluid && (underPaint ? !o.underLent && !isRingChart : o.exposeGenerators !== false) && !over && !marksOff && !o.fluidOverlaySkip && !o.captureSharp && f.effMotion && f.effMotion.open > 0 && chainGL && chainGL.isReady()) {
      const hasOverlayExtras = hasRingNames || hasRingSel || hasRingPreview;
      if (D.euclidChart === 'ring') {
        const blur = ringShutter(o);
        if (chainGL.opens2D(blur)) {
          const patScaleFluid = prep2DPool(lod, drsTier);
          const genRes = drawEuclidProjected(pat2dCtx, { ...euclidBaseOpts, isFluid: true, overlayOnly: false, tint: f.ringGoes, skipRim: true, skipNames: true, wantGenResult: true, onGeneratorDraw: null });
          if (genRes.genDrawn && chainGL.blurCanvas2D({ ...blur, drsTier, sourceCanvas: pat2d, patScale: patScaleFluid }) && chainGL.blurInfo()?.blurActive) {
            ctx = baseCtx;
            if (hasOverlayExtras) {
              resetBaseCtx();
              drawEuclidProjected(ctx, { ...euclidBaseOpts, isFluid: true, overlayOnly: true, tint: !f.ringGoes, glDrewCones: true, glDrewLines: true, glDrewSegs: true, skipRim: true, onGeneratorDraw: null });
              f.tintOver = !f.ringGoes;
            } else layRingBase(f);
            drew.renderPath = ROWS['2d-blur'].path;
            drew.patScale = patScaleFluid;
            o.onGeneratorDraw?.(true, true, genRes.generatorLine);
            return;
          }
        }
      } else if ((D.euclidChart === 'proj' || asBall(D.euclidChart)) && typeof chainGL.applyBlurToFbo === 'function') {
        const gl = chainGL.getGL();
        if (gl && typeof gl.createTexture === 'function') {
          const patScaleFluid = prep2DPool(lod, drsTier);
          const genRes = drawEuclidProjected(pat2dCtx, { ...euclidBaseOpts, isFluid: true, overlayOnly: false, skipRim: true, skipNames: true, wantGenResult: true, onGeneratorDraw: null });
          const srcTex = genRes.genDrawn ? uploadEuclidCanvas(gl, pat2d) : null;
          if (srcTex) {
            const blurRes = chainGL.applyBlurToFbo(srcTex, null, screenPx(W), screenPx(H), {
              W, H, dpr, cx: Ge.cx, cy: Ge.cy, Rpx: Ge.Rpx, scaleE: D.scaleE, zoom: D.zoom,
              kind: 'E', chart: 'plane', echart: echartOf(Ge, D.scaleE), motion: f.effMotion,
              srcFlipY: 1, srcLinear: 0, srcTransparent: true, srcW: pat2d.width, srcH: pat2d.height,
              activate: true, drewCones: true, drewLines: true, drewSegs: true, drewOverlay: true,
              drsScale: patScaleFluid, pxPerCss: dpr * patScaleFluid,
            });
            if (blurRes && blurRes.blurred && chainGL.blurInfo()?.blurActive) {
              drew.renderPath = ROWS['2d-blur'].path;
              drew.patScale = patScaleFluid;
              marksOnly = !!underPaint;
              resetBaseCtx();
              ctx = baseCtx;
              drawEuclidProjected(ctx, { ...euclidBaseOpts, isFluid: true, overlayOnly: true, glDrewCones: true, glDrewLines: true, glDrewSegs: true, onGeneratorDraw: null });
              o.onGeneratorDraw?.(true, true, genRes.generatorLine);
              return;
            }
          }
        }
      }
    }
    P.get(plan.last).draw(o, f);
  }

  /**
   * The row 'folding' in the projected world: the folding pass is asked whether it can draw the flat surface in its
   * chart, and draws it; #c2 is laid over it, its rim kept or the overlay drawn (src/plan-pane.js planOverlay). The lines
   * of D.draw's GL try for this world as they stood; true where the folding pass drew.
   */
  function foldingProjected(o, f) {
    const { lod, drsTier, dark, ground, ink, edge, marksOff, over, sc, n, selC, selK, byF, chosen } = f;
    const { conesShown, linesShown, segsShown, glidesShown, RIB, euclidBaseOpts, marksAlone } = f;
    let drewProjGL = false;
    // (over a fluid the marks go through a shutter where the ink's own ran, o.exposeGenerators; the Clocks, whose picture
    // is exposed in every motion, say nothing of it. A drawing has its exposure from chain-gl's shutter, f.onTop, and where that stays shut they stand sharp with it)
    const motion = marksAlone && (o.captureSharp || (o.underLent && !f.onTop) || (o.exposeGenerators === false && !f.underPaint)) ? null : f.effMotion;
    const domProbe = buildDomOpts(o, {
      W, H, dpr, cx, cy, Rpx, fitW: fitWidth(), scaleE: D.scaleE, zoom: D.zoom, kind: 'E', ground, edge, dark, ribbon: RIB,
      byF, rims: sc.rims, colors: o.colors, selC, selK, n, marksAlone, onTop: f.onTop,
      motion, cones: conesShown, mark: null, ink, mirrorInk: o.mirrorInk || null,
      funnels: null, lines: linesShown, segs: segsShown, glides: glidesShown,
      orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,
      gap: o.gap || 0.5, levelGap: o.levelGap || 0,
      chart: D.euclidChart, euclidChart: D.euclidChart, euclidSubtype: D.euclidSubtype,
      riemannView: D.riemannView, cellScale: D.cellScale, ringCopies: D.ringCopies,
      uhpAngle: 0, lod, drsTier, sceneR: o.sceneR || 0, captureSharp: !!o.captureSharp,
    });
    if (domainGLPass.canRender(domProbe)) {
      syncChainGLSize();
      const domRes = domainGLPass.render(domProbe);
      if (domRes && domRes.rendered) {
        drewProjGL = true;
        // (the marks alone lie over the picture and are none: what the page is told of the frame's painter and of its
        // shutter is what it was told while they were painted on #c2, and through chain-gl's shutter in motion)
        if (marksAlone) {
          forgetDomain();
          marksOver = f.onTop ? null : domProbe;
          drew.renderPath = ROWS[f.onTop || domRes.blurActive ? '2d-blur' : '2d'].path;
          o.onGeneratorDraw?.(true, !!domRes.blurActive, null);
        } else keepDomain(domProbe, domRes);
        if (domRes.marks) drew.shownRef = { off: false, cell: domRes.marks };
        const glCones = !!domRes.drewCones;
        const glLines = !!(domRes.drewLines || domRes.drewOverlay);
        const glSegs = !!(domRes.drewSegs || domRes.drewOverlay);
        if (domRes.blurActive && !marksOff && ((!glCones && conesShown?.length > 0) || (!glLines && !over && (linesShown?.length > 0 || glidesShown?.length > 0)) || (!glSegs && !over && segsShown?.length > 0))) {
          drew.unblurredMarks = true;
        }
        const hasSelOverlay = hasChosen(o, selC, selK);
        const needRim = D.euclidChart === 'proj' || asBall(D.euclidChart);
        if (planOverlay('projected', { glCones, glLines, glSegs, hasNames: hasNames(o), hasPreview: !!(o.preview && o.preview.a), hasRing: hasRingOrders(o, conesShown), hasSelOverlay, marksOff, chosen }) === 'rim') {
          const rimKey = `E|${D.euclidChart}|${W}|${H}|${dpr}|${dark}|${cx.toFixed(1)}|${cy.toFixed(1)}|${Rpx.toFixed(2)}|${D.zoom.toFixed(4)}`;
          if (c2RimKey !== rimKey) {
            resetBaseCtx();
            if (needRim) strokeDisc(baseCtx, f.Ge, 1.3, dark);
            c2RimKey = rimKey;
          }
          countRoundCommas(o);
          drew.patScale = 1.0; drew.usedRimOnly = false;
          return drewProjGL;
        }
        drew.patScale = 1.0;
        openBase();
        drawEuclidProjected(ctx, { ...euclidBaseOpts, isFluid: !!marksAlone, overlayOnly: true, glDrewCones: glCones && !hasSelOverlay, conesUnder: glCones, glDrewLines: glLines, linesUnder: glLines, glDrewSegs: glSegs, onGeneratorDraw: null });
        return drewProjGL;
      }
    }
    return drewProjGL;
  }

  /**
   * The rows 'mesh' and '2d-blur' on the projective chart and Riemann's sphere: a picture that nobody else exposes there, through chain-gl's shutter. What he drew, by its own mesh, or on the pool; and what is
   * painted, the Kagome and a rosette's figures, with its marks. The marks of a whole plane are laid on a drawing by the folding pass, which exposes them itself. True where it was drawn.
   * Until Sat 26 Dec 2026 these stood as sharp in every motion as at rest: his question of that day, 13:41, "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?"
   */
  function blurRound(o, f, { mesh }) {
    const { underPaint, lod, drsTier, euclidBaseOpts, marksAlone } = f, blur = { ...roundShutter(), past: o.underPast || 0, shade: !underPaint && f.Ge.chartId === RIEMANN_ID };
    let patScale = 1, told = null;
    if (!mesh || !chainGL.blurCanvas2D({ ...blur, paintMesh: o.underMesh })) {
      patScale = underPaint ? prep2DPool(0, 0) : prep2DPool(lod, drsTier);
      if (underPaint) underPaint(pat2dCtx);
      if (!marksAlone) told = drawEuclidProjected(pat2dCtx, { ...euclidBaseOpts, preview: null, isFluid: !!underPaint, overlayOnly: false, skipShade: true, skipRim: true, skipNames: true, wantGenResult: true, onGeneratorDraw: null });
      if (!chainGL.blurCanvas2D({ ...blur, sourceCanvas: pat2d, patScale })) return false;
    }
    drew.patScale = patScale;
    f.onTop = marksAlone;
    if (marksAlone && P.get('folding').draw(o, f)) return true;
    forgetDomain();
    drew.renderPath = ROWS['2d-blur'].path;
    drew.unblurredMarks = marksAlone;
    openBase();
    layOverRound(ctx, o, f);
    if (told) o.onGeneratorDraw?.(!!told.genDrawn, true, told.generatorLine);
    return true;
  }

  /** Over such a picture, on g: the ball's edge, the names and a cut in hand, none of which goes with it; and its marks, if the folding pass was to lay them and could not. */
  function layOverRound(g, o, f) {
    const laid = !f.marksAlone;
    drawEuclidProjected(g, { ...f.euclidBaseOpts, isFluid: !!f.underPaint, overlayOnly: true, glDrewCones: laid, glDrewLines: laid, glDrewSegs: laid, onGeneratorDraw: laid ? null : o.onGeneratorDraw });
  }

  /**
   * #c2 over a ring whose picture turns in the shutter by itself, a fluid or a print on a canvas of its own: the tint of the ground beyond an open strip, as at rest. It does not turn, and is laid once for as long as
   * the picture stands as large where it does (syncCenter lets go of c2RimKey) and in one theme. (Until Fri 25 Dec 2026 it went out in every moving picture of the Clocks, the Scrolls and Draw, and by half in the Jets')
   */
  function layRingBase(f) {
    if (f.ringGoes) { clearRingBaseOnce(); return; }                      // (it has gone through the shutter with the picture)
    if (!f.hasRingBase) {
      resetBaseCtx();
      drawEuclidProjected(baseCtx, { ...f.euclidBaseOpts, isFluid: true, overlayOnly: true, tint: 'only' });
    }
    c2RimKey = f.ringBase;
    f.tintOver = true;
  }
  /** That tint, for the meter, which reads what turns and not #c2 (meter-probes.js): its two circles, px, and its ink. null: the last picture had none over it. */
  D.ringTint = () => {
    const edges = f.tintOver ? ringEdges(f.Ge, f.linesShown || NONE) : null;
    return edges && { inner: edges[0], outer: edges[1], cx: f.Ge.cx, cy: f.Ge.cy, W, H, ink: beyondInk(f.dark, true) };
  };

  /**
   * The row 'mesh' in the projected world: a print that paints its own mesh (the Clocks) turned in the ring by chain-gl's
   * shutter, #c2 left empty but for the ground's tint. drawProjected's lines as they stood; true where the shutter took it.
   */
  function meshRing(o, f) {
    const { blur, ringMarksOpts, hasRingNames, euclidBaseOpts } = f;
    if (!chainGL.blurCanvas2D({ ...blur, paintMesh: o.underMesh, marks: ringMarksOpts || null })) return false;
    drew.pendingMarkStats = null;
    drew.markStats = { n: {}, big: {}, dots: 0 };
    // Clearing a transparent full-screen layer every tick causes
    // compositor work even when the drawing is entirely in GL.
    if (hasRingNames) {
      c2RimKey = '';
      resetBaseCtx();
      drawEuclidProjected(baseCtx, { ...euclidBaseOpts, lod: 0, isFluid: true, overlayOnly: true, tint: !f.ringGoes, glDrewCones: true, glDrewLines: true, glDrewSegs: true });
      f.tintOver = !f.ringGoes;
    } else layRingBase(f);
    chainGL.setVisible?.(true);
    drewInFull();
    drew.renderPath = ROWS.mesh.path; drew.patScale = 1;
    return true;
  }

  /**
   * The row '2d-blur' in the projected world: the ring's picture, painted on the pool, turned by chain-gl's shutter.
   * drawProjected's lines as they stood; true where the shutter took it.
   */
  function blurRing(o, f) {
    const { blur, underPaint, lod, drsTier, euclidBaseOpts, ringAnchorable, ringAnchorKey, ringTx } = f;
    let usedScale = 0;
    let ok = false;
    // (a ring that turns is one picture, kept on the card and turned there. Zoomed or taken along it is painted anew each time, as every picture is that moves so)
    if (ringAnchorable && !blur.motion.zoomLog && chainGL.hasRingAnchor) {
      if (!chainGL.hasRingAnchor(ringAnchorKey) && lastRingRest && lastRingRest.key === ringAnchorKey && chainGL.captureRingAnchor) {
        chainGL.captureRingAnchor(canvas, lastRingRest.key, lastRingRest.tx, 1.0);
      }
      if (chainGL.hasRingAnchor(ringAnchorKey)) {
        if (chainGL.blurCanvas2D({ ...blur, reuseRingAnchor: true, ringAnchorKey, ringAnchorTx: ringTx, patScale: 1.0 })) {
          countRoundCommas(o);
          drewInFull();
          usedScale = 1.0;
          ok = true;
        }
      }
      if (!ok) {
        const wFull = screenPx(W), hFull = screenPx(H);
        if (!ringFullCanvas) {
          ringFullCanvas = document.createElement('canvas');
          ringFullCtx = ringFullCanvas.getContext('2d');
        }
        sizeCanvas(ringFullCanvas, wFull, hFull);
        ringFullCtx.setTransform(wFull / W, 0, 0, hFull / H, 0, 0);
        ringFullCtx.clearRect(0, 0, W, H);
        drawEuclidProjected(ringFullCtx, { ...euclidBaseOpts, lod: 0, isFluid: false, overlayOnly: false });
        if (chainGL.blurCanvas2D({ ...blur, sourceCanvas: ringFullCanvas, ringAnchorKey, ringAnchorTx: ringTx, patScale: 1.0 })) {
          drewInFull();
          usedScale = 1.0;
          ok = true;
        }
      }
    }
    if (!ok) {
      const patScale = underPaint ? prep2DPool(0, 0) : prep2DPool(lod, drsTier);
      if (underPaint) underPaint(pat2dCtx);
      drawEuclidProjected(pat2dCtx, { ...euclidBaseOpts, isFluid: !!underPaint, overlayOnly: false, tint: !underPaint || f.ringGoes });
      f.patScale = patScale;
      if (chainGL.blurCanvas2D({ ...blur, sourceCanvas: pat2d, patScale })) {
        usedScale = patScale;
        ok = true;
      }
    }
    if (ok) {
      if (underPaint) layRingBase(f); else clearRingBaseOnce();
      if (chainGL.setVisible) chainGL.setVisible(true);
      drew.renderPath = ROWS['2d-blur'].path; drew.patScale = usedScale;
      return true;
    }
    return false;
  }

  /**
   * The row 'pool' in the projected world: no blur after all, the picture that was made for it, the print in it, as it
   * is. drawProjected's lines as they stood.
   */
  function poolProjected(o, f) {
    if (chainGL) chainGL.setVisible(false);
    c2RimKey = '';
    drew.patScale = 1.0;
    resetBaseCtx();
    baseCtx.drawImage(pat2d, 0, 0, W, H);
    // (and what was left out of what was to go through the shutter: the tint of the ground beyond an open strip, or all that lies over a round chart)
    if (!f.isRingChart) layOverRound(baseCtx, o, f);
    else if (!f.ringGoes) drawEuclidProjected(baseCtx, { ...f.euclidBaseOpts, isFluid: true, overlayOnly: true, tint: 'only' });
    return true;
  }

  /** The row 'flat-2d': a flat surface in its chart, painted on #c2. drawProjected's lines as they stood. */
  function rowFlat2D(o, f) {
    const { isFluid, euclidBaseOpts, isRingChart, ringAnchorable, ringAnchorKey, ringTx } = f;
    if (chainGL) chainGL.setVisible(false);
    drew.patScale = 1.0;
    if (isRingChart) drewInFull();
    paintStandIn(o, f, (isBrief) => {
      openBase();
      drawEuclidProjected(ctx, { ...euclidBaseOpts, ...(isRingChart ? { lod: 0 } : {}), isFluid, overlayOnly: false, isBrief });
      if (ringAnchorable) lastRingRest = { key: ringAnchorKey, tx: ringTx };
    });
    return true;
  }

  /**
   * D.draw's world of the hyperbolic plane ('H') and of the flat plane ('E' in the plane): what its rows share and the
   * facts its plan reads; its GL rows as the plan has them (src/plan-pane.js planPlane): the folding pass, else what
   * chain-gl draws of it (planStrands), or a print's own mesh through chain-gl's shutter; what the GL drew, for the
   * pieces after it (in `f`); the half-plane's collar; then #c2, its rim alone (planeRimOnly) or the 2D layer
   * (drawPlane2D).
   */
  function drawPlane(o, f) {
    const { G, lod, drsTier, chart, uhpAngle, isUhp, isBand, dark, ground, ink, edge, marksOff, effMotion } = f;
    const { underPaint, over, sc, n, selC, selK, byF, chosen, conesShown, linesShown, segsShown, glidesShown } = f;
    const { idealShown, RIB } = f;
    let usedGL = false;
    let glWeave = false;
    let glCommas = false;
    // (chain-gl.js draws hyperbolic and Euclidean ribbon-only prints: chainmail rims, Rings, open funnels,
    // mirror/crosscap/arc/glide lines, crown segments, and ideal dots; plus plain Weave, Kagome, Commas,
    // Ripples, and Pebbles during motion when enabled so Safari/WebKit avoids synchronous 2D->GL uploads.)
    const funnels = o.kind === 'H' && !over && sc.funnels && sc.funnels.length ? sc.funnels : null;
    const showRungs = !marksOff && !(o.weave && o.weave.length) && !(o.commas && o.commas.polys && o.commas.polys.some(Boolean)) && (!o.print || o.print === 'chain') && !!(o.kind === 'H' && !over && sc.rungs && sc.rungs.length);
    const hasAnyWeave = !!(o.weave && o.weave.length);
    const hasAnyCommas = !!(o.commas && o.commas.polys && o.commas.polys.some(Boolean));
    const hasAnyCollar = !!(o.collar && o.collar.length);
    // In H, names are painted by paintOverlay *after* the shutter on
    // either path. They need no full-size canvas upload of the bands.
    // Keep the composite path for ink in the shutter or a missing target.
    const hasRingOrder = hasRingOrders(o, conesShown);
    const hasSelOverlay = hasChosen(o, selC, selK);
    view.over = over; view.useDomainGL = o.useDomainGL; view.hasAnyWeave = hasAnyWeave; view.hasAnyCommas = hasAnyCommas;
    view.commasGl = !!flag('commas.gl'); view.hasAnyCollar = hasAnyCollar; view.marksOff = marksOff; view.chosen = chosen;
    view.hasNames = hasNames(o); view.tags = tags.list.length; view.hasRingOrder = hasRingOrder;
    view.showRungs = showRungs; view.hasSelOverlay = hasSelOverlay; view.underPaint = !!underPaint;
    view.underMesh = !!o.underMesh; view.funnels = !!funnels; view.preview = !!o.preview; view.motionOpen = f.effMotion?.open > 0;
    // Include cusped hyperbolic scenes so ideal dots/cusps also render in the WebGL shutter without a 2D canvas upload.
    view.exposeGenerators = !!o.exposeGenerators && !o.captureSharp;
    const plan = ask(planPlane(view), questions);
    if (plan.glRows) {
      const commonGLOpts = {
        W, H, dpr, cx, cy, Rpx, fitW: fitWidth(), scaleE: D.scaleE, zoom: D.zoom, deep: o.kind === 'H' ? deepState : null, kind: o.kind, ground, edge, dark, ribbon: RIB,
        byF, collarByF: chainGL.laysTiles?.(o.collar) ? null : copiesByTile(o, sc), rims: sc.rims, colors: o.colors, selC, selK, n, scene: sc, model: o.model || null, view: o.model?.st?.view || null,
        motion: effMotion, cones: conesShown, mark: o.mark || null, ink, mirrorInk: o.mirrorInk || null,
        funnels, lines: linesShown, segs: segsShown, glides: glidesShown, sceneIdeal: sc.ideal || null, marksOff: !!marksOff,
        orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,
        gap: o.gap || 0.5, levelGap: (o.levelGap || 0) / D.finer, finer: D.finer, folded: D.folded,
        chart, uhpAngle, lod, drsTier, sceneR: o.sceneR || 0, magnify: o.kind === 'E' && D.euclidSubtype === 'wallpaper',
        captureSharp: !!o.captureSharp, px: o.px || null, sliding: !!o.sliding, pictureKey: o.pictureKey,
        // (is this a picture that another one follows at rest? page-lod.js, finishRestTimer. What the Surface has painted for itself is one by itself)
        rest: apart || o.rest !== false,
      };
      f.commonGLOpts = commonGLOpts;
      if (plan.folding) {
        usedGL = P.get('folding').draw(o, f);
        if (usedGL) glCommas = hasAnyCommas;
      } else {
        forgetDomain();
      }
      if (!usedGL) {
        view.woven = o.woven; view.weaveGl = !!flag('weave.gl'); view.commasGlRest = !!flag('commas.glRest');
        view.effMotion = effMotion; view.chartScale = isUhp || liesLevel(chart) ? G.S : Rpx; view.waits = o.folds === 'stands';
        const strands = ask(planStrands(view), questions);
        glWeave = strands.glWeave;
        glCommas = strands.glCommas;
        if (strands.strands) {
          f.glChain = strands.glChain; f.glWeave = glWeave; f.glKagome = strands.glKagome; f.glCommas = glCommas;
          usedGL = P.get('strands-gl').draw(o, f);
        }
      }
      f.commonGLOpts = null;
    } else {
      forgetDomain();
    }
    if (plan.mesh) {
      f.funnels = funnels;
      usedGL = P.get('mesh').draw(o, f);
    }
    // (it was to be folded, and chain-gl, by whose programs the folding painter lays its cell, has some of them to make for it yet: what a picture needs is told as it is drawn, tellChain. So that one has it in a moment, and the 2D canvas's stays as that one will have it,
    //  also in the second go, with the scene, which is handed these options again: page-draw2-plane.js, paintWithScene. Until Thu 31 Dec 2026 a picture with bands of 11 px came between the two, where the marks are shown)
    if (!usedGL && o.kind === 'H' && o.useDomainGL && !aside && !apart && painterComes()) o.folds = 'stands';
    const glInfo = usedGL ? (drew.domainInfo || (chainGL && chainGL.blurInfo ? chainGL.blurInfo() : null)) : null;
    const glDrewCones = !!(glInfo && glInfo.drewCones);
    const glDrewLines = !!(glInfo && (glInfo.drewLines || glInfo.drewOverlay));
    const glDrewSegs = !!(glInfo && (glInfo.drewSegs || glInfo.drewOverlay));
    if (usedGL && glInfo && glInfo.blurActive && !marksOff) {
      if ((!glDrewCones && conesShown?.length > 0)
        || (!glDrewLines && !over && (linesShown?.length > 0 || glidesShown?.length > 0))
        || (!glDrewSegs && !over && segsShown?.length > 0)) {
        drew.unblurredMarks = true;
      }
    }
    f.usedGL = usedGL; f.glWeave = glWeave; f.glCommas = glCommas; f.funnels = funnels; f.showRungs = showRungs;
    f.hasRingOrder = hasRingOrder; f.glInfo = glInfo; f.glDrewCones = glDrewCones; f.glDrewLines = glDrewLines;
    f.glDrewSegs = glDrewSegs;

    if (o.kind === 'H' && (isUhp || isBand) && !over && sc && sc.tiles) {
      const info = uhpCollarInfo(o, sc, byF, n, RIB, usedGL, uhpCollarInfoCache);
      if (info) setUhpCollarForTiles(sc.tiles, info);
    }

    if (usedGL) standIn.leave();
    if (planeRimOnly(o, f)) return;
    if (usedGL) drawPlane2D(o, f); else paintStandIn(o, f, () => drawPlane2D(o, f));
  }

  /**
   * The row 'folding' in the plane: the folding pass draws the plane's picture. The lines of D.draw's GL try for this
   * world as they stood; true where it drew, and its answer forgotten where it did not.
   */
  function foldingPlane(o, f) {
    const { commonGLOpts } = f;
    syncChainGLSize();
    const domOpts = buildDomOpts(o, { ...commonGLOpts, mark: null });
    const domRes = domainGLPass.render(domOpts);
    if (domRes && domRes.rendered) {
      keepDomain(domOpts, domRes);
      return true;
    }
    forgetDomain();
    return false;
  }

  /**
   * Has it the picture under a hand as well, for the cell is too large for the folding painter (plan-pattern.js, cellTooLarge)? Under a slider, which has another cell at every step, what was so before holds.
   * (By the foot of the half-plane it lays its picture as that one has it, and only where that one is to take it over: chain-gl-rim.js, smallOf)
   */
  let alone = false;
  const isAlone = (o) => (o.sliding ? alone : (alone = askDomainGL('isCoarse', o)));
  /**
   * The row 'strands-gl': chain-gl draws the plane's chainmail, rings and lines (glChain), its plain weave or Kagome
   * (glWeave, glKagome), or its commas (glCommas), as planStrands says. D.draw's lines as they stood; true where it drew.
   */
  function rowStrands(o, f) {
    const { commonGLOpts, glChain, glWeave, glKagome, glCommas } = f;
    const usedGL = chainGL.render({
      ...commonGLOpts,
      ...(f.isUhp && { alone: isAlone(o) }),
      collar: glChain ? o.collar : NONE,
      weave: glWeave ? o.weave : null,
      woven: glKagome,
      commas: glCommas ? o.commas : null,
    });
    if (usedGL) drew.renderPath = ROWS['strands-gl'].path;
    return usedGL;
  }

  /**
   * The row 'mesh' in the plane: a print that paints its own mesh (the Clocks) through chain-gl's shutter, the marks in
   * it where they can be. D.draw's lines as they stood; true where the shutter took it.
   */
  function meshPlane(o, f) {
    const { lod, dark, ground, ink, edge, marksOff, n, selC, selK, byF, conesShown, linesShown } = f;
    const { segsShown, glidesShown, RIB } = f;
    const marksOnly = !o.underMesh && !!o.exposeGenerators;
    const marksOpts = marksOff ? null : {
      marksOnly, onGeneratorDraw: o.onGeneratorDraw,
      ground, edge, dark, ribbon: RIB, byF, colors: o.colors, selC, selK, n,
      scene: f.sc, model: o.model || null, view: o.model?.st?.view || null,
      cones: conesShown, mark: o.mark || null, ink, mirrorInk: o.mirrorInk || null,
      orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,
      lines: linesShown, segs: segsShown, glides: glidesShown, funnels: f.funnels, lod, sceneR: o.sceneR || 0,
    };
    const usedGL = chainGL.blurCanvas2D({ ...planeShutter(o), paintMesh: o.underMesh, marks: marksOpts });
    if (usedGL) drew.renderPath = ROWS.mesh.path;
    return usedGL;
  }

  /** The marks of the cusps on #c2, over the picture f: they are the pane's own, whoever painted that (disc-paint-2d.js, paintCusps). With none of them chosen: what is chosen has all of the 2D layer. */
  const layCusps = ({ G, dark, ink }, cusps) => painter2D.paintCusps(baseCtx, { G, W, H, cx, cy, dark, ink, selC: NOT_CHOSEN }, cusps);

  /**
   * The plane's #c2 where the GL drew it all (drawPlane): the marks' count left for later, and the rim kept with no
   * overlay to lay but the cusps' marks, where the plan says so. Its lines as they stood in D.draw; it answers true where D.draw returned.
   */
  function planeRimOnly(o, f) {
    const { G, chart, uhpAngle, isUhp, isBand, isDisc, dark, marksOff, over, selC, selK, conesShown, linesShown } = f;
    const { segsShown, glidesShown, idealShown, usedGL, showRungs, hasRingOrder, glInfo, glDrewCones, glDrewLines } = f;
    const { glDrewSegs } = f;
    if (usedGL && glDrewCones) {
      drew.pendingMarkStats = {
        conesShown,
        ords: o.orders || null,
        markFrames: (o.commas && o.commas.frames) || null,
        hypK: o.kind === 'H',
        isDisc,
        isUhp,
        isBand,
        G,
        W,
        H,
        cx,
        cy,
        Rpx,
        scaleE: D.scaleE,
        chart,
        uhpAngle,
        mu: o.markUnit || null,
        big: o.mark || null,
        over,
      };
    } else {
      drew.pendingMarkStats = null;
    }

    // #c2's rim alone, kept from the frame before where its key is the same, where the GL drew it all and nothing of
    // #c2 is to be laid over it (src/plan-pane.js planOverlay)
    const rest = o.rest === undefined ? true : !!o.rest;
    planeDrew.usedGL = usedGL; planeDrew.glDrewCones = glDrewCones; planeDrew.glDrewLines = glDrewLines;
    planeDrew.glDrewSegs = glDrewSegs; planeDrew.glInfo = glInfo;
    planeDrew.marksOff = marksOff; planeDrew.conesShown = conesShown; planeDrew.linesShown = linesShown;
    planeDrew.glidesShown = glidesShown; planeDrew.segsShown = segsShown;
    planeDrew.captureSharp = o.captureSharp; planeDrew.kind = o.kind; planeDrew.over = over; planeDrew.showRungs = showRungs;
    planeDrew.preview = o.preview; planeDrew.rest = rest; planeDrew.names = o.names; planeDrew.tags = tags.list.length;
    planeDrew.tagsFresh = tags.fresh; planeDrew.tagsForce = tags.force; planeDrew.hasRingOrder = hasRingOrder;
    planeDrew.hasSelOverlay = hasChosen(o, selC, selK);
    if (planOverlay('plane', planeDrew) === 'rim') {
      const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + (deepState ? `d${deepState.mode}:${deepState.logZ.toFixed(3)}:${deepState.h0Px.toFixed(1)}:${deepState.nx.toFixed(4)}:${deepState.ny.toFixed(4)}` : `${cx.toFixed(1)}|${cy.toFixed(1)}|${Rpx.toFixed(2)}|${D.zoom.toFixed(4)}`);
      const cusps = o.kind === 'H' && !!idealShown?.length;
      if (cusps || c2RimKey !== rimKey) {
        resetBaseCtx();
        const hasRim = o.kind === 'H' && !over && !isStripGeom(G);
        if (hasRim && deepState) strokeDeepRim(baseCtx, G, 1.2, dark);
        else if (hasRim && chartWent(baseCtx)) strokeRim(baseCtx, cx, cy, Rpx, 1.2, dark, isUhp, G.y0, W, isBand, G.yTop, !!G.upright, G.xLeft, G.xRight, H);
        else if (hasRim) {
          // (strokeRim's stroke, paint-2d.js, written out: test/pane-tape.test.js spoils these two lines' text)
          baseCtx.beginPath();
          if (isBand) { if (G.upright) { baseCtx.moveTo(G.xLeft, 0); baseCtx.lineTo(G.xLeft, H); baseCtx.moveTo(G.xRight, 0); baseCtx.lineTo(G.xRight, H); } else { baseCtx.moveTo(0, G.y0); baseCtx.lineTo(W, G.y0); baseCtx.moveTo(0, G.yTop); baseCtx.lineTo(W, G.yTop); } }
          else if (isUhp) { baseCtx.moveTo(0, G.y0); baseCtx.lineTo(W, G.y0); } else baseCtx.arc(cx, cy, Rpx, 0, TAU);
          baseCtx.lineWidth = 1.2; baseCtx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; baseCtx.stroke();
        }
        if (hasRim) strokeHole(baseCtx, G, 1.2, dark);
        c2RimKey = cusps ? '' : rimKey;
      }
      if (cusps) layCusps(f, idealShown);
      if (rest) { tags.fresh = false; tags.force = false; tags.picked = true; }
      drew.patScale = 1.0;
      drew.usedRimOnly = true;
      return true;
    }
    return false;
  }

  /**
   * The plane's 2D layer (drawPlane): the pattern on #c2 where no GL drew it (the row '2d' makes the canvas ready), or on
   * the pool for the 2D shutter (the rows '2d-blur', and 'pool' where the shutter could not take it), and then the
   * overlay. Its lines as they stood in D.draw.
   */
  function drawPlane2D(o, f) {
    const { G, lod, drsTier, fastLod, chart, uhpAngle, isUhp, isBand, isKlein, isRadial, isDisc, dark, ground, ink, edge, isFluid } = f;
    const { marksOff, underPaint, over, sc, n, selC, selK, byF, conesShown, linesShown, segsShown, glidesShown } = f;
    const { idealShown, RIB, usedGL, glWeave, glCommas, funnels, showRungs, hasRingOrder, glDrewCones } = f;
    const { glDrewLines, glDrewSegs } = f;
    openBase();

    const chartScale = isUhp || liesLevel(chart) ? G.S : Rpx;
    // the picture through chain-gl's 2D shutter, or on #c2 (src/plan-pane.js planShutter)
    view.exposeGenerators = o.exposeGenerators; view.usedGL = usedGL; view.motion = f.effMotion;
    const { wants2DBlur, twoD } = ask(planShutter(view), questions);
    if (twoD) {
      P.get('2d').draw(o, f);
    }
    let patScale = 1.0;
    if (wants2DBlur) {
      // (a print of thin lines on a canvas of its own, the Clocks: at the pool's full size always. Its drawing is cheap,
      // and a smaller picture stretched back would thin its outlines for as long as the hand moves.)
      patScale = underPaint ? prep2DPool(0, 0) : prep2DPool(lod, drsTier);
      ctx = pat2dCtx;
      if (underPaint) underPaint(ctx);
    }
    drew.patScale = patScale;

    if (!glDrewCones) drew.markStats = { n: {}, big: {}, dots: 0 };
    // (the geodesic strip has no rim: its own is beside every pane, strip-chart.js. baseR: the measure of a disc whose middle has as many px to the unit, there and on the ring)
    const isOpen = isStripGeom(G);
    const p2d = {
      o, G, W, H, cx, cy, Rpx: isOpen ? G.Rpx : Rpx, scaleE: D.scaleE, zoom: D.zoom, dpr, finer: D.finer,
      chart, uhpAngle, isUhp, isBand, isKlein, isRadial, isDisc, chartScale,
      baseS: G.SBase || G.S, baseR: goesByLine(G) ? 2 * G.SBase : G.RpxBase || Rpx, collarWmax,
      dark, ground, ink, edge, isFluid, over, marksOff, lod, fastLod,
      sc, n, byF, collarByF: usedGL ? null : copiesByTile(o, sc), selC, selK, RIB,
      bands: !usedGL && o.folds ? foldedBands({ o, G, Rpx, zoom: D.zoom, dpr }) : null,
      // (a wallpaper's zoom is a magnifying glass, for the group's marks and its mirrors too: chain-gl-layers.js, pen. Until Thu 31 Dec 2026 this canvas had them as large at every zoom, and at twice the size all of them doubled as the card's first picture came)
      pen: !usedGL && !over && !isFluid && o.kind === 'E' && D.euclidSubtype === 'wallpaper' ? D.zoom : 1,
      conesShown, linesShown, segsShown, glidesShown, idealShown,
      funnels, showRungs,
      usedGL, isDomainGL: drew.renderPath === 'domain-gl', glWeave, glCommas, glDrewCones, glDrewLines, glDrewSegs, hasRingOrder,
      commaStats: drew.commaStats, markStats: drew.markStats, tags,
    };
    const funnelArt = painter2D.paintPattern(ctx, p2d);
    if (wants2DBlur) {
      ctx.restore();
      f.patScale = patScale; f.p2d = p2d;
      const blurred2D = P.get('2d-blur').draw(o, f);
      f.p2d = null;
      ctx = baseCtx;
      if (!blurred2D) {
        P.get('pool').draw(o, f);
      }
      ctx.save();
      layPlane(ctx, p2d);
      ctx.clip();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    }
    painter2D.paintOverlay(ctx, p2d, funnelArt);
    if (wants2DBlur && p2d.marksExposed === false && chainGL && chainGL.isActive && chainGL.isActive() && chainGL.blurInfo && chainGL.blurInfo()?.blurActive) {
      drew.unblurredMarks = true;
    }
  }

  /** The row '2d': the plane's picture on #c2, chain-gl's canvas hidden and its targets for a later shutter made ready. */
  function row2D(o, f) {
    const { isFluid, over } = f;
    drew.renderPath = ROWS['2d'].path;
    if (chainGL) {
      chainGL.setVisible(false);
      if (!over && !isFluid && chainGL.prepare2DTargets) prepPools(screenPx(W), screenPx(H));
    }
    return true;
  }

  /**
   * The row '2d-blur' in the plane: the picture painted on the pool, through chain-gl's shutter; where the generators
   * are to be exposed (o.exposeGenerators), only a shutter that is open counts. drawPlane2D's lines as they stood; true
   * where the shutter took it.
   */
  function blurPlane(o, f) {
    const { patScale, p2d } = f;
    const blurred2D = chainGL.blurCanvas2D({ ...planeShutter(o), sourceCanvas: pat2d, patScale });
    if (blurred2D && (!o.exposeGenerators || chainGL.blurInfo()?.blurActive)) {
      p2d.marksExposed = true;
      drew.renderPath = ROWS['2d-blur'].path;
      return true;
    }
    return false;
  }

  /** The row 'pool' in the plane: the picture made for the shutter, shown as it is. drawPlane2D's lines as they stood. */
  function poolPlane(o, f) {
    drew.renderPath = ROWS.pool.path;
    chainGL.setVisible(false);
    ctx.drawImage(pat2d, 0, 0, W, H);
    return true;
  }

  attachPatternGestures(
    canvas,
    D,
    {
      getRect,
      getWheelRect: () => (rectDirty ? getRect() : { left: rectLeft, top: rectTop }),
      invalidateRect: () => { rectDirty = true; },
      getRpx: () => Rpx,
      getCx: () => cx,
      getCy: () => cy,
      geom,
      sphereGeom,
      euclidGeom: () => D.euclidGeom(),
      scaleAt,
      isElsewhere: D.isElsewhere,
    },
    { onTap, onPan, onPanEnd, onMotion, onTurn, onZoom, onPlace: onPlace ?? D.shiftBy, turnStops, levels, isWheelZoomKey, isPainting, onPaintStart, onPaintMove, onPaintEnd },
  );
  D.canUseDomainGL = (opts) => {
    // (a radial view, radial-chart.js: the folding painter turns a pixel into its point by the disc's, Klein's, the
    //  half-plane's or the band's formula, and has none for these. The strands painter draws them, by proj().)
    if (D.kind === 'H' && isRadialChart(D.chart)) return false;
    // (nor has it the geodesic strip's, or the ring's)
    if (D.kind === 'H' && isOfTubes(D.chart)) return false;
    ensureDomainGLPass();
    return !!(domainGLPass && domainGLPass.canRender && domainGLPass.canRender(opts));
  };
  /**
   * It is on its way: can it have this picture of the hyperbolic plane, once it is there? { crisp, coarse }, what the plan asks of it then (plan-pattern.js, planPainter), or null. The 2D canvas lays the picture as that one will (canvas-bands.js),
   * and `stays` until it is there, where it has it already, or where the strands' painter, which may be there sooner, has bands of another width in the middle of the picture. (Else, as a print is pressed, that one has it at once)
   */
  D.willFold = (opts) => {
    if (isRadialChart(D.chart) || isOfTubes(D.chart) || !opts.model || !(painterComes() || domainGLPass?.awaits?.(opts))) return null;
    const domain = opts.domain || pieceOf(freshModel(opts.model));
    if (!canRenderDomainGL(opts, { domain })) return null;
    ensureSize();
    return { ...foldsAs({ G: geom(), Rpx, zoom: D.zoom, dpr }, domain), stays: standIn.isUp() || bakedSwell(D.chart, 1) > SWOLLEN };
  };
  const askDomainGL = (what, opts) => {
    ensureDomainGLPass();
    if (!domainGLPass || !domainGLPass[what] || !opts) return false;
    ensureSize();
    return !!domainGLPass[what]({
      W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, finer: D.finer, uhpAngle: D.uhpAngle,
      ...opts,
    });
  };
  D.isDomainGLCrisp = (opts) => askDomainGL('isCrisp', opts);
  D.isDomainGLCoarse = (opts) => askDomainGL('isCoarse', opts);
  D.laysMarks = (opts) => askDomainGL('laysMarks', opts);
  D.widerAt = (model, q) => domainGLPass?.widerAt?.({ model }, q) ?? null;
  D.warmDomainGL = (o) => {
    ensureDomainGLPass();
    if (!o || !domainGLPass || !domainGLPass.warm) return false;
    const hasAnyWeave = !!(o.weave && o.weave.length);
    const hasAnyCollar = !!(o.collar && o.collar.length);
    if (hasAnyWeave || (hasAnyCollar && !canUseChainGL(o.collar))) return false;
    ensureSize();
    const { dark, ground, ink, edge } = themePalette(o);
    const domOpts = buildDomOpts(o, {
      W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: o.kind, ground, edge, dark,
      ribbon: o.ribbon || 0.075,
      colors: o.colors,
      n: o.colors ? o.colors.length : (o.collar ? o.collar.length : 0),
      motion: null,
      mark: o.mark || null,
      ink,
      mirrorInk: o.mirrorInk || null,
      orders: o.orders || null,
      frames: (o.commas && o.commas.frames) || null,
      markUnit: o.markUnit || null,
      gap: o.gap || 0.5,
      levelGap: o.levelGap || 0,
      chart: o.chart || (o.kind === 'E' || o.kind === 'S' ? 'disc' : D.chart),
      uhpAngle: o.uhpAngle !== undefined ? o.uhpAngle : (o.kind === 'E' || o.kind === 'S' ? 0 : D.uhpAngle),
      lod: 0,
      drsTier: 0,
      sceneR: o.sceneR || 0,
    });
    return !!domainGLPass.warm(domOpts);
  };
  /** The context and the programs, now, where they are still to be begun (glSoon). The ball has no folding pass. */
  D.prepareGL = () => {
    // (the canvas has its size before its context: given after, it waits until the card is through with all it was sent)
    if (chainGL && !chainGL.isInitialized()) {
      ensureSize();
      if (W > 0 && H > 0) syncChainGLSize();
      if (!isTold) tellChain({ kind: D.kind, fluid: true }, { marksOff: true });     // (ahead of any picture of the pane's own, under a fluid that is up alone)
    }
    if (!chainGL || !chainGL.open(D.kind === 'S') || domainGLPass || !(foldingAsked || D.kind !== 'S')) return;
    domainGLPass = createDomainGLPass(chainGL.getGL(), chainGL.getEmptyVao(), chainGL, { asyncCompile, onReady: onShadersReady });
  };
  /** What one press or the first move of a hand can ask of this surface's painters, and is not made with the others. */
  D.prepareAhead = () => {
    if (!chainGL) return;
    D.prepareGL();
    if (D.kind === 'S') chainGL.prepareBallChart();
    if (D.kind === 'H') chainGL.prepareFields();
    if (D.kind === 'E' && D.euclidSubtype !== 'frieze') chainGL.prepareChartShutter();
  };
  /** One of the first draws of a ball as it moves, for a page that rests on another surface: a press may bring one, and a finger take it at once (sphere-gl.js, warmStep). True while there may be more. */
  D.prepareBall = () => D.kind !== 'S' && !!chainGL?.warmBall?.();
  /** What there is to say of the surface that is up, for the lists of what a press may ask for (plan-pane.js). */
  function toList(how) {
    const { kind, chart } = D, st = f.o?.model?.st;
    return { kind, chart, isStrip: kind === 'E' && D.euclidSubtype === 'frieze', hasCusps: kind === 'H' && !!st?.orders && cusped(st), ...how };
  }
  /**
   * For a page that has come to rest: one of the first draws by which a print of the short list is there as it is pressed, or then, where `whole`, one of the long list. Those onto the canvas go under the picture that stands, which is painted over each at once.
   * True while there may be more.
   */
  D.prepareList = (whole = false) => {
    if (!chainGL) return false;
    if (!chainGL.isInitialized()) return D.awaitsPainter();
    const step = (how) => chainGL.firstDraw(firstOfPress(toList(how)), { links: linkedForPress(toList()), paintAgain });
    // (behind the short list all that is left is linked for a surface of the other plane, where the draws with it take next to nothing: they are made in its first picture)
    if (step({}) || (isBackAtHand() && chainGL.linkAll())) return true;
    return (whole && (!!domainGLPass?.prepare?.(D.kind) || step({ whole }) || !!domainGLPass?.isComing?.(D.kind))) || (isBackAtHand() && !!domainGLPass?.prepare?.());
  };
  /** One more first draw with a program that the picture up has no need of, for a page that rests (chain-gl.js). True while there may be more. */
  D.firstDraw = () => {
    if (!chainGL) return false;
    const folds = chainGL.isInitialized() && domainGLPass;
    // (before all else the program of the painter that folds, for the plane that is up: Riemann's sphere and the long list are its. The other plane's comes behind everything)
    return !!folds?.prepare?.(D.kind || 'H') || chainGL.firstDraw() || !!folds?.prepare?.();
  };
  /** The same of those alone that another print waits for as a press brings it: also under a picture that moves (plan-pane.js, firstOfPress: `how`, { moves, whole }). */
  D.firstDrawForPress = (how) => !!chainGL && chainGL.firstDraw(firstOfPress(toList(how)), { links: linkedForPress(toList()) });
  /** A step of that beside a print that runs by itself, which it may not hold up: the painter's context, and what a card that links beside its line makes without holding a picture. True while there may be more. */
  D.prepareAside = () => {
    if (!chainGL || !(theLinks.isBeside() || isBackAtHand())) return false;
    // (a ball has a painter of its own on that context. Its programs come one after another by themselves, each drawn with at once: where that costs next to nothing)
    if (!chainGL.isInitialized()) { D.prepareGL(); return true; }
    if (D.kind === 'S' && chainGL.beginBall()) return true;
    return chainGL.firstDraw(firstOfPress(toList()), { links: linkedForPress(toList()), isAside: true });
  };
  /** May what a press near brings be made under a picture that moves? (chain-gl-programs.js) */
  D.mayComeAhead = () => !!chainGL && chainGL.mayComeAhead(linkedForPress(toList()));
  /** Whether it has any to make: all of them again, once its context was taken away and given back. */
  D.hasFirstDraws = () => !!chainGL && chainGL.hasFirstDraws();
  /** The names of the picture as a motion has them, a little at a time (copy-labels.js). True while there may be more. */
  D.nameAhead = nameAhead; D.hasNamesToCome = hasNamesToCome;
  D.prepareGLTargets = () => {
    if (lastDrawFluidNoMarks || !chainGL || !chainGL.prepare2DTargets) return false;
    D.prepareGL();
    ensureSize();
    const [wPx, hPx] = syncChainGLSize();
    // (the textures a picture painted on a canvas goes up by are of the canvases' own sizes, as ensureSize makes them.
    // Named by the screen's size, they were made anew here at every rest, and again, at the canvases' size, in the
    // first frame of the next turn: every print with a canvas of its own, the Clocks among them)
    prepPools(wPx, hPx);
    if (chainGL.warmPixelProbe) chainGL.warmPixelProbe();
    if (chainGL.warmSpherePass) {
      // (a ball is up, or the next one comes up on a flat chart)
      chainGL.warmSpherePass({ W, H, dpr, cx, cy, Rpx, isPhone: phoneForGlobeDraw(), onBall: D.kind === 'S' || D.sphereChart !== 'globe' });
    }
    if (lastRingRest && chainGL.captureRingAnchor && (!chainGL.hasRingAnchor || !chainGL.hasRingAnchor(lastRingRest.key))) {
      chainGL.captureRingAnchor(canvas, lastRingRest.key, lastRingRest.tx, 1.0);
    }
    // (the shutter of Riemann's sphere and the projective disc is a program of its own: made now, and not in the first turn)
    if (D.kind === 'E' && roundRim('E', D.euclidChart)) chainGL.prepareChartShutter?.();
    else chainGL.prepareShutter?.(D.kind, D.chart);
    return true;
  };
  D.warmSphereMarks = (o) => {
    if (!o || !chainGL || !chainGL.warmSphereMarks || !o.sphereCanonScene) return false;
    ensureSize();
    const { dark, ground, ink, edge } = themePalette(o), over = o.fluid ? { fluidMarks: true } : null;
    return chainGL.warmSphereMarks({
      o: { ...o, ...over, ground, edge, ink, mirrorInk: o.mirrorInk || mirrorInk(dark, !!over) },
      canonScene: o.sphereCanonScene, viewS: o.sphereView || (o.scene && o.scene.view) || null,
      W, H, fitW: fitWidth(), dpr, Rpx, RpxBase,
      sphereChart: D.sphereChart,
      peircePan: o.peircePan || D.peircePan,
      zoom: o.zoom || D.zoom,
      isPhone: phoneForGlobeWarm(),
    });
  };
  D.resetGpuMonitor = () => { if (chainGL && typeof chainGL.resetGpuMonitor === 'function') chainGL.resetGpuMonitor(); };
  D.domainGLStats = () => (domainGLPass && domainGLPass.cacheStats ? domainGLPass.cacheStats() : null);
  D.getChainGL = () => chainGL;
  D.redrawGL = () => {
    drewInFull();
    if (domainGLPass && drew.domainOpts && domainGLPass.render) {
      const res = domainGLPass.render({ ...drew.domainOpts, motion: null, lod: 0, drsTier: 0 });
      if (res && res.rendered) { drew.domainInfo = res; drew.renderPath = ROWS.folding.path; return; }
    }
    if (marksOver) { domainGLPass.render({ ...marksOver, motion: null }); return; }
    if (chainGL) chainGL.redraw();
  };
  /** Whether the group's marks stand on the WebGL canvas, over a print that has a canvas of its own: they are drawn again before that canvas is read, as a picture on it is. */
  D.marksOver = () => !!marksOver;
  /** Whether that canvas shows a turning ball's marks on black: a meter's look at it is none at the print. */
  D.marksOnly = () => marksOnly;
  D.chainGL = () => !!((chainGL && chainGL.isActive()) || (drew.domainInfo && drew.domainInfo.rendered));
  D.hasChainGL = () => !!(chainGL && chainGL.isReady());
  /** Does the 2D canvas paint in the place of a painter in WebGL that is still to be begun (glSoon), or whose programs are on their way? Or is it at what follows on its first picture? (A picture comes as they are there: onShadersReady) */
  D.awaitsPainter = () => !!glTask || !!chainGL?.isComing?.() || !!chainGL?.isFollowed?.();
  D.canReprojectGL = () => !!(drew.usedRimOnly && chainGL && chainGL.hasSharpAnchor && chainGL.hasSharpAnchor());
  D.invalidateSharpAnchor = () => {
    drew.usedRimOnly = false;
    if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();
  };
  D.reprojectGL = (args) => P.get('reproject').draw(args);
  /**
   * The row 'reproject': the last picture, which chain-gl holds (its sharp anchor), moved to the view asked for, #c2
   * keeping its rim; the pane's door to it is D.reprojectGL. D.reprojectGL's lines as they stood; true where it moved.
   */
  function rowReproject({ chart = D.chart, uhpAngle = D.uhpAngle, dark = false, motion = null, zoom = D.zoom, reprojPsu = null } = {}) {
    if (deepState || !drew.usedRimOnly || !chainGL || !chainGL.reproject || !reprojPsu) return false;
    ensureSize();
    if (Number.isFinite(zoom) && zoom > 0 && zoom !== D.zoom) {
      D.zoom = zoom;
      logZoom = Math.log(zoom);
      Rpx = RpxBase * D.zoom;
      D.scaleE = scaleEOf();
    }
    // (the zoom's own shutter, as a drawn frame has it. A frame that then cannot be moved is drawn, at this same zoom:
    // it is given back what the frame before it had, and takes the step itself)
    const was = [drawn, zoomed, passed], stepped = withZoomStep(motion, true, 'H', chart, drawn.model);
    const ok = chainGL.reproject({ W, H, dpr, cx, cy, Rpx, chart, uhpAngle, zoom: D.zoom, motion: stepped, reprojPsu });
    if (!ok) { [drawn, zoomed, passed] = was; return false; }
    drew.renderPath = ROWS.reproject.path;
    if (shutterOver({ kind: 'H', dark, motion }, stepped)) c2RimKey = '';
    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|0|' + (deepState ? `d${deepState.mode}` : `${cx.toFixed(1)}|${cy.toFixed(1)}|${Rpx.toFixed(2)}|${D.zoom.toFixed(4)}`);
    const cusps = drew.shownRef?.ideal || NONE;
    if (cusps.length || c2RimKey !== rimKey) {
      resetBaseCtx();
      if (!deepState) { strokeRim(baseCtx, cx, cy, Rpx, 1.2, dark); strokeHole(baseCtx, geom(), 1.2, dark); }
      c2RimKey = cusps.length ? '' : rimKey;
    }
    // (the marks of its cusps lie where that picture has moved them to)
    if (cusps.length) { const M = psuToSO21(psuInv(reprojPsu)); layCusps({ G: geom(), dark, ink: themePalette({ dark }).ink }, cusps.map((c) => ({ f: c.f, X: apply(M, c.X) }))); }
    drew.patScale = 1.0;
    return true;
  }
  D.blurInfo = () => blurInfoOf(drew, chainGL);
  D.lodInfo = () => ({ ...D.blurInfo(), patScale: drew.patScale });
  D.lodState = () => lodStateOf(D.blurInfo() || {}, drew);
  D.renderPath = () => drew.renderPath;
  D.kickGlProbe = (meta = null) => (chainGL && typeof chainGL.kickPixelProbe === 'function' ? chainGL.kickPixelProbe(meta) : false);
  D.clearGlFrameDrawn = () => { if (chainGL && typeof chainGL.clearDefaultFboDrawn === 'function') chainGL.clearDefaultFboDrawn(); };
  D.pollGlProbe = () => (chainGL && typeof chainGL.pollPixelProbe === 'function' ? chainGL.pollPixelProbe() : null);
  D.hasGlProbePending = () => !!(chainGL && typeof chainGL.hasPixelProbePending === 'function' && chainGL.hasPixelProbePending());
  D.isGlActive = () => !!(chainGL && !marksOver && typeof chainGL.isReady === 'function' && chainGL.isReady() && typeof chainGL.isActive === 'function' && chainGL.isActive());
  D.getGpuMetrics = () => (D.isGlActive() && typeof chainGL.getGpuMetrics === 'function' ? chainGL.getGpuMetrics() : null);
  D.Rpx = () => { ensureSize(); return Rpx; };
  D.cx = () => { ensureSize(); return cx; };
  D.cy = () => { ensureSize(); return cy; };
  D.fitW = () => { ensureSize(); return fitWidth(); };
  D.paintView = () => {
    ensureSize();
    const G = D.kind === 'H' ? geom() : null;
    const Gs = D.kind === 'S' ? sphereGeom() : null;
    const Ge = D.kind === 'E' && D.euclidChart !== 'plane' ? D.euclidGeom() : null;
    return {
      kind: D.kind,
      chart: D.kind === 'S' ? D.sphereChart : D.kind === 'E' ? D.euclidChart : D.chart,
      W,
      H,
      fitW: fitWidth(),
      zoom: D.zoom,
      originScale: G ? G.originScale : Gs ? Gs.originScale : Ge ? Ge.originScale : D.scaleE,
      scaleE: D.scaleE,
      Rpx,
      cx,
      cy,
      geom: G,
      sphereGeom: Gs,
      euclidGeom: Ge,
      scaleAt: (p) => (G ? chartScaleAt(G, p) : Gs ? sphereScaleAt(Gs, p) : Ge ? euclidScaleAt(Ge, p) : D.scaleE),
      targetPx: Math.max(11, Math.min(20, 0.028 * Math.min(W, H))),
    };
  };
  // The pane's painters, one row each (src/plan-pane.js ROWS: name, path, layer), in the registry D.draw's worlds ask
  // them by: whether each can draw at all (caps, no effect), its body (draw), what it drew as its engine says, its
  // warmer. A painter of two worlds (the folding pass, chain-gl's shutter for a mesh or a 2D picture, the pool) draws as
  // the world in hand asks (f.world).
  const always = () => true;
  const chainReady = () => !!(chainGL && chainGL.isReady());
  const chainTold = () => (chainGL && chainGL.blurInfo ? chainGL.blurInfo() : null);
  const byWorld = (projected, plane) => (o, fr) => (fr.world === 'projected' ? projected(o, fr) : plane(o, fr));
  P.add({ ...ROWS.bad, caps: always, draw: rowBad, drew: null, warm: null, release: null });
  P.add({ ...ROWS['sphere-2d'], caps: always, draw: rowSphere2D, drew: null, warm: null, release: null });
  P.add({ ...ROWS['2d'], caps: always, draw: row2D, drew: null, warm: null, release: null });
  P.add({ ...ROWS['flat-2d'], caps: always, draw: rowFlat2D, drew: null, warm: null, release: null });
  P.add({ ...ROWS.pool, caps: always, draw: byWorld(poolProjected, poolPlane), drew: null, warm: null, release: null });
  P.add({ ...ROWS['sphere-gl'], caps: () => !!(chainGL && chainGL.isReady() && typeof chainGL.renderSphere === 'function'), draw: rowSphereGL, drew: chainTold, warm: D.warmSphereMarks, release: null });
  P.add({ ...ROWS.folding, caps: () => !!(domainGLPass && domainGLPass.render && (!domainGLPass.isReady || domainGLPass.isReady(D.kind))), draw: byWorld(foldingProjected, foldingPlane), drew: () => drew.domainInfo, warm: D.warmDomainGL, release: null });
  P.add({ ...ROWS['strands-gl'], caps: chainReady, draw: rowStrands, drew: chainTold, warm: null, release: null });
  P.add({ ...ROWS.mesh, caps: chainReady, draw: byWorld(meshRing, meshPlane), drew: chainTold, warm: null, release: null });
  P.add({ ...ROWS['2d-blur'], caps: chainReady, draw: byWorld(blurRing, blurPlane), drew: chainTold, warm: null, release: null });
  P.add({ ...ROWS.reproject, caps: chainReady, draw: rowReproject, drew: chainTold, warm: null, release: null });
  return D;
}
