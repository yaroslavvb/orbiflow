// plan-pane.js — the plan of the pane's picture: which of its painters draws a frame, in what order they are tried,
// what stands when none of them can, and what #c2 keeps over the one that drew. src/disc.js (D.draw) carries it out;
// the painters are rows of one registry (src/pane-painters.js), and this module names them (ROWS).
//
// Until the painters' lane P2 (docs/reports/refactor/design/spec-painters.md, section 2) these were conditions inside
// D.draw's four worlds, between the painters' bodies. His words of Sun 13 Dec 2026: "The 706 places to decide how to
// draw frame is too much. It needs to be centralized". Each condition is here as it stood at BASE, word for word; the
// move changed no frame (test/plan-pane.test.js sets each against the old lines, cut from git at BASE).
//
// This file imports nothing but the plan of the Pattern pane, and touches no canvas, no GL, no DOM and no clock.

/** The commit whose lines of src/disc.js the plan is cut from: the painters' lane P2 branched from it. */
export const BASE = '8ac5eda9';

// (the two ways a stage's questions are answered: D.draw's, each asked of the pane when the steps come to it; a test's,
// every answer in hand; src/plan-pattern.js says how)
export { ask, settle } from './plan-pattern.js';

const done = Object.freeze;

/**
 * The pane's painters, by name: `path` is the word D.renderPath() answers and the telemetry keeps when the row drew,
 * `layer` where it draws ('c2', the pane's own 2D canvas; 'gl', chain-gl's canvas).
 *   bad         a bad orbifold's diagram                       sphere-2d   the sphere's charts, painted in 2D
 *   2d          the plane's picture on #c2                     flat-2d     a flat surface in a chart other than the plane
 *   pool        the 2D shutter's picture, shown as it is when the shutter could not take it
 *   sphere-gl   the sphere in GL (chain-gl's renderSphere)     folding     the folding pass (domain-gl.js)
 *   strands-gl  chain-gl's strands, weaves and commas          mesh        a print's own mesh through chain-gl's shutter
 *   2d-blur     a picture painted in 2D, through chain-gl's shutter
 *   reproject   the last picture moved (chain-gl's reproject)
 */
export const ROWS = done({
  bad: done({ name: 'bad', path: '2d', layer: 'c2' }),
  'sphere-2d': done({ name: 'sphere-2d', path: '2d', layer: 'c2' }),
  '2d': done({ name: '2d', path: '2d', layer: 'c2' }),
  'flat-2d': done({ name: 'flat-2d', path: '2d', layer: 'c2' }),
  pool: done({ name: 'pool', path: '2d', layer: 'c2' }),
  'sphere-gl': done({ name: 'sphere-gl', path: 'sphere-gl', layer: 'gl' }),
  folding: done({ name: 'folding', path: 'domain-gl', layer: 'gl' }),
  'strands-gl': done({ name: 'strands-gl', path: 'chain-gl', layer: 'gl' }),
  mesh: done({ name: 'mesh', path: '2d-blur', layer: 'gl' }),
  '2d-blur': done({ name: '2d-blur', path: '2d-blur', layer: 'gl' }),
  reproject: done({ name: 'reproject', path: 'reproj', layer: 'gl' }),
});

const NONE = done([]);
const SPHERE_GL = done(['sphere-gl']);

/**
 * Which world draws a frame, and, for the bad orbifold and the sphere, the rows its walk asks in turn (`tries`: the
 * first that draws ends it) and the row that draws when none of them could (`last`); `under` is the row of a print
 * that paints under the pane, none yet. The two planes' rows are planned once D.draw has shown their scene: here they
 * have their world alone (tries and last null).
 * Facts (v): kind ('H', 'E', 'S', 'B'); euclidChart (D's); isFluid (a fluid's canvas is under the pane);
 * sphereCanonScene (the sphere's scene for chain-gl is in hand); chainReady (chain-gl is there and ready);
 * rendersSphere (chain-gl draws spheres).
 */
export function planPane(v) {
  // ---- Thurston bad orbifolds ('B'): lifted-cover holonomy obstruction diagram (src/disc.js:565 at BASE)
  if (v.kind === 'B') return done({ world: 'bad', tries: NONE, last: 'bad', under: null });
  // ---- Spherical orbifolds ('S'): 3D globe (orthographic), Stereographic, or Peirce Quincuncial (:568): drawn by
  // chain-gl where it can, and no fluid's canvas is under the pane (:639); else painted in 2D
  if (v.kind === 'S') return done({ world: 'sphere', tries: !v.isFluid && v.sphereCanonScene && v.chainReady && v.rendersSphere ? SPHERE_GL : NONE, last: 'sphere-2d', under: null });
  // ---- a flat surface in a chart other than the plane (:604); else the hyperbolic plane, or the flat one
  if (v.kind === 'E' && v.euclidChart !== 'plane') return done({ world: 'projected', tries: null, last: null, under: null });
  return done({ world: 'plane', tries: null, last: null, under: null });
}

/**
 * A flat surface in a chart other than the plane: its rows, once D.draw has shown its scene. A step: questions are
 * asked where the old lines asked them, and none where they did not.
 *   folding   the folding pass draws it, its overlay on #c2 (the row 'folding')
 *   marks     it draws the group's marks alone, over a print that has a canvas of its own under this one (a fluid's, the
 *             Clocks', Draw's): on the two charts that show the whole plane (the row 'folding' too)
 *   ring      chain-gl's shutter opens on the ring's turn: the print's own mesh where `mesh` (the row 'mesh'), then the
 *             picture made on the pool (the row '2d-blur')
 *   round     it opens on one of the two charts that show the whole plane, for a picture there that nobody else exposes:
 *             one that the folding pass did not draw and a canvas has, the Kagome's; and a print under the pane that has
 *             no shutter of its own there and lends itself to this one, what he drew. By the same two rows
 *   last      the row that draws when none of those did: 'pool' (the picture made for the shutter, as it is, where a
 *             print is under the pane) or 'flat-2d'
 * Facts (v): isFluid, over, hasAnyWeaveE, hasAnyCollarE, useDomainGL (as the page hands it), euclidChart, wallpaper (its
 * pattern has a lattice), marksShown (the group's marks are to be drawn over a fluid's canvas), underPaint
 * (a print under the pane, the Clocks), underLent (it has no shutter on those two charts), underMesh (it paints its own
 * mesh), motion (the page's), chainReady, marksOff, chosen, preview, hasNames. Questions: collarGL (chain-gl can draw the
 * collar's strands: a walk of the collar), folding.pass (the pane makes its folding pass, the first time it is asked),
 * folding.asks (the pass can be asked and can render), ringOpens and roundOpens (the shutter opens on this motion there:
 * chain-gl.js opens2D, as in planShutter).
 */
export function* planFlat(v) {
  let folding = false, marks = false;
  // the folding pass (src/disc.js:798-800 at BASE)
  const foldWeave = v.euclidChart !== 'ring' && v.useDomainGL === true;
  if (!v.isFluid && !v.over && (!v.hasAnyWeaveE || foldWeave) && (!v.hasAnyCollarE || (yield 'collarGL')) && v.useDomainGL !== false) {
    yield 'folding.pass';
    folding = !!(yield 'folding.asks');
  } else if (v.isFluid && !v.over && v.marksShown && v.wallpaper && v.euclidChart !== 'ring') {
    yield 'folding.pass';
    marks = !!(yield 'folding.asks');
  }
  // (underPaint: a print on a canvas of its own under this one, the Clocks, goes through the ring's blur with the marks)
  const ringCanBlur = !!(v.euclidChart === 'ring' && (!v.isFluid || v.underPaint) && !v.over && v.motion && v.motion.open > 0 && v.chainReady);
  const ring = ringCanBlur && (yield 'ringOpens');
  const roundCanBlur = !!(v.euclidChart !== 'ring' && !folding && (v.underPaint ? v.underLent : !v.isFluid) && !v.over && v.motion && v.motion.open > 0 && v.chainReady);
  const round = roundCanBlur && !!(yield 'roundOpens');
  // a print's own mesh, with no mark, choice, preview or name to lay over it (:750), or on those two charts with the marks
  // laid over it by the folding pass; the pool's picture where a print is under the pane and the shutter could not take it (:771)
  const mesh = !!(v.underPaint && v.underMesh) && (round ? marks || (!!v.marksOff && !v.chosen) : ring && !!v.marksOff && !v.chosen && !v.preview && !v.hasNames);
  return done({ folding, marks, ring, round, mesh, last: (ring || round) && v.underPaint ? 'pool' : 'flat-2d' });
}
planFlat.asks = done(['collarGL', 'folding.pass', 'folding.asks', 'ringOpens', 'roundOpens']);

/**
 * The plane, hyperbolic or flat: its GL rows, once D.draw has shown its scene. A step.
 *   glRows    chain-gl's painters may draw it: chain-gl is ready, no fluid's canvas is under the pane, nothing is over it
 *   folding   the folding pass draws it (the row 'folding'); where it does not, planStrands says what chain-gl draws
 *   mesh      a print that paints its own mesh draws it through chain-gl's shutter, the marks in it where they can be
 *             (the row 'mesh')
 * The rest of the plane's choices come after these rows have drawn: planStrands, planOverlay, planShutter.
 * Facts (v): isFluid, chainReady, kind, over, useDomainGL (as the page hands it), hasAnyWeave, hasAnyCommas, commasGl
 * (the flag 'commas.gl'), hasAnyCollar; marksOff, chosen, hasNames, tags (how many names' tags are shown),
 * hasRingOrder, showRungs, hasSelOverlay, underPaint (a print under the pane), underMesh (it paints its own mesh),
 * funnels (open funnels shown), preview, exposeGenerators (fluid marks without ideal dots), motionOpen (the hand's motion has an exposure). Questions: folding.pass (the
 * pane makes its folding pass, the first time it is asked), collarGL, folding.ready (the pass can render and is ready).
 */
export function* planPlane(v) {
  const glRows = !!(!v.isFluid && v.chainReady && (v.kind === 'H' || v.kind === 'E') && !v.over);
  let folding = false;
  if (glRows) {
    // (src/disc.js:888, :902-903 at BASE)
    yield 'folding.pass';
    folding = !!(v.useDomainGL !== false && !v.hasAnyWeave && (!v.hasAnyCommas || v.commasGl) && (!v.hasAnyCollar || (yield 'collarGL')) && (yield 'folding.ready'));
  }
  // In H/E, marks (cones, lines, segs, glides, ideal) render directly into the shutter's
  // target after paintMesh so WebKit avoids 2D canvas rasterization and synchronous gl.texSubImage2D.
  // Names, rings, rungs, funnels, and selection highlights remain on #c2 / 2D fallback. (:956-959)
  const canMeshMarks = v.marksOff
    ? (!v.chosen && (v.kind === 'H' || (!v.hasNames && !v.tags)))
    : (!v.hasRingOrder && !v.showRungs && !v.hasSelOverlay && (v.kind === 'H' || v.kind === 'E'));
  // The fluid picture has its own shutter. Its generators alone can use
  // the mesh target, cleared to transparent instead of painting a print.
  const marksOnly = v.isFluid && v.exposeGenerators && !v.marksOff && !v.underPaint && !v.underMesh;
  // (an open funnel's cuff goes over such a print as a line among the marks. Until Tue 22 Dec 2026 a surface with a funnel took the
  // long way here, by a canvas painted and uploaded at every frame: his note of Mon 14 Dec, 16:45, of `of` on the iPad, "it's quite laggy")
  const mesh = !!(((v.underPaint && v.underMesh) || marksOnly) && canMeshMarks && !v.over && (!v.funnels || v.underPaint) && !v.preview && v.motionOpen && v.chainReady);
  return done({ glRows, folding, mesh });
}
planPlane.asks = done(['folding.pass', 'collarGL', 'folding.ready']);

/**
 * What chain-gl draws of the plane where the folding pass did not (src/disc.js:922-934 at BASE): its chainmail, rings
 * and lines (glChain), its plain weave or Kagome (glWeave, glKagome), its commas (glCommas); `strands` where any of them
 * (the row 'strands-gl'). A step.
 * None of it where the picture `waits` for the folding pass, which is on its way and will have it: the 2D canvas's, which is laid as that one has it (canvas-bands.js), stands until then. The strands have bands of another width, and marks and a
 * rim of their own: at a visit they came between the two for a tenth to a third of a second. (Thu 31 Dec 2026. A picture that moves they do draw, at a small part of what the canvas takes; and one that a press brings, where they are there and the
 * canvas has nothing yet: disc.js, D.willFold)
 * Facts (v): waits, hasAnyWeave, hasAnyCollar, hasAnyCommas, woven (as the page hands it), weaveGl, commasGl, commasGlRest
 * (the flags 'weave.gl', 'commas.gl', 'commas.glRest'), effMotion (the frame's motion, with its zoom's step), kind,
 * chartScale (px to the chart's unit). Questions: collarGL; outlineOnly (the collar is outlines alone); effTravelE (the
 * motion's travel on a flat plane, px), effTravelPsu (on the hyperbolic plane, in the chart's unit).
 */
export function* planStrands(v) {
  const glChain = !v.hasAnyWeave && (yield 'collarGL');
  const outlineOnly = yield 'outlineOnly';
  const glPlainWeave = !glChain && v.hasAnyWeave && !v.woven && !v.hasAnyCollar && !v.hasAnyCommas && v.weaveGl;
  const glKagome = !glChain && v.hasAnyWeave && !!v.woven && !v.hasAnyCollar && !v.hasAnyCommas;
  const glWeave = glPlainWeave || glKagome;
  const commasAtRest = v.commasGlRest;
  const willMotionBlurCommas = !commasAtRest && !!(v.effMotion && v.effMotion.open > 0) && (
    (v.effMotion.zoomTravelPx || 0) >= 1.5 || (v.kind === 'E'
      ? (yield 'effTravelE') >= 1.5
      : (yield 'effTravelPsu') * v.chartScale >= 1.5)
  );
  const glCommas = !v.hasAnyWeave && (!glChain || outlineOnly) && v.hasAnyCommas && (!v.hasAnyCollar || outlineOnly) && v.commasGl && (commasAtRest || willMotionBlurCommas);
  return done({ glChain, glWeave, glKagome, glCommas, strands: !v.waits && !!(glChain || glWeave || glCommas) });
}
planStrands.asks = done(['collarGL', 'outlineOnly', 'effTravelE', 'effTravelPsu']);

/** The shutter that a picture of the plane goes through in chain-gl while it moves, by the name of its program there: the flat plane's, the disc's, or the one that every other hyperbolic chart has. */
export const strandsShutter = (kind, chart) => (kind === 'E' ? 'flowPlaneFast' : kind !== 'H' ? '' : chart === 'disc' ? 'flowDiscFast' : 'flowChart');
/** The first draws that a picture waits for as it moves ('program picture', as chain-gl.js names them): of the programs of its scene, or of the painter that folds it, of its shutter and of the two copies that one is given. */
export function moversOf({ kind, chart, names = [], folds = '' }) {
  const shutter = strandsShutter(kind, chart);
  return [...(folds ? [`fold${kind} light`] : [...names].map((name) => `${name} shown`)), `${shutter} light`, `${shutter} canvas`, 'meshCopy light', 'gather light'];
}
/**
 * What the prints of the short list are drawn with, by the kind of plane: the Weave, the Quotient (chain-gl-layers.js, programsOfScene). In the flat plane also what the first pictures of all others there are drawn with. (Its Quotient itself
 * was until Tue 29 Dec 2026, and so they were always at hand. Without them here the Pebbles or the Rings of 632, called for a second into a visit, had the canvas's painter for three to six pictures.)
 */
const LISTED = { H: ['ground', 'weave', 'kagomePoly', 'sheetFill', 'sheetLine'], E: ['ground', 'weave', 'kagomePoly', 'flatSheet', 'comma', 'ribbon'] };
/** The shutters of a kind of plane, the copies that each of them is given, and the marks. */
const SHUTTERS = { H: ['flowDiscFast', 'flowChart'], E: ['flowPlaneFast'] }, COPIES = ['meshCopy', 'gather'], MARKS = ['cone', 'line'];
/** Is it the shutter of a kind of plane that is not the one that is up (`on`: a ball is neither)? */
export const isShutterElsewhere = (name, on) => Object.entries(SHUTTERS).some(([kind, names]) => kind !== on && names.includes(name));
/** All that such a print is drawn with, at rest and then as it moves, the marks over it too: what is linked where one may be about to be pressed. (With the marks of a strip goes the tint beyond its two edges, and the Quotient of a surface with cusps fills them) */
export const linkedForPress = ({ kind, chart, isStrip = false, hasCusps = false }) => (LISTED[kind] ? [...LISTED[kind], ...MARKS, strandsShutter(kind, chart), ...COPIES, ...(isStrip ? ['flat'] : []), ...(hasCusps ? ['cuspFill'] : [])] : []);
/**
 * The strands' programs (chain-gl-programs.js) in the order in which a hand is likely to ask for them where a picture stands: what that one needs as it moves; another print of the short list; the marks, and
 * another chart. (The rest, behind these, are what a print of the long list, another surface or a cusp brings.) on: the kind of surface, whoever draws it; kind, chart, names: the picture, where this painter does.
 */
export function likelyNext({ on = 'H', kind = '', chart = '', names = [] }) {
  const plane = on === 'E' ? 'E' : 'H';
  return [...names, ...[strandsShutter(kind, chart)].filter(Boolean), ...(kind ? COPIES : []), ...LISTED[plane], ...MARKS, ...COPIES, ...SHUTTERS[plane]];
}
/** The first draws of the others, which the folding painter has. */
const FOLDED = ['canvas', 'light'];
/** What the prints of the long list are drawn with: the folding painter's picture of one piece. */
export const PIECE = ['ground', 'ribbon', 'comma'];
/**
 * The first draws that a print's first picture waits for, whichever of the list a press brings: on the canvas for a pattern that stands, or as Play moves it (`moves`); `whole`: the long list is open. (Each holds the card for 20 to
 * 200 ms, so no more is made ahead under a picture that moves. What a print that stands needs as a hand takes it is made while it stands: chain-gl.js, prepareShutter.)
 */
export function firstOfPress({ kind, chart, moves = false, whole = false, hasCusps = false }) {
  if (!LISTED[kind]) return [];
  const names = [...new Set([...LISTED[kind], ...(hasCusps ? ['cuspFill'] : []), ...(whole ? [...PIECE, ...MARKS] : [])])];     // (the strands have a print of the long list until the painter that folds it is there; and its marks)
  return [...(moves ? moversOf({ kind, chart, names }) : names.map((name) => `${name} canvas`)), ...(whole ? [`fold${kind} ${FOLDED[+moves]}`, ...PIECE.map((name) => `${name} light`)] : [])];
}

/**
 * Whether the plane's picture, where no GL row drew it, is painted on the pool for chain-gl's 2D shutter (wants2DBlur:
 * the row '2d-blur'; the row 'pool' shows it as it is where the shutter could not take it), or on #c2 (twoD: the row
 * '2d') (src/disc.js:1068-1075 at BASE). A step.
 * Facts (v): isFluid, underPaint, exposeGenerators (as the page hands it), usedGL (a GL row drew), over, motion (the
 * page's), chainReady. Question: shutterOpens (the shutter opens on this motion: chain-gl.js opens2D).
 * The shutter itself is asked. Until Thu 24 Dec 2026 the pane went by a measure of its own, from 1.5 px on, and painted the
 * pool's picture for a shutter that then stayed shut: on a step of up to 1.65 px, on a chart whose own measure is the shorter,
 * past 16 times. That picture has 1.1 pixels to the CSS pixel on a wide pane: the Clocks, the Scrolls and Draw stood
 * soft and 6 % darker in it for a frame as a hand began or came to rest, and on and off under a slow hand.
 */
export function* planShutter(v) {
  // Fluid has its own shutter below this transparent canvas. Only
  // expose its separate 2D marks when that shutter is in use.
  const wants2DBlur = (!v.isFluid || !!v.underPaint || v.exposeGenerators) && !v.usedGL && !v.over
    && !!(v.motion && v.motion.open > 0 && v.chainReady) && (yield 'shutterOpens');
  return done({ wants2DBlur, twoD: !v.usedGL && !wants2DBlur });
}
planShutter.asks = done(['shutterOpens']);

/**
 * What #c2 keeps over the picture a GL row drew: 'rim', its rim alone (kept from the frame before where its key is the
 * same), or 'full', the marks, names and the rest laid over the picture.
 * The sphere (d): skipMarksDraw (the marks are off, or in chain-gl's shutter with the picture), hasNamesS (a name is
 * shown) (src/disc.js:664 at BASE).
 * A flat chart the folding pass drew (d): glCones, glLines, glSegs (what it drew of the marks), hasNames, hasPreview,
 * hasRing (a ring's order among the marks), hasSelOverlay (a choice to lay over), marksOff, chosen (:830).
 * The plane a GL row drew (d): usedGL, glDrewCones, glDrewLines, glDrewSegs, glInfo (its engine's answer),
 * marksOff, conesShown, linesShown, glidesShown, segsShown (the scene's lists shown), captureSharp, kind,
 * over, showRungs, preview, rest (the hand is at rest), names, tags, tagsFresh, tagsForce (the names' tags: how many,
 * fresh, forced), hasRingOrder, hasSelOverlay (:1015-1033). (The marks of the cusps are laid over the rim either way: disc.js, layCusps)
 */
export function planOverlay(world, d) {
  if (world === 'sphere') return d.skipMarksDraw && !d.hasNamesS ? 'rim' : 'full';
  if (world === 'projected') return d.glCones && d.glLines && d.glSegs && !d.hasNames && !d.hasPreview && !d.hasRing && !d.hasSelOverlay && !(d.marksOff && d.chosen) ? 'rim' : 'full';
  if (world === 'plane') {
    // #c2 overlay fast path: when WebGL2 already drew ribbons + cones and there are no dynamic 2D overlays,
    // keep the static outer rim cached on #c2 without clearRect or 2D Skia rasterization.
    // (with the marks off there are no cone points for WebGL2 to draw: the same path while it blurs)
    if (d.usedGL && (d.glDrewCones || (d.marksOff && !d.conesShown.length && !!d.glInfo && (!!d.glInfo.blurActive || !!d.captureSharp)))) {
      let hasLineArt = false;
      if (!d.glDrewLines && d.kind === 'H' && !d.over && d.linesShown) {
        for (let i = 0; i < d.linesShown.length; i++) if (d.linesShown[i].mirror || d.linesShown[i].cross || d.linesShown[i].arc) { hasLineArt = true; break; }
      }
      if (!d.glDrewLines && d.kind === 'E' && !d.over) {
        if (d.glidesShown && d.glidesShown.length) hasLineArt = true;
        else if (d.linesShown) {
          for (let i = 0; i < d.linesShown.length; i++) if (d.linesShown[i].mirror || d.linesShown[i].cross || d.linesShown[i].open) { hasLineArt = true; break; }
        }
      }
      const hasRungs = d.showRungs;
      const hasSegs = !d.glDrewSegs && !d.over && !!(d.segsShown && d.segsShown.length);
      const hasPreview = !!(d.preview && d.preview.a);
      const hasNames = !!(d.names && (d.tags > 0 || d.tagsFresh || d.tagsForce || (d.rest && d.names.some(Boolean))));
      if (!hasLineArt && !hasRungs && !hasSegs && !hasPreview && !hasNames && !d.hasRingOrder && !d.hasSelOverlay) return 'rim';
    }
    return 'full';
  }
  throw new Error(`plan-pane: no overlay is planned for the world ${world}`);
}

/**
 * Is the picture under #c2 exposed, as far as the chart and the print say it? null: as the pane's own painters do (disc.js, blurInfo). What is laid over it goes through a shutter just where it is (pane-shutter.js).
 * Facts (v): kind, euclidChart; underShut (what the page says of a print whose canvas lies under the pane's: the fluid, the Commas' own pane); underPaint (one that the page draws after the pane, on a canvas of its own:
 * the Clocks, the Scrolls, Draw), and underLent (on a round picture it lends its canvas to the pane's own shutter, disc.js, blurRound: Draw).
 */
export function exposedUnder({ kind, euclidChart, underShut, underPaint, underLent }) {
  if (underShut !== undefined) return underShut;
  if (!underPaint) return null;
  // (a ball's: the view takes #c2 itself through its own shutter)
  if (kind === 'S') return false;
  return kind === 'E' && euclidChart !== 'plane' && euclidChart !== 'ring' && !underLent ? true : null;
}
/** The prints that fill the picture with colours, and how light those are in the mean, by night and by day: the Quotient, the Pants, the Checkerboard and the Waves (these by what their looks come to: fields.js, evenTone). */
const FILLS = done({ quotient: done([0.4, 0.4]), pants: done([0.4, 0.4]), fields: done([0.35, 0.6]), checker: done([0.5, 0.5]) }), STANDS_ON = done([0.04, 0.96]);
/** How light the picture is under what is laid over it, a stored value. Every other print stands on black, by day on near white. */
export const groundUnder = (print, dark) => (FILLS[print] ?? STANDS_ON)[dark ? 0 : 1];
/** And beside a round picture, under its outline: the page's own (page.css, --ground). */
export const groundBeside = (dark) => (dark ? 0.08 : 1);
