// prints.js, the prints without a memory, the marks over them and the record of a
// picture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { charts } from '../charts.js';
import { PERIOD } from '../clock.js';
import { homeOf } from '../fold.js';
import {
  I3,
  apply,
  compose,
  dot,
  horo,
  minus,
  mix,
  mul,
  near,
  placeOf,
  range,
  times,
  total,
  unit,
} from '../math.js';
import { describeIso } from '../motions.js';
import { COLORS, INKS } from '../palette.js';
import { prints } from '../prints.js';
import pebbles from '../prints/pebbles.js';
import quotient from '../prints/quotient.js';
import marks, { dark, light } from '../render/marks.js';
import { surface } from '../surface.js';
import { pictureOf } from '../viewer/picture.js';
import { update } from '../viewer/state.js';
import { functionsOf } from './glsl.js';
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
      const pose = { ball: I3 };
      const still = { pose, step: 0, scale };
      const rest = pictureOf(state, still, { delta: 0 });
      assert.deepEqual(rest.uniforms, { show: 0, highlight: 0, unit: scale, open: 0 });
      assert.equal(rest.active, false);

      for (const marks of [false, true]) {
        const shot = { pose, step: 5, scale, blur: 5 };
        const f = pictureOf({ ...state, marks, preview: 0 }, shot, { delta: 0 });
        assert.equal(f.active, true);
        assert.equal(f.view.print, id);
        assert.equal(f.blur, 5);
        const uniforms = { show: +marks, highlight: 1, unit: scale, open: 0 };
        assert.deepEqual(f.uniforms, uniforms);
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

// On *532 the equator widened towards the edge of the globe like a funnel (his note of 30 December 2026). A line is
// so many pixels wide on the screen, wherever the surface leaves it that room, and that counts across the line.
test('a line of Quotient is as wide where a ball turns away as in the middle', () => {
  const head = 'uniform float dpr; const vec3 paper = vec3(.07);';
  const ground = 0x55 / 255; // the green of the deep tone. A line has half as much
  // The pixels to the radius of the picture, and how near to its edge there is a line to look at.
  for (const [sig, id, R, far] of [
    ['*532', 'globe', 400, 0.97],
    ['*432', 'globe', 400, 0.97],
    ['*632', 'proj', 1600, 0.7],
    ['*632', 'riemann', 1600, 0.8],
  ]) {
    const { scene, tc, chart } = load(`#k=${sig}&chart=${id}&print=quotient`);
    const { G, center, inradius, walls } = scene;
    const given = { ...scene.uniforms(tc), ...quotient.uniforms(scene), dpr: 1 };
    const { paint } = functionsOf(scene.glsl + head + quotient.glsl, given);
    const place = ([x, y]) => chart.toModel([x / R, y / R], I3);
    const seen = (p) => chart.fromModel(p, I3).map((x) => R * x);
    // The green of a pixel, whose steps to its neighbors go home with it.
    function green([x, y]) {
      const frame = G.lift(place([x, y]));
      const home = homeOf(scene, frame);
      const there = mul(home, G.inverse(frame));
      const step = (dx, dy) => {
        const [a, b] = [0.5, -0.5].map((k) => place([x + k * dx, y + k * dy]));
        return apply(there, minus(a, b));
      };
      const [right, up] = [step(1, 0), step(0, 1)];
      const pixel = Math.hypot(...right, ...up) / Math.SQRT2 / inradius; // its size all round
      return paint({ p: placeOf(home), hand: G.hand(home), right, up, pixel })[1];
    }
    const widths = [];
    for (const { normal, outward } of walls) {
      // Go along the mirror from the foot of the middle of the cell, and look across it on the screen.
      const foot = G.lift(G.mix(center, apply(outward, center), 0.5));
      const [u, v] = [0, 1].map((i) => dot(normal, apply(foot, I3.slice(3 * i, 3 * i + 3))));
      const go = (t, off = 0) => mul(mul(foot, G.slide(t, Math.atan2(u, -v))), G.slide(off, Math.PI / 2));
      const at = (...way) => seen(placeOf(go(...way)));
      const reach = G.curvature ? 1.4 : 8;
      for (let t = -reach; t < reach; t += reach / 70) {
        const home = placeOf(homeOf(scene, go(t, 1e-6)));
        if (walls.filter((w) => Math.abs(dot(w.normal, home)) < 0.3 * inradius).length > 1) continue; // a corner
        const spot = at(t);
        if (!near(place(spot), placeOf(go(t)), 1e-3)) continue; // behind the ball
        const [dx, dy] = unit(minus(at(t + 1e-4), at(t - 1e-4)));
        const aside = minus(at(t, 1e-4), at(t, -1e-4));
        const room = Math.abs(aside[0] * dy - aside[1] * dx) / 2e-4; // pixels to a unit across it
        const r = Math.hypot(...spot);
        // In the last pixels before the edge of a ball one covers too much for a slope to tell.
        if (!(0.016 * room > 1.8) || r > R - 6) continue;
        const row = range(25).map((i) => green(minus(spot, times(i / 4 - 3, [-dy, dx]))));
        widths.push([r / R, total(row.map((g) => Math.max(0, 1 - g / ground) / 2))]);
      }
    }
    const [, middle] = widths.toSorted((a, b) => a[0] - b[0])[0];
    assert.ok(
      widths.some(([r]) => r > far),
      `${sig} ${id}: a line by the edge`,
    );
    for (const [r, wide] of widths)
      assert.ok(
        Math.abs(wide - middle) < 0.1 * middle,
        `${sig} ${id}: ${middle}, and ${wide} at ${r} of the radius`,
      );
  }
});

// The strips up a cusp get narrower without end, and a line of any width covers them all in the end. There was a dark
// blot of 15 % of the disc of 23∞ after two drags up its cusp, where the full app has one even blue.
test('up a cusp the lines of Quotient let go, and its two tones run into their mean', () => {
  const head = 'uniform float dpr; const vec3 paper = vec3(.07);';
  const light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const dense = ['23i', '222i']; // at two pixels to one too
  let cusps = 0;
  for (const [i, sig] of [...catalog, '*3ii', '4i*2', 'oo2i', 'ixx', '*2i2i', ...dense].entries()) {
    const scene = surface(sig);
    const { G, features, inradius } = scene;
    const cusp = features.find((f) => f.order === Infinity);
    if (!cusp) continue;
    cusps++;
    const dpr = i < catalog.length + 5 ? 1 : 2;
    const given = { ...scene.uniforms(load('#k=' + sig).tc), ...quotient.uniforms(scene), dpr };
    const { paint } = functionsOf(scene.glsl + head + quotient.glsl, given);
    // As in the middle of the disc on a laptop, where a unit has 213 CSS pixels.
    const step = 1 / (213 * dpr);
    function lightAt(place) {
      const home = homeOf(scene, place);
      const [right, up] = [0, 1].map((k) => apply(home, times(dpr * step, I3.slice(3 * k, 3 * k + 3))));
      return light(paint({ p: placeOf(home), hand: G.hand(home), right, up, pixel: step / inradius }));
    }
    // The places once round the cusp, where that takes so many CSS pixels.
    function round(px) {
      const height = Math.log(213 / px);
      const above = G.slide(Math.abs(height), (Math.sign(-height) * Math.PI) / 2);
      return range(40).map((i) => lightAt(compose(cusp.home, horo((i + 0.5) / 40), above)));
    }
    const turn = (px) => total(round(px)) / 40;
    // The mean of a light tone and a deep one, whichever hue it is, and before that never much darker.
    const end = turn(0.02);
    assert.ok(end > 0.33 && end < 0.53, `${sig}: ${end} at the end of its cusp`);
    for (const [px, least] of Object.entries({ 100: 0.75, 25: 0.75, 12: 0.75, 6: 0.75, 3: 0.8, 1: 0.95 }))
      assert.ok(turn(px) > least * end, `${sig}: ${turn(px)} for ${end} where a turn takes ${px} px`);
    // With no lines the triangles would still be light and deep in turn, and flicker once each is smaller than a pixel.
    for (const [px, most] of Object.entries({ 1: 0.1, 0.1: 0.02 })) {
      const seen = round(px);
      assert.ok(
        Math.max(...seen) - Math.min(...seen) < most,
        `${sig}: from ${Math.min(...seen)} at ${px} px`,
      );
    }
    // Round a cone or a corner that is no cusp the lines are as dark as ever.
    for (const { home, order } of features.filter((f) => f.order < Infinity)) {
      const ring = range(90).map((i) => lightAt(mul(home, G.slide(4 / 213, (i * Math.PI) / 45))));
      assert.ok(Math.min(...ring) < 0.2, `${sig}: no line by its ${order}, ${Math.min(...ring)}`);
    }
  }
  assert.ok(cusps > 24, `${cusps} surfaces`);
});

// A moving picture has up to six passes, and with a second look at the two sides of each cusp every pass took a graphics
// card a tenth to a fifth longer.
test('a pass of Quotient looks at each side of a piece once, and at one ray', () => {
  const head = 'uniform float dpr; const vec3 paper = vec3(.07);';
  for (const sig of ['23i', 'iii', '*23i', '222i', 'oii', '3333', '632']) {
    const scene = surface(sig);
    const { G, tiles, inradius } = scene;
    let looks = 0;
    const given = { ...scene.uniforms(load('#k=' + sig).tc), ...quotient.uniforms(scene), dpr: 1 };
    given.edgeDistance = (d) => (looks++, G.curvature ? Math.asinh(d) : d);
    const { paint } = functionsOf(scene.glsl + head + quotient.glsl, given);
    const most = Math.max(...tiles.list.map(({ sides }) => sides.length)) + 1;
    for (const i of range(12)) {
      const home = homeOf(scene, G.slide(0.1 * i, i));
      const [right, up] = [0, 1].map((k) => apply(home, times(1 / 213, I3.slice(3 * k, 3 * k + 3))));
      looks = 0;
      paint({ p: placeOf(home), hand: G.hand(home), right, up, pixel: 1 / 213 / inradius });
      assert.ok(looks > 2 && looks <= most, `${sig}: ${looks} looks for ${most}`);
    }
  }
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
