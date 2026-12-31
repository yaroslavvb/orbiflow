// fluid-gl-compile.js — the engine's programs: which there are, when the card makes each, and how they are begun and drawn with ahead
// of their first use, so that no frame waits for one.

import { asBall } from './chart-kinds.js';
import { flag } from './flags.js';
import * as fluidPlan from './plan-fluid.js';
import { turnsOf, forgetTurns, nameOfTexts } from './first-draw.js';
import { metBefore, theLinks } from './card-programs.js';
import { QUAD_VS, stageProgramSpec, stageProgramSpecs, finalizeStagedProgram, cleanupStagedPrograms, compileProgramBatch, deletePrograms, isLinked, withFacts } from './gl-utils.js';
import { atOneScale } from './fluid-shaders-common.js';
import {
  BAKE_FOLD_LUT_FS, REMAP_FS, SPLAT_VEL_FS, SPLAT_DYE_FS, BATCH_SPLAT_VEL_FS, BATCH_SPLAT_DYE_FS,
  SYNC_VEL_FS, SYNC_DYE_FS, CURL_FS, VORTICITY_FS, DIVERGENCE_FS, CLEAR_PRESSURE_FS,
  PRESSURE_FS, GRAD_SUB_FS, ADVECT_VEL_FS, ADVECT_DYE_FS, MACCORMACK_DYE_FS, SEEP_DYE_FS, ADVECT_DYE_MIDWAY_FS, MACCORMACK_DYE_MIDWAY_FS,
} from './fluid-shaders-sim.js';
import {
  DISPLAY_VS, DISPLAY_H_FS, DISPLAY_H_FAST_FS, FLOW_FLUID_H_FS, BAKE_DISPLAY_UV_FS, DISPLAY_CACHED_H_FS, DISPLAY_E_FS,
} from './fluid-shaders-display.js';
import { FLOW_PLANE_FAST_FS } from './chain-gl-shaders.js';
import { HOLD_PROGRAMS } from './fluid-hold-shaders.js';
import { TURN_PROGRAMS, TURN_ON, turnOnBall } from './fluid-turn-shaders.js';
import { FAR_PROGRAMS, FAR_ON, farOnBall } from './fluid-far-shaders.js';
import { SLIDE_PROGRAMS } from './fluid-slide-shaders.js';
import { CHART_PROGRAMS } from './fluid-shaders-chart-shut.js';
import { LIGHT_PROGRAM } from './fluid-display-mip.js';
import { turnFor } from './tc-turn.js';
import { euclidChartsFor, normEuclidChart } from './euclid-chart.js';
import { INK_H_VS, INK_H_FS, INK_H_RIBBON_VS, INK_H_RIBBON_FS, INK_E_VS, INK_E_FS, createFluidInk, bindInkBlock, inkTilesOn } from './fluid-gl-ink.js';
import { firstDrawsOf, isMetWith } from './fluid-gl-warm.js';
import { firstUse, keepsPlaces } from './fluid-gl-first.js';
import { PLAIN, PLAIN_PROGRAMS, RELIEF_FROM, SHARP, isPlainPiece } from './fluid-display-plain.js';
import { opensWithWindow } from './fluid-display-hyp-child.js';
import { holdOf } from './fluid-gl-film.js';
import { ROWS_VS } from './fluid-piece-rows.js';
import { BLOOM_PROGRAMS } from './fluid-bloom-gl.js';
import { shaderCompile } from './shader-compile.js';

const under = (head, specs) => Object.fromEntries(Object.entries(specs).map(([name, spec]) => [`${head}.${name}`, spec]));

/**
 * Every program by its name: the sources of its two shaders, the blocks it reads (gl-utils.js, stageProgramSpec), and what it draws into
 * (`into`: fluid-gl-warm.js), which it is drawn into once before a frame needs it. `moved`: what it draws into only where a slider or
 * a cut moves the piece under its fluid; most visits touch neither, and the first picture does not wait for that (drawPutOff). `atRest` and
 * `moving`: the two halves of `into` where the first picture of a visit waits for the one alone (ofMotion). `rare`: what not every piece asks of it (undrawn). `facts`: what is written into its text, and `left`, how much of that a card builds then.
 */
const SPECS = {
  bakeFoldP: [QUAD_VS, BAKE_FOLD_LUT_FS, { wall: true, into: 'table inkTable' }],
  remapP: [QUAD_VS, REMAP_FS, { wall: true, into: 'dye vel', moved: 'scalar table' }],
  batchSplatVelP: [QUAD_VS, BATCH_SPLAT_VEL_FS, { splat: true, into: 'vel' }],
  batchSplatDyeP: [QUAD_VS, BATCH_SPLAT_DYE_FS, { splat: true, into: 'dye' }],
  inkHP: [INK_H_VS, INK_H_FS, { wall: true, into: 'ink', label: 'fluid-gl ink H' }],
  inkEP: [INK_E_VS, INK_E_FS, { into: 'ink', label: 'fluid-gl ink E' }],
  // (the same with the streams as ribbons, for a figure that wears the ink, and the two that carry such an ink: made when one first does. fluid-gl-splats.js, wornPrograms)
  'ink.ribbon': [INK_H_RIBBON_VS, INK_H_RIBBON_FS, { wall: true, into: 'ink', label: 'fluid-gl ink H, ribbons' }],
  'ink.carry': [ROWS_VS, ADVECT_DYE_MIDWAY_FS, { into: 'dye' }],
  'ink.mend': [ROWS_VS, MACCORMACK_DYE_MIDWAY_FS, { into: 'dye' }],
  splatVelP: [QUAD_VS, SPLAT_VEL_FS, { into: 'vel' }],
  splatDyeP: [QUAD_VS, SPLAT_DYE_FS, { into: 'dye' }],
  syncVelP: [QUAD_VS, SYNC_VEL_FS, { into: 'vel' }],
  syncDyeP: [QUAD_VS, SYNC_DYE_FS, { moved: 'dye' }],
  curlP: [QUAD_VS, CURL_FS, { into: 'scalar' }],
  vorticityP: [QUAD_VS, VORTICITY_FS, { into: 'vel' }],
  divP: [QUAD_VS, DIVERGENCE_FS, { into: 'scalar' }],
  clearP: [QUAD_VS, CLEAR_PRESSURE_FS, { into: 'scalar' }],
  pressureP: [QUAD_VS, PRESSURE_FS, { into: 'scalar' }],
  gradSubP: [QUAD_VS, GRAD_SUB_FS, { into: 'vel' }],
  advectVelP: [QUAD_VS, ADVECT_VEL_FS, { into: 'vel' }],
  advectDyeP: [QUAD_VS, ADVECT_DYE_FS, { into: 'dye' }],
  macCormackDyeP: [QUAD_VS, MACCORMACK_DYE_FS, { into: 'dye' }],
  seepDyeP: [QUAD_VS, SEEP_DYE_FS, { into: 'dye' }],
  displayHP: [DISPLAY_VS, DISPLAY_H_FS, { wall: true, into: 'shown' }],
  // (`straight` on the few pieces whose places are not kept: every other sharp picture is drawn from those. That second kind was 0.14 s more for an M4 to build)
  displayHFastP: [DISPLAY_VS, DISPLAY_H_FAST_FS, { facts: SHARP, wall: true, into: 'straight shutter', atRest: 'straight', moving: 'shutter', rare: 'straight' }],
  flowFluidHP: [DISPLAY_VS, FLOW_FLUID_H_FS, { into: 'shutter shown', light: true }],
  bakeDisplayUvP: [DISPLAY_VS, BAKE_DISPLAY_UV_FS, { wall: true, into: 'uv uvCusps', rare: 'uv' }],
  displayCachedHP: [DISPLAY_VS, DISPLAY_CACHED_H_FS, { into: 'shown' }],
  displayEP: [DISPLAY_VS, DISPLAY_E_FS, { facts: SHARP, into: 'shutter shown', atRest: 'shown', moving: 'shutter' }],
  flowPlaneFastP: [DISPLAY_VS, FLOW_PLANE_FAST_FS, { into: 'shutter shown', light: true }],
  // (several moments in the one pass, for a step that no shutter's passes can take: made when one comes)
  'moments.H': [DISPLAY_VS, DISPLAY_H_FAST_FS, { wall: true, into: 'shown' }],
  'moments.E': [DISPLAY_VS, DISPLAY_E_FS, { into: 'shown' }],
  'mip.light': LIGHT_PROGRAM,
  ...under('chart', CHART_PROGRAMS),
  ...under('hold', HOLD_PROGRAMS),
  ...under('turn', TURN_PROGRAMS),
  ...under('far', FAR_PROGRAMS),
  ...under('slide', SLIDE_PROGRAMS),
  ...under('plain', PLAIN_PROGRAMS),
};
/** The short text of the display's program `key` for a plain picture (fluid-display-plain.js). */
const shortOf = (key) => 'plain.' + key;

/**
 * The same as an engine draws with it. A first draw takes as long as what the card has to build for it, and the display's programs held more than any picture of the page asks of them: the moments of an exposure,
 * which another program makes from the one sharp picture (SHARP); the fine eddies of a second scale (atOneScale); and the reading of a shutter's picture on a card that cannot keep it as light (`light` above).
 * What an engine will never ask is written into the text (gl-utils.js, withFacts). On an M4 that never saw them the four with which a visit opens on the hyperbolic plane took 1.6 s, one after the other, and 0.6 s
 * since Mon 28 Dec 2026 (QUEUE.md, item 50).
 */
const told = new Map();
function specFor(key, isOneScale, isLight) {
  const name = `${key} ${isOneScale} ${isLight}`;
  if (!told.has(name)) {
    const [vs, fs, how] = SPECS[key], read = withFacts(fs, { ...how?.facts, ...(how?.light && { uSrcFlipY: '0.0', uSrcLinear: isLight ? '1.0' : '0.0' }) });
    told.set(name, [vs, isOneScale ? atOneScale(read) : read, how]);
  }
  return told.get(name);
}

const isInk = (key) => key === 'inkHP' || key === 'inkEP' || key === 'ink.ribbon';
/** Those that a picture can do without, where the card will not have them: a step then lays its ink by the passes, and so on. */
const canSpare = (key) => isInk(key) || key === 'flowPlaneFastP' || key.includes('.');

/** The programs of a flat or a hyperbolic piece, in the order they are begun, each with the kind of piece it is for ('' is both). (Which of them its first picture waits for: fluid-gl-first.js.) */
const coreList = () => [
  ['bakeFoldP', ''], ['remapP', ''], ['batchSplatVelP', ''],
  ...(inkTilesOn() ? [['inkHP', 'H'], ['inkEP', 'E']] : [['batchSplatDyeP', '']]),
  ['syncVelP', ''], ['syncDyeP', ''], ['curlP', ''], ['vorticityP', ''], ['divP', ''], ['pressureP', ''], ['gradSubP', ''],
  ['advectVelP', ''], ['advectDyeP', ''], ['macCormackDyeP', ''],
  ['displayHFastP', 'H'], ['flowFluidHP', 'H'], ['bakeDisplayUvP', 'H'], ['displayCachedHP', 'H'], ['displayEP', 'E'], ['flowPlaneFastP', 'E'],
];

const named = (head, parts) => Object.values(parts).map((name) => `${head}.${name}`);
/** Those of the pressure's far part, on a flat and on a hyperbolic piece; and those of time that runs backwards, on either. */
const FAR = Object.fromEntries(Object.entries(FAR_ON).map(([kind, parts]) => [kind, named('far', parts)])), FILM = named('turn', TURN_ON), SLIDE = Object.keys(SLIDE_PROGRAMS).map((name) => `slide.${name}`);

const typeOf = (d) => (d?.frieze ? 'frieze' : d?.rosette ? 'rosette' : 'wallpaper');

/**
 * What the piece `d` is drawn with besides, in the chart it opens in: the light of its ink where the picture shrinks it, the chart's
 * shutter and the sheet of a sphere that turns, the far part of the pressure where the fluid has one (`far`), and the hand's programs and the
 * film's where its assignment has any.
 */
function alsoFor(d, chart, far) {
  const hold = !!holdOf(d), turn = !!turnFor(d), H = d?.kind === 'H', type = typeOf(d);
  const bent = d?.kind === 'E' ? normEuclidChart(chart, type) : 'plane', sphere = asBall(bent);
  return [
    ...((H ? d.colorSym?.mode !== 1 && !d.hasFunnel : sphere && type === 'wallpaper') ? ['mip.light'] : []),
    ...(bent !== 'plane' ? ['chart.shut'] : []), ...(sphere ? ['chart.up'] : []),
    ...(sphere && flag('fluid.riemannSheet') ? ['chart.bake', 'chart.read', 'chart.span', 'chart.sum'] : []),
    ...(hold ? ['hold.flat'] : []), ...((hold || turn) && H ? ['hold.table'] : []), ...(hold && H ? ['hold.plane'] : []),
    ...(far && FAR[d?.kind] || []), ...(turn ? FILM : []),
  ];
}

/** After so many pictures of a visit they come unasked, for whom they do (bringOwed). */
const UNASKED_AFTER = 60;
/** The passes of a shutter over one sharp picture, on each kind of piece. */
const PASSES = { E: 'flowPlaneFastP', H: 'flowFluidHP' };
const BY_HAND = ['remapP', 'syncDyeP', 'syncVelP', 'macCormackDyeP'], SHEET = ['chart.bake', 'chart.read', 'chart.span', 'chart.sum'], ONLY_OF = { displayHFastP: 'H', [shortOf('displayHFastP')]: 'H', flowFluidHP: 'H', flowPlaneFastP: 'E' };
/**
 * What the first picture of a visit is not drawn with as it stands, in the order in which it is wanted then: the shutter of its chart, and what a cut or a slider moves the piece by. Half of what a card had to
 * make before a stranger saw anything was of this kind (Mon 28 Dec 2026: 2.3 of 4.1 s on the tests' card for ∗442 on the inverted plane), and nobody moves a picture that is not there. So it comes after it, and until
 * then what moves is drawn sharp; on the hyperbolic plane by the places of a picture that stands, folded anew for each (fluid-display-hyp-uv.js). `isSemilag`: the ink is carried in one pass here, and not by MacCormack in two.
 */
const ofMotion = (use, { isSemilag }) => [
  'displayHFastP', 'flowFluidHP', 'chart.up', 'chart.shut', 'flowPlaneFastP', ...BY_HAND.slice(0, 3), ...(isSemilag ? ['macCormackDyeP'] : []), ...SHEET,
].filter((key) => !['displayHFastP', 'syncVelP'].includes(key) || !use(key));

const canHold = (d) => d?.kind === 'E' || d?.kind === 'H';     // (a piece with cusps takes an offset too since Sat 12 Dec 2026, a strip and a rosette since Sun 27 Dec)
const canHoldH = (d) => canHold(d) && d.kind === 'H';
const hasTurn = (d) => d?.kind !== 'S' && !!turnFor(d);        // (the ball's are made with its own, or asked for by its steps: ballPrograms, below)

export function installPrograms(ctx) {
  const { programs } = ctx, { isTouch } = ctx.detected;
  // (`when`: a program that only some pieces use is made at idle on those; on the others when it is first asked for)
  // Leave the unbatched, unfused and legacy shutter programs to their explicit
  // callers when their runtime flags (`fluid.batchSplat`, `fluid.fusePasses`,
  // `fluid.fastShutter`) are enabled (`cw-13`).
  const warmFallbackSplat = () => !isTouch && !flag('fluid.batchSplat');
  const warmFallbackFuse = () => !isTouch && !flag('fluid.fusePasses');
  const warmFallbackShutter = () => !isTouch && !flag('fluid.fastShutter');
  /** The programs that are begun at idle, one after another, or by whoever asks first. */
  const LAZY_WARM_LIST = [
    // (the light of the ink, for the first hyperbolic piece after a flat one: the rest of what that one is drawn with is put off and begun
    //  first (stageOnePending), and for this alone a letter waited 0.3 s and more, however long the flat piece had stood)
    { key: 'mip.light', when: (d) => d?.kind === 'E' },
    { key: 'splatVelP', when: warmFallbackSplat }, { key: 'splatDyeP', when: warmFallbackSplat },
    { key: 'clearP', when: warmFallbackFuse }, { key: 'seepDyeP', when: warmFallbackFuse },
    { key: 'displayHP', when: warmFallbackShutter },
    { key: 'syncVelP', when: canHold }, { key: 'hold.flat', when: canHold }, { key: 'hold.table', when: canHoldH }, { key: 'hold.plane', when: canHoldH },
    // (and what the first picture had no use for: bringSpared draws with them. A surface of the other kind finds its own among those that were put off)
    { key: 'curlP', when: canHold }, { key: 'bakeDisplayUvP', when: canHoldH }, { key: 'displayCachedHP', when: canHoldH },
    // (those of both kinds of piece: the first hyperbolic one after a flat one finds its own there)
    ...[...FAR.E, ...FAR.H].map((key) => ({ key, when: (d) => ctx.farOn && !!FAR[d?.kind] })),
    ...FILM.map((key) => ({ key, when: hasTurn })),
  ];
  const notNow = (entry) => !!entry.when && !entry.when(ctx.currentDomain);

  // What the card has begun and nobody has taken yet: { key, st } of the list above (or `made`: one that is at its first draws),
  // and { key, st, kind } of a first picture's (`st` null: not begun). And those that the card would not have.
  const lazyPending = [], corePending = [], lazyBegun = new Set(), refused = new Set();
  // (with asyncCompile: the batch of the first flat or hyperbolic piece, whether it failed, the batch of the other kind, by the kind,
  // the bloom's where it is alone, and whether a sphere waits for that; and the frame in which a program was begun last)
  let compiling2DJob = null, compile2DFailed = false, bloomJob = null, bloomAwaited = false, begunAt = -1;
  const compilingCoreJobs = new Map();
  // (the first draws that wait for a rest: what the programs that are there have as `moved`)
  const putOff = [];
  // (the programs of motion that the first picture did not wait for, in their order; those of them that were asked for since; and such first draws of a program that is there)
  const owed = new Set(), wanted = new Set(), owedDraws = [];
  let owedDrawsOf = '';                                    // (the kind of piece that those are for)
  // (and what it had no use for at all: another surface, print or level has. fluid-gl-first.js. `onAsking`: of those the display's whole texts, where its short ones were given. They come when a picture asks for more than those show: fluid-display-plain.js)
  const spared = new Set(), onAsking = new Set();
  // (what useOf gave for the piece and the look that were found to have all that their first picture is drawn with)
  let found = null;

  const gone = () => ctx.lost || !ctx.gl || !ctx.ready;
  const specOf = (key) => specFor(key, !ctx.multiscale, !!ctx.srgbFboCap);
  const stage = (key) => stageProgramSpec(ctx.gl, specOf(key));
  const compileBatch = (specs) => compileProgramBatch(ctx.gl, specs);
  const compile = (key) => compileBatch([specOf(key)])[0];
  const put = (key, p) => { programs[key] = isInk(key) ? bindInkBlock(ctx.gl, p) : p; };
  /** Does the short text do for `piece` as it is shown by now, and where another is up as it will be first: without the inks of its cusps? */
  const isPlainNow = (piece) => isPlainPiece(piece, piece === ctx.currentDomain && ctx.cuspsShown);
  /** Can a picture of `piece` not be drawn, as deep as it is asked for, without the display's whole text (fluid-display-plain.js)? */
  const needsWhole = (piece) => !isPlainNow(piece) || (piece.kind === 'H' && ctx.isDeepView);
  /** What the first picture of a piece is drawn with, by the look that is on (fluid-gl-first.js): asked in every frame, and told once. */
  const uses = { use: null, piece: null, curl: 0, far: false, fmt: null, whole: false };
  function useOf(piece) {
    const { curlStrength: curl, farOn: far, displayUvFmt: fmt } = ctx, whole = needsWhole(piece);
    if (!uses.use || uses.piece !== piece || uses.curl !== curl || uses.far !== far || uses.fmt !== fmt || uses.whole !== whole) Object.assign(uses, { use: firstUse(ctx, piece), piece, curl, far, fmt, whole });
    return uses.use;
  }
  /** Whether it is still to be made: it may be there from another kind of piece (the film's layer is the ball's too). */
  const lacks = (key) => !programs[key] && !refused.has(key);
  /** The program that draws `key`'s part of the pictures of `piece`: the whole one, or the short one where that is there and will do. (The one that finds the pixels' places does in any view.) */
  const drawnBy = (key, piece) => programs[key] || ((key === 'bakeDisplayUvP' ? isPlainNow(piece) : !needsWhole(piece)) && programs[shortOf(key)]) || null;
  /** Of those that the first picture did not wait for the one that is `key`'s for the piece that is up. */
  const owedFor = (key) => (owed.has(shortOf(key)) && !needsWhole(ctx.currentDomain) ? shortOf(key) : key);
  /**
   * Which of the display's programs the first picture of `piece` is given in their short text (fluid-display-plain.js); the whole ones come behind it, and are drawn with when a picture asks for more. None where the card has met the whole ones, nor in a phone's line, where what comes behind the first picture stands in those
   * after it; nor where the first picture is no plain one, or none of those that follow it will be: zoomed into, of a film, or with a window over it at once, as a figure that wears it may ask for, and Riemann's sphere has (so a flat surface has them in the plane alone).
   */
  function shortFor(piece) {
    if (!ctx.sparesFirst() || !isPlainPiece(piece) || needsWhole(piece) || turnFor(piece) || ctx.zoomToCome > RELIEF_FROM || ctx.handNear('worn')) return [];
    const view = piece.kind === 'H' ? ctx.pictureNow?.() : null;
    if (piece.kind === 'E' ? normEuclidChart(ctx.lastRenderChart, typeOf(piece)) !== 'plane' : !keepsPlaces(ctx, piece) || (view && opensWithWindow(ctx, piece, view))) return [];
    return PLAIN[piece.kind].every((key) => isMetWith(ctx, specOf(key), piece)) ? [] : PLAIN[piece.kind];
  }
  /**
   * Whether one may be begun in this frame, which is then the one that is: a running picture begins no two, and none while the card links another in
   * its line, where they would add up to one long stand, or as many beside it as leave a hand for the first draws. A frame is counted as its picture is begun: `ahead`, 1 where a step asks, whose picture is
   * still to come. `isAsked`: a picture is drawn without it for as long.
   */
  function mayBegin(ahead = 0, isAsked = false) {
    const frame = ctx.renderCount + ahead, may = frame > begunAt && !theLinks.isInLine() && !theLinks.isFull(isAsked);
    if (may) begunAt = frame;
    return may;
  }

  /**
   * May a program, by its texts, be begun before a picture needs it? On a card that links in its line a long one holds every picture meanwhile
   * (card-programs.js): there it comes with the picture that asks for it, or while a list of surfaces is open, one of which may be about to be chosen.
   */
  const mayComeAhead = ([vs, fs]) => theLinks.mayBeAhead(vs, fs) || ctx.handNear('surfaces');

  /** A program is there: what only a slider or a cut draws with it is put off. */
  const putOffOf = (spec, made) => { putOff.push(...firstDrawsOf(ctx, [spec], { ways: 'moved', running: true })(0, made)); };
  /**
   * Is the piece about to be moved under its fluid: are the scissors on, with which the sliders come? On a card that links beside its line it is enough that a hand is at their key, or at the assignment's card. (What is drawn with then alone took four first draws of 0.05 to 0.1 s after the first picture of every first visit
   * on an M4, and most visits touch none of it: Wed 30 Dec 2026. It is linked there all the same, behind all else, which holds no picture.)
   */
  const isPieceAtHand = () => ctx.handNear('sliders') || (theLinks.isBeside() && ctx.handNear('piece'));
  /** Is a hand about to need that one of BY_HAND, on such a card? (Another view may have the ink on another grid, and the program that brings it over is among them: fluid-gl-frame.js, fitGrids.) */
  const isHandNear = (key) => ctx.handNear('piece') || (key === 'remapP' && ctx.handNear('views'));
  /**
   * One of those, where the picture stands and nothing else is to be made: one in 30 pictures, so that no two stand side by side. (Only what the card made before, until the piece is at hand; and then on one that links beside its line without
   * that rest between them, for the hand is on its way to the slider. And none while a hand is at the Surface's tab: the card has one line for all the canvases, and what that figure is drawn with goes first.)
   */
  function drawPutOff() {
    const isAtHand = isPieceAtHand();
    if (!putOff.length || (ctx.renderCount % 30 && !(isAtHand && theLinks.isBeside())) || ctx.handNear('figure')) return;
    const turns = turnsOf(ctx.gl), i = isAtHand ? 0 : putOff.findIndex((one) => turns.isMet(one.key));
    if (i >= 0 && !turns.busy()) { turns.add(...putOff.splice(i, 1)); turns.busy(); }
  }

  /** Take a program the card has begun; one that does not link is null, or thrown. */
  function takeStaged(st, key, throwOnErr = false) {
    try {
      const p = finalizeStagedProgram(ctx.gl, st);
      put(key, p);
      return p;
    } catch (err) {
      cleanupStagedPrograms(ctx.gl, [st]);
      if (throwOnErr) throw err;
      return null;
    }
  }

  // ---- what the first picture did not wait for

  /** One that somebody would draw with, for the picture moves: what there is of it. It comes from now on; and what a cut or a slider needs after it, on a card that links in its line. */
  function askOwed(key) { for (const one of theLinks.isBeside() ? [key] : [key, ...BY_HAND]) wanted.add(one); return programs[key] || null; }
  /** Do they come though nobody has asked for them? What a hand alone draws with, on a card that links beside its line, once the piece is at hand. */
  const comesUnasked = (key) => (theLinks.isBeside() ? !BY_HAND.includes(key) || isPieceAtHand() || isHandNear(key) : metBefore.isReturning());
  /** Is it still to be begun, ahead of whoever needs it, on a card that links beside its line? */
  const isToBegin = (key) => ctx.hasParallelCompile && theLinks.isBeside() && !programs[key] && !lazyPending.some((it) => it.key === key);
  /** The card is given that one to link, where there is one and this frame may begin another. */
  function begin(key) { if (key && mayBegin()) lazyPending.push({ key, st: stage(key), made: null }); }
  /** Does one that the first picture had no use for come though nobody asks for it? But the display's whole texts; and what is left to draw with one of those that is there (the places of a surface with cusps on the lowest level: hasPlainUv). */
  const isForLater = (key) => !onAsking.has(key) || !!programs[key];
  /** How many of them are on their way: asked for since, to come unasked, or to be begun. (fluid-gl-figures.js: whoever measures a motion waits for them.) */
  const owedNow = () => { const kind = ctx.currentDomain?.kind; return [...owed].filter((key) => (ONLY_OF[key] ?? kind) === kind && (wanted.has(key) || comesUnasked(key) || isToBegin(key))).length + [...spared].filter((key) => wanted.has(key) || (isForLater(key) && theLinks.isBeside() && ctx.hasParallelCompile)).length; };
  /**
   * The next of them, a step in a frame. Each long one holds all pictures, at its first draw and on a card that links in its line at its link too, so a stranger has them once a picture has moved, or the scissors are on, and not under the hand
   * (finishTwoDRender): the visit of one who only looks has none of it. A card that links beside its line has them linked till then. And while a time reversal is being solved the card has that to do. False: there is none to make now.
   * Who comes back has them after a second of pictures, unasked, and so has everybody whose card links beside its line, where they cost a first draw each: after every release that changes a text the first drag of a visit had no shutter for as
   * long as it went on, and the page counted its ghosts (from the evening of Mon 28 Dec 2026 to the morning after). What a hand on the piece alone draws with comes to such a card once one is near.
   */
  function bringOwed({ args, playing }) {
    if (gone() || !(owed.size || owedDraws.length)) return false;
    const kind = ctx.currentDomain?.kind;
    if (args?.seeding || (ctx.renderCount < 90 && ctx.turnWanted?.() && !ctx.filmSettled())) return true;
    // (the sheet's as the picture stands, for its targets are made then: fluid-riemann-sheet-gl.js, refitRiemannSheets)
    const isTime = ctx.renderCount >= UNASKED_AFTER && !ctx.handNear('else'), isBeside = theLinks.isBeside(), isByHand = (key) => BY_HAND.includes(key) && (isBeside ? isHandNear(key) : ctx.handNear('sliders'));
    const own = [...owed].filter((key) => (ONLY_OF[key] ?? kind) === kind && !(playing && SHEET.includes(key))), keys = own.filter((key) => wanted.has(key) || isByHand(key) || (isTime && comesUnasked(key)));
    const next = own.find(isToBegin);
    begin(next);
    if (owedDraws.length && kind === owedDrawsOf && (keys[0] === PASSES[kind] || !owed.has(PASSES[kind]))) {
      const turns = turnsOf(ctx.gl);
      if (!turns.busy()) { turns.add(owedDraws.shift()); turns.busy(); }
      return true;
    }
    if (!keys.length) return !!next;
    const p = waitedProgram(keys[0]);
    if (p || refused.has(keys[0])) owed.delete(keys[0]);
    if (p && isBeside) putOffOf(specOf(keys[0]), p);     // (and what else a slider draws with it: drawPutOff)
    return true;
  }

  // ---- what the first picture had no use for

  /** The first draws that a program which is there still owes `piece`, or any (null): no piece before asked it for such a picture (`rare`). */
  const undrawn = (key, piece, running = false) => (programs[key]?.drawn ? firstDrawsOf(ctx, [specOf(key)], { piece, running, ways: 'rare' })(0, programs[key]) : []);
  /** One of them, a step in a frame, behind all that is owed, once a surface has been up for a second: for the next surface, print or level. They come unasked where a link holds no picture; not in a phone's line, nor in a browser that links in the page's own time (Firefox): there whoever has a use for one asks for it. False: there is none to make now. (`isAskedAlone`: nothing unasked.) */
  function bringSpared({ args }, isAskedAlone = false) {
    if (gone() || !spared.size || args?.seeding) return false;
    // (while the list of the surfaces is open the whole ones of the hyperbolic display are drawn with: the first with funnels finds them there, and does not leave the picture before standing, and one with cusps has the inks of those as soon as their solver is made. A flat one is always a plain one)
    if (ctx.handNear('surfaces')) for (const one of PLAIN.H) if (onAsking.has(one) && spared.has(one) && lacks(one)) wanted.add(one);
    const isTime = !isAskedAlone && ctx.hasParallelCompile && theLinks.isBeside() && ctx.rendersSinceDomain >= UNASKED_AFTER && !ctx.handNear('else'), key = [...spared].find((one) => (isTime && isForLater(one)) || wanted.has(one));
    // (the display's whole texts are linked by then, so that who asks waits for their first draws alone: those are the longest of all, and a picture stands for each)
    if (!key) {
      const next = isTime ? [...spared].find(isToBegin) : null;
      begin(next);
      return !!next;
    }
    const made = waitedProgram(key), left = made && !(onAsking.has(key) && key === 'displayHFastP') ? undrawn(key, null, true) : [];     // (what ∗238c alone draws with that one it waits for itself)
    if (left.length) { const turns = turnsOf(ctx.gl); if (!turns.busy()) { turns.add(left[0]); turns.busy(); } } else if (made || refused.has(key)) spared.delete(key);
    return true;
  }

  /** The Fluid has its brush at hand all the time, and none of these steps (finishTwoDRender): there what a cut or a slider needs comes once the scissors are on, one in a picture. */
  function bringByHand() {
    const key = !gone() && ctx.handNear('sliders') ? BY_HAND.find((one) => owed.has(one) || spared.has(one)) : null;
    if (key && (waitedProgram(key) || refused.has(key))) for (const list of [owed, spared]) list.delete(key);
  }

  // ---- a piece that goes over to lie about another place

  /** By these a flow and its ink go over from one piece to another: under a slider, after a cut, and where the closed figure that wears the print has the piece about a place of its own (fluid-loop-domain.js). */
  const CARRY = BY_HAND.slice(0, 3);
  let isCarryAsked = false;
  /** What of its first draws the card still owes one of them, those too that were put off for a slider. */
  const leftOf = (key) => ['into', 'moved'].flatMap((ways) => firstDrawsOf(ctx, [specOf(key)], { running: true, ways, left: true })(0, programs[key]));
  /** Is there nothing to wait for: it is there and drawn with in each of its ways, or the card will not have it? */
  const isWhole = (key) => refused.has(key) || (!!programs[key] && !leftOf(key).length);
  /**
   * Is one of them still to come? Who has a piece that can wait asks so, and from then on they come, a step in a picture (bringCarry). They are left out of a first visit until a hand has a use for them, and made as the piece went they held the
   * page for .3 s at the first press of the Surface under the Jets, on a card that links beside its line (Thu 31 Dec 2026).
   */
  const carryAwaited = () => (isCarryAsked = !gone() && ctx.asyncCompile && ctx.hasParallelCompile && !CARRY.every(isWhole));
  /** A step of it, ahead of all else that is made while a picture stands. False: nobody waits for one. */
  function bringCarry() {
    const key = isCarryAsked && !gone() ? CARRY.find((one) => !isWhole(one)) : null;
    if (!key) { isCarryAsked = false; return false; }
    const turns = turnsOf(ctx.gl);
    if (turns.busy() || !waitedProgram(key)) return true;
    const mine = nameOfTexts(...specOf(key).slice(0, 2));
    for (let i = putOff.length - 1; i >= 0; i--) if (putOff[i].key.startsWith(mine)) putOff.splice(i, 1);     // (they come now)
    for (const list of [owed, spared]) list.delete(key);
    const [next] = leftOf(key);
    if (next) { turns.add(next); turns.busy(); }
    return true;
  }

  // ---- the programs made at idle

  /** A program of the list, by its key, made now if it is not there. */
  function ensureLazy(key) {
    if (programs[key]) return programs[key];
    const at = lazyPending.findIndex((it) => it.key === key);
    if (at < 0) return (programs[key] = compile(key));
    const [{ st, made }] = lazyPending.splice(at, 1);
    if (!made) return takeStaged(st, key, true);
    put(key, made);
    return made;
  }

  /**
   * The same for one that a picture can wait for: null until the card has linked it and has drawn with it once in each of its ways
   * (first-draw.js), so that no frame waits for either; and null where the card will not have it. One is begun in a frame. (A card
   * that does not say when a program is linked makes one in a frame, and no more. Without asyncCompile it is made at once.) `ahead`: as mayBegin has it.
   */
  function waitedProgram(key, ahead = 0) {
    if (programs[key] || refused.has(key) || gone()) return programs[key] || null;
    const turns = ctx.asyncCompile ? turnsOf(ctx.gl) : null;
    if (turns?.busy()) return null;
    let it = lazyPending.find((x) => x.key === key);
    if (it?.made) return ensureLazy(key);
    try {
      if (!turns) return ensureLazy(key);
      if (!it) {
        if (!mayBegin(ahead, true)) return null;
        lazyPending.push(it = { key, st: stage(key), made: null });
        if (ctx.hasParallelCompile) return null;
      }
      if (ctx.hasParallelCompile && !isLinked(ctx.gl, it.st)) return null;
      it.made = finalizeStagedProgram(ctx.gl, it.st);
    } catch {
      refused.add(key);
      if (it) { cleanupStagedPrograms(ctx.gl, [it.st]); lazyPending.splice(lazyPending.indexOf(it), 1); }
      return null;
    }
    firstDrawsOf(ctx, [specOf(key)], { piece: ctx.currentDomain, running: true })(0, it.made).forEach(turns.add);
    turns.busy();
    return null;
  }

  /**
   * What the flat piece is drawn with in its other views, and is not there: while a hand is at their list, or it is open. Until Sun 27 Dec 2026 the first press
   * of Riemann's sphere out of the running Jets had seven programs begun, and the pictures after it stood for 1.1 s in all.
   */
  function forViews() {
    const d = ctx.currentDomain;
    if (d?.kind !== 'E' || !ctx.handNear('views')) return [];
    return [...new Set(euclidChartsFor(typeOf(d)).flatMap((chart) => alsoFor(d, chart, false)))].filter((key) => lacks(key) && mayComeAhead(specOf(key)));
  }

  /** One that a step waits for, null while it is being made. One that the card will not have is thrown: who asks then knows that there is nothing to wait for. */
  function orRefused(key) {
    const p = waitedProgram(key, 1);
    if (!p && refused.has(key)) throw new Error(`the card has refused ${key}`);
    return p;
  }

  /** Whether one of those that show a slider at every picture (fluid-slide-gl.js) is still to come, once the scissors are on: then the sliders are there to be pulled. */
  const slidesAwaited = () => !gone() && ctx.currentDomain?.kind === 'H' && ctx.handNear('sliders') && SLIDE.some(lacks);
  /** A step of making them, before all else that is made at idle, and on any card. False: none is to be made. */
  function bringSlides() {
    if (!slidesAwaited()) return false;
    waitedProgram(SLIDE.find(lacks));
    return true;
  }

  /**
   * One step of making them, for an idle moment: the card is given one to link, and is asked nothing. Not in the page where the card
   * does not say when a program is linked: there the picture would stand until it is.
   */
  function warmLazyProgramsStep() {
    if (gone()) return;
    if (bringSlides()) return;
    if (ctx.hasParallelCompile) {
      // (one is begun in a step, and not all of them at once: where the surface had just been changed under Play, a frame
      //  had ten to begin. One that failed is not begun again)
      const near = forViews(), isNew = (key) => !lazyBegun.has(key) && !programs[key] && !lazyPending.some((it) => it.key === key) && mayComeAhead(specOf(key));
      const next = near.find(isNew) ?? LAZY_WARM_LIST.find((entry) => isNew(entry.key) && !notNow(entry))?.key;
      if (next) { if (mayBegin()) { lazyBegun.add(next); lazyPending.push({ key: next, st: stage(next), made: null }); } }
      else if (near.length) waitedProgram(near[0]);      // (they are linked, and drawn with one after another)
      else drawPutOff();
      return;
    }
    if (ctx.asyncCompile) { drawPutOff(); return; }
    const next = LAZY_WARM_LIST.find((entry) => !programs[entry.key] && !notNow(entry));
    if (next) {
      try {
        programs[next.key] = compile(next.key);
      } catch {
        // ignore on minimal mocks
      }
      return;
    }
    if (inkTilesOn() && !ctx.inkFailed && !(programs.inkHP && programs.inkEP)) ensureInkP(programs.inkHP ? 'E' : 'H');
  }

  // ---- the programs of a first picture that were put off

  /** Take one that was put off, begun or not; null where it was not. */
  function finalizeCoreKey(key) {
    const at = corePending.findIndex((it) => it.key === key);
    if (at < 0) return null;
    return takeStaged(corePending.splice(at, 1)[0].st || stage(key), key, true);
  }

  /** Have the card start on what was put off: all of it, or only what a piece of that kind is drawn with. */
  function stageCorePending(kind = null) {
    let n = 0;
    for (const it of corePending) if (!it.st && (!kind || it.kind === kind)) { it.st = stage(it.key); n++; }
    return n;
  }

  /**
   * The same, one program a frame, for a picture that moves from its first frame on: of those that may come ahead. They are begun
   * and no more: to take them, and to draw with them for the first time, waits for a piece of their kind (ensureKindProgramsAsync). Until
   * Wed 23 Dec 2026 a flat picture stood for that, 0.8 to 1.2 s in all on a card that had not seen them.
   */
  function stageOnePending() {
    if (gone() || !ctx.hasParallelCompile) return false;
    const it = corePending.find((x) => !x.st && mayComeAhead(specOf(x.key)));
    if (it && mayBegin()) it.st = stage(it.key);
    return !!it;
  }

  // ---- those with a way of their own

  // The ink of a step (fluid-gl-ink.js): a program for the hyperbolic plane and one for the plane. A card that will
  // not have them keeps the passes over the whole picture, whose program is then made when it is first asked for.
  function ensureInkP(kind) {
    const key = kind === 'E' ? 'inkEP' : 'inkHP';
    if (ctx.inkFailed) return null;
    if (programs[key]) return programs[key];
    try {
      if (!finalizeCoreKey(key)) put(key, compile(key));
      return programs[key];
    } catch {
      ctx.inkFailed = true;
      return null;
    }
  }

  /** The program of a shutter's pass; null where the card will not have it, and the frame is then exposed in one pass. */
  function ensureFlowP(key) {
    if (programs[key] || refused.has(key) || gone()) return programs[key] || null;
    if (owed.has(key)) return askOwed(key);
    try {
      return finalizeCoreKey(key) || ensureLazy(key);
    } catch {
      refused.add(key);
      return null;
    }
  }

  // ---- the first flat or hyperbolic piece

  /** The programs of a first picture, split: those that a piece of that kind waits for, and the other geometry's, which are put off. */
  function coreFor(kindHint) {
    const off = kindHint === 'E' ? 'H' : 'E', now = [], later = [];
    for (const [key, of] of coreList()) (of === off ? later : now).push({ key, st: null, kind: of });
    return { now, later };
  }

  // (src/plan-fluid.js, `lowExtras` and `lowSparks`: the flag is read before the classes, as reading it does nothing)
  const lowIn = () => ({ devGl: ctx.devGl, perfGovernor: flag('perf.governor') });
  function wantsBloom() {
    const skipLowExtras = fluidPlan.lowExtras(ctx.dev, lowIn());
    return flag('fluid.bloom') && !skipLowExtras;
  }

  /** The programs of a first picture, made now. */
  function make2DPrograms(kindHint) {
    if (!ctx.hasParallelCompile) {
      const core = coreList().filter(([key]) => !canSpare(key)), compiled = compileBatch(core.map(([key]) => specOf(key)));
      for (let i = 0; i < compiled.length; i++) put(core[i][0], compiled[i]);
      if (inkTilesOn()) ensureInkP(kindHint);
      return;
    }
    const { now, later } = coreFor(kindHint), staged = stageProgramSpecs(ctx.gl, now.map((it) => specOf(it.key)));
    try {
      for (let i = 0; i < staged.length; i++) {
        const { key } = now[i];
        if (!canSpare(key)) put(key, finalizeStagedProgram(ctx.gl, staged[i]));
        else if (!takeStaged(staged[i], key)) spare(key);
      }
    } catch (err) {
      cleanupStagedPrograms(ctx.gl, staged);
      throw err;
    }
    corePending.push(...later);
    if (wantsBloom()) ctx.ensureBloomPass();
  }

  /** The grids and the sparks' pictures. (The shutter's are made in the first frames, which know the picture's size: finishTwoDRender.) */
  function finish2D(skipSparks) {
    ctx.makeGrids();
    if (!skipSparks) ctx.sparks.initFbos(ctx.texSide(ctx.DYE_RES), ctx.dyeFmt, ctx.starsSide(ctx.DYE_RES));
    ctx.resources2DReady = true;
  }

  // Lazily compile active 2D (H/E) shaders in ONE parallel batch and allocate 2D FBOs only when entering H or E.
  // Opening a spherical orbifold in Fluid/Jets skips all 29 H/E shaders & 13 2D FBOs completely!
  function ensure2DResources(kindHint = ctx.currentDomain ? ctx.currentDomain.kind : 'H', piece = ctx.currentDomain) {
    if (ctx.resources2DReady) return true;
    if (gone()) return false;
    if (ctx.asyncCompile) { begin2DAsync(kindHint, piece); return false; }
    make2DPrograms(kindHint);
    const skipSparks = fluidPlan.lowSparks(ctx.dev, lowIn());
    if (!skipSparks) ctx.sparks.initPrograms(ctx.rgba32fNearestCap, compileBatch);
    finish2D(skipSparks);
    return true;
  }

  // ---- the same in the background (asyncCompile): the page goes on, and is told when the picture can be drawn
  //
  // The batch is done when each of its programs has been drawn with, in every way that the picture and a hand on it draw with it
  // (fluid-gl-warm.js), and the card is through with that. Until then nothing of it is shown: the old picture stands, or the
  // first is not there yet, and the page is alive.

  function beginBatch(kind, specs, { items = specs, piece = null, running = false, ...told }) {
    return shaderCompile.compileBatchAsync(ctx.gl, items, {
      label: kind === 'E' ? 'Compiling flat fluid shaders' : 'Compiling fluid shaders',
      priority: 3,
      patient: running,
      allowItemError: true,
      isCancelled: gone,
      firstDraws: firstDrawsOf(ctx, specs, { piece, running }),
      ...told,
    });
  }

  /** One that the card would not have. Without its ink's program a step lays its ink by the passes (ensureInkP). */
  function spare(key) {
    if (isInk(key)) ctx.inkFailed = true; else refused.add(key);
  }
  /** What a batch gave, each under its key. false where one is missing that no picture can be drawn without. */
  function takeCompiled(keys, compiled) {
    if (keys.some((key, i) => !compiled[i] && !canSpare(key))) return false;
    keys.forEach((key, i) => { if (compiled[i]) { put(key, compiled[i]); putOffOf(specOf(key), compiled[i]); } else spare(key); });
    return true;
  }

  function begin2DAsync(kindHint, piece) {
    if (compiling2DJob || compile2DFailed) return;
    // (what the first picture has no use for is left out where a link holds no other picture. In a phone's line it would hold those that come after the first, and what stands in the line behind it would come under them too: with the sparks left out, for a trial, the Fluid of ∗642 was there after 1.7 s
    //  for 2.8 on the tests' card, and lost 99 pictures for 27. There only the swirl that the Jets never ask for is left out. And a browser that does not say when a program is linked links it in the page's own time: it has all of them with the first picture, as it had)
    const itsUse = useOf(piece), use = (key) => itsUse(key) || !(key === 'displayHFastP' || ctx.sparesFirst() || (ctx.hasParallelCompile && key === 'curlP'));
    const brief = shortFor(piece), told = (key) => (brief.includes(key) ? shortOf(key) : key);
    const { now, later } = coreFor(kindHint), all = [...now.map((it) => told(it.key)), ...alsoFor(piece, ctx.lastRenderChart, ctx.farOn).filter(lacks)];
    // (what this card has met takes next to nothing, and comes with the others; and one that is known to link beside its line is quick at all but the sheet's, and what a slider needs waits until one is near)
    const isNew = (key, ways) => !isMetWith(ctx, specOf(key), piece, ways);
    // (and where a figure is in sight that may ask for a finer grid of the ink than the pane, the first picture goes over to it: it made the program for that itself where this one was late, and the page stood for it)
    const isLate = (key) => SHEET.includes(key) || !theLinks.isBeside() || (BY_HAND.includes(key) && !ctx.handNear('sliders') && !(key === 'remapP' && ctx.handNear('worn')));
    const late = ofMotion(use, { isSemilag: ctx.readKnob('fluid.dyeAdvect') === 'semilag' }).map(told).filter((key) => all.includes(key) && isLate(key) && isNew(key));
    // (nor does it wait for what it is not drawn with as it stands either. The hand's come as its steps ask for them, before it pulls: fluid-hold-gl.js)
    const spare = all.filter((key) => key !== 'displayHFastP' && !late.includes(key) && !use(key) && isNew(key)), keys = all.filter((key) => !late.includes(key) && !spare.includes(key));
    const display = told(kindHint === 'E' ? 'displayEP' : 'displayHFastP'), movesLater = keys.includes(display) && !theLinks.isBeside() && isNew(display, 'moving');
    const skipSparks = fluidPlan.lowSparks(ctx.dev, lowIn());
    const sparks = (!skipSparks && ctx.rgba32fNearestCap) ? ctx.sparks.getProgramSpecs() : [], bloom = wantsBloom() && !ctx.bloomPass && !bloomJob ? BLOOM_PROGRAMS : [];
    const specs = [...keys.map((key) => specOf(key)), ...sparks, ...bloom], all1 = firstDrawsOf(ctx, specs, { piece }), still = firstDrawsOf(ctx, specs, { piece, ways: 'atRest' });
    compiling2DJob = beginBatch(kindHint, specs, {
      firstDraws: (idx, made) => (movesLater && keys[idx] === display ? still : all1)(idx, made),
      onDone(compiled) {
        compiling2DJob = null;
        if (gone()) return;
        if (!takeCompiled(keys, compiled)) { compile2DFailed = true; if (ctx.onShadersReady) ctx.onShadersReady(); return; }   // (nobody is at them any more: the page lets go of the picture that stands meanwhile)
        corePending.push(...later);
        for (const key of late) owed.add(key);
        if (movesLater) { owedDraws.push(...firstDrawsOf(ctx, [specOf(display)], { ways: 'moving', running: true })(0, programs[display])); owedDrawsOf = kindHint; }
        // (the places of a piece with cusps are of another kind than all others': the next surface has a use for those, and its own lowest level)
        for (const key of [...spare.filter((one) => !one.startsWith('hold.')), ...(piece?.cusps?.length && use('bakeDisplayUvP') ? ['bakeDisplayUvP'] : []), ...brief]) spared.add(key);
        for (const key of brief) onAsking.add(key);
        if (sparks.length) ctx.sparks.applyCompiledPrograms(compiled.slice(keys.length, keys.length + sparks.length));
        if (bloom.length) ctx.giveBloom(compiled.slice(-bloom.length));
        finish2D(skipSparks);
        ctx.setPendingDomain();
        if (ctx.onShadersReady) ctx.onShadersReady();
      },
      onError() { compiling2DJob = null; compile2DFailed = true; if (ctx.onShadersReady) ctx.onShadersReady(); },
      onCancel() { compiling2DJob = null; },
    });
    awaitCusps(piece);
  }

  /** The programs of the kind of piece that did not come first: whether they are there; they are begun if not. */
  function ensureKindProgramsAsync(kind, piece = ctx.currentDomain) {
    if (!ctx.asyncCompile) return true;
    if (gone() || !ctx.resources2DReady) return false;
    if (kind !== 'H' && kind !== 'E') return true;
    if (compilingCoreJobs.has(kind)) return false;
    const needed = corePending.filter((it) => it.kind === kind), use = useOf(piece), isKnown = found === use, left = [];
    // (is this one with funnels or inks over its walls after a plain one, or a view too deep for the display's short text? Then all three of the whole ones are waited for, and nothing else that would come under it: not the solver of its cusps, whose twenty links the three would stand behind. The picture
    //  before stands until they are there, for a second on a busy M4. One with cusps alone is there at once, for as long as their solver is made it is drawn without their inks: isPlainNow)
    const isWhole = !isKnown && !needed.length && onAsking.size > 0 && needsWhole(piece);
    if (!isKnown) {
      // (what no first picture before had a use for, and this one has: a surface that keeps its places after ∗238c, and that one itself, which is drawn by the program of a picture that moves as it stands too, straight into the picture that is shown.
      //  The swirl of the Fluid after the Jets is not waited for: fluid-gl-step.js, solveFlow)
      for (const key of PLAIN[kind]) if ((owed.has(key) || spared.has(key)) && lacks(key) && (use(key) || (isWhole && key === 'displayHFastP')) && !drawnBy(key, piece)) needed.push(lazyPending.find((it) => it.key === key) || { key, st: null });
      if (use('displayHFastP')) left.push(...undrawn('displayHFastP', piece));
    }
    if (needed.length === 0) {
      if (left.length) compilingCoreJobs.set(kind, drawnFirst(left, () => { compilingCoreJobs.delete(kind); ctx.setPendingDomain(); if (ctx.onShadersReady) ctx.onShadersReady(); }));
      else found = use;
      return !left.length;
    }
    // (the far part's only where a film waits for it. Else the steps ask for it, one program in a frame: with these the change of surface under Play
    //  began four or five in its own, where two is the most that a running picture may)
    if (!isWhole) for (const key of alsoFor(piece, ctx.lastRenderChart, ctx.farOn && !!turnFor(piece))) if (lacks(key) && use(key)) needed.push(lazyPending.find((it) => it.key === key) || { key, st: null });
    for (const list of [corePending, lazyPending]) for (const it of needed) if (list.includes(it)) list.splice(list.indexOf(it), 1);
    const keys = needed.map((it) => it.key), specs = keys.map((key) => specOf(key)), ended = () => { compilingCoreJobs.delete(kind); }, own = firstDrawsOf(ctx, specs, { piece });
    compilingCoreJobs.set(kind, beginBatch(kind, specs, {
      items: needed.map((it, i) => (it.st ? { st: it.st } : specs[i])),
      firstDraws: (idx, made) => [...own(idx, made), ...(idx ? [] : left)],
      onDone(compiled) {
        ended();
        if (gone()) return;
        takeCompiled(keys, compiled);
        ctx.setPendingDomain();
        if (ctx.onShadersReady) ctx.onShadersReady();
      },
      onError: ended,
      onCancel: ended,
    }));
    if (!isWhole) awaitCusps(piece);
    return false;
  }

  /** First draws by themselves, of programs that are there, while a picture waits for them; then done(). Gives what cancels it. */
  function drawnFirst(draws, done) {
    const turns = turnsOf(ctx.gl), task = shaderCompile.beginTask('Compiling fluid shaders', draws.length, { quiet: true });
    let isOver = false;
    const look = () => {
      if (isOver) return;
      if (gone()) { isOver = true; task.cancel(); return; }
      if (turns.busy()) { setTimeout(look, turns.isHeld() ? 50 : 4); return; }
      isOver = true;
      done();
      task.finish();
    };
    draws.forEach(turns.add);
    setTimeout(look, 0);
    return { cancel() { isOver = true; task.cancel(); } };
  }

  /** The bloom's programs in a batch of their own: where they are first asked for in a picture that runs, or before a sphere is shown, which has none of the engine's others. */
  function beginBloom(running = true) {
    if (bloomJob || compiling2DJob || gone()) return;
    const ended = (made) => {
      bloomJob = null;
      if (!gone()) ctx.giveBloom(made);
      if (running) return;
      bloomAwaited = false;
      if (ctx.onShadersReady) ctx.onShadersReady();
    };
    bloomAwaited = !running;
    bloomJob = beginBatch('', BLOOM_PROGRAMS, { running, onDone: ended, onError: () => ended([null]), onCancel() { bloomJob = null; bloomAwaited = false; } });
  }
  /** Before the first sphere is shown: it waits for these as for its own (isKindShadersReady). */
  function beginSphereBloom() { if (!ctx.bloomPass && wantsBloom()) beginBloom(false); }

  /** The cusps' solver of a piece that is waited for in any case, begun with the piece's own programs: the picture waits for both. */
  function awaitCusps(piece) {
    if (ctx.cuspGL || !piece?.cusps?.length) return;
    ctx.cuspsAwaited = true;
    if (!ctx.ensureCuspGL()) ctx.cuspsAwaited = false;
  }
  /**
   * The first draws of the cusps' programs (`specs`). Where a picture runs already without them they come one at a time, and with them
   * that of the places kept for a picture that stands, which on such a piece have the cusps' beside them.
   */
  function cuspFirstDraws(specs) {
    const running = !ctx.cuspsAwaited, own = firstDrawsOf(ctx, specs, { running }), uv = programs.bakeDisplayUvP;
    const kept = running && uv ? firstDrawsOf(ctx, [specOf('bakeDisplayUvP')], { piece: ctx.currentDomain, running })(0, uv) : [];
    return (idx, made) => { putOffOf(specs[idx], made); return idx ? own(idx, made) : [...own(idx, made), ...kept]; };
  }

  // ---- how it stands, and letting go

  const unready = (solver) => solver && typeof solver.isReady === 'function' && !solver.isReady();
  // (one whose programs the card would not have is not at them any more, and never ready)
  const making = (solver) => unready(solver) && solver.isMaking?.() !== false;
  const isCompilingNow = () => Boolean(compiling2DJob || compilingCoreJobs.size > 0 || bloomAwaited || making(ctx.sphereGL) || making(ctx.cuspGL));
  const isKindShadersReady = (kind = ctx.currentDomain ? ctx.currentDomain.kind : null) => {
    if (!ctx.ready || ctx.lost) return false;
    if (!ctx.asyncCompile) return true;
    if (!kind) return !compiling2DJob;
    if (kind === 'S') return Boolean(ctx.sphereGL && !unready(ctx.sphereGL) && !bloomAwaited);
    // (a piece may wait for first draws alone, of programs that are there: drawnFirst. It is not laid out yet, and a step taken meanwhile is one of its own on the walls and the grids of the piece before: the far part of ∗238c's pressure had its places from those of ∗642, and kept them for as long as that
    //  surface was up, its Jets half as bright and without a curl in them. Found Wed 30 Dec 2026, before it went out)
    if (!ctx.resources2DReady || compilingCoreJobs.has(kind)) return false;
    if (kind === 'H') return Boolean((programs.flowFluidHP || owed.has('flowFluidHP')) && ['displayHFastP', 'bakeDisplayUvP', 'displayCachedHP'].every(isThere) && !(ctx.cuspsAwaited && ctx.currentDomain?.cusps?.length));
    if (kind === 'E') return isThere('displayEP');
    return true;
  };
  /** Is it there, or has the piece that is up no use for it in its first picture? */
  const isThere = (key) => !!drawnBy(key, ctx.currentDomain) || ((owed.has(key) || spared.has(key)) && !useOf(ctx.currentDomain)(key));

  /** Leave what the card has begun and nobody has taken. */
  function clearPendingPrograms() {
    for (const job of [compiling2DJob, bloomJob, ...compilingCoreJobs.values()]) if (job) job.cancel();
    compiling2DJob = bloomJob = found = null;
    bloomAwaited = ctx.cuspsAwaited = false;
    compilingCoreJobs.clear();
    for (const list of [lazyPending, corePending]) {
      cleanupStagedPrograms(ctx.gl, list.map((it) => it.st));
      list.length = 0;
    }
    lazyBegun.clear();
    putOff.length = owedDraws.length = 0;
    owed.clear(); wanted.clear(); spared.clear(); onAsking.clear();
    forgetTurns(ctx.gl);
  }

  /** The engine goes over from one scale to two, or back (fluid-gl.js, setTuning): what it was made with for the one goes, where the other has another text for it, and is made anew. (What the card is at just then stays as it was begun. Only who tries the engine out does that: the page has one scale.
   *  In the page all that the picture at hand is drawn with is begun at once. The display is of it, and no frame comes without it: as nobody had asked, on Mon 28 Dec 2026, the fluid stood from there on.) */
  function dropScaled() {
    const core = new Map(coreList()), kind = ctx.currentDomain?.kind;
    for (const key of Object.keys(SPECS)) {
      if (!programs[key] || specFor(key, true, false)[1] === specFor(key, false, false)[1]) continue;
      deletePrograms(ctx.gl, [programs[key]]);
      programs[key] = null;
      if (core.has(key)) corePending.push({ key, st: null, kind: core.get(key) || kind });
    }
    // (the display's short texts go too, and are not made again: its whole ones are owed from here on)
    for (const key of onAsking) if (spared.delete(key)) owed.add(key);
    onAsking.clear();
    found = null;
    ensureKindProgramsAsync(kind);
  }

  /** Another card's context: none of the programs is made yet. */
  function forgetPrograms() {
    for (const key of Object.keys(SPECS)) programs[key] = null;
    ctx.inkGL = null;
    ctx.inkFailed = false;
    compile2DFailed = false;
    refused.clear();
  }

  Object.assign(ctx, {
    ensureRemapP: () => programs.remapP || finalizeCoreKey('remapP') || ensureLazy('remapP'),
    ensureSplatVelP: () => ensureLazy('splatVelP'),
    ensureSplatDyeP: () => ensureLazy('splatDyeP'),
    ensureSyncDyeP: () => ensureLazy('syncDyeP'),
    ensureClearP: () => ensureLazy('clearP'),
    ensureSeepDyeP: () => ensureLazy('seepDyeP'),
    ensureDisplayHP: () => ensureLazy('displayHP'),
    /** Any other of the list that a picture can wait for: the chart's (fluid-display-flat.js), the light's (fluid-display-mip.js). */
    lateProgram: (key) => (owed.has(key) ? askOwed(key) : waitedProgram(key)),
    /** Whether it is one that the first picture did not wait for, and is not there yet. */
    isOwed: (key) => owed.has(owedFor(key)) && !drawnBy(key, ctx.currentDomain),
    bringOwed, bringSpared, bringByHand, askOwed: (key) => askOwed(owedFor(key)), owedNow,
    /** The display's program `key` by its short text (fluid-display-plain.js), or null; and whether a kind of surface has one for a picture that stands. */
    shortProgram: (key) => programs[shortOf(key)],
    isShort: (kind) => !!programs[shortOf(kind === 'E' ? 'displayEP' : 'displayCachedHP')],
    /** Is the display's whole text there, by which a picture shows more than a plain one? It is asked for here, and comes once no hand is on the picture (bringSpared): each of its first draws holds one for as long as ten. (The places of the pixels need none but for the cusps' beside them, `places`: PLAIN_PROGRAMS.) */
    hasWhole(kind, places = false) {
      const left = PLAIN[kind].filter((key) => (places || key !== 'bakeDisplayUvP') && !programs[key]);
      for (const key of left) if (spared.has(key) || owed.has(key)) wanted.add(key);
      // (but it is linked from here on, under the hand too, for beside the card's line that holds no picture. In a visit's first second it had not been begun yet: a zoom that went on past 16 times, where no picture is without it, stood there for its link as well, 0.4 s with the hand on it)
      begin(left.find((key) => wanted.has(key) && lacks(key) && isToBegin(key)));
      // (a print that stands is drawn on until it is: fluid-loop.js, isWholeAsked)
      ctx.isWholeAsked = left.some((key) => !refused.has(key));
      return !left.length;
    },
    /** Is what a first picture has no use for left out of it on this card (begin2DAsync)? */
    sparesFirst: () => ctx.hasParallelCompile && theLinks.worksBeside(),
    /** Whether the places of a sharp picture can go into a picture that has them alone: where a piece with cusps came first that kind comes behind its picture (undrawn). */
    hasPlainUv() { if (isPlainNow(ctx.currentDomain) && programs[shortOf('bakeDisplayUvP')]) return true; const { drawn } = programs.bakeDisplayUvP || {}; if (!drawn || drawn.has('uv')) return true; spared.add('bakeDisplayUvP'); return false; },
    /**
     * The display of a kind of plane that takes several moments in its one pass, for a step that no other program exposes. `by`: the one that has such a step as a rule.
     * null while either is on its way: the step is then drawn sharp.
     */
    momentsProgram: (kind, by) => (by && lacks(by) ? null : waitedProgram('moments.' + kind)),
    /** A program of the hand, for its step (fluid-hold-gl.js). */
    holdProgram: (name) => waitedProgram('hold.' + name, 1),
    /** And the one that gives the flow the piece's own symmetries again, which each pull of the hand is followed by (fluid-gl-film.js, holdStep). */
    waitedSyncVelP: () => waitedProgram('syncVelP', 1),
    /** One of the pressure's far part (fluid-gl-far.js), and one of the film run backwards (fluid-turn-gl.js), whose table on a hyperbolic piece is the hand's: both for a step too. */
    farProgram: (name) => orRefused('far.' + name),
    turnProgram: (name) => orRefused(name === 'table' ? 'hold.table' : 'turn.' + name),
    /** One by which the pictures of a piece go over to the shape that a slider gives it (fluid-slide-gl.js), or null while it is being made. */
    slideProgram: (name) => waitedProgram('slide.' + name, 1),
    /** (Whether one is still to come the loop asks too: a print that sleeps draws no picture, and none would ever be made there before the slider is pulled.) */
    slidesAwaited, bringSlides, carryAwaited, bringCarry,
    /** Those of the far part on a ball, and of the film where it opens with a time reversal, for the ball's own first batch (fluid-sphere-gl.js): each with its first draws, and what takes it. */
    ballPrograms(d, flowW, inkW) {
      const keys = [...(ctx.farOn ? named('far', farOnBall(flowW)) : []), ...(turnFor(d) ? named('turn', turnOnBall(flowW, inkW)) : [])].filter(lacks);
      return keys.map((key) => {
        const spec = specOf(key), draws = firstDrawsOf(ctx, [spec]);
        return { spec, draws: (made) => draws(0, made), take(p) { if (p) put(key, p); else spare(key); } };
      });
    },
    ensureInkP, ensureFlowFluidHP: () => ensureFlowP('flowFluidHP'), ensureFlowPlaneFastP: () => ensureFlowP('flowPlaneFastP'),
    ensure2DResources, ensureKindProgramsAsync, beginBloom, beginSphereBloom, cuspFirstDraws, stageCorePending, stageOnePending, warmLazyProgramsStep, mayBegin,
    isCompilingNow, isKindShadersReady, clearPendingPrograms, forgetPrograms, dropScaled, mayComeAhead,
  });
  // (how the step and the display ask for a program: by its name on the record. One that was put off is taken when it is
  // asked for, and `peek…` tells whether it is there without that)
  const takenOrPutOff = (key) => programs[key] || finalizeCoreKey(key) || (owed.has(key) || spared.has(key) ? ensureLazy(key) : null);
  Object.defineProperties(ctx, Object.getOwnPropertyDescriptors({
    get bakeFoldP() { return programs.bakeFoldP; }, get batchSplatVelP() { return programs.batchSplatVelP; },
    get batchSplatDyeP() { return programs.batchSplatDyeP || (programs.batchSplatDyeP = compile('batchSplatDyeP')); },
    // (the swirl's is null until it is there: a step can do without. It is begun behind the first picture of a print that has one, for in a phone's line its link held that)
    get syncVelP() { return takenOrPutOff('syncVelP'); }, get curlP() { return programs.curlP || (ctx.rendersSinceDomain > 0 ? waitedProgram('curlP', 1) : null); }, get vorticityP() { return programs.vorticityP; },
    get divP() { return programs.divP; }, get pressureP() { return programs.pressureP; }, get gradSubP() { return programs.gradSubP; },
    get advectVelP() { return programs.advectVelP; }, get advectDyeP() { return programs.advectDyeP; }, get macCormackDyeP() { return takenOrPutOff('macCormackDyeP'); },
    get displayHFastP() { return takenOrPutOff('displayHFastP'); },
    get bakeDisplayUvP() { return takenOrPutOff('bakeDisplayUvP'); },
    get displayCachedHP() { return takenOrPutOff('displayCachedHP'); },
    get displayEP() { return takenOrPutOff('displayEP'); },
    get flowFluidHP() { return takenOrPutOff('flowFluidHP'); },
    get flowPlaneFastP() { return programs.flowPlaneFastP; },
    get peekBakeDisplayUvP() { return drawnBy('bakeDisplayUvP', ctx.currentDomain); },
    get peekDisplayCachedHP() { return drawnBy('displayCachedHP', ctx.currentDomain); },
    get peekFlowFluidHP() { return programs.flowFluidHP; },
    get ink() { return ctx.inkGL || (ctx.inkGL = createFluidInk(ctx.gl)); },
  }));
}
