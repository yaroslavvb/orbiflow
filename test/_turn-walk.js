// _turn-walk.js — where a place's home is under an assignment that turns time round, for the tests of time that runs backwards.
import { apply3, dot3, norm3 } from '../src/gl-math.js';

/** The walk of tcTurnSide (tc-kernel.js), keeping where it ends: the place on the surface's own piece, and which way its copy runs. */
export function foldHome(turn, x, most = 96) {
  const { kind, walls, p0, lat: L, pre } = turn, H = kind === 'H', S = kind === 'S';
  let q = pre ? apply3(pre, x) : [x[0], x[1], x[2] === undefined ? 1 : x[2]], side = 0;
  if (H) q[2] = Math.hypot(1, q[0], q[1]);
  else if (S) q = norm3(q);
  else {
    const dx = q[0] - p0[0], dy = q[1] - p0[1], i = Math.round(L.inv[0] * dx + L.inv[1] * dy), j = Math.round(L.inv[2] * dx + L.inv[3] * dy);
    q = [q[0] - i * L.e1[0] - j * L.e2[0], q[1] - i * L.e1[1] - j * L.e2[1], 1];
    side = (Math.abs(i) * L.ra + Math.abs(j) * L.rb) & 1;
  }
  // (how far q is from an image w of p0: the larger, the farther)
  const far = (w) => (H ? q[2] * w[2] - q[0] * w[0] - q[1] * w[1] : S ? -dot3(q, w) : (q[0] - w[0]) ** 2 + (q[1] - w[1]) ** 2);
  for (let s = 0; s < most; s++) {
    let best = null, bd = H ? q[2] * (1 - 1e-9) : S ? far(p0) - 1e-12 : far(p0) - 1e-9;
    for (const wl of walls) { const d = far(wl.w); if (d < bd) { bd = d; best = wl; } }
    if (!best) break;
    q = apply3(best.gInv, q);
    if (H) q[2] = Math.hypot(1, q[0], q[1]);
    side ^= best.r;
  }
  return { q, side };
}
