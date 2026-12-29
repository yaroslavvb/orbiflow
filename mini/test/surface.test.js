// surface.js, its folder and catalog.js. From a symbol to a cell and its group.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bags, catalog, symbolsOf, tabs } from '../catalog.js';
import { homeOf } from '../fold.js';
import {
  I3,
  TAU,
  apply,
  clamp,
  compose,
  cross,
  dot,
  flip,
  matDiff,
  mul,
  placeOf,
  range,
  rotation,
  total,
} from '../math.js';
import { typeset } from '../names.js';
import { surface } from '../surface.js';
import { ballOf, close } from './kit.js';

test('each catalog entry supplies a coherent cell, inward maps and named generators', () => {
  assert.equal(new Set(catalog).size, catalog.length);
  const kinds = new Set();
  for (const text of catalog) {
    const { sig, kind, center, inradius, radius, vertices, walls, generators } = surface(text);
    kinds.add(kind);
    assert.equal(sig, text);
    assert.ok(inradius > 0 && Number.isFinite(radius), sig);
    assert.ok(vertices.flat().every(Number.isFinite), sig);
    for (const g of generators) assert.ok(g.name.label && walls[g.wall], sig);
    for (const { normal, inward, outward } of walls) {
      const neighbor = apply(outward, center);
      assert.ok(dot(normal, center) < 0 && dot(normal, neighbor) > 0, sig);
      close(apply(inward, neighbor), center, sig, 1e-5);
    }
  }
  assert.deepEqual([...kinds].sort(), ['E', 'H', 'S']);
});

test('the tabs show famous surfaces of one geometry each, and a bag shows eight of its own', () => {
  for (const [i, kind] of ['E', 'S', 'H'].entries())
    for (const sig of symbolsOf(tabs[i])) assert.ok(catalog.includes(sig) && surface(sig).kind === kind, sig);
  const flat = catalog.filter((sig) => surface(sig).kind === 'E');
  const [wallpapers, friezes] = [false, true].map((strip) =>
    flat.filter((sig) => (surface(sig).figure === 'strip') === strip),
  );
  assert.deepEqual(symbolsOf(tabs[0]).sort(), wallpapers.sort());
  assert.deepEqual([wallpapers.length, friezes.length], [17, 7]);
  for (const bag of bags) {
    const few = bag.few.split(' ');
    assert.deepEqual([few.length, bag.families.length], [8, 8], bag.name);
    for (const sig of few) assert.ok(sig === '-' || symbolsOf(bag).includes(sig), sig);
  }
  // The first line of a tray says how many columns it has.
  for (const { lines } of [...bags, ...tabs].flatMap(({ trays }) => trays)) {
    const [columns, ...others] = lines.split('/').map((line) => line.split(' ').length);
    assert.ok(others.length < 2 && others.every((n) => n <= columns), lines);
  }
});

test('a symbol is set in type as the parser reads it', () => {
  const samples = { '*23i': '∗23∞', '22x': '22×', o: '○', oo: 'oo', '2.3.30': '2,3,30' };
  for (const [sig, text] of Object.entries(samples)) assert.equal(typeset(sig), text);
  for (const sig of catalog) assert.equal(surface(typeset(sig)).sig, sig);
});

test('typed notation goes through the parser, including groups outside the menu', () => {
  assert.equal(surface('∗∞∞∞').sig, '*iii');
  assert.equal(surface('2,3,11').sig, '2.3.11');
  assert.equal(surface('○').sig, 'o');
  // No order is 1 or 0, so 12 is one of them. Alone it stands after a dot, or in brackets.
  for (const text of ['12x', '(12)x', '.12x']) assert.equal(surface(text).sig, '.12x', text);
  assert.deepEqual(['.12x', '2*.10', 'i.10'].map(typeset), ['(12)×', '2∗(10)', '∞,10']);
  for (const text of ['', 'invalid', '23', '*238c', '2.3.100', '22,', '22.*', '2..2'])
    assert.throws(() => surface(text), undefined, text);
  // A dot at the end makes a rosette of one order at most.
  for (const [text, sig] of Object.entries({
    '•': '.',
    '1•': '.',
    '∗•': '*.',
    '*1.': '*.',
    '.11.': '.11.',
    '5·': '5.',
    '∗7•': '*7.',
    '(12)•': '.12.',
  })) {
    assert.deepEqual([surface(text).sig, surface(text).figure], [sig, 'rosette']);
    assert.equal(surface(typeset(sig)).sig, sig);
  }
  for (const text of ['22.', '2.3.', 'o.', 'x•', 'i.', '**.', '100.'])
    assert.throws(
      () => surface(text),
      text === '100.' ? /2–99/ : /Only symbols like 5• and ∗5• end in a dot/,
      text,
    );
  // The friezes have an infinite order and cost two. A cusp on more is hyperbolic.
  for (const text of ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i', '∞∞', '∗22∞', '2i2', '*i22'])
    assert.equal(surface(text).figure, 'strip', text);
  for (const text of ['*iii', '*23i', '23i']) assert.equal(surface(text).kind, 'H', text);
});

// Gauss and Bonnet give the area of a cell from how its outline turns, and Conway's
// cost gives it from the symbol. A flat cell has area 2. A period of a strip has area 4, and holds
// as many cells as there are ways to turn it.
test('every cell has the area that its symbol predicts', () => {
  const closed = catalog.filter((sig) => !sig.includes('f'));
  for (const sig of [...closed, '99.99', '*99.99', '2.2.99', '2.3.99', '*2.3.99']) {
    const { G, figure, walls, vertices } = surface(sig);
    const { cost } = surface(ballOf(sig));
    const ring = walls.toSorted((a, b) => a.azimuth - b.azimuth);
    const turns = ring.map(({ normal, to }, i) => {
      const next = ring[(i + 1) % ring.length].normal;
      return !to ? 0 : to.ideal ? Math.PI : Math.acos(clamp(G.form(normal, next), -1, 1));
    });
    const curved = (walls.length ? TAU : 2 * TAU) - total(turns);
    assert.ok(Math.abs(curved - TAU * (2 - cost)) < 1e-6, sig);
    const flat = total(vertices.map((p, i) => cross(p, vertices[(i + 1) % vertices.length])[2])) / 2;
    const area = figure !== 'strip' ? 2 : sig === 'ii' ? 4 : ['2*i', '*22i'].includes(sig) ? 1 : 2;
    assert.ok(G.curvature || Math.abs(flat - area) < 1e-6, sig);
  }
});

test('wall words recover the actual outward maps in the whole catalog', () => {
  for (const sig of catalog) {
    const { G, walls, generators } = surface(sig);
    for (const [i, wall] of walls.entries()) {
      if (wall.what.type === 'rim') {
        assert.deepEqual(wall.word, [], sig);
        continue;
      }
      const matrix = wall.word.reduce((m, letter) => {
        const { matrix } = generators[Math.abs(letter) - 1];
        return mul(m, letter < 0 ? G.inverse(matrix) : matrix);
      }, I3);
      const scale = Math.max(...matrix.map(Math.abs));
      assert.ok(matDiff(matrix, wall.outward) < 1e-5 * scale, sig + ' wall ' + i);
    }
  }
});

// The full app keeps a place as v=, in the convention of its geometry, and finds it
// again in some tile. A mirrored camera on a sphere has none, nor one on a surface
// without a border or a crosscap.
test('a view that is saved for the full app comes back as it was', () => {
  for (const sig of catalog) {
    const scene = surface(sig);
    const { G, world, viewOf, savedView, figure } = scene;
    for (const i of range(12)) {
      const place = [world, G.lift(G.polar(0.26 * i, 2.4 * i)), rotation(i), flip(1, i % 2 ? 1 : -1)];
      // A rosette only turns, and its middle lies on all its mirrors. So look beside that.
      const pose = compose(...(figure === 'rosette' ? place.slice(2) : place));
      const home = (m) => homeOf(scene, figure === 'rosette' ? mul(m, G.slide(0.4, 1)) : m);
      const v = viewOf(pose);
      if (v) close(home(savedView(v.numbers, v.turned)), home(pose), `${sig} ${i}`, 1e-5);
      else assert.ok(G.hand(pose) < 0 && scene.walls.every((w) => !w.what.flip), sig);
    }
  }
});

test('names open with a cell of the right size or say what is wrong with them', () => {
  // A corner at infinity beside another boundary, and corners of three boundaries.
  for (const sig of ['o69*i', '*2i*2ii', 'i*9*9i', 'i2i2744oi', 'o*4i576', '*2*3*4']) {
    const { places, walls, relations } = surface(sig);
    assert.ok(walls.length > 5 && relations.length > 5, sig);
    assert.equal(new Set(places.map((p) => p.label)).size, places.length, sig);
  }
  for (const [sig, words] of [
    ['if', /from a cusp to a funnel/],
    ['fi', /from a cusp to a funnel/],
    ['*26ii*99755', /too large/],
    ['*3i494*38728', /too far out/],
    ['*_*_*', /interrupted mirrors/],
    ['*2|*3', /interrupted mirrors/],
    ['*238c', /Special colorings/],
  ])
    assert.throws(() => surface(sig), words, sig);
});

// The fluid reads across a wall at the home of each texel. A home outside the page
// answers with the ink of its border, and iff, iif, of, oof and 2f* blew up.
test('the page of a surface holds its whole cell, funnels and lunes included', () => {
  for (const sig of [...catalog, 'fx', 'f*', '*66']) {
    const scene = surface(sig);
    const { G, low, span } = scene;
    const homes = range(900).map((i) => {
      const u = (i + 0.5) / 900;
      const far = { S: Math.acos(1 - 2 * u), E: 4 * Math.sqrt(u), H: 2 * Math.atanh(0.99 * Math.sqrt(u)) };
      const home = homeOf(scene, G.lift(G.polar(far[G.kind], 2.399963 * i)));
      return scene.project(placeOf(home));
    });
    const outside = homes
      .filter((z) => Math.hypot(...z) < 1.985 || G.kind !== 'H')
      .filter((z) => z.some((x, k) => x < low[k] || x > low[k] + span[k]));
    // A sphere without walls has no far side here.
    if (['1', '.'].includes(sig)) assert.ok(outside.length < 150);
    else assert.equal(outside.length, 0, sig);
  }
});
