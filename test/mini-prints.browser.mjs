// What the shaders of a print show, pixel by pixel, beside the same rule in numbers.
//   node test/mini-prints.browser.mjs [page.html]
import assert from 'node:assert/strict';
import { copiesOf, homeOf } from '../mini/fold.js';
import { apply, clamp, mix, mul, near, range, total } from '../mini/math.js';
import { COLORS } from '../mini/palette.js';
import { prints } from '../mini/prints.js';
import pebbles from '../mini/prints/pebbles.js';
import { surface } from '../mini/surface.js';
import { load, pieceAt, stoneAt } from '../mini/test/kit.js';
import { EDGE_RIB, EDGE_WMAX } from '../src/hyp-pieces.js';
import { CUT_RIB, CUT_WMAX, PANTS_INK } from '../src/pants-look.js';
import { QUOTIENT_PALETTE } from '../src/quotient-palette.js';
import { BOUND_RIB, BOUND_WMAX } from '../src/subtiling.js';
import { probe } from './mini-probe.mjs';

const rgb = (hex) => hex.match(/\w\w/g).map((x) => parseInt(x, 16));
// The colors at these places of the window, in CSS pixels.
function read(places) {
  draw();
  const gl = document.querySelector('canvas').getContext('webgl2'),
    { drawingBufferWidth: w, drawingBufferHeight: h } = gl,
    fine = w / innerWidth,
    rgba = new Uint8Array(4 * w * h);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  return places.map(([x, y]) => {
    const i = 4 * (w * Math.floor(h - y * fine) + Math.floor(x * fine));
    return [...rgba.subarray(i, i + 3)];
  });
}

// The color of Quotient from the distances to its lines, which are as wide as in the full app: so
// much on the surface, and at most so many pixels.
const tones = QUOTIENT_PALETTE.map((pair) => pair.map(rgb));
const ink = rgb(PANTS_INK);
const ground = [19, 19, 23];
const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
function cover([rib, most], far, pixel) {
  const wide = Math.min((2 * rib) / pixel, most);
  return clamp(Math.min(wide, wide / 2 - far / pixel + 0.5), 0, 1);
}
// Up a cusp, where a piece has less room than they need, they let go, and its tones run into one.
function flagAt({ hue, side, ray, seam, room }, pixel) {
  const [light, deep] = tones[hue];
  const near = Math.min(ray, seam, room / 8);
  const plain = blend(deep, light, 0.5 + 0.5 * side * Math.min(1, (2 * near) / pixel));
  const least = (ray < Infinity ? 13 : 8) * pixel;
  const thin =
    Math.min(1, room / least) *
    Math.max(cover([EDGE_RIB, EDGE_WMAX], ray, pixel), cover([BOUND_RIB, BOUND_WMAX], seam, pixel));
  return blend(
    plain,
    deep.map((v) => v / 2),
    thin,
  );
}
const painted = (piece, pixel) =>
  blend(piece.hue == null ? ground : flagAt(piece, pixel), ink, cover([CUT_RIB, CUT_WMAX], piece.cut, pixel));

await probe(async (open) => {
  const page = await open('#k=*642&paused=1');
  const show = (patch) => (mini.change(patch), draw(3).pose);
  const off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const from = ([x, y], r, angle) => [x + r * Math.cos(angle), y + r * Math.sin(angle)];
  // Stand so many units up the first cusp of a surface, with the cusp at the bottom of the view.
  function poseUp(scene, up) {
    const { frame } = scene.features.find((f) => f.order === Infinity);
    const matrix = homeOf(scene, mul(frame, scene.G.slide(up, -Math.PI / 2)));
    return { matrix, copy: [0, 0, 1, scene.G.hand(matrix)] };
  }
  // Show a view, and give the color of its rule at a place of the window. The camera and the fold find
  // the frame of the cell there in doubles, and the rule gets the length of a pixel too.
  async function look({ sig, chart: id, print, up }, ruleOf) {
    const scene = surface(sig);
    const { G } = scene;
    const pose = up ? poseUp(scene, up) : undefined;
    const { matrix, center, radius } = await page.evaluate(show, { sig, print, chart: id, camera: { pose } });
    const { chart } = load(`#k=${sig}${id ? '&chart=' + id : ''}`);
    const rule = ruleOf(scene);
    // One fold ends after a hundred steps, and up there a pixel can be thousands away. The cell reaches up its
    // cusps, where a frame has large numbers and is home when it stays to a part of them.
    function home(frame) {
      const next = homeOf(scene, frame);
      return near(next, frame, 1e-5 * Math.max(1, frame[8])) ? next : home(next);
    }
    const seen = ([x, y]) => [(x - center[0]) / radius, (center[1] - y) / radius];
    function colorAt([x, y]) {
      if (chart.edge(seen([x, y])) * radius < 9) return;
      const [p, ...beside] = [
        [x, y],
        [x + 1, y],
        [x, y + 1],
      ].map((at) => chart.toModel(seen(at)));
      const pixel = Math.hypot(...beside.map((q) => G.dist(p, q))) / Math.SQRT2;
      return rule(home(mul(matrix, G.lift(p))), pixel);
    }
    // The middles of so many pixels, all over the picture.
    const places = (count) =>
      range(count).map((i) =>
        from(center, radius * Math.sqrt(i / count), 2.4 * i).map((x) => Math.floor(x) + 0.5),
      );
    return { colorAt, places, center, radius };
  }
  // Wherever the rule has one color so many pixels around, the pixel has it too.
  async function compare({ around, count = 600, ...view }, ruleOf) {
    const { colorAt, places } = await look(view, ruleOf);
    const spots = places(count).flatMap((at) => {
      const color = colorAt(at);
      const clear = (k) => off(colorAt(from(at, around, (k * Math.PI) / 4)) ?? [999], color) < 3;
      return color && range(8).every(clear) ? [{ at, color }] : [];
    });
    const pixels = await page.evaluate(
      read,
      spots.map((s) => s.at),
    );
    // Up a cusp the tones run into each other by the size of a pixel, which the rule takes the same both ways.
    const wrong = spots.filter(({ color }, i) => off(color, pixels[i]) > (view.up ? 8 : 6));
    const where = `${view.print} of ${view.sig}${view.up ? ' up a cusp' : ''}`;
    assert.ok(spots.length > 100, `${where} has ${spots.length} places`);
    assert.equal(wrong.length, 0, `${where} is wrong at ${wrong.length} of ${spots.length} places`);
    return spots;
  }

  // Up a cusp the triangles get narrower than their lines, and a pixel is far from its own cell.
  const quotientOf = (scene) => (frame, pixel) => painted(pieceAt(scene, frame), pixel);
  // A surface with few walls after one with many shares its program, and must have nothing left of it.
  const after = ['o', '*442', '2222', '*632', '222', '*222', 'iii', '*642'].map((sig) => ({ sig }));
  for (const view of [
    ...after,
    { sig: 'ooo', chart: 'band' },
    { sig: '2*32' },
    { sig: 'fff' },
    { sig: '2222' },
    { sig: '632', chart: 'proj' },
    { sig: '3*2' },
    { sig: '532', chart: 'peirce' },
    { sig: '*5.' },
    { sig: '23i', up: 4, count: 2400 }, // few places there have one color all around
    { sig: 'iiii', up: 4, count: 2400 },
    { sig: 'oii', chart: 'band', up: 4, count: 2400 },
    { sig: '*23i', chart: 'log', up: 4, count: 2400 },
    { sig: '2*i' },
    { sig: 'ix', chart: 'ring' },
  ])
    await compare({ ...view, print: 'quotient', around: 1 }, quotientOf);
  // So many places that some of them are on a cut.
  const spots = await compare({ sig: 'ooo', print: 'quotient', around: 1, count: 6000 }, quotientOf);
  assert.ok(spots.filter(({ color }) => off(color, ink) < 3).length > 9, 'no cuts');
  // Where the triangles are as fine as pixels a small patch has the mean color of the rule. So they go
  // on around the cusp, out to the rim.
  const fine = await look({ sig: '23i', print: 'quotient', up: 4 }, quotientOf);
  const patches = fine
    .places(400)
    .map(([x, y]) => range(25).map((i) => [x + (i % 5), y + Math.floor(i / 5)]))
    .map((patch) => ({ patch, colors: patch.map(fine.colorAt) }))
    .filter(({ colors }) => colors.every(Boolean));
  const pixels = await page.evaluate(
    read,
    patches.flatMap(({ patch }) => patch),
  );
  const mean = (colors) => [0, 1, 2].map((i) => total(colors.map((c) => c[i])) / colors.length);
  const apart = patches.map(({ colors }, k) => off(mean(colors), mean(pixels.slice(25 * k, 25 * k + 25))));
  assert.ok(Math.max(...apart) < 6, `a patch up a cusp is ${Math.max(...apart)} levels off`);
  // Six units up the numbers fail beside the cusp on the rim. No strange color may come of it.
  const { center, radius } = await look({ sig: '23i', print: 'quotient', up: 6 }, quotientOf);
  const [x, y] = [center[0] - 60, center[1] + radius - 44];
  const rim = range(4800).map((i) => [x + (i % 120), y + Math.floor(i / 120)]);
  const [light, deep] = tones[0];
  const strange = (color) => color.some((v, i) => v > light[i] + 3 || v < deep[i] / 2 - 3);
  const grains = (await page.evaluate(read, rim)).filter(strange);
  assert.equal(grains.length, 0, `${grains.length} grains up a cusp, as ${grains[0]}`);

  const inks = COLORS.map(rgb);
  const pebblesOf = (scene) => {
    const uniforms = pebbles.uniforms(scene);
    return (frame) => {
      const { ink, gap } = stoneAt(scene, uniforms, frame);
      return gap > 0 ? inks[ink] : [0, 0, 0];
    };
  };
  for (const view of [
    ...after,
    { sig: '*642', chart: 'log' },
    { sig: '2223' },
    { sig: 'iiii' },
    { sig: 'oo' },
    { sig: '23f' },
    { sig: 'of*234' },
    { sig: '442' },
    { sig: '22x', chart: 'riemann' },
    { sig: '33' },
    { sig: '*532', chart: 'mercator' },
    { sig: '23i', up: 4 },
    { sig: '*22i' },
    { sig: 'ii', chart: 'ring' },
    { sig: '5.' },
    { sig: '*2.', chart: 'riemann' },
  ])
    await compare({ ...view, print: 'pebbles', around: 4 }, pebblesOf);

  // Around the farthest point of a plane on Riemann's ball many cells lie in a pixel. There every print is
  // even, in the mean light of what is farther out. Where many inks and clocks make a repeat long its swatch is
  // coarse, and thin ink a little darker. Seven inks and eleven ticks make it 77 cells long, and that much darker.
  const lightOf = (color) => color.map((v) => (v < 11 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const half = [1, 0, 0, 0, -1, 0, 0, 0, -1];
  const turn = ([patch, count]) => (mini.change(patch), draw(count).pose);
  for (const [sig, tc, most = tc ? 0.2 : 0.1] of [
    ['*442', ''],
    ['2222', ''],
    ['22x', ''],
    ['632', 'c3.2.1_t6.2.4'],
    ['o', 'c5.3.1_t3.0.1'],
    ['o', 'c7.6.2_t11.6.8', 0.7],
  ])
    for (const { id: print, animated } of prints) {
      if (tc && !animated) continue;
      const patch = { sig, tc, print, chart: 'riemann', camera: { ball: half }, paused: false };
      const { center, radius } = await page.evaluate(turn, [patch, print === 'jets' ? 240 : 3]);
      const ring = async (low, high) => {
        const at = (i) => from(center, radius * Math.sqrt(mix(low * low, high * high, i / 2e4)), 2.4 * i);
        return page.evaluate(read, range(2e4).map(at));
      };
      const where = `${print} of ${sig} ${tc} around the farthest point`;
      const spot = await ring(0, 0.03);
      const uneven = Math.max(...spot.map((color) => off(color, spot[0])));
      assert.ok(uneven < 6, `${where} is ${uneven} levels uneven`);
      const [here, there] = [spot, await ring(0.2, 0.7)].map((colors) => mean(colors.map(lightOf)));
      const said = `${where} has the light ${here}, and ${there} farther out`;
      assert.ok(off(here, there) < most * Math.max(...there), said);
    }

  // What is small there is the pattern itself, each copy in its own inks and at its time. After Play has gone over some
  // walls, on the plane, for the ball it rolls, the light around a place is the same from afar and from six times as
  // near, where each copy is painted. (The white rim of a clock is a pixel wide, and lighter in small ones.)
  function zoomIn([x, y]) {
    for (let i = 0; i < 4; i++) {
      const hand = { clientX: x, clientY: y, ctrlKey: true, deltaY: -25 * Math.log(6) };
      const event = new WheelEvent('wheel', hand);
      Object.defineProperty(event, 'timeStamp', { value: performance.now() });
      document.querySelector('canvas').dispatchEvent(event);
      draw(30);
    }
    return mini.frame().view.zoom;
  }
  const alike = (a, b) => {
    const [p, q] = [a, b].map((list) => list.map((v) => v - total(list) / list.length));
    const sum = (u, v) => total(u.map((x, i) => x * v[i]));
    return sum(p, q) / Math.sqrt(sum(p, p) * sum(q, q));
  };
  for (const [sig, print, tc] of [
    ['632', 'clocks', 'c3.2.1_t6.2.4'],
    ['o', 'clocks', 'c5.3.1_t3.0.1'],
    ['3*3', 'clocks', 'c2.1.0_t2.1.0'],
    ['*442', 'clocks', 'c2.1.1.0_t2.0.r1.1'],
    ['22x', 'pebbles', ''],
  ]) {
    const patch = { sig, tc, print, chart: 'plane', camera: { ball: half }, paused: false, playing: true, rate: 4 };
    await page.evaluate(turn, [patch, 200]);
    const onto = { chart: 'riemann', playing: false, paused: true };
    const { center, radius } = await page.evaluate(turn, [onto, 3]);
    const place = from(center, 0.45 * radius, 1);
    // Squares of three pixels, and of six times as many from near by.
    async function squares(fine) {
      const at = (i, u) => (3 * ((i % 24) - 12) + ((u % 6) + 0.5) / 2) * fine;
      const spots = range(576 * 36).map((n) => {
        const [i, u] = [Math.floor(n / 36), n % 36];
        return [place[0] + at(i, u), place[1] + at(Math.floor(i / 24), Math.floor(u / 6))];
      });
      const colors = (await page.evaluate(read, spots)).map(lightOf);
      return range(576).flatMap((i) => mean(colors.slice(36 * i, 36 * i + 36)));
    }
    const afar = await squares(1);
    assert.ok(Math.abs((await page.evaluate(zoomIn, place)) - 6) < 0.01, 'six times as near');
    const close = await squares(6);
    const share = total(afar) / total(close);
    const said = `small ${print} of ${sig} ${tc} are alike to ${alike(afar, close)}, with ${share} of the light`;
    assert.ok(alike(afar, close) > 0.9 && Math.abs(share - 1) < 0.4, said);
    if (process.env.TELL) console.log(said);
  }
  // Nor does it leap when Play goes over a wall. That is on the projective disc, whose rim has such copies too. How much
  // each picture differs from the one before, by the rim, until two of them have gone over one.
  function changes(patch) {
    const { center, radius } = (mini.change(patch), draw(60).pose);
    const gl = document.querySelector('canvas').getContext('webgl2');
    const fine = gl.drawingBufferWidth / innerWidth;
    const side = Math.round(0.14 * radius * fine);
    const middle = [(center[0] + 0.9 * radius) * fine, gl.drawingBufferHeight - center[1] * fine];
    const [x, y] = middle.map((v) => Math.round(v - side / 2));
    const [steps, walls] = [[], []];
    let last;
    while (walls.length < 2 && steps.length < 1200) {
      const { home } = draw();
      const rgba = new Uint8Array(4 * side * side);
      gl.readPixels(x, y, side, side, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      const change = last?.reduce((sum, v, i) => sum + Math.abs(v - rgba[i]), 0) / rgba.length;
      last = rgba;
      if (change >= 0) (home.join() === '1,0,0,0,1,0,0,0,1' ? steps : walls).push(change);
    }
    return { usual: Math.max(...steps), walls };
  }
  for (const [sig, print, tc] of [
    ['632', 'pebbles', ''],
    ['*632', 'quotient', ''],
    ['o', 'clocks', 'c5.3.1_t3.0.1'],
  ]) {
    const patch = { sig, tc, print, chart: 'proj', paused: true, playing: true, rate: 1 };
    const { usual, walls } = await page.evaluate(changes, patch);
    const said = `small ${print} of ${sig} change by ${walls} at walls, and by ${usual} at most elsewhere`;
    // (0.89 to 0.97 of the most elsewhere, and 1.19 and 1.26 on two of the three with a swatch that goes home too)
    assert.ok(walls.length === 2 && Math.max(...walls) < 1.1 * usual, said);
    if (process.env.TELL) console.log(said);
  }

  // The mark of a point is light with a dark line around it over every print, on a phone too.
  const lightness = (color) => {
    const [r, g, b] = lightOf(color);
    return 116 * Math.cbrt(Math.max(0.0089, 0.2126 * r + 0.7152 * g + 0.0722 * b)) - 16;
  };
  const phone = await open('#k=*642&marks=1', { device: 'pixel-10', deviceScaleFactor: 2 });
  // The lightness of the picture around a place, with how far from it each pixel is.
  async function around([x, y]) {
    const steps = range(33 * 33).map((i) => [(i % 33) / 2 - 8, Math.floor(i / 33) / 2 - 8]);
    const pixels = await phone.evaluate(
      read,
      steps.map(([dx, dy]) => [x + dx, y + dy]),
    );
    return pixels.map((color, i) => ({ tone: lightness(color), far: Math.hypot(...steps[i]) }));
  }
  const litOf = (pixels) => pixels.filter(({ tone }) => tone > 85).length / 4;
  for (const sig of ['*642', '*237', '3333', '442', '*532', '22i', '*5.'])
    for (const { id: print } of prints) {
      // The jets need a while before they reach the marks.
      const show = (patch) => (mini.change(patch), draw(patch.print === 'jets' ? 240 : 3).pose);
      const { matrix, center, radius } = await phone.evaluate(show, { sig, print });
      const { G, marks } = surface(sig);
      const { id, fromModel, edge } = load('#k=' + sig).chart;
      const back = G.inverse(matrix);
      const spots = marks.points
        .map(({ at }) => apply(back, at))
        .filter((p) => id !== 'globe' || p[2] > 0) // the half that faces us
        .map((p) => fromModel(p))
        .filter((z) => edge(z) > 0.3 && Math.hypot(...z) * radius < 200)
        .map(([x, y]) => [center[0] + radius * x, center[1] - radius * y]);
      assert.ok(spots.length > 0, sig);
      for (const spot of spots) {
        const pixels = await around(spot);
        const within = (r) => pixels.filter(({ far }) => far < r).map(({ tone }) => tone);
        const step = Math.max(...within(3)) - Math.min(...within(8));
        const light = litOf(pixels);
        assert.ok(step > 50, `a mark on ${print} of ${sig} is only ${step} lighter than its line`);
        assert.ok(light > 16, `a mark on ${print} of ${sig} has ${light} square pixels`);
      }
    }
  // It shrinks with the pattern. The same corner in the middle of the disc, and far out.
  const { G, marks } = surface('*642');
  const sizes = [];
  for (const r of [0, 0.7]) {
    const matrix = mul(G.lift(marks.points[0].at), G.slide(2 * Math.atanh(r)));
    const view = { sig: '*642', print: 'clocks', camera: { pose: { matrix } } };
    const { center, radius } = await phone.evaluate(show, view);
    sizes.push(litOf(await around([center[0] - r * radius, center[1]])));
  }
  assert.ok(sizes[1] > 9 && sizes[1] < sizes[0] / 2, `marks of ${sizes} square pixels`);
  // On a ball they go by the largest copies in sight. With the farthest point in front those are at its rim.
  {
    const { scene, chart } = load('#k=*442&chart=riemann');
    const view = { sig: '*442', print: 'clocks', chart: 'riemann', camera: { ball: half } };
    const { matrix, center, radius } = await phone.evaluate(show, view);
    const far = ([x, y]) => Math.hypot(x, y);
    const spots = copiesOf(scene, scene.marks.points[0].at, far, 9)
      .map(({ p }) => apply(scene.G.inverse(matrix), p))
      .filter((p) => far(p) > 5)
      .map((p) => chart.fromModel(p, half))
      .filter((z) => far(z) < 0.95)
      .map(([x, y]) => [center[0] + radius * x, center[1] - radius * y]);
    assert.ok(spots.length > 3, `${spots.length} marks by the rim of a ball`);
    const lights = [];
    for (const spot of spots)
      lights.push((await around(spot)).filter(({ tone, far }) => tone > 60 && far < 5).length / 4);
    const said = `marks by the rim of a ball have ${lights} square pixels`;
    if (process.env.TELL) console.log(said);
    assert.ok(Math.min(...lights) > 3.5, said);
  }
  console.log(
    'Mini prints OK. Quotient paints the pieces of the surface, Pebbles its stones, and all show the marks.',
  );
});
