// surface-shapes-built.js: five things of stone, rope, paper and concrete (pure: no page, no GL).
//
// The first two run on for ever, and a piece of each is drawn: a vault that climbs, with a mirror along either side, and the ladder of the topologists. Then a pair of shorts of flat paper, with one side
// and one edge. The last two are solids, and have the symmetries that their signatures name: the block of the breakwaters, and a stone that fills space but never in a pattern that repeats.

import { add3 as add, sub3 as sub, scale3 as mul, mix3 as mix, dot3 as dot, cross3 as cross, norm3 as norm, len3 as len } from './gl-math.js';
import { solidMesh } from './surface-solid.js';

const { PI, sin, cos, acos, atan, atan2, sqrt, exp, log, min, max, round } = Math, TAU = 2 * PI, NO_SEAMS = () => [];
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// ---------------------------------------------------------------------------------------------------------------
// Stone.

// The Vis de Saint-Gilles (the abbey of Saint-Gilles in the south of France, 12th century): a barrel vault that climbs round a newel and carries a spiral stair. Half a circle, upright in a plane through
// the axis, goes along a screw (MathWorld, Saint-Gilles Screw). Seen from the stair a stone by the wall is hollow both ways, and one by the newel hollow one way and bulging the other: masons came for
// centuries to learn from it. The vault's radius is 1 here, and its middle runs `mid` from the axis: the newel is then as thick beside it as in Viollet-le-Duc's section of such a stair (Dictionnaire
// raisonné, Escalier, fig. 7). There a turn climbs seven times the radius; here it is three, or two turns and a half would be a mast. (The half: both ends open towards the eye then.) The joints between
// the stones are left out: lines as thick as the page draws them hid the vault in its small picture.
const VAULT = { mid: 1.45, climb: 3 / TAU, turns: 2.5 }, VAULT_END = TAU * VAULT.turns;
const vault = () => [{ name: 'vault', f: (u, v) => { const r = VAULT.mid + cos(v); return [r * cos(u), r * sin(u), sin(v) + VAULT.climb * u]; }, u: [0, VAULT_END], v: [0, PI], n: [round(96 * VAULT.turns), 32] }];
/** Where it is only cut off: at the first and at the last angle u of the screw. */
const vaultCut = ([x, y, z]) => { const c = sqrt(x * x + y * y) - VAULT.mid, u = (z - sqrt(max(0, 1 - c * c))) / VAULT.climb; return u < 1e-4 || u > VAULT_END - 1e-4; };

// ---------------------------------------------------------------------------------------------------------------
// Rope.

// Jacob's ladder: the surface with handles without end, that run on to both of its two ends (Étienne Ghys, Topologie des feuilles génériques, Annals of Mathematics 141, 1995). The double torus is often
// drawn as what lies near a figure eight: where G is 0 along a curve of the plane, G² + (s y)² = e² is a tube round it. So is the ladder here, near two waves, x² = a + b cos 2 pi z, and so thick that they
// grow together where they are nearest. A shift by one hole takes it into itself, and what that leaves is the double torus: each hole takes 2 from Euler's number. It is cut through two of its rungs, one
// rim for each end. (levelMesh, cut at two rungs, makes the same surface, but takes four times as long.)
const LADDER = { a: 0.45, b: 0.2, e: 1 / 3, s: 1.6, holes: 4 };
function ladder(k) {
  const { a, b, e, s, holes } = LADDER, G = (x, z) => x * x - a - b * cos(TAU * z), wide = (z, g) => sqrt(max(0, g + a + b * cos(TAU * z))), pos = [], nrm = [], tri = [], known = new Map();
  // (wide: how far from the middle G is g, at the height z)
  const put = (x, y, z, up) => {
    const key = `${round(1e5 * x)},${round(1e5 * y)},${round(1e5 * (z + up))}`;
    if (!known.has(key)) { const g = G(x, z); known.set(key, pos.length / 3); pos.push(x, y, z + up); nrm.push(...norm([2 * x * g, s * s * y, TAU * b * sin(TAU * z) * g])); }
    return known.get(key);
  };
  // the way over the sheet from a point of the hole's edge out to a point of the outline, in even steps
  const steps = round(12 * k), N = 80, way = (A, B) => {
    const at = (q) => { const p = mix(A, B, (1 - cos(PI * q)) / 2); p[1] = sqrt(max(0, e * e - G(p[0], p[2]) ** 2)) / s; return p; }, P = range(N + 1, (n) => at(n / N)), L = [0];
    for (let n = 1; n <= N; n++) L.push(L[n - 1] + len(sub(P[n], P[n - 1])));
    let i = 0;
    return range(steps + 1, (j) => { const l = (L[N] * j) / steps; while (i < N - 1 && L[i + 1] < l) i++; return at((i + min(1, (l - L[i]) / (L[i + 1] - L[i]))) / N); });
  };
  // the ways round a hole. They leave its edge where it has turned by equal parts, and end on the middle line of the rung above, on the outline, and on the middle line of the rung below. On the outline they
  // lie closer at the ends of the rungs and half way between them, where it bends: in even steps it had corners there
  const rung = round(10 * k), rail = round(14 * k), n = 4 * (rung + rail), top = acos((e - a) / b) / TAU, ring = range(n, (i) => {
    const j = min(i, n - i), q = min(j, n / 2 - j), u = i > n / 2 ? -1 : 1, v = j > n / 4 ? -1 : 1, h = (TAU * q) / n, w = top * cos(h + sin(2 * h) / 4), t = max(0, q - rung) / rail, z = 0.5 * (1 - t) + 0.032 * sin(TAU * t);
    return way([u * wide(w, -e), 0, v * w], [u * wide(z, e) * (q < rung ? sin((PI * q) / 2 / rung) : 1), 0, v * z]);
  });
  const far = (v, w) => (pos[3 * v] - pos[3 * w]) ** 2 + (pos[3 * v + 1] - pos[3 * w + 1]) ** 2 + (pos[3 * v + 2] - pos[3 * w + 2]) ** 2;
  for (let h = 0; h < holes; h++) for (const side of [1, -1]) {
    const id = ring.map((W) => W.map(([x, y, z]) => put(x, side * y, z, h - (holes - 1) / 2)));
    for (let i = 0; i < n; i++) for (let j = 0; j < steps; j++) {
      const c = [id[i][j], id[i][j + 1], id[(i + 1) % n][j + 1], id[(i + 1) % n][j]], [p, q, r, t] = side > 0 ? c : c.reverse();
      if (far(p, r) < far(q, t)) tri.push(p, q, r, p, r, t); else tri.push(p, q, t, q, r, t);
    }
  }
  return { pos, nrm, tri };
}

// ---------------------------------------------------------------------------------------------------------------
// Paper.

// The Möbius shorts (Gourmalin, in Bouvier and George's Dictionnaire des mathématiques, 1979): a loop of paper with no twist in it, and a strip that goes from its lower edge, in front, up through it and
// over to its upper edge, behind. There it arrives with its other side out: so the whole has one side and one edge, and is a Klein bottle with a hole. Nobody can put them on. It is flat paper to the last
// length, bent along straight lines alone. In the loop these are upright and in the strip level, so the loop is flat where the strip is glued on. A bend sets in, and lets go, over the share `ease` of it.
const SHORTS = { deep: 1.25, high: 0.9, wide: 0.48, corner: 0.16, ease: 0.12, steps: 40, across: 16 };
/** Half a turn on a way of length 1, in n steps: [how far on, how far aside, how far turned]. */
function bend(n, ease) {
  const M = 32 * n, turn = (i) => { const t = (i + 0.5) / M, q = min(1, t / ease, (1 - t) / ease); return q * q * (3 - 2 * q); }, all = range(M, turn).reduce((x, y) => x + y), out = [[0, 0, 0]];
  let x = 0, y = 0, a = 0;
  for (let i = 0; i < M; i++) { const w = (PI * turn(i)) / all; x += cos(a + w / 2) / M; y += sin(a + w / 2) / M; a += w; if (i % 32 === 31) out.push([x, y, a]); }
  return out;
}
function shorts() {
  const { deep, high, wide, corner, ease, steps, across } = SHORTS, half = wide + corner, top = high + corner, arc = bend(steps, ease), l = deep / arc.at(-1)[1], pos = [], nrm = [], tri = [], weld = [];
  const put = (p, n, as = weld.length) => { pos.push(...p); nrm.push(...n); return weld.push(as) - 1; };
  const sheet = (rows) => { for (let j = 1; j < rows.length; j++) for (let i = 1; i < rows[j].length; i++) { const [a, b, c, d] = [rows[j - 1][i - 1], rows[j - 1][i], rows[j][i], rows[j][i - 1]]; tri.push(a, b, c, a, c, d); } };
  // the loop from above, from the left end of its flat front to the right and round: [x, y, which way it goes on]. Its bends are twice as long as the strip's
  const flat = (s) => range(across + 1, (i) => [s * half * ((2 * i) / across - 1), -s * deep, s > 0 ? 0 : PI]), end = (s) => arc.slice(1, -1).map(([x, y, a]) => [s * (half + 2 * l * x), s * (2 * l * y - deep), s > 0 ? a : a + PI]);
  const ring = [...flat(1), ...end(1), ...flat(-1), ...end(-1)], behind = across + steps;
  const loop = range(7, (j) => { const row = ring.map(([x, y, a]) => put([x, y, (high * j) / 6], [sin(a), -cos(a), 0])); return [...row, row[0]]; });
  sheet(loop);
  // the strip, seen from the side: [y, z, which way it goes on (0 down, PI up), half its width]. Its corners at the loop are rounded, where it is still flat
  const root = range(8, (i) => { const a = (PI * i) / 16; return [corner * (1 - cos(a)), half - corner * sin(a)]; });
  const line = [
    ...root.map(([z, w]) => [-deep, -z, 0, w]), ...arc.map(([x, y, a]) => [l * y - deep, -corner - l * x, a, wide]), ...range(4, (i) => [0, ((top + corner) * (i + 1)) / 5 - corner, PI, wide]),
    ...arc.map(([x, y, a]) => [l * y, top + l * x, PI - a, wide]), ...root.map(([z, w]) => [deep, high + z, 0, w]).reverse(),
  ];
  // (its last row lies on the loop's own edge with its other side out: points of its own, lit from there)
  sheet(line.map(([y, z, a, w], j) => range(across + 1, (i) => (j ? put([w * (1 - (2 * i) / across), y, z], [0, -cos(a), -sin(a)], j < line.length - 1 ? undefined : loop[6][behind + i]) : loop[0][across - i]))));
  return { pos, nrm, tri, weld };
}
/** Where the strip is glued to the loop. */
const glued = () => { const { deep, high, wide, corner } = SHORTS, x = wide + corner; return [[-deep, 0], [deep, high]].map(([y, z]) => ({ closed: false, points: [[-x, y, z], [0, y, z], [x, y, z]] })); };

// ---------------------------------------------------------------------------------------------------------------
// Concrete, and a stone.

// The tetrapod (Pierre Danel and Paul Anglès d'Auriac, Grenoble, 1950; US patent 2,766,592, fig. 2): the block of the breakwaters, which stands on any three of its legs. They are four blunt cones, by the
// measures of the US Army's Shore Protection Manual (1973, fig. 7-89), where its height is 1: the end of a leg is 0.644 from the middle and 0.302 across, and its root, 0.477 further in, 0.470. Run on until
// they meet, such cones hold 0.280 of the cube of the height, just as the manual has it. At an angle to its axis a cone reaches BASE / (sin + SLOPE cos) from the middle, and the block as far as the farthest
// of the four. But the farthest is taken softly, by exponentials: that rounds the creases between them.
const LEGS = [[0, 0, 1], [sqrt(8) / 3, 0, -1 / 3], [-sqrt(2) / 3, sqrt(2 / 3), -1 / 3], [-sqrt(2) / 3, -sqrt(2 / 3), -1 / 3]];
const END = 0.644, SLOPE = (0.235 - 0.151) / 0.477, BASE = 0.151 + SLOPE * END, EDGE = 0.02, SOFT = 0.016;
function reach(x, y, z) {
  let s = 0;
  for (let j = 0; j < 4; j++) {
    // (a leg has no say behind the middle, and its full say from the place between it and two others on)
    const v = LEGS[j], c = x * v[0] + y * v[1] + z * v[2], h = min(1, 3 * c);
    if (h > 0) s += h * h * (3 - 2 * h) * exp(BASE / (SOFT * (sqrt(max(0, 1 - c * c)) + SLOPE * c)));
  }
  return SOFT * log(s);
}
/** A leg, as far as the planes half way to the others. Its rows, by the number q: 2 over the end, 4 round the edge of that, 6 down the side, 12 over the root. */
function leg(v, i) {
  const w = LEGS[(i + 1) % 4], e = norm(sub(w, mul(v, dot(v, w)))), g = cross(v, e), t0 = END - EDGE, r0 = BASE - SLOPE * t0 - EDGE * sqrt(1 + SLOPE * SLOPE), turn = PI / 2 - atan(SLOPE), t1 = t0 + EDGE * cos(turn);
  const lean = (t) => atan2(BASE - SLOPE * t, t), low = 0.25, from = lean(low);
  return { name: 'leg', u: [0, TAU], v: [0, 24], n: [72, 24], wrapU: true, pole0: true, f: (u, q) => {
    const c = cos(u), s = sin(u), x = c * e[0] + s * g[0], y = c * e[1] + s * g[1], z = c * e[2] + s * g[2];
    let t = END, r = (r0 * q) / 2;                                           // (t along the axis, r away from it)
    if (q > 6) {
      let a = PI;
      if (q < 12) a = lean(t1 + ((low - t1) * (q - 6)) / 6); else {
        for (const p of LEGS) if (p !== v) a = min(a, atan2(4 / 3, x * p[0] + y * p[1] + z * p[2]));
        a = from + ((a - from) * (q - 12)) / 12;
      }
      const C = cos(a), S = sin(a), far = reach(C * v[0] + S * x, C * v[1] + S * y, C * v[2] + S * z);
      t = C * far; r = S * far;
    } else if (q > 2) { const a = (turn * (q - 2)) / 4; t = t0 + EDGE * cos(a); r = r0 + EDGE * sin(a); }
    return [t * v[0] + r * x, t * v[1] + r * y, t * v[2] + r * z];
  } };
}

// Conway's biprism (Peter Schmitt, 1988; made convex by John Conway and Ludwig Danzer): two prisms with three sides, set across each other on one rhombus. Copies of it, none
// of them a mirror image, fill space in layers. The ridges on top of a layer run along one side of the rhombus and those below it along the other, so each layer is turned against the last by the rhombus'
// angle. That is arctan 4/3, no rational part of a turn: so no shift takes the whole into itself. The corners are those of Baake and Frettlöh (SCD patterns have singular diffraction, 2005, (1)), and the
// measures are taken from their picture: sides 5 long, ridges 2 high and 2/5 of the way over.
const A = [5, 0, 0], B = [3, 4, 0], BELT = [[0, 0, 0], A, add(A, B), B].map((p) => sub(p, mul(add(A, B), 0.5)));
function biprism() {
  const [o, a, ab, b] = BELT, up = add(mul(B, 0.4), [0, 0, 2]), low = add(mul(A, 0.4), [0, 0, -2]), c = add(o, up), ac = add(a, up), d = add(o, low), bd = add(b, low);
  return [[o, a, ac, c], [ab, b, c, ac], [b, o, c], [a, ab, ac], [o, b, bd, d], [ab, a, d, bd], [a, o, d], [b, ab, bd]];
}
/** Where the two prisms meet. It runs a little under the rounded edge, and deepest round the two pointed corners: along the sharp edge itself it stood out of the stone there. */
const belt = () => [{ closed: true, points: BELT.flatMap((p, i) => { const cut = i % 2 ? 0.03 : 0.036, x = mix(p, BELT[(i + 3) % 4], cut), y = mix(p, BELT[(i + 1) % 4], cut); return range(5, (k) => mul(mix(mix(x, p, k / 4), mix(p, y, k / 4), k / 4), 0.985)); }) }];

// ---------------------------------------------------------------------------------------------------------------

export const BUILT = {
  saint_gilles: { id: 'saint_gilles', closed: false, sides: 2, charts: vault, cut: vaultCut, front: 1, eye: { az: 5, el: -8 } },
  jacobs_ladder: { id: 'jacobs_ladder', closed: false, ends: true, sides: 2, mesh: ladder, front: 1, eye: { az: 28, el: 25 } },
  mobius_shorts: { id: 'mobius_shorts', closed: false, sides: 1, mesh: () => shorts(), front: 1, eye: { az: 42, el: 25 }, lines: glued },
  tetrapod: { id: 'tetrapod', closed: true, weld: true, sides: 2, charts: () => LEGS.map(leg), front: -1, eye: { az: 60, el: 18 }, seams: NO_SEAMS },
  biprism: { id: 'biprism', closed: true, sides: 2, mesh: () => solidMesh(biprism(), { round: 0.1 }), front: 1, eye: { az: 220, el: 25 }, seams: NO_SEAMS, lines: belt, faces: biprism },
};
