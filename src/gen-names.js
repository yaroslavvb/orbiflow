// gen-names.js — one name for each generator of a surface, wherever one is chosen or shown.
//
// His words, typed Thu 17 Dec 2026: "I kind of like the generators chosen in the Fenchel–Nielsen. When I'm selecting
// where to center or what to orbit around, I should use the same names everywhere, similar names and similar styles
// when showing." And spoken that morning: "so I have mirror P, rotation Q, etc., so maybe reuse those terms."
//
// Until then a 3-fold point was Q3 on the cut cards and in Reload's list of places, "Orbit 3" in Play's list of paths
// and "b, 3-fold rotation" in Time + Color. Now each generator has the name of the feature it belongs to, as
// featuresOf (model.js) names it, and one chip (gen-chip.js) draws it in all three:
//   a turn about a cone point or a mirror's corner      that point's name                 P2, Q3, ∗6
//   a turn about a cusp (a horocycle)                   the cusp's name                   R∞
//   a mirror that is a feature                          its name                          ∗, ∗₁
//   a mirror along a side between two corners           the two corners                   ∗6–∗4
//   a glide along a crosscap                            the crosscap's name               ×
//   a slide round a handle's waist, or a funnel's       the handle's name, the funnel's   o, f
// A generator that belongs to no feature (a glide of ∗642, a slide across a handle) keeps the word for what it is.
//
// Which feature a generator belongs to is read off the picture's own scene: the points it lists for each feature, and
// which of them the generator keeps in place. Pure: no page, no canvas.

import { featuresOf } from './model.js';
import { orderText } from './signature.js';
import { scene } from './pattern.js';
import { picToDomMatrix } from './fluid-domain.js';
import { describeIso, apply3, mul3, invIso } from './tc-group.js';
import { mdot } from './hyp.js';
import { isPort } from './marks.js';

const SUB = '₀₁₂₃₄₅₆₇₈₉';
const subNum = (n) => String(n).split('').map((d) => SUB[Number(d)] || d).join('');
/** After a second, a third generator of one name: ∗2₁–∗2₂, ∗2₁–∗2₂′ (the two sides of a mirror with two corners). */
const PRIMES = ['', '′', '″', '‴'];

/**
 * The surface's named places, in the order of their colours: cone points, mirrors' corners (those of a mirror with
 * corners one by one), cusps, handles' ports, funnels, half-funnels, mirrors, crosscaps. Each
 * { id, kind, label, title, color, order, f?, k?, cut?, s? }: `id` is the feature's key (a crown's corner: 'k' + its number).
 * Reload's list is these (centre-pop.js); Play's and Time + Color's generators are named after them.
 */
export function namedPlaces(m) {
  const out = [];
  if (!m || m.kind === 'B') return out;
  const feats = featuresOf(m);
  const corners = (m.kind === 'H' && m.st && m.st.corners) || [];
  const crownCornerCounts = new Map();
  for (const feat of feats) {
    if (feat.kind !== 'crown' || !Array.isArray(feat.corners)) continue;
    for (const ci of feat.corners) {
      const ord = corners[ci];
      crownCornerCounts.set(ord, (crownCornerCounts.get(ord) || 0) + 1);
    }
  }
  const crownSeen = new Map();
  for (const feat of feats) {
    if (!feat || feat.kind === 'sphere') continue;
    if (feat.kind === 'end') continue;
    if (feat.kind === 'crown' && Array.isArray(feat.corners) && feat.corners.length) {
      for (let j = 0; j < feat.corners.length; j++) {
        const ci = feat.corners[j];
        const ord = corners[ci] ?? (feat.orders ? feat.orders[j] : undefined);
        const dup = (crownCornerCounts.get(ord) || 0) > 1;
        const n = (crownSeen.get(ord) || 0) + 1;
        crownSeen.set(ord, n);
        const label = '∗' + orderText(ord) + (dup ? subNum(n) : '');
        out.push({
          id: 'k' + ci,
          kind: ord === Infinity ? 'ideal-corner' : 'corner',
          k: ci,
          order: ord,
          label,
          title: ord === Infinity ? `Ideal mirror corner ${label}` : `Mirror corner ${label}`,
          color: feat.color || null,
        });
      }
      continue;
    }
    const base = {
      id: feat.key,
      kind: feat.kind,
      label: feat.name,
      color: feat.color || null,
      order: feat.order,
    };
    if (feat.kind === 'cone') {
      out.push({ ...base, f: feat.end?.f ?? feat.i, title: `Cone point ${feat.name}` });
    } else if (feat.kind === 'corner' || feat.kind === 'ideal-corner') {
      out.push({
        ...base,
        f: feat.i,
        k: feat.end?.k,
        title: feat.kind === 'ideal-corner' ? `Ideal corner ${feat.name}` : `Mirror corner ${feat.name}`,
      });
    } else if (feat.kind === 'cusp') {
      out.push({ ...base, f: feat.end?.f ?? feat.i, title: `Cusp ${feat.name}` });
    } else if (feat.kind === 'port') {
      out.push({ ...base, f: feat.i, cut: feat.cut, s: feat.end?.s ?? 0, title: `Handle ${feat.name}` });
    } else if (feat.kind === 'funnel') {
      out.push({ ...base, f: feat.i, cut: feat.cut, title: `Funnel ${feat.name}` });
    } else if (feat.kind === 'halfFunnel') {
      out.push({ ...base, f: feat.i, cut: feat.cut, title: `Half-funnel ${feat.name}` });
    } else if (feat.kind === 'mirror') {
      out.push({ ...base, f: feat.i, cut: feat.cut, title: `Mirror ${feat.name}` });
    } else if (feat.kind === 'cross') {
      out.push({ ...base, f: feat.i, cut: feat.cut, title: `Crosscap ${feat.name}` });
    } else if (feat.kind === 'crown') {
      out.push({ ...base, f: feat.i, cut: feat.cut, title: `Mirror ${feat.name}` });
    }
  }
  return out;
}

/** A handle's name from one of its ports': o⁻ and o⁺ are the two sides of the handle o. */
export const handleName = (portLabel) => String(portLabel || 'o').replace(/[⁻⁺]$/, '');

/**
 * What a chip draws beside a name (gen-chip.js): the shape, the order of a point's mark, and the colours.
 *   'mark'    a cone point or a corner: the crystallographer's mark of its order, in its colour
 *   'ideal'   a cusp, or a corner at infinity
 *   'mirror'  a mirror: a bar (between the colours of its two corners, where it is a side)
 *   'glide' 'slide' 'cut' 'spot'
 */
function iconOf(kind, places) {
  const colors = places.map((p) => p.color).filter(Boolean);
  if (kind === 'turn') return { shape: 'mark', order: places[0].order, colors };
  if (kind === 'limit') return { shape: 'ideal', colors };
  if (kind === 'mirror') return { shape: 'mirror', colors };
  if (kind === 'glide') return { shape: 'glide', colors };
  if (kind === 'slide') return { shape: 'slide', colors };
  return { shape: 'spot', colors };
}

/** The chip of a place of Reload's list: the same as the generator's that is named after it. */
export function placeIcon(pt) {
  const colors = pt && pt.color ? [pt.color] : [];
  if (!pt) return { shape: 'spot', colors };
  if ((pt.kind === 'cone' || pt.kind === 'corner') && Number.isFinite(pt.order) && pt.order >= 2) return { shape: 'mark', order: pt.order, colors };
  if (pt.kind === 'cusp' || pt.kind === 'ideal-corner') return { shape: 'ideal', colors };
  if (pt.kind === 'mirror' || pt.kind === 'crown') return { shape: 'mirror', colors };
  if (pt.kind === 'cross') return { shape: 'glide', colors };
  if (pt.kind === 'port' || pt.kind === 'funnel' || pt.kind === 'halfFunnel') return { shape: 'slide', colors };
  return { shape: 'spot', colors };
}

/** A generator's name from the places it belongs to: { kind, label, parts: [{ text, color }], icon, ends: [id…] }. */
function nameFrom(kind, places, text = null) {
  const sorted = places.slice();
  let label, parts;
  if (text !== null) { label = text; parts = [{ text, color: (places[0] && places[0].color) || null }]; }
  else if (sorted.length === 2 && sorted[0].id !== sorted[1].id) {
    label = sorted[0].label + '–' + sorted[1].label;
    parts = [{ text: sorted[0].label, color: sorted[0].color }, { text: '–', color: null }, { text: sorted[1].label, color: sorted[1].color }];
  } else {
    label = sorted[0].label;
    parts = [{ text: label, color: sorted[0].color }];
  }
  return { kind, label, parts, icon: iconOf(kind, sorted), ends: sorted.map((p) => p.id) };
}

/** Names that are one another's get a mark: the second ∗2₁–∗2₂ is ∗2₁–∗2₂′. `list`: [{ label, parts, … }], changed in place. */
export function tellApart(list) {
  const seen = new Map();
  for (const it of list) {
    if (!it || !it.label) continue;
    const n = seen.get(it.label) || 0;
    seen.set(it.label, n + 1);
    if (n > 0) {
      const mark = PRIMES[Math.min(n, PRIMES.length - 1)];
      it.parts = (it.parts || [{ text: it.label, color: null }]).concat([{ text: mark, color: null }]);
      it.label += mark;
    }
  }
  return list;
}

/** The word for a generator that belongs to no feature, and the shape of its mark: what it is. */
const WORDS = { mirror: 'Mirror', turn: 'Turn', roto: 'Rotoreflection', slide: 'Slide', glide: 'Glide', limit: 'Horocycle' };
const SHAPES = { mirror: 'mirror', turn: 'turn', roto: 'turn', slide: 'slide', glide: 'glide', limit: 'ideal' };
/**
 * The name of a generator of no feature: the word for its kind (describeIso's type), with its number `n` where the
 * list has several (0: the only one). A turn of a known `order` has that order's mark, in no feature's colour.
 */
export function wordName(type, n = 0, order = 0) {
  const word = WORDS[type] || 'Generator', label = n > 0 ? `${word} ${n}` : word;
  const icon = type === 'turn' && Number.isFinite(order) && order >= 2 ? { shape: 'mark', order, colors: [] } : { shape: SHAPES[type] || 'spot', colors: [] };
  return { kind: type, label, parts: [{ text: label, color: null }], icon, ends: [] };
}

/**
 * The names of a list of generators ([{ M, what }], as tcGroup and tcGenSets give them), one for each: its feature's
 * name, and where it belongs to none the word for what it is, numbered where the list has several of that kind
 * (Slide 1, Slide 2). Play's list and Time + Color name the standard generators by this, and so alike.
 */
export function namesOf(namer, gens) {
  const got = gens.map((g) => { try { return namer.name(g.M); } catch { return null; } });
  const bare = new Map(), at = new Map();
  gens.forEach((g, i) => { if (!got[i]) bare.set(g.what.type, (bare.get(g.what.type) || 0) + 1); });
  return tellApart(gens.map((g, i) => {
    if (got[i]) return got[i];
    const t = g.what.type, k = (at.get(t) || 0) + 1;
    at.set(t, k);
    return wordName(t, bare.get(t) > 1 ? k : 0, g.what.order);
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// which feature a generator belongs to

const SCENE_R = { H: 6, E: 9, S: 2 };

/** The scene's points, each with the place it is a copy of: { id, p } (a point of the model) or { id, X } (a point at infinity). */
function taggedPoints(m, sc, feats, byCut) {
  const out = [];
  const fin = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]);
  if (m.kind === 'H') {
    for (const c of sc.cones || []) if (!isPort(c) && fin(c.p)) out.push({ id: 'f' + c.f, p: c.p });
    for (const c of sc.corners || []) if (!c.ideal && fin(c.p)) out.push({ id: 'k' + c.k, p: c.p });
    for (const t of sc.tips || []) if (fin(t.X)) out.push({ id: 'k' + t.k, X: t.X });
    for (const i of sc.ideal || []) if (fin(i.X)) out.push({ id: i.tip && i.k !== undefined ? 'k' + i.k : 'f' + i.f, X: i.X });
    for (const r of sc.rows || []) if (fin(r.p)) out.push({ id: 'c' + r.c + (r.s ? '+' : '-'), p: r.p });
    for (const e of sc.edges || []) { const id = byCut.get(e.c); if (id && fin(e.p)) out.push({ id, p: e.p }); }
  } else {
    for (const c of sc.cones || []) { const ft = feats[c.f]; if (ft && !c.port && fin(c.p)) out.push({ id: ft.key, p: c.p }); }
    // (a round surface's mirror or crosscap is listed by its circle's pole, which is not on the circle; a flat one's by points of its line)
    for (const r of sc.rims || []) { const ft = feats[r.f]; if (ft && fin(r.p)) out.push(m.kind === 'S' ? { id: ft.key, pole: r.p } : { id: ft.key, p: r.p }); }
  }
  return out;
}

/** The symmetry (one that costs nothing) that brings the flat surface's own piece nearest the middle of the view: tc-over.js, homeMotion. */
function homeE(m, d, p0) {
  const V = m.st.view, det = V[0] * V[4] - V[1] * V[3];
  if (!(Math.abs(det) > 1e-12) || !d.inv || d.rosette) return null;
  const cx = (-V[4] * V[2] + V[1] * V[5]) / det, cy = (V[3] * V[2] - V[0] * V[5]) / det;
  const dx = cx - p0[0], dy = cy - p0[1];
  const i = Math.round(d.inv[0] * dx + d.inv[1] * dy), j = d.frieze ? 0 : Math.round(d.inv[2] * dx + d.inv[3] * dy);
  return i || j ? [1, 0, i * d.e1[0] + j * d.e2[0], 0, 1, i * d.e1[1] + j * d.e2[1], 0, 0, 1] : null;
}

/**
 * The namer of a surface's generators. `m`: the model; `base`: the surface's own piece, in whose frame the generators
 * are told (the fluid's domain, tcGroup's); `p0`: that piece's own point. Returns { places, byId, name(M) }:
 * name(M) is the name of the generator M (a matrix in the piece's frame), or null where it belongs to no feature.
 */
export function createGenNamer(m, base, p0 = null) {
  const places = namedPlaces(m), byId = new Map(places.map((p) => [p.id, p]));
  const none = { places, byId, name: () => null };
  if (!m || m.kind === 'B' || !base || base.kind !== m.kind) return none;
  const kind = m.kind;
  let P;
  try { P = picToDomMatrix(m, base); } catch { P = null; }
  if (!P) return none;
  const o = p0 || (kind === 'H' ? [0, 0, 1] : base.p0 || [0, 0, 1]);
  // (a generator in the piece's frame, as a motion of the picture; and the piece's own point there)
  let toPic, oPic;
  if (kind === 'H') {
    const M = base.mid ? mul3(base.midInv, P.M) : P.M, Mi = invIso('H', M);
    toPic = (G) => mul3(Mi, mul3(G, M));
    oPic = apply3(Mi, o);
  } else if (kind === 'E') {
    const Vi = P.Vi, V = invIso('E', Vi), h = homeE(m, base, o), hi = h ? invIso('E', h) : null;
    toPic = (G) => { const Gh = h ? mul3(h, mul3(G, hi)) : G; return mul3(V, mul3(Gh, Vi)); };
    oPic = apply3(V, h ? apply3(h, o) : o);
  } else {
    const V = P.view, Vi = invIso('S', V);
    toPic = (G) => mul3(V, mul3(G, Vi));
    oPic = apply3(V, o);
  }
  const feats = featuresOf(m), byCut = new Map();
  for (const ft of feats) if (ft.cut !== undefined && (ft.kind === 'mirror' || ft.kind === 'funnel' || ft.kind === 'cross' || ft.kind === 'halfFunnel')) byCut.set(ft.cut, ft.key);
  let pts = null, sc = null;
  const points = () => {
    if (!pts) {
      try { sc = scene(m, SCENE_R[kind], { cache: false }); } catch { sc = null; }
      pts = sc ? taggedPoints(m, sc, feats, byCut).filter((t) => byId.has(t.id)) : [];
    }
    return pts;
  };
  const scale = kind === 'E' ? Math.max(1e-9, Math.hypot(base.e1 ? base.e1[0] : 1, base.e1 ? base.e1[1] : 0)) : 1;
  const EPS = 2e-5;

  /** How far a point of the model is from the place a turn keeps. */
  const offCentre = (p, c) => (kind === 'E' ? Math.hypot(p[0] - c[0], p[1] - c[1]) / scale
    : kind === 'S' ? 1 - Math.abs(p[0] * c[0] + p[1] * c[1] + p[2] * c[2])
    : Math.max(0, -mdot(p, c) - 1));
  /** A line of the model as { off(p), t(p), tInf(X) }: how far p is from it, and where along it p stands, counted from the foot of the piece's own point. */
  function lineOf(what) {
    if (kind === 'E') {
      const at = what.axis.at, u = what.axis.dir, q = [at[0] + ((oPic[0] - at[0]) * u[0] + (oPic[1] - at[1]) * u[1]) * u[0], at[1] + ((oPic[0] - at[0]) * u[0] + (oPic[1] - at[1]) * u[1]) * u[1]];
      return {
        off: (p) => Math.abs((p[0] - at[0]) * u[1] - (p[1] - at[1]) * u[0]) / scale,
        t: (p) => ((p[0] - q[0]) * u[0] + (p[1] - q[1]) * u[1]) / scale,
        tInf: () => null,
      };
    }
    const n = what.axis;
    if (kind === 'S') {
      const d = oPic[0] * n[0] + oPic[1] * n[1] + oPic[2] * n[2];
      let q = [oPic[0] - d * n[0], oPic[1] - d * n[1], oPic[2] - d * n[2]];
      const ql = Math.hypot(q[0], q[1], q[2]);
      // (the piece's own point right over the mirror's pole: any point of the circle is its foot)
      q = ql > 1e-9 ? [q[0] / ql, q[1] / ql, q[2] / ql] : (Math.abs(n[2]) < 0.9 ? (() => { const l = Math.hypot(n[1], n[0]); return [-n[1] / l, n[0] / l, 0]; })() : [1, 0, 0]);
      const u = [n[1] * q[2] - n[2] * q[1], n[2] * q[0] - n[0] * q[2], n[0] * q[1] - n[1] * q[0]];
      return {
        off: (p) => Math.abs(p[0] * n[0] + p[1] * n[1] + p[2] * n[2]),
        t: (p) => Math.atan2(p[0] * u[0] + p[1] * u[1] + p[2] * u[2], p[0] * q[0] + p[1] * q[1] + p[2] * q[2]),
        tInf: () => null,
      };
    }
    // H: n is the line's unit normal, <x, n> = 0 on it
    const s = mdot(oPic, n), raw = [oPic[0] - s * n[0], oPic[1] - s * n[1], oPic[2] - s * n[2]];
    const ql = Math.sqrt(Math.max(1e-300, -mdot(raw, raw))), q = [raw[0] / ql, raw[1] / ql, raw[2] / ql];
    // (the line's direction at q: at right angles to q and to n, for the form x² + y² − z²)
    const w = [q[1] * n[2] - q[2] * n[1], q[2] * n[0] - q[0] * n[2], q[0] * n[1] - q[1] * n[0]], u0 = [w[0], w[1], -w[2]];
    const ul = Math.sqrt(Math.max(1e-300, mdot(u0, u0))), u = [u0[0] / ul, u0[1] / ul, u0[2] / ul];
    return {
      off: (p) => Math.abs(mdot(p, n)) / (1 + Math.abs(p[2])),
      t: (p) => Math.asinh(mdot(p, u)),
      tInf: (X) => (Math.abs(mdot(X, n)) / (1e-12 + Math.abs(X[2])) < 10 * EPS ? Math.sign(mdot(X, u)) * Infinity : null),
    };
  }

  function name(G) {
    if (!G) return null;
    let what;
    try { what = describeIso(kind, toPic(G)); } catch { return null; }
    const all = points();
    if (what.type === 'roto') {
      // (a round surface's crosscap: the turn with a reflection whose axis is the pole of the crosscap's circle, and
      //  the map to the point opposite, which is the crosscap of × itself)
      const xs = places.filter((p) => p.kind === 'cross');
      const hit = what.antipodal || !what.centre ? null : all.find((t) => t.pole && byId.get(t.id).kind === 'cross' && 1 - Math.abs(t.pole[0] * what.centre[0] + t.pole[1] * what.centre[1] + t.pole[2] * what.centre[2]) < EPS);
      const pl = hit ? byId.get(hit.id) : xs.length === 1 ? xs[0] : null;
      return pl ? nameFrom('glide', [pl]) : null;
    }
    if (what.type === 'turn') {
      if (!what.centre) return null;
      // (a turn of the sphere keeps two points, each the other's opposite, and they may be of two features: P3 and Q3
      //  of 332, the two ends of one axis of the tetrahedron. It is the turn of the one it goes round counter-clockwise,
      //  seen from outside, as Play's orbit of that point goes; a half turn is both's, and the first of the places has it.)
      const c = what.centre, side = kind === 'S' && Math.abs(Math.abs(what.angle) - Math.PI) > 1e-6 ? Math.sign(what.angle) : 0;
      let best = null, bi = Infinity;
      for (const t of all) {
        if (!t.p || offCentre(t.p, c) >= EPS) continue;
        if (side && Math.sign(t.p[0] * c[0] + t.p[1] * c[1] + t.p[2] * c[2]) !== side) continue;
        const pl = byId.get(t.id), i = places.indexOf(pl);
        if (pl && (pl.kind === 'cone' || pl.kind === 'corner') && i < bi) { bi = i; best = pl; }
      }
      return best ? nameFrom('turn', [best]) : null;
    }
    if (what.type === 'limit') {
      const at = what.at;
      for (const t of all) {
        if (!t.X) continue;
        // (two vectors of the light cone are one point at infinity where one is a multiple of the other)
        const k = at[2] / t.X[2], d = Math.hypot(at[0] - k * t.X[0], at[1] - k * t.X[1]) / (1e-12 + Math.abs(at[2]));
        const pl = d < 10 * EPS ? byId.get(t.id) : null;
        if (pl) return nameFrom('limit', [pl]);
      }
      return null;
    }
    if (what.type !== 'mirror' && what.type !== 'glide' && what.type !== 'slide') return null;
    if (what.type === 'slide' && kind === 'E') {
      // (a slide of the plane has no line of its own: a handle's waist is the slide by one step along the cut's lines)
      const u = what.axis.dir;
      for (const l of (sc && sc.lines) || []) {
        if (!l.waist || !l.t) continue;
        const h = Math.hypot(l.t[0], l.t[1]) || 1, par = Math.abs((u[0] * l.t[1] - u[1] * l.t[0]) / h);
        if (par < 1e-6 && Math.abs(what.length - (l.step || 0)) < 1e-6 * (1 + what.length)) {
          const port = places.find((p) => p.kind === 'port');
          if (port) return nameFrom('slide', places.filter((p) => p.kind === 'port' && p.cut === port.cut), handleName(port.label));
        }
      }
      return null;
    }
    const line = lineOf(what), on = [];
    for (const t of all) {
      if (t.p) { if (line.off(t.p) < EPS) on.push({ pl: byId.get(t.id), t: line.t(t.p) }); }
      else if (t.X) { const ti = line.tInf(t.X); if (ti !== null) on.push({ pl: byId.get(t.id), t: ti }); }
    }
    // (a line is a feature's own where two of the feature's points lie on it: a line that only crosses the feature
    //  has one. The slide across a handle met its waist at a listed point, and was named the waist.)
    const twoOf = (kinds) => {
      const first = new Map();
      for (const e of on) {
        if (!kinds.includes(e.pl.kind)) continue;
        const was = first.get(e.pl.id);
        if (was === undefined) first.set(e.pl.id, e.t);
        else if (Math.abs(e.t - was) > 1e-4) return e.pl;
      }
      return null;
    };
    if (what.type === 'glide') {
      const x = twoOf(['cross']);
      return x ? nameFrom('glide', [x]) : null;
    }
    if (what.type === 'slide') {
      // (a hyperbolic slide's line against the scene's own lines of each cut: a handle's waist, a funnel's)
      const n = what.axis;
      for (const l of [...((sc && sc.lines) || []), ...((sc && sc.funnels) || [])]) {
        if (l.c === undefined || !l.n || l.mirror) continue;
        const k = 1 / Math.sqrt(Math.max(1e-300, mdot(l.n, l.n))), tol = 10 * EPS * (1 + Math.abs(n[2]));
        const same = (sg) => Math.abs(sg * l.n[0] * k - n[0]) < tol && Math.abs(sg * l.n[1] * k - n[1]) < tol && Math.abs(sg * l.n[2] * k - n[2]) < tol;
        if (!same(1) && !same(-1)) continue;
        const ports = places.filter((p) => p.kind === 'port' && p.cut === l.c);
        if (ports.length) return nameFrom('slide', ports, handleName(ports[0].label));
        // (the waist of the cylinder ff is both its funnels': it has the first one's name)
        const fns = places.filter((p) => (p.kind === 'funnel' || p.kind === 'halfFunnel') && p.cut === l.c);
        if (fns.length) return { ...nameFrom('slide', [fns[0]]), ends: fns.map((p) => p.id) };
      }
      return null;
    }
    // a mirror: one that is a feature, or the side between the two corners next to the piece's own point. (A mirror
    // that is a feature meets no other mirror, or it would have a corner: one of its points on the line is enough.)
    const mirrors = places.filter((p) => p.kind === 'mirror');
    if (kind === 'S') {
      const hit = all.find((t) => t.pole && byId.get(t.id).kind === 'mirror' && 1 - Math.abs(t.pole[0] * what.axis[0] + t.pole[1] * what.axis[1] + t.pole[2] * what.axis[2]) < EPS);
      if (hit) return nameFrom('mirror', [byId.get(hit.id)]);
    }
    const own = on.find((e) => e.pl.kind === 'mirror');
    if (own) return nameFrom('mirror', [own.pl]);
    let a = null, b = null;
    for (const e of on) {
      if (e.pl.kind !== 'corner' && e.pl.kind !== 'ideal-corner') continue;
      if (e.t < 0) { if (!a || e.t > a.t) a = e; }
      else if (!b || e.t < b.t) b = e;
    }
    // (no corner on it and none of a mirror's listed points, a frieze's upright mirror: the surface's one mirror, if it has one)
    if (!a && !b) return mirrors.length === 1 ? nameFrom('mirror', [mirrors[0]]) : null;
    if (!a || !b || a.pl.id === b.pl.id) {
      // (a mirror with one corner: every side of it runs from that corner to itself, and is the mirror)
      const pl = (a || b).pl;
      return nameFrom('mirror', [pl], '∗');
    }
    const ends = [a.pl, b.pl].sort((x, y) => places.indexOf(x) - places.indexOf(y));
    return nameFrom('mirror', ends);
  }
  return { places, byId, name };
}
