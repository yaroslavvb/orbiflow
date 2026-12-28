// The points and cuts of a surface that the camera can go to.
import { copiesOf } from '../fold.js';
import { ORIGIN, TIP, apply, dot, flip, mul, placeOf } from '../math.js';
import { keeps } from '../motions.js';
import { numbered } from '../names.js';
import { COLORS } from '../palette.js';

// Fold a point into the cell. The ideal point of a cusp can lie outside while its frame
// stands inside. To fold the frame once more would round it, and move a far point.
function inside(point, walls) {
  for (let i = 0; i < 96; i++) {
    const wall = walls.find((w) => dot(w.normal, point) > 1e-6);
    if (!wall) break;
    point = apply(wall.inward, point);
  }
  return point;
}

const symbols = { mirror: '∗', cross: '×', port: 'o⁻', round: 'o⁺', funnel: 'f', halfFunnel: '|' };
const orderText = (n) => (n === Infinity ? '∞' : n);
const subscript = (n) => String(n).replace(/\d/g, (digit) => '₀₁₂₃₄₅₆₇₈₉'[digit]);

// Corners are k0, k1, … along one mirror after another, cones and cusps f0, f1, … and
// cuts c1, c2, … whose two ends share a number.
export function placesOf(scene) {
  const { G, sig, generators } = scene;
  // The two ports of a torus are the same marked point seen from
  // opposite sides. The fluid still has only one source there.
  const features =
    sig === 'o'
      ? ['port', 'round'].map((kind, number) => ({ ...scene.features[0], kind, number }))
      : scene.features;
  let corners = 0;
  let cuts = 0;
  function idAndLabel({ kind, number, order }) {
    if (kind === 'corner') return ['k' + corners++, '∗' + orderText(order)];
    if (kind === 'cone') return ['f' + number, 'PQRSTUVWXYZ'[number % 11] + orderText(order)];
    const end = { port: '-', round: '+' }[kind] ?? (sig === 'ff' ? '-+'[number] : '');
    if (end !== '+') cuts++;
    return ['c' + cuts + end, symbols[kind]];
  }
  const places = features
    .filter((f) => !['free', 'end'].includes(f.kind))
    .map((f) => {
      const { kind, order, number, home } = f;
      const [id, label] = idAndLabel(f);
      const point = inside(apply(home, order === Infinity ? TIP : ORIGIN), scene.walls);
      // Only a cone and a corner have an order. See one from inside the cell. Flipping the heading
      // rather than the normal keeps a cusp on the right of its horocycle. A strip stays level.
      const seen = order ? mul(home, flip(G.hand(home), 1)) : f.frame;
      const frame = scene.figure ? G.slide(placeOf(f.frame)[0]) : seen;
      const generator = generators.findLastIndex(
        (g) => !(order && g.what.type === 'mirror') && keeps(g, { kind, point }),
      );
      return { id, kind, order, label, color: COLORS[number % COLORS.length], frame, point, generator };
    });
  return numbered(places, 'label', (place, i) => ({
    ...place,
    label: place.label.replace(/[⁺⁻]?$/, subscript(i + 1) + '$&'),
  }));
}

// All cones and corners in and around the cell, each with its place. In a large cell that takes a while, so do it
// when somebody asks.
export function centersOf(cell, places) {
  const { G, center, reach } = cell;
  const close = (p) => G.dist(p, center) < 5 * reach;
  const copies = (place) => copiesOf(cell, place.point, close).map(({ p }) => ({ p, place }));
  let all;
  return () => (all ??= places.filter((p) => p.order < Infinity).flatMap(copies));
}
