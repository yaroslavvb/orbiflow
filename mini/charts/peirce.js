// Peirce's map from a square to the sphere, and back, in units of one quarter-period.
// With modulus 1/√2 the Jacobi nome is exp(-π). Six odd harmonics give cn and sn on a
// real axis to better than float precision. Normalizing the pair cancels the common
// Fourier coefficient, so no elliptic integral is needed at runtime.
const nome = Math.exp(-Math.PI);
const harmonics = Array.from({ length: 6 }, (_, i) => {
  const w = nome ** i;
  const p = nome * w * w;
  return [w / (1 + p), w / (1 - p)];
});

function jacobi(t) {
  const a = (Math.PI * t) / 2;
  let c = 0;
  let s = 0;
  harmonics.forEach(([u, v], i) => {
    c += u * Math.cos((2 * i + 1) * a);
    s += v * Math.sin((2 * i + 1) * a);
  });
  const norm = Math.hypot(c, s);
  return [c / norm, s / norm];
}

// Stereographic projection of cn(K(1-x-iy)). Combining the complex
// addition law with the projection cancels the poles at the four corners.
export function toModel([x, y]) {
  const [u, s] = jacobi(1 - x);
  const [v, t] = jacobi(y);
  const d = 1 + u * u * v * v;
  return [(2 * u * v) / d, (s * t * Math.sqrt((1 + u * u) * (1 + v * v))) / d, (v * v - u * u) / d];
}

// cn decreases from 1 to 0 on the first quadrant. Inverting there chooses the
// central square from the infinitely many preimages. The angle of the pair
// grows almost evenly, at the rate K dn, so Newton's method takes four steps.
const K = 1.8540746773013719;
function inverse(c) {
  const angle = Math.acos(Math.min(1, c));
  let t = (2 * angle) / Math.PI;
  for (let i = 0; i < 4; ++i) {
    const [x, y] = jacobi(t);
    t -= (Math.atan2(y, x) - angle) / (K * Math.sqrt(1 - (y * y) / 2));
  }
  return t;
}

export function fromModel([x, y, z]) {
  const product = x / (1 + Math.hypot(y, z));
  const difference = z * (1 + product * product);
  const sum = Math.hypot(difference, 2 * product);
  const u = Math.sqrt(Math.max(0, (sum - difference) / 2));
  const v = Math.sqrt(Math.max(0, (sum + difference) / 2));
  return [(x < 0 ? -1 : 1) * (1 - inverse(u)), (y < 0 ? -1 : 1) * inverse(v)];
}

// The body of the shader's map. Evaluate the same series on both axes
// together. Rotate by twice the first angle to reach each successive odd
// harmonic.
export const glsl = `
    vec2 a = vec2(1.-z.x,z.y) * (PI*.5);
    vec2 c = cos(a), s = sin(a), dc = c*c-s*s, ds = 2.*s*c;
    vec2 cn = vec2(0.), sn = vec2(0.);
    ${harmonics
      .map(
        ([u, v]) => `
      cn += c * ${u}; sn += s * ${v};
      { vec2 old = c; c = c*dc-s*ds; s = s*dc+old*ds; }`,
      )
      .join('')}
    vec2 n = inversesqrt(cn*cn+sn*sn);
    cn *= n; sn *= n;
    vec2 q = cn*cn;
    return vec3(2.*cn.x*cn.y, sn.x*sn.y*sqrt((1.+q.x)*(1.+q.y)), q.y-q.x)
           / (1.+q.x*q.y);`;

// The body of the way back, from the point p to its place near z, which shows q. Two
// steps of Newton's method, with the slopes from one pixel to the next. The map folds the
// plane round some places, as a square of complex numbers does. So take the steps in the
// square about the nearest of them, where the map is smooth.
export const newtonGLSL = (fold) => `${fold}
    if (distance(p,q) < 1e-9) return z; // only the lens has moved, as in every drag
    vec2 w = z-fold;
    for (int i = 0; i < 2; i++) {
      vec3 dx = dFdx(q), dy = dFdy(q), d = p-q;
      float xx = dot(dx,dx), xy = dot(dx,dy), yy = dot(dy,dy);
      vec2 way = vec2(yy*dot(dx,d)-xy*dot(dy,d),xx*dot(dy,d)-xy*dot(dx,d))/(xx*yy-xy*xy);
      vec2 step = way.x*dFdx(z)+way.y*dFdy(z);
      mat2 times = mat2(w.x,w.y,-w.y,w.x);
      vec2 square = times*(w+2.*step);
      float r = length(square);
      vec2 root = sqrt(max(vec2(0.),vec2(r+square.x,r-square.x)*.5));
      if (square.y < 0.) root.y = -root.y;
      w = dot(root,w) < 0. ? -root : root;
      z = fold+w;
      q = toModel(z);
    }
    return z;`;
// Peirce's are those with whole coordinates and an odd sum.
export const backGLSL = newtonGLSL(`
    vec2 odd = 2.*floor(vec2(z.x+z.y,z.x-z.y)*.5)+1.;
    vec2 fold = vec2(odd.x+odd.y,odd.x-odd.y)*.5;`);
