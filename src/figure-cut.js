// figure-cut.js — a cut and a join: the loop where a ball is pinched, chosen so that the ends move least, and the
// layouts the figure goes through on the way.

import { clamp, len3 } from './gl-math.js';
import { DEG, TAU, PAD, CAP_IN, CAP_OUT, ALPHA_MAX, bodyR, rhoOf, spikeOf, neckOf, footOf } from './figure-sizes.js';
import { V, I3, FRONT, UP, DOWN, ang, perp, slerp, carry, span, into, childFrame, relax, mobOf, isUp } from './figure-homes.js';
import { cutMap, cloneLayout, isBall, settle, rebase, build, frames } from './figure-layout.js';

/**
 * How much a loop asks of the ends: the circle round u, as wide as suits it best. The ends marked inside must stand
 * within it and the others out of it, each by its foot and a little more; what they would have to move, squared and
 * weighted (a neck swings all that hangs on it: it counts for more; the neck to the parent cannot move at all).
 */
function scorer(dirs, feet, inside, pinned, neck, toward) {
  const n = dirs.length, w = dirs.map((_, i) => (pinned[i] ? 4000 : neck[i] ? 2.5 : 1)), ins = [], outs = [], th = new Array(n);
  for (let i = 0; i < n; i++) (inside[i] ? ins : outs).push(i);
  // the room the ends inside need between them
  const need = ins.length === 2 ? feet[ins[0]] + feet[ins[1]] + PAD / 2 + CAP_IN : ins.length === 1 ? feet[ins[0]] + CAP_IN : 0;
  let cen = [0, 0, 0];
  for (const i of ins) cen = V.add(cen, dirs[i]);
  const cl = len3(cen);
  const cost = (a) => {
    let s = need > a ? 30 * (need - a) * (need - a) : 0;
    for (const i of ins) { const x = th[i] + feet[i] + CAP_IN - a; if (x > 0) s += w[i] * x * x; }
    for (const o of outs) { const x = a + feet[o] + CAP_OUT - th[o]; if (x > 0) s += w[o] * x * x; }
    return s;
  };
  return (u) => {
    for (let i = 0; i < n; i++) th[i] = ang(dirs[i], u);
    // the narrowest circle that holds what is inside, the widest that keeps clear of what is outside
    let lo = Math.max(need, 0.15), hi = ALPHA_MAX;
    for (const i of ins) lo = Math.max(lo, th[i] + feet[i] + CAP_IN);
    for (const o of outs) hi = Math.min(hi, th[o] - feet[o] - CAP_OUT);
    let alpha = lo, s = 0;
    if (lo > hi) {
      // none fits as the ends stand: the width that asks least (the cost is convex in it)
      lo = 0.15; hi = ALPHA_MAX;
      for (let k = 0; k < 28; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (cost(m1) <= cost(m2)) hi = m2; else lo = m1; }
      alpha = (lo + hi) / 2; s = cost(alpha);
    }
    // of loops that ask the same: the narrower, the one nearer the middle of what it holds, the one that faces the eye
    s += 0.004 * alpha * alpha;
    if (cl > 0.3) s += 0.01 * (1 - V.dot(u, cen) / cl);
    if (toward) s -= 0.004 * V.dot(u, toward);
    return { s, alpha, u };
  };
}
/** The loop that asks least: a look all over the ball, then closer round the best few. */
function bestCap(dirs, feet, inside, pinned, neck, toward) {
  const score = scorer(dirs, feet, inside, pinned, neck, toward), seeds = [[0, 1, 0], [0, -1, 0]];
  const N = 320, ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y); seeds.push([r * Math.cos(ga * i), y, r * Math.sin(ga * i)]); }
  let cen = [0, 0, 0];
  dirs.forEach((d, i) => { if (inside[i]) { cen = V.add(cen, d); seeds.push(d); } });
  if (len3(cen) > 1e-6) seeds.push(V.norm(cen));
  if (toward) seeds.push(toward);
  let best = null;
  for (let c of seeds.map(score).sort((p, q) => p.s - q.s).slice(0, 5)) {
    for (let step = 0.12; step > 2e-4; step *= 0.5) {
      for (let again = true; again;) {
        again = false;
        const e1 = perp(c.u), e2 = V.cross(c.u, e1);
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4, t = score(V.norm(V.add(c.u, V.scale(V.add(V.scale(e1, Math.cos(a)), V.scale(e2, Math.sin(a))), Math.tan(step)))));
          if (t.s < c.s - 1e-12) { c = t; again = true; }
        }
      }
    }
    if (!best || c.s < best.s) best = c;
  }
  return best;
}

/**
 * Where the piece X is pinched to part its ends kx and ky from the others (toward: a direction in X's own frame that
 * breaks a tie, or null).  -> { u, alpha, inside: [bool per end], dirs: [where each end stands when it is pinched], still }
 */
function capPlan(view, cuts, X, kx, ky, toward) {
  const ends = X.ends, n = ends.length, dirs = ends.map((e) => e.d), feet = ends.map((e) => footOf(view, cuts, X.R, e));
  const pinned = ends.map((e) => isUp(X, e)), neck = ends.map((e) => e.c !== undefined), pair = ends.map((e) => e.key === kx || e.key === ky);
  // 1. as they stand: the smallest circle round the two (or, of four ends, round the other two)
  const two = (inside) => {
    const i = inside.indexOf(true), j = inside.lastIndexOf(true), th = ang(dirs[i], dirs[j]);
    if (th > 3) return null;
    const t = clamp((th + feet[j] - feet[i]) / 2, 0, th), alpha = Math.max(t + feet[i], th - t + feet[j]) + CAP_IN;
    if (alpha > ALPHA_MAX) return null;
    const u = slerp(dirs[i], dirs[j], th > 1e-9 ? t / th : 0);
    return ends.every((_, q) => inside[q] || ang(dirs[q], u) >= alpha + feet[q] + CAP_OUT - 1e-9) ? { u, alpha, inside } : null;
  };
  const hit = two(pair) || (n === 4 ? two(pair.map((b) => !b)) : null);
  if (hit) return { ...hit, dirs, still: true };
  // 2. else the circle that asks the ends to move least, with the two inside it or outside it
  let best = null;
  for (const inside of [pair, pair.map((b) => !b)]) {
    const c = bestCap(dirs, feet, inside, pinned, neck, toward);
    if (!best || c.s < best.s - 1e-9) best = { ...c, inside };
  }
  const P = relax(dirs, feet, mobOf(X), { u: best.u, alpha: best.alpha, inside: best.inside });
  const still = Math.max(...P.map((p, i) => ang(p, dirs[i]))) < 0.2 * DEG;
  return { u: best.u, alpha: best.alpha, inside: best.inside, dirs: still ? dirs : P, still };
}

/**
 * Where Cut would pinch the figure for the ends x and y (keys), in space: the loop is the circle round u at the angle
 * alpha from it, on the ball of `piece`; still: nothing has to move first. toward: the direction of the eye, or null.
 */
export function capOf(L, view, x, y, toward = null) {
  const X = Object.values(L.pieces).find((p) => isBall(p) && p.ends.some((e) => e.key === x) && p.ends.some((e) => e.key === y));
  if (!X || X.ends.length < 4) return null;
  const F = frames(L)[X.id];
  if (!F) return null;
  const cap = capPlan(view, L.cuts, X, x, y, toward ? V.norm(into(F, toward)) : null);
  return { piece: X.id, still: cap.still, u: span(F, cap.u), alpha: cap.alpha };
}

// ---------------------------------------------------------------------------------------------------------------
// a cut

/**
 * Where a new neck comes to rest so that the eye sees both of its pieces: null (where it is), or swung aside by as
 * little as does it, at most 40 degrees. It is seen well when the neck lies at least 45 degrees off the line of
 * sight and no cone point of either piece stands behind the other piece's ball. keep: the piece that stays (the
 * neck is its end), far: the one that hangs on it; eye: a unit vector in keep's own frame.
 */
function aside(view, L, keep, far, neck, eye) {
  const Rk = bodyR(keep.ends.length), Rf = bodyR(far.ends.length), rho = L.cuts[neck.c].rho;
  const D = neckOf(rho, Rk).x + neckOf(rho, Rf).x, nf = neckOf(rho, Rk).thB;
  const others = keep.ends.filter((e) => e !== neck).map((e) => ({ d: e.d, foot: footOf(view, L.cuts, Rk, e), mid: e.f !== undefined ? Rk + 0.5 * spikeOf(view.orders[e.f], Rk).h : 0 }));
  const mine = far.ends.filter((e) => e.f !== undefined).map((e) => ({ d: e.d, mid: Rf + 0.5 * spikeOf(view.orders[e.f], Rf).h }));
  // how far the point T is from being hidden by the ball of radius r round B (the eye is near: what is in front
  // looks larger, so the ball is taken a fifth wider than it is)
  const clear = (T, B, r) => { const v = V.sub(B, T), along = V.dot(v, eye); return along > 0 ? len3(V.sub(v, V.scale(eye, along))) - 1.2 * r : Infinity; };
  const look = (n) => {
    for (const o of others) if (ang(n, o.d) - nf - o.foot < PAD + 5 * DEG) return null;
    const C = V.scale(n, D), Ff = childFrame(I3, { d: n, fr: carry(neck.fr, neck.d, n) }, 0);
    let seen = Infinity;
    for (const o of others) if (o.mid) seen = Math.min(seen, clear(V.scale(o.d, o.mid), C, Rf));
    for (const q of mine) seen = Math.min(seen, clear(V.add(C, V.scale(span(Ff, q.d), q.mid)), [0, 0, 0], Rk));
    return { seen, ok: seen > 0.2 && Math.abs(V.dot(n, eye)) < Math.SQRT1_2 };
  };
  const here = look(neck.d);
  if (!here || here.ok) return null;
  let best = { ...here, n: null };
  const e1 = perp(neck.d), e2 = V.cross(neck.d, e1);
  for (let sw = 4; sw <= 40 && !best.ok; sw += 4) for (let k = 0; k < 24; k++) {
    const a = (k * TAU) / 24, n = V.norm(V.add(V.scale(neck.d, Math.cos(sw * DEG)), V.scale(V.add(V.scale(e1, Math.cos(a)), V.scale(e2, Math.sin(a))), Math.sin(sw * DEG)))), t = look(n);
    // the first swing that does it, towards where the most is seen; if none does, the one that shows the most
    if (t && (t.ok ? !best.ok || t.seen > best.seen : !best.ok && Math.min(t.seen, 0.2) - Math.abs(V.dot(n, eye)) > Math.min(best.seen, 0.2) - Math.abs(V.dot(best.n || neck.d, eye)))) best = { ...t, n };
  }
  return best.n;
}

/**
 * The phases of a cut that carves the ends x and y (keys) off the piece that has both, along the new cut `id`.
 * view is the model AFTER the cut; toward: the direction of the eye (a tie between two loops goes to the one that
 * faces it). Each phase: { from, to, seconds } (layouts of one tree); the last `to` is at rest.
 */
export function planCut(L0, view, { x, y, id, toward = null }) {
  const A = cloneLayout(L0), X = Object.values(A.pieces).find((p) => p.ends.some((e) => e.key === x) && p.ends.some((e) => e.key === y));
  if (!X) return [{ from: L0, to: build(view), seconds: 0 }];
  const m = cutMap(view)[id], rho = rhoOf(m ? m.len : 2.6), F = frames(A)[X.id] || I3;
  const eye = V.norm(into(F, toward || FRONT)), cap = capPlan(view, A.cuts, X, x, y, eye);
  // 1. the ends that have to make room for the loop lean out of its way
  const G = cloneLayout(A), Xg = G.pieces[X.id];
  Xg.ends.forEach((e, i) => { e.fr = carry(e.fr, e.d, cap.dirs[i]); e.d = cap.dirs[i]; });
  const far = Math.max(...X.ends.map((e, i) => ang(e.d, cap.dirs[i])));
  // 2. the same picture with the piece already in two: what is inside the loop and what is outside, one ball still.
  // The side that has the neck to the parent keeps the piece's place and its frame; the other hangs on it.
  const S0 = cloneLayout(G), Xs = S0.pieces[X.id], RX = Xs.R;
  const capEnds = Xs.ends.filter((_, i) => cap.inside[i]), restEnds = Xs.ends.filter((_, i) => !cap.inside[i]);
  const keepCap = capEnds.some((e) => isUp(X, e)), stay = keepCap ? capEnds : restEnds, go = keepCap ? restEnds : capEnds;
  const nk = keepCap ? V.scale(cap.u, -1) : cap.u;                 // where the new neck stands on the side that stays
  let fr = V.sub(FRONT, V.scale(nk, V.dot(FRONT, nk)));
  if (len3(fr) < 0.35) fr = V.sub(UP, V.scale(nk, V.dot(UP, nk)));
  fr = V.norm(fr);
  const neck = { key: 'c' + id, c: id, d: nk, h: nk, fr, hf: fr }, Fc = childFrame(I3, neck, 0), childId = S0.next++;
  // (where an end stands now is its home from here on)
  S0.pieces[X.id] = { id: X.id, parent: X.parent, R: RX, ends: stay.map((e) => ({ ...e, h: e.d, hf: e.fr })).concat([neck]) };
  S0.pieces[childId] = { id: childId, parent: id, R: RX, ends: [{ key: 'c' + id, c: id, d: DOWN, h: DOWN, fr: FRONT, hf: FRONT }].concat(go.map((e) => { const d = V.norm(into(Fc, e.d)), f = carry(V.norm(into(Fc, e.fr)), d, d); return { ...e, d, h: d, fr: f, hf: f }; })) };
  S0.cuts[id] = { id, a: X.id, b: childId, roll: 0, base: 0, rho, sep: 0, lens: { RX, alpha: cap.alpha, cap: keepCap ? X.id : childId } };
  for (const c of Object.values(S0.cuts)) if (c.id !== id && c.a === X.id && go.some((e) => e.c === c.id)) c.a = childId;
  // 3. at rest: the two apart, each of its own size. No piece turns: the twists are counted from here. When ends had
  // to lean, the loop may face the eye, and the far piece would come to rest in front of the other (or behind it):
  // then its neck swings aside as it comes off, just far enough that neither hides a cone point of the other.
  if (!cap.still) { const to = aside(view, S0, S0.pieces[X.id], S0.pieces[childId], neck, eye); if (to) { neck.hf = carry(neck.fr, neck.d, to); neck.h = to; } }
  rebase(S0, view);
  const S1 = settle(cloneLayout(S0), view);
  S1.cuts[id].lens = S0.cuts[id].lens;
  const phases = [];
  if (!cap.still) phases.push({ from: A, to: G, seconds: clamp(0.25 + 0.5 * far, 0.3, 0.7) });
  phases.push({ from: S0, to: S1, seconds: 1.15, ease: 'split' });
  return phases;
}

/**
 * The phases of joining the two pieces at the cut `id`: the two balls run together into one, every end keeping its
 * place (an end leans only if it would stand across the loop the two meet at).
 */
export function planJoin(L0, view, id) {
  const A = cloneLayout(L0), c = A.cuts[id], P = c && A.pieces[c.a], Q = c && A.pieces[c.b];
  if (!P || !Q) return [{ from: L0, to: build(view), seconds: 0 }];
  const neck = P.ends.find((e) => e.c === id), Fq = childFrame(I3, neck, c.roll);
  // every end as it stands on the one ball, in the near piece's frame
  const all = P.ends.filter((e) => e.c !== id).map((e) => ({ e, q: false, d: e.d, fr: e.fr })).concat(Q.ends.filter((e) => e.c !== id).map((e) => ({ e, q: true, d: span(Fq, e.d), fr: span(Fq, e.fr) })));
  const RX = bodyR(all.length), feet = all.map((o) => footOf(view, A.cuts, RX, o.e)), pinned = all.map((o) => !o.q && isUp(P, o.e)), necks = all.map((o) => o.e.c !== undefined), dirs = all.map((o) => o.d);
  // the loop they meet at: round the neck with the far piece's ends inside it, or round its opposite with the near piece's
  let best = null;
  for (const far of [true, false]) {
    const inside = all.map((o) => o.q === far), s = scorer(dirs, feet, inside, pinned, necks, null)(far ? neck.d : V.scale(neck.d, -1));
    if (!best || s.s < best.s - 1e-9) best = { ...s, inside, far };
  }
  const to = relax(dirs, feet, all.map((o) => (o.q ? mobOf(Q, [o.e])[0] : mobOf(P, [o.e])[0])), { u: best.u, alpha: best.alpha, inside: best.inside });
  all.forEach((o, i) => { if (ang(to[i], o.d) < 1e-9) to[i] = o.d; o.to = to[i]; o.tf = carry(o.fr, o.d, to[i]); });
  // S1: still two pieces, drawn as one ball
  const S1 = cloneLayout(A), P1 = S1.pieces[c.a], Q1 = S1.pieces[c.b];
  for (const o of all) {
    const e = (o.q ? Q1 : P1).ends.find((t) => t.key === o.e.key);
    if (o.to === o.d) continue;
    e.d = o.q ? V.norm(into(Fq, o.to)) : o.to; e.fr = o.q ? carry(V.norm(into(Fq, o.tf)), e.d, e.d) : o.tf;
  }
  S1.cuts[id] = { ...S1.cuts[id], sep: 0, lens: { RX, alpha: best.alpha, cap: best.far ? Q.id : P.id } };
  P1.R = RX; Q1.R = RX;
  // M0: the same picture as one piece
  const M0 = cloneLayout(S1);
  M0.pieces[c.a] = { id: P.id, parent: P.parent, R: RX, ends: all.map((o) => ({ ...o.e, d: o.to, h: o.to, fr: o.tf, hf: o.tf })) };
  delete M0.pieces[c.b]; delete M0.cuts[id];
  for (const cc of Object.values(M0.cuts)) if (cc.a === c.b) cc.a = c.a;
  rebase(M0, view);
  const M1 = settle(cloneLayout(M0), view);
  const moved = M1.pieces[c.a].ends.some((e, i) => ang(e.d, M0.pieces[c.a].ends[i].d) > 0.2 * DEG);
  const A1 = cloneLayout(A);
  A1.cuts[id].lens = S1.cuts[id].lens;
  return [{ from: A1, to: S1, seconds: 1.0, ease: 'join' }, { from: M0, to: M1, seconds: moved ? 0.4 : 0 }];
}
