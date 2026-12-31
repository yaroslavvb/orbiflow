// gl3-figure.js — the figure's mesh as the Surface lays it: each ball with its horns, spikes, necks and bells, the handles
// between the balls, and the pieces that are no balls (gl3-mesh.js, gl3-model.js, gl3-printed.js). No WebGL here: gl3.js
// uploads what it finds in the lists, and draws it.
//
//   const fig = createFigureMesh();
//   fig.clear();                            nothing is laid
//   fig.lay(pose, deco, th, { cuff, coarse, printed, beside, bare, tubeLines })
//                                           cuff: how far the handles' cuffs are out, 0 to 1; coarse: fewer sectors, while a slider goes on; printed: the
//                                           printed sheet that stands in for its own drawing, if one does; beside: where its rails make room for a strand of the weave (strand-rails.js); bare: that wears no print, and is cut;
//                                           tubeLines: takes the line of each half of a handle
//   fig.again(deco, th, { printed })        the same figure, but for the Twist under the hand: where what is laid anew begins, { pn, pi }, or null where nothing of it has changed
//   fig.pverts, fig.pn                      the points, 12 numbers each (place, normal, colour, t, kind), and how many there are
//   fig.aside(line)                         the points that the rail of a mirror was laid along, whose line this is (end-spots.js): it goes aside for a strand of the weave
//   fig.pidx, fig.pi, fig.piSolid           the corners of the triangles, how many, and how many of them are the figure's own: the rest fade, and are drawn after it
//   fig.faintEnds                           for each end that fades: where it is ({ at }), and which corners of the rest are its ({ from, n })
//   fig.onRims                              the beads of the Twists of a figure that is cut, which are part of the mesh: { at, r }
//   fig.balls, fig.beads                    what the balls' shader is told of each ball, and the beads: { c, r, col }
//   fig.grids, fig.cutBands                 the sheets that hide what stands behind them (shadeOf), and the chosen necks' first rows (cut-band-jagged.js)

import { mirrorCol, chosen, sectorTable, emitCrosscap, emitCrown, emitCornerBeads, emitPlate, emitTube, BELL_IN, ballFootScale, ballFootOver, extrudeCurve, RAIL } from './gl3-mesh.js';
import { sub3 as sub, dot3 as dot, cross3 as cross, norm3 as norm, mix3, smoothstep } from './gl-math.js';
import { CUSP_FADE, cuspHalf, cuspLeft, cuspTint } from './open-end.js';
import { emitModel } from './gl3-model.js';
import { SEAM } from './drawing-lines.js';
import { emitPrintedHull, standing } from './gl3-printed.js';
import { leftAt } from './rim.js';
import { litLines } from './end-spots.js';
import { besideStrands } from './strand-rails.js';
import { layBare } from './body-tints.js';

/** Half as thick as this the loop about two chosen ends is drawn, in radii of a figure that is cut: in the colour of what is chosen, which stands out from any print. */
const LOOP = 0.015;
/** The dash of a cut that runs along a mirror's side, and the light of a mirror that is chosen, in rails: so much of it is seen round the rail. */
const ROUND_RAIL = 1.15;
/** Half as thick as this is the line that is lit where a chosen end has no rail: a cross-cap's, and that of an end that runs on for ever. */
const LIT = 0.02;
/** The line of a Twist is half as thick as this, and the beads on the rims are so large, on a handle and on a cut between two pieces, in radii of a figure that is cut: as large as on the bare one (tube, emitBall). */
const TWIST_LINE = 0.0075, BEAD = 0.022, SMALL_BEAD = 0.016, BEAD_SECT = 12;
const chosenAny = (deco) => !!deco.selected?.size;
/** The points of a sheet where the figure stands, and its triangles. */
const sheetIn = ({ pos, tri }, worldOf) => { const at = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) at.set(worldOf(pos[i], pos[i + 1], pos[i + 2]), i); return { pos: at, tri }; };
/** The most ends a ball can have (the balls' shader has room for as many). */
export const MAXE = 48;

const mkRings = (n) => Array.from({ length: n }, () => ({ A: 0, B: 0, nA: 0, nB: 0, t: 0, a: 1 }));
const _hornSolid = mkRings(15), _hornFaint = mkRings(18);
const _hornSolidCoarse = mkRings(9), _hornFaintCoarse = mkRings(10);
const _spikeBuf = mkRings(18), _spikeBufCoarse = mkRings(12);
const _neckBuf = mkRings(20), _neckBufCoarse = mkRings(12);
const _glassBuf = [{ A: 0, B: 0, nA: 1, nB: 0, t: 0.5 }, { A: 0, B: 1e-4, nA: 1, nB: 0, t: 0.5 }];
const _col4 = new Float32Array(4);
/** v (three numbers) and w, as the i-th of a list of vec4. */
const put4 = (to, i, v, w) => { to[4 * i] = v[0]; to[4 * i + 1] = v[1]; to[4 * i + 2] = v[2]; to[4 * i + 3] = w; };
const neckSectors = (coarseMesh) => (coarseMesh ? 32 : 48);
/**
 * A cusp's horn: leaves the ball cleanly along its tangent, narrows asymptotically toward an open mouth
 * (open-end.js, cuspHalf: never pinching to a cap), takes its feature's colour, and fades smoothly beyond CUSP_FADE.
 */
function hornRings(R, th0, h, coarseMesh = false) {
  const mS = coarseMesh ? 7 : 13, mF = coarseMesh ? 9 : 17;
  const solid = coarseMesh ? _hornSolidCoarse : _hornSolid, faint = coarseMesh ? _hornFaintCoarse : _hornFaint;
  const foot = ballFootScale(coarseMesh), over = ballFootOver(coarseMesh), rFoot = R * Math.sin(th0);
  const atS = (s) => {
    const seat = 1 + (foot - 1) * smoothstep(0.5, 0, s);
    const rad = R * seat + h * Math.pow(Math.max(0, s), 1.5);
    const rPerp = seat * rFoot * cuspHalf(s);
    const th = Math.asin(Math.min(0.99, rPerp / rad));
    return { A: rad * Math.cos(th), B: Math.max(1e-4, rad * Math.sin(th)) };
  };
  const fillRing = (rg, s) => {
    const { A, B } = atS(s);
    rg.A = A; rg.B = B; rg.t = cuspTint(s); rg.a = cuspLeft(s);
    if (s <= 0) { rg.nA = Math.cos(th0); rg.nB = Math.sin(th0); return; }
    const ds = 1e-4, p0 = atS(Math.max(0, s - ds)), p1 = atS(Math.min(1, s + ds));
    const dA = p1.A - p0.A, dB = p1.B - p0.B, l = Math.hypot(dA, dB) || 1;
    rg.nA = -dB / l; rg.nB = dA / l;
  };
  for (let i = 0; i <= mF; i++) fillRing(faint[i], 1 - ((1 - CUSP_FADE) * i) / mF);
  for (let i = 0; i <= mS; i++) fillRing(solid[i], CUSP_FADE * (1 - i / mS));
  const thO = th0 + over, rgO = solid[mS + 1];
  rgO.A = R * foot * Math.cos(thO); rgO.B = R * foot * Math.sin(thO); rgO.nA = Math.cos(thO); rgO.nB = Math.sin(thO); rgO.t = 0; rgO.a = 1;
  return { solid, faint };
}
function spikeRings(R, th0, h, coarseMesh = false) {
  const m = coarseMesh ? 10 : 16, buf = coarseMesh ? _spikeBufCoarse : _spikeBuf;
  const foot = ballFootScale(coarseMesh), over = ballFootOver(coarseMesh);
  for (let i = 0; i <= m + 1; i++) {
    const t = i <= m ? i / m : 1 + over / th0, tt = Math.min(1, t), th = th0 * t, z = h * Math.pow(1 - tt, 1.5);
    const rad = R * (1 + (foot - 1) * smoothstep(0.5, 1, tt)) + z;
    const dz = i <= m ? -1.5 * h * Math.sqrt(Math.max(0, 1 - tt)) : 0;
    const dA = dz * Math.cos(th) - rad * Math.sin(th) * th0, dB = dz * Math.sin(th) + rad * Math.cos(th) * th0, l = Math.hypot(dA, dB) || 1;
    const rg = buf[i];
    rg.A = rad * Math.cos(th); rg.B = Math.max(i === 0 ? 1e-4 : 0, rad * Math.sin(th)); rg.nA = dB / l; rg.nB = -dA / l; rg.t = tt; rg.a = 1;
  }
  return buf;
}
function neckRings(R, e, coarseMesh = false) {
  // from the ball (a little past the foot's circle, seated behind the icosphere faces) along a smooth profile to the rim
  const thB = e.thB, m = coarseMesh ? 10 : 18, buf = coarseMesh ? _neckBufCoarse : _neckBuf;
  const r0 = R * ballFootScale(coarseMesh), over = ballFootOver(coarseMesh);
  const p0x = r0 * Math.cos(thB), p0y = r0 * Math.sin(thB), p1x = e.rimH, p1y = e.rimR;
  const t0x = Math.sin(thB), t0y = -Math.cos(thB);
  const chx = p1x - p0x, chy = p1y - p0y, L = Math.hypot(chx, chy);
  let t1x = L > 1e-6 ? chx / L : t0x, t1y = L > 1e-6 ? chy / L : t0y;
  t1x = t1x + (1 - t1x) * e.blend; t1y = t1y * (1 - e.blend);
  const l1 = Math.hypot(t1x, t1y) || 1; t1x /= l1; t1y /= l1;
  const rg0 = buf[0];
  rg0.A = r0 * Math.cos(thB + over); rg0.B = r0 * Math.sin(thB + over); rg0.nA = Math.cos(thB + over); rg0.nB = Math.sin(thB + over); rg0.t = 1;
  for (let i = 0; i <= m; i++) {
    const t = i / m, h00 = 2 * t * t * t - 3 * t * t + 1, h10 = t * t * t - 2 * t * t + t, h01 = -2 * t * t * t + 3 * t * t, h11 = t * t * t - t * t;
    const d00 = 6 * t * t - 6 * t, d10 = 3 * t * t - 4 * t + 1, d01 = -6 * t * t + 6 * t, d11 = 3 * t * t - 2 * t;
    const A = h00 * p0x + h10 * t0x * L + h01 * p1x + h11 * t1x * L, B = h00 * p0y + h10 * t0y * L + h01 * p1y + h11 * t1y * L;
    let dA = d00 * p0x + d10 * t0x * L + d01 * p1x + d11 * t1x * L, dB = d00 * p0y + d10 * t0y * L + d01 * p1y + d11 * t1y * L;
    if (L < 1e-6) { dA = t0x; dB = t0y; }
    const l = Math.hypot(dA, dB) || 1;
    const rg = buf[i + 1];
    rg.A = A; rg.B = Math.max(0, B); rg.nA = -dB / l; rg.nB = dA / l; rg.t = 1 - t;
  }
  return buf;
}

export function createFigureMesh() {
  let pverts = null, pidx = null, pn = 0, pi = 0, piSolid = 0, linesFrom = -1, faintOn = false;
  const faint = [], faintEnds = [], grids = [], balls = [], beads = [], cutBands = [], ballDrawPool = [];
  /** Where the last of the mesh begins, a Twist's line and beads (layTwists), and what of it is laid. */
  // aside: where a mirror's rail runs, as it was laid last: beside a strand that runs along it (strand-rails.js), or as its line is told
  const asTold = (l) => l.points;
  let twistAt = null, onRims = [], aside = asTold;
  const triPush = (a, b, c) => { if (faintOn) faint.push(a, b, c); else { pidx[pi++] = a; pidx[pi++] = b; pidx[pi++] = c; } };
  const room = (nv, ni) => {
    if ((pn + nv) * 12 > pverts.length) { const a = new Float32Array(Math.max(pverts.length * 2, (pn + nv) * 12)); a.set(pverts); pverts = a; }
    if (pi + ni > pidx.length) { const a = new Uint32Array(Math.max(pidx.length * 2, pi + ni)); a.set(pidx); pidx = a; }
  };
  const putRaw = (px, py, pz, nx, ny, nz, r, g, b, a, t, kind) => {
    const o = pn * 12;
    pverts[o] = px; pverts[o + 1] = py; pverts[o + 2] = pz;
    pverts[o + 3] = nx; pverts[o + 4] = ny; pverts[o + 5] = nz;
    pverts[o + 6] = r; pverts[o + 7] = g; pverts[o + 8] = b; pverts[o + 9] = a;
    pverts[o + 10] = t; pverts[o + 11] = kind;
    return pn++;
  };
  const put = (p, n, col, t, kind) => putRaw(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], col[3], t, kind);
  /** What the builders of the other files lay their points and triangles with. */
  const G = {
    room, put, tri: triPush, pn: () => pn,
    faint(at) { faintOn = !!at; if (at) faintEnds.push({ at, from: faint.length, n: 0 }); else if (faintEnds.length) { const f = faintEnds[faintEnds.length - 1]; f.n = faint.length - f.from; } },
    sheet(...grid) { grids.push(grid); },
  };
  /** A surface of revolution about the axis `a` through c: rings[k] = { A (along the axis), B (from it), nA, nB (normal), t }. */
  function revolve(c, a, rings, col, kind, sectors, flip = false, offA = 0, scaleR = 1, fixedT = -1) {
    const ax = a[0], ay = a[1], az = a[2];
    let e1x, e1y, e1z;
    if (Math.abs(az) < 0.9) { e1x = ay; e1y = -ax; e1z = 0; }
    else { e1x = 0; e1y = az; e1z = -ay; }
    const e1l = Math.hypot(e1x, e1y, e1z) || 1;
    e1x /= e1l; e1y /= e1l; e1z /= e1l;
    const e2x = ay * e1z - az * e1y, e2y = az * e1x - ax * e1z, e2z = ax * e1y - ay * e1x;
    const nr = rings.length;
    const { cs: csTab, sn: snTab } = sectorTable(sectors);
    room(nr * sectors, (nr - 1) * sectors * 6);
    const base = pn;
    const cx = c[0], cy = c[1], cz = c[2], c0 = col[0], c1 = col[1], c2 = col[2], c3 = col[3];
    for (let ri = 0; ri < nr; ri++) {
      const r = rings[ri];
      const rA = offA + scaleR * r.A, rB = scaleR * r.B, nA = r.nA, nB = r.nB, rt = fixedT >= 0 ? fixedT : r.t, ra = r.a !== undefined ? r.a : c3;
      const px0 = cx + ax * rA, py0 = cy + ay * rA, pz0 = cz + az * rA;
      const nx0 = ax * nA, ny0 = ay * nA, nz0 = az * nA;
      for (let j = 0; j < sectors; j++) {
        const cs = csTab[j], sn = snTab[j];
        const ux = e1x * cs + e2x * sn, uy = e1y * cs + e2y * sn, uz = e1z * cs + e2z * sn;
        putRaw(px0 + ux * rB, py0 + uy * rB, pz0 + uz * rB, nx0 + ux * nB, ny0 + uy * nB, nz0 + uz * nB, c0, c1, c2, ra, rt, kind);
      }
    }
    for (let k = 0; k + 1 < nr; k++) for (let j = 0; j < sectors; j++) {
      const p0 = base + k * sectors + j, p1 = base + k * sectors + ((j + 1) % sectors), q0 = p0 + sectors, q1 = p1 + sectors;
      if (flip) { triPush(p0, p1, q0); triPush(p1, q1, q0); }
      else { triPush(p0, q0, p1); triPush(p1, q0, q1); }
    }
  }

  /** A ball and its ends: the ends' surfaces into the mesh, and into the pool what the ball's shader draws round the foot of each. */
  function emitBall(p, deco, th, coarse) {
    const bd = (ballDrawPool[balls.length] ??= { c: null, R: 0, n: 0, dirCos: new Float32Array(4 * MAXE), rings: new Float32Array(4 * MAXE), lp: null });
    const n = Math.min(MAXE, p.ends.length), dirCos = bd.dirCos, rings = bd.rings;
    const spikeSect = coarse ? 24 : 40, neckSect = neckSectors(coarse), glassSect = coarse ? 20 : 40;
    for (let i = 0; i < n; i++) {
      const e = p.ends[i], sel = chosen(deco, e.key);
      put4(dirCos, i, e.dir, Math.cos(e.kind === 'spike' ? e.th0 : e.thB));
      if (e.kind === 'spike') {
        const c = (deco.color && deco.color(e.f)) || th.ink;                  // (a feature with no colour of its own is drawn in ink, not left out with the rest of the figure)
        put4(rings, i, th.hi, sel ? 0.1 : 0);
        put4(_col4, 0, c, 1);
        if (e.cusp) {
          const hRings = hornRings(p.R, e.th0, e.h, coarse);
          revolve(p.c, e.dir, hRings.solid, _col4, 7, spikeSect);
          G.faint([p.c[0] + e.dir[0] * (p.R + 0.7 * e.h), p.c[1] + e.dir[1] * (p.R + 0.7 * e.h), p.c[2] + e.dir[2] * (p.R + 0.7 * e.h)]);
          revolve(p.c, e.dir, hRings.faint, _col4, 7, spikeSect);
          G.faint(null);
        } else {
          revolve(p.c, e.dir, spikeRings(p.R, e.th0, e.h, coarse), _col4, 0, spikeSect);
        }
      } else if (e.kind === 'cross') {
        put4(rings, i, sel ? th.hi : mirrorCol(th), sel ? 0.07 : 0);
        emitCrosscap(G, p, e, deco, th, beads, sel, coarse);
      } else {
        const c = sel ? th.hi : th.ink, port = e.kind === 'port', mirror = e.kind === 'mirror';
        put4(rings, i, c, sel ? 0.06 : 0);
        put4(_col4, 0, c, port ? 0 : Math.min(1, e.blend * 1.4));
        // Only the first row of the highlighted neck can obscure the
        // inner edge of the yellow ring on the ball. Keep its actual mesh.
        if (sel) cutBands.push({ base: pn, sectors: neckSect, port, c: p.c, R: p.R, dir: e.dir, cos: dirCos[4 * i + 3], piece: p.id });
        revolve(p.c, e.dir, neckRings(p.R, e, coarse), _col4, 1, neckSect, true);
        if (mirror && e.flare && e.bell) {
          // an open funnel: no pane of glass. Beyond the rim the surface flares into a bell (figure-sizes.js, BELL), in the
          // funnel's own colour, and is left open
          const who = deco.port ? deco.port(e.key) : null;
          put4(_col4, 0, (who && who.color) || th.ink, BELL_IN);
          G.sheet(pn, e.bell.rings.length, neckSect, false, true);
          revolve(p.c, e.dir, e.bell.rings, _col4, 1, neckSect, true, e.rimH, e.rimR, 0);
        } else if (mirror) {
          _glassBuf[0].A = e.rimH - 0.012; _glassBuf[0].B = e.rimR;
          _glassBuf[1].A = e.rimH - 0.012;
          put4(_col4, 0, th.glass || [0.8, 0.86, 0.92], 1);
          revolve(p.c, e.dir, _glassBuf, _col4, 3, glassSect);
        }
        if (!port && !mirror && e.open > 0.05) beads.push({ c: e.mark, r: 0.036 * e.open, col: sel ? th.hi : th.ink });
        if (e.kind === 'crown') emitCrown(G, p, e, deco, th, beads, sel);
      }
    }
    emitCornerBeads(p, deco, th.ink, beads);
    bd.c = p.c; bd.R = p.R; bd.n = n;
    bd.lp = deco.loop && deco.loop.piece === p.id ? deco.loop : null;
    balls.push(bd);
  }

  /**
   * A handle: the tube along t.path from port to port, cut open at its waist (the middle), where each half ends in an
   * inked rim with a bead. The bead of the o+ half stands off the other's by the twist.
   */
  function tube(t, deco, th, { cuff, coarse, many, tubeLines }) {
    const P = t.path, n = P.length, rho = t.rho, GAPH = 0.085 * cuff, SECT = neckSectors(coarse), HALF_K = coarse || many ? 24 : 48, TUCK = 0.008;
    // arc length, tangents, and a frame carried along without turning
    const acc = [0];
    for (let i = 1; i < n; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
    const total = acc[n - 1], T = [], N = [];
    for (let i = 0; i < n; i++) {
      if (i === 0 && t.a && t.a.dir) T.push(norm(t.a.dir));
      else if (i === n - 1 && t.b && t.b.dir) T.push(norm([-t.b.dir[0], -t.b.dir[1], -t.b.dir[2]]));
      else { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; T.push(norm(sub(b, a))); }
    }
    let nn = t.a.front;
    for (let i = 0; i < n; i++) { const d = dot(nn, T[i]); nn = norm([nn[0] - T[i][0] * d, nn[1] - T[i][1] * d, nn[2] - T[i][2] * d]); N.push(nn); }
    /** The turn from the frame at the point i of the path to the sectors of the neck there, whose mesh the tube's first ring lies on. */
    const turnAt = (i) => {
      const [x, y, z] = T[i], e1 = Math.abs(z) < 0.9 ? norm([y, -x, 0]) : norm([0, z, -y]);
      return Math.atan2(dot(e1, cross(T[i], N[i])), dot(e1, N[i]));
    };
    // (an arch lies in a plane, and brings its frame to the far neck as the near one has it; a hoop does not, and the line of the
    // cut stood in scallops there: the half on that side is turned by what is left, less than a sector)
    const phi0 = turnAt(0), sector = (2 * Math.PI) / SECT, off = turnAt(n - 1) - phi0, left = off - sector * Math.round(off / sector);
    const at = (sArc) => {
      if (sArc <= 0) {
        const tg = T[0], nv = N[0], bv = cross(tg, nv);
        return { c: [P[0][0] + tg[0] * sArc, P[0][1] + tg[1] * sArc, P[0][2] + tg[2] * sArc], tg, nv, bv };
      }
      if (sArc >= total) {
        const ds = sArc - total, tg = T[n - 1], nv = N[n - 1], bv = cross(tg, nv);
        return { c: [P[n - 1][0] + tg[0] * ds, P[n - 1][1] + tg[1] * ds, P[n - 1][2] + tg[2] * ds], tg, nv, bv };
      }
      // the point, tangent and frame at the arc length sArc
      let i = 1;
      while (i < n - 1 && acc[i] < sArc) i++;
      const u = Math.max(0, Math.min(1, (sArc - acc[i - 1]) / Math.max(1e-9, acc[i] - acc[i - 1])));
      const c = mix3(P[i - 1], P[i], u), tg = norm(mix3(T[i - 1], T[i], u));
      let nv = mix3(N[i - 1], N[i], u);
      const d = dot(nv, tg);
      nv = norm([nv[0] - tg[0] * d, nv[1] - tg[1] * d, nv[2] - tg[2] * d]);
      return { c, tg, nv, bv: cross(tg, nv) };
    };
    const half = (from, to, key, piece, phi) => {
      // rings from the port (s = from) to the waist's rim (s = to); t = 0 at the rim, where the ink is
      const K = HALF_K, sel = chosen(deco, key), col = sel ? th.hi : th.ink, line = [];
      const { cs: csTab, sn: snTab } = sectorTable(SECT);
      const cp = Math.cos(phi), sp = Math.sin(phi);
      const c0 = col[0], c1 = col[1], c2 = col[2];
      room((K + 1) * SECT, K * SECT * 6);
      const base = pn;
      for (let k = 0; k <= K; k++) {
        const sArc = from + ((to - from) * k) / K, f = at(sArc), tt = Math.min(1, Math.abs(to - sArc) / 0.5);
        line.push(sArc < 0 ? at(0).c : sArc > total ? at(total).c : f.c);
        const cx = f.c[0], cy = f.c[1], cz = f.c[2];
        const nv0 = f.nv[0], nv1 = f.nv[1], nv2 = f.nv[2];
        const bv0 = f.bv[0], bv1 = f.bv[1], bv2 = f.bv[2];
        for (let j = 0; j < SECT; j++) {
          const csRaw = csTab[j], snRaw = snTab[j];
          const cs = csRaw * cp - snRaw * sp, sn = snRaw * cp + csRaw * sp;
          const ux = nv0 * cs + bv0 * sn, uy = nv1 * cs + bv1 * sn, uz = nv2 * cs + bv2 * sn;
          putRaw(cx + ux * rho, cy + uy * rho, cz + uz * rho, ux, uy, uz, c0, c1, c2, cuff, tt, 1);
        }
      }
      const flip = to > from;
      for (let k = 0; k < K; k++) for (let j = 0; j < SECT; j++) {
        const p0 = base + k * SECT + j, p1 = base + k * SECT + ((j + 1) % SECT), q0 = p0 + SECT, q1 = p1 + SECT;
        if (flip) { pidx[pi++] = p0; pidx[pi++] = p1; pidx[pi++] = q0; pidx[pi++] = p1; pidx[pi++] = q1; pidx[pi++] = q0; }
        else { pidx[pi++] = p0; pidx[pi++] = q0; pidx[pi++] = p1; pidx[pi++] = p1; pidx[pi++] = q0; pidx[pi++] = q1; }
      }
      tubeLines.push({ key, line, rho, piece });
      return sel;
    };
    const mid = total / 2, selA = half(-TUCK, mid - GAPH, t.a.key, t.a.piece, phi0), selB = half(total + TUCK, mid + GAPH, t.b.key, t.b.piece, Math.abs(left) < 1e-6 ? phi0 : phi0 + left);
    const ra = at(mid - GAPH), rb = at(mid + GAPH), ang = -2 * Math.PI * t.tw, ca = Math.cos(ang), sa = Math.sin(ang);
    // The handle's Twist: one thin line along the tube, from end to end, that goes round the tube by the twist on its
    // way, so it lies a little aslant, as the cut does on the torus of The twist of o; straight at Twist 0. It is there
    // only while that Twist is being moved (his note from the page's board, Tue 1 Dec 2026: "the twist on the handle
    // should be a slight diagonal line, similar to how the twist of o is done ..., it should only appear when I'm
    // adjusting the twist"). Before that, since 30 Nov, each half of the tube carried a broad band in its end's
    // colour at all times.
    const pa = deco.port ? deco.port(t.a.key) : null, pb = deco.port ? deco.port(t.b.key) : null, colA = pa ? pa.color : th.ink, colB = pb ? pb.color : th.ink;
    if (deco.twisting !== undefined && deco.twisting !== null && String(deco.twisting) === String(t.c)) {
      const s0 = Math.min(0.06, mid * 0.2), s1 = total - s0, col = th.hi, M = 3, DW = 0.055, r2 = rho * 1.025;
      const run = (from, to) => {
        const K = 20;
        room((K + 1) * M, K * (M - 1) * 6);
        const base = pn;
        for (let k = 0; k <= K; k++) {
          const sAt = from + ((to - from) * k) / K, f = at(sAt), phi0 = (ang * (sAt - s0)) / (s1 - s0);
          for (let j = 0; j < M; j++) { const ph = phi0 + DW * ((2 * j) / (M - 1) - 1), cs = Math.cos(ph), sn = Math.sin(ph), u = [f.nv[0] * cs + f.bv[0] * sn, f.nv[1] * cs + f.bv[1] * sn, f.nv[2] * cs + f.bv[2] * sn]; put([f.c[0] + u[0] * r2, f.c[1] + u[1] * r2, f.c[2] + u[2] * r2], u, [col[0], col[1], col[2], 1], 1, 3); }
        }
        for (let k = 0; k < K; k++) for (let j = 0; j < M - 1; j++) { const a2 = base + k * M + j, b2 = a2 + 1, c = a2 + M, d = c + 1; pidx[pi++] = a2; pidx[pi++] = b2; pidx[pi++] = c; pidx[pi++] = b2; pidx[pi++] = d; pidx[pi++] = c; }
      };
      run(s0, mid - GAPH); run(mid + GAPH, s1);
    }
    if (cuff > 0.02) {
      beads.push({ c: [ra.c[0] + ra.nv[0] * rho, ra.c[1] + ra.nv[1] * rho, ra.c[2] + ra.nv[2] * rho], r: 0.052 * cuff, col: selA ? th.hi : colA });
      beads.push({ c: [rb.c[0] + (rb.nv[0] * ca + rb.bv[0] * sa) * rho, rb.c[1] + (rb.nv[1] * ca + rb.bv[1] * sa) * rho, rb.c[2] + (rb.nv[2] * ca + rb.bv[2] * sa) * rho], r: 0.052 * cuff, col: selB ? th.hi : colB });
    }
    t.mid = at(mid).c;
    t.nearA = at(Math.min(0.45, mid * 0.5)); t.nearB = at(total - Math.min(0.45, mid * 0.5));
  }

  /** The Twist of a shape that is cut (body-twist.js), told as the bare figure tells it (tube): the thin line while it is under the hand, and the bead on either rim of an open cut. */
  function layTwists(printed, deco, th) {
    const { figure } = printed, { lines, beads: on, word } = figure.twists(deco.twisting ?? null), { r, u, e } = standing(printed), world = (p) => [0, 1, 2].map((i) => r[i] * p[0] + u[i] * p[1] + e[i] * p[2]);
    const all = on.map((b) => { const port = b.key !== 'c' + b.c && deco.port ? deco.port(b.key) : null; return { ...b, r: (port ? BEAD : SMALL_BEAD) * figure.size * b.out, col: chosen(deco, b.key) ? th.hi : port ? port.color : th.ink }; });
    const now = `${word}|${all.map((b) => b.col.join()).join('|')}|${th.hi}`;
    if (now === twistAt.word) return false;
    twistAt.word = now;
    pn = twistAt.pn; pi = twistAt.pi; onRims = all.map((b) => ({ at: world(b.at), r: b.r }));
    for (const { points, out } of lines) extrudeCurve(G, points.map(world), false, TWIST_LINE * figure.size * out, th.hi || th.ink, 8);
    all.forEach((b, i) => emitBead(onRims[i].at, b.r, b.col));
    return true;
  }
  /** The ends that are chosen, lit where they run on the shape (end-spots.js). (A ball that is drawn bare is lit as it is drawn: emitBall; and a shape that is cut has its own light: body-lit.js) far: what of a painted figure runs on for ever, and fades */
  function layLights({ named = null, pieces }, deco, th, far) {
    for (const p of named?.pieces ?? pieces) {
      if (!named && p.shape !== 'tube' && p.shape !== 'plate') continue;
      for (const { on, lines } of chosenAny(deco) ? litLines(p) : []) if (chosen(deco, on)) for (const l of lines) extrudeCurve(G, l.rail ? aside(l) : l.points, l.closed, l.rail ? ROUND_RAIL * RAIL : LIT, th.hi || th.ink, 8, l.rail && far?.length ? l.points.map((q) => leftAt(far, q)) : null);
    }
  }
  /** A small ball, in the mesh. */
  function emitBead(c, r, col) {
    const { cs, sn } = sectorTable(BEAD_SECT), rows = BEAD_SECT / 2, base = pn, c4 = [col[0], col[1], col[2], 1];
    room((rows + 1) * BEAD_SECT, rows * BEAD_SECT * 6);
    for (let i = 0; i <= rows; i++) { const a = (Math.PI * i) / rows, z = Math.cos(a), w = Math.sin(a); for (let j = 0; j < BEAD_SECT; j++) { const n = [w * cs[j], w * sn[j], z]; put([c[0] + r * n[0], c[1] + r * n[1], c[2] + r * n[2]], n, c4, 0, 3); } }
    for (let i = 0; i < rows; i++) for (let j = 0; j < BEAD_SECT; j++) { const a = base + i * BEAD_SECT + j, b = base + i * BEAD_SECT + ((j + 1) % BEAD_SECT); triPush(a, a + BEAD_SECT, b); triPush(b, a + BEAD_SECT, b + BEAD_SECT); }
  }
  /** The figure stands as it was laid, but for the Twist under the hand: that is laid anew if it has changed. -> { pn, pi }: the points and the corners from which on the mesh is another now; or null. */
  function again(deco, th, { printed }) {
    if (!twistAt || !printed?.figure?.twists || !layTwists(printed, deco, th)) return null;
    piSolid = pi;
    return twistAt;
  }

  function clear() {
    pverts ??= new Float32Array(12 * 4096); pidx ??= new Uint32Array(6 * 4096);
    pn = 0; pi = 0; linesFrom = -1; faintOn = false; twistAt = null; onRims = []; aside = asTold;
    faint.length = faintEnds.length = grids.length = balls.length = beads.length = cutBands.length = 0;
  }

  function lay(pose, deco, th, { cuff, coarse, printed, beside = null, bare = false, tubeLines }) {
    const { r, u, e } = printed ? standing(printed) : {}, worldOf = (x, y, z) => [r[0] * x + u[0] * y + e[0] * z, r[1] * x + u[1] * y + e[1] * z, r[2] * x + u[2] * y + e[2] * z], inWorld = (l) => l.map((p) => worldOf(...p));
    // (a mirror's rail beside a strand that runs along it: strand-rails.js)
    let sheet = null;
    aside = beside ? (l) => besideStrands(l, (sheet ??= sheetIn(printed.mesh.at(1), worldOf)), beside) : asTold;
    for (const p of pose.pieces) {
      if (p.shape === 'plate') emitPlate(G, p, deco, th, beads);
      else if (p.shape === 'tube') emitTube(G, p, deco, th, beads);
      else if (p.shape !== 'model') emitBall(p, deco, th, coarse);
      else if (printed && printed.id === p.model) {
        emitPrintedHull(G, printed);
        // (the red lines of the page's own figure, painted: a mirror's rim, and where a cross-cap passes through itself. The print is drawn by a program of its own, these by the figure's)
        linesFrom = pi;
        const red = mirrorCol(th);
        const left = (l) => (printed.ends?.length ? l.points.map((p) => leftAt(printed.ends, p)) : null);
        // (bare: under Plain a figure that is cut has what the bare figure has there, a pane in a mirror's mouth and its beads: body-tints.js)
        if (bare) layBare(G, printed, deco, th, left); else for (const l of printed.rails || []) extrudeCurve(G, aside(l), l.closed, RAIL, red, 8, left(l));
        if (!bare) for (const l of printed.seams || []) extrudeCurve(G, l.points, l.closed, SEAM, red, 8);
        // (what is told in the mesh's own units: the two rims of a strip that rolls up, mirror-cylinder.js; and the loop about two chosen ends, along which Cut would cut: body-figure.js)
        for (const l of printed.brims || []) extrudeCurve(G, inWorld(beside ? besideStrands({ points: l, closed: true }, printed.mesh.at(1), beside) : l), true, RAIL, red, 8);
        for (const l of printed.figure?.dashes() ?? []) extrudeCurve(G, inWorld(l), false, LOOP * printed.figure.size, th.hi || th.ink, 8);
        // (one that runs along a mirror's side goes round the rail: inside it, as thin as the others are, it was not to be seen at all)
        for (const { c, lines, along } of printed.figure?.arcs() ?? []) for (const l of lines) extrudeCurve(G, along ? aside({ points: inWorld(l), closed: false }) : inWorld(l), false, along ? ROUND_RAIL * RAIL : LOOP * printed.figure.size, chosen(deco, 'c' + c) ? th.hi || th.ink : th.cut || th.ink, 8);
        // (and last, for they are laid anew by themselves: `again`)
        if (printed.figure?.twists) { twistAt = { pn, pi, word: '' }; layTwists(printed, deco, th); }
      }
      else emitModel(G, p, deco, th, beads);
    }
    const tubes = pose.tubes || [];
    for (const t of tubes) tube(t, deco, th, { cuff, coarse, many: tubes.length > 3, tubeLines });
    layLights(pose, deco, th, printed?.ends);
    piSolid = pi;
    if (faint.length) { room(0, faint.length); pidx.set(faint, pi); pi += faint.length; }
  }

  return {
    clear, lay, again, faintEnds, grids, balls, beads, cutBands,
    get pverts() { return pverts; }, get pidx() { return pidx; }, get pn() { return pn; }, get pi() { return pi; }, get piSolid() { return piSolid; }, get linesFrom() { return linesFrom; }, get onRims() { return onRims; }, get aside() { return aside; },
  };
}
