// "168 copies of 237 make up Klein's surface", says the information card of 237: each such line of src/surface-views.js (COVERS) that rests on a regular map, or on a sphere less the points where a surface has
// its ends, is held here to what the map's own symmetries give (tools/lib/quotients.mjs). That the Euler numbers divide is not enough: 2225 and 445 have the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, quotientsOf } from '../tools/lib/quotients.mjs';
import { copiesIn, lines, surfaceKey } from '../src/surface-views.js';
import { parseSignature } from '../src/signature.js';

/** Which map each drawing is, by its corners, sides and faces. */
const IS = {
  lawson: 'lawson', eightfold_way: 'klein', klein_tetra: 'klein', klein_snub: 'klein', dyck_octahedra: 'dyck', gordan_tunnels: 'bring', dodecadodeca: 'bring', great_dodecahedron: 'great', stellated_dodeca: 'great',
  clebsch: 'stott', boole_stott: 'stott', octahemioctahedron: 'octahemi', schwarz_p: 'cell', schwarz_d: 'cell', gyroid: 'cell', mucube: 'cell',
  trinoid: 'noid_3', noid_4: 'noid_4', noid_5: 'noid_5', noid_6: 'noid_6', ideal_tetrahedron: 'tetrahedron', tetranoid: 'tetrahedron', monkey_pants: 'tetrahedron', ideal_octahedron: 'octahedron', ideal_icosahedron: 'icosahedron',
};
/** Schwarz's D is his film on four edges of a tetrahedron, turned over about each of them again and again (1865): it stands over that film by how it is made. Those half-turns alone do not give all the shifts of
    the cell, so it is not among what the cell stands over. */
const AS_MADE = new Set(['*3333 schwarz_d']);
/** A funnel is a cusp to the group, and half a funnel, in a mirror, half a cusp. */
const cusped = (typed) => (typed === '*|*|*' ? '*iii' : typed.replaceAll('f', 'i'));
const keyOf = (typed) => surfaceKey(parseSignature(typed === '1' ? '' : typed));

test('the counting itself: the P surface has 131 kinds of symmetry, and the cube\'s group 33', () => {
  const cell = quotientsOf(MAPS.cell()), octahemi = quotientsOf(MAPS.octahemi());
  assert.deepEqual([cell.length, octahemi.length], [131, 33]);
  assert.ok(cell.some((q) => q.sig === 'ooo' && q.n === 1) && octahemi.some((q) => q.sig === 'o' && q.n === 1));
  // Klein's surface: 168 turns, and the largest quotients are the triangle itself and its double
  const klein = quotientsOf(MAPS.klein()).sort((a, b) => b.n - a.n);
  assert.deepEqual(klein.slice(0, 2).map((q) => [keyOf(q.sig), q.n]), [[keyOf('*237'), 336], [keyOf('237'), 168]]);
});

test('every cover that is a regular map, or a sphere less a few points, stands over the surface that it is listed under, and of so many copies', () => {
  const made = new Map();
  let held = 0;
  for (const { typed, id, base } of lines()) {
    if (!base || !IS[id] || AS_MADE.has(`${typed} ${id}`)) continue;
    const name = IS[id];
    if (!made.has(name)) made.set(name, new Set(quotientsOf(MAPS[name]()).map((q) => `${keyOf(q.sig)} ${q.n}`)));
    const all = made.get(name), key = keyOf(cusped(typed)), n = copiesIn(base, parseSignature(typed));
    // (a piece of what has no end is no number of copies)
    assert.ok(n === null ? [...all].some((q) => q.startsWith(key + ' ')) : all.has(`${key} ${n}`), `${n ?? 'no end of'} copies of ${typed} are to make up ${id}`);
    held++;
  }
  assert.ok(held > 70, `${held} lines`);
  assert.equal(made.size, new Set(Object.values(IS)).size, 'every map is asked');
});
