// page-scene.js — the scene that a frame of the Pattern is drawn from (buildSceneForCurrent), and the strands of its print
// (chainOf). How far the scene is walked is page-scene-reach.js's to say, and what the walk found is told by features in
// scene-by-feature.js; the woven prints' bands are page-weave.js's.

import { encode } from './model.js';
import { collars, rims, scene, reachOf, ribOf } from './pattern.js';
import { printOf, voronoiOutlineOf } from './prints.js';
import { WEAVE } from './flat-weave.js';
import { dist, ORIGIN } from './hyp.js';
import { tilesAroundPoint } from './tile-walk.js';
import { chartGeom } from './chart.js';
import { cuspsSeenTo } from './marks.js';
import { framesOf, fixedEuclidFigures } from './commas.js';
import { createPageSceneReach } from './page-scene-reach.js';
import { createPageWeave } from './page-weave.js';
import { sceneByFeature, mirrorCorners } from './scene-by-feature.js';
import { createKeptMarks } from './marks-kept.js';
import { createKeptStars } from './stars-kept.js';

export { WEAVE };

/**
 * The chainmail: a rim for every feature, by its place in the list of features (pattern.js, rims): round a cone
 * point a ring, beside a handle's waist, a mirror or a crown's neck a band. Its points are counted from where the
 * feature's comma stands (which no slider jerks and no Cut moves), so that a Cut leaves it as it is.
 */
export function rimsMapToCollar(got, targetFeats) {
  return targetFeats.map((x) => {
    const r = got[x.key];
    if (!r) return null;
    const pts = r.pts;
    pts.open = r.open; pts.reach = r.reach; pts.h = r.h; pts.i0 = r.i0;
    pts.prev = r.prev; pts.next = r.next; pts.room = r.room; pts.fine = true;
    if (r.open || r.reach > 1e-6) pts.rib = ribOf(r.room);
    return pts;
  });
}

/** Where each feature's strands are counted from, by the feature's name (pattern.js, rims). */
export function startsOf(feats, theta) {
  const starts = {};
  for (const x of feats) starts[x.key] = theta[x.i] || 0;
  return starts;
}

/** A picture with nothing in it, and no figures: what is drawn where a print has the canvas to itself. */
export const makeEmptyScene = (kind) => ({ kind, cones: [], lines: [], segs: [], glides: [], ideal: [], funnels: [], rims: [], rungs: [] });
export const EMPTY_COMMAS = { polys: [], frames: [], size: [], usesRims: [] };

export function createSceneHelper(deps) {
  const {
    page, ensureGeoFresh, getDisc, getFluid, getLodGov, getGovernor, isPaneOn, isInLodStill, fluidy, figured, styleOf, figureTheta,
    ensureCommas, layCorners, setSceneState,
  } = deps;
  const { sceneRadius, sceneEnd, walkOf } = createPageSceneReach(deps);
  const marksScene = createKeptMarks(), cuspsKept = createKeptMarks(true), starsNow = createKeptStars();
  const { wv, getKagomeState, resetKagome, looseWeave, evalKagomeStatus, weaveOf, strandsWorn } = createPageWeave(deps, { sceneRadius });

  /** The strands of the print that is on, or the outlines of its cells (opts.outlines): an entry for every feature, or for every tile. */
  function chainOf(opts = {}) {
    const m = page.view.m;
    const print = page.print;
    if (m.kind === 'B') return [];
    const kind = opts.outlines ? 'outlines' : (fluidy() ? 'chain' : print.kind);
    if (m.kind !== 'H') {
      if (kind === 'outlines') return voronoiOutlineOf(m, print.theta);
      if (kind !== 'chain') return printOf(m, print.theta, kind, kind === 'pants' ? { cut: print.cut } : null);
      if (m.kind === 'S') return collars(m, undefined, null, opts);
      const got = collars(m, undefined, print.theta, opts);
      for (const p of got) if (p && p.room) { p.rib = ribOf(p.room); p.fine = true; }
      return got;
    }
    const feats = page.view.feats, starts = startsOf(feats, print.theta);
    // (a ribbon is no wider than the gap its rim has to its neighbours': pattern.js, ribOf. A rim that is a point, a
    // cone point on another feature's line, is a dot as wide as a ribbon ever is)
    if (kind === 'chain') return rimsMapToCollar(rims(m, starts, undefined, opts), feats);
    // (another print of the same cells: a list of strands for every feature)
    const made = kind === 'outlines' ? voronoiOutlineOf(m, starts) : printOf(m, starts, kind, kind === 'pants' ? { cut: print.cut } : null);
    if (made && made.byTile) return made;
    const out = feats.map((x) => made[x.key] || null);
    // (behind them the corners of a crown, where the print has something for them: scene-by-feature.js, mirrorCorners)
    if (made.k0) out.push(...mirrorCorners(m).map((_, k) => made['k' + k] || null));
    if (kind === 'outlines') out.outlineOnly = true;
    return out;
  }

  const walkNow = (want) => walkOf({ ...want, disc: getDisc(), fluid: getFluid(), lodGov: getLodGov(), governor: getGovernor(), paneOn: isPaneOn(), inLodStill: isInLodStill() });
  // (marksAlone: over the folding painter's half-plane only the marks are drawn from the scene, page-draw2-plane.js, as over the
  // Jets, which walkOf sees by itself: they are listed by marks-kept.js, moved from picture to picture. Such a scene answers
  // nothing else, and counts as stale: ensureScene makes a whole one for whoever asks. 'ahead': they are listed while nothing
  // moves, so that the first frame of a drag finds them, and nothing that stands is touched.)
  // (whole: with all that stands in it, for whoever asks it of a place: a frame of a print that is laid by tiles alone
  // has the tiles and no more, page-scene-reach.js, tilesAlone)
  function buildSceneForCurrent(preRaw = null, sliding = false, moving = false, allowOnlyLines = false, marksAlone = false, whole = false) {
    ensureGeoFresh();
    const m = page.view.m;
    const moves = page.view.moves;
    if (!m || m.kind === 'B' || m.kind === 'S') {
      const sc = m && m.kind === 'S' ? scene(m, 2) : { kind: 'B', cones: [], lines: [] };
      setSceneState(sc, false, false, moves, m ? encode(m) : '');
      return { raw: sc, frames: [], euclidCommas: null, onlyLines: false };
    }
    const want = { m, preRaw, sliding, moving, allowOnlyLines, marksAlone, whole };
    let walk = walkNow(want);
    // (a print laid by tiles has them from a list of its own. Where that has nothing, for the pane has told no window yet, they are walked with
    // all else)
    const stars = walk.stars ? starsNow(m, walk.stars) : null;
    if (walk.stars && !stars) walk = walkNow({ ...want, byTiles: true });
    if (walk.empty) {
      const raw = makeEmptyScene(m.kind);
      setSceneState(raw, true, true, moves, encode(m));
      return { raw, frames: [], euclidCommas: null, onlyLines: true };
    }
    // (over such a print the marks go to the corners of the half-plane's picture and of the band's, as it does, and not to the walk's end;
    // and where its edges come into the picture again, at the end of a pinch, they come in some at a time)
    const out = stars && walk.uhpCull ? { ...walk, rBase: Math.max(walk.rBase, stars.reach), bySteps: moving } : walk;
    const marks = walk.marksAlone ? marksScene(m, out, page.view.feats, page.view.featAt) : null;
    const raw = stars ? { ...(marks || makeEmptyScene(m.kind)), tiles: stars } : marks || preRaw || scene(m, walk.rBase, walk.tilesAlone ? { ...walk, onlyLines: true } : walk);
    if (marksAlone === 'ahead') return null;
    if (walk.onlyLines) {
      setSceneState({ ...raw, cones: [], funnels: [], rims: [], ideal: [] }, true, true, moves, encode(m));
      return { raw, frames: [], euclidCommas: null, onlyLines: true };
    }
    // Extended Euclidean scene ALREADY merges corners & o's center into raw.cones and keeps band rims in raw.rims!
    const euclidCommas = m.kind === 'E' && m.euclid ? fixedEuclidFigures(m.st, styleOf()) : null;
    const frames = euclidCommas ? euclidCommas.frames : framesOf(m, figureTheta());
    const sc = euclidCommas || marks || stars ? raw : sceneByFeature(raw, m, page.view.feats, page.view.featAt, frames);
    if (figured(page.print.kind)) {
      const corners = mirrorCorners(m);
      ensureCommas();
      if (page.print.corner.length !== corners.length) layCorners(corners);
    }
    sc.mirrorsUnder = !!walk.mirrorsUnder;
    setSceneState(sc, !!marks || !!marksAlone, walk.tilesAlone, moves, encode(m));
    return { raw, frames, euclidCommas, onlyLines: false, kept: !!(marks || stars), rBase: walk.rBase, rFade: walk.rFade };
  }

  /**
   * The cusps alone, [{ f, X }], for a picture that has all other marks in it: the folding painter has them in its picture of one piece, and those of the cusps are the pane's own (disc.js, layCusps). The tile
   * by a cusp that is nearest the picture's middle stands no farther out than the cusp itself does, and that and some more again
   */
  function cuspsNow() {
    ensureGeoFresh();
    const m = page.view.m, box = getDisc().rect(), G = chartGeom(page.view.chartKind, box.width, box.height, 0, page.view.patZoom);
    const walk = walkNow({ m, preRaw: null, sliding: false, moving: true, allowOnlyLines: false, marksAlone: true, whole: false });
    return cuspsKept(m, { ...walk, skipSegs: true, seenTo: 2.4 * cuspsSeenTo(G) }, page.view.feats, page.view.featAt).ideal;
  }

  const isWhole = () => !page.pane.scStale && !page.pane.scOnlyLines && page.pane.sc && page.pane.scMoves === page.view.moves && page.pane.scKey === encode(page.view.m);
  /** The scene as the pattern stands, made now where the one that is kept is of another surface or place, or of its lines alone. */
  function ensureScene() {
    if (!page.view.m) return null;
    if (!isWhole()) buildSceneForCurrent(null, false, false, false, false, true);
    return page.pane.sc;
  }
  /**
   * What that scene has within r of p, for a press, which is not to wait for all of it: over the Jets and the Clocks the marks are listed
   * alone, and the first right click after a slide listed the whole scene, 27 ms on ∗642 (24 Dec 2026, an Intel Mac). On a hyperbolic
   * surface the few copies round p are laid as it would lay them. (Not where some of them would be too small for it: it has their
   * mirrors by the stretches farther in. Nor with an open funnel: out in one the walk round p can miss a copy.)
   */
  function sceneRound(p, r) {
    const m = page.view.m;
    if (!m || m.kind !== 'H' || m.st.elementary || m.geo.open || isWhole()) return ensureScene();
    ensureGeoFresh();
    const walk = walkNow({ m, whole: true }), { rWalk, zSegMax } = reachOf(m.geo, walk.rBase, walk, !!walk.uhpCull);
    const tiles = dist(ORIGIN, p) + r < Math.min(rWalk, Math.acosh(zSegMax)) ? tilesAroundPoint(m.geo, p, r) : null;
    return tiles ? scene(m, walk.rBase, { ...walk, arms: 0, cache: false, tiles }) : ensureScene();
  }
  /** Which weave the surface takes: the Kagome where its bands cross, else the plain one. */
  const wovenKind = () => (evalKagomeStatus(true).ok ? 'kagome' : 'weave');

  return {
    wv, getKagomeState, resetKagome, looseWeave, evalKagomeStatus, weaveOf, strandsWorn,
    chainOf, sceneRadius, sceneEnd, buildSceneForCurrent, cuspsNow, ensureScene, sceneRound, wovenKind,
  };
}
