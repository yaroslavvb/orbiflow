#!/usr/bin/env node
// pieces.mjs — a model written for this page: the Jets' two exposures on real pieces, from the app's own functions
// (src/tc-turn.js: turnFor, turnSeams, turnZone, turnReach, turnSeamDist, turnShare, turnVis; src/fluid-domain.js;
// src/jets.js for the nozzles), run headless on the plan the app makes for each address. No fluid runs.
//   1  on nine views: the mark's identities a(ρy) = 1 − a(y) and v(ρy) = v(y), at 300 seeded points each, with the
//      walk home that the test of the mark uses;
//   2  the zone and the reach on the flat pieces and on ∗642, the partner's matrix on ∗442, and the cusp of 23∞;
//   3  how many walls the largest pieces tried have (the film is not built past 40);
//   4  a one-dimensional toy of the drawing: what a hard mark (no zone) would show at the mirror.
//
//   node docs/reports/time-reversal/code/models/pieces.mjs [--check | --write]      (about a second)
import { model, src, sci, fix, lcg } from './lib.mjs';

const { makeModel } = await src('model.js');
const { buildFluidDomain, tcSigOf } = await src('fluid-domain.js');
const S = await src('tc-store.js');
const T = await src('tc-turn.js');
const { buildJets } = await src('jets.js');
const { apply3, invIso } = await src('tc-group.js');

function lay(sig, text) {
  const m = makeModel(sig);
  S.tcClear();
  S.tcSet({ ...S.tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  if (!d || !d.tc) throw new Error(`${sig} ${text}: ${S.tcInfo().problem}`);
  return { m, d, tc: d.tc };
}
/** The mark's walk home (as the app's test of the mark walks it): fold a place into the piece, counting the walls crossed that turn time. */
function foldHome(turn, x, most = 96) {
  const H = turn.kind === 'H', walls = turn.walls, p0 = turn.p0;
  let qx = x[0], qy = x[1], qz = x[2] === undefined ? 1 : x[2], side = 0;
  if (turn.pre) { const P = turn.pre, a = P[0] * qx + P[1] * qy + P[2] * qz, b = P[3] * qx + P[4] * qy + P[5] * qz; qx = a; qy = b; }
  if (H) qz = Math.hypot(1, qx, qy);
  else {
    const L = turn.lat, dx = qx - p0[0], dy = qy - p0[1];
    const i = L ? Math.round(L.inv[0] * dx + L.inv[1] * dy) : 0, j = L ? Math.round(L.inv[2] * dx + L.inv[3] * dy) : 0;
    if (i || j) { qx -= i * L.e1[0] + j * L.e2[0]; qy -= i * L.e1[1] + j * L.e2[1]; side = (Math.abs(i) * L.ra + Math.abs(j) * L.rb) & 1; }
    qz = 1;
  }
  for (let s = 0; s < most; s++) {
    let best = null, bd = H ? qz * (1 - 1e-9) : (qx - p0[0]) ** 2 + (qy - p0[1]) ** 2 - 1e-9;
    for (const wl of walls) {
      const w = wl.w, d = H ? qz * w[2] - qx * w[0] - qy * w[1] : (qx - w[0]) ** 2 + (qy - w[1]) ** 2;
      if (d < bd) { bd = d; best = wl; }
    }
    if (!best) break;
    const gi = best.gInv, nx = gi[0] * qx + gi[1] * qy + gi[2] * qz, ny = gi[3] * qx + gi[4] * qy + gi[5] * qz, nz = gi[6] * qx + gi[7] * qy + gi[8] * qz;
    qx = nx; qy = ny; qz = H ? Math.hypot(1, nx, ny) : nz;
    side ^= best.r;
  }
  return { q: [qx, qy, qz], side };
}
/** n seeded places on or around the piece. */
function places(d, n, seed) {
  const rnd = lcg(seed), out = [];
  while (out.length < n) {
    if (d.kind === 'H') {
      const c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.9, d.rBox || 0.9];
      const x = c[0] + (2 * rnd() - 1) * h[0], y = c[1] + (2 * rnd() - 1) * h[1], r2 = x * x + y * y;
      if (r2 <= 0.9) out.push([(2 * x) / (1 - r2), (2 * y) / (1 - r2), (1 + r2) / (1 - r2)]);
    } else {
      const u = 1.6 * rnd() - 0.3, v = 1.6 * rnd() - 0.3;
      out.push([u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1], 1]);
    }
  }
  return out;
}

await model('pieces', 'the two exposures on real pieces (a model written for this page)', (put, note) => {
  const VIEWS = [['*632', 'g1_c2.0.1_t2.0.r0'], ['442', 't2.0.r0'], ['*442', 't4.r1.0.r2'], ['o', 't2.r0.r1'], ['2222', 't2.r0.r1.0'],
    ['*642', 't4.r1.0.r2'], ['o2', 't2.r0'], ['23∞', 't2.0.r0'], ['*333', 'c2.1.1.1_t2.r0.r0.r0']];
  let worst = 0, views = 0;
  const flatZones = new Set();
  for (const [sig, text] of VIEWS) {
    const { m, d } = lay(sig, text), turn = T.turnFor(d);
    if (!turn) throw new Error(`${sig} ${text}: no film is built`);
    views++;
    const js = buildJets(m, d), radius = js && js.radius > 0 ? js.radius : 0;
    const s0 = T.turnSeams(turn, 0), zone = T.turnZone(s0, radius), reach = T.turnReach(s0, zone), seams = T.turnSeams(turn, Math.max(zone, reach));
    if (d.kind === 'E') flatZones.add(fix(zone, 3));
    if (sig === '*642') { put('zone642', fix(zone, 5), '∗642 at t4.r1.0.r2: the zone ζ'); put('reach642', fix(reach, 5), 'and the reach R'); }
    if (sig === '*442') put('M442', ((M) => `[${M[0]}, ${M[1]}], [${M[2]}, ${M[3]}]`)(Array.from(turn.flat.M.flat ? turn.flat.M.flat() : turn.flat.M)), '∗442 at t4.r1.0.r2: the rows of the matrix M of the partner y ↦ My');
    if (sig === '23∞') put('cusp', seams.n >= T.TURN_SEAM_MAX ? 'full' : `not full (${seams.n})`, `23∞ at t2.0.r0: the mark's list of the seam's sides (it keeps at most ${T.TURN_SEAM_MAX})`);
    const rho = invIso(d.kind === 'H' ? 'H' : 'E', turn.G);
    for (const y of places(d, 300, 13)) {
      let ry = apply3(rho, y);
      if (d.kind === 'H') ry = [ry[0], ry[1], Math.hypot(1, ry[0], ry[1])];
      const fy = foldHome(turn, y), fr = foldHome(turn, ry);
      const dy = T.turnSeamDist(seams, fy.q), dr = T.turnSeamDist(seams, fr.q);
      worst = Math.max(worst, Math.abs(T.turnShare(dy, zone, fy.side) + T.turnShare(dr, zone, fr.side) - 1), Math.abs(T.turnVis(dy, reach) - T.turnVis(dr, reach)));
    }
  }
  note(`the views: ${VIEWS.map(([s, t]) => `${s} ${t}`).join(', ')}`);
  note(`the identities' largest miss over ${views} views of 300 places: ${worst.toExponential(2)}`);
  put('identities', worst < 1e-12 ? sci(1e-12, 0) : sci(worst, 1), `a(ρy) + a(y) − 1 and v(ρy) − v(y) on ${views} views, 300 seeded places each: under this (round-off)`);
  put('views', String(views), 'the views tried');
  put('flat.zone', [...flatZones].join(', '), 'the zone ζ on every flat piece tried (the nozzles are one size there)');
  // 3. walls
  for (const [key, sig] of [['walls.o2', 'o2'], ['walls.222222', '222222']]) put(key, String(lay(sig, 't2.r0').tc.walls.length), `${sig} at t2.r0: the piece's walls`);
  note(`the film is built on pieces of at most ${T.TURN_MAX_WALLS} walls`);
  // 4. a toy: on a line, ρ(x) = −x turns time with τ = 1.5 s, T = 6 s; the fluid's ink Y, its film F(x, s) = Y(−x, τ − s)
  {
    const tau = 1.5, Tp = 6, Y = (x, s) => 0.5 + 0.4 * Math.sin(3 * x + (2 * Math.PI * s) / Tp), F = (x, s) => Y(-x, tau - s);
    const jump = (s) => Math.abs(Y(-1e-12, s) - F(1e-12, s));   // each side its own, at the mirror x = 0
    put('toy.jump0', fix(jump(0), 2), 'a one-dimensional toy, a hard mark (each side its own picture): the jump at the mirror at s = 0');
    const j2 = jump(2), j5 = jump(5);
    if (fix(j2, 4) !== fix(j5, 4)) throw new Error('the toy\'s jumps at s = 2 and 5 differ');
    put('toy.jump2', fix(j2, 4), 'the same at s = 2 and at s = 5');
    const zero = [];
    for (let k = 0; k < 2400; k++) if (jump((k * Tp) / 2400) < 1e-9) zero.push(+((k * Tp) / 2400).toFixed(4));
    put('toy.zero', zero.map((s) => `${s} s`).join(' and '), 'the moments of a period when the jump is nothing (a grid of 1/400 s)');
    // the drawing itself, with the mark's share a and visibility v by |x|, keeps the law at every place and moment
    const z = 0.3, rr = 1.2, A = (x) => (x === 0 ? 0.5 : T.turnShare(Math.abs(x), z, x > 0 ? 1 : 0)), V = (x) => T.turnVis(Math.abs(x), rr);
    const col = (k) => [0.2 * k, 0.5 * k, 0.9 * k, k];
    const P = (x, s) => T.turnOverOf(col(Y(x, s)), col(F(x, s)), A(x), V(x), 1);
    const rnd = lcg(5);
    let law = 0;
    for (let i = 0; i < 400; i++) { const x = -2 + 4 * rnd(), s = 6 * rnd(); law = Math.max(law, ...P(-x, s).map((c, k) => Math.abs(c - P(x, tau - s)[k]))); }
    note(`with the soft mark (turnOverOf, a zone of ${z}, a reach of ${rr}) the toy's picture keeps the law to ${law.toExponential(2)} over 400 seeded draws`);
  }
  S.tcClear();
});
