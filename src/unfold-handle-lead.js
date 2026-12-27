// unfold-handle-lead.js — the first leg of a surface with handles: its closed ball laid on the page's figure, handle on
// handle and mouth on mouth. Pure: no DOM, no WebGL.

import { form, onSheet, apply, inv, toDisc } from './vendor/folding/hyperbolic/h2.js';
import { crosscapPoint } from './gl3-mesh.js';
import { ballReach, bendOnHorn, tubeLine, HORN_LOG, HORN_MOUTH } from './unfold-lead.js';
import { inNeedle, onBell } from './unfold-cell.js';
import { cupOf } from './rim.js';
import { HORN_LEN, endHalf } from './open-end.js';
import { sub, addScaled, dot, cross, norm, len, lerp, smooth } from './vendor/zipper/geo/vec.js';
import { PI, clamp01, toKleinPt } from './unfold-scene.js';
import { geodesicAt } from './unfold-handle-mesh.js';
import { HANDLE, NF } from './unfold-handle-cell.js';

const dist3 = (a, b) => len(sub(a, b));
/**
 * Parts of the figure paired with the fold's own, one to one: the answer to a point of the world is the part nearest to
 * it (whereOf) that no earlier point took; null when a part is not `sound`, or none is left.
 */
function nearestFree(parts, sound, whereOf) {
  const taken = new Array(parts.length).fill(false);
  return (w) => {
    let best = -1, bd = Infinity;
    for (let i = 0; i < parts.length; i++) {
      if (taken[i]) continue;
      if (!sound(parts[i])) return null;
      const d = dist3(w, whereOf(parts[i]));
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return null;
    taken[best] = true;
    return parts[best];
  };
}
/**
 * The two halves of the figure's handle tube tb, on the ball about c: half(fromA) is the half from its port a (or b) to the waist, as
 * (the share of the way, the share of the way round `sig`, the piece) -> a point of the world. Null for a tube of no length.
 */
export function tubeHalves(tb, c) {
  const path = tb.path, nP = path.length, { acc, total, dirAt } = tubeLine(path, tb.a, tb.b), midS = total / 2, waist = nP >> 1;
  if (!(total > 1e-6)) return null;
  const outRef = norm(sub(path[waist], c));
  // the direction square to T that stands most upright
  const upright = (T) => { const by = [-T[0] * T[1], 1 - T[1] * T[1], -T[2] * T[1]]; return norm(len(by) < 0.1 ? cross(T, outRef) : by); };
  return (fromA) => {
    const sg = fromA ? 1 : -1, wT = norm([sg * dirAt[waist][0], sg * dirAt[waist][1], sg * dirAt[waist][2]]);
    const flipIn = dot(cross(upright(wT), wT), outRef) > 0 ? -1 : 1;
    return (uFrac, sig, piece) => {
      const sArc = fromA ? uFrac * midS : total - uFrac * midS;
      let i = 1;
      while (i < nP - 1 && acc[i] < sArc) i++;
      const span = acc[i] - acc[i - 1], frac = span > 1e-12 ? clamp01((sArc - acc[i - 1]) / span) : 0;
      const p0 = path[i - 1], p1 = path[i], t0 = dirAt[i - 1], t1 = dirAt[i];
      const cx = p0[0] + (p1[0] - p0[0]) * frac, cy = p0[1] + (p1[1] - p0[1]) * frac, cz = p0[2] + (p1[2] - p0[2]) * frac;
      const T = norm([sg * (t0[0] + (t1[0] - t0[0]) * frac), sg * (t0[1] + (t1[1] - t0[1]) * frac), sg * (t0[2] + (t1[2] - t0[2]) * frac)]);
      const B = upright(T), rawIn = cross(B, T), Nin = norm([flipIn * rawIn[0], flipIn * rawIn[1], flipIn * rawIn[2]]);
      const ang = PI * sig, ca = Math.cos(ang), sa = (piece ? 1 : -1) * Math.sin(ang);
      return [
        cx + tb.rho * (ca * Nin[0] + sa * B[0]),
        cy + tb.rho * (ca * Nin[1] + sa * B[1]),
        cz + tb.rho * (ca * Nin[2] + sa * B[2]),
      ];
    };
  };
}
/**
 * The crown that the mirror M of the fold starts on: the figure's crown e on the ball (rim.js, cupOf), az the fold's way up.
 * -> (rec, p): where the record's point starts, p being its place on the bare ball.
 */
function crownStart(W, M, ball, e, az) {
  const cup = cupOf(ball, e), rim = cup.rim, nC = rim.k, lLean = Math.hypot(1, cup.lean), axM = M.ax;
  // the turn at which the figure's corners are the fold's own, read from the axis the mirror is cut along
  let phi0 = 0;
  if (nC > 0) {
    const corners = M.corners, same = (a, b) => a.length === b.length && a.every((x, idx) => x === b[idx]);
    let rMatch = 0;
    for (let r = 0; r < nC; r++) {
      const B = corners.slice(r).concat(corners.slice(0, r));
      if (axM.q === 2 && axM.p === 2 && nC % 2 === 0 && same(B.slice(nC / 2), axM.side.slice().reverse())) { rMatch = r; break; }
      if (axM.q > 2 && axM.p === 2 && nC % 2 === 1 && axM.q === 2 * B[0] && same(B.slice(1, 1 + (nC - 1) / 2), axM.side)) { rMatch = r; break; }
      if (axM.q > 2 && axM.p > 2 && nC % 2 === 0 && axM.q === 2 * B[0] && axM.p === 2 * B[nC / 2] && same(B.slice(1, nC / 2), axM.side)) { rMatch = r; break; }
    }
    phi0 = axM.q === 2 ? rim.mid(rMatch) - PI / nC : rim.mid(rMatch);
  }
  const sg = dot(cup.out(phi0 + PI / 2), az) <= 0 ? 1 : -1, k = W.cell.k, last = M.parts[M.parts.length - 1];
  // An end of M at infinity is a horn of the crown (its number `i`): the share `cut` of M runs up it, as far as where the
  // distance to the seam beside it reaches mDepth (keeps the entire seam needle inside the horn).
  const hornAt = (phi, mirror, seam, pt) => {
    const [i] = rim.off(phi), limS = Math.sinh(W.mDepth);
    let lo = 0, hi = pt.len;
    if (form(pt.vb, seam) > limS) {
      for (let it = 0; it < 20; it++) {
        const md = (lo + hi) / 2, p = onSheet(geodesicAt(pt.va, pt.vb, pt.len, md));
        if (form(p, seam) < limS) lo = md; else hi = md;
      }
    }
    return { i, mirror, seam, wide: rim.wide[i], cut: Math.min(0.82, Math.max(0.22, rim.wide[i] / PI, (pt.s1 - pt.s0) * ((lo + hi) / (2 * pt.len)) + 0.03)) };
  };
  const NONE = { wide: 0, cut: 0 }, N = W.cell.normals;
  const H0 = nC > 0 && axM.q === Infinity ? hornAt(phi0, N[M.firstSide], N[(M.firstSide + k - 1) % k], M.parts[0]) : NONE;
  const H1 = nC > 0 && axM.p === Infinity ? hornAt(phi0 + sg * PI, N[M.lastSide], N[(M.lastSide + 1) % k], { ...last, va: last.vb, vb: last.va }) : NONE;
  if (H0.cut + H1.cut > 0.88) { const sc = 0.88 / (H0.cut + H1.cut); H0.cut *= sc; H1.cut *= sc; }
  const onHorn = (H, rec, up, way) => {
    const q = apply(inv(W.Rc), [rec.q0, rec.q1, rec.q2]), dm = Math.max(0, form(q, H.mirror)), ds = Math.max(0, form(q, H.seam));
    const w = rec.onMirror ? 1 : (ds + dm > 1e-12 ? ds / (ds + dm) : 0);
    return cup.past(H.i, (up * HORN_LEN) / lLean, way * w * rim.half[H.i] * endHalf(up));
  };
  return (rec, p) => {
    const tau = rec.mTau, way = sg * (rec.piece ? -1 : 1), near = rec.mBlend <= 0.35;
    let to;
    if (H0.cut && tau < H0.cut) to = onHorn(H0, rec, 1 - tau / H0.cut, way);
    else if (H1.cut && tau > 1 - H1.cut) to = onHorn(H1, rec, 1 - (1 - tau) / H1.cut, -way);
    else {
      const phi = phi0 + way * (H0.wide + (PI - H0.wide - H1.wide) * clamp01((tau - H0.cut) / Math.max(1e-6, 1 - H0.cut - H1.cut)));
      to = cup.at(near ? 0 : smooth((rec.mBlend - 0.35) / 0.65), phi);
    }
    return near ? lerp(p, to, smooth(rec.mBlend / 0.35)) : to;
  };
}
/** The turn that takes each anchor's `src` azimuth to its `dst`, piecewise linear between them; null for fewer than two, or when they do not go round in one order. */
function azimuthWarp(anchors) {
  if (anchors.length < 2) return null;
  anchors.sort((a, b) => a.src - b.src);
  const TAU = 2 * PI, n = anchors.length, srcs = anchors.map((a) => a.src), dsts = [anchors[0].dst];
  for (let i = 1; i < n; i++) {
    let d = anchors[i].dst - dsts[i - 1];
    d -= TAU * Math.floor(d / TAU);
    dsts.push(dsts[i - 1] + d);
  }
  const endDst = dsts[0] + TAU;
  if (!(endDst > dsts[n - 1] + 1e-4 && Math.abs(endDst - dsts[0] - TAU) < 1e-6)) return null;
  for (let i = 1; i < n; i++) if (!(dsts[i] > dsts[i - 1] + 1e-4)) return null;
  return (a) => {
    let x = a;
    if (x < srcs[0]) x += TAU;
    for (let i = 0; i < n; i++) {
      const s0 = srcs[i], s1 = i + 1 < n ? srcs[i + 1] : srcs[0] + TAU;
      if (x <= s1 + 1e-9 || i === n - 1) {
        const d0 = dsts[i], d1 = i + 1 < n ? dsts[i + 1] : endDst;
        const span = s1 - s0;
        return span > 1e-9 ? d0 + ((x - s0) / span) * (d1 - d0) : d0;
      }
    }
    return a;
  };
}

/** How many times as wide as it is high the closed fold is: taken up by so much, it is a round ball. 0 where there is nothing to measure. */
function puffToRound(recs) {
  let maxXY = 0, maxZ = 0;
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (r.c < 0 && !(r.fFar > 0)) {
      const xy = Math.hypot(r.X, r.Y);
      if (xy > maxXY) maxXY = xy;
      if (Math.abs(r.Z) > maxZ) maxZ = Math.abs(r.Z);
    }
  }
  return maxXY > 1e-6 && maxZ > 1e-6 ? maxXY / maxZ : 0;
}
/**
 * The fold's axes on the figure, by its place: ax, ay, az, and azPlane square to the first two; inWorld(x, y): where the
 * world has a point of the sheet, given in the Poincaré disc; worldAz(d): how far round a direction of the world is.
 */
function axesInWorld(scene, place) {
  const isKlein = scene.hyp.chart === 'klein', inWorld = (x, y) => place.toWorld(isKlein ? toKleinPt(x, y, 0) : [x, y, 0]);
  const o0 = place.toWorld([0, 0, 0]);
  const ax = norm(sub(place.toWorld([1, 0, 0]), o0));
  const ay = norm(sub(place.toWorld([0, 1, 0]), o0));
  const az = norm(sub(place.toWorld([0, 0, 1]), o0));
  return { inWorld, ax, ay, az, azPlane: norm(cross(ax, ay)), worldAz: (d) => Math.atan2(dot(d, ay), dot(d, ax)) };
}
const foldAz = (x, y) => Math.atan2(y, x);

// The pairings. Each reads `on` ({ W, ball, anchors, and what axesInWorld gives }) and adds to on.anchors what it finds of
// the equator: { src: how far round the fold has a thing, dst: how far round the figure has it }.
/** Every handle on the figure's tube whose middle is nearest its own, its two mouths (a, b) on the tube's two ports; the mouths' starts go into `starts`. -> whether each has one */
function handlesOnTubes({ W, ball, inWorld, worldAz, anchors }, tubes, starts) {
  const tubeAt = nearestFree(tubes, (tb) => tb && tb.path && !(tb.path.length < 3) && tb.rho > 0, (tb) => tb.path[tb.path.length >> 1]);
  for (let u = 0; u < W.units.length; u++) {
    const tb = tubeAt(inWorld(W.units[u].apex[0], W.units[u].apex[1]));
    const Ma = W.mouths.find((m) => m.unit === u && m.role === 'a');
    const Mb = W.mouths.find((m) => m.unit === u && m.role === 'b');
    if (!tb || !Ma || !Mb || !tb.a || !tb.b) return false;
    const wa = inWorld(Ma.c0x[0], Ma.c0y[0]), wb = inWorld(Mb.c0x[0], Mb.c0y[0]);
    const swap = (dist3(wa, tb.b.rimC) + dist3(wb, tb.a.rimC)) < (dist3(wa, tb.a.rimC) + dist3(wb, tb.b.rimC));
    anchors.push({ src: foldAz(Ma.c0x[0], Ma.c0y[0]), dst: worldAz((swap ? tb.b : tb.a).dir) });
    anchors.push({ src: foldAz(Mb.c0x[0], Mb.c0y[0]), dst: worldAz((swap ? tb.a : tb.b).dir) });
    const half = tubeHalves(tb, ball.c);
    if (!half) return false;
    starts[Ma.index] = half(!swap);
    starts[Mb.index] = half(swap);
  }
  return true;
}
/** Every cross-cap's mouth on the figure's cross-cap nearest to it; its start goes into `starts`. -> the figure's, in the mouths' order, or null where one has none */
function crossesOnCaps({ W, ball, inWorld, worldAz, anchors }, caps, starts) {
  const paired = [], capAt = nearestFree(caps, (e) => e && e.dir && Number.isFinite(e.thB + e.H + e.k), (e) => addScaled(ball.c, e.dir, ball.R));
  for (const M of W.crosses) {
    const e = capAt(inWorld(M.p1x[NF], M.p1y[NF]));
    if (!e) return null;
    paired.push(e);
    const atCap = crosscapPoint(ball, e), fr = e.front || [0, 1, 0];
    const e1 = norm(addScaled(fr, e.dir, -dot(fr, e.dir))), e2 = norm(cross(e.dir, e1));
    const qi = toDisc(apply(W.Rc, M.Pin)), qo = toDisc(apply(W.Rc, M.Pout));
    const sE2 = dot(sub(inWorld(qo[0], qo[1]), inWorld(qi[0], qi[1])), e2) >= 0 ? 1 : -1;
    starts[M.index] = (uFrac, sig, piece) => atCap(clamp01(1 - uFrac), sE2 * (piece ? PI * sig - PI / 2 : -PI / 2 - PI * sig), [0, 0, 0]);
    anchors.push({ src: foldAz(M.c0x[NF], M.c0y[NF]), dst: worldAz(e.dir) });
  }
  return paired;
}
/**
 * Every funnel's waist, or every mirror's boundary (parts), on the figure's end of its sort nearest to it, the two sides of its
 * rim anchored. -> start(part, e, round) of each: e the end, round(tau, piece, h, w) the point of it h up its axis and w out,
 * the share tau of the half turn on. Null where one has none.
 */
function rimsOnEnds({ ball, inWorld, worldAz, az, azPlane, anchors }, parts, ends, start) {
  const endAt = nearestFree(ends, (e) => e && e.dir && Number.isFinite(e.rimH + e.rimR + e.thB), (e) => e.rimC || addScaled(ball.c, e.dir, e.rimH)), out = [];
  for (const part of parts) {
    const e = endAt(inWorld(part.midDisc[0], part.midDisc[1]));
    if (!e) return null;
    const ey = norm(cross(azPlane, e.dir)), azE = worldAz(e.dir), rimAng = Math.atan2(e.rimR, e.rimH);
    anchors.push({ src: part.azA, dst: azE - rimAng });
    anchors.push({ src: part.azB, dst: azE + rimAng });
    out.push(start(part, e, (tau, piece, h, w) => {
      const cs = -Math.cos(PI * tau), sn = Math.sin(PI * tau) * (piece ? 1 : -1);
      return [
        ball.c[0] + e.dir[0] * h + w * (cs * ey[0] + sn * az[0]),
        ball.c[1] + e.dir[1] * h + w * (cs * ey[1] + sn * az[1]),
        ball.c[2] + e.dir[2] * h + w * (cs * ey[2] + sn * az[2]),
      ];
    }));
  }
  return out;
}
/** The cone points on the figure's spikes that they are, by the place's match. -> the horns of the cusps among them (unfold-lead.js, bendOnHorn) */
function conesOnSpikes({ W, worldAz, az, azPlane, anchors }, cones, match, spikes) {
  const seen = new Set(), horns = [];
  for (const c of cones) {
    if (c.onMirror || seen.has(c.cls)) continue;
    seen.add(c.cls);
    const f = match && match.get(c.cls);
    const sp = spikes.find((e) => e.f === f);
    if (!sp || !sp.dir) continue;
    anchors.push({ src: foldAz(c.rec.X, c.rec.Y), dst: worldAz(sp.dir) });
    const si = c.ideal && sp.cusp ? W.sides.findIndex((s) => s.cone === c.cls) : -1;
    if (si < 0) continue;
    const n1 = apply(W.Rc, W.cell.normals[(si + W.cell.k - 1) % W.cell.k]), n2 = apply(W.Rc, W.cell.normals[si]);
    const mouth = HORN_MOUTH * (form([0, 0, 1], n1) + form([0, 0, 1], n2));
    if (mouth > 1e-12) horns.push({ n1, n2, mouth, th0: sp.th0, A: sp.dir, B: norm(cross(azPlane, sp.dir)), C: az });
  }
  return horns;
}

/**
 * What the first leg moves: each list of points the page moves (arr, as the closed fold has it, which is where it ends: to), with
 * where its points start (from), startOf(rec) in the world. A cross-cap's line starts along the seam of the figure's cap (caps).
 * Null where a start is no number.
 */
function startSets(scene, place, startOf, ball, caps) {
  const tmp = [0, 0, 0];
  let ok = true;
  const pair = (arr, at) => {
    const to = Float32Array.from(arr), from = new Float32Array(arr.length);
    for (let i = 0; 3 * i < arr.length; i++) {
      place.toFold(at(i), tmp);
      if (!Number.isFinite(tmp[0] + tmp[1] + tmp[2])) ok = false;
      from[3 * i] = tmp[0]; from[3 * i + 1] = tmp[1]; from[3 * i + 2] = tmp[2];
    }
    return { arr, from, to };
  };
  const ofRecs = (arr, list) => pair(arr, (i) => startOf(list[i]));
  const sets = [ofRecs(scene.pos, scene.hyp.handle.recs)];
  for (const e of scene.edges) sets.push(ofRecs(e.out, e.recs));
  for (const c of scene.creases) sets.push(ofRecs(c.out, c.recs));
  for (const c of scene.cones) sets.push(ofRecs(c.p, [c.rec]));
  caps.forEach((e, j) => {
    const a = scene.axis && scene.axis[j];
    if (!a) return;
    const m = a.length / 3, d0 = ball.R + e.H - e.k, d1 = ball.R + e.H + e.k;
    sets.push(pair(a, (i) => addScaled(ball.c, e.dir, d0 + ((d1 - d0) * i) / (m - 1))));
  });
  return ok ? sets : null;
}

/**
 * First-leg 3D morph start sets for handle surfaces (o2..ooooooo, including ooo, and handle + cross-cap surfaces
 * such as ox, oxx, o2x): maps every vertex, seam sample, crease sample, cone point, and cross-cap seam from the
 * page's exact 3D figure (sphere + spikes + g round handle tubes + c pinched cross-cap domes) to unfold-handle's
 * closed surface so entering Unfold morphs smoothly instead of cross-fading two mismatched shapes.
 */
export function handleLeadSets(scene, place, pose) {
  if (!scene || !scene.hyp || !scene.hyp.handle || !place || !pose || !pose.pieces || pose.pieces.length !== 1) return null;
  const ball = pose.pieces[0], tubes = pose.tubes || [], ends = ball.ends || [], { W, recs } = scene.hyp.handle;
  const crossEnds = ends.filter((e) => e.kind === 'cross');
  const funnelEnds = ends.filter((e) => e.kind === 'mirror' && e.flare && e.bell && Array.isArray(e.bell.rings) && e.bell.rings.length >= 2);
  const mirrorEnds = ends.filter((e) => (e.kind === 'mirror' && !e.flare) || e.kind === 'crown');
  if (ball.shape || tubes.length !== W.units.length || crossEnds.length !== W.crosses.length || funnelEnds.length !== W.funnels.length || mirrorEnds.length !== W.mirrors.length || !(ball.R > 0)) return null;
  const reach = ballReach({ R: ball.R, ends: ends.filter((e) => e.kind !== 'cross').map((e) => (e.kind === 'crown' ? { ...e, kind: 'neck' } : e)) }, HORN_LOG);
  const zScale = reach ? puffToRound(recs) : 0;
  if (!zScale) return null;

  const on = { W, ball, ...axesInWorld(scene, place), anchors: [] }, { ax, ay, az } = on, mouthStart = new Array(W.mouths.length);
  if (!handlesOnTubes(on, tubes, mouthStart)) return null;
  const caps = crossesOnCaps(on, crossEnds, mouthStart);
  const funnelStart = caps && rimsOnEnds(on, W.funnels, funnelEnds, (F, e, round) => (tau, far, piece) => {
    const bell = onBell(e.bell.rings, clamp01(far));
    return round(tau, piece, e.rimH + e.rimR * bell.A, e.rimR * bell.B);
  });
  // (what lies between the ball and a rim or a waist goes along the figure, up the neck that is there, and not straight through it: until Sun 27 Dec 2026 ∗∗×× began a thirtieth of the figure's radius off its two necks, as o∗∗ did. Up to a
  //  handle's mouth and a cap it goes straight still, a hundredth to a fiftieth off: ××× wears this sheet as its painted figure)
  const along = (p, rim, share) => { const d = norm(sub(lerp(p, rim, share), ball.c)); return share < 1 ? addScaled(ball.c, d, reach(d)) : rim; };
  const mirrorStart = funnelStart && rimsOnEnds(on, W.mirrors, mirrorEnds, (M, e, round) => (
    e.kind === 'crown' ? crownStart(W, M, ball, e, az) : (rec, p) => along(p, round(rec.mTau, rec.piece, e.rimH, e.rimR), rec.mBlend)));
  if (!mirrorStart) return null;
  const horns = conesOnSpikes(on, scene.cones, place.match, ends.filter((e) => e.kind === 'spike'));
  const warpAz = azimuthWarp(on.anchors);

  const onAxes = (x, y, z) => [
    x * ax[0] + y * ay[0] + z * az[0],
    x * ax[1] + y * ay[1] + z * az[1],
    x * ax[2] + y * ay[2] + z * az[2],
  ];
  /** Where a point of the closed fold starts, in the world: on the ball as far round as the things beside it are, or in the handle, the cap, the bell or the rim it belongs to. */
  const fNeck = HANDLE.round0, startOf = (rec) => {
    if (rec.c >= 0 && rec.f >= fNeck) return mouthStart[rec.c]((rec.f - fNeck) / (1 - fNeck), rec.sig, rec.piece);
    const rEq = Math.hypot(rec.X, rec.Y), z = rec.Z * zScale;
    let dBall;
    if (warpAz && rEq > 1e-9) {
      const l = Math.hypot(rEq, z) || 1, azW = warpAz(Math.atan2(rec.Y, rec.X));
      dBall = onAxes((rEq / l) * Math.cos(azW), (rEq / l) * Math.sin(azW), z / l);
    } else dBall = norm(onAxes(rec.X, rec.Y, z));
    if (horns.length) {
      const at = { Q: [rec.q0, rec.q1, rec.q2], f: 1 };
      for (const H of horns) bendOnHorn(dBall, H, inNeedle(H, at), rec.piece ? 1 : -1);
    }
    const p = addScaled(ball.c, dBall, reach(dBall));
    if (rec.fIdx >= 0) {
      const onFunnel = funnelStart[rec.fIdx];
      if (rec.fFar > 0) return onFunnel(rec.fTau, rec.fFar, rec.piece);
      if (rec.fBlend > 0) return along(p, onFunnel(rec.fTau, 0, rec.piece), rec.fBlend);
    }
    if (rec.mIdx >= 0 && rec.mBlend > 0) return mirrorStart[rec.mIdx](rec, p);
    if (rec.c < 0 || !(rec.f > 0)) return p;
    return lerp(p, mouthStart[rec.c](0, rec.sig, rec.piece), smooth(rec.f / fNeck));
  };
  return startSets(scene, place, startOf, ball, caps);
}
