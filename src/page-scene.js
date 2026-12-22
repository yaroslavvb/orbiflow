// page-scene.js — Weave, Kagome, collar, and scene building helpers extracted from page.js.

import { encode, cutsOf, COLORS } from './model.js';
import { collars, rims, scene, ribOf } from './pattern.js';
import { printOf, voronoiOutlineOf } from './prints.js';
import { weave, linesOf, bandOf, crossingsOf, rateOf } from './weave.js';
import { WEAVE, euclidGroupsOf } from './flat-weave.js';
import { groupsOf, kagomeOf, kagomeStaticStatus, kagomeStatus, rightRun, KAGOME } from './weaving.js';
import { framesOf, fixedEuclidFigures } from './commas.js';
import { straightRim, chartGeom, isRadialChart, radialSeen } from './chart.js';
import { radialAcross } from './radial-chart.js';
import { riemannConeRadius, riemannLineRadius } from './euclid-chart.js';
import { keyOf, areaOfState } from './tree.js';

export { WEAVE };
const GROW_MS = 320, SEARCH_CHEAP = 8, WEAVE_NARROW = 0.032, LOOSE_SEEN = 0.25;
const WEAVE_LOOSE = { simple: false, CUT: 1.4, FADE0: 1.15 };
const LOOSE_WIDE = { simple: false, CUT: 2.2, FADE0: 2.1 }, LOOSE_NEXT = { CUT: 1.12, FADE0: 1.02 };
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const hyp0 = (W) => W.kind === 'H' && W.lmin > 0;
const projPt = (T, C) => [T[0] * C[2] + T[1] * C[5] + T[2] * C[8], T[3] * C[2] + T[4] * C[5] + T[5] * C[8], T[6] * C[2] + T[7] * C[5] + T[8] * C[8]];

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

/** Which handles a class of the weave runs through, as bits: it crosses that handle's waist an odd number of times. */
export function throughOf(m, c) {
  if (m.kind !== 'H' || !c.word) return 0;
  let bits = 0, n = null;
  for (const [id, q] of Object.entries(m.st.cuts)) if (q.o !== undefined) { n = n || crossingsOf(m, c); if ((n[id] || 0) & 1) bits |= 1 << q.o; }
  return bits;
}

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

/** A picture with nothing in it, and no figures: what is drawn where a print has the canvas to itself. */
export const makeEmptyScene = (kind) => ({ kind, cones: [], lines: [], segs: [], glides: [], ideal: [], funnels: [], rims: [], rungs: [] });
export const EMPTY_COMMAS = { polys: [], frames: [], size: [], usesRims: [] };

/** The corners of a mirror's boundary. They are no features: in every list of a frame they stand behind the features'. */
export const mirrorCorners = (m) => (m.kind === 'H' && !m.st.mirrorDouble ? m.st.corners || [] : []);

/** The orders that a mark can have written in its ring: a cone point's, and a corner's. */
export const ordersOf = (feats) => feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0));

export function createSceneHelper(deps) {
  const wv = { W: null, at: null, memo: new Map(), born: new Map(), loose: false, timer: 0, moved: 0, pointAt: new Map(), cornerAt: new Map(), nF: 0, colors: [], last: null };
  const kgProbe = { W: null, at: '' };
  let kagomeState = null, kagomeStateKey = '';
  /**
   * The Kagome weave's status, kept. The line under the picture is told when the picture's own reading (not quiet)
   * differs from what the line was last told (kagomeSaid), and not from the reading before it: a quiet reading in
   * between (wovenKind at a pick, the page's state for a check) used to swallow the change, and the line then went on
   * saying nothing of a weave whose bands had stopped crossing.
   */
  let kagomeSaid = '';

  function kagomeKinds(wit, lit = null) {
    const m = deps.page.view.m;
    const featAt = deps.page.view.featAt;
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
        if (q.arc !== undefined) {
          const fLen = deps.page.view.feats.length;
          return COLORS[(fLen + q.arc) % COLORS.length];
        }
        return null;
      },
      wit,
      lit: lit && lit.size ? (c) => c.cut !== undefined && lit.has(String(c.cut)) : null,
      hasHandles: !!(m.st && m.st.H > 0),
    };
  }

  function setKagomeState(st, key, quiet = true) {
    kagomeState = st;
    kagomeStateKey = key;
    if (quiet || deps.page.print.kind !== 'kagome') return;
    const tag = st ? (st.ok ? 'ok' : String(st.reason)) : '';
    if (tag !== kagomeSaid) { kagomeSaid = tag; deps.say(); }
  }

  function collectWeavePts(raw, lim, hyp) {
    const pts = [], wit = [];
    for (const c of raw.cones) { const j = wv.pointAt.get(c.f); if (j !== undefined && (!hyp || c.p[2] < lim)) pts.push({ f: j, p: c.p }); }
    for (const c of raw.cusps || []) { const j = wv.pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
    if (wv.cornerAt.size) for (const c of raw.corners || []) { const j = wv.cornerAt.get(c.k); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
    if (hyp) for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
    return { pts, wit };
  }

  function emptyKagome(print, key, st) {
    if (print.kind === 'kagome') setKagomeState(st, key, false);
    wv.picked = print.kind === 'kagome' ? [] : null;
    wv.pile = print.kind === 'kagome' ? [] : null;
  }

  function evalKagomeStatus(quiet = true) {
    const m = deps.page.view.m;
    if (!m) return { ok: false, staticInfeasible: true, reason: 'no-geometry', bands: 0, crossings: 0, wAdapt: 0 };
    deps.ensureGeoFresh();
    const key = encode(m);
    if (kagomeState && kagomeStateKey === key) return kagomeState;
    const st0 = kagomeStaticStatus(m, null);
    if (st0) { setKagomeState(st0, key, quiet); return st0; }
    let W = null;
    if (wv.W && wv.at === key) {
      if (wv.loose) { const stL = kagomeStaticStatus(m, { ...wv.W, lmin: 0 }); setKagomeState(stL, key, quiet); return stL; }
      W = wv.W;
    } else {
      W = kgProbe.W && kgProbe.at === key ? kgProbe.W : weave(m, null, WEAVE);
      kgProbe.W = W; kgProbe.at = key;
      const stW = kagomeStaticStatus(m, W);
      if (stW) { setKagomeState(stW, key, quiet); return stW; }
    }
    const hyp = m.kind === 'H', R = 4.6, raw = scene(m, R);
    const k0 = hyp0(W) ? Math.min(KAGOME.W0, KAGOME.NARROW * W.lmin) : KAGOME.W0;
    const lines = hyp ? linesOf(m, W, raw.tiles || [], R) : linesOf(m, W, null, R);
    const { pts, wit } = collectWeavePts(raw, Math.cosh(R - 0.05), hyp);
    const draw = m.kind === 'E' ? linesOf(m, { ...W, opt: { ...W.opt, between: true } }, null, R) : null;
    const groups = kagomeOf(W, lines, pts, wv.nF, new Map(), { ...kagomeKinds(wit), draw, width: () => k0, rate: rateOf(m, W) });
    const st = kagomeStatus(m, W, groups);
    setKagomeState(st, key, quiet);
    return st;
  }

  /**
   * How far out the list of what is printed goes. A rim stands off its feature, so a feature out of sight still
   * reaches into the picture: with the chainmail the list goes that much farther (less one, where a ribbon is a pixel
   * wide), or pieces of rim near the edge would come and go as the picture moves.
   */
  function sceneRadius() {
    const m = deps.page.view.m;
    const disc = deps.getDisc();
    const print = deps.page.print;
    if (m.kind === 'E') return Math.min(20 / (disc.cellScale || 1), disc.radius());
    let reach = 0;
    const collar = deps.page.pane.collar;
    if (deps.strandy() && collar && m.kind === 'H') for (const p of collar) if (p && p.reach > reach) reach = p.reach;
    // On Disc/Klein with WebGL2 chainGL, include a slight outer pad so the smooth boundary fade band sits
    // right at the rim and outer Voronoi collars never pop in or out under Twist/Length sliders.
    // Use static capability (hasChainGL) + print kind rather than transient isActive() so sceneRadius
    // never toggles ±0.35 between rest and motion on 2D-rest prints (Kagome/Weave/Pebbles/Commas).
    const glPad = print.kind === 'chain' && disc.hasChainGL() && !straightRim(deps.page.view.chartKind) ? 0.35 : 0;
    // (a band, or a figure, comes into a corner of the picture from a copy whose middle is further out by its reach; and
    // the copies fade over the scene's last 0.65, chain-gl-layers.js, setFadeZUniform. While the corners lie outside the
    // disc all that happens at its rim. Zoomed in until they lie inside, it happened in the picture: on 3333 at zoom 2.5,
    // at the iPad's size, 6 of the 82 bands in sight were gone and 28 pale, until Sat 12 Dec 2026)
    if (deps.figured(print.kind)) reach = 0.83 * [...print.size, ...print.cornerSize].reduce((most, size) => (size > most ? size : most), 0);
    const corner = reach > 0 && disc.cornerAt ? disc.cornerAt() : Infinity;
    const whole = Number.isFinite(corner) ? corner + reach + 0.65 : 0;
    return Math.min(7.4, Math.max(whole, disc.radius() + Math.max(glPad, deps.strandy() ? reach - 0.65 : 0)));
  }

  function weaveOf(raw, lit) {
    const m = deps.page.view.m;
    const print = deps.page.print;
    const disc = deps.getDisc();
    const feats = deps.page.view.feats;
    const times = deps.getTimes();
    if (m.kind === 'B' || m.kind === 'S') {
      emptyKagome(print, encode(m), kagomeStaticStatus(m, null));
      return null;
    }
    const now = performance.now(), key = encode(m);
    let W = wv.W;
    if (!W || wv.at !== key) {
      const hasFunnel = m.kind === 'H' && ((m.st.F || 0) > 0 || (m.st.halfFunnels || 0) > 0);
      W = weave(m, W, hasFunnel ? { ...WEAVE, CUT: 2.35, FADE0: 1.55 } : WEAVE);
      if (W.fresh) {
        wv.memo = new Map(); wv.born = new Map(); wv.loose = false;
        const needLoose = m.kind === 'H' && !m.st.elementary && (!(W.lmin > 0) || (m.st.pants && m.st.pants.length === 1 && W.classes.length <= 1));
        if (needLoose) { const all = looseWeave(m); if (all.lmin > 0) { W = all; wv.loose = true; } }
      }
      wv.W = W; wv.at = key;
    }
    if (m.kind === 'E' && m.euclid) {
      const lines = linesOf(m, W, null, disc.radius());
      emptyKagome(print, key, kagomeStaticStatus(m, W));
      times.bands = lines.length;
      return euclidGroupsOf(W, lines, c => c.cut !== undefined && lit.has(String(c.cut)));
    }
    if (m.kind === 'H' && m.st.elementary) {
      const lines = linesOf(m, W, [], disc.radius()), half = bandOf(W, 0).half || WEAVE.W0;
      emptyKagome(print, key, kagomeStaticStatus(m, W));
      times.bands = lines.length;
      return lines.length ? [{ color: feats[0] ? feats[0].color : COLORS[0], lines: lines.map((l) => ({ n: l.n, half })), on: lit.has('1'), over: [] }] : [];
    }
    if (W.stale >= 1) {
      if ((W.walk && W.walk.ms <= SEARCH_CHEAP) || now - wv.moved > 140 || W.stale >= 3) {
        const next = weave(m, null, { was: W });
        for (const c of next.classes) if (c.born) wv.born.set(c.key, now);
        wv.W = W = next;
      } else if (!wv.timer) wv.timer = setTimeout(() => { wv.timer = 0; if (deps.woven()) deps.markDirty2AndRequest(); }, 170);
    }
    const wide = hyp0(W) ? Math.min(1, (WEAVE_NARROW * W.lmin) / (W.W0 || WEAVE.W0)) : 1;
    const k0 = print.kind === 'kagome' ? (hyp0(W) ? Math.min(KAGOME.W0, KAGOME.NARROW * W.lmin) : KAGOME.W0) : 0;
    const hyp = m.kind === 'H', R = hyp ? Math.min(sceneRadius(), disc.sightOf(k0 || (W.W0 || WEAVE.W0) * wide)) : disc.radius();
    const lines = hyp ? linesOf(m, W, raw.tiles || [], R) : linesOf(m, W, null, R);
    const { pts, wit } = collectWeavePts(raw, Math.cosh(R - 0.05), hyp);
    let growing = false;
    const grow = (k) => { const t0 = wv.born.get(k); if (t0 === undefined) return wide; const u = (now - t0) / GROW_MS; if (u >= 1) { wv.born.delete(k); return wide; } growing = true; return wide * u * u * (3 - 2 * u); };
    const kinds = { ...kagomeKinds(wit.length ? wit : null, lit), loose: wv.loose };
    let groups;
    if (print.kind === 'kagome' && wv.loose) {
      groups = []; wv.picked = []; wv.pile = [];
      setKagomeState(kagomeStaticStatus(m, { ...W, lmin: 0 }), key, false);
    } else if (print.kind === 'kagome') {
      const draw = m.kind === 'E' ? linesOf(m, { ...W, opt: { ...W.opt, between: true } }, null, R) : null;
      groups = kagomeOf(W, lines, pts, wv.nF, wv.memo, { ...kinds, draw, width: () => k0, born: wv.born.size ? (c) => grow(c.key) / (wide || 1) : null, rate: rateOf(m, W) });
      wv.picked = groups.picked;
      wv.pile = groups.filter((g) => !g.on).map((g) => ({ color: g.color, over: g.over.map((j) => groups[j].color) }));
      setKagomeState(kagomeStatus(m, W, groups), key, false);
    } else {
      groups = groupsOf(W, lines, bandOf, pts, wv.nF, wv.memo, { ...kinds, grow: wv.born.size || wide < 1 ? grow : null });
      wv.picked = null; wv.pile = null;
    }
    if (growing) deps.markDirty2AndRequest();
    times.bands = lines.length;
    wv.last = { lines, pts, wit };                                           // (for the checks: fn.weaveParts)
    return groups;
  }

  function chainOf(opts = {}) {
    const m = deps.page.view.m;
    const print = deps.page.print;
    const feats = deps.page.view.feats;
    if (m.kind === 'B') return [];
    const kind = opts.outlines ? 'outlines' : (deps.fluidy() ? 'chain' : print.kind);
    if (m.kind === 'S') {
      if (kind === 'outlines') return voronoiOutlineOf(m, print.theta);
      if (kind !== 'chain') return printOf(m, print.theta, kind);
      return collars(m, undefined, null, opts);
    }
    if (m.kind === 'E') { if (kind === 'outlines') return voronoiOutlineOf(m, print.theta); if (kind !== 'chain') return printOf(m, print.theta, kind, kind === 'pants' ? { cut: print.cut } : null); const got = collars(m, undefined, print.theta, opts); for (const p of got) if (p && p.room) { p.rib = ribOf(p.room); p.fine = true; } return got; }
    const starts = {};
    for (const x of feats) starts[x.key] = print.theta[x.i] || 0;
    // (another print of the same cells: a list of strands for every feature)
    if (kind === 'outlines') { const made = voronoiOutlineOf(m, starts); const out = feats.map((x) => made[x.key] || null); out.outlineOnly = true; return out; }
    if (kind !== 'chain') { const made = printOf(m, starts, kind, kind === 'pants' ? { cut: print.cut } : null); return made && made.byTile ? made : feats.map((x) => made[x.key] || null); }
    const got = rims(m, starts, undefined, opts);
    // (a ribbon is no wider than the gap its rim has to its neighbours': pattern.js, ribOf. A rim that is a point, a
    // cone point on another feature's line, is a dot as wide as a ribbon ever is)
    return rimsMapToCollar(got, feats);
  }

  // (marksAlone: over the folding painter's half-plane only the marks are drawn from the scene, page-loop.js, so only
  // the copies large enough to have one are walked, as for the Jets. Such a scene answers nothing else. 'ahead': they are
  // walked while nothing moves, so that the first frame of a drag finds them, and nothing that stands is touched.)
  function buildSceneForCurrent(preRaw = null, sliding = false, moving = false, allowOnlyLines = false, marksAlone = false) {
    deps.ensureGeoFresh();
    const m = deps.page.view.m;
    const moves = deps.page.view.moves;
    if (!m || m.kind === 'B') {
      const sc = { kind: 'B', cones: [], lines: [] };
      deps.setSceneState(sc, false, false, moves, m ? encode(m) : '');
      return { raw: sc, frames: [], euclidCommas: null, onlyLines: false };
    }
    if (m.kind === 'S') {
      const sc = scene(m, 2);
      deps.setSceneState(sc, false, false, moves, encode(m));
      return { raw: sc, frames: [], euclidCommas: null, onlyLines: false };
    }
    const feats = deps.page.view.feats;
    const featAt = deps.page.view.featAt;
    const disc = deps.getDisc();
    const fluid = deps.getFluid();
    const print = deps.page.print;
    const lodGov = deps.getLodGov();
    const governor = deps.getGovernor();
    const paneOn = deps.isPaneOn();
    const inLodStill = deps.isInLodStill();
    const chartKind = deps.page.view.chartKind;
    const uhpAngle = deps.page.view.uhpAngle;
    const patZoom = deps.page.view.patZoom;
    const collar = deps.page.pane.collar;
    const nF = feats.length;
    const isMD = m.kind === 'H' && !!m.st.mirrorDouble;
    const extraCorners = mirrorCorners(m);
    let rBase = sceneRadius();
    if (deps.both() && deps.page.layout.mainTab === 'surface') rBase = Math.min(rBase, 3.6);
    const fluidOn = deps.fluidy() && fluid.hasDomain();
    const slimFluid = !!(
      !inLodStill &&
      fluidOn &&
      !deps.marksOn() &&
      !deps.page.choice.sel.length &&
      deps.page.choice.active === null &&
      !deps.page.choice.pv &&
      !(m.kind === 'H' && (m.st.elementary || (m.st.F || 0) > 0 || (m.st.halfFunnels || 0) > 0)) &&
      !(m.kind === 'E' && m.euclid && m.st && (m.st.frieze || m.st.rosette))
    );
    const onlyLines = !!(allowOnlyLines && slimFluid && !preRaw);
    if (slimFluid) {
      const hasArcs = m.kind === 'H' && cutsOf(m).some((c) => c.arc !== undefined);
      rBase = Math.min(rBase, hasArcs ? 3.8 : 3.4);
    } else if (sliding && (!disc.chainGL() || lodGov.jsEma >= 6 || (governor && governor.tier >= 2))) {
      // Only trim scene radius during slider drag on slow/low-tier/2D paths using a smooth asymptotic cap
      // so fast WebGL2 Voronoi/chainmail never pops outer rings when grabbing a Twist or Length slider.
      rBase = rBase <= 4.6 ? rBase : 4.6 + 0.65 * Math.tanh((rBase - 4.6) / 0.65);
    }
    // (the band reaches as far behind a slide as before it, at the size its middle has: no side of it is left out)
    const useDirCull = m.kind === 'H' && chartKind !== 'band' && !m.st.elementary && !preRaw && !paneOn && lodGov.jsEma > 4.5 && lodGov.lod >= 0.25 && lodGov.hasDir;
    let dirCull = null;
    if (useDirCull) {
      const jsLod = lodGov.jsEma > 3.5 ? Math.min(1, (lodGov.jsEma - 3.5) / 5.0) : 0;
      const rFront = rBase;
      const rBack = Math.max(Math.min(rBase, 4.4), rBase - 0.55 * jsLod);
      dirCull = { ux: lodGov.ux, uy: lodGov.uy, rFront, rBack, zFront: Math.cosh(rFront), zBack: Math.cosh(rBack), stats: deps.getProtoStats() };
    }
    let uhpCull = null;
    if (m.kind === 'H' && !preRaw && !paneOn && straightRim(chartKind) && !inLodStill) {
      const box = disc.rect();
      if (box && box.width > 0 && box.height > 0) {
        const G = chartGeom(chartKind, box.width, box.height, uhpAngle, patZoom), band = chartKind === 'band';
        let maxReach = 0, fromFrame = 0;
        if (!marksAlone && deps.strandy() && collar) for (let i = 0; i < collar.length; i++) if (collar[i]) { if (collar[i].reach > maxReach) maxReach = collar[i].reach; fromFrame = Math.max(fromFrame, frameReach(collar[i])); }
        const marksOnly = !!marksAlone || (deps.fluidy() && !deps.strandy());
        const reach = maxReach > 0 ? maxReach : marksOnly ? 0.12 : 1.6;
        const er = Math.exp(reach + (marksOnly ? 0.15 : 0.6));
        uhpCull = {
          ...(band ? { band: true } : null),
          cosA: band ? 1 : G.cosA,
          sinA: band ? 0 : G.sinA,
          maxDen: Math.max(10, (G.S * er) / (marksOnly ? 8.0 : (moving ? 2.5 : 1.0))),
          uMax: (band && G.upright ? G.H : G.W) / (2 * G.S) + er * 0.65 + 1.5,
          // (how far a band goes from the place its copy is told by, for the walk until the pane has measured it)
          reach: Math.max(reach, fromFrame),
          ...(marksOnly ? { marksOnly: true, apart: !!marksAlone } : null),
        };
      }
    }
    if (onlyLines && !deps.fluidHasStructuralOverlay()) {
      const emptyRaw = makeEmptyScene(m.kind);
      deps.setSceneState(emptyRaw, true, true, moves, encode(m));
      return { raw: emptyRaw, frames: [], euclidCommas: null, onlyLines: true };
    }
    const skipSegs = !deps.marksOn();
    const boxSc = !preRaw && !paneOn && !inLodStill && !uhpCull && m.kind === 'H' ? disc.rect() : null;
    const RpxSc = disc.Rpx ? disc.Rpx() : (boxSc ? 0.5 * Math.min(boxSc.width, boxSc.height) : 0);
    let scaleCull = (m.kind === 'H' && !uhpCull && !preRaw && !paneOn && !inLodStill && RpxSc > 0)
      ? { Rpx: RpxSc, kMin: moving ? 0.65 : 0.25, segKMin: moving ? 0.85 : 0.35 }
      : null;
    if (scaleCull && isRadialChart(chartKind)) {
      // (a radial view, radial-chart.js: far out it is pressed thin across the radius, and a line that comes no nearer
      //  than there is a hairpin from the rim. What is told apart is a tile, so the walk goes as far as a tile is still
      //  some px wide, by the surface's own size: a large tile's neighbours are drawn out to the rim, a small tile's
      //  thousands are not laid over one another into a haze.)
      const Gr = chartGeom(chartKind, 100, 100, 0, 1), seen = radialSeen(Gr);
      const size = Math.sqrt(Math.max(0.05, areaOfState(m.st) || 1));
      const zOf = (k) => {
        const wide = (rho) => RpxSc * radialAcross(Gr.rk, Gr.ra, rho);
        if (wide(seen) >= k) return Math.cosh(seen);
        let lo = 0, hi = seen;
        for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (wide(mid) < k) hi = mid; else lo = mid; }
        return Math.max(1, Math.cosh(lo));
      };
      scaleCull = { Rpx: RpxSc, kMin: (moving ? 5 : 3) / size, segKMin: (moving ? 6 : 3.6) / size, zOf };
      // (and the scene itself ends there: the painters fade their picture out toward the scene's radius, which is to
      //  be where the walk ends and not the view's far rim)
      rBase = Math.min(rBase, Math.acosh(Math.max(zOf(scaleCull.kMin), zOf(scaleCull.segKMin))) + 0.15);
    }
    let riemannConeR = null, riemannLineR = null;
    if (m.kind === 'E') {
      const ec = deps.activeEuclidChart();
      if (deps.isFrieze(m) && ec === 'ring') rBase = Math.max(rBase, 9);
      else if (ec === 'riemann' && !deps.isFrieze(m) && !m.st?.rosette && !onlyLines && !preRaw && !slimFluid && typeof disc.euclidGeom === 'function') {
        const Ge = disc.euclidGeom();
        const coneR = riemannConeRadius(Ge);
        const lineR = riemannLineRadius(Ge);
        if (coneR > rBase) riemannConeR = coneR;
        if (lineR > rBase) riemannLineR = lineR;
      }
    }
    const sceneOpts = dirCull || uhpCull || scaleCull || onlyLines || skipSegs || riemannConeR !== null || riemannLineR !== null
      ? {
          ...(dirCull ? { dirCull } : null),
          ...(uhpCull ? { uhpCull } : null),
          ...(scaleCull ? { scaleCull } : null),
          ...(onlyLines ? { onlyLines: true } : null),
          ...(skipSegs ? { skipSegs: true } : null),
          ...(riemannConeR !== null ? { coneR: riemannConeR } : null),
          ...(riemannLineR !== null ? { lineR: riemannLineR } : null),
        }
      : null;
    const raw = preRaw || scene(m, rBase, sceneOpts);
    if (marksAlone === 'ahead') return null;
    let frames = [], euclidCommas = null;
    if (onlyLines) {
      const sc = {
        ...raw,
        cones: [],
        funnels: [],
        rims: [],
        ideal: [],
      };
      deps.setSceneState(sc, true, true, moves, encode(m));
      return { raw, frames, euclidCommas, onlyLines: true };
    }
    let sc;
    if (m.kind === 'E' && m.euclid) {
      euclidCommas = fixedEuclidFigures(m.st, deps.styleOf());
      frames = euclidCommas.frames;
      // Extended Euclidean scene ALREADY merges corners & o's center into raw.cones and keeps band rims in raw.rims!
      sc = raw;
    } else {
      frames = framesOf(m, deps.figureTheta());
      const edgeFeat = (e) => (e.s !== undefined ? featAt.get('c' + e.c + (e.s ? '+' : '-')) : null) || featAt.get('c' + e.c);
      const funnelFeat = (l, idx) => (l.s !== undefined ? featAt.get('c' + l.c + (l.s ? '+' : '-')) : null)
        || (m.kind === 'H' && m.st.elementary === 'ff' ? featAt.get(idx === 0 ? 'c1-' : 'c1+') : featAt.get('c' + l.c));
      const rawFunnels = raw.funnels;
      const funnelsOut = [];
      if (rawFunnels && rawFunnels.length) {
        for (let idx = 0; idx < rawFunnels.length; idx++) {
          const l = rawFunnels[idx], x = funnelFeat(l, idx);
          if (x) funnelsOut.push({ c: l.c, orient: l.orient || 1, n: l.n, f: x.i });
        }
      }
      const rawEdges = raw.edges;
      const rimsOut = [];
      if (rawEdges && rawEdges.length) {
        for (let i = 0; i < rawEdges.length; i++) {
          const e = rawEdges[i], x = edgeFeat(e);
          if (x) rimsOut.push({ f: x.i, T: e.F, p: e.p });
        }
      }
      const rawRows = raw.rows, rawCusps = raw.cusps, rawCorners = raw.corners;
      const hasExtraCones = (rawRows && rawRows.length) || (rawCusps && rawCusps.length) || (rawCorners && rawCorners.length);
      let conesOut = raw.cones;
      if (hasExtraCones) {
        conesOut = raw.cones.slice();
        if (rawRows && rawRows.length) {
          for (let i = 0; i < rawRows.length; i++) {
            const r = rawRows[i], x = featAt.get(keyOf(r)) || featAt.get('c' + r.c);
            if (x) conesOut.push({ f: x.i, T: r.F, p: projPt(r.F, frames[x.i] || ID), port: true });
          }
        }
        if (rawCusps && rawCusps.length) {
          for (let i = 0; i < rawCusps.length; i++) {
            const r = rawCusps[i];
            conesOut.push({ f: r.f, T: r.F, p: projPt(r.F, frames[r.f] || ID), port: true, cusp: true });
          }
        }
        if (rawCorners && rawCorners.length) {
          for (let i = 0; i < rawCorners.length; i++) {
            const c = rawCorners[i], cf = isMD ? featAt.get('k' + c.k) : null;
            conesOut.push({ f: cf ? cf.i : nF + c.k, T: c.T, p: c.p, port: true, corner: !c.ideal });
          }
        }
      }
      const rawIdeal = raw.ideal || [];
      const rawTips = raw.tips;
      let idealOut = rawIdeal;
      if (rawTips && rawTips.length) {
        idealOut = rawIdeal.slice();
        for (let i = 0; i < rawTips.length; i++) {
          const c = rawTips[i], cf = isMD ? featAt.get('k' + c.k) : null;
          idealOut.push({ f: cf ? cf.i : nF + c.k, X: c.X, tip: true });
        }
      }
      sc = {
        ...raw,
        funnels: funnelsOut,
        rims: rimsOut,
        cones: conesOut,
        ideal: idealOut,
      };
    }
    if (deps.figured(print.kind)) {
      deps.ensureCommas();
      if (print.corner.length !== extraCorners.length) deps.layCorners(extraCorners);
    }
    deps.setSceneState(sc, !!marksAlone, false, moves, encode(m));
    return { raw, frames, euclidCommas, onlyLines: false, rBase };
  }

  /** The scene as the pattern stands, made now where the one that is kept is of another surface or place, or of its lines alone. */
  function ensureScene() {
    const { page } = deps;
    if (!page.view.m) return null;
    if (!page.pane.scStale && !page.pane.scOnlyLines && page.pane.sc && page.pane.scMoves === page.view.moves && page.pane.scKey === encode(page.view.m)) return page.pane.sc;
    buildSceneForCurrent(null, false, false, false);
    return page.pane.sc;
  }
  /** Which weave the surface takes: the Kagome where its bands cross, else the plain one. */
  const wovenKind = () => (evalKagomeStatus(true).ok ? 'kagome' : 'weave');

  return {
    wv,
    kgProbe,
    getKagomeState: () => kagomeState,
    resetKagome: () => { kagomeState = null; kagomeStateKey = ''; kgProbe.W = null; kgProbe.at = ''; },
    looseWeave: () => looseWeave(deps.page.view.m),
    throughOf: (c) => throughOf(deps.page.view.m, c),
    kagomeKinds,
    setKagomeState,
    evalKagomeStatus,
    weaveOf,
    rimsMapToCollar,
    chainOf,
    sceneRadius,
    buildSceneForCurrent,
    ensureScene,
    wovenKind,
  };
}
