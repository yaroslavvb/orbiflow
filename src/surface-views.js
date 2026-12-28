// surface-views.js: which other drawings of a surface the page knows (pure: no page, no GL).
//
// The Surface pane draws every surface in one manner: a sphere with handles, cross-caps and mirrors on it. Some
// surfaces have a famous drawing of their own. His ask, Sat 12 Dec 2026, 21:33: "I want to have a button in the surface
// view which ... if it's a famous surface ... tries to give me a choice among other known representations", and Sun
// 13 Dec, 08:44: "additional surface views and then keep filling them out."
//
// To fill out: write the drawing's charts (surface-shapes.js), list it here under the surface it is a drawing of, and
// name it. test/surface-views.test.js counts every drawing's handles, cross-caps and rims on its mesh and holds it to
// the line it is listed on: a drawing cannot be listed under a surface it is not.

import { SHAPES } from './surface-shapes.js';
import { parseSignature } from './signature.js';

/**
 * The drawings of each surface, in the order the board shows them. A surface is written as one types it; however it is typed on the page, its drawings are found (surfaceKey).
 * Each is a model of the surface itself: it has as many handles, cross-caps and rims, where a mirror is a rim, and so is a cusp and a funnel, each cut off. (Cone points and
 * corners are not marked on a drawing: QUEUE.md, item 30.)
 * Not here: * and **. The page's own figure of each already is its familiar drawing, a dome and a cylinder (round-plate.js, tube.js).
 */
const MODELS = {
  x: ['boy', 'roman', 'crosscap'],
  xx: ['bottle', 'fig8'],
  o: ['torus', 'knotted', 'clifford'],
  '*x': ['sudanese'],
  oo: ['theta2'],
  ooo: ['triple3', 'tetra3'],
  oooo: ['great_dodecahedron', 'prism4'],
  ooooooo: ['octa7'],
  'o**': ['strange'],                          // "the following strange surface", The Symmetries of Things, p. 104
  '**x': ['eight'],                            // "this strange-looking surface", p. 106
  oiii: ['costa'],
  oi: ['torus_cusp'],
  oii: ['torus_2cusp'],
  iii: ['trinoid'],
  '23i': ['pseudosphere'],
  '222i': ['pillow_horn'],
};
/**
 * The covers that stand for a surface in the books: a solid, or a map on a surface with handles, whose own symmetries are the ones that the signature names. So many copies
 * of the surface make it up: 120 of ∗532 the icosahedron.
 */
const COVERS = {
  '*532': ['icosahedron', 'dodecahedron'],
  532: ['icosahedron', 'dodecahedron'],
  '*432': ['cube', 'octahedron'],
  432: ['cube', 'octahedron'],
  '*332': ['tetrahedron', 'trunc_tetra'],
  332: ['tetrahedron', 'trunc_tetra'],
};
/** What a drawing that an old link names is called now, or the one that took its place. */
export const RENAMED = {};

/** What each drawing is called. */
export const DRAWING_NAMES = {
  boy: 'Boy’s surface',
  roman: 'Roman surface',
  crosscap: 'Cross-cap',
  bottle: 'Klein bottle',
  fig8: 'Figure-8 bottle',
  torus: 'Torus',
  knotted: 'Knotted torus',
  clifford: 'Clifford torus',
  sudanese: 'Sudanese band',
  theta2: 'Theta pretzel',
  triple3: 'Triple torus',
  tetra3: 'Tetrahedral torus',
  great_dodecahedron: 'Great dodecahedron',
  prism4: 'Prism torus',
  octa7: 'Octahedral torus',
  costa: 'Costa’s minimal surface',
  torus_cusp: 'Punctured torus',
  torus_2cusp: 'Twice-punctured torus',
  trinoid: 'Three-ended surface',
  pseudosphere: 'Pseudosphere',
  pillow_horn: 'Pillow horn',
  icosahedron: 'Icosahedron',
  dodecahedron: 'Dodecahedron',
  cube: 'Cube',
  octahedron: 'Octahedron',
  tetrahedron: 'Tetrahedron',
  trunc_tetra: 'Truncated tetrahedron',
  strange: 'The strange surface',
  eight: 'Figure-eight hole',
};

/**
 * The surface that a signature's features lie on: { handles, cross, rims, bare, key }. sig: what model.js sigOf or
 * signature.js parseSignature gives. A handle beside a cross-cap is two cross-caps more (the classification's own
 * rule), so every surface has one key. bare: nothing lies on it, no cone point, no corner, no open end. null: no
 * surface at all (a bad orbifold).
 */
export function surfaceOf(sig) {
  if (!sig || sig.bad || sig.kind === 'B') return null;
  const mirrors = sig.mirrors || [], rims = mirrors.length;
  let handles = sig.handles || 0, cross = sig.cross || 0;
  if (cross > 0) { cross += 2 * handles; handles = 0; }
  const bare = !(sig.orders && sig.orders.length) && mirrors.every((c) => !c || !c.length) && !sig.funnels && !sig.halfFunnels && !sig.frieze && !sig.rosette;
  return { handles, cross, rims, bare, key: `o${handles}*${rims}x${cross}` };
}

const ordersKey = (orders) => orders.map((x) => (x === Infinity ? 'i' : x)).join(',');
/** Canonical orbifold key including cone points, mirror corners, and cusps (used to match feature-specific 3D shapes). */
export function orbifoldKey(sig) {
  if (!sig || sig.bad || sig.kind === 'B' || sig.funnels || sig.halfFunnels || sig.frieze || sig.rosette) return '';
  const mirrors = sig.mirrors || [];
  const orders = (sig.orders || []).slice().sort((a, b) => a - b);
  const canonMirror = (m) => {
    if (!m || !m.length) return '';
    const forms = [];
    for (const seq of [m, m.slice().reverse()]) {
      for (let i = 0; i < seq.length; i++) forms.push(ordersKey(seq.slice(i).concat(seq.slice(0, i))));
    }
    forms.sort();
    return forms[0];
  };
  const { handles, cross } = surfaceOf(sig), mKey = mirrors.map(canonMirror).sort().join('|');
  return `o${handles}*${mKey}x${cross}:${ordersKey(orders)}`;
}

/** By which a surface has its drawings: its handles, rims and cross-caps, and where anything lies on it that too. */
export const surfaceKey = (sig) => { const s = surfaceOf(sig); return !s ? '' : s.bare ? s.key : orbifoldKey(sig); };
let found = null;
/** The lists above by that key: { key -> [ids] }. */
function byKey() {
  if (found) return found;
  found = new Map();
  for (const list of [MODELS, COVERS]) for (const [typed, ids] of Object.entries(list)) { const k = surfaceKey(parseSignature(typed)); found.set(k, [...(found.get(k) || []), ...ids]); }
  return found;
}

/**
 * The other drawings of the surface or orbifold of this signature: [{ id, name }], none where the page knows none.
 */
export function drawingsOf(sig) {
  const key = surfaceKey(sig);
  return !key ? [] : (byKey().get(key) || []).filter((id) => SHAPES[id]).map((id) => ({ id, name: DRAWING_NAMES[id] || id }));
}

/** Every drawing that is listed, once, with the first surface that it is listed under, and whether as a cover of it: [{ id, typed, cover }]. (The tests, and the builder of the cards.) */
export function listed() {
  const seen = new Set(), out = [];
  for (const [list, cover] of [[MODELS, false], [COVERS, true]]) for (const [typed, ids] of Object.entries(list)) for (const id of ids) if (!seen.has(id)) { seen.add(id); out.push({ id, typed, cover }); }
  return out;
}
/** Every line of the two lists: [{ typed, id, cover }]. (The tests.) */
export const lines = () => [[MODELS, false], [COVERS, true]].flatMap(([list, cover]) => Object.entries(list).flatMap(([typed, ids]) => ids.map((id) => ({ typed, id, cover }))));

const count = (n, one, many) => (n === 1 ? `a ${one}` : `${['no', 'one', 'two', 'three', 'four', 'five', 'six'][n] || n} ${many}`);
/** What the page's own figure of this surface is: "Sphere with a handle and two mirrors". */
export function figureName(sig) {
  const s = surfaceOf(sig);
  if (!s) return 'The figure';
  const parts = [];
  if (s.handles) parts.push(count(s.handles, 'handle', 'handles'));
  if (s.cross) parts.push(count(s.cross, 'cross-cap', 'cross-caps'));
  if (s.rims) parts.push(count(s.rims, 'mirror', 'mirrors'));
  if (!parts.length) return 'Sphere';
  return 'Sphere with ' + (parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0]);
}
