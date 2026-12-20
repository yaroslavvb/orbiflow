// Geometry lives on x² + y² − z² = −1. All matrices here act on column
// vectors and are stored row by row. Only the GPU adapter transposes them.
export const dot = (a, b) => a[0]*b[0] + a[1]*b[1] - a[2]*b[2];
export const project = ([x, y, z]) => [x / (1 + z), y / (1 + z)];

export function lift([x, y]) {
  const k = 2 / (1 - x*x - y*y);
  return [k*x, k*y, k - 1];
}

export function transform(m, [x, y, z]) {
  return [0, 3, 6].map(i => m[i]*x + m[i+1]*y + m[i+2]*z);
}

export function multiply(a, b) {
  const result = [];
  for (let i = 0; i < 9; i += 3) {
    for (let j = 0; j < 3; j++) {
      result.push(a[i]*b[j] + a[i+1]*b[j+3] + a[i+2]*b[j+6]);
    }
  }
  return result;
}

export function rotation(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

// The translation taking the origin to p without a twist.
export function boost([x, y, z]) {
  const k = 1 / (1 + z);
  return [1+k*x*x, k*x*y, x, k*x*y, 1+k*y*y, y, x, y, z];
}

export function reflection([x, y, z]) {
  return [
    1-2*x*x,  -2*x*y, 2*x*z,
     -2*x*y, 1-2*y*y, 2*y*z,
     -2*x*z,  -2*y*z, 1+2*z*z,
  ];
}

export function star642() {
  const a = [0, 0, 1];
  const b = [0, Math.SQRT2, Math.sqrt(3)];
  const c = [-0.5, Math.sqrt(0.75), Math.SQRT2];
  const left = [-Math.sqrt(0.75), -0.5, 0];
  const right = [1, 0, 0];
  const divider = [-Math.SQRT1_2, Math.sqrt(1.5), 1];

  // A reflection in BC exchanges colours and shifts time by half a period.
  // Simulate both triangles ABC and A'BC together, with BC open to flow.
  const mirror = reflection(divider);
  const corners = [a, b, transform(mirror, a)];
  const sum = corners.reduce((u, v) => u.map((x, i) => x + v[i]));
  const length = Math.sqrt(-dot(sum, sum));
  const matrix = boost([-sum[0]/length, -sum[1]/length, sum[2]/length]);
  const local = p => transform(matrix, p);
  const walls = [left, right, transform(mirror, right)].map(local);

  // A little space outside the triangle supplies neighbours at its edges.
  const points = corners.map(p => project(local(p)));
  const low = [0, 1].map(i => Math.min(...points.map(p => p[i])) - 0.095);
  const high = [0, 1].map(i => Math.max(...points.map(p => p[i])) + 0.095);
  const span = high.map((v, i) => v - low[i]);
  return { matrix, walls, low, span, partner: reflection(local(divider)), vertices: [a, b, c], period: 6 };
}
