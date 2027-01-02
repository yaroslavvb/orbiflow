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
//   a translation round a handle's waist, or a funnel's  the handle's name, the funnel's   o, f
// A generator that belongs to no feature (a glide reflection of 23∗, a translation through a handle) is called by the word
// for its kind, KIND_WORDS, which a row of Time + Color says of every generator.
//
// Which feature a generator belongs to is read off a scene of the surface (pattern.js), laid out round the piece: the points it
// lists for each feature, and which of them the generator keeps in place. Pure: no page, no canvas.

import { featuresOf, isCorner } from './model.js';
import { orderText } from './signature.js';
import { scene } from './pattern.js';
import { picToDomMatrix } from './fluid-domain.js';
import { evenAt, neatTile, pantsFrom } from './tree.js';
import { locate } from './tile-locate.js';
import { rootTile } from './tile-walk.js';
import { describeIso, apply3, mul3, invIso, dot3, cross3, onH } from './tc-group.js';
import { I3, ORIGIN, footOf, footOn, frameAt, inv, mcross, mdot, slideOn, tidyFar, toOrigin, unitLn } from './hyp.js';
import { isPort } from './marks.js';
import { subNum } from './sphere.js';

/** After a second, a third generator of one name: ∗2₁–∗2₂, ∗2₁–∗2₂′ (the two sides of a mirror with two corners). */
const PRIMES = ['', '′', '″', '‴'];

/** The kinds of features that are places, and what a place's title says before its name. */
const TITLES = {
  cone: 'Cone point', corner: 'Mirror corner', 'ideal-corner': 'Ideal corner', cusp: 'Cusp', port: 'Handle', funnel: 'Funnel',
  halfFunnel: 'Half-funnel', mirror: 'Mirror', cross: 'Crosscap', crown: 'Mirror',
};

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
    if (!TITLES[feat.kind]) continue;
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
    const title = `${TITLES[feat.kind]} ${feat.name}`;
    if (feat.kind === 'cone' || feat.kind === 'cusp') out.push({ ...base, f: feat.end?.f ?? feat.i, title });
    else if (isCorner(feat)) out.push({ ...base, f: feat.i, k: feat.end?.k, title });
    // (line: the number of its line in the picture. On a flat surface with two mirrors, or a mirror and a crosscap, both have the one cut there is)
    else if (feat.kind === 'port') out.push({ ...base, f: feat.i, cut: feat.cut, line: feat.end?.c, s: feat.end?.s ?? 0, title });
    else out.push({ ...base, f: feat.i, cut: feat.cut, line: feat.end?.c, title });
  }
  return out;
}

/** A handle's name from one of its ports': o⁻ and o⁺ are the two sides of the handle o. */
export const handleName = (portLabel) => String(portLabel || 'o').replace(/[⁻⁺]$/, '');

/** The shape of a generator's mark, by its kind (describeIso's type); but a turn of a known order has that order's own. */
const SHAPES = { mirror: 'mirror', turn: 'turn', roto: 'turn', slide: 'slide', glide: 'glide', limit: 'ideal' };
/**
 * What a chip draws beside a name (gen-chip.js): the shape, the order of a point's mark, and the colours.
 *   'mark'    a cone point or a corner: the crystallographer's mark of its order, in its colour
 *   'ideal'   a cusp, or a corner at infinity
 *   'mirror'  a mirror: a bar (between the colours of its two corners, where it is a side)
 *   'glide' 'slide' 'cut' 'spot'
 */
function iconOf(kind, places) {
  const colors = places.map((p) => p.color).filter(Boolean);
  return kind === 'turn' ? { shape: 'mark', order: places[0].order, colors } : { shape: SHAPES[kind], colors };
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
  let label, parts;
  if (text !== null) { label = text; parts = [{ text, color: (places[0] && places[0].color) || null }]; }
  else if (places.length === 2 && places[0].id !== places[1].id) {
    label = places[0].label + '–' + places[1].label;
    parts = [{ text: places[0].label, color: places[0].color }, { text: '–', color: null }, { text: places[1].label, color: places[1].color }];
  } else {
    label = places[0].label;
    parts = [{ text: label, color: places[0].color }];
  }
  return { kind, label, parts, icon: iconOf(kind, places), ends: places.map((p) => p.id) };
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

/**
 * The one word for each kind of generator (describeIso's type), wherever one is named or told of. Until his note of Wed 23
 * Dec 2026, 11:01, there were two tables, and a row of o∗∞∞ read "Slide translation" over "o translation": "I have slide and
 * I have translation, but I think they're both translations". The word is his. ("Slide", "roll" and "turn" are still said
 * of what the picture does as Play goes: along a mirror, a cut or a strip, and round the middle of a rosette.)
 */
export const KIND_WORDS = { mirror: 'mirror', turn: 'rotation', roto: 'rotoreflection', slide: 'translation', glide: 'glide reflection', limit: 'rotation about a cusp' };
/** Several of a kind: "3 mirrors", "2 rotations about cusps". */
export const manyOf = (word) => (word === KIND_WORDS.limit ? 'rotations about cusps' : `${word}s`);
/** With a capital, as a name or a sentence begins. */
export const capital = (s) => s[0].toUpperCase() + s.slice(1);
/**
 * The name of a generator of no feature: the word for its kind, with its number `n` where the list has several (0: the
 * only one). A turn of a known `order` has that order's mark, in no feature's colour.
 */
export function wordName(type, n = 0, order = 0) {
  const word = capital(KIND_WORDS[type] || 'generator'), label = n > 0 ? `${word} ${n}` : word;
  const icon = type === 'turn' && Number.isFinite(order) && order >= 2 ? { shape: 'mark', order, colors: [] } : { shape: SHAPES[type] || 'spot', colors: [] };
  return { kind: type, label, parts: [{ text: label, color: null }], icon, ends: [], n };
}

/**
 * The names of a list of generators ([{ M, what }], as tcGroup and tcGenSets give them), one for each: its feature's
 * name, and where it belongs to none the word for what it is, numbered where the list has several of that kind
 * (Translation 1, Translation 2). Play's list and Time + Color name the standard generators by this, and so alike.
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

/** The names of the `count` translations that a list has behind its generators, whose names are `had`. Numbered where there are two, and on from one that is among the generators, as on `∗∗`: that one keeps the name that Play's list has for it. */
export function slideNames(had, count) {
  const own = had.filter((n) => n.kind === 'slide' && !n.ends.length).length;
  return Array.from({ length: count }, (_, i) => wordName('slide', own + count > 1 ? own + i + 1 : 0));
}

// ---------------------------------------------------------------------------------------------------------------
// which feature a generator belongs to

/**
 * How far from the middle of the picture the marks are looked for that tell a name; on the hyperbolic plane from the piece's
 * own point, near it first, and farther only where a mark farther out could change the name. (Until 23 Dec 2026 it was 6 at
 * once: seventeen thousand tiles of ∗237, while a hand waited for the names of three generators that all stand by the middle.
 * The last of them is a tube's alone: on the others what these do not tell is looked for at the generator's own place, nameThere)
 */
const REACHES = { H: [2, 2.8, 3.6, 4.6, 6], E: [9], S: [2] };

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

/**
 * How many steps along the two slides of a flat surface's domain (d.e1, d.e2) bring its own piece, whose point is p0,
 * nearest the middle of the view; null where it has none (a rosette). A symmetry, and one that costs nothing.
 */
export function homeSteps(m, d, p0) {
  const V = m.st.view, det = V[0] * V[4] - V[1] * V[3];
  if (!(Math.abs(det) > 1e-12) || !d.inv || d.rosette) return null;
  // (the middle of the picture, in the plane's own coordinates)
  const cx = (-V[4] * V[2] + V[1] * V[5]) / det, cy = (V[3] * V[2] - V[0] * V[5]) / det;
  const dx = cx - p0[0], dy = cy - p0[1];
  return [Math.round(d.inv[0] * dx + d.inv[1] * dy), d.frieze ? 0 : Math.round(d.inv[2] * dx + d.inv[3] * dy)];
}
/** That many steps, as a motion of the plane. */
export const slideOf = (d, [i, j]) => [1, 0, i * d.e1[0] + j * d.e2[0], 0, 1, i * d.e1[1] + j * d.e2[1], 0, 0, 1];
/** The point that a slide of the plane is shown from, for it has no line of its own: the piece's. On most strips that lies a little beyond the edge of the band, and there the slide is shown from within it. */
export const onBand = ({ st }, p0) => { const most = 0.7 * (st.L / 2); return st.frieze && Math.abs(p0[1]) > most ? [p0[0], Math.sign(p0[1]) * most, 1] : p0; };
/**
 * The step that the slide M of the plane is shown by goes from that point to its copy, and may begin at any copy of the piece d: it is the same slide. So it is shown by the middle of the view: { steps, how far along the surface's own
 * lattice (homeSteps), and mid, where its middle is then }.
 */
export function slideShown(m, d, p0, M) {
  const [x, y] = onBand(m, p0), mid = [x + M[2] / 2, y + M[5] / 2, 1], steps = homeSteps(m, d, mid);
  return steps && { steps, mid: apply3(slideOf(d, steps), mid) };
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
  const kind = m.kind, isPlane = kind === 'H' && !m.st.elementary;
  let P = null;
  try { P = isPlane ? null : picToDomMatrix(m, base); } catch { /* the piece is not this picture's */ }
  if (isPlane ? !base.geo : !P) return none;
  const o = p0 || (kind === 'H' ? [0, 0, 1] : base.p0 || [0, 0, 1]);
  // (a generator in the piece's frame, as a motion of the picture that the marks are listed in; and the piece's own point there)
  let toPic, oPic, laid = null;
  if (isPlane) {
    // (they are listed as they lie round the piece's own point, on the shape that the piece was made of, and not as the picture stands and what a slider has made of the surface since. Until Wed 30 Dec 2026 a far mirror had the names of its
    //  corners in one place of the picture and none in the next, on one typed surface in three: the page that a link opens called the generators otherwise than the page that made it.
    //  laid(T): the surface as it lies where T has taken the piece, or another picture of it, told from the tile in the middle there: so what is near is known to its last digits)
    const { geo, domPants, C0, midInv } = base, own = { root: domPants, view: midInv ? mul3(midInv, C0) : C0 };
    const lying = (root, view) => { const st = { ...geo.st, root, view }; return { ...m, st, geo: { ...geo, st, M: pantsFrom(geo, root, view) } }; };
    laid = (T, { root, view } = own) => {
      const there = lying(root, mul3(T, view)), out = {}, t = locate(there.geo, ORIGIN, null, 400, null, 1e-7, true, null, out) || out.funnel;
      return t ? lying(t.y, neatTile(geo, evenAt(geo, t, 1))) : there;
    };
    toPic = (G) => G;
    oPic = o;
  } else if (kind === 'H') {
    const M = base.mid ? mul3(base.midInv, P.M) : P.M, Mi = invIso('H', M);
    toPic = (G) => tidyFar(mul3(Mi, mul3(G, M)));
    oPic = apply3(Mi, o);
  } else if (kind === 'E') {
    const Vi = P.Vi, V = invIso('E', Vi), steps = homeSteps(m, base, o), h = steps && (steps[0] || steps[1]) ? slideOf(base, steps) : null, hi = h ? invIso('E', h) : null;
    toPic = (G) => { const Gh = h ? mul3(h, mul3(G, hi)) : G; return mul3(V, mul3(Gh, Vi)); };
    oPic = apply3(V, h ? apply3(h, o) : o);
  } else {
    const V = P.view, Vi = invIso('S', V);
    toPic = (G) => mul3(V, mul3(G, Vi));
    oPic = apply3(V, o);
  }
  const feats = featuresOf(m), byCut = new Map();
  for (const ft of feats) if (ft.cut !== undefined && (ft.kind === 'mirror' || ft.kind === 'funnel' || ft.kind === 'cross' || ft.kind === 'halfFunnel')) byCut.set(ft.cut, ft.key);
  // The marks within each reach, listed when they are asked for; and `holds(z)`: whether every mark as high on the
  // hyperboloid as z is among them. (The widest holds all that is looked at. It is the only one for a tube. Where these say nothing yet of a generator of the plane, those round its own place do: nameThere)
  const listed = (at, reach, skipSegs = true) => {
    let sc;
    try { sc = scene(at, reach, { cache: false, skipSegs, from: laid && rootTile(at.geo) }); } catch { sc = null; }
    return { sc, pts: sc ? taggedPoints(m, sc, feats, byCut).filter((t) => byId.has(t.id)) : [] };
  };
  const reaches = laid ? REACHES.H.slice(0, -1) : kind === 'H' ? REACHES.H.slice(-1) : REACHES[kind], lists = [];
  const marksWithin = (i) => (lists[i] ||= { ...listed(laid ? laid(I3) : m, reaches[i]), holds: !laid && i === reaches.length - 1 ? () => true : (z) => z < Math.cosh(reaches[i] - 0.01) });
  const scale = kind === 'E' ? Math.max(1e-9, Math.hypot(base.e1 ? base.e1[0] : 1, base.e1 ? base.e1[1] : 0)) : 1;
  const EPS = 2e-5;

  /** How far a point of the model is from the place a turn keeps. */
  const offCentre = (p, c) => (kind === 'E' ? Math.hypot(p[0] - c[0], p[1] - c[1]) / scale
    : kind === 'S' ? 1 - Math.abs(dot3(p, c))
    : Math.max(0, -mdot(p, c) - 1));
  /** On the sphere: the circle, a mirror's or a crosscap's (`of`), whose pole is v or the point opposite. */
  const circleOf = (pts, of, v) => pts.find((t) => t.pole && byId.get(t.id).kind === of && offCentre(t.pole, v) < EPS);
  /**
   * A line of the model as { off(p), t(p), tInf(X), zInf(X) }: how far p is from it, and where along it p stands, counted
   * from the foot of the piece's own point; and how high it stands where it comes to the point X at infinity's own
   * horocycle, inside which no mirror has a corner.
   */
  function lineOf(what, oPic) {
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
      const d = dot3(oPic, n);
      let q = [oPic[0] - d * n[0], oPic[1] - d * n[1], oPic[2] - d * n[2]];
      const ql = Math.hypot(q[0], q[1], q[2]);
      // (the piece's own point right over the mirror's pole: any point of the circle is its foot)
      q = ql > 1e-9 ? [q[0] / ql, q[1] / ql, q[2] / ql] : (Math.abs(n[2]) < 0.9 ? (() => { const l = Math.hypot(n[1], n[0]); return [-n[1] / l, n[0] / l, 0]; })() : [1, 0, 0]);
      const u = cross3(n, q);
      return {
        off: (p) => Math.abs(dot3(p, n)),
        t: (p) => Math.atan2(dot3(p, u), dot3(p, q)),
        tInf: () => null,
      };
    }
    // H: n is the line's unit normal, <x, n> = 0 on it
    const s = mdot(oPic, n), raw = [oPic[0] - s * n[0], oPic[1] - s * n[1], oPic[2] - s * n[2]];
    const ql = Math.sqrt(Math.max(1e-300, -mdot(raw, raw))), q = [raw[0] / ql, raw[1] / ql, raw[2] / ql];
    // (the line's direction at q: at right angles to q and to n, for the form x² + y² − z²)
    const w = cross3(q, n), u0 = [w[0], w[1], -w[2]];
    const ul = Math.sqrt(Math.max(1e-300, mdot(u0, u0))), u = [u0[0] / ul, u0[1] / ul, u0[2] / ul];
    return {
      off: (p) => Math.abs(mdot(p, n)) / (1 + Math.abs(p[2])),
      t: (p) => Math.asinh(mdot(p, u)),
      tInf: (X) => (Math.abs(mdot(X, n)) / (1e-12 + Math.abs(X[2])) < 10 * EPS ? Math.sign(mdot(X, u)) * Infinity : null),
      zInf: (X) => { const t = Math.max(0, Math.log(-mdot(q, X))); return Math.cosh(t) * q[2] + Math.sinh(t) * Math.sign(mdot(X, u)) * u[2]; },
    };
  }

  function name(G) {
    if (!G) return null;
    let what;
    try { what = describeIso(kind, toPic(G)); } catch { return null; }
    for (let i = 0; i < reaches.length; i++) { const got = nameBy(what, marksWithin(i)); if (got !== undefined) return got; }
    return laid ? nameThere(G, what) : null;
  }
  /**
   * The name of a generator that the marks near the piece's own point do not tell: by those round its own place. That is the point that it turns about; or its line, from the foot of the piece's own point on, a step farther to either side at a
   * time, for a side of a typed surface's mirror may be eleven units long; or down its cusp the place where it goes by one unit.
   */
  function nameThere(G, what) {
    const { at } = what, own = { ...what }, isMirror = what.type === 'mirror', deep = at ? Math.max(0, Math.log(2 * G[8] - 2) / 2) : 0;
    const c = what.centre || (at ? onH([(Math.sinh(deep) * at[0]) / at[2], (Math.sinh(deep) * at[1]) / at[2]]) : footOn(oPic, what.axis)), T = toOrigin(c);
    for (const key of ['centre', 'axis', 'at']) if (what[key]) own[key] = apply3(T, what[key]);
    // (it is come to by steps of five units and less, each from the tile that the last one has come to: so what a step leaves beside the truth grows by the way that is left, and not by its square)
    const far = Math.hypot(c[0], c[1]), n = Math.ceil(Math.asinh(far) / 5), step = Math.sinh(Math.asinh(far) / n) / far;
    let here = laid(I3);
    for (let i = 0; i < n; i++) here = laid(toOrigin(onH([c[0] * step, c[1] * step])), here.st);
    const { sc, pts } = listed(here, 2.8, !isMirror);
    // (and a mirror goes on as the tile there has it, to its last digits)
    if (isMirror) own.axis = (sc?.segs || []).map(([a, b]) => unitLn(mcross(a, b))).find((l) => Math.abs(Math.abs(mdot(l, own.axis)) - 1) < 1e-6 && Math.abs(l[2]) < 1e-3) || own.axis;
    const F = own.axis ? frameAt(footOf(own.axis), [-own.axis[1], own.axis[0], 0]) : null, along = (s) => slideOn(F, inv(F), s), last = F ? 4 : 0;
    for (let i = 0, ends = [here, here]; ; i++) {
      const got = nameBy(own, { sc, pts, holds: (z) => i === last || z < Math.cosh(2.5 + 5 * i) }, ORIGIN);
      if (got !== undefined || i === last) return got ?? null;
      ends = [5, -5].map((by, k) => {
        const next = laid(along(-by), ends[k].st), back = along(by * (i + 1));
        for (const t of listed(next, 2.8).pts) pts.push(t.p ? { id: t.id, p: apply3(back, t.p) } : { id: t.id, X: apply3(back, t.X) });
        return next;
      });
    }
  }
  /** What the marks of one reach say: the name, null where it has none, or undefined where a mark farther out could change that. `from`: the foot of which point on its line the marks along it are counted from. */
  function nameBy(what, { sc, pts, holds }, from = oPic) {
    if (what.type === 'roto') {
      // (a round surface's crosscap: the turn with a reflection whose axis is the pole of the crosscap's circle, and
      //  the map to the point opposite, which is the crosscap of × itself)
      const xs = places.filter((p) => p.kind === 'cross');
      const hit = what.antipodal || !what.centre ? null : circleOf(pts, 'cross', what.centre);
      const pl = hit ? byId.get(hit.id) : xs.length === 1 ? xs[0] : null;
      return pl ? nameFrom('glide', [pl]) : null;
    }
    if (what.type === 'turn') {
      if (!what.centre) return null;
      if (!holds(what.centre[2])) return undefined;
      // (a turn of the sphere keeps two points, each the other's opposite, and they may be of two features: P3 and Q3
      //  of 332, the two ends of one axis of the tetrahedron. It is the turn of the one it goes round counter-clockwise,
      //  seen from outside, as Play's orbit of that point goes; a half turn is both's, and the first of the places has it.)
      const c = what.centre, side = kind === 'S' && Math.abs(Math.abs(what.angle) - Math.PI) > 1e-6 ? Math.sign(what.angle) : 0;
      let best = null, bi = Infinity;
      for (const t of pts) {
        if (!t.p || offCentre(t.p, c) >= EPS) continue;
        if (side && Math.sign(t.p[0] * c[0] + t.p[1] * c[1] + t.p[2] * c[2]) !== side) continue;
        const pl = byId.get(t.id), i = places.indexOf(pl);
        if (pl && (pl.kind === 'cone' || pl.kind === 'corner') && i < bi) { bi = i; best = pl; }
      }
      return best ? nameFrom('turn', [best]) : null;
    }
    if (what.type === 'limit') {
      const at = what.at;
      for (const t of pts) {
        if (!t.X) continue;
        // (two vectors of the light cone are one point at infinity where one is a multiple of the other)
        const k = at[2] / t.X[2], d = Math.hypot(at[0] - k * t.X[0], at[1] - k * t.X[1]) / (1e-12 + Math.abs(at[2]));
        const pl = d < 10 * EPS ? byId.get(t.id) : null;
        if (pl) return nameFrom('limit', [pl]);
      }
      return holds(Infinity) ? null : undefined;
    }
    if (what.type !== 'mirror' && what.type !== 'glide' && what.type !== 'slide') return null;
    if (what.type === 'slide' && kind === 'E') {
      // (a slide of the plane has no line of its own: a handle's waist is the slide along the cut's lines by the cut's own length. Until
      //  Fri 25 Dec 2026 the way from line to line was asked, the same on the square torus alone: opened from its own link none was o)
      const u = what.axis.dir;
      for (const l of (sc && sc.lines) || []) {
        if (!l.waist || !l.t) continue;
        const h = Math.hypot(l.t[0], l.t[1]) || 1, par = Math.abs((u[0] * l.t[1] - u[1] * l.t[0]) / h);
        if (par < 1e-6 && Math.abs(what.length - m.st.len) < 1e-6 * (1 + what.length)) {
          const port = places.find((p) => p.kind === 'port');
          if (port) return nameFrom('slide', places.filter((p) => p.kind === 'port' && p.cut === port.cut), handleName(port.label));
        }
      }
      return null;
    }
    const line = lineOf(what, from), on = [];
    for (const t of pts) {
      if (t.p) { if (line.off(t.p) < EPS) on.push({ pl: byId.get(t.id), t: line.t(t.p), z: t.p[2] }); }
      else if (t.X) { const ti = line.tInf(t.X); if (ti !== null) on.push({ pl: byId.get(t.id), t: ti, z: line.zInf(t.X) }); }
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
      // (what stands on one step of the glide stands on every other: when a whole step is seen, no crosscap on it is
      //  none at all, and one alone is the only one)
      const x = twoOf(['cross']), has = new Set(on.filter((e) => e.pl.kind === 'cross').map((e) => e.pl.id)).size;
      if (!holds(Infinity) && !(holds(Math.hypot(1, what.axis[2]) * Math.cosh(what.length / 2)) && (x ? has === 1 : !has))) return undefined;
      return x ? nameFrom('glide', [x]) : null;
    }
    if (what.type === 'slide') {
      // (a hyperbolic slide's line against the scene's own lines of each cut: a handle's waist, a funnel's)
      const n = what.axis;
      if (!holds(Math.hypot(1, n[2]))) return undefined;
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
      const hit = circleOf(pts, 'mirror', what.axis);
      if (hit) return nameFrom('mirror', [byId.get(hit.id)]);
    }
    const own = on.find((e) => e.pl.kind === 'mirror');
    if (own) return nameFrom('mirror', [own.pl]);
    let a = null, b = null;
    for (const e of on) {
      if (!isCorner(e.pl)) continue;
      if (e.t < 0) { if (!a || e.t > a.t) a = e; }
      else if (!b || e.t < b.t) b = e;
    }
    // (the line is seen from one of the two to the other, so no corner between them is missing)
    if (!(a && b && holds(a.z) && holds(b.z)) && !holds(Infinity)) return undefined;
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
