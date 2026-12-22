// fan.js — a polygon's triangulation in rings about its middle: the mesh of a sheet that is a ball, or a domed plate,
// before it is cut.
//
// The first leg of Unfold stands the folded sheet on the page's own ball: each leaf of it, a polygon with straight
// sides, on half the ball, its middle at the pole and its sides along the ball's rim (unfold-figure.js, placeOnFigure). The
// Folding's own triangulations crowd toward the sides, where the puffed sheet is steep, and were made for a sheet
// that is nearly flat: on the ball their middle triangles were half its radius long, so its outline was a polygon
// and its light uneven (his note of Fri 11 Dec 2026, 20:35, on 532: "When I spin the sphere, I see the unevenness, so
// I need a better rendering of the sphere there"). A ring of the fan is a circle of the ball, and the rings are as
// far from one another as their points are.
//
//   fanOf(V, N, parts, c, even) -> { P, tri, rim }
//     V      the polygon's corners in order, points of the plane or of space
//     N      the rings. Ring j has `parts` times j steps along each side, so the polygon has k parts N² triangles
//     parts  1, or 2 for a triangle, whose sides are each a third of the way round the ball
//     c      the middle (the mean of the corners, if none is given: the middle the first leg takes)
//     even   the rings and the steps evenly spaced: for a copy of the sheet that has only to lie on its globe
//     P      the points, the middle first;  tri  [[a, b, c], …]
//     rim    for each point, 1 on the polygon's sides
//   ringsFor(k) -> { density, parts }   for a polygon of k corners
//   along(x)                            the share of a side at the share x of its steps, for lines that run along it

/** How much the rings crowd toward the sides, where the folded sheet's profile is a square root (1: not at all). */
const CROWD = 1.5;
/** The share of a side's steps that are even; the rest crowd toward its corners, where the ball has its spikes. */
const EVEN = 0.35;

/**
 * The rings a leaf of k corners takes. The page's ball is 460 device pixels from its middle to its rim on his iPad.
 * With these no edge of the sheet is longer there than a seventh of the ball's radius, or a sixth for a leaf of more
 * corners, and the flat triangles of its outline lie under the ball by a quarter of a hundredth of the radius, a pixel
 * of that screen (test/unfold-ball.test.js).
 */
export const ringsFor = (k) => (k <= 3 ? { density: 28, parts: 2 } : { density: k === 4 ? 36 : k === 5 ? 32 : 28, parts: 1 });

// (the same from either end of the side: two polygons that share it have the same points on it)
export const along = (x) => EVEN * x + (1 - EVEN) * (1 - Math.cos(Math.PI * x)) / 2;

/** The number of the point m steps along side i of ring j of a k-sided polygon's rings: the middle is 0, and ring j has j steps along each side. */
export const ringPoint = (k) => (j, i, m) => (j === 0 ? 0 : 1 + (k * j * (j - 1)) / 2 + ((i * j + m) % (k * j)));
/** The triangles of N such rings: [[a, b, c], …]. */
export function ringTriangles(k, N) {
  const id = ringPoint(k), tri = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < k; i++) for (let m = 0; m <= j; m++) {
    tri.push([id(j, i, m), id(j + 1, i, m), id(j + 1, i, m + 1)]);
    if (m < j) tri.push([id(j, i, m), id(j + 1, i, m + 1), id(j, i, m + 1)]);
  }
  return tri;
}

export function fanOf(V, N, parts = 1, c = null, even = false) {
  const n = V.length, k = n * parts, P = [], rim = [];
  if (!c) c = V[0].map((_, d) => V.reduce((sum, v) => sum + v[d], 0) / n);
  const out = even ? (j) => j / N : (j) => 1 - Math.pow(1 - j / N, CROWD), pace = even ? (x) => x : along;
  P.push(c.slice()); rim.push(0);
  for (let j = 1; j <= N; j++) for (let i = 0; i < k; i++) for (let m = 0; m < j; m++) {
    const side = Math.floor(i / parts), s = pace((i - side * parts + m / j) / parts), a = V[side], b = V[(side + 1) % n], r = out(j);
    // (a point of the side itself to the last digit)
    P.push(a.map((x, d) => { const q = x + s * (b[d] - x); return j === N ? q : c[d] + r * (q - c[d]); })); rim.push(j === N ? 1 : 0);
  }
  return { P, tri: ringTriangles(k, N), rim };
}
