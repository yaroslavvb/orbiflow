// Stones that lie close together, a few kinds to a surface and every copy of each. A point
// of the picture belongs to the nearest one.
import { homeOf } from '../fold.js';
import { ORIGIN, TIP, apply, dot, near, placeOf, range, times } from '../math.js';
import { COLORS, colorsGLSL } from '../palette.js';

const inks = COLORS.length;
const spare = 80; // stones in the shader, beside one for each wall

// A cusp is infinitely far, so its stone has a null vector, and a horocycle for a middle.
const gap = (G, { p, cusp }, q) => (cusp ? Math.log(-G.form(p, q)) : G.dist(p, q));

// Places all over the cell: its corners, the feet of its walls and a spiral, folded home.
function placesOf(scene, radius) {
  const { G, center, world, walls, vertices } = scene;
  const corners = vertices.filter((v) => !v.ideal);
  const feet = walls.map((w) => G.mix(center, apply(w.outward, center), 0.5));
  const spiral = range(300).map((i) => apply(world, G.polar(radius * Math.sqrt(i / 300), 2.4 * i)));
  return [...corners, ...feet, ...spiral].map((p) => placeOf(homeOf(scene, G.lift(p))));
}

// All stones that shape the picture in the cell, with their inks on the two sides of it. And
// how far apart the middles of two that meet can be.
function stonesOf(scene) {
  const { G, kind, figure, center, walls, features, reach, inradius } = scene;
  const ball = kind === 'S';
  const open = !ball && walls.some((w) => !w.to);
  const far = ball ? Math.PI : Math.max(reach, inradius);
  const inner = placesOf(scene, far);
  const places = open ? [...inner, ...placesOf(scene, far + 1.5)] : inner; // up its funnels too
  let depths = places.map(() => 9); // how far each is from the nearest middle
  const widest = () => Math.max(...depths.slice(0, inner.length));
  const kinds = []; // the copies of each stone

  // Lay a stone and its copies, as far around the cell as they can matter. Around a cell
  // that reaches very far there is no end of them.
  function lay(ink, p, cusp) {
    const copies = [{ p, cusp, hand: 1, inks: [ink, ink] }];
    for (const { p, hand } of copies)
      for (const { inward, what } of walls) {
        // Nobody sees what lies beyond a rim. There a stone keeps its ink.
        const turned = what.flip && what.type !== 'rim';
        const copy = { ...copies[0], p: apply(inward, p), hand: turned ? -hand : hand };
        const known = (c) => near(c.p, copy.p, 1e-5 * Math.max(1, copy.p[2]));
        const close = gap(G, copy, center) < far + (open ? 4 : 2.5);
        if (close && copies.length < 250 && !copies.some(known)) copies.push(copy);
      }
    for (const copy of copies) copy.gaps = places.map((q) => gap(G, copy, q));
    depths = depths.map((d, i) => copies.reduce((least, { gaps }) => Math.min(least, gaps[i]), d));
    kinds.push(copies);
  }
  // The first ink that no stone has within a distance d of p.
  const free = (p, d) =>
    range(inks).find((i) => !kinds.flat().some((s) => s.inks.includes(i) && gap(G, s, p) < d)) ?? 0;

  // Every cone, corner and cusp is the middle of a stone in its own ink.
  for (const { order, home, number } of features)
    if (order) lay(number % inks, apply(home, order < Infinity ? ORIGIN : times(2, TIP)), order === Infinity);
  // A line has no middle, and a bare surface no feature. There stones lie where they have most
  // room, also beside their own copies: four kinds or more, and on a ball so many that none is
  // a cap.
  const lined = features.some((f) => !f.order);
  const least = lined ? Math.max(4, features.length) : 0;
  const most = ball && (lined || widest() > 1) ? 0.5 : Infinity;
  // It can lie on a mirror, but a rim would cut it, and a cone has one already.
  const onMirror = (w, p) => w.what.type === 'mirror' && Math.abs(dot(w.normal, p)) < 1e-5;
  const own = inner.map((p) => {
    const away = walls.filter((w) => !onMirror(w, p)).map((w) => G.dist(p, apply(w.inward, p)));
    return Math.min(9, ...away.map((d) => 0.75 * d));
  });
  while (kinds.length < least || widest() > most) {
    const room = own.map((d, i) => Math.sqrt(depths[i] * Math.min(d, depths[i])));
    const best = Math.max(...room);
    const i = room.findIndex((d) => d > best - 1e-6);
    lay(free(inner[i], 2 * depths[i]), inner[i]);
  }
  // That leaves bare ground in a very wide cell. Go on from where the view opens, to the nearest
  // place each time that is far from every stone, as long as there are inks.
  const eye = placeOf(homeOf(scene, scene.opening));
  const outward = range(inner.length).sort((i, j) => G.dist(eye, inner[i]) - G.dist(eye, inner[j]));
  while (lined && kinds.length < inks) {
    const p = inner[outward.find((i) => depths[i] > 2.2)];
    if (!p) break;
    lay(free(p, 4.4), p);
  }

  // A stone that meets its own reflection has another ink there, unless it lies on the mirror.
  const across = 2 * widest();
  const stones = kinds.flat();
  const mirrored = ({ p }) => walls.some((w) => onMirror(w, p));
  for (const copies of kinds) {
    const [{ p, cusp, inks }] = copies;
    const between = (q, d) => stones.filter((s) => gap(G, s, G.mix(p, q, 0.5)) < d / 2 + 1e-4).length > 2;
    const meets = (q, d = G.dist(p, q)) => d < across && !between(q, d);
    if (cusp || copies.some(mirrored) || !copies.some((c) => c.hand < 0 && meets(c.p))) continue;
    const pair = [inks[0], free(p, 1.05 * across)];
    for (const copy of copies) copy.inks = copy.hand > 0 ? pair : pair.toReversed();
  }

  // A stone shapes the picture only where it is less than some two times as far as the nearest. In the long
  // and thin cell of a rosette the places lie too far apart to tell that well.
  for (const s of stones) s.share = Math.min(...s.gaps.map((d, i) => d / Math.max(0.01, depths[i])));
  const seen = stones.filter((s) => s.share < (figure ? 3 : 1.8)).sort((a, b) => a.share - b.share);
  return { stones: seen.slice(0, spare + Math.max(3, walls.length)), across };
}

export default {
  id: 'pebbles',
  name: 'Pebbles',
  uniforms(scene) {
    const { stones, across } = stonesOf(scene);
    return {
      stones: stones.flatMap(({ p, cusp, inks: [front, back] }) => [
        ...(cusp ? scene.G.dual(p) : p),
        front + inks * back,
      ]),
      stoneCount: stones.length,
      across: across / scene.inradius,
    };
  },
  glsl: `
    ${colorsGLSL('stoneInk', COLORS)}
    uniform vec4 stones[${spare} + WALLS];
    uniform int stoneCount;
    uniform float across;

    // The sixteenth power of 1/d. A sum of them is that of the nearest alone, but has no corner
    // where two are equally near.
    float weight(float d) { d = 1./(d*d); d *= d; d *= d; return d*d; }
    vec3 paint(Sample s) {
      float first = 1e6, others = weight(across);
      int ink = 0;
      for (int i = 0; i < stoneCount; i++) {
        vec3 site = stones[i].xyz;
        float d = curvature < 0. && site.z < 0. ? log(max(1e-6,-dot(s.p,site))) : distanceTo(s.p,site);
        d = max(.01,d/inradius);
        if (d < first) {
          float last = first;
          first = d; d = last;
          ink = int(stones[i].w);
        }
        others += weight(d);
      }
      // A stone ends where its middle is three quarters as far as the others.
      float gap = (.75*pow(others,-1./16.)-first)/1.75;
      float aa = max(1e-5,s.pixel);
      int slot = s.hand > 0. ? ink%${inks} : ink/${inks};
      vec3 color = stoneInk[slot] * mix(.35,1.,smoothstep(0.,min(.023,aa)+.5*aa,gap));
      return color * smoothstep(-.5*aa,.5*aa,gap); // on black
    }
  `,
};
