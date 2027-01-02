// play-way-matrix.js — the generator a way of Play follows, and a named place's own: the matrix that Reload, Time + Color
// and the list of ways light and centre on.
//
//   wayMatrix(id), wayTarget(id), wayPlace(id)   of a way: its generator, where that is in the picture, the place it is named after
//   mirrorWay(R)                                 the way along the mirror that the reflection R of the picture is in
//   placeMatrix(id)                              of a place
//   isoTargetOf(kind, what)                      where an isometry has its middle (tc-group.js, describeIso)

import { rodrigues } from './gl-math.js';
import { frameOfLine } from './play-line.js';
import { parseWayDir } from './play-path.js';
import { FLIP_Y, footOn, ORIGIN, horoFoot, slide, slideOn, turnAbout, unitPt, mul, tx, slideRound } from './hyp.js';
import { bandPlayLine } from './band-line.js';
import { rosetteMiddle } from './euclid-rosette.js';
import { isCorner } from './model.js';
import { picToDomMatrix } from './fluid-domain.js';
import { describeIso, mul3, invIso, onH } from './tc-group.js';
import { namesOf, namedPlaces } from './gen-names.js';
import { genSetsOf, namerOf, seenIso, toDomIso } from './play-iso.js';
import { cuspNear, horoFeature, itemOf, mirrorNear, nearestOf } from './play-way-near.js';
import { copyNear } from './place-target.js';

/** Target point (and hyperbolic centering slide) for a described isometry (`describeIso`). */
export function isoTargetOf(kind, what, { withLimit = false } = {}) {
  if (!what) return null;
  const fin = (q) => Array.isArray(q) && q.every(Number.isFinite);
  if (kind === 'H') {
    const raw = what.type === 'turn' ? what.centre
      : (what.type === 'mirror' || what.type === 'glide' || what.type === 'slide') && what.axis ? footOn(ORIGIN, what.axis)
        : withLimit && what.type === 'limit' && fin(what.centre) ? horoFoot(ORIGIN, what.centre) : null;
    if (!fin(raw)) return null;
    // (onto the sheet: the centre of ∗238's 8-fold turn came out at z = 1 − 1e-16, which is no point of the plane)
    const p = onH(raw);
    return { kind: 'H', p, S: slide(p, ORIGIN) };
  }
  if (kind === 'E') {
    if (what.type === 'turn' && fin(what.centre)) return { kind: 'E', p: [what.centre[0], what.centre[1], 1] };
    const ax = what.axis;
    if ((what.type === 'mirror' || what.type === 'glide') && ax && fin(ax.at) && fin(ax.dir)) {
      const t = -(ax.at[0] * ax.dir[0] + ax.at[1] * ax.dir[1]);
      return { kind: 'E', p: [ax.at[0] + t * ax.dir[0], ax.at[1] + t * ax.dir[1], 1] };
    }
    return null;
  }
  if (kind === 'S') {
    if ((what.type === 'turn' || what.type === 'roto') && fin(what.centre)) {
      const c = what.centre;
      return { kind: 'S', p: c[2] >= 0 ? c.slice() : [-c[0], -c[1], -c[2]] };
    }
    if (what.type === 'mirror' && fin(what.axis)) {
      // (the point of the mirror's circle nearest the middle of the view; the rim itself where the mirror is the rim)
      const n = what.axis, q = [-n[2] * n[0], -n[2] * n[1], 1 - n[2] * n[2]], l = Math.hypot(q[0], q[1], q[2]);
      return { kind: 'S', p: l > 1e-6 ? [q[0] / l, q[1] / l, q[2] / l] : [1, 0, 0] };
    }
  }
  return null;
}

/** What a place's own generator is: a turn about a point, a horocycle about a point at infinity, the mirror, a glide along a crosscap, a slide round a waist. */
const PLACE_GEN = { cone: 'turn', corner: 'turn', cusp: 'limit', 'ideal-corner': 'limit', mirror: 'mirror', crown: 'mirror', cross: 'glide', port: 'slide', funnel: 'slide', halfFunnel: 'slide' };
/** The kinds of way that follow such a generator, in the order of Play's list. */
const WAYS_BY = { turn: ['orbit'], limit: ['horo'], mirror: ['mirror'], slide: ['handle', 'slide', 'cut'], glide: ['glide', 'cut'] };

/** The turn that a point of order n has, as the picture shows it: by one n-th of a turn about it. */
function turnAt(m, { p, order }) {
  const a = (2 * Math.PI) / order;
  if (m.kind === 'H') return turnAbout(unitPt(p), a);
  if (m.kind === 'E') {
    const c = Math.cos(a), s = Math.sin(a), [px, py] = p;
    return [c, -s, px - c * px + s * py, s, c, py - s * px - c * py, 0, 0, 1];
  }
  const l = Math.hypot(p[0], p[1], p[2]) || 1;
  return rodrigues((p[0] / l) * a, (p[1] / l) * a, (p[2] / l) * a);
}

/** The glide along the picture's own axis (play-way-near.js, glideNear). */
function glideAt(m, near) {
  if (m.kind === 'H') {
    const { F, Fi } = frameOfLine(near.n);
    return mul(F, mul(tx(near.len), mul(FLIP_Y, Fi)));
  }
  const [ux, uy] = near.t, step = near.step || 1, px = near.p ? near.p[0] : 0, py = near.p ? near.p[1] : 0;
  const T0 = [1, 0, -px, 0, 1, -py, 0, 0, 1], T1 = [1, 0, px, 0, 1, py, 0, 0, 1];
  const M0 = [ux * ux - uy * uy, 2 * ux * uy, step * ux, 2 * ux * uy, uy * uy - ux * ux, step * uy, 0, 0, 1];
  return mul3(T1, mul3(M0, T0));
}

/** The mirror of a rosette that has that direction: all of them go through its point. */
function rosetteMirror(m, { dir: [u, v] }) {
  const [x, y] = rosetteMiddle(m.st.view), a = u * u - v * v, b = 2 * u * v;
  return [a, b, x - a * x - b * y, b, -a, y - b * x + a * y, 0, 0, 1];
}

/** Once along a cut, the way Play goes along it. */
function slideAlong(m, cut) {
  if (m.kind === 'H') {
    const len = cut.len > 0 ? (cut.isArc || m.st.mirrorDouble ? 2 * cut.len : cut.len) : 1;
    return slideOn(cut.F, cut.Fi, len);
  }
  const len = cut.len > 0 ? cut.len : 1;
  return [1, 0, cut.t[0] * len, 0, 1, cut.t[1] * len, 0, 0, 1];
}

/** The horocycle about the cusp nearest the middle, the feature f's or any. */
function horoAt(m, f) {
  let at = cuspNear(m, f);
  // (no cusp, and the way is listed all the same: the surface's point at infinity is a mirror's corner, ∗∞ of ∗23∞)
  if (!at && f === null && (m.st.corners || []).includes(Infinity)) at = copyNear(m, 6, (sc) => nearestOf(sc.tips, (c) => (c.X.every(Number.isFinite) ? c.X[2] : Infinity)));
  return at ? slideRound(at.X, 1) : null;
}

/** Does the group of the generators `gens` carry the reflection A to the reflection B? Looked for among A's images whose lines come about as near the middle as B's. */
function carriesTo(kind, gens, A, B) {
  const same = (U, V) => U.every((u, i) => Math.abs(u - V[i]) < 1e-4 * (1 + Math.abs(V[i])));
  const far = (M) => { const { axis } = describeIso(kind, M); return kind === 'H' ? Math.abs(axis[2]) : kind === 'E' ? Math.abs(axis.at[0] * axis.dir[1] - axis.at[1] * axis.dir[0]) : 0; };
  const steps = [...gens, ...gens.map((g) => invIso(kind, g))].map((g) => [g, invIso(kind, g)]), most = kind === 'H' ? 4 * (1 + far(B)) : 6 + far(B);
  const seen = new Set(), list = [A];
  for (let i = 0; i < list.length && i < 3000; i++) {
    if (same(list[i], B)) return true;
    for (const [g, gi] of steps) {
      const M = mul3(g, mul3(list[i], gi)), key = M.map((v) => Math.round(v * 100)).join();
      if (!seen.has(key) && far(M) <= most) { seen.add(key); list.push(M); }
    }
  }
  return false;
}

export function createWayMatrix({ deps, view, picks, getLitBase, buildOrbifoldWays }) {
  const { pickMirrorLine, pickOrbitTarget, pickCutTarget, glideNear } = picks;

  function wayMatrix(wayId, customBase = null) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || wayId === null || wayId === undefined || wayId === '') return null;
    const way = parseWayDir(wayId);
    if (!way || way.kind === 'deg') return null;
    const { base, grp } = getLitBase(m, customBase);
    if (!base || !grp) return null;
    const P = picToDomMatrix(m, base);
    if (!P) return null;
    const { kind, param } = way, { meta } = buildOrbifoldWays(m, kind, false);
    // (what a way follows is one of the group's own, in the domain; or it is found in the picture, `seen`, and carried there)
    const seen = (what, isoOf) => (what ? toDomIso(m, P, isoOf(m, what)) : null);
    switch (kind) {
      // (a rosette of more than twelve symmetries has one name for all its mirrors, and Play goes along the nearest: play-way-line.js, lineOfMirror)
      case 'mirror': return pickMirrorLine(m, meta, param, base)?.Mdom || (m.st.rosette ? seen(mirrorNear(m), rosetteMirror) : null);
      case 'orbit': return seen(pickOrbitTarget(m, meta, param, way.index), turnAt);
      case 'handle': return itemOf(meta.handles, param)?.M || null;
      case 'slide': case 'trans': return itemOf(meta.slides, param)?.M || null;
      case 'glide': { const item = itemOf(meta.glides, param); return item?.M || seen(glideNear(m, item), glideAt); }
      case 'cut': return seen(pickCutTarget(m, meta, param), slideAlong);
      case 'horo': {
        if (m.kind !== 'H') return null;
        const own = param === null || param === 0 ? grp.std.find((g) => g.what.type === 'limit') : null;
        return own ? own.M : toDomIso(m, P, horoAt(m, horoFeature(meta, param)));
      }
      default: return view.onTubeRing() ? seen(bandPlayLine(m), (_, line) => onceRound(line, kind)) : spinOf(m, grp, kind);
    }
  }

  /** 'cw' and 'ccw' on a tube's ring: once along the waist by which that is wound, against the clock to the left at its top (play-way-line.js, roundTheRing). */
  const onceRound = ({ F, Fi, len }, kind) => (len > 0 ? slideOn(F, Fi, (kind === 'ccw') === (F[0] < 0) ? len : -len) : null);

  /**
   * 'cw' and 'ccw' of a rosette and a frieze: its own turn, or its slide, or that undone. A strip with mirrors or points of order two along it, and a point with mirrors through it, are generated by those, and what Play does there two of them make together: the least turn of the group counterclockwise, or its least
   * slide or glide to the right. (Until Wed 30 Dec 2026 Left and Right lit nothing on ∗∞∞, 22∞, 2∗∞ and ∗22∞, and the two turns none on any ∗n•.)
   */
  function spinOf(m, grp, kind) {
    if (m.kind !== 'E' || kind === 'spin') return null;
    const rosette = deps.isRosette(m);
    if (!rosette && !deps.isFrieze(m)) return null;
    const own = grp.std.find((g) => (rosette ? g.what.type === 'turn' : g.what.type === 'slide' || g.what.type === 'glide'))?.M ?? leastOf(grp.els, rosette);
    if (!own) return null;
    return kind === (rosette ? 'cw' : 'ccw') ? invIso('E', own) : own;
  }
  function leastOf(els, rosette) {
    // (of a slide and a glide as long the slide)
    const far = ([a, b, x, c, d]) => { const flips = a * d - b * c < 0; if (rosette) return flips || Math.abs(c) + Math.abs(a - 1) < 1e-6 ? Infinity : (Math.atan2(c, a) + 2 * Math.PI) % (2 * Math.PI); return a > 0 && x > 1e-6 ? x + (flips ? 1e-6 : 0) : Infinity; };
    return nearestOf(els, far);
  }

  /**
   * The generator of a named place (gen-names.js, namedPlaces), for Reload's list to light as Play's list lights its
   * own. It is the generator that has the place's name: of Play's ways first, and where Play follows none there (a
   * frieze's and a rosette's points, a round surface's crosscap), of the generators Time + Color lists. A mirror's
   * corner that has no turn of its own in either (∗∞ of ∗23∞, a frieze's corner) is gone round by the two mirrors that
   * meet there, one after the other. Null where no generator is the place's.
   */
  function placeMatrix(placeId, customBase = null) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || placeId === null || placeId === undefined) return null;
    const { base, grp } = getLitBase(m, customBase), namer = namerOf(m, base, grp), place = namer.byId.get(placeId);
    if (!place) return null;
    const want = PLACE_GEN[place.kind] || null, corner = isCorner(place);
    // `cands`: [{ kind, M() }] of one list, the generators named after the place
    const from = (cands) => {
      for (const c of cands) if (c.kind === want) { const M = c.M(); if (M) return M; }
      if (corner) {
        const mirrors = cands.filter((c) => c.kind === 'mirror');
        if (mirrors.length === 2) { const A = mirrors[0].M(), B = mirrors[1].M(); if (A && B) return mul3(A, B); }
      }
      return null;
    };
    const ofWays = (kinds) => from(kinds.flatMap((kind) => buildOrbifoldWays(m, kind).list)
      .filter((w) => w.name.ends.includes(placeId))
      .map((w) => ({ kind: w.name.kind, M: () => wayMatrix(w.id, customBase) })));
    const M = ofWays(WAYS_BY[want] || []) || (corner ? ofWays(['mirror']) : null);
    if (M || !base || !grp) return M;
    const sets = genSetsOf(base);
    for (const set of sets.length ? sets : [grp.std]) {
      const names = namesOf(namer, set), cands = [];
      names.forEach((n, i) => { if (n.ends.includes(placeId)) cands.push({ kind: n.kind, M: () => set[i].M }); });
      const Ms = from(cands);
      if (Ms) return Ms;
    }
    // (22× drawn out: its group is told by the shorter glide, the one across, and no generator of the list is the crosscap's own. Until Tue 29 Dec 2026 × lit nothing there)
    const own = want === 'glide' && m.kind === 'E' ? glideNear(m, place) : null;
    return own && toDomIso(m, picToDomMatrix(m, base), glideAt(m, own));
  }

  /** The place a way is named after, where it is one place's own (the turn about Q3, the horocycle of R∞, the mirror ∗): its id, or null. */
  function wayPlace(wayId) {
    const m = deps.page.view.m, way = typeof wayId === 'number' ? null : parseWayDir(wayId);
    if (!m || m.kind === 'B' || !way) return null;
    // (no place of the surface may have such a generator for its own: no mirror of ∗642 is a place, for each runs between
    //  two, and a handle's waist is two ports'. Then nothing has to be named to say so.)
    const places = namedPlaces(m).filter((pl) => pl.kind !== 'port');
    if (!places.some((pl) => WAYS_BY[PLACE_GEN[pl.kind]]?.includes(way.kind))) return null;
    // (a cut is listed only where no other line has its name already)
    const ways = buildOrbifoldWays(m, way.kind === 'cut' ? '' : way.kind).list, w = ways.find((x) => x.id === wayId) || ways.find((x) => x.id === wayId + '.0');
    if (!w || w.name.ends.length !== 1) return null;
    const own = places.find((pl) => pl.id === w.name.ends[0]);
    return own && PLACE_GEN[own.kind] === w.name.kind ? own.id : null;
  }

  /**
   * Where a way's generator is in the picture as it stands: the point a turn keeps, a horocycle's foot, the foot of
   * the picture's middle on the line of a mirror, a glide or a slide. As place-target.js's findSpecialTarget gives a
   * place: { kind, p }, and on the hyperbolic plane the slide S that brings p to the middle. Null where the way
   * follows no generator, or one with no place of its own (a slide of the plane, a turn of a tube's ring), or a horocycle: a point at infinity
   * is brought near by its place (wayPlace, and place-target.js's findSpecialTarget, which knows how deep it may go).
   * His note of Wed 16 Dec 2026, 13:03: "if I selected a trajectory like orbit 4 or orbit 6, then just a single click
   * on the reset should center on the generator, so I can orbit it more clearly."
   */
  function wayTarget(wayId, customBase = null) {
    const m = deps.page.view.m;
    const M = m.kind === 'H' && /^c?cw$/.test(wayId) ? null : wayMatrix(wayId, customBase);
    if (!M) return null;
    const { base } = getLitBase(m, customBase);
    let what;
    try { what = base ? seenIso(m, picToDomMatrix(m, base), M) : null; } catch { what = null; }
    return isoTargetOf(m.kind, what);
  }

  /** The way along the mirror that the reflection R of the picture is in (place-target.js, mirrorUnder), by the name both have: its id, or null. */
  function mirrorWay(R) {
    const m = deps.page.view.m, { base, grp } = getLitBase(m), P = R && base ? picToDomMatrix(m, base) : null;
    if (!P) return null;
    const its = buildOrbifoldWays(m, 'mirror').list.filter((w) => w.name.kind === 'mirror'), D = toDomIso(m, P, R);
    if (its.length < 2) return its.length ? its[0].id : null;
    let ends = null;
    try { ends = namerOf(m, base, grp).name(D).ends; } catch { /* a mirror the group's own domain cannot tell */ }
    const same = its.filter((w) => ends && w.name.ends && w.name.ends.length === ends.length && w.name.ends.every((e) => ends.includes(e)));
    // (two mirrors may run between the same two corners, as on 2*32: then the one that the group carries to this)
    const way = same.length < 2 ? same[0] : same.find((w) => { const M = wayMatrix(w.id); return M && carriesTo(m.kind, grp.std.map((g) => g.M), M, D); });
    return way ? way.id : null;
  }

  return { wayMatrix, placeMatrix, wayPlace, wayTarget, mirrorWay };
}
