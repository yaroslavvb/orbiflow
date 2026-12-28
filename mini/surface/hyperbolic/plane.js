// Isometries of the hyperbolic plane, kept accurate far from the origin.
import { compose, flip, mul, rotation, spaces } from '../../math.js';

export const { H } = spaces;
export const { inverse, slide, dual } = H;

// Compose large motions by their spinors, which are of size exp(d/2). That avoids most
// cancellation when long steps undo one another.
export function product(m, n) {
  if (m[8] * n[8] < 100) return mul(m, n);
  const [p, q] = [m, n].map(H.hand);
  const [a, b, c, d] = H.spinor(m);
  const [e, f, g, h] = H.spinor(n);
  const spinor = [
    a * e + c * g + p * (d * h - b * f),
    b * e + d * g + p * (a * f - c * h),
    a * g + c * e + p * (d * f - b * h),
    b * g + d * e + p * (a * h - c * f),
  ];
  return H.matrixOf(spinor, p * q);
}

// With coordinates far from the origin, normalizing by z²−x²−y²
// loses digits. Recover the two rotations from the spatial components
// of the image and preimage instead.
export function regular(m) {
  if (m[8] < 100) return H.fix(m);
  const sign = H.hand(m);
  const bearing = Math.atan2(m[5], m[2]);
  const twist = Math.atan2(-sign * m[7], m[6]);
  const result = compose(rotation(bearing), slide(Math.acosh(m[8])), rotation(twist));
  return sign < 0 ? product(result, flip(1, -1)) : result;
}
