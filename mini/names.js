// The camera's destinations and the solver's chips share their names. Match
// motions and places by incidence, never by their position in a menu.
import { ORIGIN, apply, dot, flip, mul, near } from './math.js';
import { COLORS } from './palette.js';

const titles = {
  mirror: 'Mirror',
  turn: 'Turn',
  roto: 'Glide',
  glide: 'Glide',
  slide: 'Slide',
  limit: 'Horocycle',
};
// What it is, in the words of the full viewer. A turn also has its order.
const kinds = {
  mirror: 'mirror',
  turn: '-fold rotation',
  roto: '-fold rotoreflection',
  glide: 'glide reflection',
  slide: 'translation',
  limit: 'rotation about a cusp',
};
const symbols = { mirror: '∗', cross: '×', port: 'o⁻', round: 'o⁺', funnel: 'f', halfFunnel: '|' };
const orderText = (n) => (n === Infinity ? '∞' : n);
const subscript = (n) => String(n).replace(/\d/g, (digit) => '₀₁₂₃₄₅₆₇₈₉'[digit]);

// Tell apart the items which share a label, by their place among them.
export function numbered(items, label, rename) {
  return items.map((item) => {
    const same = items.filter((x) => x[label] === item[label]);
    return same.length > 1 ? rename(item, same.indexOf(item)) : item;
  });
}

// The point a frame stands at, or the ideal point of its horocycle.
export const pointOf = (frame, order) => apply(frame, order === Infinity ? [0, -1, 1] : ORIGIN);

// Fold a point into the cell. The ideal point of a cusp can lie outside while
// its frame stands inside.
function inside(point, walls) {
  for (let i = 0; i < 96; i++) {
    const wall = walls.find((w) => dot(w.normal, point) > 1e-6);
    if (!wall) break;
    point = apply(wall.matrix, point);
  }
  return point;
}

// A motion keeps a place that it fixes, or one on its axis. An axis is named
// only by the kinds of place that belong to one.
const hosts = {
  mirror: ['corner', 'mirror'],
  roto: ['cross'],
  glide: ['cross'],
  slide: ['port', 'round', 'funnel'],
};
export const fixes = ({ matrix }, point) => near(apply(matrix, point), point);
function keeps(motion, { kind, point }) {
  const { type, axis } = motion.what;
  if (hosts[type] && !hosts[type].includes(kind)) return false;
  // Ask a mirror itself. Its axis loses precision when it is far away.
  return axis && type !== 'mirror' ? Math.abs(dot(axis, point)) < 1e-5 : fixes(motion, point);
}

// Name the points and cuts a camera can go to: corners k0, k1, …, cones and
// cusps f0, f1, … and cuts c1, c2, … whose two ends share a number.
export function placesOf({ G, sig, features, generators, walls }) {
  // The two ports of a torus are the same marked point seen from
  // opposite sides. The fluid still has only one source there.
  if (sig === 'o') features = ['port', 'round'].map((kind, fi) => ({ ...features[0], kind, fi }));
  let corners = 0,
    cuts = 0;
  function mark({ kind, fi, sub, order }) {
    if (kind === 'corner') return ['k' + (sub ?? corners++), '∗' + orderText(order)];
    if (kind === 'cone') return ['f' + fi, 'PQRSTUVWXYZ'[fi % 11] + orderText(order)];
    const end = { port: '-', round: '+' }[kind] ?? (sig === 'ff' ? '-+'[fi] : '');
    if (end !== '+') cuts++;
    return ['c' + cuts + end, symbols[kind]];
  }
  const places = features
    .filter((f) => f.kind !== 'free')
    .map((f) => {
      const { kind, order, fi, home } = f,
        [id, label] = mark(f);
      const point = inside(pointOf(home, order), walls);
      // See a cone or corner from the home tile. Flipping the heading rather
      // than the normal keeps a cusp on the right of its horocycle.
      const isPoint = kind === 'cone' || kind === 'corner',
        frame = isPoint ? mul(home, flip(G.hand(home), 1)) : f.frame;
      const generator = [...generators.keys()].findLast(
        (i) => !(isPoint && generators[i].what.type === 'mirror') && keeps(generators[i], { kind, point }),
      );
      return { id, kind, order, label, color: COLORS[fi % COLORS.length], frame, point, generator };
    });
  return numbered(places, 'label', (place, i) => ({
    ...place,
    label: place.label.replace(/[⁺⁻]?$/, subscript(i + 1) + '$&'),
  }));
}

// A name is a run of colored words and an icon in the same colors.
const named = (parts, icon) => ({ label: parts.map((p) => p.text).join(''), parts, icon });
const word = ({ label, color }) => ({ text: label, color });
const shapes = { corner: 'corner', cone: 'mark', cross: 'glide', mirror: 'mirror' };
export function placeName(place) {
  const { kind, order, color } = place;
  const shape = order === Infinity ? 'ideal' : (shapes[kind] ?? 'slide');
  return named([word(place)], { shape, order, colors: [color] });
}
export const motionName = (type) => named([{ text: titles[type] }], { shape: type, colors: [] });
export const motionTitle = ({ type, center, order }) => (center ? order : '') + kinds[type];

// Name the motions of any generating set after the places they keep.
export function namesOf({ places }, generators) {
  const corners = places.filter((p) => p.kind === 'corner');
  function nameOf(generator) {
    const { type } = generator.what;
    let hits = places.filter((p) => keeps(generator, p));
    if (!hits.length) return motionName(type);
    const [place] = hits;
    // Only a slide can keep a port, whose sign is no part of its name.
    if (type !== 'mirror') return placeName({ ...place, label: place.label.replace(/[⁺⁻]/, '') });
    // A mirror runs between two corners. A paired side can split it between
    // their labels. In a two-corner chain both arcs have the same endpoints.
    if (hits.length === 1 && place.kind === 'corner')
      hits = corners.length === 2 ? corners : [{ ...place, label: '∗' }];
    const [a, b] = hits;
    const icon = { shape: type, colors: hits.slice(0, 2).map((p) => p.color) };
    return named(b ? [word(a), { text: '–' }, word(b)] : [word(a)], icon);
  }
  // Two independent translations, for instance, need distinct names even
  // when neither is on a labeled geodesic. Prime a place, count a word.
  return numbered(generators.map(nameOf), 'label', ({ label, parts, icon }, i) =>
    named(icon.colors.length ? [...parts, { text: '′'.repeat(i) }] : [{ text: label + ' ' + (i + 1) }], icon),
  );
}
