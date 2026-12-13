// Sparse feature sets give a hemisphere or an unbroken strip to a single
// feature. Lay out smaller stones on the surface, before any view or chart.
import { apply, I3 } from './vendor/sym/geom.js';
import { sceneSphere, softenLoop, TAU } from './sphere.js';

function rotate(p, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function addStone(strands, rim, h) {
  strands.push(
    Object.assign(rim.slice(), { open: false, look: 'fill', h, half: 0 }),
    Object.assign(rim, { open: false, look: 'edge', h, rib: 0.014, wmax: 1.5 }),
  );
}

// Intersect each great-circle ray p cos(r) + v sin(r) with the perpendicular
// bisectors of p and its neighbours q. Smooth corners, keeping a gap between
// stones even in the narrowest cells at high rotation orders.
function sphereStone(p, sites, n, inset) {
  const l = Math.hypot(p[0], p[1]);
  const x = l ? p[0] / l : 1, y = l ? p[1] / l : 0;
  const count = l ? Math.max(12, Math.min(48, Math.ceil(600 / n))) : n * Math.ceil(48 / n);
  const rays = [], radii = [];
  for (let i = 0; i < count; i++) {
    const c = Math.cos(i * TAU / count), s = Math.sin(i * TAU / count);
    const v = [c * p[2] * x - s * y, c * p[2] * y + s * x, -l * c];
    let t = Infinity;
    for (const q of sites) {
      const d = dot(v, q);
      if (d > 1e-8) t = Math.min(t, (1 - dot(p, q)) / d);
    }
    rays.push(v);
    radii.push(Math.atan(t));
  }
  const smooth = softenLoop(radii, 6 * (count / 48) ** 2), cap = 1.65 * Math.min(...radii);
  return rays.map((v, i) => {
    const r = Math.min(0.95 * radii[i], inset * smooth[i], cap);
    return p.map((x, j) => x * Math.cos(r) + v[j] * Math.sin(r));
  });
}

export function spherePebbles(st, inset) {
  const { family, spec } = st;
  if (!['nn', '*nn', 'n*', 'nx', '1', '*', 'x'].includes(family)) return null;
  const sc = sceneSphere({ ...st, view: I3 });
  const copies = sc.cones.concat(sc.rims);
  const n = spec.n || 1, single = copies.every(s => s.f === 0);
  const out = Array.from({ length: single ? 1 : 2 }, () => Object.assign([], { strands: true, reach: Math.PI }));
  const seeds = [], sites = [];
  function seed(p, f, orbit = n) {
    // The first copy's frame is the identity, except at the other pole
    // of a lune where it is a half-turn (its own inverse).
    const frames = copies.filter(s => s.f === f);
    seeds.push({ f, p, frame: frames[0].T, orbit });
    for (let k = 0; k < orbit; k++) {
      const local = apply(frames[0].T, rotate(p, k * TAU / orbit));
      for (const s of frames) sites.push(apply(s.T, local));
    }
  }
  // Each row consists of whole n-fold orbits. Vary the spacing within a
  // sector and stagger rows. The mirror lunes must also reflect in y = 0.
  const halves = copies.filter(s => s.f === 0).length === 1 ? 2 : 1;
  for (let side = 0; side < halves; side++) {
    const z = side ? -1 : 1;
    seed([0, 0, z], single ? 0 : side, 1);
    // More rows for high orders, where the stones get narrower. Measure
    // only a single sector then rotate the resulting loops into place.
    const rows = Math.max(2, Math.round(n / 6));
    for (let row = 0; row < rows; row++) {
      const perSector = Math.max(1, Math.round((row ? 12 : 6) / n));
      const step = TAU / (perSector * n);
      const phase = family === '*nn' ? 0.5 * ((row + side) % 2) : 0.37 * row + 0.58 * side;
      for (let i = 0; i < perSector; i++) {
        const a = (i + phase) * step, wave = Math.cos(n * a);
        const phi = a + 0.10 * step * Math.sin(n * a);
        const theta = rows === 2
          ? (row ? 1.23 : 0.60) + 0.085 * z * wave + 0.045 * Math.cos(2 * n * a)
          : 0.46 + (Math.PI / 2 - 0.46) * (row + 0.5) / rows;
        const r = Math.sin(theta);
        const other = perSector === 1 ? row % 2 === 0 : row ? wave < 0.15 : wave > 0.45;
        const f = single ? 0 : other ? 1 - side : side;
        seed([r * Math.cos(phi), r * Math.sin(phi), z * Math.cos(theta)], f);
      }
    }
  }
  for (const { f, p, frame, orbit } of seeds) {
    const rim = sphereStone(p, sites, n, inset);
    const h = Math.hypot(...rim[0].map((x, j) => x - rim[1][j]));
    for (let k = 0; k < orbit; k++) {
      addStone(out[f], rim.map(q => apply(frame, rotate(q, k * TAU / orbit))), h);
    }
  }
  return out;
}

// Divide a period into closed ovals. The two sides of each band use the
// same period. At a mirror or a point site its width can taper to zero.
export function bandPebbles(info, count) {
  const { n, rs, floor, pt } = info;
  const top = Math.max(...rs);
  const out = Object.assign([], { strands: true, reach: info.reach(top) });
  const height = (k) => {
    const lo = Math.floor(k) % n, hi = (lo + 1) % n;
    return rs[lo] + (rs[hi] - rs[lo]) * (k - Math.floor(k)) - floor;
  };
  const step = n / count;
  for (let i = 0; i < count; i++) {
    const rim = [], mid = height((i + 0.5) * step);
    // Shift away from the pointed end of a taper. A small alternating
    // lean keeps the two stones on either side of a mirror reflected.
    const inset = k => 0.14 * Math.max(0, 1 - height(k * step) / mid);
    const left = inset(i), right = inset(i + 1);
    const lean = (i % 2 ? -1 : 1) * (info.key === 'e1' ? -1 : 1);
    for (let j = 0; j < 48; j++) {
      const a = TAU * j / 48, c = Math.cos(a), s = Math.sin(a);
      const u = c * (1 + 0.13 * s * s + 0.06 * s) + 0.13 * lean * s;
      const v = s * (1 + 0.13 * c * c - 0.07 * lean * c);
      const k = (i + 0.5 + left - right + (0.44 - left - right) * u) * step;
      rim.push(pt(k, floor + height(k) * (0.5 + 0.44 * v)));
    }
    addStone(out, rim, info.gap(top));
  }
  return out;
}
