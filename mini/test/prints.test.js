// prints.js, the prints without a memory, the marks over them and the record of a
// picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { charts } from '../charts.js';
import { PERIOD } from '../clock.js';
import { homeOf } from '../fold.js';
import { apply, compose, dot, mix, mul, near, placeOf, range } from '../math.js';
import { describeIso } from '../motions.js';
import { COLORS, INKS } from '../palette.js';
import { prints } from '../prints.js';
import pebbles from '../prints/pebbles.js';
import quotient from '../prints/quotient.js';
import marks, { dark, light } from '../render/marks.js';
import { surface } from '../surface.js';
import { pictureOf } from '../viewer/picture.js';
import { update } from '../viewer/state.js';
import { load, outlineOf, pieceAt, sampleFor, stoneAt } from './kit.js';

test('each registered view and pattern supplies one exposure to its visible layers', () => {
  assert.equal(new Set(prints.map((p) => p.id)).size, prints.length);
  for (const chart of charts) {
    const start = load('#k=' + sampleFor(chart) + '&chart=' + chart.id);
    for (const { id } of prints) {
      const state = update(start, { print: id });
      assert.equal(state.chart.id, chart.id);
      assert.equal(state.print.id, id);
      const scale = 200;
      const still = { views: [{}], step: 0, scale, exposure: { pixels: 0 } };
      const rest = pictureOf(state, still, { delta: 0 });
      assert.deepEqual(rest.uniforms, {
        ...state.chart.uniforms,
        show: 0,
        highlight: 0,
        unit: scale,
        open: 0,
      });
      assert.equal(rest.active, false);

      const views = [{}];
      const exposure = { pixels: 5 };
      for (const marks of [false, true]) {
        const shot = { views, step: 5, scale, exposure };
        const f = pictureOf({ ...state, marks, preview: 0 }, shot, { delta: 0 });
        assert.equal(f.views, views);
        assert.equal(f.active, true);
        assert.equal(f.view.print, id);
        assert.equal(f.exposure, exposure);
        const uniforms = { show: +marks, highlight: 1, unit: scale, open: 0 };
        assert.deepEqual(f.uniforms, { ...state.chart.uniforms, ...uniforms });
      }
    }
  }
});

test('Quotient paints a surface and not its cell, so its pieces go on across every wall', () => {
  for (const sig of [...catalog, '2*77777777', 'i2i2744oi', '99.99']) {
    const scene = surface(sig);
    const { G, center, walls } = scene;
    const seen = (frame) => {
      const { hue, side } = pieceAt(scene, frame);
      return [hue, side];
    };
    for (const { inward, outward, what } of walls) {
      if (what.type === 'rim') continue; // there is nothing beyond
      // Places near the wall, off every line of symmetry, and where the fold takes them.
      const foot = G.lift(G.mix(center, apply(outward, center), 0.55));
      for (const angle of [0.3, 1.7, 2.9, 4.6]) {
        const frame = mul(foot, G.slide(0.0477, angle));
        assert.deepEqual(seen(mul(inward, frame)), seen(frame), sig);
      }
    }
  }
});

test('Quotient has a hue for each pair of pants, and flags from the middle of each', () => {
  const tiles = (sig) => surface(sig).tiles.list.map(({ hue, rays }) => [hue, rays.length]);
  // The middle of ooo stands in the middle of its cell, and each of the others holds a handle.
  assert.deepEqual(tiles('ooo'), [
    [3, 12],
    [0, 12],
    [1, 12],
    [2, 12],
  ]);
  assert.deepEqual(tiles('3333'), [
    [0, 8],
    [1, 8],
  ]);
  // One triangle is cut along its lines of symmetry, and the plane of 2222 has a cut.
  assert.deepEqual(['*642', '*552', '*333'].map(tiles), [[[0, 0]], [[0, 2]], [[0, 6]]]);
  assert.deepEqual(tiles('2222'), [
    [0, 2],
    [1, 2],
  ]);
});

test('Pebbles has a stone on every cone, corner and cusp, and no wall cuts one', () => {
  const typed = [
    '99',
    '*2.3.99',
    '33333333',
    'o*333',
    'xxxx',
    '2f*554',
    'o4i*222x',
    '2*77777777',
    '.11.',
    '.20.',
  ];
  for (const sig of [...catalog, ...typed]) {
    const scene = surface(sig);
    const { G, center, walls, features } = scene;
    const uniforms = pebbles.uniforms(scene);
    const at = (frame) => stoneAt(scene, uniforms, homeOf(scene, frame));
    for (const { frame, order, number } of features) {
      // The cell of 2*77777777 reaches so far that some of its corners have none.
      if (!order || sig === '2*77777777') continue;
      const { ink, gap } = at(mul(frame, G.slide(order < Infinity ? 1e-3 : 1.5, -Math.PI / 2)));
      assert.ok(gap > 0 && ink === number % COLORS.length, `${sig} has no stone on ${number}`);
    }
    // The two sides of a wall show one stone, or both the ground.
    let places = 0;
    let cut = 0;
    let jump = 0;
    for (const { outward, normal } of walls) {
      const foot = G.frame(G.mix(center, apply(outward, center), 0.5), center);
      for (let s = -4; s < 4; s += 0.1) {
        const place = mul(foot, G.slide(s, Math.PI / 2));
        if (walls.some((w) => w.normal !== normal && dot(w.normal, placeOf(place)) > 0)) continue;
        const [a, b] = [0, Math.PI].map((way) => at(mul(place, G.slide(1e-6, way))));
        places++;
        if (a.gap > 0 !== b.gap > 0 || (a.gap > 0 && a.ink !== b.ink)) cut++;
        // Nor does an outline jump there.
        if (Math.min(Math.abs(a.gap), Math.abs(b.gap)) < 0.1) jump = Math.max(jump, Math.abs(a.gap - b.gap));
      }
    }
    assert.ok(cut <= 0.02 * places, `${sig}: the walls cut stones at ${cut} of ${places} places`);
    assert.ok(jump < 0.08, `${sig}: an outline jumps by ${jump} inradii at a wall`);
  }
});

test('Pebbles leaves no view bare on a surface with lines', () => {
  // The typed names have wide cells, with nothing but lines near the middle.
  const wide = ['of*234', 'ff*33', 'f*23*', 'ff*2345', 'off*234', 'f*234x', '33f*2345'];
  for (const sig of [...catalog, ...wide]) {
    const scene = surface(sig);
    const { G, kind, features, opening } = scene;
    if (kind !== 'H' || features.every((f) => f.order)) continue;
    const uniforms = pebbles.uniforms(scene);
    // Places all over the disc that opens, as far as 0.8 of its radius.
    const spots = range(200).map((i) => {
      const place = G.slide(2 * Math.atanh(0.8 * Math.sqrt((i + 0.5) / 200)), 2.4 * i);
      return stoneAt(scene, uniforms, homeOf(scene, mul(opening, place)));
    });
    const share = spots.filter(({ gap }) => gap > 0).length / 200;
    assert.ok(share > 0.3, `${sig} is ${share} stone`);
  }
});

test('stones on lines and bare balls come in three inks or more, and seldom meet their own', () => {
  for (const sig of [...catalog, 'of*234']) {
    const scene = surface(sig);
    const { G, features, world, reach, inradius } = scene;
    if (features.length && features.every((f) => f.order)) continue;
    const uniforms = pebbles.uniforms(scene);
    const far = G.kind === 'S' ? Math.PI : Math.max(reach, inradius);
    const seen = range(600).map((i) => {
      const place = mul(world, G.slide(far * Math.sqrt((i + 0.5) / 600), 2.4 * i));
      return stoneAt(scene, uniforms, homeOf(scene, place));
    });
    assert.ok(new Set(seen.map((s) => s.ink)).size > 2, sig);
    // Half way between two of them. A copy can lie beside its stone, but no mirror image does here.
    const between = seen.filter((s) => s.farther < 1.15);
    const alike = between.filter((s) => s.ink === s.next).length / between.length;
    assert.ok(alike < (['22x', '23*', 'xxx'].includes(sig) ? 0.01 : 0.5), `${sig} ${alike}`);
  }
});

test('the outline of a stone has no kink', () => {
  for (const sig of ['*642', '3333', '237', '2223', '442', '*532', '23*', 'oo']) {
    const scene = surface(sig);
    const { G } = scene;
    const uniforms = pebbles.uniforms(scene);
    const middles = scene.features.filter((f) => f.order).map((f) => f.home);
    if (!middles.length) middles.push(G.lift(uniforms.stones.slice(0, 3)));
    for (const middle of middles) {
      const p = placeOf(middle);
      const radii = outlineOf(scene, uniforms, middle, 144).map((place) => G.dist(p, placeOf(place)));
      const bend = radii.map((r, i) => Math.abs(radii.at(i - 1) - 2 * r + radii[(i + 1) % 144]) / r);
      assert.ok(Math.max(...bend) < 0.04, `${sig} bends by ${Math.max(...bend)}`);
    }
  }
});

test('every generator has its number on the picture, at a point, a line or a cusp that it keeps', () => {
  const numbers = (list) => list.map((mark) => mark.number).toSorted();
  // In 4*2 the turn takes one mirror to the other. In 632 the half turn is a product, and in
  // 2222 one of the turns.
  const { points, lines } = surface('4*2').marks;
  assert.deepEqual(
    [numbers(points), numbers(lines)],
    [
      [0, 2],
      [1, 1],
    ],
  );
  assert.deepEqual(new Set(numbers(surface('632').marks.points)), new Set([0, 1, 2]));
  assert.ok(numbers(surface('2222').marks.points).join().endsWith('1,2,3'));
  for (const sig of catalog) {
    const { G, generators, walls, vertices, marks } = surface(sig);
    const { points, lines, cusps } = marks;
    const own = (list, i) => list.filter((mark) => Math.abs(mark.number) === i + 1);
    generators.forEach(({ matrix, what }, i) => {
      const keptCusps = cusps.filter(([x, y, number]) => {
        const [u, v, w] = apply(matrix, [x, y, 1]);
        return number === i + 1 && near([u / w, v / w], [x, y]);
      });
      const keptPoints = own(points, i).filter(
        (p) => p.order === what.order && near(apply(matrix, p.at).map(Math.abs), p.at.map(Math.abs)),
      );
      const keptLines = own(lines, i).filter((l) => (l.every === 0) === (what.type === 'mirror'));
      const kept = { turn: keptPoints, limit: keptCusps }[what.type] ?? keptLines;
      assert.ok(kept.length, `${sig} ${what.type}`);
    });
    // Each mirror of the cell is a line, and each meeting of two is a corner.
    for (const { what, normal, to } of walls) {
      if (what.type !== 'mirror') continue;
      assert.ok(
        lines.some((l) => near(l.across, normal) && !l.every),
        sig,
      );
      const next = walls.find((w) => to && w.from === to);
      if (next?.what.type !== 'mirror' || to.ideal) continue;
      const corner = points.find((p) => near(p.at, to));
      const turn = compose(G.reflect(normal), G.reflect(next.normal));
      assert.equal(corner.order, describeIso(G, turn).order, sig);
    }
    assert.equal(cusps.length, vertices.filter((v) => v.ideal).length, sig);
  }
});

test('the mark of a point stands out from every ink, and from a line on the ground', () => {
  const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lightness = (color) => 116 * Math.cbrt(dot(color.map(linear), [0.2126, 0.7152, 0.0722])) - 16;
  const over = ([r, g, b, share], color) => [r, g, b].map((v, i) => mix(color[i], v, share));
  const marked = (color) => over(light, over(dark, color));
  // The lists of colors in the shaders, and those of the jets.
  const told = [pebbles, quotient].flatMap(({ glsl }) => [
    ...glsl.matchAll(/vec3\(([01][\d.]*,[\d.]+,[\d.]+)\)/g),
  ]);
  const inks = [...told.map(([, color]) => color.split(',').map(Number)), ...INKS.flatMap(Object.values)];
  assert.ok(inks.length > 40);
  for (const ink of [[0, 0, 0], ...inks])
    assert.ok(lightness(marked(ink)) - lightness(over(dark, ink)) > 60, `it is lost on ${ink}`);
  const line = [0.82, 0.87, 0.91, 0.54];
  assert.ok(marks.glsl(surface('*642')).includes(`vec4(${line.map((v) => `${v}`.slice(1))})`));
  const ground = [19, 19, 23].map((v) => v / 255);
  assert.ok(lightness(marked(ground)) - lightness(over(line, ground)) > 35);
});

test('the axis of a slide or a glide runs through the picture without a gap', () => {
  // The waist of 33ff cuts a corner of its cell, so it runs through it twice.
  for (const sig of [...catalog, '33ff']) {
    const scene = surface(sig);
    scene.paths.forEach(({ generator, frame, motion }) => {
      const { type, flip } = scene.generators[generator]?.what ?? {};
      if (!['slide', 'glide'].includes(type) || (scene.kind === 'E' && !flip)) return;
      const lines = scene.marks.lines.filter((l) => Math.abs(l.number) === generator + 1);
      for (let i = 0; i < 100; i++) {
        const p = placeOf(homeOf(scene, mul(frame, motion((i * PERIOD) / 100))));
        assert.ok(
          lines.some((l) => Math.abs(dot(l.across, p)) < 1e-5),
          sig,
        );
      }
    });
  }
});
