// page-scene-reach.js — how the scene of a frame is walked (pattern.js, scene): how far out, and which of the surface's
// copies are left out, because the picture does not show them.
//
//   sceneRadius()   how far out the list of what is printed goes; the weave's bands (page-weave.js) and the list of tiles
//                   (page-tiler.js) go as far
//   walkOf(want)    the walk for a scene that is wanted (page-scene.js, buildSceneForCurrent): its radius (rBase), the rest
//                   by the names scene() reads it by, and whether there is nothing to walk for (empty)

import { cutsOf } from './model.js';
import { chartGeom, isRadialChart, radialSeen } from './chart.js';
import { radialAcross } from './radial-chart.js';
import { riemannConeRadius, riemannLineRadius } from './euclid-chart.js';
import { areaOfState, cusped, funnelled } from './tree.js';
import { straightRim } from './chart-kinds.js';
import { usesScrollLayout } from './print-kinds.js';

/** How far the points of a feature's strands go from the middle of the frame they are given in (hyperbolic), worked out once for each. */
const frameReaches = new WeakMap();
export function frameReach(got) {
  let r = frameReaches.get(got);
  if (r === undefined) {
    let z = 1;
    for (const s of got.strands ? got : [got]) if (s) for (const q of s) if (q && q[2] > z) z = q[2];
    frameReaches.set(got, (r = Math.acosh(z)));
  }
  return r;
}

export function createPageSceneReach({
  page, getDisc, both, fluidy, strandy, figured, marksOn, isFrieze, activeEuclidChart, fluidHasStructuralOverlay, getProtoStats, printHasMirrors,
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
    const corner = reach > 0 && disc.cornerAt ? disc.cornerAt() : Infinity;
    const whole = Number.isFinite(corner) ? corner + reach + 0.65 : 0;
    return Math.min(7.4, Math.max(whole, disc.radius() + Math.max(glPad, strandy() ? reach - 0.65 : 0)));
  }

  /** (what stands in `want`: the model, buildSceneForCurrent's arguments by their names, and the page's parts as it found them) */
  function walkOf(want) {
    const { m, preRaw, disc, lodGov, governor } = want;
    let rBase = sceneRadius();
    // (a small pane beside the figure needs no more; where it paints the surface, what it leaves out is black on a handle)
    if (both() && page.layout.mainTab === 'surface' && page.print.torusMode !== 'paint') rBase = Math.min(rBase, 3.6);
    const fluidOn = fluidy() && want.fluid.hasDomain();
    const slimFluid = !want.inLodStill && fluidOn && flowAlone(m);
    const onlyLines = !!(want.allowOnlyLines && slimFluid && !preRaw);
    if (slimFluid) {
      const hasArcs = m.kind === 'H' && cutsOf(m).some((c) => c.arc !== undefined);
      rBase = Math.min(rBase, hasArcs ? 3.8 : 3.4);
    } else if (want.sliding && (!disc.chainGL() || lodGov.jsEma >= 6 || (governor && governor.tier >= 2))) {
      // Only trim scene radius during slider drag on slow/low-tier/2D paths using a smooth asymptotic cap
      // so fast WebGL2 Voronoi/chainmail never pops outer rings when grabbing a Twist or Length slider.
      rBase = rBase <= 4.6 ? rBase : 4.6 + 0.65 * Math.tanh((rBase - 4.6) / 0.65);
    }
    // (the Clocks and the Scrolls have the mirrors' lines in their own picture, page-copies.js, mirrorsUnder: the scene is of the
    // other marks then, and ends where those are too small to see. His note of Sat 19 Dec 2026, 13:05, of *238 on the band: 48 000
    // tiles and 129 000 stretches of mirror were walked at every frame that turned)
    const usual = m.kind === 'H' && !preRaw && !want.marksAlone && !want.inLodStill;
    want.mirrorsUnder = usual && marksOn() && !!(printHasMirrors && printHasMirrors());
    // (with the marks off and nothing chosen, nothing of the scene is drawn over a print that lays its own copies)
    want.few = want.mirrorsUnder || (usual && usesScrollLayout(page.print.kind) && !marksOn() && !anyChosen() && !m.st.elementary);
    const dirCull = dirCullOf(want, rBase);
    const uhpCull = uhpCullOf(want);
    if (onlyLines && !fluidHasStructuralOverlay()) return { empty: true };
    const skipSegs = !marksOn() || want.mirrorsUnder;
    const scaleCull = scaleCullOf(want, uhpCull);
    // (in a radial view the scene itself ends where the walk does: the painters fade their picture out toward the scene's
    //  radius, which is to be there and not the view's far rim)
    if (scaleCull && scaleCull.zOf) rBase = Math.min(rBase, Math.acosh(Math.max(scaleCull.zOf(scaleCull.kMin), scaleCull.zOf(scaleCull.segKMin))) + 0.15);
    let coneR = null, lineR = null;
    if (m.kind === 'E') {
      const ec = activeEuclidChart();
      if (isFrieze(m) && ec === 'ring') rBase = Math.max(rBase, 9);
      else if (ec === 'riemann' && !isFrieze(m) && !m.st?.rosette && !preRaw && !slimFluid && typeof disc.euclidGeom === 'function') {
        const Ge = disc.euclidGeom();
        coneR = riemannConeRadius(Ge);
        lineR = riemannLineRadius(Ge);
      }
    }
    return { empty: false, rBase, onlyLines, dirCull, uhpCull, scaleCull, skipSegs, coneR, lineR, mirrorsUnder: want.mirrorsUnder };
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
    // (the band reaches as far behind a slide as before it, at the size its middle has: no side of it is left out)
    const wanted = m.kind === 'H' && page.view.chartKind !== 'band' && !m.st.elementary && !preRaw && !paneOn && lodGov.jsEma > 4.5 && lodGov.lod >= 0.25 && lodGov.hasDir;
    if (!wanted) return null;
    const rBack = Math.max(Math.min(rFront, 4.4), rFront - 0.55 * Math.min(1, (lodGov.jsEma - 3.5) / 5.0));
    return { ux: lodGov.ux, uy: lodGov.uy, rFront, rBack, zFront: Math.cosh(rFront), zBack: Math.cosh(rBack), stats: getProtoStats() };
  }

  /** The half-plane and the band go on past the picture on every side: the copies out of its box are left out. */
  function uhpCullOf({ m, disc, preRaw, moving, marksAlone, paneOn, inLodStill, few }) {
    const chartKind = page.view.chartKind;
    if (!(m.kind === 'H' && !preRaw && !paneOn && straightRim(chartKind) && !inLodStill)) return null;
    const box = disc.rect();
    if (!(box && box.width > 0 && box.height > 0)) return null;
    const G = chartGeom(chartKind, box.width, box.height, page.view.uhpAngle, page.view.patZoom), band = chartKind === 'band';
    const collar = page.pane.collar;
    let maxReach = 0, fromFrame = 0;
    if (!marksAlone && strandy() && collar) for (let i = 0; i < collar.length; i++) if (collar[i]) { if (collar[i].reach > maxReach) maxReach = collar[i].reach; fromFrame = Math.max(fromFrame, frameReach(collar[i])); }
    const marksOnly = !!marksAlone || few || (fluidy() && !strandy());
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
      marksOnly, apart: !!marksAlone,
    };
  }

  /** In the other views the copies too small to see are left out, by the pixels a thing of size 1 has where they lie. */
  function scaleCullOf({ m, disc, preRaw, moving, paneOn, inLodStill, few, mirrorsUnder }, uhpCull) {
    const wanted = m.kind === 'H' && !uhpCull && !preRaw && !paneOn && !inLodStill;
    const box = wanted ? disc.rect() : null;
    const Rpx = disc.Rpx ? disc.Rpx() : (box ? 0.5 * Math.min(box.width, box.height) : 0);
    if (!(wanted && Rpx > 0)) return null;
    if (isRadialChart(page.view.chartKind)) return radialCullOf(m, Rpx, moving);
    // (with the mirrors left out, a mirror's polygon has its corners' marks alone, and they go out where a unit has 11 px)
    if (few && (!mirrorsUnder || (m.st.mirrorDouble && !cusped(m.st)))) return { Rpx, kMin: 8, segKMin: 8 };
    return { Rpx, kMin: moving ? 0.65 : 0.25, segKMin: moving ? 0.85 : 0.35 };
  }

  // (a radial view, radial-chart.js: far out it is pressed thin across the radius, and a line that comes no nearer
  //  than there is a hairpin from the rim. What is told apart is a tile, so the walk goes as far as a tile is still
  //  some px wide, by the surface's own size: a large tile's neighbours are drawn out to the rim, a small tile's
  //  thousands are not laid over one another into a haze.)
  function radialCullOf(m, Rpx, moving) {
    const Gr = chartGeom(page.view.chartKind, 100, 100, 0, 1), seen = radialSeen(Gr);
    const size = Math.sqrt(Math.max(0.05, areaOfState(m.st) || 1));
    const zOf = (k) => {
      const wide = (rho) => Rpx * radialAcross(Gr.rk, Gr.ra, rho);
      if (wide(seen) >= k) return Math.cosh(seen);
      let lo = 0, hi = seen;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (wide(mid) < k) hi = mid; else lo = mid; }
      return Math.max(1, Math.cosh(lo));
    };
    return { Rpx, kMin: (moving ? 5 : 3) / size, segKMin: (moving ? 6 : 3.6) / size, zOf };
  }

  return { sceneRadius, walkOf };
}
