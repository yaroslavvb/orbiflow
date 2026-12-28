// What the viewer says of every surface of the catalog, and of some that only somebody who
// types will see, a line each in catalog.txt. A change of the geometry, of a group or of
// a name shows up there as a difference that one can read. Where it is meant, write the
// list again:
//   WRITE=1 node --test test/catalog.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { catalog } from '../catalog.js';
import { I3, azimuth, matDiff, placeOf } from '../math.js';
import { motionTitle, namesOf } from '../names.js';
import { surface } from '../surface.js';
import { letterName } from '../words.js';
import { along } from './kit.js';

// Funnels alone, high orders, cells that reach far, are thin or have walls that all but
// miss each other, and pieces that two half-turns squeeze flat.
const typed = `344 *732 f* fx ffx *2_*3 99.99 *2.3.99 oo* 8542**97 99925fx 6826xx (23)xxx *56*9999
  2*77777777 22*44 (10)* 12x 2*15 (99)(99)`.split(/\s+/);

const file = new URL('catalog.txt', import.meta.url);
// The matrix of a motion far out has few digits that every processor agrees on.
const short = (x) => String(+(Math.abs(x) < 1e4 ? x.toFixed(4) : x.toPrecision(3)));

// The word a·b·a·b as (ab)2, and an inverse as a capital.
function spell(word) {
  const letters = word.map((l) => (l > 0 ? letterName(l - 1) : letterName(-l - 1).toUpperCase())).join('');
  const [, root] = letters.match(/^(.+?)\1*$/);
  if (root === letters) return letters;
  return (root.length > 1 ? `(${root})` : root) + letters.length / root.length;
}

function describe(sig) {
  const scene = surface(sig);
  const { kind, cost, walls, inradius, radius, span, opening, features, generators, group, places, paths } =
    scene;
  const [basis, smaller] = group.sets;
  // A generator with what it is called and does, and in a smaller set its word.
  const motions = (gens) =>
    namesOf(scene, gens).map(({ label }, i) => {
      const { name, what, word } = gens[i];
      const spelled = gens === generators ? name : `${name}=${spell(word)}`;
      return [spelled, label, motionTitle(what), what.length && short(what.length)].filter(Boolean).join(' ');
    });
  const nameOf = ({ generator }) => generators[generator]?.name;
  const [x, y] = placeOf(opening);
  const parts = {
    cell: [kind + ' ' + short(cost), walls.length + ' walls', ...[inradius, radius, ...span].map(short)],
    // The pieces that Quotient paints, by their hues and rays and what lies beyond their sides.
    tiles: scene.tiles.list.map(({ hue, rays, sides }) =>
      [hue, rays.length, ...sides.map((s) => s.to ?? '-')].join(' '),
    ),
    opening: [x, y, azimuth([opening[0], opening[3]])].map(short),
    features: features.map((f) => [f.kind, f.order, f.length && short(f.length)].filter(Boolean).join(' ')),
    generators: motions(generators),
    relations: basis.relations.map(spell),
    'smaller set': smaller ? motions(smaller.gens) : [],
    places: places.map((p) => [p.id, p.label, nameOf(p)].filter(Boolean).join(' ')),
    // How much a second of the path changes a view tells its axis and its pace.
    paths: paths.map((p) => [p.id, nameOf(p), short(matDiff(along(p, 1), I3))].filter(Boolean).join(' ')),
  };
  const told = Object.entries(parts).filter(([, list]) => list.length);
  return [sig, ...told.map(([name, list]) => name + ': ' + list.join(', '))].join(' | ');
}

test('the viewer says of every surface what it said before', () => {
  const lines = [...catalog, ...typed].map(describe);
  if (process.env.WRITE) writeFileSync(file, lines.join('\n') + '\n');
  const before = readFileSync(file, 'utf8').trimEnd().split('\n');
  assert.equal(before.length, lines.length);
  for (const [i, line] of lines.entries()) assert.equal(line, before[i]);
});
