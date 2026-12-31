// page-scene-reach.js — how the scene of a frame is walked (pattern.js, scene): how far out, and which of the surface's
// copies are left out, because the picture does not show them.
//
//   sceneRadius()   how far out the list of what is printed goes; the weave's bands (page-weave.js) and the list of tiles
//                   (page-tiler.js) go as far; and sceneEnd(), how far in the pane as it stands, where the painters let their picture go
//   walkOf(want)    the walk for a scene that is wanted (page-scene.js, buildSceneForCurrent): its radius (rBase), where its
//                   picture is let go toward the rim (rFade), the rest by the names scene() reads it by, whether there is
//                   nothing to walk for (empty), and what the kept tiles of a print laid by them are told, where they serve (stars)

import { cuspDepth, cutsOf, funnelDepth } from './model.js';
import { chartGeom, isRadialChart, radialSeen } from './chart.js';
import { isRingChart } from './ring-chart.js';
import { radialAcross } from './radial-chart.js';
import { listedRound, riemannConeRadius, riemannLineRadius } from './euclid-chart.js';
import { areaOfState, cusped, funnelled } from './tree.js';
import { straightRim, isOfTubes, liesLevel, asBall } from './chart-kinds.js';
import { usesScrollLayout } from './print-kinds.js';
import { marksSeenTo } from './marks.js';
import { getSceneMeta, reachOf } from './pattern.js';
import { starsOf } from './stars-kept.js';
import { screenDensity } from './browser.js';
import { deepViewport } from './hyp-deep-zoom.js';
import { sheetOf } from './tile-sheet.js';

/**
 * How many px wide, across the radius, a tile is where a radial view leaves off drawing them, and where it leaves off the
 * stretches of a mirror. One number for a picture that rests and one that moves: until Tue 22 Dec 2026 a resting one left
 * off at 3 and a moving one at 5, so that the soft disc's dark ring was a third wider under a hand, and leapt back when it
 * let go. (As many tiles as a moving picture had, and by the shorter way in which they are let go, chain-gl-insts.js, the
 * ring of a resting one: at 3 px a frame of a drag over oooooo took 13 ms of script on the mini, and 7 before.)
 */
const TILE_PX = 4, STRETCH_PX = 4.8;
/** The most a radial view's scene goes out, whatever the screen: past it the numbers of a copy's frame wear thin. */
const RADIAL_MOST = 9.6;
/** And the most that the geodesic strip's does: his widest window at that view's least zoom, and so far more as a piece of a print reaches. */
const STRIP_MOST = 14;
/** How many tiles, about, are walked in a radial view for the cells that reach into it from past its rim. */
const PAST_RIM = 2000;
/**
 * How far out the tiles are walked at the least where the surface has a cusp and the picture's farthest corner lies `to` from the middle. A tile's outline is cut off on the way into a cusp (pants.js,
 * CUSP_TRIM), and a window past the cut lies in the tiles' long arms alone: the nearest outline is as far off as the middle lies past it, and from that the other tiles are found (tile-walk.js,
 * cuspArms). A hand brings the middle 2 deep into a cusp (model.js, CUSP_DEPTH_MAX), and a zoom about a place farther in brings it there. But a mirror that runs up a corner at infinity is listed by
 * its tile, from the cusp's own horocycle on. In the half-plane with that corner up at infinity and the middle at the height 1, the picture goes sinh(to) to each side and the horocycle lies at the
 * height q: so far off is the last mirror that crosses the picture. No farther than `most`, past which no two of them are told apart in that chart. (Until Fri 25 Dec 2026 none of this was asked:
 * 23∞'s Quotient was a black pane in the radial views from 3 times on, and 22∗∞ had no mirror in the disc.)
 */
function pastCut(m, to, most) {
  if (!cusped(m.st)) return 0;
  const depth = cuspDepth(m), arms = Math.max(1.4, depth - Math.LN2 + 0.1);
  if (!(m.st.corners || []).includes(Infinity)) return arms;
  const q = Math.exp(-depth), C = Math.cosh(to);
  return Math.max(arms, q < C ? Math.min(most, Math.acosh((C * C + q * q) / (2 * q))) : 0);
}
/** How far out the arms of the tiles round a cusp are looked for in Poincaré's disc and in Klein's, where the 2D painter lays them: past it one is a hair at the rim, and there are thousands. */
const ARMS_TO = 3.6;

/**
 * Where the half-plane's picture and the band's end, for a print laid by tiles: where a piece of it is so many of the screen's pixels wide, and an
 * eye tells it from its neighbours no more; but no sooner than where a unit has so many px. (Tried on strips five times as large, Thu 24 Dec
 * 2026: at 2 pixels a flat notch or two showed on 2223 and 237, whose pieces are the smallest, and at 1.5 none that one would find.)
 */
const PIECE_DOTS = 1.5, UNIT_PX = 0.92;
/** In Poincaré's disc and in Klein's a print is laid by the star where each is of so many tiles and more: 237, 238, 245, 642 and their like. (2223, of stars of four and six, had 4,300 tiles there and as many as 3,000 stars.) */
const MANY = 8;
/**
 * How far past the end of such a picture its stars are listed, of a tile's depth, over which their lines go out (stars-kept.js, past). At a whole one more than half
 * of 642's stars in the disc lay out there with all they hold, and the card had twice the corners that the tiles one by one asked for. At a quarter it has 1.4 times
 * as many, 1.8 at the most (∗2,3,11: 1.9 million for 1.1), and of the lines' ink in that ring, a pixel and a half wide, a twentieth is gone. In Klein's chart it is
 * a thirtieth of a pixel wide. (24 Dec 2026)
 */
const FARTHER = { disc: 0.25, klein: 0 };
/** How wide a piece of the print `collar` is, in the plane's own measure: the side of a square as large as they are on the average. */
const pieceSizes = new WeakMap();
function pieceSize(collar) {
  let size = pieceSizes.get(collar);
  if (size === undefined) {
    const pieces = Array.from(collar, sheetOf).flatMap((sheet) => (sheet ? sheet.pieces : []));
    pieceSizes.set(collar, (size = pieces.length ? Math.sqrt(pieces.reduce((sum, p) => sum + p.area, 0) / pieces.length) : 1));
  }
  return size;
}

/**
 * How far a feature's strands go from the middle of the frame they are given in (hyperbolic), worked out once for each: `all` their points; `rim`, those of a stone at a cusp to its rim alone; and `disc`, how
 * large the disc is that a painter lays for what is past that rim, by the length of its horocycle (chain-gl-cusps.js, drawStoneDiscs, and since Thu 31 Dec 2026 the 2D canvas's too: disc-paint-2d.js, layCuspDisc; 0: it has none). The strip that such a stone is made of runs nine
 * down the cusp. With that for its reach nothing was left out of the half-plane's list and the band's: 5,600 tiles on 22∗∞ in place of 4,300.
 */
const strandReaches = new WeakMap();
function reachesOf(got) {
  let r = strandReaches.get(got);
  if (r === undefined) {
    let z = 1, zRim = 1, disc = 0;
    for (const s of got.strands ? got : [got]) if (s) {
      const past = s.cuspE > 0 ? s.half : s.length;
      if (s.cuspE > disc) disc = s.cuspE;
      s.forEach((q, i) => { if (q && q[2] > z) z = q[2]; if (q && i < past && q[2] > zRim) zRim = q[2]; });
    }
    strandReaches.set(got, (r = { all: Math.acosh(z), rim: Math.acosh(zRim), disc }));
  }
  return r;
}
export const frameReach = (got) => reachesOf(got).all;

export function createPageSceneReach({
  page, getDisc, both, fluidy, strandy, figured, marksOn, isFrieze, activeEuclidChart, fluidHasStructuralOverlay, getProtoStats, printHasMirrors, leavesOut,
}) {
  /**
   * How far out the list of what is printed goes. A rim stands off its feature, so a feature out of sight still
   * reaches into the picture: with the chainmail the list goes that much farther (less one, where a ribbon is a pixel
   * wide), or pieces of rim near the edge would come and go as the picture moves.
   */
  function sceneRadius() {
    const m = page.view.m;
    const disc = getDisc();
    const print = page.print;
    if (m.kind === 'E') return Math.min(20 / (disc.cellScale || 1), disc.radius());
    if (m.kind === 'H' && isRadialChart(page.view.chartKind)) return radialReach().walk;
    if (onStrip()) return stripReach();
    let reach = 0;
    const collar = page.pane.collar;
    if (strandy() && collar && m.kind === 'H') for (const p of collar) if (p && p.reach > reach) reach = p.reach;
    // On Disc/Klein with WebGL2 chainGL, include a slight outer pad so the smooth boundary fade band sits
    // right at the rim and outer Voronoi collars never pop in or out under Twist/Length sliders.
    // Use static capability (hasChainGL) + print kind rather than transient isActive() so sceneRadius
    // never toggles ±0.35 between rest and motion on 2D-rest prints (Kagome/Weave/Pebbles/Commas).
    const glPad = print.kind === 'chain' && disc.hasChainGL() && !straightRim(page.view.chartKind) ? 0.35 : 0;
    // (a band, or a figure, comes into a corner of the picture from a copy whose middle is further out by its reach; and
    // the copies fade over the scene's last 0.65, chain-gl-insts.js, setFadeZUniform. While the corners lie outside the
    // disc all that happens at its rim. Zoomed in until they lie inside, it happened in the picture: on 3333 at zoom 2.5,
    // at the iPad's size, 6 of the 82 bands in sight were gone and 28 pale, until Sat 12 Dec 2026)
    if (figured(print.kind)) reach = 0.83 * [...print.size, ...print.cornerSize].reduce((most, size) => (size > most ? size : most), 0);
    const corner = disc.cornerAt ? disc.cornerAt() : Infinity, inside = Number.isFinite(corner);
    const whole = inside && reach > 0 ? corner + reach + 0.65 : 0;
    // (an open funnel is listed by its cuff, and is all that lies beyond it: past 16 times the picture may stand in one whole, and the cuff farther
    // away than the window reaches)
    const deep = disc.deep && disc.deep(), cuff = deep ? funnelDepth(m) + 0.1 : 0;
    const before = deep && deep.mode !== 2 && toldFromAfar(m) ? 6.6 : 0;
    const cut = inside ? pastCut(m, corner, 5.2) : 0;
    return Math.min(7.4, Math.max(whole, cuff, before, cut, disc.radius() + Math.max(glPad, strandy() ? reach - 0.65 : 0)));
  }

  /** On one of the two views of a tube, the geodesic strip or the ring; and on the ring, what goes round it, along the waist, in the plane's unit: { half, len }, the half of it and a repeat of the surface (null: not on it). */
  const onStrip = () => page.view.m.kind === 'H' && isOfTubes(page.view.chartKind);
  const goesRound = () => { if (!onStrip() || !isRingChart(page.view.chartKind)) return null; const { half, len } = getDisc().hypGeom(); return { half, len }; };
  /**
   * Are the copies a few dozen in a row, which are listed whole for each picture: on a tube with no point on it, and round the ring on 22f too (tile-walk.js, tilesRound)? Then neither its marks nor its tiles are kept from picture to picture by a list of
   * their own (marks-kept.js, stars-kept.js): those walk to them, and know nothing of the seam, where they had some twice.
   */
  const inARow = (m) => !!m.st.elementary || !!goesRound();
  /**
   * The geodesic strip goes on along its line, on which every copy stands, to the pane's two sides: so far the list goes, and as much farther as a piece of the print reaches from the place that it is listed by.
   * (It is made for the surfaces whose copies stand in a row: there are few of them however far it goes.) The ring has as many as go round it, and what is a piece of a copy goes on over its seam.
   */
  function stripReach() {
    if (isRingChart(page.view.chartKind)) return getDisc().radius();
    const { print, pane: { collar } } = page;
    let reach = 0;
    if (strandy() && collar) for (const p of collar) if (p && p.reach > reach) reach = p.reach;
    if (figured(print.kind)) for (const size of [...print.size, ...print.cornerSize]) reach = Math.max(reach, 0.83 * size);
    return Math.min(STRIP_MOST, getDisc().radius() + reach);
  }

  /** (a small pane beside the figure needs no more than this; where it paints the surface, what it leaves out is black on a handle) */
  function sceneEnd() {
    const r = sceneRadius(), isSmall = both() && page.layout.mainTab === 'surface' && page.print.torusMode !== 'paint';
    return isSmall && !(page.view.m.kind === 'H' && isRadialChart(page.view.chartKind)) && !onStrip() ? Math.min(r, 3.6) : r;
  }

  /**
   * Is something of the window told by what may lie far out of it? Past 16 times the walk ends with the window (hyp-deep-zoom.js, deepViewRadius), and for
   * this it goes as far out as it did before, 6.6 (far inside, in mode 2, it always ended there): what runs into a cusp, for the outlines of the tiles
   * round it and the stretches of the mirrors are cut off on the way there, and in a window past the cut every tile and every mirror went at one stroke,
   * and the cusp's own tint. (A weave's bands have their colours from a scene of their own, page-weave.js, tellAll.)
   */
  const toldFromAfar = (m) => cusped(m.st);

  /**
   * A radial view (radial-chart.js) is not the disc: its rim is a circle of the plane, where a tile is as large as any and is
   * cut by it, or, in the soft one, the plane's own end, toward which the tiles are pressed together. So:
   *   end    how far out a tile is still TILE_PX wide, by the surface's own size, whether that lies in the picture or not:
   *          the copies are let go toward it, and what is told apart is drawn (a large tile's neighbours to the rim; a small
   *          tile's thousands are not laid over one another into a haze)
   *   walk   how far out the tiles are walked: to `end`, to the rim or to the picture's corner, whichever is nearest, and as
   *          much further as a piece of the print reaches from the place it is listed by: a cell whose middle is past the rim
   *          is seen inside it all the same. (A print laid by tiles needs no more than the rim: a tile is listed by its
   *          nearest point.) But past there no farther than some two thousand tiles go: a large surface has many times as
   *          many outside the picture as in it (oof: 2570 and 415, 2.9 ms of a frame and 0.3)
   *   beyond the marks of those tiles are listed as far as the cells reach, though the tiles are not
   * Until Tue 22 Dec 2026 the walk ended at the rim itself, and the copies went out over the last 0.65 before it: a dark ring
   * a tenth of the radius wide on every surface whose picture ends past 2.4 (o2), and none on ∗642, whose ends at 2.
   */
  function radialReach() {
    const disc = getDisc(), print = page.print, Gr = chartGeom(page.view.chartKind, 100, 100, 0, 1), Rpx = disc.Rpx();
    // (a surface of two ends, ff or 22f, has no area: its copies stand in a row, and there are few of them however far it goes)
    const size = Math.sqrt(Math.max(0.05, areaOfState(page.view.m.st) || 400));
    /** How far out the plane's unit still has k px across the radius. */
    const outTo = (k) => {
      let lo = 0, hi = 14;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (Rpx * radialAcross(Gr.rk, Gr.ra, mid) < k) hi = mid; else lo = mid; }
      return lo;
    };
    const end = Math.min(RADIAL_MOST, outTo(TILE_PX / size)), collar = page.pane.collar;
    let reach = 0;
    if ((strandy() || figured(print.kind)) && collar && !collar.byTile) for (const p of collar) if (p && p.reach > reach) reach = p.reach;
    if (figured(print.kind)) for (const s of [...print.size, ...print.cornerSize]) reach = Math.max(reach, 0.83 * s);
    const to = Math.min(radialSeen(Gr) + 0.15, disc.cornerAt ? disc.cornerAt() + 0.15 : Infinity, end), far = Math.max(to + reach, pastCut(page.view.m, to, 6.6));
    // (how far so many tiles go: the plane's area so far out over a tile's, and three times as many as that, for a tile counts from its nearest point)
    const { geo, st } = page.view.m, many = geo && geo.hc ? Math.acosh(1 + (PAST_RIM * Math.max(0.05, areaOfState(st) || 400)) / (12 * Math.PI * geo.hc.length)) : far;
    const walk = Math.min(far, Math.max(to, many));
    return { end, to, walk, beyond: far - walk, reach, outTo, size, Rpx };
  }

  /** (what stands in `want`: the model, buildSceneForCurrent's arguments by their names, and the page's parts as it found them) */
  function walkOf(want) {
    const { m, preRaw, disc, lodGov, governor } = want, radial = m.kind === 'H' && isRadialChart(page.view.chartKind) ? radialReach() : null;
    let rBase = radial ? radial.walk : sceneEnd();
    const fluidOn = fluidy() && want.fluid.hasDomain();
    const slimFluid = !want.inLodStill && fluidOn && flowAlone(m);
    const onlyLines = !!(want.allowOnlyLines && slimFluid && !preRaw);
    if (slimFluid) {
      const hasArcs = m.kind === 'H' && cutsOf(m).some((c) => c.arc !== undefined);
      rBase = Math.min(rBase, hasArcs ? 3.8 : 3.4);
    } else if (want.sliding && !radial && !onStrip() && (!disc.chainGL() || lodGov.jsEma >= 6 || (governor && governor.tier >= 2))) {
      // Only trim scene radius during slider drag on slow/low-tier/2D paths using a smooth asymptotic cap
      // so fast WebGL2 Voronoi/chainmail never pops outer rings when grabbing a Twist or Length slider.
      // (in a radial view what lies past 4.6 is not a pixel at the rim: it is a part of the picture)
      rBase = rBase <= 4.6 ? rBase : 4.6 + 0.65 * Math.tanh((rBase - 4.6) / 0.65);
    }
    // (the Clocks and the Scrolls have the mirrors' lines in their own picture, page-copies.js, mirrorsUnder: the scene is of the
    // other marks then, and ends where those are too small to see. His note of Sat 19 Dec 2026, 13:05, of *238 on the band: 48 000
    // tiles and 129 000 stretches of mirror were walked at every frame that turned)
    const usual = m.kind === 'H' && !preRaw && !want.marksAlone && !want.inLodStill, laid = usual && !want.byTiles && laidByStars(want);
    const marksAlone = (!!want.marksAlone && !inARow(m)) || (usual && marksOver(want, fluidOn || laid));
    // (and over the folding painter's picture of the disc and of Klein's chart they are drawn by that painter: domain-gl.js, foldsMirrors)
    const folded = !!want.marksAlone && m.kind === 'H' && !inARow(m) && !straightRim(page.view.chartKind) && !(leavesOut && leavesOut());
    want.mirrorsUnder = folded || (usual && marksOn() && !!(printHasMirrors && printHasMirrors()));
    // (with the marks off and nothing chosen, nothing of the scene is drawn over a print that lays its own copies)
    want.few = want.mirrorsUnder || (usual && usesScrollLayout(page.print.kind) && !marksOn() && !anyChosen() && !m.st.elementary);
    const dirCull = marksAlone ? null : dirCullOf(want, rBase);
    // (the marks that such a print has over it go as far as it does itself: it was a dark strip on ∗642 where they ended sooner)
    const uhpCull = uhpCullOf(marksAlone && laid ? { ...want, marksAlone, linesTo: getSceneMeta(m.geo, m.st).some((y) => y.collarSegs || y.lineEnds) ? endOfPieces() : 0 } : want);
    if (onlyLines && !fluidHasStructuralOverlay()) return { empty: true };
    const skipSegs = !marksOn() || want.mirrorsUnder;
    const scaleCull = scaleCullOf(want, uhpCull, radial);
    let coneR = null, lineR = radial ? radial.to : null, at = null;
    if (m.kind === 'E') {
      const ec = activeEuclidChart();
      if (isFrieze(m) && ec === 'ring') rBase = Math.max(rBase, 9);
      else if (asBall(ec) && !isFrieze(m) && !m.st?.rosette && !preRaw && !slimFluid && typeof disc.euclidGeom === 'function') {
        const Ge = disc.euclidGeom();
        coneR = riemannConeRadius(Ge);
        lineR = riemannLineRadius(Ge);
        at = listedRound(Ge);
      }
    }
    // (reach: a flat scene has the places that lie as far past the picture as the strands in hand go from theirs, euclid-scene.js and flat.js, far. The figures, and the chain that stands in for a fluid, go no farther than it has them anyway)
    const hung = m.kind === 'E' && strandy() && page.pane.collar, reach = hung ? hung.reduce((far, p) => Math.max(far, (p && p.reach) || 0), 0) : 0;
    // (rFade: the painters let their picture go over the last 0.65 before it, a radial view's over the last 0.35: chain-gl-insts.js, setFadeZUniform)
    // (arms: a print laid tile by tile is to have the tiles that show by a cusp's arm alone, tile-walk.js, cuspArms: in the half-plane and the band from where their edges are out of the picture. But the strands' painter has a disc
    // of its own for all that runs up a cusp, chain-gl-cusps.js, and asks for none: on 23∞ in the disc they were 1.8 ms of a picture's 1.9)
    const byTile = m.kind === 'H' && !preRaw && !!(page.pane.collar && page.pane.collar.byTile) && !disc.isGlActive?.(), corner = uhpCull && disc.cornerAt ? disc.cornerAt() : rBase;
    const arms = byTile && corner < Infinity ? (radial ? radial.to : Math.min(corner, ARMS_TO)) : 0;
    const alone = !preRaw && !want.whole && !marksAlone && tilesAlone(m);
    // (a print laid by tiles has them from its own short list, and the marks over it, where they are shown, from theirs)
    const stars = laid && (alone || marksAlone) ? { cull: uhpCull, R: reachOf(m.geo, rBase, { scaleCull }, !!uhpCull).rWalk, leastPx: endOfPieces(), farther: FARTHER[page.view.chartKind] } : null;
    return { empty: false, rBase, rFade: radial ? radial.end + 0.15 : rBase, beyond: radial ? radial.beyond : 0, arms, onlyLines, tilesAlone: alone, stars, marksAlone, seenTo: marksAlone ? seenTo(disc) : undefined, dirCull, uhpCull, scaleCull, skipSegs, coneR, lineR, at, reach, mirrorsUnder: want.mirrorsUnder, sliding: !!want.sliding, round: goesRound() };
  }

  /**
   * Is the print laid tile by tile (the Quotient, the Pants: `byTile`), with no mark of the group shown, nothing chosen and
   * no name to put up? Then the tiles are all that a frame wants, and the open ends' tints: on ∗237 at the laptop's size what
   * stands in its sixteen thousand tiles took longer to tell than the tiles themselves.
   */
  function tilesAlone(m) {
    const collar = page.pane.collar;
    return m.kind === 'H' && !!(collar && collar.byTile) && !marksOn() && !page.layout.decomposing && !anyChosen() && !page.hand.probe;
  }

  /**
   * Are the tiles that such a print is laid by kept from picture to picture, and told by the star (stars-kept.js)? Not under a slider, whose
   * every picture is another surface; not deep in a zoom, where a few tiles fill the picture; and not on a surface with an open end.
   * Nor where mirrors are shown that run to a cusp, as on ∗23∞: there the tiles and the marks are the tiler's, as they were. (The kept marks
   * left out such a mirror where the middle of its copy lies beside the picture. marks-kept.js, armShows, asks for the mirror itself since the
   * same night, and the two together have not been measured yet.)
   * In the two round charts they are where it is worth it (MANY). A radial view ends where a tile is 4 px wide and has few of them, 2,200 on
   * the average of the page's surfaces: they stay as they were.
   * On a surface with cusps, whose stars are single tiles, that wins little time, and on his widest window it costs some: the script of a picture of 2∞∞ on the band, 2646 by 1541,
   * is 6.3 ms and by the tiler's list 4.6, of 24∞ 6.1 and 4.0, of ∞∞∞ 4.4 and 3.1 (Chrome on the mini, 24 Dec 2026). A copy costs the same in both, and here are half as many
   * again: those in the four corners and at the foot of every cusp, where the other list leaves a bare half-disc, up to 14 px high. So it is this one there too.
   */
  function laidByStars({ m, whole, sliding, paneOn, disc }) {
    const collar = page.pane.collar, chart = page.view.chartKind, straight = straightRim(chart), box = straight ? disc.rect() : null;
    return strandy() && !!(collar && collar.byTile) && !whole && !sliding && !paneOn && !inARow(m) && !m.geo.open && !(disc.deep && disc.deep())
      && (straight ? !!box && box.width > 0 && box.height > 0 : !isRadialChart(chart) && starsOf(m.geo).least >= MANY)
      && !(marksOn() && getSceneMeta(m.geo, m.st).some((y) => y.collarSegs && y.collarSegs.some((s) => s.Xa || s.Xb)));
  }
  /** How many px a unit has where the pieces are too small to be told apart. */
  const endOfPieces = () => Math.max(UNIT_PX, PIECE_DOTS / (Math.max(1, screenDensity()) * pieceSize(page.pane.collar)));

  /**
   * Are the group's marks all that is asked of the scene (marks-kept.js)? They are where the picture is on another canvas, a
   * flow's or that of a print which lays its own copies, or comes from a list of its own (stars-kept.js): `apart`; and nothing of the surface is chosen or taken apart over it, nor a
   * name still fading. (Under a slider every picture is another surface, of which nothing can be kept.)
   */
  function marksOver({ m, whole, sliding, paneOn, disc }, apart) {
    return (apart || usesScrollLayout(page.print.kind)) && marksOn() && !whole && !sliding && !paneOn && !inARow(m)
      && !page.layout.decomposing && !anyChosen() && !page.hand.probe && !(disc.deep && disc.deep()) && !(disc.fading && disc.fading());
  }
  /** The cosh of how far out a mark is seen, where the chart says it by the distance alone (marks.js, marksSeenTo). */
  function seenTo(disc) {
    const kind = page.view.chartKind, box = straightRim(kind) || isRadialChart(kind) ? null : disc.rect();
    return box && box.width > 0 && box.height > 0 ? marksSeenTo(chartGeom(kind, box.width, box.height, 0, page.view.patZoom)) : undefined;
  }

  /** Is a mark or a line of the surface chosen, or looked at before it is? It is shown with the marks off too. */
  const anyChosen = () => page.choice.sel.length > 0 || page.choice.active !== null || !!page.choice.pv;
  /** Has a flow the picture to itself, no marks and nothing chosen over it, on a surface with no open end, frieze or rosette? Its scene goes less far. */
  function flowAlone(m) {
    return !marksOn() && !anyChosen()
      && !(m.kind === 'H' && (m.st.elementary || funnelled(m.st)))
      && !(m.kind === 'E' && m.euclid && m.st && (m.st.frieze || m.st.rosette));
  }

  /** While a slow machine drags the picture, the copies behind the way it goes are left out a little sooner than those before it. */
  function dirCullOf({ m, preRaw, paneOn, lodGov }, rFront) {
    // (the band reaches as far behind a slide as before it, at the size its middle has: no side of it is left out. Nor is one
    //  of a radial view, whose rim is no farther than its tiles are large)
    const chartKind = page.view.chartKind;
    const wanted = m.kind === 'H' && !liesLevel(chartKind) && !isRadialChart(chartKind) && !m.st.elementary && !preRaw && !paneOn && lodGov.jsEma > 4.5 && lodGov.lod >= 0.25 && lodGov.hasDir;
    if (!wanted) return null;
    const rBack = Math.max(Math.min(rFront, 4.4), rFront - 0.55 * Math.min(1, (lodGov.jsEma - 3.5) / 5.0));
    return { ux: lodGov.ux, uy: lodGov.uy, rFront, rBack, zFront: Math.cosh(rFront), zBack: Math.cosh(rBack), stats: getProtoStats() };
  }

  /** The half-plane and the band go on past the picture on every side: the copies out of its box are left out. */
  function uhpCullOf({ m, disc, preRaw, moving, marksAlone, paneOn, inLodStill, few, linesTo }) {
    const chartKind = page.view.chartKind;
    if (!(m.kind === 'H' && !preRaw && !paneOn && straightRim(chartKind) && !inLodStill)) return null;
    const box = disc.rect();
    if (!(box && box.width > 0 && box.height > 0)) return null;
    const deep = disc.deep && disc.deep(), band = chartKind === 'band' || !!deep;
    const G = deep ? deepViewport(deep, box.width, box.height) : chartGeom(chartKind, box.width, box.height, page.view.uhpAngle, page.view.patZoom);
    const collar = page.pane.collar;
    let maxReach = 0, fromFrame = 0, discs = 0;
    if (!marksAlone && strandy() && collar) for (const got of collar) if (got) {
      // (the 2D canvas lays that disc too since Thu 31 Dec 2026, and is handed the cusps beside the picture for it. Its list goes as far as the strips do all the same: the card's first picture stands on it, and the last px beside a cusp of the half-plane's rim have their stones from it)
      const { all, rim, disc: past } = reachesOf(got), laid = disc.chainGL();
      if (got.reach > maxReach) maxReach = got.reach;
      fromFrame = Math.max(fromFrame, laid ? rim : all);
      discs = Math.max(discs, past);
    }
    // (past 16 times the picture may stand high over a cusp, where a mirror passes whose tile lies far to the side: there the tiles are looked for as widely as a print's are)
    const marksOnly = (!!marksAlone || few || (fluidy() && !strandy())) && !(disc.deep && disc.deep() && (m.st.corners || []).includes(Infinity));
    const reach = maxReach > 0 ? maxReach : marksOnly ? 0.12 : 1.6;
    const er = Math.exp(reach + (marksOnly ? 0.15 : 0.6));
    return {
      band,
      cosA: band ? 1 : G.cosA,
      sinA: band ? 0 : G.sinA,
      maxDen: Math.max(10, (G.S * er) / (marksOnly ? 8.0 : (moving ? 2.5 : 1.0))),
      uMax: (band && G.upright ? G.H : G.W) / (2 * G.S) + er * 0.65 + 1.5,
      // (how far a band goes from the place its copy is told by, for the walk until the pane has measured it)
      reach: Math.max(reach, fromFrame),
      // (the largest disc that a stone has at a cusp: it comes into the window from a point that lies beside it, pattern.js, windowOf)
      discs,
      marksOnly, linesTo,
    };
  }

  /** In the other views the copies too small to see are left out, by the pixels a thing of size 1 has where they lie. */
  function scaleCullOf({ m, disc, preRaw, moving, paneOn, inLodStill, few, mirrorsUnder }, uhpCull, radial) {
    // (none is on the geodesic strip: along its line they are as tall at the pane's sides as in its middle)
    const wanted = m.kind === 'H' && !uhpCull && !preRaw && !paneOn && !inLodStill && !onStrip();
    const box = wanted ? disc.rect() : null;
    const Rpx = disc.Rpx ? disc.Rpx() : (box ? 0.5 * Math.min(box.width, box.height) : 0);
    if (!(wanted && Rpx > 0)) return null;
    // (in a radial view it is the scale across the radius that gives out first, and what is told apart is a tile: radialReach.
    //  The middle of a cell that is told apart may lie farther out by the cell's reach)
    if (radial) {
      const kMin = TILE_PX / radial.size;
      return { Rpx, kMin, segKMin: STRETCH_PX / radial.size, zOf: (k) => Math.cosh(radial.outTo(k) + (k > kMin ? 0 : radial.reach)) };
    }
    // (with the mirrors left out, a mirror's polygon has its corners' marks alone, and they go out where a unit has 11 px)
    if (few && (!mirrorsUnder || (m.st.mirrorDouble && !cusped(m.st)))) return { Rpx, kMin: 8, segKMin: 8 };
    return { Rpx, kMin: moving ? 0.65 : 0.25, segKMin: moving ? 0.85 : 0.35 };
  }

  return { sceneRadius, sceneEnd, walkOf };
}
