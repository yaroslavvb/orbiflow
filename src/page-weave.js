// page-weave.js — the Weave and the Kagome of the surface that is up: its closed geodesics, looked for anew as the surface
// changes, and laid in a scene as ribbons, colour by colour.
//
//   wv                        the weave in hand (W), the surface it was made for (at), which of its bands are growing in
//                             (born), and the points it is told apart by, which page-load.js counts with the features
//   weaveOf(raw, lit)         the ribbons in the scene `raw`, those of the cuts in `lit` lit
//   evalKagomeStatus(quiet)   has the surface a Kagome, and if not, why not
//   looseWeave(m)             a weave for a surface with no simple closed geodesic but one: those that cross themselves too
//   throughOf(m, c)           which handles a class of the weave runs through

import { encode, COLORS } from './model.js';
import { scene } from './pattern.js';
import { weave, linesOf, bandOf, crossingsOf, rateOf } from './weave.js';
import { WEAVE, euclidGroupsOf } from './flat-weave.js';
import { groupsOf, kagomeOf, kagomeStaticStatus, kagomeStatus, rightRun, KAGOME } from './weaving.js';

const GROW_MS = 320, SEARCH_CHEAP = 8, WEAVE_NARROW = 0.032, LOOSE_SEEN = 0.25;
const WEAVE_LOOSE = { simple: false, CUT: 1.4, FADE0: 1.15 };
const LOOSE_WIDE = { simple: false, CUT: 2.2, FADE0: 2.1 }, LOOSE_NEXT = { CUT: 1.12, FADE0: 1.02 };
const hyp0 = (W) => W.kind === 'H' && W.lmin > 0;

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

export function createPageWeave(deps, { sceneRadius }) {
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
  };
}
