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

/**
 * The drawings of each surface, by its handles (o), rims (*) and cross-caps (x), in the order the board shows them.
 * Not here: *, ** and *x. The page's own figure of each already is its familiar drawing (a dome, a cylinder, a Möbius
 * band: round-plate.js, tube.js), and a second one beside it would be the same thing twice. (surface-shapes.js has a
 * disc, an annulus and a Möbius band all the same: the mesh's counting is tried on them.)
 */
const DRAWINGS = {
  'o0*0x1': ['boy', 'roman', 'crosscap'],      // x, the projective plane
  'o0*0x2': ['bottle', 'fig8'],                 // xx, the Klein bottle
  'o1*0x0': ['torus', 'knotted', 'clifford'],   // o, the torus
  'o0*1x1': ['sudanese'],                       // *x, the Möbius band
  'o2*0x0': ['theta2'],                         // oo, genus-2 surface (Bolza)
  'o3*0x0': ['triple3', 'tetra3'],              // ooo, genus-3 surface (Klein quartic)
  'o4*0x0': ['great_dodecahedron', 'prism4'],   // oooo, genus-4 surface (Bring's curve)
  'o7*0x0': ['octa7'],                          // ooooooo, genus-7 surface (Fricke–Macbeath)
  'o1*2x0': ['strange'],                        // o**: "the following strange surface", The Symmetries of Things, p. 104
  'o0*2x1': ['eight'],                          // **x: "this strange-looking surface", p. 106
};

/**
 * Drawings tied to specific orbifolds with cone points, mirror corners, or cusps, keyed by `orbifoldKey(sig)`.
 * Each shape's own topological mesh key (for `listed()` / `kindOf` verification) is given in `SHAPE_TOPOLOGY`.
 */
const ORBIFOLD_DRAWINGS = {
  'o1*x0:i,i,i': ['costa'],                    // o∞∞∞, Costa's minimal surface
  'o1*x0:i': ['torus_cusp'],                    // o∞, once-punctured torus
  'o1*x0:i,i': ['torus_2cusp'],                 // o∞∞, twice-punctured torus
  'o0*x0:i,i,i': ['trinoid'],                   // ∞∞∞, thrice-punctured sphere
  'o0*x0:2,3,i': ['pseudosphere'],              // 23∞, modular orbifold
  'o0*x0:2,2,2,i': ['pillow_horn'],             // 222∞, once-punctured pillow
  'o0*2,3,5x0:': ['icosahedron', 'dodecahedron'], // ∗532, icosahedral mirrors
  'o0*x0:2,3,5': ['icosahedron', 'dodecahedron'], // 532, icosahedral rotations
  'o0*2,3,4x0:': ['cube', 'octahedron'],          // ∗432, octahedral mirrors
  'o0*x0:2,3,4': ['cube', 'octahedron'],          // 432, octahedral rotations
  'o0*2,3,3x0:': ['tetrahedron', 'trunc_tetra'],  // ∗332, tetrahedral mirrors
  'o0*x0:2,3,3': ['tetrahedron', 'trunc_tetra'],  // 332, tetrahedral rotations
};

const SHAPE_TOPOLOGY = {
  costa: 'o1*3x0',
  torus_cusp: 'o1*1x0',
  torus_2cusp: 'o1*2x0',
  trinoid: 'o0*3x0',
  pseudosphere: 'o0*1x0',
  pillow_horn: 'o0*1x0',
  icosahedron: 'o0*0x0',
  dodecahedron: 'o0*0x0',
  cube: 'o0*0x0',
  octahedron: 'o0*0x0',
  tetrahedron: 'o0*0x0',
  trunc_tetra: 'o0*0x0',
};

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

/**
 * The other drawings of the surface or orbifold of this signature: [{ id, name }], none where the page knows none.
 */
export function drawingsOf(sig) {
  const s = surfaceOf(sig);
  if (!s) return [];
  const ids = s.bare ? (DRAWINGS[s.key] || []) : (ORBIFOLD_DRAWINGS[orbifoldKey(sig)] || []);
  return ids.filter((id) => SHAPES[id]).map((id) => ({ id, name: DRAWING_NAMES[id] || id }));
}

/** Every drawing that is listed, with the topological surface key of its mesh: [{ id, key }]. (The test.) */
export function listed() {
  const seen = new Set(), out = [];
  for (const [key, ids] of Object.entries(DRAWINGS)) {
    for (const id of ids) if (!seen.has(id)) { seen.add(id); out.push({ id, key }); }
  }
  for (const ids of Object.values(ORBIFOLD_DRAWINGS)) {
    for (const id of ids) if (!seen.has(id)) { seen.add(id); out.push({ id, key: SHAPE_TOPOLOGY[id] || '' }); }
  }
  return out;
}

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
