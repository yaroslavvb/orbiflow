// page-weave.js — the Weave and the Kagome of the surface that is up: its closed geodesics, looked for anew as the surface
// changes, and laid in a scene as ribbons, colour by colour.
//
//   wv                        the weave in hand (W), the surface it was made for (at), which of its bands are growing in
//                             (born), and the points it is told apart by, which page-load.js counts with the features
//   weaveOf(raw, lit, inStrands)   the ribbons in the scene `raw`, those of the cuts in `lit` lit;  inStrands: as the closed shape wears them (weave-strands.js)
//   evalKagomeStatus(quiet)   has the surface a Kagome, and if not, why not
//   weaveOn(m, prev)          the weave that a picture of the surface shows, with what it takes so that bands cross at every Length and Twist (weave-across.js)
//   looseWeave(m)             a weave for a surface with no simple closed geodesic, or one alone: lines that cross themselves
//                             are let in
//   throughOf(m, c)           which handles a class of the weave runs through
//   strandsWorn()             the weave in the picture as the rails of the closed shape ask for it (strand-rails.js)

import { encode, sigOf, COLORS } from './model.js';
import { I3 } from './hyp.js';
import { scene } from './pattern.js';
import { listedRound } from './euclid-chart.js';
import { weave, linesOf, bandOf, classAlong, crossingsOf, isLone, rateOf } from './weave.js';
import { WEAVE, euclidGroupsOf, linesBetween } from './flat-weave.js';
import { wovenOn } from './weave-copies.js';
import { weaveStrands } from './weave-strands.js';
import { funnelled } from './tree.js';
import { groupsOf, kagomeOf, kagomeStaticStatus, kagomeStatus, rightRun, tellColours, KAGOME } from './weaving.js';

/** How far out the points and the lines are looked for by which the bands have their colours, where what is in hand does not settle them. (4.6 is not enough and 6.6 is: 4018ec6a.) */
const TOLD_FROM = 6.6;
const GROW_MS = 320, SEARCH_CHEAP = 8, WEAVE_NARROW = 0.032, LOOSE_SEEN = 0.25;
const WEAVE_LOOSE = { simple: false, CUT: 1.4, FADE0: 1.15 };
const LOOSE_WIDE = { simple: false, CUT: 2.2, FADE0: 2.1 }, LOOSE_NEXT = { CUT: 1.12, FADE0: 1.02 };
const hyp0 = (W) => W.kind === 'H' && W.lmin > 0;
/** By what length the bands are narrowed on a small surface: the shortest line's, and where that alone makes no weave a longer one (weave-across.js). */
const smallBy = (W) => W.unit ?? W.lmin;
/** Half the width of a Kagome's band at its fullest: no more than a share of that length (weaving.js, KAGOME). */
const kagomeWidth = (W) => (hyp0(W) ? Math.min(KAGOME.W0, KAGOME.NARROW * smallBy(W)) : KAGOME.W0);
/** A Kagome's status where the weave in hand is a loose one (looseWeave): there are no simple lines to make it of. */
const looseStatus = (m, W) => kagomeStaticStatus(m, { ...W, lmin: 0 });
/** Is a class of the weave one of the cuts in `lit`? */
const litBy = (lit) => (c) => c.cut !== undefined && lit.has(String(c.cut));

export function looseWeave(m) {
  const all = weave(m, null, { ...WEAVE, ...WEAVE_LOOSE });
  const cutsLen = Object.keys(m.st.cuts || {}).length;
  const onePants = !!(m.st && m.st.pants && m.st.pants.length === 1);
  if (!(all.lmin > 0) || m.kind !== 'H' || (cutsLen > 0 && !onePants)) return all;
  const longer = (c, W) => c.len / W.lmin > 1 + 1e-6;
  if (all.classes.some((c, k) => longer(c, all) && bandOf(all, k).half >= LOOSE_SEEN * (all.W0 || WEAVE.W0))) return all;
  const wide = weave(m, null, { ...WEAVE, ...LOOSE_WIDE });
  let x2 = Infinity;
  if (wide.lmin > 0) for (const c of wide.classes) if (longer(c, wide) && c.len / wide.lmin < x2) x2 = c.len / wide.lmin;
  if (!(x2 <= LOOSE_WIDE.FADE0)) return all;
  const next = weave(m, null, { ...WEAVE, simple: false, CUT: x2 * LOOSE_NEXT.CUT, FADE0: x2 * LOOSE_NEXT.FADE0 });
  return next.lmin > 0 ? next : all;
}

/** Where a surface has an open funnel longer lines are in as well. */
const wovenOpts = (m) => ({ ...WEAVE, woven: true, ...(m.kind === 'H' && funnelled(m.st) ? { CUT: 2.35, FADE0: 1.55 } : null) });
/** The weave of the surface m as a picture shows it; prev: the one in hand, whose lines are followed while a slider moves (W.fresh: it was of no use, and the lines were looked for anew). */
export function weaveOn(m, prev = null) {
  const W = weave(m, prev, wovenOpts(m));
  if (!W.fresh || !isLone(W)) return W;
  const all = looseWeave(m);
  return all.lmin > 0 ? all : W;
}
/** Are the lines of the weave W such as cross themselves, all of them (looseWeave)? Then there is no Kagome. (Not where one simple line alone has a band at the moment: a slider brings the second, and until it was so on Tue 29 Dec 2026 the Kagome of 23∗ went black at a stroke between Lengths 2.34 and 2.9) */
const isLoose = (W) => W.kind === 'H' && !W.elementary && (!(W.lmin > 0) || W.opt.simple === false);

/** Which handles a class of the weave runs through, as bits: it crosses that handle's waist an odd number of times. */
export function throughOf(m, c) {
  if (m.kind !== 'H' || !c.word) return 0;
  let bits = 0, n = null;
  for (const [id, q] of Object.entries(m.st.cuts)) if (q.o !== undefined) { n = n || crossingsOf(m, c); if ((n[id] || 0) & 1) bits |= 1 << q.o; }
  return bits;
}

export function createPageWeave({ page, getDisc, getTimes, ensureGeoFresh, woven, say, markDirty2AndRequest }, { sceneRadius }) {
  const wv = { W: null, at: null, memo: new Map(), born: new Map(), loose: false, timer: 0, moved: 0, took: [0, 0, 0], pointAt: new Map(), cornerAt: new Map(), nF: 0, colors: [], last: null };
  // (the weave that a question asked for, where there was none in hand)
  const kgProbe = { W: null, at: '' };
  let kagomeState = null, kagomeStateKey = '';
  /**
   * The Kagome weave's status, kept. The line under the picture is told when the picture's own reading (not quiet)
   * differs from what the line was last told (kagomeSaid), and not from the reading before it: a quiet reading in
   * between (wovenKind at a pick, the page's state for a check) used to swallow the change, and the line then went on
   * saying nothing of a weave whose bands had stopped crossing.
   */
  let kagomeSaid = '';

  function setKagomeState(st, key, quiet = true) {
    kagomeState = st;
    kagomeStateKey = key;
    if (quiet || page.print.kind !== 'kagome') return;
    const tag = st ? (st.ok ? 'ok' : String(st.reason)) : '';
    if (tag !== kagomeSaid) { kagomeSaid = tag; say(); }
  }
  function resetKagome() { kagomeState = null; kagomeStateKey = ''; kgProbe.W = null; kgProbe.at = ''; }

  /** The surface has no Kagome (st says why): none of its bands is on show. */
  function emptyKagome(print, key, st) {
    const kagome = print.kind === 'kagome';
    if (kagome) setKagomeState(st, key, false);
    wv.picked = kagome ? [] : null;
    wv.pile = kagome ? [] : null;
  }

  /** What the colours of the bands go by (weaving.js, groupsOf and kagomeOf): the points, the handles, a cut's own colour. */
  function kindsOf(wit, lit = null) {
    const m = page.view.m;
    const featAt = page.view.featAt;
    return {
      colors: wv.colors,
      // (a polygon of mirrors with no cone point inside it: a run of sides that ends at two right angles is the band that
      // parts its corners from the others, and has that colour: weaving.js, rightRun and opts.side)
      side: wv.cornerAt.size && m.kind === 'H' && m.st.mirrorDouble === 'poly' ? (on) => rightRun(on, m.st.corners || [], (k) => wv.cornerAt.get(k)) : null,
      loose: false,
      through: (c) => throughOf(m, c),
      plain: (c) => m.kind === 'H' && c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined,
      own: (c) => {
        const q = m.kind === 'H' && c.cut !== undefined ? m.st.cuts[c.cut] : null;
        if (!q) return null;
        if (q.open || q.mir !== undefined || q.crown !== undefined) {
          const x = featAt.get('c' + c.cut);
          if (x) return x.color;
        }
        // (an arc in a crown's collar parts what the crown's neck parts, or the band round the cone point inside it, and has a colour of its own. A polygon of mirrors has neither: each of its arcs parts its corners in
        // a way of its own, and has that way's colour, as every band there has. From Wed 9 to Sun 27 Dec 2026 they all had one colour: ∗22222 had two of its five bands in it, though he had asked for "different
        // colors", Fri 4 Dec, 14:19)
        if (q.arc !== undefined && m.st.mirrorDouble !== 'poly') {
          const fLen = page.view.feats.length;
          return COLORS[(fLen + q.arc) % COLORS.length];
        }
        return null;
      },
      wit,
      lit: lit && lit.size ? litBy(lit) : null,
      hasHandles: !!(m.st && m.st.H > 0),
    };
  }

  /** The place that a flat weave's lines are listed round; undefined for the plane's own middle. */
  const listedAt = (m) => (m.kind === 'E' && listedRound(getDisc()?.euclidGeom?.())) || undefined;
  /** The weave W as it lies in the scene `raw`, out to R: its lines, the points that its bands part, and the cuts' own (wit). */
  function strandsIn(m, W, raw, R) {
    const hyp = m.kind === 'H', lim = Math.cosh(R - 0.05);
    const lines = linesOf(m, W, hyp ? raw.tiles || [] : null, R, listedAt(m));
    const pts = [], wit = [];
    for (const c of raw.cones) { const j = wv.pointAt.get(c.f); if (j !== undefined && (!hyp || c.p[2] < lim)) pts.push({ f: j, p: c.p }); }
    for (const c of raw.cusps || []) { const j = wv.pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
    if (wv.cornerAt.size) for (const c of raw.corners || []) { const j = wv.cornerAt.get(c.k); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
    if (hyp) for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
    return { lines, pts, wit };
  }

  /**
   * The bands' colours, told once for each and kept (weaving.js, tellColours), where what is in hand does not settle them from a wide scene about the surface's own middle, wherever the picture stands. Past 16 times
   * from that alone: a link has the view there in six digits (page-load.js, openDeep), and by those a cone point that lies on a band's line is a little beside it, one copy to the left and another to the right.
   */
  function tellAll(m, W, strands, memo, kinds) {
    const { handles, cross, mirrors } = sigOf(m), y = m.st.pants[m.st.home] ? m.st.home : 0;
    const afar = () => strandsIn(m, W, scene(m, TOLD_FROM, { cache: false, skipSegs: true, from: { y, par: 0, M: I3.slice() } }), TOLD_FROM);
    tellColours(W, bandOf, getDisc()?.deep?.() ? null : strands, afar, wv.nF, memo, { ...kinds, divides: !handles && !cross && mirrors.length < 2 });
  }

  function kagomeIn(m, W, { lines, pts }, R, memo, kinds) {
    const k0 = kagomeWidth(W);
    const draw = m.kind === 'E' ? linesBetween(m, W, R, listedAt(m)) : null;
    return kagomeOf(W, lines, pts, wv.nF, memo, { ...kinds, draw, width: () => k0, rate: rateOf(m, W) });
  }

  function evalKagomeStatus(quiet = true) {
    const m = page.view.m;
    if (!m) return { ok: false, staticInfeasible: true, reason: 'no-geometry', bands: 0, crossings: 0, wAdapt: 0 };
    ensureGeoFresh();
    const key = encode(m);
    if (kagomeState && kagomeStateKey === key) return kagomeState;
    const st = kagomeStatusOf(m, key);
    setKagomeState(st, key, quiet);
    return st;
  }

  /** The status worked out: by the surface alone where that settles it, else by its weave, and at the last by the bands themselves. */
  function kagomeStatusOf(m, key) {
    const byKind = kagomeStaticStatus(m, null);
    if (byKind) return byKind;
    let W = wv.W;
    if (W && wv.at === key) {
      if (wv.loose) return looseStatus(m, W);
    } else {
      W = kgProbe.W && kgProbe.at === key ? kgProbe.W : weave(m, null, wovenOpts(m));
      kgProbe.W = W; kgProbe.at = key;
      const byWeave = kagomeStaticStatus(m, W);
      if (byWeave) return byWeave;
    }
    const R = 4.6, at = listedAt(m), strands = strandsIn(m, W, scene(m, R, at ? { at } : null), R), memo = new Map(), kinds = kindsOf(strands.wit);
    if (m.kind === 'H') tellAll(m, W, strands, memo, kinds);
    return kagomeStatus(m, W, kagomeIn(m, W, strands, R, memo, kinds));
  }

  function weaveOf(raw, lit, inStrands = false) {
    const m = page.view.m;
    const print = page.print;
    const disc = getDisc();
    const times = getTimes();
    if (m.kind === 'B' || m.kind === 'S') {
      emptyKagome(print, encode(m), kagomeStaticStatus(m, null));
      return null;
    }
    const now = performance.now(), key = encode(m);
    let W = weaveInHand(m, key);
    // (the flat surfaces of euclidean.js, and the hyperbolic ones with a single closed line: laid whole, and no Kagome)
    const flat = m.kind === 'E' && m.euclid;
    if (flat || (m.kind === 'H' && m.st.elementary)) {
      const lines = linesOf(m, W, flat ? null : [], disc.radius(), listedAt(m));
      emptyKagome(print, key, kagomeStaticStatus(m, W));
      times.bands = lines.length;
      return flat ? euclidGroupsOf(W, lines, litBy(lit), inStrands ? weaveStrands(m, W) : null) : oneBand(W, lines, lit);
    }
    W = lookedForAnew(m, W, now);
    const wide = hyp0(W) ? Math.min(1, (WEAVE_NARROW * smallBy(W)) / (W.W0 || WEAVE.W0)) : 1;
    const kagome = print.kind === 'kagome', half = kagome ? kagomeWidth(W) : (W.W0 || WEAVE.W0) * wide;
    const R = m.kind === 'H' ? Math.min(sceneRadius(), disc.sightOf(half)) : disc.radius();
    const strands = strandsIn(m, W, raw, R), { lines, pts, wit } = strands;
    let growing = false;
    const grow = (k) => { const t0 = wv.born.get(k); if (t0 === undefined) return wide; const u = (now - t0) / GROW_MS; if (u >= 1) { wv.born.delete(k); return wide; } growing = true; return wide * u * u * (3 - 2 * u); };
    // (each line has its colour by its place in the list where all of them cross themselves: looseWeave)
    const byPlace = W.opt?.simple === false, kinds = { ...kindsOf(wit.length ? wit : null, lit), loose: byPlace };
    if (m.kind === 'H' && !byPlace) tellAll(m, W, strands, wv.memo, kinds);
    let groups;
    if (kagome && wv.loose) {
      groups = []; wv.picked = []; wv.pile = [];
      setKagomeState(looseStatus(m, W), key, false);
    } else if (kagome) {
      groups = kagomeIn(m, W, strands, R, wv.memo, { ...kinds, born: wv.born.size ? (c) => grow(c.key) / (wide || 1) : null });
      wv.picked = groups.picked;
      wv.pile = groups.filter((g) => !g.on).map((g) => ({ color: g.color, over: g.over.map((j) => groups[j].color) }));
      setKagomeState(kagomeStatus(m, W, groups), key, false);
    } else {
      groups = groupsOf(W, lines, bandOf, pts, wv.nF, wv.memo, { ...kinds, grow: wv.born.size || wide < 1 ? grow : null });
      wv.picked = null; wv.pile = null;
    }
    if (growing) markDirty2AndRequest();
    times.bands = lines.length;
    wv.last = strands;                                                       // (for the checks: fn.weaveParts)
    return groups;
  }

  /** The surface's weave: the one in hand, or that one carried to where the surface's sliders stand now, or a new one. */
  function weaveInHand(m, key) {
    if (wv.W && wv.at === key) return wv.W;
    const W = weaveOn(m, wv.W);
    if (W.fresh) { wv.memo = new Map(); wv.born = new Map(); wv.took = [0, 0, 0]; }
    wv.at = key;
    return taken(W);
  }
  /** The weave W is the one in hand. took: what the last three searches took, in ms. */
  const taken = (W) => { wv.W = W; wv.loose = isLoose(W); if (W.fresh && W.walk) wv.took = [W.walk.ms, wv.took[0], wv.took[1]]; return W; };

  /** A weave carried too far (stale) is looked for anew: now, where that is quick or the slider has stopped, else soon. */
  function lookedForAnew(m, W, now) {
    if (!(W.stale >= 1)) return W;
    // (quick, by the quickest of the last three: the first ones of a visit take some times as long as those that follow, and so does one now and then that something else ran beside)
    if (Math.min(...wv.took) <= SEARCH_CHEAP || now - wv.moved > 140 || W.stale >= 3) {
      const next = weave(m, null, { was: W });
      for (const c of next.classes) if (c.born) wv.born.set(c.key, now);
      return taken(next);
    }
    if (!wv.timer) wv.timer = setTimeout(() => { wv.timer = 0; if (woven()) markDirty2AndRequest(); }, 170);
    return W;
  }

  function oneBand(W, lines, lit) {
    if (!lines.length) return [];
    const half = bandOf(W, 0).half || WEAVE.W0, feats = page.view.feats;
    return [{ color: feats[0] ? feats[0].color : COLORS[0], lines: lines.map((l) => ({ n: l.n, half })), on: lit.has('1'), over: [] }];
  }

  /**
   * The weave W that the print has on, which class of it runs through two places of the pattern, and how much of its full width that has in the picture: along a mirror the rail of the closed shape makes room for it (strand-rails.js).
   * null where the surface has none. (wv.picked: some of them alone are in the picture, as in the Kagome)
   */
  function strandsWorn() {
    ensureGeoFresh();
    const m = page.view.m, W = m.kind === 'H' ? weaveInHand(m, encode(m)) : wovenOn(m);
    if (!W) return null;
    const some = wv.picked && m.kind === 'H' && !m.st.elementary ? new Map(wv.picked.flatMap(({ classes }) => classes.map((c) => [c.key, c.drawn]))) : null;
    return { W, along: (x, y) => classAlong(m, W, x, y), much: (k) => (W.bands ? 1 : some ? some.get(W.classes[k].key) ?? 0 : bandOf(W, k).half / W.W0) };
  }

  return { wv, getKagomeState: () => kagomeState, resetKagome, looseWeave: () => looseWeave(page.view.m), evalKagomeStatus, weaveOf, strandsWorn };
}
