import { dot, project, reflection, transform } from './geometry.js';

// Extend each Gaussian across nearby mirrors. A reflected velocity has its
// normal component reversed, whereas colour is unchanged.
export function images(packet, walls) {
  const copies = [packet];
  const reach = Math.sinh(4 * Math.max(packet.radius, packet.dyeRadius));
  for (const { point, velocity } of copies) {
    for (const wall of walls) {
      if (Math.abs(dot(point, wall)) > reach) continue;
      const image = transform(reflection(wall), point);
      if (copies.some(c => -dot(c.point, image) < 1 + 1e-9)) continue;
      const z = project(point);
      const normal = z.map((v, i) => wall[i] - wall[2] * v);
      const [x, y] = normal, [u, v] = velocity;
      const k = 2 * (u*x + v*y) / (x*x + y*y);
      copies.push({ ...packet, point: image, velocity: [u - k*x, v - k*y] });
    }
  }
  return copies;
}

// The same fold is used for simulation boundaries and the final picture.
// "back" carries tangent vectors from the home tile to the requested point.
export const tile = ({ low, span, walls }) => ({ low, span, walls: walls.flat() });
export const domain = `
uniform vec3 walls[3];
uniform vec2 low, span;

vec3 lift(vec2 z) {
  float k = 2.0 / (1.0 - dot(z, z));
  return vec3(k * z, k - 1.0);
}
vec2 project(vec3 p) { return p.xy / (1.0 + p.z); }
vec2 grid(vec2 z) { return (z - low) / span; }
vec2 disc(vec2 st) { return low + span * st; }
float scale(vec2 st) {
  vec2 z = disc(st);
  return 2.0 / (1.0 - dot(z, z));
}

vec2 fold(vec3 p, out mat2 back) {
  back = mat2(1.0);
  for (int i = 0; i < 96; i++) {
    vec3 n = vec3(0.0);
    float worst = 1e-6;
    for (int j = 0; j < 3; j++) {
      float distance = dot(p, walls[j] * vec3(1, 1, -1));
      if (distance > worst) { n = walls[j]; worst = distance; }
    }
    if (n == vec3(0.0)) break;
    vec2 normal = normalize(n.xy - n.z * project(p));
    back *= mat2(1.0) - 2.0 * outerProduct(normal, normal);
    p -= 2.0 * worst * n;
  }
  return grid(project(p));
}`;
