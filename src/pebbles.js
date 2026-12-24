// Sparse feature sets give a hemisphere or an unbroken strip to a single
// feature. Lay out smaller stones on the surface, before any view or chart.
import { apply, det, I3 } from './vendor/sym/geom.js';
import { dot3, cross3, norm3 } from './gl-math.js';
import { COLORS } from './signature.js';
import { sceneSphere, softenLoop, TAU } from './sphere.js';

/** Has any of them another colour in a copy that is a mirror image? list: the strands of a print by feature (page-scene.js, chainOf). */
export function turnsInk(list) {
  const other = (s) => !!s?.flipColor && s.flipColor !== s.color;
  return !!list?.some((got) => other(got) || (got?.strands && got.some(other)));
}

function rotate(p, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
}

function addStone(strands, rim, h) {
  const fill = Object.assign(rim.slice(), { open: false, look: 'fill', h, half: 0 });
  const edge = Object.assign(rim, { open: false, look: 'edge', h, rib: 0.014, wmax: 1.5 });
  strands.push(fill, edge);
  return { fill, edge };
}

function s2EdgeTouches(pts, i, j) {
  const a = pts[i], b = pts[j];
  const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
  const sx = a[0] + b[0], sy = a[1] + b[1], sz = a[2] + b[2];
  if (sx * sx + sy * sy + sz * sz < 1e-12 || dx * dx + dy * dy + dz * dz < 1e-12) return false;
  const u = norm3([sx, sy, sz]);
  const v = norm3(cross3([dx, dy, dz], u));
  let lo = -1e9, hi = 1e9;
  for (let k = 0; k < pts.length; k++) {
    if (k === i || k === j) continue;
    const c = pts[k];
    const rx = a[0] - c[0], ry = a[1] - c[1], rz = a[2] - c[2];
    const A = u[0] * rx + u[1] * ry + u[2] * rz;
    const B = v[0] * rx + v[1] * ry + v[2] * rz;
    if (Math.abs(B) < 1e-12) {
      if (A < -1e-9) return false;
    } else if (B > 0) {
      const lim = -A / B;
      if (lim > lo) lo = lim;
    } else {
      const lim = -A / B;
      if (lim < hi) hi = lim;
    }
    if (hi - lo <= 1e-5) return false;
  }
  return hi - lo > 1e-5;
}

/**
 * The stones' colours: no two that touch have the same one. `own`: which stone of the surface each of them is. A turn of the group carries a stone to others that are the same one
 * on the surface, and so does the glide of a one-sided surface: they have one colour, so that the closed shape has every stone in one, and so has every copy of its tile. A mirror's
 * other side may have another. (Until Thu 24 Dec 2026 each stone of the globe had a colour for itself: on the closed shape of 2× or 44 a stone was of two halves, and the
 * copies changed their colours as Unfold came to its end.)
 */
function colorSpherePebbles(stones, copies, oneSided) {
  if (!stones.length) return;
  const pts = [], of = [], up = [], find = (k) => { while (up[k] !== k) k = up[k] = up[up[k]]; return k; }, at = new Map();
  for (const st of stones) {
    st.kinds = [2 * st.own, 2 * st.own + (oneSided ? 0 : 1)];
    for (const k of st.kinds) up[k] ??= k;
    for (const { T } of copies.filter((c) => c.f === st.f)) {
      const p = norm3(apply(T, st.center)), k = st.kinds[det(T) < 0 ? 1 : 0], word = p.map((v) => Math.round(v * 1e4)).join();
      // (a stone that lies on a mirror is its own image)
      if (at.has(word)) up[find(k)] = find(at.get(word)); else { at.set(word, k); pts.push(p); of.push(k); }
    }
  }
  const kinds = new Map();
  of.forEach((k, i) => { const own = find(k); if (!kinds.has(own)) kinds.set(own, { i, near: new Set(), taken: new Set(), colour: -1 }); });
  const dotMin = pts.length > 160 ? 0.25 : -2;
  for (const [k, { i, near }] of kinds) for (let j = 0; j < pts.length; j++) {
    const other = find(of[j]);
    if (other === k || near.has(other) || dot3(pts[i], pts[j]) < dotMin || !s2EdgeTouches(pts, i, j)) continue;
    near.add(other); kinds.get(other).near.add(k);
  }
  // (the one with the fewest colours left to it comes next)
  for (const left = new Set(kinds.values()); left.size;) {
    let next = null;
    for (const q of left) if (!next || q.taken.size > next.taken.size || (q.taken.size === next.taken.size && q.near.size > next.near.size)) next = q;
    left.delete(next); next.colour = 0;
    while (next.taken.has(next.colour)) next.colour++;
    for (const k of next.near) kinds.get(k).taken.add(next.colour);
  }
  const ink = (k) => COLORS[(kinds.get(find(k))?.colour ?? 0) % COLORS.length];
  for (const { fill, edge, kinds: [here, over], f } of stones) {
    const own = ink(here), turned = copies.some((c) => c.f === f && det(c.T) < 0) ? ink(over) : own;
    for (const x of [fill, edge]) { x.color = own; if (turned !== own) x.flipColor = turned; }
  }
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
      const d = dot3(v, q);
      if (d > 1e-8) t = Math.min(t, (1 - dot3(p, q)) / d);
    }
    rays.push(v);
    radii.push(Math.atan(t));
  }
  const smooth = softenLoop(radii, 6 * (count / 48) ** 2), cap = 1.65 * Math.min(...radii);
  return rays.map((v, i) => {
    const r = Math.min(inset * radii[i], radii[i] - Math.min(0.25 * radii[i], 0.022), inset * smooth[i], cap);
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
  // (two at least of a ring's stones to a sector, else all the ring would be one stone of the surface. With more than thirty sectors there would be too many)
  const least = n > 4 && n <= 30 ? 2 : 1;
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
    const rows = Math.max(2, Math.round(least * n / 6));
    for (let row = 0; row < rows; row++) {
      const perSector = Math.max(least, Math.round((row ? 12 : 6) / n));
      const step = TAU / (perSector * n);
      const phase = family === '*nn' ? 0.5 * ((row + side) % 2) : 0.37 * row + 0.58 * side;
      for (let i = 0; i < perSector; i++) {
        const a = (i + phase) * step, wave = Math.cos(n * a);
        const phi = a + 0.10 * step * Math.sin(n * a);
        const theta = rows === 2
          ? (row ? 1.23 : 0.60) + (0.085 / least ** 2) * z * wave + 0.045 * Math.cos(2 * n * a)
          : 0.46 + (Math.PI / 2 - 0.46) * (row + 0.5) / rows;
        const r = Math.sin(theta);
        const other = perSector === 1 ? row % 2 === 0 : row ? wave < 0.15 : wave > 0.45;
        const f = single ? 0 : other ? 1 - side : side;
        seed([r * Math.cos(phi), r * Math.sin(phi), z * Math.cos(theta)], f);
      }
    }
  }
  const stones = [];
  for (const [own, { f, p, frame, orbit }] of seeds.entries()) {
    const rim = sphereStone(p, sites, n, inset);
    const h = Math.hypot(...rim[0].map((x, j) => x - rim[1][j]));
    for (let k = 0; k < orbit; k++) {
      const ang = k * TAU / orbit;
      const pair = addStone(out[f], rim.map(q => apply(frame, rotate(q, ang))), h);
      stones.push({ f, own, center: apply(frame, rotate(p, ang)), fill: pair.fill, edge: pair.edge });
    }
  }
  colorSpherePebbles(stones, copies, family.endsWith('x'));
  return out;
}

// Divide a period into closed ovals. The two sides of each band use the
// same period. At a mirror or a point site its width can taper to zero.
export function bandPebbles(info, count) {
  const { n, rs, floor, pt } = info;
  const top = Math.max(...rs);
  const out = Object.assign([], { strands: true, reach: info.reach(top), bandStones: true });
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
      const k = (i + 0.5 + left - right + (0.41 - left - right) * u) * step;
      rim.push(pt(k, floor + height(k) * (0.5 + 0.41 * v)));
    }
    addStone(out, rim, info.gap(top));
  }
  return out;
}
