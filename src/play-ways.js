// play-ways.js — the ways Play may go on this surface: along a mirror, a handle, a glide or a cut, round a point or a cusp.
//
//   pathWays()                          the list the path's dialog shows
//   buildOrbifoldWays(m, kind, named)   { list, meta }: the ways, and what each stands for, by the number in its id; of one
//                                       kind alone, and without their names, for one who asks after a single way
//
// Which kinds of way a surface has, and what each is called, is in play-way-list.js.

import { isHalfPlane } from './plan-pattern.js';
import { featuresOf, recentre } from './model.js';
import { scene } from './pattern.js';
import { namedPlaces, tellApart } from './gen-names.js';
import { namerOf } from './play-iso.js';
import { addCuts, addGlides, addHandles, addHoros, addMirrors, addOrbits, addSlides, plain } from './play-way-list.js';

/** A way that follows no generator of its own. isBack: the picture goes to the left by it, or against the clock (gen-chip.js). */
const move = (id, title, kind, label, isBack = false) => { const name = plain(label, kind === 'orbit' ? 'turn' : 'slide'); if (isBack) name.icon.isBack = true; return { id, title, kind, name }; };
/** The surface as it stands at home. */
const atHome = (m) => { const home = { ...m, st: { ...m.st } }; recentre(home); return home; };
/** What finds the ways of each kind (the word an id begins with); a slide's needs the handles', for it is none of theirs. */
const FINDS = { orbit: [addOrbits], horo: [addHoros], mirror: [addMirrors], handle: [addHandles], slide: [addHandles, addSlides], trans: [addHandles, addSlides], glide: [addGlides], cut: [addCuts] };

export function createPlayWays({ deps, view, weaves, getTcBase }) {
  let kept = { key: '', home: null, ways: {} };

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
  // All of them are told from home, wherever the picture stands: the lines near its middle decide a way's name, and its
  // number too on a wide surface (ffff has a slide.0 from one side and none from another), and deep in a cusp the numbers
  // run out (ten deep in o∞ the slides could not be told, and the list did not open).
  function buildOrbifoldWays(m, kind = '', named = true) {
    if (!m || m.kind === 'B') return { list: [], meta: null };
    const key = view.playViewKey(m), bare = `${kind} unnamed`;
    if (kept.key !== key) kept = { key, home: atHome(m), ways: {} };
    const { home, ways } = kept;
    return ways[''] || ways[kind] || (!named && ways[bare]) || (ways[named ? kind : bare] = makeWays(home, kind, named));
  }

  function makeWays(m, kind, named) {
    const w = begin(m, named), add = (...finds) => { for (const find of finds) if (!kind || (FINDS[kind] || []).includes(find)) find(w); };
    const round = () => w.moves.push(move('cw', 'Turn clockwise around ring', 'orbit', 'CW'), move('ccw', 'Turn counter-clockwise around ring', 'orbit', 'CCW', true));
    // (on a tube's ring the ways that keep it closed: along its waist, which is f∗'s mirror, and round)
    if (view.onTubeRing()) { add(addMirrors, addCuts); round(); }
    else if (m.kind === 'H') add(addOrbits, addHoros, addMirrors, addHandles, addSlides, addGlides, addCuts);
    else if (m.kind === 'S') {
      add(addOrbits, addMirrors);
      if (!view.onMap()) w.moves.push(move('spin', 'Spin around view center', 'orbit', 'Spin', true));
    } else if (w.isRosette) {
      w.moves.push(move('ccw', 'Turn counter-clockwise', 'orbit', 'CCW', true), move('cw', 'Turn clockwise', 'orbit', 'CW'));
      if (view.onBall()) add(addMirrors);
    } else if (view.inRing()) round();
    else if (w.isFrieze) {
      if (view.onBall()) add(addOrbits);
      add(addGlides, addMirrors);
      w.moves.push(move('ccw', 'Slide left along strip', 'line', 'Left', true), move('cw', 'Slide right along strip', 'line', 'Right'));
    } else {
      add(addOrbits, addMirrors, addHandles, addSlides, addGlides, addCuts);
      if (view.onBall()) w.moves.push(move('spin', 'Spin around pole axis', 'orbit', 'Spin', true));
      else if (view.onInverted()) w.moves.push(move('spin', 'Spin around infinity', 'orbit', 'Spin', true));
    }
    const list = [...w.points, ...w.lines, ...w.moves], had = list.map((x) => x.name.label);
    tellApart(list.map((x) => x.name));
    // (a mark that a name got, ∗2₁–∗2₂′, is told of the way too: "Slide along the mirror ∗2₁–∗2₂′")
    list.forEach((x, i) => { x.label = x.name.label; x.title += x.label.slice(had[i].length); });
    return { list, meta: w.meta };
  }

  /**
   * The list in the making: the surface at home, its places, its group with its names, and what each kind of way adds to.
   * The group and the scene are made for the first who reads them: the ways round the points need neither.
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

  /** The arrow of Spin as one sees it now: with the clock from infinity's side, as on the inverted plane, or where a hand has turned Riemann's sphere over. (CW and CCW of a rosette have a word that says which, and mean the plane's) */
  const asSeen = (w) => (w.id === 'spin' && view.isFromUnder() ? { ...w, name: { ...w.name, icon: { ...w.name.icon, isBack: false } } } : w);
  const pathWays = () => buildOrbifoldWays(deps.page.view.m).list.map(asSeen);

  return { buildOrbifoldWays, pathWays };
}
