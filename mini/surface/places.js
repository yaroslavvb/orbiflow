// The points and cuts of a surface that the camera can go to. A place has
//   id, kind, order   its number, and what it is, such as a cone of order three. Only a cone and a corner have an order
//   label, color      for the controls
//   frame, point      where a view of it stands, and the point itself, in the cell
//   copies            () => that point and its images round about, the nearest to the cell first
//   generator         the number of the one that keeps it, or -1
import { copiesOf, homeOf } from '../fold.js';
import { I3, ORIGIN, TIP, apply, flip, mul, placeOf } from '../math.js';
import { keeps } from '../motions.js';
import { numbered, placeName } from '../names.js';
import { COLORS } from '../palette.js';

const signs = { corner: '∗', mirror: '∗', cross: '×', port: 'o', free: 'o', funnel: 'f' };
// A cone has a letter of its own, and like a corner an order.
const labelOf = ({ kind, number, order = '' }) =>
  (signs[kind] ?? 'PQRSTUVWXYZ'[number % 11]) + (order === Infinity ? '∞' : order);
const subscript = (n) => String(n).replace(/\d/g, (digit) => '₀₁₂₃₄₅₆₇₈₉'[digit]);

export function placesOf(scene) {
  const { G, sig, center, generators, reach, inradius } = scene;
  // A handle is one place, though it has a jet on each side. A torus is bare, and keeps its point.
  const places = scene.features
    .filter((f) => !['round', 'free', 'end'].includes(f.kind) || sig === 'o')
    .map((f, id) => {
      const { kind, order, number, home } = f;
      // The ideal point of a cusp can lie outside the cell while its frame stands inside. To fold the
      // frame once more would round it, and move a far point.
      const at = apply(home, order === Infinity ? TIP : ORIGIN);
      const point = apply(homeOf(scene, I3, at), at);
      // Only a cone and a corner have an order. See one from inside the cell. Flipping the heading
      // rather than the normal keeps a cusp on the right of its horocycle. A strip stays level.
      const seen = order ? mul(home, flip(G.hand(home), 1)) : f.frame;
      const frame = scene.figure ? G.slide(placeOf(f.frame)[0]) : seen;
      const generator = generators.findLastIndex(
        (g) => !(order && g.what.type === 'mirror') && keeps(g, { kind, point }),
      );
      // Its copies in and around the cell. In a large one they take a while, so wait until somebody asks.
      const limit = 7 * Math.max(reach, inradius);
      let around;
      const copies = () =>
        (around ??= copiesOf(scene, point, (p) => G.dist(p, center), limit).map(({ p }) => p));
      const color = COLORS[number % COLORS.length];
      return { id, kind, order, label: labelOf(f), color, frame, point, copies, generator };
    });
  const told = numbered(places, 'label', (p, i) => ({ ...p, label: p.label + subscript(i + 1) }));
  return told.map((place) => ({ ...place, name: placeName(place) }));
}
