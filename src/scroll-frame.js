// A Cut only changes the coordinates of the surface. Keep the piece's old
// origin and axes in the new coordinates so neither print jumps. The frame
// is relative to the piece, independent of the camera and of later Twists.
import { mul, inv, tidy, turnOf, det, apply, rot, fromOrigin } from './hyp.js';
import { invMove, modelOf } from './flat.js';
import { picToDomMatrix } from './fluid-domain-splats.js';
import { tcGroup } from './tc-kernel.js';
import { wrapPi } from './gl-math.js';

export function readScrollFrame(token) {
  const f = token?.split('_').map(Number);
  return f?.length === 4 && f.every(Number.isFinite) && Math.hypot(f[0], f[1]) < 1e4 &&
    Math.abs(f[2]) < Math.PI + 1e-8 && Math.abs(f[3]) === 1 ? f : null;
}

export function scrollFrameAfter(before, base, model, next) {
  if (!base || !next) return null;
  if (model.kind === 'E') {
    // On 2222 the new origin lies at another half-turn. Use the very
    // same point, and turn the axes back. (A whole translation of the
    // lattice further on the scroll looks alike, but its colour and its
    // time may be another copy's: until Sat 26 Dec 2026 it was one there.)
    const change = mul(invMove(model.st.view), before.st.view);
    const [x, y] = apply(change, tcGroup(base).p0);
    // Save fractions of the two model translations. A rounded length in
    // the address can exchange the two shortest vectors used for drawing.
    const { v1, v2 } = modelOf(model.st);
    const v = y / v2[1], u = (x - v * v2[0]) / v1[0];
    const angle = (base.scrollAngle || 0) - Math.atan2(change[3], change[0]);
    return [u, v, wrapPi(angle), 1];
  }
  const from = scrollToPiece(before, base), to = picToDomMatrix(model, next).M;
  const F = tidy(mul(from, inv(to)));
  return readScrollFrame([F[2], F[5], turnOf(F), Math.sign(det(F))].join('_'));
}

// Fold first, so the potentially large product along a chain of cuts
// never enters the change of frame. Folding only selects another copy.
export function scrollToPiece(model, base) {
  const T = picToDomMatrix(model, base.original || base).M;
  return base.change ? tidy(mul(base.change, T)) : T;
}

export function scrollIsometry([x, y, angle, sign]) {
  const R = rot(angle);
  R[1] *= sign; R[4] *= sign;
  return mul(fromOrigin([x, y, Math.hypot(x, y, 1)]), R);
}
