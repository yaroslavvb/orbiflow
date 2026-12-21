// Peirce's square in units of one quarter-period. With modulus 1/√2 the
// Jacobi nome is exp(-π). Six odd harmonics give us cn and sn on a real
// axis to better than float precision. Normalizing the pair cancels the
// common Fourier coefficient, so no elliptic integral is needed at runtime.
const nome = Math.exp(-Math.PI);
const harmonics = Array.from({ length: 6 }, (_, i) => {
  const w = nome ** i,
    p = nome * w * w;
  return [w / (1 + p), w / (1 - p)];
});

function jacobi(t) {
  const a = (Math.PI * t) / 2;
  let c = 0,
    s = 0;
  harmonics.forEach(([u, v], i) => {
    c += u * Math.cos((2 * i + 1) * a);
    s += v * Math.sin((2 * i + 1) * a);
  });
  const norm = Math.hypot(c, s);
  return [c / norm, s / norm];
}

// Stereographic projection of cn(K(1-x-iy)). Combining the complex
// addition law with the projection cancels the poles at the four corners.
export function toSphere([x, y]) {
  const [u, s] = jacobi(1 - x),
    [v, t] = jacobi(y);
  const d = 1 + u * u * v * v;
  return [(2 * u * v) / d, (s * t * Math.sqrt((1 + u * u) * (1 + v * v))) / d, (v * v - u * u) / d];
}

// cn decreases from 1 to 0 on the first quadrant. Inverting there
// chooses the central square from the infinitely many preimages.
function inverse(c) {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 36; ++i) {
    const m = (lo + hi) / 2;
    if (jacobi(m)[0] > c) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

export function fromSphere([x, y, z]) {
  const product = x / (1 + Math.hypot(y, z));
  const difference = z * (1 + product * product);
  const sum = Math.hypot(difference, 2 * product);
  const u = Math.sqrt(Math.max(0, (sum - difference) / 2));
  const v = Math.sqrt(Math.max(0, (sum + difference) / 2));
  return [(x < 0 ? -1 : 1) * (1 - inverse(u)), (y < 0 ? -1 : 1) * inverse(v)];
}

// Evaluate the same series on both axes together. Rotate by twice the
// first angle to reach each successive odd harmonic.
export const peirceGLSL = `
  vec3 squareSphere(vec2 xy) {
    vec2 a = vec2(1.-xy.x,xy.y) * (PI*.5);
    vec2 c = cos(a), s = sin(a), dc = c*c-s*s, ds = 2.*s*c;
    vec2 cn = vec2(0.), sn = vec2(0.);
    ${harmonics
      .map(
        ([u, v], i) =>
          `
      cn += c * ${u}; sn += s * ${v};` +
          (i === harmonics.length - 1
            ? ''
            : `
      { vec2 old = c; c = c*dc-s*ds; s = s*dc+old*ds; }`),
      )
      .join('')}
    vec2 n = inversesqrt(cn*cn+sn*sn);
    cn *= n; sn *= n;
    vec2 q = cn*cn;
    return vec3(2.*cn.x*cn.y, sn.x*sn.y*sqrt((1.+q.x)*(1.+q.y)), q.y-q.x)
           / (1.+q.x*q.y);
  }`;
