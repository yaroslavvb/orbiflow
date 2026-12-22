// play-ways.js — the ways Play may go on this surface: along a mirror, a handle, a glide or a cut, round a point or a cusp.
//
//   pathWays()                   the list the path's dialog shows
//   buildOrbifoldWays(m, list)   { list, meta }: the list, and what each way stands for, by the number in its id
//
// Which kinds of way a surface has, and what each is called, is in play-way-list.js.

import { isHalfPlane } from './plan-pattern.js';
import { featuresOf } from './model.js';
import { scene } from './pattern.js';
import { tellApart } from './gen-names.js';
import { namerOf } from './play-iso.js';
import { addCuts, addGlides, addHandles, addHoros, addMirrors, addOrbits, addSlides, plain } from './play-way-list.js';

/** A way that follows no generator of its own. */
const move = (id, title, kind, label) => ({ id, title, kind, name: plain(label, kind === 'orbit' ? 'turn' : 'slide') });

export function createPlayWays({ deps, view, weaves, getTcBase }) {
  let waysCache = { key: '', list: [], meta: null };

  // Play's list of paths. Each way has the name of the generator it follows (gen-names.js: the Fenchel–Nielsen name of
  // the feature it belongs to), so that a point reads the same here, in Reload's list of places and beside a generator of
  // Time + Color: his word of Thu 17 Dec 2026, "I should use the same names everywhere". Until then: "Orbit 3",
  // "Mirror A", "Handle #1". The ids are as they were (an address holds them: dir=orbit.2.1).
  // The points come first, in the order of the cut cards; then the lines.
  // "Auto", the page's own path, is no longer in the list (his note of Thu 17 Dec 2026, 11:53: "auto and origin
  // options; it's unclear what they do, maybe they need to be removed"): the path that is on is put down by pressing
  // its own key again (path-pop.js). A cut that ends on mirrors is not listed either (his note of Wed 16 Dec 2026,
  // 13:43, of ∗2223: "they look like the same thing, so why do I have cut there? Simplify this"), nor one that runs
  // along a generator the list already has (a handle's waist, a crosscap's line).
  // `wantList`: the list is wanted (the dialog's, pathWays). Play itself reads `meta` alone, at every frame of a
  // surface that a slider reshapes, and is not made to pay for the names: they ask the picture's scene which feature
  // each generator belongs to.
  function buildOrbifoldWays(m, wantList = false) {
    if (!m || m.kind === 'B') return { list: [], meta: null };
    const key = view.playViewKey(m);
    if (waysCache.key === key && (waysCache.list || !wantList)) return waysCache;
    const w = begin(m, wantList);
    if (m.kind === 'H') { addOrbits(w); addHoros(w); addMirrors(w); addHandles(w); addSlides(w); addGlides(w, weaves.weaveNow); addCuts(w); }
    else if (m.kind === 'S') {
      addOrbits(w); addMirrors(w);
      if (view.sphereChart() !== 'peirce') w.moves.push(move('spin', 'Spin around view center', 'orbit', 'Spin'));
    } else if (w.isRosette) {
      w.moves.push(move('ccw', 'Turn counter-clockwise', 'orbit', 'CCW'), move('cw', 'Turn clockwise', 'orbit', 'CW'));
      if (w.chart === 'riemann') addMirrors(w);
    } else if (w.isFrieze && w.chart === 'ring') {
      w.moves.push(move('cw', 'Turn clockwise around ring', 'orbit', 'CW'), move('ccw', 'Turn counter-clockwise around ring', 'orbit', 'CCW'));
    } else if (w.isFrieze) {
      if (w.chart === 'riemann') addOrbits(w);
      addGlides(w, weaves.weaveNow); addMirrors(w);
      w.moves.push(move('ccw', 'Slide left along strip', 'line', 'Left'), move('cw', 'Slide right along strip', 'line', 'Right'));
    } else {
      addOrbits(w); addMirrors(w); addHandles(w); addSlides(w); addGlides(w, weaves.weaveNow); addCuts(w);
      if (w.chart === 'riemann') w.moves.push(move('spin', 'Spin around pole axis', 'orbit', 'Spin'));
    }
    const list = [...w.points, ...w.lines, ...w.moves];
    tellApart(list.map((x) => x.name));
    for (const x of list) x.label = x.name.label;
    waysCache = { key, list: wantList ? list : null, meta: w.meta };
    return waysCache;
  }

  /** The list in the making: the surface as the picture shows it, its group with the names of its places, and what each kind of way adds to. */
  function begin(m, wantList) {
    const { grp, base } = getTcBase(m), sc = scene(m, 3.6, { cache: false }), namer = namerOf(m, base, grp);
    return {
      m, grp, base, sc, namer,
      places: namer.places,
      feats: featuresOf(m),
      named: (M) => { if (!wantList || !M) return null; try { return namer.name(M); } catch { return null; } },
      onHalfPlane: m.kind === 'H' && isHalfPlane(deps.page.view.chartKind),
      isRosette: deps.isRosette(m),
      isFrieze: m.kind === 'E' && deps.isFrieze(m),
      chart: view.euclidChart(),                                             // (a flat surface's)
      meta: { mirrors: [], orbits: new Map(), cuts: [], handles: [], slides: [], glides: [], horos: [] },
      points: [], lines: [], moves: [],
    };
  }

  const pathWays = () => (buildOrbifoldWays(deps.page.view.m, true).list || []).slice();

  return { buildOrbifoldWays, pathWays };
}
