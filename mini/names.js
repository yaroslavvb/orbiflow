// What surfaces, places and motions are called. The camera's destinations and the chips
// of Time + Color share their names. Match motions and places by incidence, never by
// their position in a menu.
import { keeps } from './motions.js';

// A symbol as it is set. The field reads it back.
const signs = { '*': '∗', x: '×', i: '∞', '.': ',', _: '|' };
export const typeset = (sig) =>
  sig
    .replace(/^o$/, '○')
    .replace(/\.$/, '•')
    .replace(/(?<![\di])\.(\d+)/g, '($1)')
    .replace(/[*xi._]/g, (letter) => signs[letter]);

// One word for each kind of motion, that of the full app, wherever a motion is named.
const kinds = {
  mirror: 'mirror',
  turn: 'rotation',
  roto: 'rotoreflection',
  glide: 'glide reflection',
  slide: 'translation',
  limit: 'rotation about a cusp',
};

// Tell apart the items that have the same label, or the same id, by their order.
export function numbered(items, key, rename) {
  return items.map((item) => {
    const same = items.filter((x) => x[key] === item[key]);
    return same.length > 1 ? rename(item, same.indexOf(item)) : item;
  });
}

// A name is a run of colored words and an icon in the same colors.
const named = (parts, icon) => ({ label: parts.map((p) => p.text).join(''), parts, icon });
const word = ({ label, color }) => ({ text: label, color });
const shapes = { corner: 'mark', cone: 'mark', cross: 'glide', mirror: 'mirror' };
export function placeName(place) {
  const { kind, order, color } = place;
  const shape = order === Infinity ? 'ideal' : (shapes[kind] ?? 'slide');
  return named([word(place)], { shape, order, colors: [color] });
}
const capital = (text) => text[0].toUpperCase() + text.slice(1);
export const motionName = (type) => named([{ text: capital(kinds[type]) }], { shape: type, colors: [] });
// What a motion is. That of a turn starts with its order.
export const motionTitle = ({ type, center, order }) =>
  type === 'roto' && order === 2 ? 'point reflection' : (center ? order + '-fold ' : '') + kinds[type];

// Name the motions of any generating set after the places they keep.
export function namesOf({ places, rims }, generators) {
  const [corners, mirrors] = ['corner', 'mirror'].map((kind) => places.filter((p) => p.kind === kind));
  function nameOf(generator) {
    const { type } = generator.what;
    let hits = places.filter((p) => keeps(generator, p));
    // A mirror without a place is another side of the only one, as in *ii.
    if (!hits.length && type === 'mirror' && mirrors.length === 1) hits = mirrors;
    if (!hits.length) return motionName(type);
    const [place] = hits;
    // The two ports of a handle keep one slide, so leave their sign out of its name.
    if (type !== 'mirror') return placeName({ ...place, label: place.label.replace(/[⁺⁻]/, '') });
    // A mirror is named after the corners at its ends. The cell can cut it short, and
    // then only one is found. If there are just two the other is known. Else it is ∗, as for one that
    // runs to the rim of a strip.
    if (hits.length === 1 && place.kind === 'corner')
      hits = corners.length === 2 && !rims ? corners : [{ ...place, label: '∗' }];
    const [a, b] = hits;
    const icon = { shape: type, colors: hits.slice(0, 2).map((p) => p.color) };
    return named(b ? [word(a), { text: '–' }, word(b)] : [word(a)], icon);
  }
  // Two independent translations, for instance, need distinct names even
  // when neither is on a labeled geodesic. Prime a place, count a word.
  return numbered(generators.map(nameOf), 'label', ({ label, parts, icon }, i) => {
    if (icon.colors.length) return named([...parts, { text: '′'.repeat(i) }], icon);
    const number = ' ' + (i + 1);
    return { ...named([{ text: label + number }], icon), number };
  });
}
