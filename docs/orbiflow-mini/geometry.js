// Points live on x² + y² − z² = −1. A matrix is three rows acting on a column.
export const dot = (a, b) => a[0]*b[0] + a[1]*b[1] - a[2]*b[2];
export const project = ([x, y, z]) => [x / (1 + z), y / (1 + z)];

export function lift([x, y]) {
  const k = 2 / (1 - x*x - y*y);
  return [k*x, k*y, k - 1];
}

export const transpose = m => m[0].map((_, i) => m.map(row => row[i]));
export const transform = (m, [x, y, z]) => m.map(([a, b, c]) => a*x + b*y + c*z);
export const originOf = m => m.map(row => row[2]);

export function multiply(...maps) {
  return maps.reduce((a, b) => {
    const columns = transpose(b);
    return a.map(row => transform(columns, row));
  });
}

export function rotation(angle, orientation = 1) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [[c, -s * orientation, 0], [s, c * orientation, 0], [0, 0, 1]];
}

// Translate the origin to a point without twisting, or return from it.
export function boost([x, y, z]) {
  const k = 1 / (1 + z);
  return [[1+k*x*x, k*x*y, x], [k*x*y, 1+k*y*y, y], [x, y, z]];
}
export const toOrigin = ([x, y, z]) => boost([-x, -y, z]);

// At the origin the two spatial coordinates are the local velocity axes.
export const localAxes = (pose, point = originOf(pose)) => multiply(toOrigin(point), pose);

export function reflection([x, y, z]) {
  return [
    [1-2*x*x,  -2*x*y, 2*x*z],
    [ -2*x*y, 1-2*y*y, 2*y*z],
    [ -2*x*z,  -2*y*z, 1+2*z*z],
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
  const matrix = toOrigin(sum.map(v => v / length));
  const local = p => transform(matrix, p);
  const walls = [left, right, transform(mirror, right)].map(local);

  // A little space outside the triangle supplies neighbours at its edges.
  const points = corners.map(p => project(local(p)));
  const low = [0, 1].map(i => Math.min(...points.map(p => p[i])) - 0.095);
  const high = [0, 1].map(i => Math.max(...points.map(p => p[i])) + 0.095);
  const span = high.map((v, i) => v - low[i]);
  return { matrix, walls, low, span, partner: reflection(local(divider)), vertices: [a, b, c], period: 6 };
}
