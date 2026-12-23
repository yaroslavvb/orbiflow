// Isometries of the hyperbolic plane, kept accurate far from the origin.
import { compose, flip, mul, rotation, spaces } from '../../math.js';

export const { H } = spaces;
export const { inverse, slide, dual } = H;

// Compose large motions through their 2 × 2 disc representatives.
// A disc map z → (a z + b)/(conj(b) z + conj(a)) has coefficients of
// size exp(d/2), avoiding most cancellation when long steps undo one
// another. A reflection additionally conjugates z before the map.
function disc(m) {
  const sign = H.hand(m) || 1;
  const angle = Math.atan2(m[3] - sign * m[1], m[0] + sign * m[4]) / 2;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const h = Math.sqrt((1 + m[8]) / 2);
  return [h * c, h * s, (c * m[2] + s * m[5]) / (2 * h), (c * m[5] - s * m[2]) / (2 * h), sign];
}
export function product(m, n) {
  if (m[8] * n[8] < 100) return mul(m, n);
  const [a, b, c, d, p] = disc(m);
  const [e, f, g, h, q] = disc(n);
  const u = a * e + c * g + p * (d * h - b * f);
  const v = b * e + d * g + p * (a * f - c * h);
  const x = a * g + c * e + p * (d * f - b * h);
  const y = b * g + d * e + p * (a * h - c * f);
  const k = p * q;
  const aa = u * u - v * v;
  const bb = x * x - y * y;
  return [
    aa + bb,
    2 * k * (x * y - u * v),
    2 * (u * x - v * y),
    2 * (u * v + x * y),
    k * (aa - bb),
    2 * (u * y + v * x),
    2 * (u * x + v * y),
    2 * k * (u * y - v * x),
    u * u + v * v + x * x + y * y,
  ];
}

// With coordinates far from the origin, normalizing by z²−x²−y²
// loses digits. Recover the two rotations from the spatial components
// of the image and preimage instead.
export function regular(m) {
  if (m[8] < 100) return H.fix(m);
  const sign = H.hand(m) || 1;
  const bearing = Math.atan2(m[5], m[2]);
  const twist = Math.atan2(-sign * m[7], m[6]);
  const result = compose(rotation(bearing), slide(Math.acosh(m[8])), rotation(twist));
  return sign < 0 ? product(result, flip(1, -1)) : result;
}
