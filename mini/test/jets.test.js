// prints/jets.js and its folder. The nozzles, their inks, the fluid and its film.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { AGE, PERIOD, young } from '../clock.js';
import { homeOf } from '../fold.js';
import { TAU, apply, azimuth, compose, dot, mod, placeOf, range, total } from '../math.js';
import { imagesOf, nozzles } from '../prints/jets/nozzles.js';
import { withPage } from '../prints/jets/page.js';
import { clocksOf } from '../prints/jets/time.js';
import { walkGLSL } from '../prints/jets/walk.js';
import { surface } from '../surface.js';
import { assign } from '../time-color.js';
import { functionsOf } from './glsl.js';
import { close, jets } from './kit.js';

test('every feature of the catalog has a jet, and each jet stands in the tile', () => {
  for (const sig of catalog) {
    const s = withPage(surface(sig));
    const tc = assign(s);
    const jets = nozzles(s, tc);
    assert.deepEqual(new Set(jets.map((j) => j.feature)), new Set(s.features), sig);
    for (const jet of jets) {
      const copies = imagesOf(s, tc, jet);
      assert.ok(copies.flatMap((c) => [...c.place, ...c.copy]).every(Number.isFinite), sig);
      const [x, y, u, v] = copies[0].place;
      const f = 1 / (1 + (s.G.curvature * (x * x + y * y)) / 4);
      const p = apply(s.world, [x * f, y * f, 2 * f - 1]);
      assert.ok(
        s.walls.every((w) => dot(p, w.normal) <= 1e-5),
        sig,
      );
      assert.ok(Math.abs(Math.hypot(u, v) - 1) < 1e-9, sig);
      assert.ok(
        [x, y].every((z, i) => z > s.low[i] && z < s.low[i] + s.span[i]),
        sig + ' has a jet off its page',
      );
    }
  }
});

test('a jet of a corner makes one plume with its image, or stands alone where mirrors would split the two', () => {
  const s = withPage(surface('*642'));
  const plain = assign(s);
  const timed = { ...plain, shifts: plain.shifts.map((w) => w.with(1, 0.5)) };
  for (const tc of [plain, timed]) {
    for (const jet of nozzles(s, tc).filter(({ push }) => push)) {
      const [[x, y], ...others] = imagesOf(s, plain, jet).map((c) => c.place);
      const scale = 1 / (1 - (x * x + y * y) / 4) / jet.radius;
      const gaps = others.map(([u, v]) => Math.hypot(u - x, v - y) * scale).sort((a, b) => a - b);
      if (tc === plain) assert.ok(gaps.shift() < 2.6);
      // Six radii to the next plume, or a little less where a thin jet was widened.
      assert.ok(gaps[0] > 5.4 && gaps[0] < 6.1, `${gaps}`);
    }
  }
});

test('a jet that makes one stream with its image sees the mirror between them, and no other jet has one', () => {
  const told = { corner: 0, mirror: 0 };
  for (const sig of [...catalog, '*(12)(12)(12)']) {
    const s = withPage(surface(sig));
    const { G, walls } = s;
    const plain = assign(s);
    const timed = { ...plain, shifts: plain.shifts.map((w) => w.with(1, 0.5)) };
    // The clock at every wall, or the inks at every other one.
    const inked = { ...plain, shifts: plain.shifts.map((w, i) => (i % 2 ? w : w.with(0, 0.5))) };
    for (const tc of [plain, timed, inked]) {
      const whole = walls.filter((_, i) => !tc.shifts[i][0] && !tc.shifts[i][1]);
      for (const { feature, frame, radius, push, mirror } of nozzles(s, tc)) {
        const home = homeOf(s, frame);
        // How far the nearest mirror is. The one beside the cusp of *23i has the jet blow against it, and
        // needs no more than that.
        const mirrors = whole.map(({ inward }) => inward).filter((inward) => G.hand(inward) < 0);
        const gap = (inward) => G.dist(placeOf(home), placeOf(compose(inward, home)));
        const near = Math.min(...mirrors.map(gap)) / 2;
        const paired = push && near < 1.7 * radius && feature.order !== Infinity;
        const [ahead, aside, off] = mirror;
        assert.equal(!!(ahead || aside), !!paired, `${sig} has a ${feature.kind} that is told of a mirror`);
        if (!paired) continue;
        close({ H: Math.asinh, E: (a) => a, S: Math.asin }[G.kind](off), near, sig, 1e-6);
        assert.ok(ahead > 0, `${sig} has a ${feature.kind} that looks at its mirror`);
        told[feature.kind]++;
        const there = placeOf(homeOf(s, compose(frame, G.slide(near, azimuth([-ahead, -aside])))));
        assert.ok(
          Math.min(...walls.map((w) => Math.abs(dot(w.normal, there)))) < 1e-6,
          sig + ' leads astray',
        );
      }
    }
  }
  assert.ok(told.corner > 90 && told.mirror > 15, JSON.stringify(told));
});

test('the jets of a corner stand beside a mirror, with a light in the middle of each flower', () => {
  for (const sig of ['*642', '*442', '*333', '*532', '*882', '632', '2*32']) {
    const s = withPage(surface(sig));
    const tc = assign(s);
    const [jets, lights] = [1, 0].map((pushes) => nozzles(s, tc).filter(({ push }) => +!!push === pushes));
    for (const { feature, frame, radius, usual, rhythm } of jets) {
      // A nozzle is as wide at a thin jet as at the others.
      close(usual, Math.max(...jets.map((jet) => jet.radius)));
      const away = Math.min(...s.walls.map((w) => Math.abs(dot(w.normal, placeOf(frame))))) / radius;
      if (feature.kind === 'corner' && (s.kind !== 'S' || feature.order > 2))
        assert.ok(away > 0.5 && away < 1.3, `${sig} has a jet ${away} radii off`);
      const [light, ...others] = lights.filter((jet) => jet.rhythm === rhythm);
      assert.ok(light && !others.length && light.frame === feature.home);
    }
    // A wall that moves the clock would split a light.
    const timed = { ...tc, shifts: tc.shifts.map((w) => w.with(1, 0.5)) };
    assert.ok(nozzles(s, timed).every((jet) => jet.push));
  }
});

test('no more than four copies of jets reach one place, as many as the list of a texel holds', () => {
  for (const sig of catalog) {
    const s = withPage(surface(sig));
    const tc = assign(s);
    const scale = (x, y) => 1 / Math.max(1e-4, 1 + (s.G.curvature * (x * x + y * y)) / 4);
    const copies = nozzles(s, tc).flatMap((jet) =>
      imagesOf(s, tc, jet).map(({ place: [x, y] }) => ({ x, y, reach: 2.7 * jet.radius })),
    );
    const side = range(64).map((i) => (i + 0.5) / 64);
    const [u, v] = [0, 1].map((k) => side.map((t) => s.low[k] + t * s.span[k]));
    for (const a of u) {
      for (const b of v) {
        // As nearby() has it, on the coarsest grid of the flow.
        const texel = (Math.hypot(...s.span) / 96 / 2) * scale(a, b);
        const gap = ({ x, y }) => Math.hypot(a - x, b - y) * Math.sqrt(scale(a, b) * scale(x, y));
        if (s.G.kind === 'H' && a * a + b * b > 3.8) continue;
        assert.ok(copies.filter((c) => gap(c) < c.reach + texel).length <= 4, sig);
      }
    }
  }
});

test('the features take the inks in the order of the symbol, wherever the polygon starts', () => {
  for (const sig of catalog) {
    const numbers = surface(sig).features.map((f) => f.number);
    const sorted = numbers.toSorted((a, b) => a - b);
    assert.deepEqual(numbers, sorted, sig);
  }
  const inks = (hash) => jets(hash).uniforms;
  // Four corners, each with a jet and the light in the middle of its flower.
  assert.deepEqual(inks('#k=*2222').slots, [0, 1, 2, 3, 0, 1, 2, 3]);
  // A single crosscap has three jets, in an ink each.
  assert.deepEqual(inks('#k=x').slots, [0, 1, 2]);
  // A symmetry of two colors shifts two inks, also with a delay. A timing alone
  // keeps all of them.
  for (const token of ['c2.0.0.1', 'c2.0.0.1_t2.0.0.1']) {
    const { slots, planes, tones } = inks('#k=*642&tc=' + token);
    assert.deepEqual([slots.slice(0, 3), planes, tones.length], [[0, 1, 0], 2, 12]);
  }
  const { slots, planes, tones } = inks('#k=*642&tc=t2.0.0.1');
  assert.deepEqual([slots.slice(0, 3), planes, tones.length], [[0, 1, 2], 1, 48]);
});

// The fluid reads across a wall at the home of each texel. A home outside the page
// answers with the ink of its border, and iff, iif, of, oof and 2f* blew up.
test('the page of a surface holds its whole cell, funnels and lunes included', () => {
  const typed = ['fx', 'f*', '*66', 'ooooooooo', 'ooooooi', '(75)(30)(99)f', 'f*(50)(99)(99)'];
  for (const sig of [...catalog, ...typed]) {
    const scene = withPage(surface(sig));
    const { G, walls, vertices, low, span, limit, project } = scene;
    // Up a cusp it ends before infinity, but never before a corner. A ball was cut there on ooooooo. Nor does
    // it go on beyond that, where the flow of a wide cell can run away. When it went on to a far corner in a
    // cell with a funnel, the flow of the last two of these did.
    const corners = vertices.filter((v) => !v.ideal).map((v) => Math.hypot(...project(v)) ** 2);
    const open = vertices.length < walls.length;
    if (G.kind === 'H') close(limit, open ? 3.8 : Math.max(3.8, ...corners), sig);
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

test('a place of the ink finds its home by the far corner of a wide cell too', () => {
  let layout;
  const codes = {};
  const { draw, scene, tc, uniforms } = jets('#k=ooooooo&tc=', {
    made: (name, text) => (codes[name.slice(0, 6)] = text),
    seen: (target, _, name) => name.startsWith('finish') && ({ layout } = target),
  });
  draw();
  const given = { ...uniforms, ...layout };
  // The shader of the lookup gives the texel of a place, which it would write into it.
  const text = codes[''].replace('void main() {', 'vec4 seam(vec2 uv) { vec4 result;');
  const { seam } = functionsOf(
    text.replaceAll('return;', 'return result;').replace(/}\s*$/, 'return result; }'),
    given,
  );
  const { width, height } = layout.lookup;
  const look = { textureSize: () => [width, height], textureLod: (_, p) => seam(p) };
  const { home } = functionsOf(codes.finish, { ...given, ...look });
  const page = withPage(scene);
  const { G, low, span, project, world } = page;
  let [all, astray] = [0, 0];
  for (const { frame, radius } of nozzles(page, tc).filter(({ push }) => push))
    for (const i of range(144)) {
      const around = G.slide(0.2 * radius * (1 + (i % 9)), (i * TAU) / 16);
      const place = placeOf(homeOf(page, compose(homeOf(page, frame), around)));
      const p = { v: project(place).map((x, k) => (x - low[k]) / span[k]) };
      assert.ok(home(p, {}), 'a place in the cell has a home');
      const [x, y] = p.v.map((u, k) => low[k] + u * span[k]);
      const f = 1 / (1 + (G.curvature * (x * x + y * y)) / 4);
      const there = placeOf(homeOf(page, G.lift(apply(world, [x * f, y * f, 2 * f - 1]))));
      all++;
      astray += G.dist(place, there) > radius / 4;
    }
  // With a lookup as fine as the flow 13 of them got a home up to 13 radii off, and a ball lacked a piece.
  assert.ok(all > 2000 && astray <= 3, `${astray} of ${all} places are led astray`);
  // On other surfaces the ink has the lookup of the flow, for a finer one would take a card up to 59 MB.
  const wide = {};
  const seen = ({ layout }, _, name) => (wide[name] = layout?.lookup.width);
  jets('#k=*642&tc=', { seen }).draw();
  assert.equal(wide['finish(past[0]>0. ? laid(p,0.) : read(kept,p))'], wide['press(p)']);
});

test('three inks take more pages of the ink and none of the flow', () => {
  const grid = (hash) => jets(hash).draw({ pixels: 240 }).grid;
  const plain = grid('#k=**&tc=t6.0.0.1');
  const color = grid('#k=**&tc=c3.0.0.1_t6.0.0.1');
  assert.equal(color.simRes, plain.simRes);
  assert.ok(color.dyeRes > plain.dyeRes);
  assert.ok(color.dyeRes <= 1280);
});

test('the sheet of ink follows the view, and a coarser one waits for a margin', () => {
  const { draw, live } = jets('#k=*642');
  const count = live();
  const sizes = [];
  for (const pixels of [300, 630, 650, 600, 520, 500, 900, 1100, 1500, 9000, 1500, 1000, 800, 100]) {
    const { grid, dye } = draw({ pixels });
    assert.equal(dye.width, grid.dyeRes);
    // A sheet that is out of use gives its memory back.
    assert.equal(live(), count);
    sizes.push(grid.dyeRes);
  }
  assert.deepEqual(sizes, [640, 640, 800, 800, 800, 640, 1024, 1280, 1600, 2048, 2048, 1280, 1024, 640]);
  // While the fluid stands still a zoom has nothing to add.
  const rest = (pixels) => draw({ delta: 0, paused: true, pixels }).grid.dyeRes;
  assert.deepEqual([rest(9000), rest(100)], [640, 640]);
});

test('the texels of the ink are squares, as long as both sides of a page have room', () => {
  for (const sig of ['*642', '3333', '*23i', '**', 'o', '*532']) {
    const { draw } = jets('#k=' + sig + '&tc=');
    const { span } = withPage(surface(sig));
    for (const pixels of [300, 900, 1700, 3000]) {
      const { width, height } = draw({ pixels }).dye;
      assert.ok(Math.max(width, height) <= 2048 && !(width % 2) && !(height % 2));
      const [x, y] = [width, height].map((n, i) => n / span[i]); // to a unit of length
      // The longer side stops at the limit, and the shorter one may go on.
      if (Math.max(width, height) < 2048) assert.ok(Math.abs(x / y - 1) < 0.01, sig);
      const enough = (0.99 * pixels) / Math.max(...span);
      assert.ok((x > enough || width === 2048) && (y > enough || height === 2048), sig);
    }
  }
});

test('every picture gets one step of the fluid, and a paused launch runs for a while first', () => {
  let halves = 0;
  const seen = (...[, , name]) => (halves += name.startsWith('vec3(push'));
  for (const paused of [false, true]) {
    const { draw } = jets('#k=*642', { seen });
    const picture = (delta, paused = false) => {
      const before = halves;
      draw({ delta, paused });
      return (halves - before) / 2;
    };
    // That takes three seconds of the pattern at once.
    if (paused) assert.deepEqual([picture(0, true), picture(0, true)], [180, 0]);
    for (let i = 0; i < 3600; i++) assert.equal(picture(1 / 60), 1);
    // Another screen still runs the fluid at the same speed.
    const slower = range(720).map(() => picture(1 / 72));
    assert.ok(Math.max(...slower) === 1 && Math.abs(total(slower) - 600) <= 1);
    assert.deepEqual(new Set(range(60).map(() => picture(1 / 10))), new Set([6]));
  }
});

test('after a change of the nozzles a page that is paused flows on until its older ink has gone', () => {
  let steps = 0;
  const { draw } = jets('#k=*442', { seen: (_, __, name) => (steps += name === 'press(p)') });
  // How many steps of the flow so many pictures take. There are four quarters to a stretch, and two steps.
  const taken = (pictures, options) => {
    const before = steps;
    range(pictures).forEach(() => draw(options));
    return (steps - before) / 2;
  };
  assert.equal(taken(60), 60);
  const paused = { delta: 0, paused: true };
  assert.equal(taken(20, paused), 0);
  assert.equal(taken(500, { ...paused, nozzle: 0.5 }), 6 * 60);
  // It stops where the page goes on by itself.
  taken(30, { ...paused, nozzle: 0.7 });
  assert.equal(taken(10, { nozzle: 0.7 }), 10);
  assert.equal(taken(20, { ...paused, nozzle: 0.7 }), 0);
});

test('the rhythms of the jets go on unbroken for days, in the digits of a shader', () => {
  for (const day of [0, 1, 30]) {
    const long = day * 86400 + 4321.5;
    assert.equal(young(12.5), 12.5);
    assert.ok(young(long) < 2 * AGE * PERIOD);
    assert.ok(young(long) >= AGE * PERIOD || long < AGE * PERIOD, 'the jets wake only once');
    const periods = (long - young(long)) / PERIOD;
    assert.ok(Math.abs(periods - Math.round(periods)) < 1e-6, 'the clock comes round with them');
    // The lengths that source.js asks for, in seconds.
    for (const length of [4.6, 5.03, 6.32, 7.9, 11.22, 20.5, 1.1]) {
      const rounds = (seconds) => (seconds / PERIOD) * (Math.round((PERIOD / length) * AGE) / AGE);
      const apart = rounds(long) - rounds(young(long));
      assert.ok(Math.abs(apart - Math.round(apart)) < 1e-6, `${length} s after ${day} days`);
    }
  }
});

test('a picture of another size comes from the same sheet of ink', () => {
  const draws = [];
  const { draw } = jets('#k=*642', { seen: (target, inputs) => draws.push({ target, inputs }) });
  for (let i = 0; i < 25; i++) draw();
  const { kept } = draws.at(-1).inputs;
  const { dye } = draw({ pixels: 900 });
  const { target, inputs } = draws.at(-1);
  assert.deepEqual([target.texture, inputs.kept], [dye.texture, kept]);
  assert.ok(kept.width < dye.width);
});

// A graphics card that notes the moment in seconds that each sheet belongs to, on the clocks of
// its own pages, and asks whether everything that is put together belongs to one moment. In a
// view where time turns round that is the law of the picture and of its flow.
function clockwork(hash) {
  const period = (seconds) => Math.abs(PERIOD * (seconds / PERIOD - Math.round(seconds / PERIOD)));
  const moment = new Map();
  const count = {};
  const pulls = [];
  const times = []; // of the pictures in a view where time turns round
  const reel = []; // of the sheets on film
  const cut = new Set(); // the pictures, which leave out thin ink
  const weights = []; // of the pictures, over the ones before
  let longest = 0;
  // The pull grows until the end of the film leads to its start. In the first tick there is none.
  const grows = () =>
    pulls.every((pull, i) => pull === 1 / (pulls.length - i) || (!pull && 3 * i < pulls.length));
  function seen(target, inputs, name = '') {
    const at = ({ buffer }) => moment.get(buffer) ?? NaN; // nothing yet, which agrees with everything
    const agree = (a, b, what) => assert.ok(!(period(a - b) > 1e-9), `${what} of ${hash}: ${a} and ${b}`);
    const { velocity, seconds, shot, ahead, mirrored, sum, dt, far } = inputs ?? {};
    count[name] = (count[name] ?? 0) + 1;
    if (dt) agree(at(far), seconds - dt, 'the far pressure');
    // The other jets carry the flow with the wind of the middle of a stretch.
    if (dt && mirrored) {
      const middle = 4 * dt * (Math.ceil(seconds / (4 * dt) - 1e-6) - 0.5);
      agree(at(mirrored) + middle, PERIOD * sum, 'the wind that carries the flow');
    }
    if (seconds != null) moment.set(target.buffer, seconds);
    else if (velocity) moment.set(target.buffer, at(velocity));
    if (name === 'farOf(p)') moment.set(target.buffer, at(inputs.surplus));
    if (name === 'hold(p)') {
      pulls.push(inputs.pull);
      agree(at(shot) + PERIOD * ahead, at(velocity), 'the last tick');
    }
    if (name.startsWith('blown')) {
      moment.set(target.buffer, at(shot) + PERIOD * ahead);
      if (mirrored) agree(at(shot) + PERIOD * ahead + at(mirrored), PERIOD * sum, 'the wind');
    }
    if (name === 'read(kept,p)') {
      moment.set(target.buffer, at(inputs.kept));
      reel.push(at(inputs.kept));
      if (cut.has(inputs.kept)) cut.add(target);
    }
    if (/laid|meet|read\(kept/.test(name))
      assert.equal((target.width / target.layout.side[0]) % 2, 0, `a page of ${hash} has odd texels`);
    // How strong both inks are round about. With half as many texels to a page the border of two balls
    // jumped for single pictures ten times as often.
    const [columns, rows] = target.layout?.side ?? [];
    if (name === 'spread(p)')
      assert.equal(Math.max(target.width / columns, target.height / rows), 128, `the small sheet of ${hash}`);
    if (!/laid|meet/.test(name)) return;
    // Each walk leads to the moment of its sheet, through the middle of each stretch of time.
    const { kept, later, past, future, winds, newest, clocks = [0, 0] } = inputs;
    agree(at(kept) + PERIOD * clocks[0], seconds - total(past), 'the ink that is laid');
    if (later) agree(at(later) + seconds + total(future), PERIOD * clocks[1], 'the ink that is caught');
    if (later && inputs.show) {
      times.push(seconds);
      weights.push(inputs.weight);
    }
    assert.ok(!cut.has(kept) && !cut.has(later), 'ink flows on without its thin part');
    cut[inputs.show ? 'add' : 'delete'](target);
    assert.ok(seconds < 0.17 || moment.has(kept.buffer), 'a walk leads to an empty sheet');
    for (const [way, lengths] of [[-1, past], ...(later ? [[1, future]] : [])]) {
      let end = seconds;
      for (const [i, length] of lengths.entries()) {
        assert.ok(2 * i < winds.buffers.length || !length, `${hash} has a wind too few`);
        const wind = winds.buffers[mod(newest + way * i, winds.buffers.length)];
        const middle = at({ buffer: wind }) - end - (way * length) / 2;
        if (length && middle) assert.ok(period(middle) < 0.0175, `a wind of ${hash}`);
        end += way * length;
      }
      longest = Math.max(longest, total(lengths));
    }
  }
  const { draw, ...rest } = jets(hash, { seen });
  function picture(options) {
    const shot = draw(options);
    assert.ok(cut.has(shot.dye), 'a picture has its thin ink');
    return shot;
  }
  return {
    ...rest,
    draw: picture,
    count,
    pulls,
    grows,
    times,
    weights,
    reel,
    period,
    longest: () => longest,
  };
}

test('a walk finds the wind of each stretch in its own layer, back from that of now and ahead', () => {
  const nothing = () => [0, 0, 0, 0];
  for (const newest of range(11)) {
    let layers;
    const { laid, coming } = functionsOf(walkGLSL, {
      ...{ past: range(6).fill(1), future: range(6).fill(1), seconds: 0, winds: 0, newest, lookup: 0 },
      ...{ textureLod: (_, [x, y, layer]) => (layers.push(layer), nothing()), textureSize: () => [1, 1] },
      ...{ listAt: nothing, swift: () => false, drift: () => [0, 0], flowUV: (p) => p, home: () => true },
      ...{ lay: nothing, over: nothing, pressed: nothing, pageAt: nothing, ball: () => 0, shiftAt: () => 0 },
    });
    for (const [walk, way] of [
      [laid, -1],
      [coming, 1],
    ]) {
      layers = [];
      walk([0, 0], 0);
      const seen = range(6).map((i) => mod(newest + way * i, 11));
      assert.deepEqual(layers, [newest, ...seen], `the wind of now in layer ${newest}`);
    }
  }
});

test('the steps of a walk end at the same parts of a stretch, however much of it has gone by', () => {
  // A walk through one wind, slow, fast or fast beside a nozzle. Only how long its steps are counts, and which share
  // of the ink of a whole one each of them gives.
  let [size, steps, shares] = [];
  const past = [0, 0, 0, 0, 0, 0];
  const nothing = () => [0, 0, 0, 0];
  function lay(...step) {
    steps.push(step[5]);
    shares.push(step[6]);
    return nothing();
  }
  for (const m of [1, 7, 8, 11]) {
    const { period: stretches } = clocksOf({ m, time: [0], rev: [0] });
    const stretch = PERIOD / stretches;
    const { laid } = functionsOf(walkGLSL, {
      ...{ past, stretch, seconds: 0, listAt: () => [1, 0, 0, 0], lay, textureSize: () => [1, 1] },
      // In a stretch a fast wind goes one and a half texels of the lookup, and less than one in half of it.
      ...{ swift: () => size === 1 / 240 },
      ...{ drift: (v, p, time) => [size < 1 / 59 ? (1.5 * time) / stretch : 0, 0] },
      ...{ over: nothing, pressed: nothing, pageAt: nothing, flowUV: nothing, textureLod: nothing },
      ...{ home: () => true, ball: () => 0, shiftAt: () => 0, lookup: 0, winds: 0, newest: 0 },
    });
    // A picture at 60 or 120 a second need not come at a quarter of a stretch.
    for (const step of range(120 * PERIOD)) {
      const now = ((step + 1) * stretches) / (120 * PERIOD);
      past[0] = (now - Math.ceil(now) + 1) * stretch;
      for (const [whole, most] of [
        [stretch, 1],
        [1 / 60, 2],
        [1 / 240, 8],
      ]) {
        [size, steps, shares] = [whole, [], []];
        laid([0, 0], 0);
        assert.ok(steps.length <= most && steps.every((part) => part > 0 && part < 1.2 * size), `${steps}`);
        let left = past[0];
        for (const part of steps) close((left -= part) / size, Math.round(left / size));
        close(left, 0);
        // Together they give the ink of the time that has gone by. A stretch that had only begun gave all of its ink,
        // and so the mouths of the jets shimmered in every other picture.
        close(total(shares) * size, past[0]);
      }
    }
  }
});

test('where time turns round, two moments of the ink and of the flow add up to a turn of the clock', () => {
  // Two mirrors of ** a part of the period apart use every division.
  const most = range(11).map((i) => `**&tc=t${i + 2}.r0.r1.0`);
  const few = ['t2.0.0.r0', 't2.0.0.r1', 't4.r1.0.r2', 't12.r5.r5.r5'].map((tc) => '*642&tc=' + tc);
  for (const hash of [...most, ...few]) {
    const { draw, count, grows, times, weights, reel, period, longest, live, tc } = clockwork('#k=' + hash);
    draw();
    const fields = live();
    let pictures = 0;
    while (draw().solved < 1) assert.ok(pictures++ < 60);
    assert.ok(grows(), 'pulls');
    // The last picture of the flow stays while the ink is filmed, to the end of its fifth period.
    // The pattern then goes on from there.
    close(reel.at(-1), 30);
    assert.ok(times.at(-2) < 18.1 && period(times.at(-1) - times.at(-2)) < 1e-9);
    // From then on a picture is one pass and a small one, and every other one has a wind to find.
    const before = { ...count };
    for (let i = 0; i < 1500; i++) draw();
    // It goes on at the usual pace, and does not make up for the time of the solve.
    const last = times.slice(-1500);
    assert.ok(
      last.every((t, i) => !i || Math.abs(t - last[i - 1] - 1 / 60) < 1e-9),
      hash,
    );
    const passes = Object.keys(count).filter((name) => count[name] > before[name]);
    assert.deepEqual(passes.sort(), ['blown(p)+caught(p)', 'meet(p)', 'spread(p)']);
    for (const name of ['meet(p)', 'spread(p)']) assert.equal(count[name] - before[name], 3000, name);
    assert.ok(count['blown(p)+caught(p)'] - before['blown(p)+caught(p)'] < 900);
    assert.ok(longest() < 0.172, `${hash} walks for ${longest()} s`);
    // After a change of the nozzles all of the ink on film is laid anew, two sheets at a picture or
    // fewer larger ones, while the pattern goes on and each picture lies thinly over the last one.
    // Then all is as before, with no sheet more.
    const old = { ...count, sheets: reel.length };
    const pause = reel.at(-1) - reel.at(-2);
    const sheets = Math.round((3 * PERIOD) / pause);
    const takes = Math.ceil((sheets * clocksOf(tc).divisions) / 2);
    range(takes + 60).forEach(() => draw({ nozzle: 1 }));
    const laid = [...range(takes).fill(0.2), ...range(60).fill(1)];
    assert.deepEqual(weights.slice(-takes - 61), [1, ...laid], hash);
    const anew = reel.slice(old.sheets - 1);
    anew.slice(1).forEach((time, i) => close(time - anew[i], pause, hash));
    close(anew.at(-1) - anew[0], 3 * PERIOD, hash);
    assert.equal(count['meet(p)'] - old['meet(p)'], 2 * (takes + 60));
    assert.equal(live(), fields);
  }
  // A paused launch is solved too, and the picture then follows the zoom.
  const { draw, weights } = clockwork('#k=*642&tc=t2.0.0.r0');
  let pictures = 0;
  while (draw({ delta: 0, paused: true }).solved < 1) assert.ok(pictures++ < 100);
  const width = (pixels) => draw({ delta: 0, paused: true, pixels }).dye.width;
  assert.deepEqual([width(300), width(900), width(300)], [1024, 2048, 1024]);
  // One of another size has nothing to lie over.
  weights.length = 0;
  for (const pixels of [900, 900, 300, 300]) draw({ delta: 0, nozzle: 0.9, pixels });
  assert.deepEqual(weights, [1, 0.2, 1, 0.2]);
});

test('the flow does not know of the size of the nozzles, and a change of it lays the ink alone anew', () => {
  for (const token of ['t2.0.0.r0', 't4.r1.0.r2']) {
    const { draw, count, weights, live } = clockwork('#k=*642&tc=' + token);
    while (draw().solved < 1);
    const [solved, fields] = [count['freed(p)'], live()];
    for (const nozzle of [0.1, 0.75, 1]) assert.ok(draw({ nozzle }).solved === 1 && weights.at(-1) < 1);
    assert.deepEqual([count['freed(p)'], live()], [solved, fields]);
  }
  // A view that opens with small ones has all its ink from them.
  const { draw, weights } = clockwork('#k=*642&tc=t2.0.0.r0');
  while (draw({ nozzle: 0.2 }).solved < 1);
  range(400).forEach(() => draw({ nozzle: 0.2 }));
  assert.ok(weights.every((weight) => weight === 1));
});

test('with delays alone the fluid flows on, with a pass for each picture and each sheet that is kept', () => {
  for (const hash of ['#k=*642&tc=t2.0.0.1', '#k=**&tc=t7.0.0.1', '#k=**&tc=t11.0.0.2']) {
    const { draw, count, tc } = clockwork(hash);
    for (let i = 0; i < 1200; i++) assert.equal(draw().solved, 1);
    const stretches = clocksOf(tc).period / 360; // in a step
    assert.equal(count['freed(p)'], Math.ceil(4 * 1200 * stretches));
    const kept = Math.floor(1200 / Math.floor(5 / stretches));
    assert.equal(count['finish(past[0]>0. ? laid(p,0.) : read(kept,p))'], 1200 + kept);
  }
});

test('each clock that a copy can have has a page, and nothing else does', () => {
  for (const hash of [
    '*642&tc=t2.0.0.1',
    '*642&tc=t4.2.0.2',
    '*442&tc=t2.0.0.r0',
    '*642&tc=t2.0.0.r1',
    '*642&tc=t4.r1.0.r2',
    '**&tc=t12.r1.r5.0',
  ]) {
    let layout;
    const { tc } = jets('#k=' + hash, { seen: (target) => (layout ??= target.layout) });
    // Walk from home over the walls until they lead to no new tick or direction.
    const clocks = new Set(['0,1']);
    for (const clock of clocks) {
      const [tick, way] = clock.split(',');
      for (const [, delay, turn] of tc.shifts)
        clocks.add(mod(Math.round(tick * turn + delay * tc.m), tc.m) + ',' + way * turn);
    }
    const { divisions, phases, first } = layout;
    const delay = (id) => (id % divisions) / divisions + (id < divisions ? 0 : first);
    const pages = range(phases).map(
      (id) => (Math.round(delay(id) * tc.m) % tc.m) + (id < divisions ? ',1' : ',-1'),
    );
    assert.deepEqual(pages.sort(), [...clocks].sort(), hash);
  }
});
