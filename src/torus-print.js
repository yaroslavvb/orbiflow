// The two sides of the tile are *translations*, including any extra copies
// needed to get back to the same colour and time. Keep the visible camera
// and its URL independent of the plane used to supply the texture.
import { printedNow, recordWith } from './body-figure.js';
import { alongWaist } from './body-torus.js';
import { eyeLeft, printedUnfold } from './printed-unfold.js';
import { figureOf, isDiscShape, printedShape } from './printed-shapes.js';
import { PAINTED, isPainted, sheetKeyOf } from './skin-sheet.js';
import { I3, PLANES, kindOf, sameView } from './three-planes.js';
import { comeBack, refreshView, whileNamed } from './model.js';
import { modelOfEuclid } from './euclid-model.js';
import { flatFit, FRIEZE_PERIOD, FRIEZE_STRIP_SCALE } from './euclid-rosette.js';
import { modelOf } from './flat.js';
import { planeSublatticeVectors } from './plane-sublattice.js';
import { ORIGIN, apply, inv, mul, rot } from './hyp.js';
import { keyOf } from './tree.js';
import { doubleDomain } from './double-domain.js';
import { tripleDomain } from './triple-domain.js';
import { ZOOM_MAX } from './chart-common.js';
import { goTo } from './slider-hold.js';
import { radialParam } from './radial-chart.js';
import { radialPainter, radialWorn } from './plan-views.js';
import { coatGround, coatInk, coatPixels } from './plan-surface.js';
import { density, nowMs, screenDensity, setCoatDensity } from './browser.js';
import { afterPicture } from './loop.js';
import { begunLate } from './rhythm.js';
import { whenEmptied } from './print-canvas.js';
import { createCanvasBytes } from './canvas-bytes.js';
import { theLine } from './card-line.js';
import { engineDraws, inksHands, isFlow, runsOn, takesTc, thinsOut, turnsBands, usesScrollLayout } from './print-kinds.js';
import { tcApplies } from './tc-kernel.js';
import { picToDomMatrix, tcSigOf } from './fluid-domain.js';
import { ROWS, skinParts, skinPrint } from './skin-print.js';
import { nearCopies, reachesPast, reachOf } from './printed-near.js';
import { coatPlace, inkAsks, laidOver, viewAbout } from './coat-place.js';
import { standing as axesStood } from './gl3-printed.js';
import { strandsOnRims } from './strand-rails.js';
import { openShape, opensOnStage, pictureOf } from './open-unfold.js';
import { PAPER } from './open-shape.js';
import { countOf } from './open-count.js';
import { poincareOf, poleOf } from './disc-pole.js';
import { unfoldsOnto } from './chart-kinds.js';
import { endsOf, finerPartsInSteps, packed, roundPicture, sightOf } from './open-picture.js';
import { createRest } from './in-steps.js';
import { CLOCK_WHOLE } from './clocks.js';
import { inv3, mul3, smooth } from './gl-math.js';
import { carried, goneBefore, moved } from './open-hand.js';
import { ONCE_MORE, createFineCoat } from './fine-coat.js';
import { createFlatCoat, layPart } from './flat-coat.js';
import { bakeStep, isScrollBaked, scrollsOn } from './skin-scrolls.js';
import { turnsInk } from './pebbles.js';
import { torusSheet } from './torus-unfold.js';
import { weaveKeeps, wovenOn } from './weave-copies.js';
import { weaveStrands } from './weave-strands.js';
import { everyMirror } from './gen-omit.js';
import { ALL_OUT } from './vendor/folding/journey.js';

// True when all hexagons of the oo/ooo fundamental domain sit inside 92% of the equidistant disc radius,
// so switching the offscreen texture to `equi` gives uniform texel density on all handles without clipping
// when Pattern is panned far off-centre.
export function fitsEqui(model, reach) {
  if (!(reach > 0)) return false;
  const id = printedShape(model);
  const dom = id === 'triple' ? tripleDomain(model) : id === 'double' ? doubleDomain(model) : null;
  if (!dom || !model?.geo?.hex) return false;
  const read = inv(dom.camera);
  const limit = Math.cosh(0.92 * reach);
  for (let i = 0; i < model.geo.hex.length; i++) {
    const verts = model.geo.hex[i].verts;
    for (let p = 0; p < 2; p++) {
      const F = dom.frames[i][p];
      for (const v of verts) {
        const q = apply(read, apply(F, v));
        if (!(q[2] <= limit)) return false;
      }
    }
  }
  return true;
}

export function torusCell(model, print) {
  if (model?.kind !== 'E' || model.st?.key !== 'o') return null;
  return periodCell(model, print);
}

/** So many of the plane's units a picture of it has across at zoom 1, but for a margin. */
const ACROSS = 4.7;
/**
 * The picture of a strip while its copies come: as many of its repeats side by side as go into it, and all of its width. Along the strip it goes on without end, and across it ends (`ends`: gl3-printed.js,
 * uHeld). Until Thu 24 Dec 2026 it was the Pattern as it stood, 5 units of it, which began again at what is no repeat: every few pebbles one had two halves of two colours, and where the picture was high
 * the strip came a second time above and below.
 */
export function stripCell(model, print) {
  if (!model.st?.frieze) return null;
  const [a] = planeSublatticeVectors(model, modelOfEuclid(model.st), print), long = a && Math.hypot(...a), V = model.st.view;
  if (!(long > 0)) return null;
  // (the strip's axis is the line y = 0, and it is printed to three quarters of a repeat on either side)
  const n = Math.max(1, Math.floor(ACROSS / long)), high = Math.max(ACROSS, 2 * (Math.abs(V[5]) + FRIEZE_PERIOD * FRIEZE_STRIP_SCALE + 0.1));
  const c = cellOf(model, print, [n * a[0], n * a[1]], [(-a[1] / long) * high, (a[0] / long) * high]);
  return c && { ...c, ends: [0, 1] };
}

function periodCell(model, print) {
  const fm = model.euclid ? modelOfEuclid(model.st) : modelOf(model.st);
  const [a, b] = planeSublatticeVectors(model, fm, print);
  if (!(a && b) || model.st.rosette) return null;
  // (the donut that the scissors have open is cut round its tube, and that is its waist: body-torus.js)
  return cellOf(model, print, ...(figureOf(model)?.isLent ? alongWaist(fm, [a, b]) : [a, b]));
}

function cellOf(model, print, a, b) {
  const V = model.st.view;
  // CSS y points down. Translation of the camera changes only the phase
  // at the centre of this repeat. Rotation changes both edge vectors.
  const vector = ([x,y]) => [V[0]*x + V[1]*y, -V[3]*x - V[4]*y];
  const [ax, ay] = vector(a), [bx, by] = vector(b);
  const span = Math.max(Math.abs(ax) + Math.abs(bx), Math.abs(ay) + Math.abs(by));
  const det = ax*by - ay*bx;
  if (!(Math.abs(det) > 1e-9 && Number.isFinite(span))) return null;
  const k = model.euclid ? model.st.key : '2222';
  const key = `${k}|${print}|${a[0]},${a[1]}|${b[0]},${b[1]}|${V[0]},${V[1]},${V[2]},${V[3]},${V[4]},${V[5]}|${model.st.len ?? ''}|${model.st.tw ?? ''}`;
  // Inverse basis, for un-shearing the flat parallelogram into a UV tile.
  // home: from the tile's UV to the model's own plane, for a print that is a rule (skin-print.js).
  return { basis: [ax, ay, bx, by], inverse: [by/det, -ay/det, -bx/det, ax/det], span, key,
    home: mul3(inv3(V), [ax, bx, -(ax+bx)/2, -ay, -by, (ay+by)/2, 0, 0, 1]) };
}

/** From here on in the copies' way so many of them are out that the pattern itself is soon to fill what they leave (printed-unfold.js, groundOf; gl3-printed.js draws it alone from 0.8 on). */
const MOST_OUT = 0.56;
/** Where the print is another then, it goes over from the one picture to the other in so many ms: half a dozen pictures, in which a copy that is still on its way goes no farther than its own edge is wide. */
const HANDS_OVER = 100;
/**
 * And where each copy is read at its own place in one picture of the disc or of the globe (roundPicture), that takes in more of the pattern as they come, in so many steps of their way, always for the end of the step. (Laid anew for every picture
 * of the way it was painted and sent to the card 110 times in the 3 s that 532 takes there and back in the Weave, and WebKit takes 7 to 18 ms for each)
 */
const COMES_IN = 20;
/**
 * A weave lies on the closed shape strand by strand, each in one colour (weave-strands.js), and the sheet ends in the colours of the Pattern. It goes over to those in the middle of the fold, where all of it is on its way, in so many ms; and a thumb
 * that rests there, within so much of it, has the ones that it came with.
 */
const RECOLOURS = { t: 0.5, stays: 0.05, ms: 200 };
/**
 * So far a hand may slide the disc, in its own length, before the picture that the copies read is drawn anew: what is in the middle then was drawn a tenth smaller, and what is halfway to the rim behind it a
 * third. A quick hand goes so many steps, and STANDS_MOST at the most: nobody sees a softer picture in a smear of its own width.
 */
const STANDS = 0.6, STANDS_STEPS = 8, STANDS_MOST = 1.6;
/** And so far from the tile that the pattern is told from it may be drawn, as the hyperbolic cosine of it (drawnFrom). */
const NAMED = 30;
/** So far a hand may turn the globe, in radians, before the picture round the open tile is laid anew. */
const ROOM = 0.35;
/** How far the pattern may slide before the surface is read off other copies and the stage laid anew for them, where the farthest place read lies D from the middle. */
const slackOf = (D) => Math.min(0.3, 0.2 * D);
/** So long the stage's last picture takes to go, ms; and where the Pattern stands in another chart than the one it unfolded onto, so long it first stands there while that comes up round it. */
const GOES = 420, COMES = 150;
/**
 * On the way back from there the picture of the end goes by the way too, and has gone by this place of the copies' way, however quick Play or the thumb is: where they begin to leave. Over copies on their way it was seen beside them, for a
 * third of a second under Play, and a press on the rail showed the whole Pattern over a few copies (28 and 29 Dec 2026). The last copies of a globe leave at once, by its rim and behind it: there it has four to six pictures under Play, about as HANDS_OVER.
 */
const GONE_BY = Object.freeze({ H: ALL_OUT, E: ALL_OUT, S: 0.85 });
/** How long the page has to have stood still, ms, before the Pattern's painter draws a picture to be warm; and how many it draws. And so long after it was last asked for them nothing else moves (warms). */
const REST = 600, WARM = 2, HELD = 500;
/** So little of the copies' way is behind the tile where a hand has moved it, before any of them comes. */
const FIRST = 1e-9;
/** So near to the middle of the picture, of the plane's own unit, the Pattern has a tile in its middle (toMiddle): 40 px on a disc 800 wide. */
const AMID = 0.2;
/** So long after a press of Unfold, ms, the first picture that comes to a bare figure goes over it, and does not take its place at a stroke. */
const CHANGES = 1500;
/** The Pattern's middle in the middle of its pane. */
const MIDDLE = Object.freeze([0, 0]);
/** How far from the middle of the picture the point stands that the view V had in the middle at V0. */
const slid = (V, V0) => Math.acosh(Math.max(1, mul(V, inv(V0))[8]));
/**
 * The page's own figure, painted (skin-sheet.js), wears a picture of its own: made from where the figure's sheet lies in the middle, and near
 * enough that the sheet fills it, whatever the Pattern's own view is. (Not with the scissors on: then the picture is in sight beside the
 * figure, and stands as he has it.) On a hyperbolic surface with far ends it is the equidistant disc, which has room for them.
 *   ball, plane   which picture it is, where it is not Poincaré's disc;   lens  how many times nearer than at zoom 1
 */
function ownCell(shape, printKind, { whole, cover, cellScale }) {
  const fill = 0.96 / shape.wide, reach = shape.kappa > 0 && fill < 1.25 && radialWorn(printKind) ? radialParam('equi') : 0;
  if (reach > 0 && shape.reach < 0.96 * reach) return { disc: true, own: true, reach };
  // (how many of its units the flat plane has at zoom 1 where the discs have their radius, 0.47 of the picture: 2.35, and for a rosette what the page
  // has set. A rosette's sheet may be wider than that, and then the picture is seen from farther off)
  if (!shape.kappa) return { disc: true, own: true, plane: true, lens: Math.max(0.5, Math.min(60, (fill * 470) / flatFit(1000, 1000, { whole, cover, cellScale }))) };
  return { disc: true, own: true, lens: Math.max(1, Math.min(60, fill)), ...(shape.kappa < 0 ? { ball: true } : null) };
}
/** A strip and a rosette repeat over no parallelogram, and have no tile of the pattern as a cell. With a print that is a rule, or with the Pattern in sight beside the figure, they read the Pattern as it stands. */
const ownPlane = (id) => (id === PAINTED.E ? { disc: true, plane: true, lens: 1 } : null);

/** The stage off the screen is so wide, CSS px, where no pane says another width (page.css, .slot-small); a disc has so much of it for its radius; and the pen goes over to the Pattern's own in so many steps. */
const PLAIN = 580, RADIUS = 0.47, PENS = 12;
/** All of the disc, as far as anybody knows (inkWithin). */
const ALL_OF_IT = Object.freeze([1, 1]);
/** The fluid's piece lies about the place that the figure is read about where a cell of its ink is so much narrower there. */
const FINER_BY = 0.97;
/** The picture that a figure wears has so many px to its side at the most; and has as many once a hand that has brought it nearer rests. */
const FINEST = 2048;
/** Does it flow, and is it as wide everywhere as the surface has it, the same from near by as from far off? (The Jets, the Fluid and the Waves. Not the Ripples, whose rings are so many px wide in any picture) */
const flowsTrue = (kind) => isFlow(kind) && radialWorn(kind);
/** Does it flow, or is it laid copy by copy (the Scrolls, the Clocks, Draw)? Then it is another picture at another size, and the Pattern lays no light on its globe with it. */
const flowsOrCopies = (kind) => isFlow(kind) || usesScrollLayout(kind);

/** A canvas of the stage that an engine draws in WebGL: the Jets', the Waves', the Ripples', the strands'. */
const drawnInGl = (layer) => ['chain-gl', 'fluid-gl', 'fields-gl', 'waves-gl'].some((c) => layer.classList.contains(c));

// The same painters and living simulation that supply Pattern draw on the
// off-screen stage. Sample immediately, before WebGL discards its buffers.
// No style/label overlays, extra solver step or page screenshot, and no pixel read back but in WebKit (canvas-bytes.js).
// fluidAlone: does the fluid have the Pattern to itself, with nothing drawn above it?
// isAwaited: is what stands on the stage still the print of before (fluid-loop.js, arrive)?   inks: the settings of the print that change its look, in a word
// scrollsWorn(px): what the Clocks or the Scrolls show now, for a closed figure that works them out for itself (clocks-view.js, worn); null in another print
// flowPiece: the piece of the surface that the fluid has its ink on (fluid-domain.js), or null;   level: the level of the quality
// isPaneSeen: is the Pattern in sight in a pane of its own, beside the figure (page-layout.js, shown2)?   strands: the weave that is on (page-weave.js, strandsWorn);   unfolds: is Unfold up, or coming up (page-guests.js, unfNow)?
export function createTorusPrint({ stage, stage2, disc, page, isDark, onCellChange, paneDraws = () => false, fluidAlone = () => false, isAwaited = () => false, onPaint = () => {}, onLines = () => {}, busy = () => false, ownChart = () => '', marked = () => false, flows = () => false, drawApart = null, inks = () => '', scrollReach = () => 0, scrollsWorn = () => null, layPattern = null, layOver = null, flowPiece = () => null, level = () => 0, isPaneSeen = () => true, strands = () => null, unfolds = () => false }) {
  let tile, ctx, shape = null, cell = null, shapeView = null, shapeRoot = 0, shapeOf = null, seen = null, shown = null, journey = null, zoom = 1, off = MIDDLE, rule = null, drawnAt = 0, seenFrom = null, isAway = false;
  // A print that is a picture, on a surface of the disc. near: the figure read off the copies nearest the picture's middle
  // (printed-near.js; null where it lies nearest as it is), asked at the view `askedAt`; same: was the pattern the same in every
  // copy then; laid: how the stage stands for the picture that is drawn next (layOut), and worn: how it stood for the one that the figure wears.
  // spot: and of a flow, for which the picture stands where the figure has the most of it (coat-place.js), what that gave;  spotOf: the mesh that it was sought for, null where none is asked for
  // place: where on the surface that is (its C0, and `of`, the surface by its pairs of pants), with what was found there last, for which mesh and with which `root` of the pattern; whether the fluid's piece has finer ink for the figure there than about its own
  // middle, once it has been asked: flowPlace; and whether the fluid has left it since, for the scissors (isLeft)
  let near = null, askedAt = null, same = true, handed = false, laid = null, worn = null, spot = null, spotOf = null, place = null;
  // (in WebKit a picture that runs is worn when the page has its bytes, with the next one)
  const late = createCanvasBytes();
  /** The stage has as many pixels as the card can afford (plan-surface.js) while the figure reads it, with the scissors on too, though it is in sight then in the small pane; and the screen's own else: a print that is a rule reads none, and a fluid on the donut makes its tile itself (torus-raster.js). True where that has changed, and what stands on the stage is to be drawn anew. */
  let coat = 0, read = '', wide = ' ', side = PLAIN, finer = false;
  function fill(anew = false) {
    const now = !!cell && !rule && page.print.torusMode === 'paint' && !fluidCell();
    // (its side is asked for here alone, and not in every frame: it is another one as the scissors come and go, and with the pane that it is to be as wide as)
    const near = now && !!hand && finer, as = now ? `${page.layout.decomposing}|${paneSide()}|${screenDensity()}|${near}|${sidesNow() ?? ''}` : '', was = wide;
    if (as === read && !anew) return false;
    // (the donut under a flow makes its tile itself, off a stage as wide as it is: what a shape before it was laid with goes)
    if (now || fluidCell()) widen();
    side = now ? acrossOf(stage2.getBoundingClientRect(), sidesNow()) : 0;
    // (and on a screen with one pixel to a CSS pixel half as many do)
    const k = side > 0 ? (near ? FINEST : coatPixels(stage.card?.(), begunLate()) || 2 * plainSide()) * screenDensity() / (2 * side) : 0;
    read = side > 0 ? as : '';
    if (Math.abs(k - coat) < 1e-3 && was === wide) return false;
    setCoatDensity(coat = k);
    disc.invalidateSize?.();
    return true;
  }
  /**
   * Has a hand brought what lies open so much nearer that its picture is soft? Then that is made anew once the hand rests (rested), as fine as the first class of cards has it (plan-surface.js), and stays so
   * until it rests again. A print that runs is drawn in every frame, and stays as it is. So do the Scrolls: they are painted again some ten times in a swipe, and at 2048 px WebKit takes 18 ms to send each to the card, at an iPad's 1160 seven
   * (found Fri 25 Dec 2026, before it was live). Their finer parts have them sharp at rest.
   */
  const broughtNearer = () => !!hand && !!laidOpen() && zoom > 1.25 * hand.zoom && !isFlow(page.print.kind) && !usesScrollLayout(page.print.kind);
  /** The hand rests. */
  function rested() { settled = true; restAt = nowMs(); if (shape?.kappa) lying = null; finer = broughtNearer(); layAnew(); if (fill()) onCellChange?.(); partsSoon(); }
  /**
   * Out of sight it is as large as the pane that the Pattern stands in at the end of Unfold, and has the pixels that it has at any size: a painter holds a band, a line and a border to
   * so many CSS px, so they are as wide in the one as in the other. (Until Thu 24 Dec 2026 it was PLAIN px wide always. On his laptop, where the pane has 1000, the
   * Voronoi's bands shrank to a little more than half in the last frame.) Not for a print that flows: what stirs it goes by the size of its stage. That has as many pixels always, and is as long as what the closed figure reads of it (sidesNow).
   */
  function widen() {
    const to = paneSide(), slot = stage2.parentElement?.style, [px, high] = sidesNow()?.map((v) => `${Math.round(v * plainSide())}px`) ?? [to > 0 ? `${to}px` : '', ''];
    if (`${px} ${high}` === wide) return;
    slot?.setProperty('--worn', px); slot?.setProperty('--worn-high', high);
    wide = `${px} ${high}`;
  }
  /** The two sides that a flow's picture is laid with (coat-place.js, laidOver); null: it is a square, or the pane. */
  const sidesNow = () => (fluidCell() ? null : laid?.cell?.sides ?? null);
  /** How wide it is; and where a flow's picture is laid longer than high, or higher (`sides`), the side of the square one that these are told by. */
  const acrossOf = ({ width = 0 } = {}, sides = null) => (sides ? width / sides[0] : width);
  /** How wide the stage is where nothing says another width (page.css, .slot-small). */
  const plainSide = () => Math.min(PLAIN, globalThis.innerWidth || PLAIN);
  const paneSide = () => (isFlow(page.print.kind) ? 0 : Math.round(stage.side?.() || 0));
  /** So much of the hyperbolic plane's unit a px has in the middle of the Pattern. */
  const unitOf = () => 2 / (RADIUS * (side || PLAIN));
  /**
   * How wide the painters' px is, [so much of the plane's unit, 0 to 1]. In a picture of the hyperbolic plane what is held to so many px is another width of the
   * surface at each place, and the figure, which is read off several copies, and at rest off several pictures, would have a step where one meets the next. So it is
   * held to what it has in the middle of the Pattern, everywhere (0), and goes over to what the Pattern has as the copies come (1). null: they are the picture's own px.
   */
  function penOf(way, tile = 0) {
    // (a flat shape under the scissors has a picture of its own, painted in their small pane, isApart: held to that pane's px a line was three times as wide on the shape as in the picture that the whole stage has without them, and Voronoi's
    // band on o twice, for it is no wider than it is far from the edge of its piece. Until Tue 29 Dec 2026 all of them swelled as the scissors came on)
    if (way === 'repeat' && page.layout.decomposing && !runsOn(page.print.kind)) { const s = stage.side?.() || PLAIN; return [1 / flatFit(s, s, disc), 0]; }
    if (shape?.kappa !== 1 || isFlow(page.print.kind) || !['own', 'close', 'pane', 'tile', 'round'].includes(way)) return null;
    const unit = unitOf(), b = way === 'tile' || way === 'round' ? Math.min(1, Math.round(PENS * tile / MOST_OUT) / PENS) : 0;
    // (the scissors' pane is in sight, and small. Half its own px: neither its lines too thin nor the figure's too thick)
    return [way === 'pane' ? Math.max(unit / 2, 2 / (RADIUS * (stage.side?.() || PLAIN))) : unit, b];
  }
  /** The Quotient and the Pants are worn as a rule (skin-print.js), which the stage asks for each of its own pixels: nothing is
   *  drawn off the screen for them. The rule is the one of now: the theme, the Pants' cut and the sliders each make another. */
  // (one whose table is longer than what the card holds, more than thirty pairs of pants, is worn as a picture)
  const ruleOf = (model, kind) => { const made = skinPrint(model, kind, { cut: page.print.cut, dark: isDark() }); return made && made.rows <= ROWS ? made : null; };
  function dress() {
    const print = page.print;
    rule = cell && print.torusMode && !plain() ? ruleOf(page.view.m, print.kind) : null;
    stage.setSkin?.(rule, cell?.home ?? null);
    return !!rule;
  }
  // The end of Unfold is the Pattern's own canvas, and a painter that has drawn nothing yet takes some 40 ms over each of its
  // first two pictures (its programs, the print's own strands): a late frame just as the sheet hands over. With a print that is
  // a rule nothing has been painted by then. So they are, once for a surface and a print, when all of the page has stood still for a
  // while, and each only if it does then. (Until Wed 23 Dec 2026 it drew for 700 ms, and asked the figure alone whether it stood
  // still: under an Unfold that played, at 44 ms a picture, his phone lost 60 pictures in two seconds)
  // Where the key was pressed before that they are drawn while the tile rests on its way, and nothing moves then either. A surface
  // that is its own tile has no such rest, and sets out when they are drawn: warms. (Its way passes the tile, and one that a program had asked for since was drawn there: Mon 28 Dec 2026)
  let warmed = '', toWarm = 0, due = false, timer = 0, lastFrame = 0, heldTill = 0;
  const isHeld = () => nowMs() < heldTill, resting = () => journey?.t === 0 && journey.tile === 0 && !journey.passes && !disc.hasHand?.() && !disc.moving?.(), still = () => isHeld() || resting() || !busy();
  const warmIn = () => { timer = setTimeout(warm, REST); timer.unref?.(); };
  function warmLater() {
    lastFrame = nowMs();
    if (warmed !== rule.key) { warmed = rule.key; toWarm = WARM; due = false; }
    // (in a hold the next one waits for the painter's programs, and does not stand on the 2D canvas too)
    if (due) due = still() && --toWarm > 0 && !(isHeld() && disc.awaitsPainter?.());
    if (due) onCellChange?.(); else if (toWarm && !timer) warmIn();
  }
  function warm() {
    clearTimeout(timer);
    timer = 0;
    if (!rule || page.print.torusMode !== 'paint') return;
    if (!isHeld() && !resting() && (nowMs() - lastFrame < REST || busy())) { warmIn(); return; }
    due = true;
    onCellChange?.();
  }
  /**
   * Unfold's key has been pressed, and the closed figure stands there for the eye (unfoldview.js, holdOn): is there anything still to be drawn for the Pattern's painter to be warm? Then it is, and the hold goes on. By a
   * press the figure is in the Quotient, whatever it wore before, and the painter may never have drawn that: the Jets up and ∗642 opened, 0.2 s of it stood in the middle of the way and as much at its end (Sun 27 Dec 2026).
   */
  function warms() {
    const waits = !!disc.awaitsPainter?.(), more = !!rule && page.print.torusMode === 'paint' && (warmed !== rule.key || toWarm > 0 || due || waits);
    heldTill = more ? nowMs() + HELD : 0;
    if (more && !waits && !due && toWarm > 0) warm();
    return more;
  }
  /** The Pattern's painter has got its programs (page-disc.js). The pictures it was warmed by are what began them, and stood on the 2D canvas until they came: one more picture, with them, at the next rest. */
  function painterCame() {
    if (isHeld()) toWarm = WARM;
    if (!rule || toWarm > 0) return;
    toWarm = 1;
    if (resting()) warm(); else if (!timer) warmIn();
  }
  /** Has the page's own figure, painted, a picture of its own now? (Not with the scissors on, nor where the companion pane draws the print, which knows the Pattern's own view alone.) */
  const owns = () => !page.layout.decomposing && page.print.torusMode === 'paint' && !paneDraws();
  /**
   * And a body that has a name, where its copies are not alike: it is read off the one sheet that it is made of then, and that lies in the middle of its picture too. (Until Sat 2 Jan 2027 the picture had the Pattern's middle in its own. Of oo and ooo
   * the sheet lies about the first pair of pants, and the Pattern opens 1.2 and 1.9 from there: under an assignment the Jets on ooo had 29 px of the laptop's screen to one of their picture.) In Poincaré's disc, whose px are as long as they
   * are wide: in the one whose radii are true they lie three times as long as wide over the handles of ooo, and the ink had a comb there
   */
  const wearsOne = () => isDiscShape(shape?.id) && !near && alike(page.view.m) !== true, hasSheet = () => isPainted(shape?.id) || wearsOne();
  let sheet = null;
  function ownSheet(s) {
    if (isPainted(s.id)) return s;
    const mesh = s.mesh.at(1); if (sheet?.mesh !== mesh) sheet = { mesh, wide: Math.tanh(reachOf(mesh, I3) / 2) };
    return { kappa: s.kappa, mesh: s.mesh, wide: sheet.wide, from: inv(s.home) };
  }
  /** A shape as the picture has it that the figure wears: a place of the sheet is a place of the picture, where that is the figure's own (ownCell). */
  const pictured = [null, null];                                               // (closed, and open)
  function inPicture(s) {
    // (a strip and a rosette that have no picture of their own read the Pattern as it stands, from the Pattern's own view)
    const slides = !!cell?.plane && !cell.own && !s.opens, by = slides ? page.view.m.st.view : null;
    if (!cell || !(s.opens || cell.own || slides)) return s;
    const was = pictured[+!!s.opens];
    if (was?.of === s && was.cell === cell && was.k === cell.k && was.by === by) return was.shape;
    const view = s.opens ? s.seenIn(cell) : slides ? mul(pictureOf(cell), mul(by, s.home)) : pictureOf(cell, true);
    return (pictured[+!!s.opens] = { of: s, cell, k: cell.k, by, shape: recordWith(s, { view }) }).shape;
  }
  /**
   * The figure as he found it, for Unfold's sheet of paper, where the one in front is what the scissors have cut (body-figure.js), whose sheet lies on no flat tile. The two
   * wear the same print, but a picture that is drawn for the one in front (ownCell) has that one's sheet in its middle, and the other is read there from where it lies beside it.
   */
  function asFound() {
    const s = printedUnfold(page.view.m, cell);
    return s && cell?.own && shape.from ? recordWith(s, { view: mul(pictureOf(cell, true), mul(shape.from, s.home)) }) : s;
  }
  // The figure as it opens (open-unfold.js), of the closed shape `of` seen as the pattern stands now; and a hyperbolic one, into the disc that the Pattern has it in, Klein's or
  // Poincaré's (disc-pole.js). Where there is none (nothing of it is made as yet, or the surface has none) the closed figure stands, and it is asked for again.
  // (oneBy: were the copies alike as the last picture came? paint)
  const opened = [null, null];                                                 // (on the one side, and on the other)
  let hand = null, oneBy = true;
  function opening(side = behind) {
    const one = alike(page.view.m), turned = otherInk(), pole = poleOf(page.view.chartKind); let is = opened[+side];
    if (!is?.shape || is.of !== shape || is.one !== one || is.turned !== turned || is.pole !== pole || is.hand !== hand) {
      const open = openShape(page.view.m, shape, one, pole, hand, side);
      // (a copy that is a mirror image is read where it lies, and so are all of them then: open-picture.js)
      is = opened[+side] = { of: shape, one, turned, pole, hand, shape: open && turned ? recordWith(open, { alike: () => false }) : open };
    }
    return is.shape;
  }
  /**
   * The side that the eye sees is cut, and the other one is the middle of the tile (open-unfold.js): behind, is that the figure's back? It is taken while the figure stands shut, and stays for as long as any of it is open, wherever a hand
   * turns it meanwhile.   sideTold: the side that an address says, until the figure is shut
   */
  let behind = false, sideTold = null;
  /** How far the eye stands out before the figure's front: less than nought, behind it. (Where a figure still runs on from a hand, by the eye at which it comes to rest: a way that set out under a flick had its cut on the far side) */
  function before() {
    const id = printedShape(page.view.m), e = stage.eyeAtRest?.();
    if (!e || !opensOnStage(id)) return 1;
    // (the page's own figure looks to +y with its front, where the eye of its paper stands; and one that has a name as it stands)
    const front = isPainted(id) ? PAPER.e : axesStood({ id }).e;
    return front[0] * e[0] + front[1] * e[1] + front[2] * e[2];
  }
  /**
   * Is it the back that is to open, or that lies open? (It is asked by many, the address among them, and changes nothing.) Of a print that is one drawing at one place of a copy, for which the page has the figure stand with that toward the
   * eye (page-draw3.js, standToInk), the front opens, wherever one looks from: the drawing stays whole, in the middle of the tile. With Unfold away the eye has it there too, for a press opens the figure in the Quotient; and where such a
   * print is taken then, with the back open, the front is the one that lies open from there on (page-open-hand.js, keepMiddle)
   */
  const isDrawing = () => unfolds() && usesScrollLayout(page.print.kind) && !plain(), seesBack = () => (isShut() ? sideTold ?? (!isDrawing() && before() < 0) : behind && !isDrawing());
  /** Is another side to open than the one that was taken last? (page-stage.js) That one is to be made then (page-print.js, makeOpening). */
  const looksRound = () => seesBack() !== behind;
  /** The side that the eye sees is the one to open from now on. → was it the other one? */
  function takeSide() { const was = behind; behind = seesBack(); return behind !== was; }
  /** The side that lies open, for an address to say: the back from wherever it is seen, and the front where one looks at it from behind. '' for the front as one sees it, which is what a page opens that is told of no side (page-load.js); and where the figure has the one cut */
  const sideWord = () => { const open = isShut() ? null : opening(); return !open?.petals ? '' : open.behind ? 'back' : before() < 0 ? 'front' : ''; };
  // ---- the Clocks and the Scrolls: a figure has no picture of them, but works them out at each of its pixels (skin-scrolls.js)
  // Closed, and as it opens, until the tile lies flat: its picture is as fine as the screen there, and the copies that come are read off it too.
  // scrolls: what the stage is told of them;   asked: the view's own word, which that was made of;   papered: Unfold's sheet of paper is to have a picture of them after all (worn)
  let scrolls = null, asked = null, papered = false, baking = false;
  const isFlat = () => !!journey && (journey.t === 0 || journey.tile > 0);
  /** What the Clocks show now, or null: in another print, and flat. (The donut and the strip of ∗∗, which unroll by formulas of their own, wear the picture from their first move on) */
  const scrollsAsked = () => (rule || !cell || page.print.torusMode !== 'paint' || (opensOnStage(shape?.id) ? worn?.opens && isFlat() : !isShut()) ? null : scrollsWorn(0.5 * (stage.figurePx?.() || 0) / screenDensity()));
  const workOut = (of) => (asked && scrollIsThere() ? scrollsOn(asked, of, skinPrint(page.view.m, 'quotient', { dark: true }), cell.home) : null);
  /** The one scroll that every pixel reads is baked in the page's spare time, 40 ms of it. Until then the figure wears a picture, as in any print, and goes over from that softly. */
  function scrollIsThere() {
    if (isScrollBaked() || baking) return !baking;
    baking = true;
    afterPicture('the scroll', () => { if (bakeStep()) return true; baking = false; if (asked) { stage.keepLast?.(); updateRoll(); } return false; });
    return false;
  }
  /**
   * Does the closed figure do without any picture of them? Nothing is painted for it then, before a press of Unfold wants the one of its tile.
   * But the first ones of a page are: a painter that has drawn nothing yet takes some 40 ms over each of its first two (warmLater), and longer while its programs are being made, and that is not to be in the press. drawnOnce: so
   * many it has drawn on a surface of each geometry; and one whose programs never come has been waited for long enough after LONG.
   */
  const drawnOnce = { H: 0, E: 0, S: 0 }, LONG = 60, needsNone = () => !!scrolls && !journey && !papered && drawnOnce[scrolls.set.kind] >= (scrolls.isMade ? WARM : LONG);
  /** Has the figure nothing on it but its two colours? (Plain; and the shape that is cut, beside the Pattern) */
  const isBare = (mode) => mode === 'plane' || mode === 'beside', plain = () => isBare(page.print.torusMode);
  /** The donut, which the stage draws closed itself, has a shape here from its first move until it is shut (torus-unfold.js). */
  const donut = () => (journey && (journey.t < 1 || journey.tile > 0) && page.view.m.st?.key === 'o' ? torusSheet(page.view.m, cell, hand) : null);
  const isShut = () => !(journey && (journey.t < 1 || journey.tile > 0));
  /**
   * On the way, and back: does a print that is another at another size go over from the tile's own picture, which is drawn large, to the Pattern's, where the tile is as small as it is there? What glows in a
   * fluid is so many px wide in both, and a scroll that is far off is a dot: on ∗237 a tenth of the pane's Jets was another in one picture. Of the other prints the two are the same (penOf).
   */
  const handsOver = (a, b) => !!a && !!journey && journey.tile > 0 && (a.way === 'pattern') !== (b.way === 'pattern') && flowsOrCopies(page.print.kind);
  /** What the stage is to show: the figure as it opens, from its first move until it is shut, and with a picture for as long as it wears one that was drawn for that; else as it stands. (scrolls: shut, it needs no picture, and stands closed at once) */
  function standing() {
    if (!shape) return donut();
    // (Plain, from the press on: the closed figure with a sheet is no other than the bare one before it)
    // (and a picture is of the side that was to open as it was laid. Where a hand has turned the figure round since, that one stands until the next picture is there)
    const open = (plain() ? journey : rule ? journey && (journey.t < 1 || journey.tile > 0) : worn?.opens && (journey || !scrolls)) && opening(rule || plain() ? behind : worn.behind);
    // (shut, and turned round by a hand, it is to open on its other side. Until that one is told where it is read in the sharp pictures, the closed figure stands, which has them: else it was soft in between)
    if (open && isShut() && !rule && !plain() && !fine.of(shape.mesh.at(1), open.mesh) && fine.of(shape.mesh.at(1))) return inPicture(shape);
    return open ? (rule || plain() ? open : inPicture(open)) : inPicture(shape);
  }
  /** Draw the Pattern for the Surface, for a picture of the figure's own seen from its own place, where it stands (`standing` draws so). The Pattern's view, and the address that says it, are back when it is drawn. */
  function through(draw, standing) {
    // (the pane may be another one by now, and has the px that are meant for it before anything is drawn there. Until Sun 27 Dec 2026 they were settled after: as the scissors were put away the Pattern was drawn 6600 px
    // wide for one frame, more than a card gives, and the figure had its print torn in it)
    if (fill()) onCellChange?.();
    // (and a flow is drawn anew in every picture: a figure of a name has it in this one from where it is to read it now. As the scissors were put away it wore the small pane's until the next one, three times as large: until Wed 30 Dec 2026 237 was
    // soft for a sixtieth of a second)
    if (!!cell && !!shape && !isPainted(shape.id) && isFlow(page.print.kind) && page.print.torusMode === 'paint' && !isAwaited() && swapped()) swap();
    const from = rule || !(laid?.way === 'fine' || ((shape ?? donut()) && owns())) ? null : laid?.from || null;
    // (the list of what is printed was made for the view it is seen from: made anew as the picture goes over to this one, and back)
    if (seenFrom !== from) { seenFrom = from; page.pane.scStale = true; }
    // (what lies open is exposed by the stage, with the hand's own way: gl3.js, exposeSlide. The picture that it wears is sharp, or it was smeared twice)
    if (!from) return flat() ? standing(draw) : draw();
    const m = page.view.m, { st } = m, { view: was, _held } = st;
    // (told from the same tile: under a slider the ink of a moment ago lies there as it does in the Pattern, slider-hold.js)
    goTo(st, from); refreshView(m); isAway = true;
    try { return standing(draw); } finally { isAway = false; Object.assign(st, { view: was, _held }); refreshView(m); comeBack(m); }
  }
  /**
   * How the Pattern stands in its pane, for the sheet to come to lie on it: how near it is, and where its middle is (disc.js, placed). meets: does it? The stage unfolds onto the two discs, the plane
   * and the globe. In another chart, and in the deep camera (hyp-deep-zoom.js), the Pattern is a picture that the stage has not: there the sheet ends as the whole of its own, and goes.
   */
  function endOf(patZoom = page.view.patZoom) {
    // (a flat surface ends as the plane has it, no nearer than the plane goes: on Riemann's sphere the zoom is the ball's)
    const zoomNow = page.view.m?.kind === 'E' ? Math.min(ZOOM_MAX, patZoom) : patZoom;
    const { kind } = page.view.m, { off = MIDDLE, deep = null } = disc.placed?.() ?? {}, known = unfoldsOnto(ownChart());
    // (under a hand the Pattern stands as the open picture does, in whatever chart: page-open-hand.js, putAside)
    return { zoom: deep ? 1 : zoomNow, off: deep || !(known || kind === 'H' || hand) ? MIDDLE : off, meets: known && !deep };
  }
  // (waits: the stage is laid for another picture by now, and goes on with the one that it wears until that is drawn: paint;  leaps: and the shape is on its way to another place in the pane by then. That picture does not go over the next ones:
  // the shape stood still under it for five frames, and was seen twice)
  let waits = false, leaps = false;
  // (plainly: the figure has the ground of its print on it as yet, or its two colours, and no picture;  changing: until then it is given others, in another pane)
  let plainly = false, changing = 0;
  /**
   * Unfold has been pressed, or its view goes with the figure shut. In the next moments the figure takes another picture of its print, or its print at all, and its pane another size. None of that is to be
   * there at a stroke (gl3.js, keepLast): his word, Wed 23 Dec 2026: "when I click unfold it teleports". Asked before anything of it is changed.
   */
  function changes() { changing = nowMs() + CHANGES; stage.keepLast?.(true); }
  function updateRoll(quietly = false) {
    if (waits && !(journey && (journey.t < 1 || journey.tile > 0))) return;
    waits = false;
    if (parts && !partsLeft()) { const late = held; noParts(); late?.wear(); }
    // (shut it needs no picture of them, whatever it has worn: standing goes by that)
    asked = scrollsAsked();
    scrolls = journey ? null : workOut(shape);
    shown = standing();
    scrolls ??= workOut(shown);
    stage.setTorusUnfold?.(told = toTell(), quietly);
    if (wantsParts()) partsSoon();
  }
  /** Where a strand of the weave runs along a mirror the shape's rail makes room for it (strand-rails.js): on the closed sheet, `shut`, and on the one that opens. null: nowhere, or another print */
  function besides() {
    const closed = shown?.closed ?? shown, W = (closed?.rails?.length || closed?.brims) && !rule && page.print.torusMode === 'paint' && turnsBands(page.print.kind) ? strands() : null;
    if (!W) return null;
    const on = (s) => { const { uv, tri } = s.uv ? s : s.mesh.at(1); return strandsOnRims({ kappa: s.kappa ?? 0, home: s.home, uv, tri }, W); }, shut = on(closed), open = shown === closed ? shut : on(shown);
    return shut || open ? { word: shut?.word ?? '', shut, open } : null;
  }
  function toTell() {
    // (a closed figure whose opening is not to be had stands closed)
    const way = shown && !shown.opens && !shown.copies ? null : journey;
    const frame = { t: 1, tile: 0, ...way, cell, zoom, off, hand: way?.t === 0 ? hand : null, cellScale: disc.cellScale, whole: disc.whole, cover: disc.cover, kept: disc.kept, plain: plain(), bare: plain() && isPainted(shape?.id) && !shape.figure, lit: +(plain() || !flowsOrCopies(page.print.kind)) };
    // (the tile alone is drawn as its copies are, from the hand's first touch on: the mesh that folds is only turned in the picture)
    if (frame.hand && !frame.tile) frame.tile = FIRST;
    if (worn?.near && !shown?.opens) Object.assign(frame, { near: worn.near, view: worn.from });
    else if (near && !shown?.opens) Object.assign(frame, { near, view: page.view.m.st.view });
    if (scrolls) frame.scrolls = scrolls;
    const beside = besides(); if (beside) frame.beside = beside;
    if (shape) frame.fine = fine.of(shape.mesh.at(1), shown?.opens ? shown.mesh : null);
    if (parts) Object.assign(frame, { parts: parts.list, partsMuch: partsLeft(), ...(parts.goes && { partsGo: true }) }, readsAs(parts.cell, asDrawn(cell)) ? null : { partsIn: { cell: parts.cell, view: mul(pictureOf(parts.cell), parts.cell.own ? I3 : parts.cell.seen ?? I3), size: parts.size } });
    // (Plain, and nothing to open yet: the bare figure stands there, though the page has given the stage the one that opens, from the press of Unfold on)
    const closed = plain() && isPainted(printedShape(page.view.m)) ? { t: 1, tile: 0, bare: true } : null;
    return shape || shown || frame.scrolls ? { ...frame, shape: flatCoat.seen(shown) } : closed;
  }
  function unfold(frame) {
    // (one that has begun to open is shut under the last picture of what was open, unfoldview.js, giveBack, and nothing goes over it here. The print that waited while Unfold was open comes to it by then, and for a second and a half after
    // the press the figure without any, which nobody had seen, went over that: every print came back through a bare teal shape. Sun 27 Dec 2026)
    if (!frame && journey) { if (isShut()) changes(); else changing = 0; }
    // (it is told where it stands at any change of the page, as from dark to light)
    if (frame?.t !== journey?.t || frame?.tile !== journey?.tile) settled = false;
    // (shut, the Pattern stays where the hand had it. And from the end the way back begins where that stands, whatever was done on the way there)
    // (the donut's tile keeps the hand's part from there, but where it is to stand folded at once: it lay flat in the middle of the pane, and leapt to that place as it came to lie there)
    const had = hand;
    // (and where nothing was painted for the closed figure, its tile is to have a picture now: needsNone)
    if (frame && needsNone()) onCellChange?.();
    if (!frame || (journey?.tile === 1 && frame.tile < 1)) hand = frame?.t === 0 && hand && isDonut() ? goesOn() : null;
    // (∗∗ rolls out as it lies, and lay for the hand: shut and opened again it went to where it had been before that, and the Pattern leapt there at the end by as much. Found by a walk by lot, Fri 25 Dec 2026)
    if (had && !hand && shape && !cell?.disc) shape = printedNow(page.view.m, cell);
    journey = frame;
    if (isShut()) sideTold = null;
    // (the donut that the scissors had open has closed by now, and rolls out by a way of its own, as it does without them: `donut`)
    if (frame && shape?.figure?.isLent) shape = null;
    // (Plain, the page's own figure is drawn bare, and has a sheet only while it is open: reset)
    if (plain() && isPainted(printedShape(page.view.m)) && !shape === !!frame) reset(page.print.torusMode, zoom);
    if (toWarm && !due && resting()) warm();
    // (the Pattern stands there, and the stage has the edges alone over it, or nothing, until the way goes back from its end. The end is told twice, and in the Riemann sphere, where it has no edges, the
    // second gave the Pattern the chart and the zoom of the picture that the sheet had worn: the Jets stayed so)
    // (where the thumb has gone from the end and come back to it within one picture, the stage has been told of the way back, and the page has not changed panes: it is told of the end again. A walk by lot
    // left the closed shape standing there, Thu 24 Dec 2026)
    if (page.print.torusMode === 'tiled' && frame?.tile === 1) { if (told?.tile < 1) edgesOver(true, false); return; }
    // (the way back from its end: the Pattern makes place for the stage, and nothing there wears the marks of the group, nor has the chart that the Pattern may stand in. So the picture of now goes over the next ones, the Pattern in it, as the
    //  stage's own last one went over the Pattern on the way there. Until Mon 28 Dec 2026 all marks were gone from one picture to the next)
    // (over a flow that goes on the marks alone go so. With the flow in it that picture stood over the next ones for its third of a second, and all streams were seen twice)
    if (page.print.torusMode === 'tiled' && frame?.tile < 1 && !(told?.tile < 1) && layPattern && (marked() || !met)) {
      const over = met && flows(), until = GONE_BY[page.view.m.kind];
      stage.keepLast?.(false, GOES, over ? { lay: layOver, alone: true, over, until } : { lay: layPattern, alone: !met, until });
    }
    if (frame) standShape();
    updateRoll();
    layAnew();
    // (the donut and the strip of ∗∗ wear one picture closed and open, and none comes as they are shut: opened by a link, or before they had come to rest, they stayed soft after it for good)
    if (isShut()) flatAgain();
  }
  /**
   * The shape as the pattern stands now: its way ends at the pattern's own view, and a print that is a rule is told in the
   * frame of the pair of pants the view stands on. Closed, a rule and the nearest copies do not go by the view, and a slide
   * beside the figure (the scissors' small pane, a cut that is brought to the middle) makes no mesh in each of its frames: the
   * shape is then behind (shapeView, the view it was made at), and is made anew as soon as the figure opens. seen: the view
   * the figure was last told of.
   */
  function standShape() {
    const model = page.view.m, { view, root } = model.st, rooted = root === shapeRoot;
    if (!shape || !cell?.disc) return;
    if (view !== shapeView && (journey || !rooted || !(rule || near || spot || scrolls))) { shape = printedNow(model, cell, hand); shapeView = view; shapeRoot = root; }
    else if (view === seen) return;
    seen = view;
    // (the place of a flow's picture is told from the pair of pants that the page stood on)
    if (!rooted && spotOf) placeAnew();
    if (askedAt && !rule && (!rooted || slid(view, askedAt) > slackOf(near ? near.reach : Infinity))) standNear();
    updateRoll();
  }
  /**
   * Has another assignment laid the shape that the scissors cut on another copy of the pattern (body-figure.js, law)? Then this is that one from now on. (Until Mon 28 Dec 2026 the print went on as the shape had lain before, until the scissors
   * were put away: 222∞ in the Scrolls stood in blue where it is orange without them)
   */
  function liesAnew() {
    const now = shape?.figure && shape.kappa > 0 ? printedNow(page.view.m, cell, hand) : null;
    if (!now || now.mesh.at(1) === shape.mesh.at(1)) return false;
    ({ view: shapeView, root: shapeRoot } = page.view.m.st);
    shape = now;
    if (askedAt && !rule) standNear();
    return true;
  }
  /**
   * Is the pattern the same in every copy of the surface? Not where an assignment gives the copies colours and times of their own. And a weave has the same bands in other colours in some: there it is a
   * question to ask of the motion that carries one to another (weave-copies.js).
   */
  function alike(model) {
    if (model.st.colorSym || (takesTc(page.print.kind) && tcApplies(tcSigOf(model)))) return false;
    return (turnsBands(page.print.kind) && weaveKeeps(model)) || true;
  }
  /** Has the print other colours in a copy that is a mirror image? (Pebbles, where two of them that touch over a mirror are not to have one colour) It is told by the list that was drawn last. */
  let inkOf = null, inked = false;
  function otherInk() {
    const list = inksHands(page.print.kind) ? page.pane?.collar ?? null : null;
    if (list !== inkOf) { inkOf = list; inked = turnsInk(list); }
    return inked;
  }
  /** The figure read off the copies that stand nearest the middle of the picture now, where that is nearer than it is laid. */
  function standNear() {
    const model = page.view.m, mesh = shape.mesh.at(1), plain = skinPrint(model, 'quotient', { dark: true });
    same = alike(model); handed = otherInk(); askedAt = model.st.view;
    near = plain && same === true ? nearCopies(model, plain, mesh, shape.home, shape.figure && shape.partsOf(plain), handed) : null;
    if (near && !reachesPast(mesh, mul(model.st.view, shape.home), near.reach, 0.05)) near = null;
  }
  /** Does the closed figure wear such a flow, and one that is the same in every copy of the surface? */
  const flowsAlike = () => shape?.kappa === 1 && !rule && !!cell && page.print.torusMode === 'paint' && flowsTrue(page.print.kind) && !paneDraws() && alike(page.view.m) === true;
  /**
   * A flow runs on, and has one picture for all of the figure. So that stands where the figure has the most pixels of it, wherever the Pattern or the figure's own sheet has its middle; but with the scissors on it is in sight, in the small
   * pane, and stands as it does there. (On a card of the first class, and not in WebKit: elsewhere a picture that stands nearer has a window of finer ink, and that takes time)
   */
  const wantsSpot = () => (flowsAlike() && !page.layout.decomposing && coatPixels(stage.card?.(), begunLate()) > 0 ? shape.mesh.at(1) : null);
  function seekSpot() {
    spot = null; spotOf = wantsSpot();
    const model = page.view.m, { pants, root } = model.st, mesh = spotOf;
    // (under the scissors the fluid is back on the surface's own piece, and the sliders make another shape of the surface. Once they are put away that has a place of its own: by the one of the shape before it oo had 5.3 px of the laptop's
    //  screen to one at a Length of 6.9, for 2.7)
    if (!mesh) { if (isPlaced() && flowsAlike()) place.isLeft = true; return; }
    // (what was found for this very mesh is found again: as the scissors go, or another print)
    if (isPlaced() && place.mesh === mesh && place.root === root) { place.isLeft = false; spot = place.spot; return; }
    const plain = skinPrint(model, 'quotient', { dark: true }), had = isPlaced() && !place.isLeft && place.C0;
    if (!plain) return;
    // (else the place stays, on whatever is made of the surface: the fluid's piece lies about it)
    spot = coatPlace(model, shape.partsOf ? shape.partsOf(plain) : skinParts(plain, mesh, shape.home), mesh, shape.home, { scale: pxOf(mesh), side: sizeNow(), across: plainSide(), eye: toEye(), own: had ? viewAbout(model, had) : inv(shape.home), stays: !!had });
    if (spot) place = { of: pants, root, mesh, spot, C0: had || spot.C0, isFiner: had ? place.isFiner : null };
  }
  /** Has that place been sought on this surface? */
  const isPlaced = () => !!place && place.of === page.view.m?.st?.pants;
  /** From the disc that the figure's mesh is laid in to the piece. */
  const wayToPiece = (piece) => { const m = page.view.m; return mul(picToDomMatrix(m, piece).M, mul(m.st.view, shape.home)); };
  /**
   * Is the ink of the piece that lies there (fluid-domain.js, pieceAbout) the finer for the figure than that of the surface's own? A piece that is all funnel is as large about any middle, and a few small ones are laid better as they are (23×).
   * It is asked once for a surface, by the loop, as it has made the piece (null: there is none).
   */
  const isFinerThere = (piece) => (place.isFiner ??= !!piece && isNarrower(piece));
  function isNarrower(piece) { const mesh = shape.mesh.at(1), eye = toEye(), asked = (d) => inkAsks(mesh, wayToPiece(d), d, 1, eye); return asked(piece) < FINER_BY * asked(piece.own); }
  /**
   * Where the fluid's piece is to lie while the closed figure wears its flow (seekSpot), as fluid-domain.js, pieceAbout, takes it; null: about its own middle. So it lies there from the press of Unfold on, and with the scissors on, whose small pane is
   * about the Pattern's middle: the sliders and the open copies have the piece that the Pattern has.
   */
  const flowPlace = () => (isPlaced() && !journey && place.isFiner !== false && wantsSpot() ? place.C0 : null);
  /** The closed figure's places in the picture that is painted next: about the spot, or, where it has none, in the copies nearest to the Pattern's middle. */
  function placeAnew() {
    near = askedAt = null; seekSpot();
    if (!spot && isDiscShape(shape?.id) && (!isPainted(shape.id) || (shape.figure && !owns())) && !rule && !needsNone()) standNear();
  }
  /** The way to the eye in the directions of the figure's own mesh. */
  function toEye() { const e = stage.eye?.(), { r, u, e: to } = axesStood(shape); return e ? [r, u, to].map((v) => v[0] * e[0] + v[1] * e[1] + v[2] * e[2]) : null; }
  /** So many of the screen's px a unit of a mesh has: the figure's own radius is half of the longest way across it, from the middle of its box (gl3.js, figurePx). */
  function pxOf({ pos }) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let r = 1e-9;
    for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
    for (let i = 0; i < pos.length; i += 3) r = Math.max(r, Math.hypot(pos[i] - (lo[0] + hi[0]) / 2, pos[i + 1] - (lo[1] + hi[1]) / 2, pos[i + 2] - (lo[2] + hi[2]) / 2));
    return (stage.figurePx?.() || PLAIN) / r;
  }
  /** So many px a side the picture has that is painted next. */
  const sizeNow = () => Math.min(FINEST, Math.round((side || PLAIN) * density()));
  /**
   * How many cells a side the closed figure asks of the ink on the fluid's piece (plan-surface.js, coatInk), with the scissors on too; 0: as many as the Pattern has are to do. The piece is the one that the fluid has now, and under a
   * slider that of a moment ago. (One that "Time + Color" is on has copies that differ, and its ink stays as the Pattern has it)
   * `atBest`: as many as on the highest level of the quality. By that the engine says whether a window of finer ink is worth its price, and the figure has the same one on every level.
   */
  let asks = [];
  function inkAsked(atBest = false) {
    // (on a card that has no finer ink to give nobody works out how much of it is wanting; nor for the Waves, which have none and are as fine in any picture as that is)
    if (!engineDraws(page.print.kind) || !coatInk(stage.card?.(), begunLate(), 0, 1)) return 0;
    const mesh = flowsAlike() && isShut() ? shape.mesh.at(1) : null, piece = mesh && flowPiece();
    if (piece?.kind !== 'H' || piece.tc || !piece.domHalf) return 0;
    // (once for a piece and a drawing: under a slider that has another mesh in every picture, as large as the one before, and to ask each time took the script a half to one and a half ms of it. And the last few are kept, for as the scissors and
    //  the tabs come and go the fluid goes from one piece to another and back: asked anew it was a third of what the script took in the picture of the press)
    // (and for a surface: as another one is chosen the fluid may be on its piece a picture before its figure is there, and what the one before asked of that piece is not to stay. 24∞ had 1408 cells for 2048 after 22∞∞)
    const as = `${shape.id}|${!!shape.figure}`, of = shapeOf; let one = asks.find((it) => it.piece === piece && it.as === as && it.of === of);
    if (!one) asks = [one = { as, of, piece, n: inkAsks(mesh, wayToPiece(piece), piece, pxOf(mesh), toEye()) }, ...asks.slice(0, 3)];
    // (under the scissors the picture is the small pane's, and is the coarser of the two by far: it has as many as two levels down)
    return coatInk(stage.card?.(), begunLate(), atBest ? 0 : level() + (page.layout.decomposing ? 2 : 0), one.n);
  }
  /**
   * How the stage stands for the next picture, laid anew where that has changed (true: the picture is to be drawn again).
   *   repeat         a flat surface that wears a picture of the pattern's repeat, which goes on without end (a strip and a rosette have none: the Pattern as it stands, ownPlane)
   *   spot           a flow that runs is read off one picture of the disc that stands where the closed figure has the most pixels of it (seekSpot)
   *   own            the page's own figure has a picture of its own (ownCell)
   *   tile           and so has a figure that opens, from the press on: a picture of the one tile, which its copies are read off too, where they are alike. The figure that opens
   *                  stands there from then on, shut as yet. (Until Thu 24 Dec 2026 the page's own read the picture it had closed, at the places it has open)
   *   round          where they are not alike, in the disc and on the globe, once it lies flat: a picture of the pattern round the tile, as far out as there are copies by now (open-picture.js)
   *   pattern        once so many copies are out that the pattern itself comes up between them, and in the plane as soon as they come, where they are not alike: the picture is
   *                  of the whole disc, or of the repeat, as the Pattern has it
   *   pane           with the scissors on the stage is in sight as the small pane, and stands as it does there. A figure that is cut where he cuts (body-figure.js) reads it in
   *                  Poincaré's disc, whatever its Lengths are, and has pictures of its own at rest (fine-coat.js). Else it is the
   *                  equidistant disc where the strands' painter draws the print and all of the figure fits it (a fluid is
   *                  drawn in Poincaré's: page-ask.js, renderChart. Until Tue 22 Dec 2026 the figure read it there as the
   *                  equidistant one all the same, and the Jets on oo broke along its seams)
   *   unread         a print that is a rule needs no picture
   *   whole          the companion pane draws the print (page-pane.js: the figures of an address with print=commas), which knows
   *                  the whole of Poincaré's disc alone, and not how the stage stands. A figure that opens is read off that one from the press on
   *                  (until Thu 24 Dec 2026, 15:30, it had no picture to open in, and stood shut all the way)
   *   close          else only the figure reads it, and it comes as near as the farthest place read lets it. In Poincaré's disc: the equidistant one has more pixels along the radius, but not across it, and is no
   *                  true picture of angles. A ribbon is as wide in it whichever way it runs, and broke where two copies met.
   */
  function lay(anew = false) {
    const next = laidOut(wayNow());
    if (!next || (!anew && laid && standsAs(laid, next))) return false;
    // (the picture of the one tile, told from another copy of it by now: where they are alike it is the same picture, and only what is drawn next goes by the new name)
    if (!anew && laid?.way === 'tile' && opening()?.alike() && standsAs({ ...laid, from: next.from }, next)) { laid = next; return false; }
    if (next.way === 'close') { next.far += slackOf(next.far); next.zoom = next.cell.lens = 1 / Math.tanh(next.far / 2); }
    laid = next; relaid = true;
    disc.putAside?.(!!laid.opens);
    fill();
    disc.setChart(laid.chart, 0);
    disc.setZoom(laid.zoom);
    disc.setPart?.(1, laid.off);
    return true;
  }
  function wayNow() {
    const free = !!shape && !rule && owns(), open = free && journey && opening();
    // (on the globe the tile's own picture does to the end: the Pattern's would have but the half of it that is to be seen)
    if (open && shape.kappa >= 0 && journey.tile > MOST_OUT) return 'pattern';
    if (open) return open.alike() || journey.t > 0 ? 'tile' : shape.kappa ? 'round' : journey.tile > 0 ? 'pattern' : 'tile';
    if (free && spot && !papered) return 'spot';
    if (free && hasSheet()) return 'own';
    if (!isDiscShape(shape?.id)) return shape?.id === PAINTED.S ? 'ball' : 'repeat';
    return paneDraws() ? 'whole' : page.layout.decomposing ? 'pane' : rule ? 'unread' : 'close';
  }
  /**
   * How far a hand has turned the globe, for the picture round the tile to have in its middle what is seen (open-picture.js): as it was when that was last laid, until it has gone farther than there is room
   * for, or the picture would be drawn anew for every step.
   */
  let laidTurn = null;
  function turnedBy() {
    if (!(shape.kappa < 0) || !hand) return (laidTurn = null);
    const { by } = hand, far = laidTurn && (kindOf(PLANES[-1], mul(by, inv3(laidTurn))).angle ?? 0);
    return (laidTurn = far !== null && far < ROOM ? laidTurn : by);
  }
  /**
   * A hand slides the copies, and the picture of the pattern that they read from MOST_OUT on stays as it was drawn: each is read where it lay then. The plane's goes on without end. The disc's is drawn anew
   * once the hand has gone far enough from there, and when it rests (rested). Drawn for every step it stood in WebKit's way for 13 ms each time (canvas-bytes.js), and an iPad would have shown every second one.
   * → { from: the view that it is drawn from, seen: how the tile lay in it }; {}: it goes by the Pattern's own view
   *
   * Where all the copies are alike the tile keeps one place in the pattern, whichever the page tells that from, and a hand takes the view as far from there as it goes itself. The painters on the card have seven digits: from
   * eight units off the Pebbles of oo lay 40 px beside their tiles, until the hand had rested and they leapt (found Fri 25 Dec 2026). So from NAMED on (the cosh of it) it is told as the page tells the pattern now, from a tile
   * near the middle: the same picture, for as long as that has the same root, the surface its shape and no copy a look of its own.
   */
  let lying = null, lately = null;
  const seenBy = (model, view) => ({ ...model, st: { ...model.st, view } });
  function drawnFrom(s) {
    if (!hand || !s?.near || s.kappa < 0 || page.view.m.st.rosette) { lying = lately = null; return {}; }
    const far = (was) => (s.kappa ? Math.acosh(Math.max(1, mul(s.near, inv(was))[8])) : 0), step = lately ? far(lately) : 0, { st } = page.view.m;
    const there = (seen) => { const from = mul(seen, s.from); return s.kappa && s.alike() && from[8] > NAMED ? { seen, root: st.root, of: s.copies, from: mul(mul(seen, inv3(s.near)), st.view) } : { seen, from }; };
    lately = s.near;
    if (!lying || far(lying.seen) > Math.min(STANDS_MOST, Math.max(STANDS, STANDS_STEPS * step))) lying = there(s.near);
    // (the same view to its last digit, for the picture goes by those; and another one where the page tells the pattern from another tile by now)
    const now = lying.of === s.copies && lying.root === st.root && s.alike() ? lying : there(lying.seen);
    if (!sameView(now.from, lying.from)) lying = now;
    return lying;
  }
  /**
   * The picture of a flow for a flat or a round figure, laid over the figure's sheet (coat-place.js, laidOver): { sides, unit, off }, `off` how far the middle of the plane or of the globe stands beside its own, of the square's side. The sheet of 632 is three
   * and a half times as long as wide, and that of 226 runs from the middle of the globe out to one side: in a square about the middle, as large as the farthest of it, they had 3.6 and 6.6 px of the laptop's screen to one of the picture until Wed 30 Dec
   * 2026. null: another print, whose lines go by the px of its picture, or another card (wantsSpot).
   */
  let over = null;
  function overSheet(s) {
    if (s.kappa > 0 || !engineDraws(page.print.kind) || !(coatPixels(stage.card?.(), begunLate()) > 0)) return null;
    const mesh = s.mesh.at(1); if (over?.mesh === mesh) return over;
    const { uv } = mesh, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (let i = 0; i < uv.length; i++) { const k = i % 2; if (uv[i] < lo[k]) lo[k] = uv[i]; if (uv[i] > hi[k]) hi[k] = uv[i]; }
    const laid = laidOver({ wide: hi[0] - lo[0], high: hi[1] - lo[1] }, plainSide());
    return (over = { ...laid, mesh, off: [(-laid.unit * (lo[0] + hi[0])) / 2, (laid.unit * (lo[1] + hi[1])) / 2] });
  }
  /** A disc, `lens` times nearer than in a square picture and `off` beside the middle of one with these two sides, as the stage is told of it (disc.js): by the radius that it has there at zoom 1. */
  const discIn = (lens, sides, off) => { const least = Math.min(...sides); return { zoom: lens / least, off: off.map((v) => v / (RADIUS * least)) }; };
  /** How far that is of the picture's own two sides. */
  const beside = (off, sides) => off.map((v, i) => v / sides[i]);
  /** … and how wide its lines are, whether a weave is there strand by strand, and which side of the figure is to open, where it is a picture for that. */
  const laidOut = (way) => { const next = layOut(way); return next && Object.assign(next, { pen: penOf(way, journey?.tile), strands: inStrands(), behind: !!next.opens && !!opening()?.behind }); };
  function layOut(way) {
    const model = page.view.m, { kind } = page.print;
    if (way === 'spot') { const { near, from, lens, sides, off } = spot; return { way, opens: false, near, from, mark: `${lens}|${sides}`, chart: 'disc', ...discIn(lens, sides, off), cell: { disc: true, reach: 0, lens, sides, aside: beside(off, sides) } }; }
    if (way === 'own' || way === 'tile') {
      const s = way === 'own' ? ownSheet(shape) : opening(), c = ownCell(s, kind, disc), as = { way, opens: way === 'tile', chart: c.ball ? 'projdisc' : c.plane ? 'plane' : c.reach ? 'equi' : 'disc' }, laid = way === 'own' ? overSheet(s) : null;
      if (!laid) return { ...as, from: s.from, mark: `${c.reach}|${c.lens}`, zoom: c.lens || 1, cell: c };
      const { unit, sides, off } = laid, mark = `${unit}|${sides}|${off}`, cell = { ...c, sides, aside: beside(off, sides) };
      if (c.ball) return { ...as, from: s.from, mark, ...discIn(unit / RADIUS, sides, off), cell: { ...cell, lens: unit / RADIUS } };
      // (the plane is slid under the picture, so that the middle of the sheet lies in its middle)
      const zoom = (unit * side) / flatFit(side * sides[0], side * sides[1], disc);
      // (so many times as long as the longer side of this is that of a square one about the middle of the plane, as large as the farthest of the sheet: ownCell)
      const square = (unit * side) / (flatFit(side, side, disc) * c.lens * Math.max(...sides));
      return { ...as, from: mul([1, 0, off[0] / unit, 0, 1, -off[1] / unit, 0, 0, 1], s.from), mark, zoom, cell: { ...cell, lens: zoom, square: [square, square] } };
    }
    if (way === 'round') { const c = roundPicture(opening(), Math.min(1, Math.ceil(COMES_IN * journey.tile) / COMES_IN), turnedBy()); return { way, opens: true, mark: c.zoom, ...c }; }
    const opens = way === 'pattern' || (way === 'whole' && !!journey && (journey.t < 1 || journey.tile > 0) && !!opening());
    // (the Jets' own tile of the donut is made by the fluid itself: fluidCell)
    const { from, seen } = way === 'pattern' ? drawnFrom(opening()) : way === 'repeat' && flat() && !fluidCell() ? drawnFrom(shape ?? donut()) : {};
    if (way === 'repeat' || (opens && shape.kappa === 0)) {
      const as = from ? seenBy(model, from) : model, c = periodCell(as, kind) ?? (opens ? stripCell(as, kind) : null);
      // (a rosette as it stands, and all of it: where the page has it fill the window to the corners, the square stage would have less of it. It does not begin again beside itself)
      if (!c) return { way, opens, mark: 'plane', chart: 'plane', zoom: opens && disc.cover > 0 ? Math.SQRT1_2 : 1, cell: { ...ownPlane(PAINTED.E), ...(opens ? { ends: [1, 1] } : {}) } };
      // (the off-screen stage is square: a gutter on every side)
      return { way, opens, from, mark: c.key, chart: 'plane', zoom: ACROSS / (c.span * disc.cellScale), cell: from ? { ...c, seen } : c };
    }
    if (way === 'ball') return { way, opens, chart: 'projdisc', zoom: 1, cell: { disc: true, ball: true, lens: 1 } };
    // (and what Klein's disc ends in is drawn in that one: read off Poincaré's it would be half as sharp in the middle)
    if (opens && !opening().pole) return { way, opens, from, chart: 'klein', zoom: 1, cell: { disc: true, chart: 'klein', pole: 0, lens: 1, seen } };
    const A = radialPainter(kind) === 'strands' ? radialParam('equi') : 0, equi = way === 'pane' && !shape.figure && A > 0 && fitsEqui(model, A), chart = equi ? 'equi' : 'disc';
    const far = way !== 'close' ? 0 : near ? near.reach + slid(model.st.view, askedAt) : reachOf(shape.mesh.at(1), mul(model.st.view, shape.home));
    return { way, opens, from, mark: A, far, chart, zoom: 1, cell: { disc: true, chart, reach: equi ? A : 0, lens: 1, seen } };
  }
  /** Will the picture that is laid do for the one that is wanted? (One that is read near the middle has room for a slide.) */
  const standsAs = (a, b) => a.way === b.way && a.opens === b.opens && a.behind === b.behind && a.chart === b.chart && a.mark === b.mark && a.strands === b.strands && a.pen?.[0] === b.pen?.[0] && a.pen?.[1] === b.pen?.[1] && sameView(a.from, b.from) && (a.way !== 'close' || (b.far <= a.far && b.far > a.far - 3 * slackOf(b.far)));
  /** The canvas that the picture is laid on. Where the browser empties it the Pattern is asked for its picture again: the figure stood there black. */
  const newTile = () => whenEmptied(document.createElement('canvas'), onLines);
  /** The tile with nothing on it but its ground: the figure is up before its first picture, as where an address opens it. */
  function wearGround() {
    tile = newTile();
    ctx = tile.getContext('2d', { alpha: false });
    if (!ctx) return;
    tile.width = tile.height = 8;
    ctx.fillStyle = coatGround(page.print.kind, isDark());
    ctx.fillRect(0, 0, 8, 8);
    stage.recolour?.(0);
    putTile(tile);
    drawnAt++;
  }
  /**
   * Another print, or another assignment, may have another copy lie open (the Kagome's bands have other colours in some), or a repeat of another size: what a hand has done goes on from those that this one has, as
   * the Pattern stood before the hand. (Until Fri 25 Dec 2026 the tile became another one at the end of its way home, 400 px off)
   */
  function toldFor(part) {
    const model = page.view.m, { key } = model.st;
    return whileNamed(model, part, () => {
      const { basis = part.basis } = (key === 'o' && periodCell(model, page.print.kind)) || {}, of = printedNow(model, cell), open = of && (opensOnStage(of.id) ? openShape(model, of, alike(model), poleOf(page.view.chartKind), null, behind) : of);
      return { ...part, basis, goes: open?.goes ?? part.goes };
    });
  }
  /** The figure of now, or its print, put on the stage from the start. wearing: it is the same figure in the same print, and the stage is to keep the picture that it wears until the next is drawn. */
  function reset(mode, patZoom, wearing = false) {
    clearTimeout(going); going = 0; waits = leaps = papered = false; scrolls = null;
    const before = worn, itsMesh = shape?.mesh.at(1);
    ({ zoom, off } = endOf(patZoom));
    // (Plain, the page's own figure is drawn bare, and no sheet is made of it until it opens; one that is cut has its own mesh from the first)
    // (the Pattern itself is in sight then, with the screen's own pixels)
    if (mode === 'tiled') { edgesOver(true); fill(true); return; }
    if (omits()) onLines();
    lined = false;
    const model = page.view.m, on = mode && printedShape(model), id = isBare(mode) && isPainted(on) && !journey && !figureOf(model) ? '' : on, painted = mode === 'paint', printKind = page.print.kind;
    const ruled = !!id && !!ruleOf(model, printKind), own = isPainted(id) && !ruled && owns() ? printedNow(model) : null;
    cell = own ? ownCell(own, printKind, disc) : isDiscShape(id) ? { disc: true } : id === PAINTED.S ? { disc: true, ball: true, lens: 1 } : id ? periodCell(model, printKind) || ownPlane(id) : null;
    if (hand && painted) hand = toldFor(hand);
    const wasCut = !!shape?.figure, wasLent = !!shape?.figure?.isLent;
    shape = cell && !(journey && isDonut()) ? own || printedNow(model, cell, hand) : null;
    // (where the copies have colours by turns their repeat may lie another way round on the donut that the scissors open, with the waist round the tube: it goes over to that, and back again, and not at a stroke)
    if (painted && isDonut() && (shape?.figure?.isLent ? !wasCut : wasLent) && !alike(model)) stage.keepLast?.();
    // (a surface that is said to wear its print and has no figure for it after all is drawn bare. The donut has a shape of its own under the scissors alone, body-torus.js: else the stage knows it by its cell)
    if (!shape && isPainted(id)) cell = null;
    shapeView = seen = model.st?.view; shapeRoot = model.st?.root; shapeOf = model.st?.pants;
    near = askedAt = laid = worn = null; noParts();
    const bare = dress() || !cell || !painted;
    if (!bare) { asked = scrollsAsked(); scrolls = workOut(shape); }
    // (a slider that is drawn slowly makes a new drawing in every second or third frame: what the card has for its picture stays)
    dropLate(!bare && isFlow(printKind));
    plainly = true;
    if (bare) { putTile(null); tile = ctx = null; } else if (isAwaited()) wearGround(); else waits = wearing && !!tile && !fluidCell() && !needsNone();
    // (the picture is laid for the stage as large as it is: until Thu 24 Dec 2026 it was measured after, and the lines were of another width till the first press of Unfold laid it anew)
    fill(true);
    if (cell && painted) {
      placeAnew();
      if (lay(true)) { worn = laid; cell = laid.cell; }
      // (a flow's picture stands elsewhere than any other print's. Where the last picture of the shape is to go over the next one, as Unfold goes (changes), the stage has it as it lies until that is there: told of the next one's place first, it
      // was torn along the seams for a third of a second. Found by a walk by lot, Tue 29 Dec 2026)
      if (before && tile && nowMs() < changing && isShut() && itsMesh === shape.mesh.at(1) && (before.way === 'spot') !== (laid?.way === 'spot') && !bare && !isAwaited() && !needsNone()) waits = true;
      // (the strip of ∗∗ is read by its cell, and under a hand that is another by now: with another print the picture lay half a repeat beside its tile until the hand moved again)
      if (cell.seen && shape && !cell.disc) shape = printedNow(model, cell, hand);
    }
    updateRoll();
    // (a rule, or none: no picture is to come that would say so)
    if (bare || scrolls) { fine.drop(); flatCoat.drop(); }
    if (bare || needsNone()) onPaint();
  }
  // At the end of Unfold the Pattern itself stands there, on its own canvas ('tiled'), and the stage lies clear over it with the edges of the tile and of its copies.
  // The stage unfolds onto the two discs, the plane and the globe. Where he has the Pattern in another chart, the stage's last picture stands over it a moment longer and goes
  // (page.css, the same time), and has no edges to show.
  // And where the Pattern has the marks of the group (`marked`: its mirrors, a dot at each point), which no print on a figure has, the last picture goes from under the edges in the same
  // way: they were all there at a stroke, and the whole of a Quotient of mirrors changed its colour. told: what the stage was last told to show.
  // Not over a flow that goes on (`flows`). The last picture stands, so the streams stood still at the end for a tenth of a second and were seen twice for a third of one, until Wed 30 Dec 2026. There the Pattern is in sight at once, and
  // what lies over its flow comes up by itself, the marks and the edge of a round picture (rises; page.css, the same time).
  // The Pattern has the hand there (page-print.js, lend), and where it is slid, or brought nearer, its edges go with it (follow).
  // (edged: the sheet whose edges stand there. Where those of all its copies do, and mirrors are among them, the Pattern draws none of its own under them: omits)
  // The Pattern is exposed to its motion by its own painter, and they go through a shutter that goes with it (gl3.js, openOnEdges). It is told how the Pattern went under them in this step of the loop, `went`: by which motion of
  // its plane, and how near and where it stood before. They stay so for as long as its picture does, and are told anew, sharp, when that is (follow).
  let lined = false, going = 0, told = null, met = false, edged = null, went = null, rises = false;
  const MIRRORS = { key: everyMirror.key, omit: everyMirror, fromMat: null }, omits = () => (lined && edged?.edges?.mirrors > 0 && !edged.runsOut ? MIRRORS : null);
  function edgesOver(anew, softly, way, rests) {
    const had = omits();
    layEdges(anew, softly, way, rests);
    if (omits() !== had) onLines();
  }
  function layEdges(anew = false, softly = null, way = null, rests = false) {
    // (softly: null as the Pattern comes there, and what is on it says how)
    const model = page.view.m, { view } = model.st, end = endOf();
    if (!anew && !(rests && went) && view === seen && end.meets === met && end.zoom === zoom && end.off.every((v, i) => v === off[i])) return;
    // (another size that no hand has given it is no way to show, nor another place in the pane, as when that is laid out anew: as disc.js has it, zoomStep)
    went = way && lined ? { by: way.by, ...(way.placed && Math.abs(Math.log(end.zoom / zoom) - way.zoomLog) < 1e-6 ? { zoom, off } : { zoom: end.zoom, off: end.off }) } : null;
    ({ zoom, off, meets: met } = end);
    if (softly === null) { rises = anew && met && flows(); softly = anew && marked() && !rises; }
    if (!met) {
      // (and it stands there until the Pattern has begun to come up round it. Another print at this end has no last picture to come from under: told)
      if (anew && told) going = setTimeout(emptied, GOES + COMES); else if (anew || lined) emptied();
      lined = false; seen = view;
      return;
    }
    if (softly && told?.tile === 1 && told.shape?.edges) {
      lined = true; seen = view; edged = told.shape;
      // (beside a strip the stage is clear, and the tint of what lies beyond the group's own band was there at a stroke: there it goes with the page's ground under it)
      const strip = page.view.m.kind === 'E' && !!page.view.m.st.frieze;
      if (strip) stage.keepLast?.(false, GOES, { lay: layGround });
      stage.setTorusUnfold?.({ ...told, lines: true, goes: !strip });
      going = setTimeout(edgesOver, GOES, true, false);
      return;
    }
    // (and with its print the stage's last picture is gone, too: it is not told again, bare)
    if (anew || going) { clearTimeout(going); going = 0; told = null; cell = near = askedAt = laid = worn = rule = tile = ctx = null; noParts(); stage.setSkin?.(null); putTile(null); dropLate(); }
    const id = printedShape(model), opens = opensOnStage(id);
    shape = opens || id === 'cylinder' ? printedNow(model, null, hand) : id === 'torus' ? torusSheet(model, torusCell(model, page.print.kind), hand) : null; seen = shapeView = view; shapeRoot = model.st.root;
    // (∗∗ and o roll out as they are, and have their edges with them: mirror-cylinder.js, torus-unfold.js)
    const open = shape && (opens ? opening() : shape);
    lined = !!open; edged = open;
    stage.setTorusUnfold?.(open ? { t: 0, tile: 1, zoom, off, hand, cellScale: disc.cellScale, whole: disc.whole, cover: disc.cover, kept: disc.kept, shape: open, lines: true, went } : null);
  }
  /** The page's ground (page.css, --ground), all over a canvas. */
  const layGround = (g) => { g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ground').trim(); g.fillRect(0, 0, g.canvas.width, g.canvas.height); };
  /** The stage with nothing on it. */
  function emptied() {
    clearTimeout(going); going = 0; told = null;
    cell = near = askedAt = laid = worn = rule = tile = ctx = shape = null; noParts();
    stage.setSkin?.(null); putTile(null); stage.setTorusUnfold?.(null); dropLate();
  }
  function fluidCell() {
    const print = page.print;
    return print.torusMode === 'paint' && engineDraws(print.kind) &&
      page.view.m?.st?.key === 'o' ? cell : null;
  }
  // ---- a hand on the open tile and its copies (page-open-hand.js): what it does is the Pattern's, which is moved for it, and what stands here goes with that (open-hand.js)
  /** Do they lie there for one? From the flat tile on, until the Pattern itself stands there, which never comes under Plain. (The sheet of paper has a hand of its own) */
  const flat = () => !!journey && journey.t === 0 && page.print.torusMode !== 'tiled' && !!shown?.copies;
  /** What lies open there, seen as yet or not: as an address opens the way there the first picture of its print has still to come, and the closed figure stands on the stage until then. null: nothing does. */
  const laidOpen = () => (!journey || journey.t || page.print.torusMode === 'tiled' ? null : shown?.goes ? shown : !shape ? donut() : opensOnStage(shape.id) ? opening() : null);
  /** Does what the tile wears stand, whatever a hand does with the tile and its copies? It is a picture of the one tile, seen from a place of its own: it is drawn once, and not again for every step. */
  const steady = () => flat() && !rule && owns() && !!laid?.from;
  /** The picture has gone by the motion M, or, without one, the Pattern has been brought nearer. before: how that stood as this hand began (page-open-hand.js, standsNow);  left: on the way back, what is left of the hand's motion */
  function movedBy(M, before, left = null) { const { goes, basis } = laidOpen(); hand = left ? { ...hand, by: left } : moved(hand, M ?? I3, { ...before, goes, basis }, shape?.kappa ?? 0); stoodAnew(); }
  /** The Pattern has gone by M, and no hand has done it;  and it stands in its pane as another chart has it. */
  function carriedBy(M) { if (hand) { hand = carried(hand, M); stoodAnew(); } }
  /** The Pattern as it stood before the hand goes by M, and what lies slid stays where it is. (Another copy may lie open there, as with no hand) */
  function wentBefore(M) { hand = toldFor(goneBefore(hand, M)); stoodAnew(); }
  /** Where a place of the open picture is in the Pattern, in the hyperbolic plane and on a ball: past what is left of the eye's own way;  and the other way round, where a place of the Pattern is seen as yet. */
  function inPattern(p) { const left = leftOver(); return left ? brought(PLANES[shown.kappa].inv(left), p) : p; }
  function fromPattern(p) { const left = leftOver(); return left ? brought(left, p) : p; }
  /** The place of the tile's own plane that a place of the Pattern is, as that stands now; null: the tile is no place of the pattern (donut). (On the plane the open tile is drawn larger as yet than its pattern will be) */
  const onTile = (p) => { const goes = shown?.goes; return goes ? apply(PLANES[shown.kappa ?? 0].inv(mul(hand?.by ?? I3, goes)), p) : null; };
  const brought = (M, p) => { const q = apply(M, p); return shown.kappa > 0 ? [q[0], q[1], Math.hypot(1, q[0], q[1])] : q; };
  /** That way as a motion of what is seen: in the hyperbolic plane it comes after the hand (printed-unfold.js, eyeLeft), and on a ball before it. */
  function leftOver() {
    if (!(shown?.kappa < 0 && flat())) return eyeNow();
    const by = hand?.by ?? I3; return mul(mul(by, shown.camera(told.tile)), PLANES[-1].inv(mul(by, shown.goes)));
  }
  /** What is left of that way now, as a motion; null where there is none. */
  const eyeNow = () => (shown?.kappa > 0 && flat() ? eyeLeft(shown, shown.camera(told.tile)) : null);
  function standsAt(zoom, off) { if (hand) { hand = { ...hand, zoom, off }; stoodAnew(); } }
  /**
   * The donut's tile is no place of the pattern: it lies in the middle of the pane, and under a hand where that has taken it. At the end it goes on with the pattern by the motion M, as every other tile does, less the
   * whole repeats of it, and the way back begins there. (Until Fri 25 Dec 2026 all the edges of its tiles leapt there, by up to half a repeat, and stood still while the print slid under them)
   */
  function goesOn(M = I3) {
    const { view, root } = page.view.m.st, basis = hand?.basis ?? shape?.basis, by = mul(M, hand?.by ?? I3);
    if (!basis) return null;
    const [ax, down, bx, below] = basis, turn = ([x, y]) => [by[0] * x + by[1] * y, by[3] * x + by[4] * y], a = turn([ax, -down]), b = turn([bx, -below]), area = a[0] * b[1] - a[1] * b[0];
    const m = Math.round((by[2] * b[1] - by[5] * b[0]) / area), n = Math.round((a[0] * by[5] - a[1] * by[2]) / area);
    by[2] -= m * a[0] + n * b[0]; by[5] -= m * a[1] + n * b[1];
    return { by, zoom, off, view: mul(PLANES[0].inv(by), view), root, goes: I3, basis };
  }
  const isDonut = () => page.view.m.st.key === 'o';
  /**
   * And it is back where it would have been. (The donut has the two sides of its tile from the repeat that its print was laid for, under the hand as often as not. A picture comes with one of its own; in a print that is a
   * rule and under Plain none does, and until Fri 25 Dec 2026 the tile stayed turned there when two fingers' turn had gone home: by all of it in the page that a link opened, with its edges across the print)
   */
  function letGo() {
    if (!hand) return;
    hand = null;
    if (isDonut() && (rule || plain())) { cell = periodCell(page.view.m, page.print.kind) ?? cell; if (rule) dress(); }
    stoodAnew();
  }
  function stoodAnew() {
    settled = false; slidAt = nowMs();
    const model = page.view.m;
    ({ zoom, off } = endOf());
    if (shape) { shape = printedNow(model, cell, hand); shapeView = seen = model.st.view; shapeRoot = model.st.root; }
    updateRoll();
  }
  /** What the figure wears is laid for its next picture, where that is to be another. (Once the hand's call is over: the disc is the hand's in it, and two fingers lost their picture by hundreds of px) */
  // (and not once the Pattern itself stands there, where the disc is its own. A hand's rest is told a quarter of a second late, and while the last picture of the figure goes from under the edges it laid that disc for a picture: brought nearer
  // there and taken back, the print stood 160 px beside its tiles until a hand moved it. Found Fri 25 Dec 2026)
  function layAnew() {
    if (!laid || rule || page.print.torusMode === 'tiled' || !lay()) return;
    // (the donut's fluid makes the picture itself, for the repeat that it is told: turned by two fingers, that is another. Until Fri 25 Dec 2026 its streams were cut along the squares of the one before)
    if (fluidCell()) { worn = laid; cell = laid.cell; updateRoll(); }
    onCellChange?.();
  }
  /** Have the scissors come on, or gone, since the stage was laid? Or has a flow another place to be read at by now, which goes by them, and by whether an assignment gives the copies colours of their own (wantsSpot)? */
  const swapped = () => !rule && ((hasSheet() && !!(laid?.from || laid?.opens) !== owns()) || (!!shape && spotOf !== wantsSpot()));
  /** The stage laid anew for a figure that is read elsewhere from now on. wearing: as reset has it. */
  function swap(wearing = true) {
    const { way } = laid ?? {};
    reset(page.print.torusMode, zoom, wearing);
    // (one that has a name is the same mesh with the scissors on)
    leaps = !isPainted(shape?.id) && (way === 'pane') !== (laid?.way === 'pane');
    onCellChange?.();
  }
  /** Is the plane's repeat another one by now? */
  function stale() {
    if (laid?.way !== 'repeat') return false;
    const next = periodCell(laid.from ? seenBy(page.view.m, laid.from) : page.view.m, page.print.kind);
    return next && next.key !== laid.mark;
  }
  /**
   * With the scissors on the names of the ends stand in the small pane. A print that stands is painted for the shape once more without them (isApart). One that runs is read off that pane as it stands there, and until Wed 30 Dec 2026 the shape
   * of 2222 had a letter on a dark plate at each of its tips in the Jets, the Fluid, the Ripples and Draw. So they come last on their canvas there, and the shape has it as it was before them (`unnamed`: a copy, made when that is painted);
   * and where nobody sees the pane, as on a phone, none are laid. (In the hyperbolic plane the shape leaves that canvas out where the card has the print)
   */
  let unnamed = null;
  function names() {
    const reads = !!cell && !rule && page.print.torusMode === 'paint' && page.layout.decomposing && runsOn(page.print.kind), how = !reads ? '' : isPaneSeen() ? 'last' : 'none';
    if (how !== 'last') unnamed = null;
    return how;
  }
  /**
   * The Pattern's 2D canvas, to be read as it is now. Where all of it has been emptied and nothing has been drawn on it since, Chrome 161 hands out what it showed last; and so it is where the card has the strands and there is to be no name. With the
   * scissors on the names of the small Pattern stood on the shape there: two of them on ∗2222, and once it had a sharp picture, whose parts are read one by one, a row of them from side to side at a Length of 5, with the light of a chosen end as often. One px of
   * it that is emptied once more is something drawn (a fill that is clear is not). Seen Thu 31 Dec 2026 on a machine with that browser; Chrome 158 does not do so
   */
  const asItIs = (canvas) => { const g = canvas.getContext?.('2d'); if (g) { g.save(); g.resetTransform(); g.clearRect(0, 0, 1, 1); g.restore(); } return canvas; };
  function beforeNames(canvas) {
    unnamed ??= document.createElement('canvas').getContext('2d');
    if (!unnamed) return;
    const { canvas: own } = unnamed;
    if (own.width !== canvas.width || own.height !== canvas.height) { own.width = canvas.width; own.height = canvas.height; } else unnamed.clearRect(0, 0, own.width, own.height);
    unnamed.drawImage(asItIs(canvas), 0, 0);
  }
  /** What stands on the stage: each canvas that has a picture, and where it lies there. */
  function piecesOf(box, inDisc) {
    let pitch = Infinity;
    const shown = [...stage2.querySelectorAll('canvas:not(#tc-over)')].filter((l) => {
      if (l.hidden || !l.width || !l.height) return false;
      const { display, visibility } = getComputedStyle(l);
      return display !== 'none' && visibility !== 'hidden';
    });
    const hasGlLayer = inDisc && shown.some(drawnInGl), pieces = [];
    for (const layer of shown) {
      if (hasGlLayer && layer.id === 'c2') continue;
      const r = layer.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (layer.classList.contains('fluid-gl')) pitch = Math.min(layer.width/r.width, layer.height/r.height) * disc.scaleE;
      pieces.push([layer.id !== 'c2' ? layer : unnamed ? unnamed.canvas : asItIs(layer), r.left - box.left, r.top - box.top, r.width, r.height]);
    }
    return { pieces, pitch };
  }
  /** They are laid on a canvas so many px wide, over the theme's ground. */
  function layDown(g, wide, high, to, box, pieces) {
    g.resetTransform();
    g.fillStyle = isDark() ? '#141418' : '#ffffff';
    g.fillRect(0, 0, wide, high);
    g.setTransform(...to, wide/2, high/2);
    g.translate(-box.width/2, -box.height/2);
    for (const piece of pieces) g.drawImage(...piece);
  }
  /** Has the print of now strands that meet themselves on the shape? (Not where none does, and the Pattern's own picture is right there) */
  const hasStrands = (model = page.view.m, W = turnsBands(page.print.kind) && wovenOn(model)) => !!W && !!weaveStrands(model, W);
  /** Is what is painted next a weave strand by strand? */
  function inStrands() {
    const t = journey?.t ?? 1;
    return hasStrands() && (laid && Math.abs(t - RECOLOURS.t) < RECOLOURS.stays ? !!laid.strands : t > RECOLOURS.t);
  }
  /** Has the picture `b` each place of the pattern where the one before it, `a`, has it? */
  const samePlaces = (a, b) => !!a && a.way === b.way && a.behind === b.behind && a.mark === b.mark && sameView(a.from, b.from);
  /** Is it that one in the other colours, and nothing else? The one comes out of the other on the sheet itself then (gl3.js, recolour). */
  const recolours = (a, b) => samePlaces(a, b) && a.strands !== b.strands && lookOf({ ...b, strands: a.strands }) === look;
  /**
   * With the scissors on the stage is in sight as the small pane, and that is the Pattern: a weave has its own colours there, and the ends have their names. The shape's picture is painted apart then, strand by strand and with no names.
   * (Not in the hyperbolic plane, where the shape has pictures of its own as soon as it rests, fine-coat.js; nor of a print that runs. Until Tue 29 Dec 2026 ∗2222 had a star and half a number on its corners)
   */
  let forShape = false;
  const isApart = (as) => page.layout.decomposing && !!drawApart && (!!as.strands || (as.way === 'repeat' && !runsOn(page.print.kind)));
  /** Is it another picture than the one that the figure has: in another print or theme, or of a surface with another Length? */
  const isAnother = (as) => !tile || lookOf(as) !== look;
  /**
   * Is one of the shape's own to be painted in this frame? Then the loop leaves the Pattern's turn to `paint`: the shape's is first, and the pane's comes after it, and stays; or none, where nobody sees that pane, on a phone and in a narrow
   * window. (Until Wed 30 Dec 2026 the pane's was painted first, and once more after the shape's: three pictures in each frame under a slider, on a phone too. 2222 in the Pebbles went at 19 to 25 a second there.) Not while a hand slides the
   * small pane: the shape keeps the picture that it has then, and the pane's is the only one.
   */
  const paintsApart = () => !!cell && !!laid && !rule && page.print.torusMode === 'paint' && isApart(laid) && !needsNone() && !isAwaited() && !paneDraws() && (!isPaneSeen() || isAnother(laid) || !(swapped() || stale()));
  // ---- at rest: the print from nearer by, several times (fine-coat.js)
  let fineTile = null, relaid = false, look = '', more = 0;
  /** What its print is, in a word: another one is another picture, wherever the stage stands. */
  const lookOf = (as) => `${page.print.kind}|${isDark()}|${page.view.m._rev || 0}|${page.print.cut}|${inks()}|${as.pen?.[0]}|${as.strands}`;
  /**
   * Is the picture that the figure wears now another print than the one before? Not where it was drawn again for no other reason than that the stage stands another way: as the figure
   * begins to open, and when it is shut. While it opens a painter may draw it once or twice more, of itself, and for a hand that slides it as often as it moves. (Oftener: the print runs)
   * And it is another where its lines are of another width on the surface, as they are under the scissors (as.pen, penOf). Until Thu 24 Dec 2026 the figure that the scissors had been taken from kept, at
   * rest, the sharp pictures that were painted under them: its bands were a third wider than before the scissors, until the Pattern had been in front once.
   * A flow is drawn again in every frame of the page, whatever that is for, and is another picture where it has moved on, which its word says (inks). Until Fri 25 Dec 2026 each one was: with the Jets stopped
   * the sharp pictures were painted and thrown away in one frame, about four times a second, for as long as the Surface was up.
   */
  function another(as) {
    const now = lookOf(as), same = now === look && (relaid || isFlow(page.print.kind) || (!!journey && (more < 2 || (!!hand && !flowsOrCopies(page.print.kind)))));
    more = relaid ? 0 : more + 1; relaid = false; look = now;
    return !same;
  }
  /**
   * Why has a print that stands been painted once more (fine-coat.js, ONCE_MORE)? 'chosen': something else is chosen, and its points and lines, and the cut to come, are lit in it. 'by hand': somebody has pressed or turned something since. 'as it is': the Pattern has been
   * painted over a program's first draw, and nobody has asked for more (page-disc.js, onShadersReady). 'alone': the page has asked for it, and has not said why; or the shape has no picture as yet (isFirst).
   */
  let chosen = [], comes = false, hasCome = false, wentAt = -Infinity;    // (comes: it is to be painted as it is;  hasCome: by a program that it had waited for;  wentAt: when the pattern went by in the small pane last)
  /** So long after a slide, ms, the small pane is painted for it still: the pattern sharp where it has come to stand, and its names as they settle there (page-lod.js, NAME_REST). */
  const SETTLES = 400;
  function whyOnceMore(isFirst) {
    const was = chosen, isIt = comes && !isFirst; comes = false; chosen = [page.choice?.sel.map(keyOf).join(), page.choice?.active, page.choice?.pv];
    return chosen.some((v, i) => v !== was[i]) ? 'chosen' : (page.hand?.lastInputAt ?? 0) > wornAt ? 'by hand' : isIt ? 'as it is' : 'alone';
  }
  /** The figure as it is read so: closed, on the hyperbolic plane, with a print that is a picture and the same in every copy. (Not the Clocks and the Scrolls, which it works out for itself) */
  function subject() {
    const { print, view: { m: model } } = page;
    if (!shape || rule || scrolls || !tile || !worn || shape.kappa !== 1 || print.torusMode !== 'paint' || paneDraws() || !drawApart || isAwaited() || alike(model) !== true) return null;
    if (journey && (journey.t < 1 || journey.tile > 0)) return null;
    // (nor a flow that is another picture from nearer by: page-loop.js, flowWord)
    if (isFlow(print.kind) && !inks()) return null;
    // (nor a print that stands on a surface that is all funnel: ff, f∗ and f×. Its rings are some three px of whatever picture they are drawn in wide, where every other line is as wide on the surface in each (penOf). Off the sharp pictures the one at
    // the waist of ff was 2 px of the laptop's screen for 11, and those beside it were hardly to be seen. The ink of a flow has no such lines)
    if (!isFlow(print.kind) && model.st.elementary) return null;
    const mesh = shape.mesh.at(1);
    return {
      model, mesh, key: mesh, side: tileSide(), handed: otherInk(),
      made() { const plain = skinPrint(model, 'quotient', { dark: true }); return near || (shape.partsOf ? shape.partsOf(plain) : skinParts(plain, mesh, shape.home)); },
      open() { const o = opensOnStage(shape.id) && opening(); return o ? { mesh: o.mesh, parts: () => o.partsIn(skinPrint(model, 'quotient', { dark: true })) } : null; },
    };
  }
  /** So many px a side the figure's picture has, or a square one as large. */
  const tileSide = () => (tile ? Math.round(acrossOf(tile, worn?.cell.sides)) : 0);
  /** One more picture, seen from `from` and `lens` times nearer than the whole disc, for the stage; and what the stage stood for before it, which shows that again (back). */
  const paintFine = ({ from, lens }, k, back) => paintApart({ way: 'fine', from, chart: 'disc', zoom: lens, cell: { disc: true, lens }, pen: laid?.pen }, [tileSide(), tileSide()], (picture) => stage.setFine(k, picture), back);
  /** One more picture, as the stage is laid for it: put(canvas) has it, the middle of it, so many px of it across and up. back: the stage shows again what it stood for.  last: and no more of them come */
  function paintApart(as, [wide, high], put, back, last = back) {
    const was = laid, size = tileSide();
    let box = stage2.getBoundingClientRect();
    if (!was || !size || !box.width || !box.height) return false;
    // (folded: of a part alone. Said of the picture itself as well, it stayed so, and as the thumb went back the next one was painted by the same painter, its bands half as wide again. Found Fri 25 Dec 2026)
    const stand = (as) => { laid = as; fill(); disc.setChart(as.chart, 0); disc.setZoom(as.zoom); disc.setPart?.(as.finer, as.off, !!as.finer && as.folded); };
    if (!fineTile) fineTile = document.createElement('canvas').getContext('2d', { alpha: false });
    if (!fineTile) return false;
    if (fineTile.canvas.width !== wide || fineTile.canvas.height !== high) { fineTile.canvas.width = wide; fineTile.canvas.height = high; }
    stand(as);
    box = stage2.getBoundingClientRect();
    let done = false;
    try {
      if (drawApart(true)) {
        const { pieces } = piecesOf(box, !!as.cell.disc), scale = size / Math.min(box.width, box.height);
        if (pieces.length) { layDown(fineTile, wide, high, [scale, 0, 0, scale], box, pieces); put(fineTile.canvas); done = true; }
      }
    } finally { stand(was); }
    // (and the list of what is printed is that picture's, seen from its place: who asks for the Pattern's before the stage is given back has it made anew. Found Wed 30 Dec 2026, before it was live: on a phone the stage is given back after the last of
    // them alone, and the target of a cut of oo, pressed between two, brought a place four units from the cut to the middle)
    page.pane.scStale = true;
    // (and the canvas that they were laid on is given back with the last of them: 17 MB)
    // (and it is no more the shape's own that is painted: until Thu 31 Dec 2026, before it was live, the small pane beside ×× in the Weave was left in the one colour that the shape has)
    if (back) { forShape = false; drawApart(false); }
    if (last) fineTile.canvas.width = fineTile.canvas.height = 1;
    return done;
  }
  // ---- at rest: the parts of what lies open that the pane shows, painted finer (open-picture.js, finerParts)
  // Until Fri 25 Dec 2026 what a hand had brought eight times nearer was the one picture still, a px of it over eight of the screen's. The parts are read in the place of that picture as far as they reach, and it stays under
  // them as it is: so nothing is painted as a hand takes hold again, what it had sharp stays sharp under it, and what it brings into the pane is soft until it rests.
  // parts: those that are worn: { list, cell: of the picture that they are parts of, size: that one's side, px, pen: how wide its lines are, folded: did the folding painter draw it, tile: where the way of Unfold stood when that was so last, old: something in the print
  // has changed since, goes: since when they go, ms, by and by, for a hand has gone too far from them };  coming: those that are being painted, and for which picture;  held: a new picture, that waits for its parts, as long as the one before it is worn with its own: { as, wear }. (As a hand rests among
  // the copies of a hyperbolic surface the pattern is painted from where it stands now, and for a quarter of a second all of it was soft.)  settled: what lies open has come to rest, and nothing has moved since
  let parts = null, coming = null, held = null, settled = false, askAt = 0, partsTimer = 0, askedOf = [], restAt = -Infinity, changedAt = -Infinity, slidAt = -Infinity, wornSize = 0, wornAt = -Infinity, wornFrom = I3;
  function noParts() { if (parts || coming) stage.setPart?.(0, null); parts = coming = held = null; askedOf = []; }
  /** Those that are being painted are not wanted any more, and the card has their room back at once: 96 MB of ooo, half made as a finger came down, stayed there after Unfold was shut. (Found Fri 25 Dec 2026) */
  function breakOff() { if (coming?.done) stage.setPart?.(0, null, 1); coming = null; askedOf = []; }
  /**
   * Has it a picture of its own that stands still, and may be painted finer? (Not one that thins out, where the folding painter drew it: how many rings a tile has goes by its px, and that painter counts them in its cell. Every second
   * ring of ∗238c went out as the parts came, and ∗237 had as many again. Found Fri 25 Dec 2026)
   */
  const wantsParts = () => flat() && !rule && owns() && !!tile && !!drawApart && !runsOn(page.print.kind) && !isAwaited() && !(laid?.folded && thinsOut(page.print.kind));
  /** A picture that goes by the Pattern's own view does not say how the tile lay as it was drawn, and a hand that comes after that moves the Pattern. */
  const asDrawn = (cell) => (cell.own || cell.seen || !shown?.near ? cell : { ...cell, seen: shown.near });
  /** Is a place read in the one picture as in the other? (Where a hand's run ends the page may tell the pattern from another tile, and the picture is painted once more, the same) */
  const readsAs = (a, b) => a === b || (sameView(a.seen, b.seen) && ['chart', 'lens', 'reach', 'pole', 'k', 'fit'].every((of) => a[of] === b[of]) && `${a.basis}` === `${b.basis}`);
  /**
   * May the parts of the picture a lie over the picture b? Where a hand goes far the disc's and the globe's are drawn anew in the middle of its stroke, about another place (drawnFrom, roundPicture). The parts stay, and each place of
   * them is found by where it lay (gl3-printed.js, uPartsFrom). Until Fri 25 Dec 2026 they went with their picture, all at once, and what had been sharp was soft until the finger was lifted.
   */
  const lieOver = (a, b) => (a.reach || 0) === (b.reach || 0) && (a.pole ?? 1) === (b.pole ?? 1);
  /**
   * And are their lines as wide on the surface as those of the picture `as`, which is worn by now, to a quarter? By the plane's measure they are (penOf), on the plane, and where the folding painter drew both. Else a painter holds
   * them to so many px of the picture, and a scroll's outline always: then it is asked at places all over the pane how many of the screen's px one covers there of the one picture and of the other. (Until Fri 25 Dec 2026 it was
   * asked in the middle alone, and of the Scrolls not at all: 3333, pulled 220 px on an iPad, had outlines three times as wide as they are for as long as the finger was held)
   * And is anything of them seen yet, finer than that picture is? Else the card has their room back, before the next ones are painted.   -> { seen, wide }
   */
  const WIDER = 1.25, ASKED = [-0.9, -0.7, -0.5, -0.3, -0.1, 0.1, 0.3, 0.5, 0.7, 0.9];
  function besideIt(as) {
    const pane = shape?.kappa && !readsAs(parts.cell, asDrawn(cell)) && stage.sheetSeen?.(); if (!pane) return { seen: true, wide: true };
    const was = shown; shown = standing();
    const look = sightOf(toTell(), { ...pane, density: screenDensity() }, wornSize), all = ASKED.flatMap((x) => ASKED.map((y) => look(x, y))).filter((p) => p?.was); shown = was;
    const byPx = usesScrollLayout(page.print.kind) || (parts.pen === 'null' && !(as.folded && parts.folded));
    return { seen: all.some((p) => p.seen < 0.95 * p.soft), wide: !byPx || all.filter((p) => !(p.was < WIDER * p.soft && p.soft < WIDER * p.was)).length <= 0.1 * all.length };
  }
  /** Then they go, by and by, so many ms, and not at a stroke under the finger: all of the pane went from sharp to soft in one picture. (Each picture has as much less of them as the one before, or the last of them were a leap again) */
  const LEAVES = 160, leaves = (u) => (u < 1 ? (8 ** (1 - u) - 1) / 7 : 0);
  /**
   * A copy that is small in the picture has a dot for its scroll (clocks.js, CLOCK_WHOLE), and a part of the picture has the same: a crisp one there, and as a hand drew that in from the disc's rim it stood where the picture below it, painted
   * anew by then, had scrolls. So they end where the smallest of the whole scrolls lies. (732 at 2.7 times: seven dots of up to 50 px for as long as the finger was held. Found Fri 25 Dec 2026)
   */
  function scrollEnds(as) {
    const r = usesScrollLayout(page.print.kind) && shape?.kappa === 1 ? scrollReach() : 0, px = (r * RADIUS * side * as.zoom) / CLOCK_WHOLE, far = px > 0 ? Math.acosh(Math.max(1, as.cell.pole === 0 ? px ** (2 / 3) : px - 1)) - r : 0;
    return far > 0 ? endsOf(as.cell, far) : null;
  }
  /**
   * How much there is of them: as the way of Unfold goes on the lines of the picture become other widths (penOf), and as the tile folds up it is no plane any more. So they go by and by, over so much of the copies' way, or of
   * the fold, and not at a stroke in the first picture of it.
   */
  const GO = 0.1, FOLDS = 0.3;
  function partsLeft() {
    const { t, tile } = journey ?? { t: 1, tile: 0 };
    // (told by the place of the way, and not by the picture: that is painted with its new widths a moment after the way has gone on)
    if (parts.pen === `${penOf(wayNow(), tile)}`) parts.tile = tile;
    return (1 - smooth(t / FOLDS)) * (1 - smooth(Math.abs(tile - parts.tile) / GO)) * (parts.goes ? leaves((nowMs() - parts.goes) / LEAVES) : 1);
  }
  /** So long after what lies open has last changed they are looked for, ms, which is longer than a hand's rest takes to be told (page-open-hand.js, REST: with that the picture itself may be painted finer); and so long once it rests. */
  const STOOD = 320, RESTS = 30;
  /** Has a picture been drawn that is still on its way from the card (canvas-bytes.js)? No part is painted of the one before it: it was worn for one frame, and gone. */
  let onWay = false;
  const dropLate = (keep) => { onWay = false; late.drop(keep); };
  /** What is painted within so long of a hand's rest is that rest's own doing: the picture, finer. */
  const AS_IT_RESTS = 120;
  function partsSoon(ms = settled ? RESTS : STOOD) {
    askAt = nowMs() + ms;
    if (partsTimer) return;
    partsTimer = setTimeout(() => { partsTimer = 0; const left = askAt - nowMs(); if (left > 8) partsSoon(left); else afterPicture('finer parts', paintParts); }, ms);
    partsTimer.unref?.();
  }
  const isIt = (as) => (held ? held.as === as : !!worn && !relaid);
  /** Which parts there are to be is thought out for no longer than so many ms in one turn of the page: a finger that comes down then waits for that. (Fri 25 Dec 2026: it was 12 to 20 ms on the mini in one, where the live page had 4) */
  const THINKS = 4;
  /** One turn of the page's spare time, a part in each. true: there is more to do. */
  function paintParts() {
    // (something has changed since this turn was asked for, and it is asked for again: partsSoon)
    if (askAt - nowMs() > 8) return false;
    const pane = wantsParts() ? stage.sheetSeen?.() : null;
    // (no part of anything is wanted here: and one that has waited for its own waits no longer)
    if (!pane) { breakOff(); held?.wear(); return false; }
    // (a picture that is on its way asks for its parts itself, as it is worn. And where the 2D canvas stands in for a painter whose programs are not there yet, as in the first moments of a page, that one's first picture asks for them: a
    // part of ooo in the Chain takes the stand-in 50 to 230 ms in WebKit, and the painter one)
    if (busy() || page.pane.dirty2 || onWay || disc.awaitsPainter?.() || !isIt(laid)) { breakOff(); if (!onWay) partsSoon(120); return false; }
    settled = true;
    // (of the picture that is worn, by the name that the page has for it now; or of the one that waits)
    const now = [held ? laid.cell : cell, hand, zoom, journey.tile, tile.width, pane.width, pane.height, pane.openW], asked = now.every((v, i) => v === askedOf[i]);
    if (coming?.as !== laid || (coming.steps && !asked)) {
      const [of] = now, was = cell, stood = shown;
      // (asked and answered: there may be more of them wanted than there are to be. Not where the answer was still on its way, and the stage has been laid anew since)
      if (asked && !coming) return false;
      askedOf = now;
      cell = of; shown = standing();
      const frame = toTell(), as = { ...pane, density: screenDensity() };
      cell = was; shown = stood;
      // (those that are worn may do for it as they are: but not where they are parts of another picture, or something in the print is another, or its lines are of another width by now)
      if (parts && (parts.old || frame.partsIn || parts.pen !== `${laid.pen}`)) frame.parts = frame.partsIn = null;
      coming = { as: laid, of, done: 0, worn: frame.parts, steps: finerPartsInSteps(frame, as, { size: tile.width, now: sightOf(told, as, wornSize), ends: scrollEnds(laid) }, createRest()) };
    }
    if (coming.steps) {
      const until = nowMs() + THINKS; let step; do step = coming.steps.next(); while (!step.done && nowMs() < until);
      if (!step.done) return true;
      const list = step.value;
      if (list.length && list === coming.worn) { coming = null; return false; }
      coming = { as: laid, of: coming.of, list, places: packed(list, tile.width), done: 0, pen: laid.folded && list.length ? foldedPen(laid, list) : laid.pen };
      if (list.length) return true;
    }
    const { as, of, list, places } = coming, k = coming.done++, last = coming.done >= list.length;
    if (list.length && !paintApart(partOf(as, list[k], coming.pen), places.at[k].slice(2), (picture) => { list[k].ends ??= as.folded ? endsOf(as.cell, disc.wholeTo?.() ?? Infinity) : null; stage.setPart(k, picture, places); }, last)) { breakOff(); return false; }
    if (!last) return true;
    if (list.length) stage.wearParts(); else stage.setPart(0, null);
    parts = list.length ? { list, cell: asDrawn(of), size: tile.width, pen: `${as.pen}`, folded: !!as.folded, tile: journey.tile } : null; coming = null;
    held?.wear();
    updateRoll();
    return false;
  }
  /**
   * How wide a px of a line is, by the plane's measure, in the parts of a picture that the folding painter drew. Its cell is a picture of its own, of the disc about the cell's middle: a line has there what the disc gives it, and more the
   * farther from there. So it goes by where the parts lie in the cell, one width for all of them, that no line steps from part to part. (Until Fri 25 Dec 2026 they had what the most of a tile has, 1.1: a ring of the Ripples on o33 went
   * from 40 px to 23 as they came. Where they are not too fine for that painter it draws them itself, as wide: domain-cell.js, bandLaw)
   */
  function foldedPen(as, list) {
    const now = mul(page.view.m.st.view, inv(as.from ?? page.view.m.st.view)), unit = 0.47 * as.zoom, there = list.map(({ at: [x, y] }) => disc.widerAt?.(page.view.m, apply(now, PLANES[1].lift(...poincareOf((x - 0.5) / unit, (0.5 - y) / unit, as.cell.pole ?? 1)))) ?? 1.1);
    return [unitOf() * there.reduce((s, v) => s + v, 0) / there.length, 0];
  }
  /** How the stage is laid for that part of its picture: turned about its middle, and that stands elsewhere. (A flat pattern is slid for it, as a hand slides it) */
  function partOf(as, { at, k, turn }, pen) {
    const c = Math.cos(turn), s = Math.sin(turn), [dx, dy] = at.map((v) => v - 0.5), x = c * dx + s * dy, y = c * dy - s * dx, from = mul(rot(turn), as.from ?? page.view.m.st.view), part = { ...as, zoom: as.zoom * k, finer: k };
    if (page.view.m.kind !== 'E') return { ...part, pen, from, off: [x, y].map((v) => (-v * k) / RADIUS) };
    const unit = as.cell.fit ?? as.cell.k;
    return { ...part, from: mul([1, 0, -x / unit, 0, 1, y / unit, 0, 0, 1], from) };
  }
  // (the card lost all that it had, as in a tab that has long been out of sight, and has none of them any more. Until Fri 25 Dec 2026 nobody said so here: they were taken to be worn still, and what they had been painted for stayed soft)
  stage?.whenAnew?.(() => { if (parts || coming) { noParts(); updateRoll(); } if (flatCoat.off()) { updateRoll(); flatCoat.again(); } fine.behind(); });
  /** Is the stage in sight, as the scissors' small pane? Then it shows what it stands for after each of them. */
  const inSight = () => page.layout.decomposing && isPaneSeen();
  // (they are painted once the pieces of a cut stand, too: each takes some milliseconds of a frame)
  const fine = createFineCoat({ stage, page, busy: () => busy() || !!stage.parting?.(), subject, paint: paintFine, tell: (quietly) => updateRoll(quietly), inSight });
  // ---- at rest, a shape of the plane: its print painted in parts, each from nearer by, and laid in one picture that has as many px either way as the shape shows there (flat-coat.js)
  /**
   * The shape as it stands closed in a print that stands: its sheet, where that is read in the picture, and how the picture is painted. null: it is none, or has none. (The repeat that the donut wears begins again beside itself, and all of it is
   * wanted; and that of ∗∗, whose copies read it as they come. A flow that is stopped has none: its ink is no finer than the picture. Painted five times nearer 632's was the same to the eye, Thu 31 Dec 2026)
   */
  function flatSheet() {
    const { print, view: { m } } = page;
    if (m.kind !== 'E' || rule || scrolls || waits || !tile || !worn || print.torusMode !== 'paint' || runsOn(print.kind) || !isShut() || paneDraws() || !drawApart || isAwaited()) return null;
    const own = shape ? shown : torusSheet(m, cell); if (!own || own.opens || own.kappa) return null;
    const { basis, fit } = worn.cell, mesh = own.mesh.at(1);
    return { key: worn, mesh, view: own.view, lie: basis ? [basis[0], basis[2], basis[1], basis[3]].map((v) => v * fit) : [1, 0, 0, 1], scale: pxOf(mesh), size: tile.width, whole: !!basis && !isPainted(shape?.id) };
  }
  let strip = null;
  /** The k-th part of the plan, painted and laid. With the last the shape wears them all. (Where the small pane is in sight it shows again what it stood for after each; on a phone nobody sees it, and it is painted as somebody does) */
  function paintFlat(plan, k, last) {
    const part = plan.parts[k], [x, y] = part.rect, { width } = tile;
    strip ??= document.createElement('canvas').getContext('2d', { alpha: false });
    if (!strip) return false;
    forShape = true;
    try { if (!paintApart({ ...partOf(worn, part, worn.pen), way: 'fine' }, [width, width], (picture) => { layPart(strip, picture, part); stage.layTile?.(k, strip.canvas, x, y, plan); }, inSight(), last || inSight())) return false; } finally { forShape = false; }
    if (!last) return true;
    strip.canvas.width = strip.canvas.height = 1;
    return !!stage.wearLaid?.(plan);
  }
  const flatCoat = createFlatCoat({ stage, busy: () => busy() || !!stage.parting?.(), subject: flatSheet, paint: paintFlat, tell: updateRoll });
  /** See to a sharp one at the next rest. */
  const flatAgain = () => { if (page.view.m.kind === 'E' && !runsOn(page.print.kind)) flatCoat.again(); };
  /** The stage is handed a picture, all in one; null: none. The one that was laid in parts goes (was it there?), and on a shape of the plane comes again at the next rest. */
  function putTile(...picture) {
    const stood = flatCoat.off();
    if (!picture[0]) flatCoat.drop(); else flatAgain();
    stage.setTorusTile?.(...picture);
    return stood;
  }
  /**
   * The print is put on the surface: as the rule it is, or as the picture the Pattern has just drawn (drawn). pane: the Pattern has not been drawn as yet, for the shape has a picture of its own to come (paintsApart), and this draws it: once,
   * whoever asks for it first.
   */
  function paint(drawn = true, pane = null) {
    if (!cell || page.print.torusMode !== 'paint') return;
    if (rule) warmLater();
    /** What the next picture is to be is settled last: this one has been drawn as the stage stood. */
    const settle = () => { const filled = fill(); if ((laid && lay()) || filled) onCellChange?.(); };
    // (the finer parts that go take their step in every frame. Until Fri 25 Dec 2026 they took it with a picture alone: where two fingers or a mouse stopped they stood half gone for ten pictures, and the rest went at a stroke)
    if (parts?.goes) updateRoll();
    // (what the Clocks show has gone on, or something about them is another: a closed figure that works them out for itself is told so, whoever asks)
    const saysOther = asked !== scrollsAsked();
    if (liesAnew() || saysOther) updateRoll();
    if (!(rule || drawn || needsNone())) { late.rest(); settle(); return; }
    // (what has been drawn stood as the small pane has it, or not. The figure is not to read that picture as the next one will lie: until Thu 24 Dec 2026 it wore the whole small pane, names and all, for
    // the one frame in between, as Unfold put the scissors away)
    if (swapped() || stale()) {
      // (with the picture that it wears, until there is one of the repeat as that lies now: told of the new repeat first, a shape beside the scissors had its print torn for as long as a hand slid the small pane. What it works out for itself
      // reads no picture, and is on it at once. And another print, or another Length, is painted for it there and then, where the small pane still goes on from a flick: until Tue 29 Dec 2026 the old one lay torn on it till that stood still)
      const isOther = !!laid && isApart(laid) && isAnother(laid);
      swap(swapped() || !(scrolls || isOther));
      if (!isOther || !laid || isAwaited()) return;
    }
    // (an assignment has come, or gone, and another copy of the tile lies open by it. Until Fri 25 Dec 2026 a hand's part went on from the one before: that leapt by 270 px on 442 as it came home, and a link had it there)
    const by = alike(page.view.m);
    if (hand && by !== oneBy) { hand = toldFor(hand); stoodAnew(); }
    oneBy = by;
    // A slide of the pattern moves the disc under the coat: read it from where it stands now, in this same frame.
    // (The picture that has just been drawn stands as the stage was laid for it, whatever is laid for the next.)
    let as = laid;
    standShape();
    if (shape && shown !== standing()) updateRoll();
    const had = rule?.key;
    if (rule && dress()) { if (rule.key !== had) { onPaint(); warmLater(); } settle(); return; }
    // (and what was painted before that is an old picture. With the scissors on the stage is in sight as the small pane, and is laid as that all the same)
    if (needsNone()) { worn = null; if (page.layout.decomposing) settle(); return; }
    // (an assignment has come, or gone; or a print whose mirror images have other colours)
    if (askedAt && shape && (same !== alike(page.view.m) || handed !== otherInk())) { standNear(); updateRoll(); }
    // The fluid display pass has already made the complete tile. Upload
    // before WebGL discards it, with no intermediate Canvas2D resampling.
    const dark = isDark();
    if (fluidCell()) {
      const source = stage2.querySelector('.fluid-gl');
      if (source && !source.hidden && source.style.visibility !== 'hidden' && source.width && source.height) {
        // (it is of where the tile lay as it was drawn. In WebKit it comes with the next picture, and until Fri 25 Dec 2026 the streams trailed their tile by what a hand had gone meanwhile)
        const lay = flat() && hand ? hand.by : null, wear = () => { if (lay !== (cell.seen ?? null)) { cell = { ...cell, seen: lay ?? undefined }; updateRoll(); } putTile(source); };
        if (!late.take(source, source, null, [dark], wear)) wear();
        settle();
        return;
      }
    }
    // (painted before anything is measured: the stage may take another size as it is drawn)
    const apart = !!as && isApart(as);
    if (apart) { forShape = true; try { drawApart(true); } finally { forShape = false; } } else pane?.();
    const box = stage2.getBoundingClientRect();
    if (!as || !box.width || !box.height || (!as.cell.disc && !disc.scaleE)) return;
    as.folded = as.way === 'pattern' && shape?.kappa === 1 && disc.renderPath?.() === 'domain-gl';
    // (a view that slides under the pattern's repeat moves where that begins, and not how large it is drawn)
    if (as.way === 'pattern' && as.cell.inverse && !as.from) { const now = laidOut('pattern'); if (now && Math.abs(now.zoom - as.zoom) < 1e-9 * as.zoom) as = laid = now; }
    const { sides } = as.cell, own = acrossOf(box, sides), size = Math.min(FINEST, Math.round(own * density())), [wide, high] = sides ? sides.map((v) => Math.round(v * size)) : [size, size];
    // (least: the side by which a picture lies in the pane, the smaller of the two. The scissors' small pane is a tenth wider than it is high on his laptop and his iPad, and told by its width the print of a strip lay on the shape a tenth too
    // large there, until Wed 30 Dec 2026: two stones of 22∞ that a gap parts in the Pattern touched each other)
    const least = sides ? own : Math.min(box.width, box.height);
    if (as.cell.plane) as.cell.k = disc.scaleE / least; else if (as.cell.inverse) as.cell.fit = disc.scaleE / least;
    if (!tile) {
      tile = newTile();
      ctx = tile.getContext('2d', { alpha: false });
    }
    if (!ctx) return;
    if (tile.width !== wide || tile.height !== high) { tile.width = wide; tile.height = high; }
    const { pieces, pitch } = piecesOf(box, !!as.cell.disc);
    const scale = size / (as.cell.disc ? least : disc.scaleE), to = (as.cell.disc ? [1, 0, 0, 1] : as.cell.inverse).map((v) => v * scale);
    const [a,b,c,d] = as.cell.basis ?? [1,0,0,1];
    const wear = () => {
      const turned = recolours(worn, as);
      // (one picture gives way to another: a copy may have other colours, and the tile that opens is cut elsewhere than the closed figure's sheet)
      if (isShut()) { if (((waits && !leaps) || worn?.opens !== as.opens || (worn?.way === 'spot') !== (as.way === 'spot') || (plainly && nowMs() < changing)) && !scrolls) stage.keepLast?.(); } else if (handsOver(worn, as)) stage.keepLast?.(false, HANDS_OVER);
      // (what the one before has is mixed in place by place: not into a picture of other places, as the first copies come under a quick thumb, nor into another print. And where the thumb leaps from the shape in among the copies the next one is
      // there at once: the stage has no last picture of what is open by then, and would lay the shape's colours over it, torn)
      if (turned) stage.recolour?.(RECOLOURS.ms); else if (lookOf(as) !== look || !samePlaces(worn, as)) stage.recolour?.(0);
      const isFirst = plainly;
      plainly = false; held = null;
      if (scrolls) drawnOnce[scrolls.set.kind]++;
      // (the sharp pictures of a shape that rests stay on it where this one is as the last was. Under the scissors an end that is chosen has the small pane painted, and with it the shape's own: at every press they would go, and come a third of a second later)
      const from = as.from ?? page.view.m.st.view, stands = sameView(from, wornFrom), isLike = isShut() && !waits && samePlaces(worn, as) && lookOf(as) === look && size === wornSize, isSame = isLike && stands && readsAs(worn.cell, as.cell), why = whyOnceMore(isFirst), isAnew = hasCome;
      // (a hand that slides the small pane, or a cut that is brought to its middle, moves the pattern there and no place of the print on the shape: the sharp pictures of a hyperbolic one are seen from places of their own, and stay as they are, in the slide and in the
      // pictures behind it. Until Thu 31 Dec 2026 the shape was soft for as long as the hand went, and for a third of a second more. But where the painter's programs came meanwhile, what the 2D canvas has painted in its place is painted over once the hand rests)
      if (!stands) wentAt = nowMs();
      hasCome = false;
      // (and what he drew goes on by itself, and no word says how far: it is as it was over a program's first draw alone, where the shape has its sharp pictures, for nothing in it moves then. Found Thu 31 Dec 2026, before it was live: a wheel that was set going
      // again, or brought back, turned in the Pattern and stood still on the shape)
      const isMute = runsOn(page.print.kind) && !inks(), isSharp = !!shape && !!fine.of(shape.mesh.at(1));
      const isPassing = isLike && isSharp && !isMute && as.way === 'pane' && nowMs() - wentAt < SETTLES;
      // (painted as it was, over a program's first draw: the shape has that picture)
      const isIt = isSame && why === 'as it is' && (isSharp || !isMute);
      const stays = isIt || (isSame && flatCoat.renew(why)), stood = !stays && putTile(tile, pitch*Math.hypot(a,b), pitch*Math.hypot(c,d)), had = cell, anew = waits, looksSo = lookOf(as) === look, other = another(as);
      if (!stays && isSame && why === 'chosen' && page.view.m.kind === 'E') flatCoat.again(ONCE_MORE[why]);
      wornAt = nowMs(); wornFrom = from.slice();
      waits = false;
      worn = as; cell = as.cell; wornSize = size;
      // (under a hand old ones stay too: nobody changes the print then, and the page has it painted again of itself, as where it is slow)
      let go = !!parts && !(looksSo && (!parts.old || nowMs() - slidAt < STOOD) && lieOver(parts.cell, cell));
      if (parts && !go) { const { seen, wide } = besideIt(as); go = !seen; if (!wide) parts.goes ??= nowMs(); }
      if (go) noParts();
      // (and once more as the last of a hand is gone: the picture is read where it lies by the Pattern's own view then)
      if (cell !== had && (hand || had?.seen) && shape && !cell.disc) shape = printedNow(page.view.m, cell, hand);
      // (and a strand that has come to run along a mirror by now, or has gone, in this very picture: the rail goes with it)
      if (anew || go || stood || cell !== had || shown !== standing() || besides()?.word !== told?.beside?.word) updateRoll();
      drawnAt++;
      onPaint();
      // (nothing is to be painted for the sharp ones where this one is as it was, or was painted for a slide, or because the stage was laid another way. But what is chosen, and what a program has brought, is another picture all the same. Until Thu 31 Dec 2026 an
      // end that was lit as the scissors were put away stayed lit on the shape of a Pixel 9, for good)
      const isKept = isIt || (!other && isFlow(page.print.kind)) || ((!other || isPassing) && why !== 'chosen' && !isAnew);
      if (isKept) fine.again(); else if (isMute || !((isSame || isPassing || !other) && fine.renew(why))) fine.behind();
    };
    // (painted once more as it lies, for something in its print is another by now: it and its parts give way to the new ones at once. Where that goes on from picture to picture, as under a slider, the parts go, and come when it is over)
    // (and where the page has gone from dark to light the picture goes with it, and the parts come at once after that)
    // (and what the rest itself has painted, finer, is no change: it waits for its parts, and those of before are worn meanwhile. Until Fri 25 Dec 2026 they went as it came, on an iPad, and for a third of a second all of it was soft)
    const again = !relaid, byRest = again && nowMs() - restAt < AS_IT_RESTS, goesOn = again && !byRest && nowMs() - changedAt < STOOD, wearOrWait = () => {
      const isDone = settled && !goesOn;
      if (again) { if (parts) parts.old = true; breakOff(); }
      if (isDone && parts && !held && flat() && (again || !readsAs(parts.cell, asDrawn(as.cell))) && lookOf(as) === look) { held = { as, wear }; partsSoon(); return; }
      wear();
      if (wantsParts()) partsSoon(byRest || isDone ? RESTS : STOOD);
    };
    if (again && !byRest) changedAt = nowMs();
    // (while a hand slides the copies, the picture before this one is read where they lay then, and is right until this one comes)
    const asGood = !!as.cell.seen && !!worn?.cell.seen;
    // (a print that runs, in one canvas in WebGL with nothing over it: the card can lay it on the tile itself. The other prints are drawn anew where a hand has asked for another picture, and it is not to wait)
    const [one, more] = pieces.filter(([l]) => !((l.id === 'c2' || l === unnamed?.canvas) && fluidAlone())), [layer, ...where] = one && !more && (isFlow(page.print.kind) || asGood) && drawnInGl(one[0]) ? one : [];
    const how = layer && { size, to, mid: [box.width/2, box.height/2], where, ground: dark ? [20/255, 20/255, 24/255] : [1, 1, 1] };
    // (asked where the picture is painted apart, too, though with no layer: in WebKit the canvas is read again then, and not the bytes of what ran there before)
    if (late.take(tile, apart ? undefined : layer, how, [dark, as.from ?? page.view.m.st.view, near, as], () => { onWay = false; wearOrWait(); }, asGood)) onWay = true;
    else {
      onWay = false;
      layDown(ctx, wide, high, to, box, pieces);
      if (apart && isPaneSeen()) { if (pane) pane(); else drawApart(false); }
      wearOrWait();
    }
    settle();
  }
  /** The chart of the stage, for the painters; '' where it stands in no chart of its own. */
  function chart() {
    if (!cell || page.print.torusMode !== 'paint') return '';
    return laid?.chart ?? '';
  }
  return {
    reset, paint, paintsApart, unfold, changes, chart, through, painterCame, warms,
    /** Is the Pattern about to be painted once more as it stands, and for nothing else? */
    comesAgain: (is) => { comes = is; hasCome ||= !is; },
    inkAsked,
    flowPlace, isFinerThere,
    /**
     * How far all that the closed figure reads of the picture of a flow reaches across and up from its middle, in the disc about that (coat-place.js, within); [1, 1]: nobody has asked. Of a flat figure, so many times as wide as its picture the window of finer
     * ink is to be: as over a square one (layOut). null: the picture that is drawn is not laid over what a figure reads of it.
     */
    inkWithin: () => (spot && worn?.way === 'spot' ? spot.within : laid?.cell?.sides ? laid.cell.square ?? ALL_OF_IT : null),
    /** Is the picture that is drawn one of the several that the closed figure wears of a flow that is stopped (paintFine)? */
    isOneOfSeveral: () => laid?.way === 'fine',
    /** How wide the painters' px is in the picture that is drawn next (penOf). */
    // (of a flat shape under the scissors for its own picture alone: the one in their pane, which is in sight, has that pane's)
    px: () => (cell && !rule && page.print.torusMode === 'paint' && (forShape || laid?.way !== 'repeat') && laid?.pen) || null,
    /** And is a weave there strand by strand, each in one colour? */
    inStrands: () => !!cell && !rule && page.print.torusMode === 'paint' && !!laid?.strands && (forShape || !isApart(laid)),
    /** Is it to be had in both, for Unfold is open and goes over from the one to the other? */
    inBoth: () => !!journey && !!laid && !rule && hasStrands(),
    names, beforeNames,
    /** For the checks: the sharp pictures of a rest, and of a flat shape the one that it has then. */
    fine: () => ({ ...fine.state(), flat: flatCoat.state() }),
    /** How the figure opens has been made (page-print.js, makeOpening): it is to be read off them too. */
    // (and the edges that go over the Pattern are of it, where the surface came with the end of Unfold: they are laid now)
    openingMade: () => { if (page.print.torusMode === 'tiled' && met && !lined && !going) edgesOver(true, false); fine.again(); },
    /** A hand is at the key that brings the figure: the card is shown the way that the picture of a flow is to come to it in WebKit, a step as a picture begins (canvas-bytes.js, ahead). */
    near() {
      const flow = () => (isFlow(page.print.kind) ? [...stage2.querySelectorAll('canvas')].find((c) => drawnInGl(c) && !c.classList.contains('chain-gl') && !c.hidden && c.width > 2) : null);
      const step = () => { if (late.ahead(flow())) setTimeout(() => theLine.early(step), 16); };
      theLine.early(step);
    },
    /** The print has been stopped: the figure takes its last picture now, and not a tenth of a second after (canvas-bytes.js). (And scrolls that it works out for itself stand, with their fronts as sharp as the rest of them) */
    rest: () => { late.rest(); if (scrolls) updateRoll(); },
    get fluidCell() { return fluidCell(); },
    get tiled() { return journey?.tile === 1; },
    /** Has the stage lines to show over the Pattern? And they go with it, where it is moved or brought nearer under them. */
    get lined() { return lined; },
    /** What the Pattern leaves out of its marks for them (gen-omit.js), or null: its mirrors. Where the tile itself runs out to the rim the stage has only the first few tiles' edges, and the Pattern keeps its own. */
    get omits() { return omits(); },
    /** Does its last picture stand over a Pattern in another chart, and go? */
    get goes() { return !!going && !lined; },
    /** Has the Pattern come up with a flow that goes on, so that only what lies over that comes by and by? */
    get rises() { return rises && page.print.torusMode === 'tiled'; },
    // (way: how the Pattern went in this step of the loop, where its painter exposes that: by which motion of its plane (by), whether a hand gave it another place or size in the pane (placed), and by how much larger, in logarithm (zoomLog);
    // rests: and is its picture sharp again in this one, though it has not moved?)
    follow(way = null, rests = false) { if (page.print.torusMode === 'tiled') { if (page.view.m.st.view !== seen) hand = lined && isDonut() ? goesOn(mul(page.view.m.st.view, PLANES[0].inv(seen))) : null; if (lined || !going) edgesOver(false, false, way, rests); } else if (plain() && journey) { ({ zoom, off } = endOf()); standShape(); } },
    /** What there is of the open tile and of its copies now (open-count.js), for the page to say of itself; null where none is open. */
    count() {
      const open = !lined && !journey ? null : shape && opensOnStage(shape.id) ? opening() : lined ? shape : donut() ?? shape;
      return open?.edges ? countOf(open, lined ? 0 : journey.t, lined ? 1 : journey.tile) : null;
    },
    /** How many times nearer than at home the Pattern stands that the sheet comes to lie on: so far back the picture goes before the copies fold up (unfoldview.js, foldUp). */
    nearer: () => endOf().zoom,
    /** So near it comes to lie, and its middle there: the Pattern's own, but where the stage has not that picture (endOf). */
    ends() { const { zoom, off } = endOf(); return { zoom, off }; },
    /** How far the middle of the tile lies from that of the picture, in the hyperbolic plane: so far the whole pattern slides at the end. */
    toGo() { const open = shape?.kappa > 0 && opening(); return open ? Math.acosh(Math.max(1, open.goes[8])) : 0; },
    /**
     * The motion of the Pattern that would have the middle of the open tile in that of the picture, as upright as it is there from the front: from behind the picture is the mirror image of that one. null where nothing is known to open.
     * amid: false, from behind alone, where the tile that opens in front has its middle about there as the Pattern stands (within AMID, whichever of its copies, for they all look alike), and to that very place; else null
     */
    toMiddle(amid = true) {
      // (the closed shape as it is told now: the one that stands there may have been told from another pair of pants, or while the copies were still alike)
      const m = page.view.m, closed = printedNow(m, cell), openFrom = (side, same = alike(m)) => openShape(m, closed, same, poleOf(page.view.chartKind), null, side), open = closed && opensOnStage(closed.id) ? openFrom(behind) : null;
      const front = open?.behind ? openFrom(false) : null, { inv, toOrigin, dist } = PLANES[open?.kappa ?? 1], at = amid ? ORIGIN : front && apply(openFrom(false, true).goes, ORIGIN);
      return open && at && dist(at, ORIGIN) < AMID ? mul(mul(inv(toOrigin(at)), rot(front ? -front.turn : open.turn)), inv(open.goes)) : null;
    },
    /** Which side of the figure is to open: `facing`, does the eye see its back; `behind`, is it the back that opens, or has opened. sideIs(word): as an address says it, until the figure is shut */
    looksRound, takeSide, sideWord, get facing() { return seesBack(); }, get behind() { return behind; }, get alike() { return alike(page.view.m); }, sideIs(word) { sideTold = word ? word === 'back' : null; },
    get flat() { return flat(); }, get isLaidOpen() { return !!laidOpen(); }, get hand() { return hand; }, movedBy, carriedBy, wentBefore, standsAt, inPattern, fromPattern, onTile, eyeNow, stoodAnew, layAnew, letGo, rested,
    get steady() { return steady(); },
    /** Is the Pattern's view that of a picture which the shape wears, drawn from a place of its own, at this moment? How the Pattern itself lies says none of it then. */
    get isAway() { return isAway; },
    /** Does the shape stand as the Pattern does now, and by the same name? */
    get told() { return seen === page.view.m.st.view; },
    /**
     * What the page's own figure wears, for Unfold's sheet of paper to wear it too: null where another drawing is in front, or none is painted, or where its sheet is not Unfold's own (skin-cross.js). `key` changes with anything of it.
     * The figure that the scissors cut lies on no flat tile (body-figure.js): then the paper takes the print from the figure as he found it, for they wear the same.
     */
    worn() {
      if (!isPainted(shape?.id) || !page.print.torusMode || plain()) return null;
      // (the sheet of paper lies in one place of the pattern, and a picture that is read off several copies may not have all of that: it is given one of its own)
      if (needsNone() || worn?.way === 'spot') { papered = true; onCellChange?.(); }
      if (!(rule || tile) || worn?.way === 'spot') return null;
      const s = shape.mesh.at(1).tile ? inPicture(shape) : asFound();
      if (!s?.mesh.at(1).tile) return null;
      return { shape: s, rule, cell, picture: rule ? null : tile, key: `${s.id}|${sheetKeyOf(page.view.m)}|${page.view.m.st._cutsVer || 0}|${rule ? rule.key : 'picture ' + drawnAt}` };
    },
    /** Unfold is shut: no paper wants a picture any more. */
    paperGone() { if (!papered) return; papered = false; layAnew(); },
    /** The closed figure that wears the print, as its shape tells it (the donut of o, which the stage draws itself, by the sheet that it opens into); null while it is open, or bare, and undefined for as long as it has the print of before on it still. */
    closed: () => (page.print.torusMode !== 'paint' || !isShut() ? null : waits ? undefined : shape ?? (page.view.m.st?.key === 'o' ? torusSheet(page.view.m, cell) : null)),
    /** The print is worn as a rule, or the figure works it out for itself: the Pattern need not be drawn for it (but to warm its painter). */
    get ruled() { return page.print.torusMode === 'paint' && (rule ? !(due && still()) : needsNone()); },
  };
}
