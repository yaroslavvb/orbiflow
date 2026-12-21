// Sides of the cell are perpendicular bisectors of the origin and its
// orbit. Intersect on each bisector directly so cusps need no bounding
// rectangle, and the same code handles hemispheres and unbounded ends.
import { I3, apply, mul, cross, dot, invIso, geometry } from './math.js';
import { wall } from './geometry.js';

function ends(kind, center, walls, i) {
  const n = walls[i].normal,
    v = [];
  for (let j = 0; j < walls.length; j++) {
    if (j === i) continue;
    const line = cross(n, walls[j].normal),
      length = Math.hypot(...line);
    if (length < 1e-10) continue;
    const signs = kind === 'S' ? [1, -1] : [Math.sign(line[2])];
    for (const sign of signs) {
      if (!sign) continue;
      const p = line.map((x) => (x * sign) / length);
      if (walls.some((w) => dot(w.normal, p) > 1e-7)) continue;
      const r =
        kind === 'S' ? 1 : kind === 'E' ? p[2] : Math.sqrt(Math.max(0, p[2] ** 2 - p[0] ** 2 - p[1] ** 2));
      let q;
      if (kind === 'H' && r < 1e-5) {
        if (p[2] < 0.7071065) continue;
        // Preserve the ideal direction with a finite rendering proxy.
        const g = geometry(kind),
          local = g.lift(center);
        const [x, y] = apply(invIso(kind, local), p);
        q = apply(local, g.polar(8, Math.atan2(y, x)));
        q.ideal = true;
      } else if (r > 1e-10) q = p.map((x) => x / r);
      if (q && !v.some((t) => Math.hypot(...t.map((x, k) => q[k] - x)) < 1e-6)) v.push(q);
    }
  }
  return v;
}

export function cell(kind, center, faces) {
  const walls = faces.map((m) => wall(kind, center, m)),
    vertices = [];
  const local = invIso(kind, geometry(kind).lift(center));
  const angle = (p) => {
    const [x, y] = apply(local, p);
    return Math.atan2(y, x);
  };
  function intern(p) {
    const existing = vertices.find((v) => Math.hypot(...v.map((x, k) => x - p[k])) < 1e-5);
    if (existing) return existing;
    vertices.push(p);
    return p;
  }
  walls.forEach((w, i) => {
    const [a, b] = ends(kind, center, walls, i).map(intern);
    if (a && b) {
      [w.from, w.to] = Math.sin(angle(b) - angle(a)) < 0 ? [b, a] : [a, b];
    }
  });
  vertices.sort((p, q) => angle(p) - angle(q));
  return { walls, vertices };
}

// The spherical groups are finite. For the plane visit images by word
// length. Only bisectors with a nonempty open interval are actual sides.
export function orbitFaces(kind, center, generators) {
  // Compare points directly. Quantized keys can split two evaluations
  // of the same orbit point across opposite sides of a rounding tie.
  const images = [I3],
    seen = [center];
  const steps = generators.flatMap((m) => [m, invIso(kind, m)]);
  let start = 0;
  for (let depth = 0; start < images.length && (kind === 'S' || depth < 5); depth++) {
    const limit = images.length;
    for (let i = start; i < limit; i++)
      for (const g of steps) {
        const m = mul(images[i], g),
          q = apply(m, center);
        if (
          seen.some(
            (p) =>
              Math.abs(p[0] - q[0]) < 1e-8 && Math.abs(p[1] - q[1]) < 1e-8 && Math.abs(p[2] - q[2]) < 1e-8,
          )
        )
          continue;
        if (images.length > 1200) throw Error('This group does not close.');
        seen.push(q);
        images.push(m);
      }
    start = limit;
  }
  const candidates = images
    .slice(1)
    .map((m) => ({ m, ...wall(kind, center, m) }))
    .sort((a, b) => a.distance - b.distance);
  if (kind === 'E')
    return candidates
      .filter(({ normal: [a, b, h] }) => {
        let lo = -Infinity,
          hi = Infinity;
        for (const {
          normal: [x, y, z],
        } of candidates) {
          const speed = a * y - b * x,
            d = h * (a * x + b * y) - z;
          if (Math.abs(speed) < 1e-9) {
            if (d < -1e-7) return false;
          } else if (speed < 0) lo = Math.max(lo, d / speed);
          else hi = Math.min(hi, d / speed);
          if (hi - lo < 1e-6) return false;
        }
        return true;
      })
      .map((w) => w.m);
  // On a sphere the test point on a great circle must be inside every
  // other hemisphere. Each removes an angular interval of length π.
  return candidates
    .filter(({ normal: n }, i) => {
      const a = cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
      const b = cross(n, a);
      const angles = [];
      candidates.forEach(({ normal: v }, j) => {
        if (i !== j) angles.push(Math.atan2(dot(b, v), dot(a, v)));
      });
      angles.sort((x, y) => x - y);
      return (
        !angles.length ||
        angles.some((v, j) => (angles[j + 1] ?? angles[0] + 2 * Math.PI) - v > Math.PI + 1e-7)
      );
    })
    .map((w) => w.m);
}
