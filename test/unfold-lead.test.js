// The first leg of the tube, the band, the ball with a handle, the pouch and the bottle (his words of Thu 10 Dec 2026:
// "Some of the wallpaper groups: the transition is a little clunky. Make the transition better."): each sheet starts on
// the page's own figure, point for point, and travels to The Folding's surface. src/unfold-lead.js makes the plans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUnfold, mapUnfold, mapTiling } from '../src/unfold.js';
import { paperOf } from '../src/unfold-look.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { mapLead, leadLook, leadSecondsOf, LEAD_SECONDS } from '../src/unfold-first-leg.js';
import { rimAlong } from '../src/unfold-fit.js';
import { neckProfile, ballReach, leadPlan, MOBIUS_TILT, MOBIUS_FLARE, HORN_LOG, HORN_TOP, HORN_BLEND } from '../src/unfold-lead.js';
import { hypUnfoldKey } from '../src/unfold-hyp.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { rangeEuclid, setLengthEuclid } from '../src/euclidean.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { keptSurface } from './_unfold-start-helpers.js';
import { FAMOUS } from '../src/famous-data.js';

const KIND = { '**': 'tube', '*x': 'band', o: 'handle', '22*': 'pouch', '22x': 'crosscap', xx: 'bottle' };
const cache = new Map();
/** A flat surface's scene, the page's figure of it and its place on that figure. */
const of = (id) => {
  if (!cache.has(id)) {
    const m = makeModel(id), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    const fig = { pose: pose(build(view), view), feats: featuresOf(m) }, S = buildUnfold(id);
    cache.set(id, { S, fig, pl: placeOnFigure(S, fig) });
  }
  return cache.get(id);
};
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Every point of a set at its start, in the world. */
const startsOf = (pl, set) => { const out = []; for (let k = 0; k < set.from.length; k += 3) out.push(pl.toWorld([set.from[k], set.from[k + 1], set.from[k + 2]])); return out; };
/**
 * A handle's tube as gl3.js draws it: rings of radius rho about the line's points, each across the line's direction
 * there (out of the port at the first point, into the other port at the last, along its neighbours between; between
 * two points both are mixed). -> (p) => how far p is from the nearest ring: off its plane and off its radius.
 */
const tubeOf = (tb, K = 48) => {
  const P = tb.path, n = P.length, T = P.map((q, i) => (i === 0 ? unit(tb.a.dir) : i === n - 1 ? unit(tb.b.dir.map((x) => -x)) : unit(sub(P[i + 1], P[i - 1])))), rings = [];
  for (let i = 1; i < n; i++) for (let k = 0; k <= K; k++) { const u = k / K; rings.push({ c: [0, 1, 2].map((j) => P[i - 1][j] + (P[i][j] - P[i - 1][j]) * u), t: unit([0, 1, 2].map((j) => T[i - 1][j] + (T[i][j] - T[i - 1][j]) * u)) }); }
  return (p) => { let best = Infinity; for (const r of rings) { const d = sub(p, r.c); best = Math.min(best, Math.hypot(dot(d, r.t), Math.hypot(d[0], d[1], d[2]) - tb.rho)); } return best; };
};
/** The total turn of a band's width about its middle line, in whole turns: mid(k), edge(k) for k = 0..N round once. */
const twistOf = (mid, edge, N) => {
  let tw = 0;
  for (let k = 0; k < N; k++) {
    const c0 = mid(k), c1 = mid(k + 1), T = unit(sub(c1, c0)), w0 = sub(edge(k), c0), w1 = sub(edge(k + 1), c1);
    const p0 = unit(sub(w0, T.map((x) => x * dot(w0, T)))), p1 = unit(sub(w1, T.map((x) => x * dot(w1, T))));
    tw += Math.atan2(dot(cross(p0, p1), T), dot(p0, p1));
  }
  return tw / (2 * Math.PI);
};

test('a neck\'s profile: the ball\'s radius at its foot, the rim at its rim, and no step between', () => {
  for (const id of ['o', '22*']) {
    const ball = of(id).fig.pose.pieces[0];
    for (const e of ball.ends.filter((x) => x.kind !== 'spike')) {
      const pr = neckProfile(ball.R, e);
      assert.ok(Math.abs(pr.foot - e.thB) < 1e-12 && Math.abs(pr.rim - Math.atan2(e.rimR, e.rimH)) < 1e-9, `${id}: its foot and its rim`);
      assert.ok(Math.abs(pr.at(pr.foot) - ball.R) < 1e-9 && Math.abs(pr.at(pr.foot + 0.2) - ball.R) < 1e-12, `${id}: the ball's own radius from the foot on`);
      assert.ok(Math.abs(pr.at(pr.rim) - Math.hypot(e.rimH, e.rimR)) < 1e-9 && Math.abs(pr.at(0) - Math.hypot(e.rimH, e.rimR)) < 1e-9, `${id}: the rim's distance at the rim`);
      // (the rim itself: the page's own centre of it, and a point of it)
      assert.ok(dist3(e.rimC, [ball.c[0] + e.rimH * e.dir[0], ball.c[1] + e.rimH * e.dir[1], ball.c[2] + e.rimH * e.dir[2]]) < 1e-9, `${id}: the page's rim`);
      let worst = 0, last = pr.at(pr.foot);
      for (let i = 1; i <= 400; i++) { const g = pr.foot + (pr.rim - pr.foot) * (i / 400), r = pr.at(g); worst = Math.max(worst, Math.abs(r - last)); last = r; assert.ok(r >= ball.R - 1e-9, `${id}: a neck stands out of the ball`); }
      assert.ok(worst < 0.01 * ball.R, `${id}: no step along the neck (${worst})`);
    }
    const reach = ballReach(ball);
    assert.equal(typeof reach, 'function', id);
    for (const e of ball.ends.filter((x) => x.kind === 'spike')) assert.ok(dist3(e.tip, [ball.c[0] + reach(e.dir) * e.dir[0], ball.c[1] + reach(e.dir) * e.dir[1], ball.c[2] + reach(e.dir) * e.dir[2]]) < 1e-9, `${id}: a spike's tip`);
    assert.ok(Math.abs(reach([0, 1, 0]) - ball.R) < 1e-12, `${id}: the bare ball toward the eye`);
  }
  // (a ball with an end the motion does not know: none)
  assert.equal(ballReach(of('22x').fig.pose.pieces[0]), null, 'a cross-cap');
});

test('the tube, band, handle, pouch, cross-cap and bottle move', () => {
  for (const [id, kind] of Object.entries(KIND)) {
    const { S, pl } = of(id);
    assert.equal(pl.kind, kind, id);
    assert.equal(leadSecondsOf(pl), LEAD_SECONDS, `${id}: a motion's time`);
    assert.ok(pl.sets && pl.sets[0].arr === S.pos && pl.sets.every((s) => s.from.length === s.to.length && s.from.every(Number.isFinite)), `${id}: every point has a start`);
    assert.equal(leadLook(pl, 0).shape, 0, id); assert.equal(leadLook(pl, 1).shape, 1, id);
  }
  // (no plan for a figure that is not the one a plan knows)
  assert.equal(leadPlan(of('**').S, of('*x').fig.pose, []), null, 'a tube\'s sheet and a band');
  assert.equal(leadPlan(of('o').S, of('**').fig.pose, []), null, 'a torus\'s sheet and a tube');
  assert.equal(leadPlan(of('2222').S, of('2222').fig.pose, of('2222').fig.feats), null, 'a pillow has its own motion');
  assert.equal(leadPlan(null, null, []), null);
});

test('** : the sheet starts on the page\'s tube, rim on rim, and only its proportions change', () => {
  const { S, fig, pl } = of('**'), p = fig.pose.pieces[0], tb = p.tube;
  assert.equal(pl.turn, Math.PI / 2, 'The Folding\'s tube stands upright');
  for (const w of startsOf(pl, pl.sets[0])) {
    assert.ok(Math.abs(Math.hypot(w[0] - p.c[0], w[1] - p.c[1]) - tb.waistR) < 1e-5 && Math.abs(w[2] - p.c[2]) <= tb.halfH + 1e-5, 'on the page\'s tube');
  }
  // the mirrors start on the two rims, one each
  const rims = new Set();
  S.edges.forEach((e, i) => {
    if (!e.mirror) return;
    const z = startsOf(pl, pl.sets[1 + i]).map((w) => (w[2] - p.c[2]) / tb.halfH);
    assert.ok(z.every((v) => Math.abs(Math.abs(v) - 1) < 1e-5 && Math.sign(v) === Math.sign(z[0])), 'a mirror starts on a rim');
    rims.add(Math.sign(z[0]));
  });
  assert.equal(rims.size, 2, 'both rims');
  // each point keeps its direction from the axis: it moves straight in and along
  const set = pl.sets[0];
  let worst = 0;
  for (let k = 0; k < set.from.length; k += 3) {
    const a = pl.toWorld([set.from[k], set.from[k + 1], set.from[k + 2]]), b = pl.toWorld([set.to[k], set.to[k + 1], set.to[k + 2]]);
    worst = Math.max(worst, Math.abs(Math.atan2(a[1] - p.c[1], a[0] - p.c[0]) - Math.atan2(b[1] - p.c[1], b[0] - p.c[0])));
  }
  assert.ok(worst < 1e-5 || Math.abs(worst - 2 * Math.PI) < 1e-5, `nothing turns about the axis (${worst})`);
});

test('*x : The Folding\'s band is asked for the page\'s twist, and the sheet starts on the page\'s band', () => {
  const { S, fig, pl } = of('*x'), p = fig.pose.pieces[0], tb = p.tube, P = S.fold.params;
  assert.equal(P.twist, -1, 'the other twist');
  // the two bands are twisted one way in the world: the page's, and The Folding's as it stands on the page
  const ct = Math.cos(MOBIUS_TILT), st = Math.sin(MOBIUS_TILT), N = 360;
  const page = (u, s) => { const w = s * tb.halfH, rad = tb.waistR + w * Math.cos(u / 2), lx = rad * Math.cos(u), ly = rad * Math.sin(u), lz = w * Math.sin(u / 2); return [p.c[0] + lx, p.c[1] + ly * ct - lz * st, p.c[2] + ly * st + lz * ct]; };
  const F = S.fold.at(1), o = [0, 0, 0];
  const fold = (e, c) => { F(P.axis * P.across[0] + e * P.along[0] + c * P.across[0], P.axis * P.across[1] + e * P.along[1] + c * P.across[1], 0, o); return pl.toWorld([o[0], o[1], o[2]]); };
  const twPage = twistOf((k) => page((2 * Math.PI * k) / N, 0), (k) => page((2 * Math.PI * k) / N, 0.5), N);
  const twFold = twistOf((k) => fold((P.glide * k) / N, 0), (k) => fold((P.glide * k) / N, 0.3 * P.halfWidth), N);
  assert.ok(Math.abs(twPage + 0.5) < 1e-6 && Math.abs(twFold + 0.5) < 1e-6, `both a half turn one way (${twPage}, ${twFold})`);
  assert.ok(Math.abs(pl.turn - Math.PI / 2) < 1e-12, 'it lies flat where the page\'s band lies flat');
  // every start is a point of the page's band: untipped, its offset from the ring's circle is along the band's width there
  const flare = tb.flare && tb.flare[0] ? 1 + MOBIUS_FLARE : 1;
  for (const w of startsOf(pl, pl.sets[0])) {
    const lx = w[0] - p.c[0], y = w[1] - p.c[1], z = w[2] - p.c[2], ly = y * ct + z * st, lz = -y * st + z * ct;
    const u = Math.atan2(ly, lx), a = Math.hypot(lx, ly) - tb.waistR, wide = a * Math.cos(u / 2) + lz * Math.sin(u / 2), off = -a * Math.sin(u / 2) + lz * Math.cos(u / 2);
    assert.ok(Math.abs(off) < 1e-5 && Math.abs(wide) <= tb.halfH * flare + 1e-5, `on the page's band (${off}, ${wide})`);
  }
  // the mirror starts on the band's one edge
  S.edges.forEach((e, i) => {
    if (!e.mirror) return;
    for (const w of startsOf(pl, pl.sets[1 + i])) {
      const lx = w[0] - p.c[0], y = w[1] - p.c[1], z = w[2] - p.c[2], ly = y * ct + z * st, lz = -y * st + z * ct, u = Math.atan2(ly, lx);
      assert.ok(Math.abs(Math.abs((Math.hypot(lx, ly) - tb.waistR) * Math.cos(u / 2) + lz * Math.sin(u / 2)) - tb.halfH * flare) < 1e-4, 'the mirror on the edge');
    }
  });
  // and the way is short: the band tips toward the eye and changes its proportions
  const set = pl.sets[0];
  let sum = 0;
  for (let k = 0; k < set.from.length; k += 3) sum += dist3(pl.toWorld([set.from[k], set.from[k + 1], set.from[k + 2]]), pl.toWorld([set.to[k], set.to[k + 1], set.to[k + 2]]));
  assert.ok(sum / S.n < 0.3 * fig.pose.radius, `a short way (${sum / S.n})`);
});

test('o : the sheet starts on the ball and its handle, and the seam round the tube opens on the handle\'s waist', () => {
  const { S, fig, pl } = of('o'), ball = fig.pose.pieces[0], tb = fig.pose.tubes[0], reach = ballReach(ball), offTube = tubeOf(tb);
  let onHandle = 0, onBall = 0, worst = 0;
  for (const w of startsOf(pl, pl.sets[0])) {
    const d = unit(sub(w, ball.c)), eb = Math.abs(dist3(w, ball.c) - reach(d)), eh = eb < 1e-6 ? Infinity : offTube(w);
    if (eh < eb) onHandle++; else onBall++;
    worst = Math.max(worst, Math.min(eb, eh));
  }
  assert.ok(worst < 4e-3 * ball.R, `every start on the ball, a neck or the handle as the page draws it (${worst})`);
  assert.ok(onHandle > 0.15 * S.n && onBall > 0.3 * S.n, `both have their share of the sheet (${onHandle}, ${onBall})`);
  // the seam round the tube: all of it round the handle's waist
  const waist = tb.path[tb.path.length >> 1];
  let got = 0;
  S.edges.forEach((e, i) => {
    const ws = startsOf(pl, pl.sets[1 + i]), far = Math.max(...ws.map((w) => dist3(w, waist)));
    if (far < 1.02 * tb.rho) got++;
  });
  assert.ok(got >= 1, 'a seam starts round the waist');
  assert.ok(Math.abs(pl.turn + Math.PI / 2) < 1e-5, `The Folding's ring stands a quarter turn round (${pl.turn})`);
});

test('22* : the sheet starts on the ball: its cone points on the spikes, its mirror on the neck\'s rim, a leaf on each half', () => {
  const { S, fig, pl } = of('22*'), ball = fig.pose.pieces[0], reach = ballReach(ball), neck = ball.ends.find((e) => e.kind !== 'spike');
  for (const w of startsOf(pl, pl.sets[0])) {
    const d = unit(sub(w, ball.c));
    assert.ok(Math.abs(dist3(w, ball.c) - reach(d)) < 1e-4 * ball.R, 'on the ball, a spike or the neck');
  }
  // each cone point on the tip of the spike of its own feature
  mapLead(S, pl, 0);
  const taken = new Set();
  for (const c of S.cones) {
    const e = ball.ends.find((x) => x.kind === 'spike' && x.f === pl.match.get(c.cls));
    assert.ok(e && dist3(pl.toWorld(c.p), e.tip) < 1e-4 * ball.R, 'a cone point starts on the tip of its spike');
    taken.add(e.f);
  }
  assert.equal(taken.size, 2, 'one spike each');
  // the mirror: on the neck's rim, the circle of radius rimR about rimC across the neck's axis
  S.edges.forEach((e, i) => {
    if (!e.mirror) return;
    for (const w of startsOf(pl, pl.sets[1 + i])) {
      const r = sub(w, neck.rimC);
      assert.ok(Math.abs(Math.hypot(r[0], r[1], r[2]) - neck.rimR) < 1e-4 && Math.abs(dot(r, neck.dir)) < 1e-4, 'the mirror on the rim');
    }
  });
  // the leaf toward the eye starts on the half toward the eye (the world's +y), the other on the other
  const set = pl.sets[0];
  for (let v = 0; v < S.n; v++) {
    const z = set.to[3 * v + 2], y = pl.toWorld([set.from[3 * v], set.from[3 * v + 1], set.from[3 * v + 2]])[1] - ball.c[1];
    if (Math.abs(z) > 1e-3) assert.ok(z * y >= -1e-6, 'a leaf keeps its side');
  }
  // the turn: the one that brings the two cone points and the mouth nearest the spikes and the rim
  const marks = [];
  const seen = new Set();
  mapUnfold(S, 1);
  for (const c of S.cones) { if (seen.has(c.cls)) continue; seen.add(c.cls); marks.push({ a: c.p.slice(), b: ball.ends.find((x) => x.kind === 'spike' && x.f === pl.match.get(c.cls)).tip }); }
  const mir = S.edges.find((e) => e.mirror), mid = [0, 0, 0];
  for (let k = 0; k < mir.out.length; k += 3) { mid[0] += mir.out[k] / (mir.out.length / 3); mid[1] += mir.out[k + 1] / (mir.out.length / 3); }
  marks.push({ a: mid, b: neck.rimC });
  const off = (turn) => {
    let sum = 0;
    for (const m of marks) {
      const w = pl.toWorld([m.a[0], m.a[1], 0]), u = -(w[0] - pl.cw[0]), v = w[2] - pl.cw[2], k = Math.cos(turn), q = Math.sin(turn);
      sum += (-(m.b[0] - pl.cw[0]) - (u * k - v * q)) ** 2 + (m.b[2] - pl.cw[2] - (u * q + v * k)) ** 2;
    }
    return sum;
  };
  for (const d of [-0.3, -0.05, 0.05, 0.3, Math.PI]) assert.ok(off(0) <= off(d) + 1e-6, `no other turn brings its marks nearer (${d})`);
});

test('22× starts on both spikes and the whole pinched seam, including when dragged back from the tile', () => {
  const { lo, hi } = rangeEuclid(makeModel('22x').st);
  for (const len of [lo, 2, hi]) {
    const m = makeModel('22x');
    setLengthEuclid(m.st, len);
    const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    const fig = { pose: pose(build(view), view), feats: featuresOf(m) };
    const ball = fig.pose.pieces[0], cap = ball.ends.find((e) => e.kind === 'cross');
    const S = buildUnfold('22x'), pl = placeOnFigure(S, fig);
    assert.equal(pl.kind, 'crosscap');
    const pin = (sign) => ball.c.map((c, i) => c + cap.dir[i] * (ball.R + cap.H + sign * cap.k));
    const outer = pin(1), inner = pin(-1), axis = sub(inner, outer);
    // The two long edges along the pocket opening each close onto the same line twice.
    const lips = S.edges.filter((e) => e.pts[1] === e.pts[3]);
    assert.equal(lips.length, 2);
    for (const t of [1, 0]) {
      mapUnfold(S, t);
      mapLead(S, pl, 0.2);
      assert.equal(S.axis.length, 1);
      for (const c of S.cones) {
        const tip = ball.ends.find((e) => e.kind === 'spike' && e.f === pl.match.get(c.cls)).tip;
        assert.ok(dist3(pl.toWorld(c.p), tip) < 1e-5);
      }
      for (const line of [S.axis[0], ...lips.map((e) => e.out)]) {
        let hi = -Infinity, lo = Infinity;
        for (let k = 0; k < line.length; k += 3) {
          const d = sub(pl.toWorld(line.subarray(k, k + 3)), outer);
          const u = dot(d, axis) / dot(axis, axis);
          assert.ok(dist3(d, axis.map((x) => u * x)) < 1e-5, 'a point left the seam');
          hi = Math.max(hi, u); lo = Math.min(lo, u);
        }
        assert.ok(Math.abs(lo) < 1e-5 && Math.abs(hi - 1) < 1e-5, 'both pinches');
      }
    }
  }
});

/**
 * On the way no part of a sheet turns over, the way is shorter than the figure is wide, and the leg ends in the
 * folded surface. meanMost, farMost: the most the mean way and the longest may be, in the figure's radius; overMost: the
 * share of the triangles that may turn over in a step.
 */
const wayHolds = (id, { S, fig, pl }, meanMost = 0.36, farMost = 0.8, overMost = 0.004) => {
  {
    const tri = S.M.tri, nT = tri.length / 3;
    const normals = (w) => {
      mapLead(S, pl, w);
      const out = new Float64Array(3 * nT);
      for (let t = 0; t < nT; t++) {
        const a = 3 * tri[3 * t], b = 3 * tri[3 * t + 1], c = 3 * tri[3 * t + 2], P = S.pos;
        const n = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]);
        out[3 * t] = n[0]; out[3 * t + 1] = n[1]; out[3 * t + 2] = n[2];
      }
      return out;
    };
    // (the shape goes from 0 to 1 over w in [0.22, 1]: eleven steps of it)
    let last = normals(0), over = 0;
    for (let i = 1; i <= 11; i++) {
      const now = normals(0.22 + (0.78 * i) / 11);
      for (let t = 0; t < nT; t++) if (last[3 * t] * now[3 * t] + last[3 * t + 1] * now[3 * t + 1] + last[3 * t + 2] * now[3 * t + 2] < 0) over++;
      last = now;
    }
    assert.ok(over <= overMost * nT * 11, `${id}: ${over} of ${nT} triangles turned over between two steps`);
    const set = pl.sets[0];
    let worst = 0, sum = 0;
    for (let k = 0; k < set.from.length; k += 3) { const d = dist3(pl.toWorld([set.from[k], set.from[k + 1], set.from[k + 2]]), pl.toWorld([set.to[k], set.to[k + 1], set.to[k + 2]])); worst = Math.max(worst, d); sum += d; }
    assert.ok(worst < farMost * fig.pose.radius && sum / S.n < meanMost * fig.pose.radius, `${id}: the longest way ${worst}, the mean ${sum / S.n}, the figure's radius ${fig.pose.radius}`);
    mapLead(S, pl, 1);
    const end = Float32Array.from(S.pos);
    mapUnfold(S, 1);
    let off = 0;
    for (let i = 0; i < end.length; i++) off = Math.max(off, Math.abs(end[i] - S.pos[i]));
    assert.ok(off < 1e-6, `${id}: the leg ends in the folded surface (${off})`);
  }
};

test('a figure of one side begins in its one colour, and has both by the end of the leg, at the tile and over the pattern', () => {
  // (the bands were half sand, half teal from the first moment, over a band that the page draws teal all round: two colours
  //  one through the other, and nearly all of it from behind. The Klein bottle had this from the first)
  const look = { outside: [[0, 1, 0], [0, 1, 0]], inside: [[1, 0, 0], [1, 0, 0]], fade: [1, 1, 1] }, colours = (S) => { const { colours: c } = paperOf(S, 1, look, 1); return [c.printFront ? c.printFront[0] : c.front, c.printBack ? c.printBack[0] : c.back].map((x) => x.map((v) => Math.round(1000 * v) / 1000).join()); };
  for (const id of ['xx', '*x', 'ix']) {
    const { S, pl } = id === 'ix' ? keptSurface('ix') : of(id);
    assert.equal(pl.oneSided, true, id);
    mapLead(S, pl, 0);
    assert.equal(...colours(S), `${id}: one colour at the start`);
    let was = 0;
    for (let w = 0; w <= 1.0001; w += 0.05) { mapLead(S, pl, w); assert.ok(S.twoTone >= was - 1e-12 && S.twoTone - was < 0.26, `${id}: the second colour comes evenly`); was = S.twoTone; }
    assert.equal(was, 1, id);
    mapLead(S, pl, 0.3); mapTiling(S, 0.4);
    assert.notEqual(...colours(S), `${id}: two colours over the pattern, straight from the first leg`);
    mapLead(S, pl, 0.3); mapUnfold(S, 0.5);
    assert.notEqual(...colours(S), `${id}: and as it opens`);
    mapUnfold(S, 1);
  }
  for (const id of ['**', 'o', '22*', '22x']) assert.ok(!of(id).pl.oneSided, id);
});

test('on the way no part of a sheet turns over, and the way is shorter than the figure is wide', () => {
  // (the Klein bottle's tube goes through its own wall, and the page's ball has a pinched cap at either end: a ring of the
  //  tube is a great circle of the ball, so its points come from farther, and where a cap's pinch opens a little of it turns over)
  for (const id of Object.keys(KIND)) if (id === 'xx') wayHolds(id, of(id), 0.55, 1.2, 0.012); else wayHolds(id, of(id));
});

// ---- a ball with necks, of the hyperbolic plane -------------------------------------------------------------------------
// His note of Fri 11 Dec 2026, 18:27, on 22×: "the initial transition is kind of clunky; I need to make sure the
// transitions are nice at the very beginning." The class of that note is every first leg. Here: the surfaces of the
// hyperbolic plane that the page draws as one ball with a neck (a mirror's rim with no corner, or a funnel, whose
// neck goes on into a bell), beside cone points and cusps. They went from the figure to the sheet by a fade of two
// shapes; unfold-lead.js's necksPlan starts the sheet on the ball. The list is the page's own: every entry of the
// catalogue with such a figure and an unfolding, and some typed ones, the mixed ones among them (2f∗ was the
// figure's mirror image until the cell's ends went round in the ball's order: hyperbolic/orbifolds.js, defForRims).

const sigs = new Map();
/** A surface by its signature as typed: its unfolding (null with none), the page's figure, the place on it. */
const ofSig = (sig) => {
  if (!sigs.has(sig)) {
    const m = makeModel(parseSignature(sig));
    let o = { hyp: m.kind === 'H', S: null, fig: null, pl: null };
    if (o.hyp) {
      const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, key = hypUnfoldKey(sigOf(m));
      const fig = { pose: pose(build(view), view), feats: featuresOf(m) }, S = key ? buildUnfold(key) : null;
      o = { hyp: true, S, fig, pl: S ? placeOnFigure(S, fig) : null };
    }
    sigs.set(sig, o);
  }
  return sigs.get(sig);
};
/** The page draws it as one ball whose ends are spikes, horns and necks with a round rim, one of those at least. */
const isNeckBall = (fig) => {
  const P = fig.pose.pieces, b = P.length === 1 ? P[0] : null;
  return !!b && !b.shape && !(fig.pose.tubes || []).length && (b.ends || []).length >= 2 && b.ends.every((e) => e.kind === 'spike' || e.kind === 'mirror') && b.ends.some((e) => e.kind === 'mirror');
};
const FROM_CATALOGUE = FAMOUS.entries.map((e) => e.ascii || e.sig).filter((sig) => { try { const o = ofSig(sig); return o.hyp && !!o.S && isNeckBall(o.fig); } catch { return false; } });
const TYPED = ['2**', '22**', '23ff', '22f*', '33f', '27f', '2ff', 'ff*', 'f**', '2222f', 'fffff', 'i**', 'if*', '2if', 'iiif'];
const NECK_BALLS = [...new Set([...FROM_CATALOGUE, ...TYPED])];
const scale3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k], len3 = (a) => Math.hypot(a[0], a[1], a[2]);

test('a ball with necks: every such surface of the catalogue, and typed ones, begins with a motion', () => {
  for (const sig of ['fff', '***', 'ffi', 'fii', '23f', '222f', 'ffff', '2f*', '23*']) assert.ok(FROM_CATALOGUE.includes(sig), `the catalogue's ${sig} is a ball with necks (found: ${FROM_CATALOGUE.join(' ')})`);
  for (const sig of NECK_BALLS) {
    const { S, pl } = ofSig(sig);
    assert.equal(pl.kind, 'necks', sig);
    assert.equal(leadSecondsOf(pl), LEAD_SECONDS, `${sig}: a motion's time`);
    assert.ok(pl.sets && pl.sets[0].arr === S.pos && pl.sets.every((s) => s.from.length === s.to.length && s.from.every(Number.isFinite)), `${sig}: every point has a start`);
    assert.equal(leadLook(pl, 0).shape, 0, sig); assert.equal(leadLook(pl, 1).shape, 1, sig);
  }
  // a mirror with corners on the ball is a crown: this plan's too. A tube between two mirrors, a plate with half funnels
  // and a corner at infinity on a plate have their own (test/unfold-starts.test.js holds where each starts); all of them
  // faded until Sat 12 Dec 2026 (his note of the evening before, 20:54: "I need smooth transitions for all examples").
  // A ball of cone points alone keeps the pillow's own motion, and a plate with one cone point has its own (below)
  for (const [sig, kind] of Object.entries({ '33*22': 'necks', '22*i': 'necks', '*22*': 'tube', '*|*|*': 'plate' })) assert.equal(ofSig(sig).pl.kind, kind, sig);
  assert.equal(ofSig('237').pl.kind, 'morph');
  assert.equal(ofSig('3*4').pl.kind, 'cone-plate');
  // a sheet and a ball that is not its own: no plan. Nor without the picture's plane.
  const frame = { U: [-1, 0, 0], V: [0, 0, 1], N: [0, 1, 0], horn: { LOG: HORN_LOG, TOP: HORN_TOP, BLEND: HORN_BLEND } };
  const fff = ofSig('fff');
  assert.ok(leadPlan(fff.S, fff.fig.pose, fff.fig.feats, frame), 'fff on its own ball');
  assert.equal(leadPlan(fff.S, ofSig('23f').fig.pose, ofSig('23f').fig.feats, frame), null, 'three waists and a ball with one');
  assert.equal(leadPlan(fff.S, ofSig('***').fig.pose, ofSig('***').fig.feats, frame), null, 'a waist is not a mirror');
  assert.equal(leadPlan(ofSig('23f').S, ofSig('27f').fig.pose, ofSig('27f').fig.feats, frame), null, 'a cone point of another order');
  assert.equal(leadPlan(fff.S, fff.fig.pose, fff.fig.feats), null, 'without the picture\'s plane');
});

test('a ball with necks: every point of the sheet starts on the page\'s figure, the ball, a spike, a horn, a neck, or a funnel\'s bell, which its collar covers', () => {
  for (const sig of NECK_BALLS) {
    const { S, fig, pl } = ofSig(sig), ball = fig.pose.pieces[0], reach = ballReach(ball, HORN_LOG), set = pl.sets[0];
    const bells = ball.ends.filter((e) => e.kind === 'mirror' && e.flare), far = new Map(bells.map((e) => [e, 0]));
    assert.ok(reach, `${sig}: the ball's reach`);
    let onBell = 0;
    for (const w of startsOf(pl, set)) {
      const d = sub(w, ball.c);
      // (beyond a funnel's rim along its axis: the bell, figure-sizes.js BELL, rings { A, B } in the rim's radius, as gl3-figure.js revolves them)
      const e = bells.find((b) => dot(d, b.dir) > b.rimH + 1e-7 && len3(sub(d, scale3(b.dir, dot(d, b.dir)))) < 1.02 * b.bell.wide * b.rimR);
      if (!e) { assert.ok(Math.abs(len3(d) - reach(unit(d))) < 1e-4 * ball.R, `${sig}: a point off the ball by ${Math.abs(len3(d) - reach(unit(d)))}`); continue; }
      const A = (dot(d, e.dir) - e.rimH) / e.rimR, rad = len3(sub(d, scale3(e.dir, dot(d, e.dir)))) / e.rimR, R = e.bell.rings;
      let i = 0;
      while (i < R.length - 2 && R[i + 1].A < A) i++;
      const B = R[i].B + ((R[i + 1].B - R[i].B) * (A - R[i].A)) / (R[i + 1].A - R[i].A);
      assert.ok(A <= R[R.length - 1].A + 1e-5 && Math.abs(rad - B) < 1e-4, `${sig}: a point off its bell (${A} along, ${rad} out, the bell ${B})`);
      far.set(e, Math.max(far.get(e), A)); onBell++;
    }
    // (a funnel's collar starts on all of its bell, out to the bell's own rim; a surface without funnels has none)
    assert.equal(onBell > 0, bells.length > 0, `${sig}: ${onBell} points on bells, ${bells.length} bells`);
    for (const e of bells) { const top = e.bell.rings[e.bell.rings.length - 1].A; assert.ok(Math.abs(far.get(e) - top) < 1e-4 * top, `${sig}: a collar reaches ${far.get(e)} of its bell's ${top}`); }
    // the leaf toward the eye on the half toward the eye (the world's +y), the other on the other
    for (let v = 0; v < S.n; v++) {
      const z = set.to[3 * v + 2], y = pl.toWorld([set.from[3 * v], set.from[3 * v + 1], set.from[3 * v + 2]])[1] - ball.c[1];
      if (Math.abs(z) > 1e-3) assert.ok(z * y >= -1e-6, `${sig}: a leaf keeps its side`);
    }
  }
});

test('a ball with necks: cone points on their spikes, cusps at their horns\' ends, each mirror and waist on its neck\'s rim, the glued sides on the ball\'s outline', () => {
  for (const sig of NECK_BALLS) {
    const { S, fig, pl } = ofSig(sig), ball = fig.pose.pieces[0], necks = ball.ends.filter((e) => e.kind === 'mirror');
    mapLead(S, pl, 0);
    const taken = new Map();
    for (const c of S.cones) {
      const e = ball.ends.find((x) => x.kind === 'spike' && x.f === pl.match.get(c.cls));
      assert.ok(e && !!e.cusp === (c.order === Infinity), `${sig}: a point of order ${c.order} has its own end`);
      // (a cusp's mark stands for a point at infinity: near the end of its horn, not on it)
      assert.ok(dist3(pl.toWorld(c.p), e.tip) < (e.cusp ? 0.03 : 1e-4) * ball.R, `${sig}: a point of order ${c.order} starts ${dist3(pl.toWorld(c.p), e.tip)} from its end`);
      if (taken.has(c.cls)) assert.equal(taken.get(c.cls), e.f); else taken.set(c.cls, e.f);
    }
    assert.equal(new Set(taken.values()).size, taken.size, `${sig}: one end for each point`);
    assert.equal(taken.size, ball.ends.filter((e) => e.kind === 'spike').length, `${sig}: every spike and horn is some point's`);
    // a mirror, or a waist: on one neck's rim, the circle of radius rimR about rimC across the neck's axis
    const rimOf = new Map();
    S.edges.forEach((e, i) => {
      if (!e.mirror && !e.open) return;
      const ws = startsOf(pl, pl.sets[1 + i]);
      const neck = necks.find((n) => ws.every((w) => { const r = sub(w, n.rimC); return Math.abs(len3(r) - n.rimR) < 1e-4 && Math.abs(dot(r, n.dir)) < 1e-4; }));
      assert.ok(neck && !!neck.flare === !!e.open, `${sig}: ${e.open ? 'a waist' : 'a mirror'} on ${neck ? (neck.flare ? 'a funnel\'s rim' : 'a mirror\'s rim') : 'no rim'}`);
      rimOf.set(neck, (rimOf.get(neck) || 0) + 1);
    });
    assert.equal(rimOf.size, necks.length, `${sig}: every neck's rim has its mirror or its waist`);
    // a crease is a glued side: on the great circle of the picture's plane, which is the ball's outline for the eye at home
    S.creases.forEach((c, j) => {
      for (const w of startsOf(pl, pl.sets[1 + S.edges.length + j])) assert.ok(Math.abs(w[1] - ball.c[1]) < 1e-6, `${sig}: a crease ${Math.abs(w[1] - ball.c[1])} off the picture's plane`);
    });
    mapUnfold(S, 1);
  }
});

test('a ball with necks: the sheet is turned so that its ends stand nearest the ball\'s, and on the way nothing turns over', () => {
  for (const sig of NECK_BALLS) {
    const o = ofSig(sig), { S, fig, pl } = o, ball = fig.pose.pieces[0], necks = ball.ends.filter((e) => e.kind === 'mirror');
    // each end's direction on the paper, from the paper's middle, and on the ball, in the picture's plane (x to the left, z up)
    mapUnfold(S, 1);
    const pairs = [], seen = new Set();
    const az = (d) => Math.atan2(d[2], -d[0]);
    for (const c of S.cones) {
      if (seen.has(c.cls)) continue;
      seen.add(c.cls);
      pairs.push([Math.atan2(c.p[1], c.p[0]), az(ball.ends.find((x) => x.kind === 'spike' && x.f === pl.match.get(c.cls)).dir)]);
    }
    const mouths = new Map();
    S.edges.forEach((e, i) => {
      if (!e.mirror && !e.open) return;
      const ws = startsOf(pl, pl.sets[1 + i]), neck = necks.find((n) => ws.every((w) => Math.abs(len3(sub(w, n.rimC)) - n.rimR) < 1e-4));
      // (a mouth's own direction: its point nearest the paper's middle, over all the edges that lie on it)
      let best = mouths.get(neck) || { r: Infinity, a: 0 };
      for (let k = 0; k < e.out.length; k += 3) { const r = Math.hypot(e.out[k], e.out[k + 1]); if (r < best.r) best = { r, a: Math.atan2(e.out[k + 1], e.out[k]) }; }
      mouths.set(neck, best);
    });
    for (const [neck, m] of mouths) pairs.push([m.a, az(neck.dir)]);
    assert.equal(pairs.length, ball.ends.length, `${sig}: an end of the paper for each of the ball's`);
    const near = (turn) => pairs.reduce((s, [a, b]) => s + Math.cos(b - a - turn), 0);
    for (const d of [-0.3, -0.05, 0.05, 0.3, Math.PI]) assert.ok(near(pl.turn) >= near(pl.turn + d) - 2e-3, `${sig}: turned by ${d} more its ends would stand nearer (${near(pl.turn)} against ${near(pl.turn + d)})`);
    // (a cell with a cusp and a funnel is long, and its ball round: the mean way may be a little more than a flat surface's)
    wayHolds(sig, o, 0.4);
  }
});

// ---- a plate with a cone point, of the hyperbolic plane -----------------------------------------------------------------
// His note of Fri 11 Dec 2026, 20:54, on ∗642 unfolding: "The transition is clunky. I need smooth transitions for all
// examples". Here: the surfaces of the hyperbolic plane that the page draws as a plate with one cone point on it and
// corners on its mirror (the catalogue's 2∗32, 3∗4 and 4∗3). They went from the plate to the sheet by a fade of two
// shapes; now the sheet starts on the plate, a leaf on each half of it (unfold-figure-ways.js, conePlateHyp). The list is the
// page's own: every entry of the catalogue with such a figure and an unfolding, and typed ones whose cell has four,
// five and six sides (2∗33: the plate's two corners are one corner of the cell, once on each leaf).

/** The page draws it as one plate with one cone point on it, and no corner at infinity. */
const isConePlate = (fig) => {
  const P = fig.pose.pieces, b = P.length === 1 ? P[0] : null;
  return !!b && b.shape === 'plate' && !!b.plate && (b.plate.interiorCones || []).length === 1 && (b.plate.cornerPts || []).length > 0 && !b.plate.cornerPts.some((c) => c.ideal);
};
const PLATES_FROM_CATALOGUE = FAMOUS.entries.map((e) => e.ascii || e.sig).filter((sig) => { try { const o = ofSig(sig); return o.hyp && !!o.S && isConePlate(o.fig); } catch { return false; } });
const PLATES_TYPED = ['5*2', '3*5', '2*23', '7*2', '2*33', '3*22', '2*222', '2*323', '2*424', '3*333', '2*2222', '2*22222'];
const CONE_PLATES = [...new Set([...PLATES_FROM_CATALOGUE, ...PLATES_TYPED])];
/** Where each point of the sheet starts, in the plate's own frame (u to the right of the picture, v up, h to the eye), with its leaf (the sign of z when the sheet is closed). */
const onPlate = ({ S, fig, pl }, set = pl.sets[0]) => {
  const one = fig.pose.pieces[0], out = [];
  for (let k = 0; k < set.from.length; k += 3) {
    const w = pl.toWorld([set.from[k], set.from[k + 1], set.from[k + 2]]);
    out.push({ u: -(w[0] - one.c[0]), v: w[2] - one.c[2], h: w[1] - one.c[1], z: set.to[k + 2] });
  }
  return out;
};

test('a plate with a cone point: every such surface of the catalogue, and typed ones, begins with a motion', () => {
  for (const sig of ['2*32', '3*4', '4*3']) assert.ok(PLATES_FROM_CATALOGUE.includes(sig), `the catalogue's ${sig} is a plate with a cone point (found: ${PLATES_FROM_CATALOGUE.join(' ')})`);
  for (const sig of CONE_PLATES) {
    const { S, pl } = ofSig(sig);
    assert.equal(pl.kind, 'cone-plate', sig);
    assert.equal(leadSecondsOf(pl), LEAD_SECONDS, `${sig}: a motion's time`);
    assert.ok(pl.sets && pl.sets[0].arr === S.pos && pl.sets.every((s) => s.from.length === s.to.length && s.from.every(Number.isFinite)), `${sig}: every point has a start`);
    assert.equal(leadLook(pl, 0).shape, 0, sig); assert.equal(leadLook(pl, 1).shape, 1, sig);
  }
  // (a corner at infinity, or a cusp for the cone point: the same motion by another plan, unfold-lead-hyp.js's conedPlan,
  // since Sat 12 Dec 2026: test/unfold-starts.test.js.) No motion for another figure's sheet.
  for (const sig of ['3*i', '2*ii', '2*3i', 'i*2']) assert.equal(ofSig(sig).pl.kind, 'cone-plate', sig);
  const a = ofSig('3*4'), b = ofSig('4*3'), c = ofSig('2*33');
  assert.equal(placeOnFigure(a.S, b.fig).kind, 'fade', 'a cone point of another order');
  assert.equal(placeOnFigure(a.S, c.fig).kind, 'fade', 'a plate with other corners');
  assert.equal(placeOnFigure(c.S, ofSig('2*32').fig).kind, 'fade', 'two corners of the plate that are not one corner of the cell twice');
});

test('a plate with a cone point: the sheet starts within the plate\'s rim and reaches it all round, its mirror on the rim, its cone point on the plate\'s, each corner on a corner of the plate of its order, a leaf on each half', () => {
  for (const sig of CONE_PLATES) {
    const o = ofSig(sig), { S, fig, pl } = o, one = fig.pose.pieces[0], P = one.plate, ic = P.interiorCones[0], contour = P.contour;
    const at = onPlate(o), rimAt = (p) => rimAlong(contour, Math.atan2(p.v, p.u));
    let over = 0;
    const sectors = new Set();
    for (const p of at) {
      const r = Math.hypot(p.u, p.v), rim = rimAt(p);
      over = Math.max(over, r / rim);
      if (r > 0.6 * rim) sectors.add(Math.floor(((Math.atan2(p.v, p.u) + Math.PI) / (2 * Math.PI)) * 12) % 12);
    }
    assert.ok(over < 1 + 1e-4, `${sig}: no point of the sheet starts outside the rim (${over})`);
    assert.equal(sectors.size, 12, `${sig}: the sheet reaches the rim all round (${sectors.size} of 12 sectors)`);
    // every mirror's edge on the rim, along all its length
    let mirrors = 0;
    S.edges.forEach((e, i) => {
      if (!e.mirror) return;
      mirrors++;
      for (const p of onPlate(o, pl.sets[1 + i])) assert.ok(Math.abs(Math.hypot(p.u, p.v) / rimAt(p) - 1) < 1e-4, `${sig}: a point of a mirror starts ${Math.hypot(p.u, p.v) / rimAt(p)} of the way to the rim`);
    });
    assert.ok(mirrors > 0, `${sig}: the sheet has a mirror`);
    // the cone point on the tip of the plate's; each corner of the sheet on a corner of the plate of its order, and none of the plate's left out
    const met = new Set();
    let cones = 0;
    S.cones.forEach((cn, i) => {
      // (the sets come as the mesh, the edges, the creases, the cuts, and then the cone points)
      const st = pl.sets[1 + S.edges.length + S.creases.length + S.cuts.length + i].from, w = pl.toWorld([st[0], st[1], st[2]]);
      if (!cn.onMirror) {
        cones++;
        assert.equal(cn.order, ic.order, `${sig}: the cone point's order`);
        assert.ok(dist3(w, [one.c[0] + ic.tip[0], one.c[1] + ic.tip[1], one.c[2] + ic.tip[2]]) < 1e-4 * one.R, `${sig}: the cone point starts on the tip of the plate's`);
        return;
      }
      const k = P.cornerPts.findIndex((cp) => cp.order === cn.order && Math.hypot(-(w[0] - one.c[0]) - cp.u, w[2] - one.c[2] - cp.v) < 1e-4 * one.R);
      assert.ok(k >= 0, `${sig}: a corner of order ${cn.order} starts on a corner of the plate of that order`);
      met.add(k);
    });
    assert.equal(cones, 1, `${sig}: one cone point`);
    assert.equal(met.size, P.cornerPts.length, `${sig}: every corner of the plate is a corner of the sheet (${met.size} of ${P.cornerPts.length})`);
    // a line through the plate's cone point with the leaf toward the eye on one side of it and the leaf behind on the other
    let wrong = Infinity, front = 0, behind = 0;
    for (const p of at) { if (p.z > 1e-3) front++; else if (p.z < -1e-3) behind++; }
    for (let i = 0; i < 720 && wrong > 0; i++) {
      const nx = Math.cos((i * Math.PI) / 360), ny = Math.sin((i * Math.PI) / 360);
      let bad = 0;
      for (const p of at) { const sd = nx * (p.u - ic.u) + ny * (p.v - ic.v); if (Math.abs(p.z) > 1e-3 && Math.abs(sd) > 5e-3 * one.R && Math.sign(sd) !== Math.sign(p.z)) bad++; }
      wrong = Math.min(wrong, bad);
    }
    assert.ok(front > 20 && behind > 20 && wrong === 0, `${sig}: each leaf on its own half (${front} points toward the eye, ${behind} behind, ${wrong} on the wrong side of the best line)`);
  }
});

test('a plate with a cone point: the closed sheet is turned to where its points have the least way to go, no leaf is laid on the plate the wrong way round, and the leg ends in the folded surface', () => {
  for (const sig of CONE_PLATES) {
    const { S, fig, pl } = ofSig(sig), set = pl.sets[0];
    // (at the turn of least way the sheet's points, taken from its middle, pull it round neither way)
    let sn = 0, cs = 0;
    for (let k = 0; k < set.from.length; k += 3) {
      const ax = set.to[k] - pl.cf[0], ay = set.to[k + 1] - pl.cf[1], bx = set.from[k] - pl.cf[0], by = set.from[k + 1] - pl.cf[1];
      sn += ax * by - ay * bx; cs += ax * bx + ay * by;
    }
    assert.ok(cs > 0 && Math.abs(sn) < 1e-4 * cs, `${sig}: turned a little more the sheet would have less far to go (${sn} against ${cs})`);
    // (a leaf laid the wrong way round turns over as a whole: a third of the triangles. The leaf behind is turned
    //  from the eye as the plate closes, and where it passes edge-on a few of its triangles swing fast.)
    const tri = S.M.tri, nT = tri.length / 3;
    const normals = (w) => {
      mapLead(S, pl, w);
      const out = new Float64Array(3 * nT);
      for (let t = 0; t < nT; t++) {
        const a = 3 * tri[3 * t], b = 3 * tri[3 * t + 1], c = 3 * tri[3 * t + 2], P = S.pos;
        const n = cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]);
        out[3 * t] = n[0]; out[3 * t + 1] = n[1]; out[3 * t + 2] = n[2];
      }
      return out;
    };
    let last = normals(0), over = 0;
    for (let i = 1; i <= 11; i++) {
      const now = normals(0.22 + (0.78 * i) / 11);
      for (let t = 0; t < nT; t++) if (last[3 * t] * now[3 * t] + last[3 * t + 1] * now[3 * t + 1] + last[3 * t + 2] * now[3 * t + 2] < 0) over++;
      last = now;
    }
    assert.ok(over <= 0.06 * nT, `${sig}: ${over} of ${nT} triangles turned over between two steps`);
    // (the leaf behind comes from the far half of the plate: no point goes farther than the plate is wide, and the mean way is under half its radius)
    let worst = 0, sum = 0;
    for (let k = 0; k < set.from.length; k += 3) { const d = dist3(pl.toWorld([set.from[k], set.from[k + 1], set.from[k + 2]]), pl.toWorld([set.to[k], set.to[k + 1], set.to[k + 2]])); worst = Math.max(worst, d); sum += d; }
    assert.ok(worst < 2 * fig.pose.radius && sum / S.n < 0.55 * fig.pose.radius, `${sig}: the longest way ${worst}, the mean ${sum / S.n}, the figure's radius ${fig.pose.radius}`);
    mapLead(S, pl, 1);
    const end = Float32Array.from(S.pos);
    mapUnfold(S, 1);
    let off = 0;
    for (let i = 0; i < end.length; i++) off = Math.max(off, Math.abs(end[i] - S.pos[i]));
    assert.ok(off < 1e-6, `${sig}: the leg ends in the folded surface (${off})`);
  }
});
