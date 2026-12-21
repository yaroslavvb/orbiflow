// play-way-matrix.js — the generator a way of Play follows, and a named place's own: the matrix that Reload, Time + Color
// and the list of ways light and centre on.
//
//   wayMatrix(id), wayTarget(id), wayPlace(id)   of a way: its generator, where that is in the picture, the place it is named after
//   placeMatrix(id)                              of a place
//   isoTargetOf(kind, what)                      where an isometry has its middle (tc-group.js, describeIso)

import { rodrigues } from './gl-math.js';
import { UPRIGHT, frameOfLine } from './play-line.js';
import { parseWayDir } from './play-path.js';
import { footOn, ORIGIN, horoFoot, slide, turnAbout, unitPt, mul, tx, slideRound } from './hyp.js';
import { scene } from './pattern.js';
import { cuspReach, linesOf } from './weave.js';
import { picToDomMatrix } from './fluid-domain.js';
import { tcGenSets } from './tc-kernel.js';
import { mul3, invIso, describeIso } from './tc-group.js';
import { createGenNamer, namesOf, namedPlaces } from './gen-names.js';
import { toDomIso, toPicIso } from './play-iso.js';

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
    const p = [raw[0], raw[1], Math.hypot(1, raw[0], raw[1])];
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

export function createWayMatrix({ deps, weaves, picks, getTcBase, buildOrbifoldWays }) {
  const { pickMirrorLine, pickOrbitTarget, pickCutTarget } = picks;

  function wayMatrix(wayId, customBase = null) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || wayId === null || wayId === undefined || wayId === '') return null;
    const parsed = parseWayDir(wayId);
    if (!parsed || parsed.kind === 'deg') return null;
    const { base, grp } = getTcBase(m, customBase);
    if (!base || !grp) return null;
    const P = picToDomMatrix(m, base);
    if (!P) return null;
    const { meta } = buildOrbifoldWays(m);

    if (parsed.kind === 'mirror') {
      const hit = pickMirrorLine(m, meta, parsed.param, base);
      return hit ? hit.Mdom : null;
    }
    if (parsed.kind === 'orbit') {
      const target = pickOrbitTarget(m, meta, parsed.param, parsed.index);
      if (!target) return null;
      const a = (2 * Math.PI) / target.order;
      let Rpic = null;
      if (m.kind === 'H') Rpic = turnAbout(unitPt(target.p), a);
      else if (m.kind === 'E') {
        const c = Math.cos(a), s = Math.sin(a), px = target.p[0], py = target.p[1];
        Rpic = [c, -s, px - c * px + s * py, s, c, py - s * px - c * py, 0, 0, 1];
      } else if (m.kind === 'S') {
        const al = Math.hypot(target.p[0], target.p[1], target.p[2]) || 1;
        Rpic = rodrigues((target.p[0] / al) * a, (target.p[1] / al) * a, (target.p[2] / al) * a);
      }
      return toDomIso(m, P, Rpic);
    }
    if (parsed.kind === 'handle') {
      const item = parsed.param !== null ? meta.handles[parsed.param] : meta.handles[0];
      return item?.M || null;
    }
    if (parsed.kind === 'slide' || parsed.kind === 'trans') {
      const item = parsed.param !== null ? meta.slides[parsed.param] : meta.slides[0];
      return item?.M || null;
    }
    if (parsed.kind === 'glide') {
      const item = parsed.param !== null ? meta.glides[parsed.param] : meta.glides[0];
      if (item?.M) return item.M;
      if (m.kind === 'E') {
        const sc = scene(m, 4, { cache: false });
        let best = null, bestD = Infinity;
        for (const g of sc.glides || []) {
          if (!g.t) continue;
          if (item?.t && Math.abs(g.t[0] * item.t[0] + g.t[1] * item.t[1]) < 0.9) continue;
          const d = g.p ? Math.hypot(g.p[0], g.p[1]) : 0;
          if (d < bestD) { bestD = d; best = g; }
        }
        if (best) {
          const h = Math.hypot(best.t[0], best.t[1]) || 1;
          const ux = best.t[0] / h, uy = best.t[1] / h, step = best.step || 1;
          const px = best.p ? best.p[0] : 0, py = best.p ? best.p[1] : 0;
          const T0 = [1, 0, -px, 0, 1, -py, 0, 0, 1], T1 = [1, 0, px, 0, 1, py, 0, 0, 1];
          const M0 = [ux * ux - uy * uy, 2 * ux * uy, step * ux, 2 * ux * uy, uy * uy - ux * ux, step * uy, 0, 0, 1];
          return toDomIso(m, P, mul3(T1, mul3(M0, T0)));
        }
      } else if (m.kind === 'H' && !m.st.elementary) {
        const W = weaves.weaveNow(m);
        const tiles = scene(m, 3.6, { cache: false }).tiles || [];
        if (W) {
          const reach = cuspReach(m, W);
          let best = null;
          for (const l of linesOf(m, W, tiles, 3.2)) {
            const c = W.classes[l.k];
            if (!c || !c.glide || !l.n || reach[l.k] > UPRIGHT.DEEP) continue;
            const d = Math.abs(l.n[2]);
            if (!best || d < best.d - 1e-6 || (d < best.d + 1e-6 && c.len < best.len)) best = { d, len: c.len, n: l.n };
          }
          if (best) {
            const fr = frameOfLine(best.n);
            const Gpic = mul(fr.F, mul(tx(best.len), mul([1, 0, 0, 0, -1, 0, 0, 0, 1], fr.Fi)));
            return toDomIso(m, P, Gpic);
          }
        }
      }
      return null;
    }
    if (parsed.kind === 'cut') {
      const target = pickCutTarget(m, meta, parsed.param);
      if (!target) return null;
      if (m.kind === 'H' && target.F) {
        const stepLen = target.len > 0 ? (target.isArc || m.st.mirrorDouble ? 2 * target.len : target.len) : 1;
        return toDomIso(m, P, mul(target.F, mul(tx(stepLen), target.Fi)));
      }
      if (m.kind === 'E' && target.t) {
        const stepLen = target.len > 0 ? target.len : 1;
        return toDomIso(m, P, [1, 0, target.t[0] * stepLen, 0, 1, target.t[1] * stepLen, 0, 0, 1]);
      }
      return null;
    }
    if (parsed.kind === 'horo' && m.kind === 'H') {
      const stdLim = grp.std.find((g) => g.what.type === 'limit');
      if (stdLim && (parsed.param === null || parsed.param === 0)) return stdLim.M;
      const sc = scene(m, 6, { cache: false });
      const wantF = parsed.param !== null && meta.horos[parsed.param] ? meta.horos[parsed.param].f : null;
      const ideal = (sc.ideal || []).filter((c) => !c.tip && (wantF === null || c.f === wantF)).sort((a, b) => a.X[2] - b.X[2]);
      // (no cusp, and the way is listed all the same: the surface's point at infinity is a mirror's corner, ∗∞ of ∗23∞)
      const tips = ideal.length || wantF !== null ? [] : [...(sc.ideal || []).filter((c) => c.tip), ...(sc.tips || [])].filter((c) => c.X && c.X.every(Number.isFinite)).sort((a, b) => a.X[2] - b.X[2]);
      const pick = ideal[0] || tips[0];
      if (pick && pick.X) return toDomIso(m, P, slideRound(pick.X, 1));
      return null;
    }
    if ((parsed.kind === 'cw' || parsed.kind === 'ccw') && m.kind === 'E') {
      if (deps.isRosette(m)) {
        const stdTurn = grp.std.find((g) => g.what.type === 'turn');
        if (stdTurn) return parsed.kind === 'cw' ? invIso('E', stdTurn.M) : stdTurn.M;
      } else if (deps.isFrieze(m)) {
        const stdSlide = grp.std.find((g) => g.what.type === 'slide' || g.what.type === 'glide');
        if (stdSlide) return parsed.kind === 'ccw' ? invIso('E', stdSlide.M) : stdSlide.M;
      }
    }
    return null;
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
    const { base, grp } = getTcBase(m, customBase);
    let namer;
    try { namer = createGenNamer(m, base, grp ? grp.p0 : null); } catch { namer = createGenNamer(m, null); }
    const place = namer.byId.get(placeId);
    if (!place) return null;
    const want = PLACE_GEN[place.kind] || null, corner = place.kind === 'corner' || place.kind === 'ideal-corner';
    // `cands`: [{ kind, M() }] of one list, the generators named after the place
    const from = (cands) => {
      for (const c of cands) if (c.kind === want) { const M = c.M(); if (M) return M; }
      if (corner) {
        const mirrors = cands.filter((c) => c.kind === 'mirror');
        if (mirrors.length === 2) { const A = mirrors[0].M(), B = mirrors[1].M(); if (A && B) return mul3(A, B); }
      }
      return null;
    };
    const ofWays = (buildOrbifoldWays(m, true).list || [])
      .filter((w) => w.name && Array.isArray(w.name.ends) && w.name.ends.includes(placeId))
      .map((w) => ({ kind: w.name.kind, M: () => wayMatrix(w.id, customBase) }));
    const M = from(ofWays);
    if (M || !base || !grp) return M;
    let sets = [];
    try { sets = tcGenSets(base) || []; } catch { sets = []; }
    if (!sets.length) sets = [grp.std];
    for (const set of sets) {
      const names = namesOf(namer, set), cands = [];
      names.forEach((n, i) => { if (n.ends.includes(placeId)) cands.push({ kind: n.kind, M: () => set[i].M }); });
      const Ms = from(cands);
      if (Ms) return Ms;
    }
    return null;
  }

  /** The place a way is named after, where it is one place's own (the turn about Q3, the horocycle of R∞, the mirror ∗): its id, or null. */
  function wayPlace(wayId) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || wayId === null || wayId === undefined || typeof wayId === 'number') return null;
    const ways = buildOrbifoldWays(m, true).list || [];
    const w = ways.find((x) => x.id === wayId) || ways.find((x) => x.id === wayId + '.0');
    if (!w || !w.name || !Array.isArray(w.name.ends) || w.name.ends.length !== 1) return null;
    return PLACE_GEN[(namedPlaces(m).find((pl) => pl.id === w.name.ends[0]) || {}).kind] === w.name.kind ? w.name.ends[0] : null;
  }

  /**
   * Where a way's generator is in the picture as it stands: the point a turn keeps, a horocycle's foot, the foot of
   * the picture's middle on the line of a mirror, a glide or a slide. As centre-pop.js's findSpecialTarget gives a
   * place: { kind, p }, and on the hyperbolic plane the slide S that brings p to the middle. Null where the way
   * follows no generator, or one with no place of its own (a slide of the plane), or a horocycle: a point at infinity
   * is brought near by its place (wayPlace, and centre-pop.js's findSpecialTarget, which knows how deep it may go).
   * His note of Wed 16 Dec 2026, 13:03: "if I selected a trajectory like orbit 4 or orbit 6, then just a single click
   * on the reset should center on the generator, so I can orbit it more clearly."
   */
  function wayTarget(wayId, customBase = null) {
    const m = deps.page.view.m;
    const M = wayMatrix(wayId, customBase);
    if (!M) return null;
    const { base } = getTcBase(m, customBase);
    let what = null;
    try {
      const P = base ? picToDomMatrix(m, base) : null, Mpic = P ? toPicIso(m, P, M) : null;
      what = Mpic ? describeIso(m.kind, Mpic) : null;
    } catch { what = null; }
    return isoTargetOf(m.kind, what);
  }

  return { wayMatrix, placeMatrix, wayPlace, wayTarget };
}
