// play-ways.js — the ways Play may go on this surface: along a mirror, a handle, a glide or a cut, round a point or a cusp.
//
//   pathWays()                          the list the path's dialog shows
//   buildOrbifoldWays(m, kind, named)   { list, meta }: the ways, and what each stands for, by the number in its id; of one
//                                       kind alone, and without their names, for one who asks after a single way
//
// Which kinds of way a surface has, and what each is called, is in play-way-list.js.

import { isHalfPlane } from './plan-pattern.js';
import { featuresOf, refreshView } from './model.js';
import { scene } from './pattern.js';
import { namedPlaces, tellApart } from './gen-names.js';
import { namerOf } from './play-iso.js';
import { addCuts, addGlides, addHandles, addHoros, addMirrors, addOrbits, addSlides, plain } from './play-way-list.js';

/** A way that follows no generator of its own. */
const move = (id, title, kind, label) => ({ id, title, kind, name: plain(label, kind === 'orbit' ? 'turn' : 'slide') });
/** The surface as the picture showed it when it stood `at` { view, root }: its numbers are the same. */
const stoodAt = (m, at) => (at.root === m.st.root && at.view.every((x, i) => x === m.st.view[i]) ? m : refreshView({ ...m, st: { ...m.st, ...at } }));
/** What finds the ways of each kind (the word an id begins with); a slide's needs the handles', for it is none of theirs. */
const FINDS = { orbit: [addOrbits], horo: [addHoros], mirror: [addMirrors], handle: [addHandles], slide: [addHandles, addSlides], trans: [addHandles, addSlides], glide: [addGlides], cut: [addCuts] };

export function createPlayWays({ deps, view, weaves, getTcBase }) {
  let kept = { key: '', at: null, ways: {} };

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
  // `kind`: the ways of that kind alone, all of them where none is said. A press on Reload or on Play's key, and Play
  // itself at every frame of a surface that a slider reshapes, ask after the one way that is on, and are not made to wait
  // for the others: until Wed 23 Dec 2026 the first press on Reload of a visit to ∗642 had the whole list made, though
  // where the point ∗6 is takes none of it. `named`: with their names, which ask the picture's scene what feature each
  // generator belongs to; Play itself reads `meta` alone.
  // All that is asked of one surface is told from where the picture stood when the first was asked: which lines are near
  // its middle decides a name or a number on a wide surface (ffff has a slide.0 from one side and none from another), and
  // a way must not become another one when the list is opened.
  function buildOrbifoldWays(m, kind = '', named = true) {
    if (!m || m.kind === 'B') return { list: [], meta: null };
    const key = view.playViewKey(m), bare = `${kind} unnamed`, first = kept.key !== key;
    if (first) kept = { key, at: { view: m.st.view.slice(), root: m.st.root }, ways: {} };
    const { at, ways } = kept, had = ways[''] || ways[kind] || (!named && ways[bare]);
    if (had) return had;
    try { return (ways[named ? kind : bare] = makeWays(stoodAt(m, at), kind, named)); } catch (e) {
      // (ten deep in a cusp of o∞, in the half-plane, the numbers run out and the slides cannot be told: nothing is kept
      //  of it, so that the list opens again once the picture is somewhere else)
      kept = { key: '', at: null, ways: {} };
      if (first) throw e;
      return buildOrbifoldWays(m, kind, named);
    }
  }

  function makeWays(m, kind, named) {
    const w = begin(m, named), add = (...finds) => { for (const find of finds) if (!kind || (FINDS[kind] || []).includes(find)) find(w); };
    if (m.kind === 'H') add(addOrbits, addHoros, addMirrors, addHandles, addSlides, addGlides, addCuts);
    else if (m.kind === 'S') {
      add(addOrbits, addMirrors);
      if (!view.onMap()) w.moves.push(move('spin', 'Spin around view center', 'orbit', 'Spin'));
    } else if (w.isRosette) {
      w.moves.push(move('ccw', 'Turn counter-clockwise', 'orbit', 'CCW'), move('cw', 'Turn clockwise', 'orbit', 'CW'));
      if (view.onBall()) add(addMirrors);
    } else if (view.inRing()) {
      w.moves.push(move('cw', 'Turn clockwise around ring', 'orbit', 'CW'), move('ccw', 'Turn counter-clockwise around ring', 'orbit', 'CCW'));
    } else if (w.isFrieze) {
      if (view.onBall()) add(addOrbits);
      add(addGlides, addMirrors);
      w.moves.push(move('ccw', 'Slide left along strip', 'line', 'Left'), move('cw', 'Slide right along strip', 'line', 'Right'));
    } else {
      add(addOrbits, addMirrors, addHandles, addSlides, addGlides, addCuts);
      if (view.onBall()) w.moves.push(move('spin', 'Spin around pole axis', 'orbit', 'Spin'));
    }
    const list = [...w.points, ...w.lines, ...w.moves];
    tellApart(list.map((x) => x.name));
    for (const x of list) x.label = x.name.label;
    return { list, meta: w.meta };
  }

  /**
   * The list in the making: the surface as the picture shows it, its places, its group with its names, and what each kind
   * of way adds to. The group and the scene are made for the first who reads them: the ways round the points need neither.
   */
  function begin(m, named) {
    const places = namedPlaces(m);
    let sc = null, namer = null;
    const w = {
      m, places, weaveNow: weaves.weaveNow,
      byId: new Map(places.map((pl) => [pl.id, pl])),
      feats: featuresOf(m),
      get grp() { return getTcBase(m).grp; },
      get base() { return getTcBase(m).base; },
      get sc() { sc = sc || scene(m, 3.6, { cache: false }); return sc; },
      named(M) {
        if (!named || !M) return null;
        namer = namer || namerOf(m, w.base, w.grp);
        try { return namer.name(M); } catch { return null; }
      },
      onHalfPlane: m.kind === 'H' && isHalfPlane(deps.page.view.chartKind),
      isRosette: deps.isRosette(m),
      isFrieze: m.kind === 'E' && deps.isFrieze(m),
      laidFlat: view.euclidChart() === 'plane',                              // (a flat surface, on the plane itself)
      meta: { mirrors: [], orbits: new Map(), cuts: [], handles: [], slides: [], glides: [], horos: [] },
      points: [], lines: [], moves: [],
    };
    return w;
  }

  const pathWays = () => buildOrbifoldWays(deps.page.view.m).list.slice();

  return { buildOrbifoldWays, pathWays };
}
