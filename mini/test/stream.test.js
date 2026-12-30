// prints/jets/stream.js, the ink of a jet, and where source.js lets it look. The functions of their shader run here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PERIOD } from '../clock.js';
import { homeOf } from '../fold.js';
import { blend, clamp, compose, dot, leastBy, minus, placeOf, range, sum, times } from '../math.js';
import { total, unit } from '../math.js';
import { functionsOf } from './glsl.js';
import { close, jets } from './kit.js';

let code;
jets('#k=*642', { made: (name, text) => name.startsWith('finish') && (code = text) });
const same = (p) => p;
// Two jets of a radius and a push of one, where p is the way from them, and a clock that is late.
const usual = {
  ...{
    jets: [1, 1, 0, 0, 1, 1, 0, 0],
    rhythms: [0, 1],
    owners: [0, 1],
    copies: [0, 0.2, 1, 1, 0, 0.2, 1, 1],
    places: [0, 0, 1, 0, 0, 0, 1, 0],
    mirrors: [0, 0, 1, 0, 0, 1],
  },
  ...{
    phases: 1,
    spotOf: same,
    ...{ side: [1, 1], span: [1, 1] },
    wayTo: same,
    grain: () => 0.04,
    clockAt: () => [0.3, 1],
  },
};
const shader = (given) => functionsOf(code, { ...usual, ...given });

test('what has passed under a nozzle has its ink, of the moment when it did', () => {
  const [speed, soft, began] = [20, 0.04, 10]; // radii a second, a texel in radii, and a moment
  const inkOf = (_, __, time) => [time, 1, 1];
  const mouth = () => [1, 1];
  const left = { v: 1 };
  for (const way of [1, -1]) {
    const [{ lay, over }, { lay: other }] = [way, -way].map((clock) =>
      shader({ nozzle: 0.2, inkOf, mouth, clockAt: () => [0.3, clock] }),
    );
    for (const y of [-1.1, -1, -0.98, 0, 0.5]) {
      for (let x = -1.5; x < 3; x += 0.01) {
        // A walk of some steps, as in walk.js.
        let [at, seconds, ink] = [x, began, [0, 0, 0, 0]];
        for (const dt of [1 / 90, 1 / 240, 1 / 60, 1 / 60]) {
          const from = at - speed * dt;
          const step = [[1, 0, 0, 0], [at, y], [from, y], way, seconds, dt, 1, left];
          assert.equal(other(...step)[3], 0, 'ink of a jet whose time goes the other way');
          [ink, at, seconds] = [over(ink, lay(...step)), from, seconds - way * dt];
        }
        // All steps together cover as much of a texel at the rim as the one that came nearest. What was
        // nearest before the first of them has its ink from the sheet that the walk leads to.
        const nearest = Math.hypot(Math.min(0, x), y);
        const rim = clamp((nearest - 1 + soft) / (2 * soft), 0, 1);
        const cover = at > 1e-9 ? 0 : 1 - rim * rim * (3 - 2 * rim);
        close(ink[3], cover, `the ink at ${x}, ${y}`);
        // It has the color of the moment when it was nearest.
        const taken = x - speed * (way * began + (0.5 - ink[0]) * PERIOD);
        if (ink[3] === 1) close(taken, Math.min(0, x), `the time at ${x}, ${y}`);
      }
    }
  }
});

test('where two balls overlap their inks melt into each other, in whatever order they stand in a list', () => {
  const { lay } = shader({
    nozzle: 1,
    wayTo: ([x, y], i) => [x, y - i], // the second one stands to the left
    inkOf: (_, i) => [i, 0, 0],
    mouth: () => [0.8, 1],
  });
  const colors = [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1].map((y) => {
    const here = [0, y];
    const [one, two] = ['1200', '2100'].map((text) =>
      lay([...text].map(Number), here, here, 1, 10, 0, 1, { v: 1 }),
    );
    close(one, two);
    assert.ok(one[3] > 0.9, 'the middle is covered');
    return one[0] / one[3];
  });
  assert.ok(colors[0] < 0.02 && colors.at(-1) > 0.98);
  colors.reduce((a, b) => (assert.ok(b > a && b - a < 0.4), b));
  close(colors[3], 0.5);
});

test('a small nozzle keeps its size, and a ball swells with the flash and is dark for half of a round', () => {
  // The first jet has the usual radius, and the second is a thin one.
  const given = { usual: 0.06, jets: [0.06, 1, 0, 0, 0.03, 1, 0, 0], progress: (_, time) => time };
  const round = range(1000).map((i) => i / 1000);
  // How wide each is, and how much ink it gives.
  function read(nozzle, id = 0) {
    const { mouth } = shader({ ...given, nozzle });
    return round.map((time) => mouth(id, time));
  }
  for (const size of read(0.2)) close(size, [0.27, 1]);
  // On the surface it is as large as that of the others.
  for (const size of read(0.2, 1)) close(size, [0.54, 1]);
  const ball = read(1);
  const wide = ball.map(([wide]) => wide);
  const [least, most] = [Math.min(...wide), Math.max(...wide)];
  assert.ok(least > 1.1 && most < 1.9 && most > 1.4 * least, `a ball of ${least} to ${most} radii`);
  // It is dark in the second half of a round, and at a smaller size for a shorter time.
  assert.deepEqual(
    [0, 200, 440, 510, 890, 950].map((i) => ball[i][1]),
    [1, 1, 1, 0, 0, 1],
  );
  const dark = (sizes) => 1 - total(sizes.map(([, ink]) => ink)) / round.length;
  const pauses = [0.2, 0.35, 0.5, 0.7, 1].map((nozzle) => dark(read(nozzle)));
  pauses.reduce((a, b) => (assert.ok(b > a + 0.005, `${pauses}`), b));
  assert.ok(pauses[0] === 0 && pauses[4] > 0.4 && pauses[4] < 0.5, `${pauses}`);
  // A thin jet has a thinner ball.
  read(1, 1).forEach((size, i) => close(size, ball[i]));
  // From one end of the slider to the other it only grows.
  const sizes = range(19).map((i) => read(0.1 + 0.05 * i)[250][0]);
  assert.ok(sizes.every((wide, i) => !i || wide > sizes[i - 1]));
});

// The first jet stands 1.3 radii below a mirror, and the second one is its image. At a corner they look along the
// mirror, and beside one by itself away from it.
const off = 1.3;
const both = {
  ...{ jets: [1, 1, 0, 0], rhythms: [0], owners: [0, 0], copies: [0, 0, 1, 1, 0, 0, 1, -1], copyCount: 2 },
  ...{ wayTo: ([x, y], i) => [x, y + (i ? -off : off)], inkOf: () => [1, 0, 0], usual: 1 },
};
const along = { ...both, places: [0, 0, 1, 0, 0, 0, 1, 0], mirrors: [0, -1, off] };
const away = { ...both, places: [0, 0, 0, -1, 0, 0, 0, 1], mirrors: [1, 0, off] };
const sizes = [0.1, 0.2, 0.4, 0.6, 0.8, 1];
// How far from the mirror the middle of a nozzle is.
const middle = (nozzle) => off * nozzle * (0.75 + 0.25 * nozzle);

test('beside a mirror a jet and its image give one stream at any size, and blow from the same places', () => {
  for (const pair of [along, away]) {
    // What a step of the flow gets from them beside the mirror.
    const flow = { listAt: () => [1, 2, 0, 0], dt: 1, seconds: 10 };
    const [small, large] = [0.2, 1].map((nozzle) =>
      shader({ ...pair, ...flow, nozzle }).push([0.2, 0.4], [0, 0]),
    );
    close(small, large);
    assert.ok(Math.hypot(...small) > 0.1, `a push of ${small}`);
    const wide = sizes.map((nozzle) => {
      const { lay, nearby } = shader({ ...pair, nozzle, progress: () => 0.07 });
      const inkAt = (list, at) => lay(list, at, at, 1, 0, 0, 1, { v: 1 })[3];
      // From one side of the mirror to the other there is no gap.
      const strip = range(121).map((i) => inkAt([1, 2, 0, 0], [0, i / 20 - 3]));
      const lit = strip.map((ink, i) => (ink > 0.5 ? i : -1)).filter((i) => i >= 0);
      assert.equal(lit.at(-1) - lit[0] + 1, lit.length, `a gap at a nozzle of ${nozzle}`);
      close(strip, strip.toReversed(), 'both sides are alike');
      // The list of a texel holds all that reach it.
      for (const at of range(900).map((i) => [(i % 30) / 5 - 3, Math.floor(i / 30) / 5 - 3]))
        close(inkAt(nearby(at), at), inkAt([1, 2, 0, 0], at), `the list at ${at}`, 0.02);
      return lit.length;
    });
    wide.reduce((a, b) => (assert.ok(b > a, `${wide}`), b));
  }
});

test('a small nozzle beside a mirror by itself is longer along its jet, and no wider', () => {
  const [line, none] = [away.mirrors, [0, 0, 1]];
  for (const nozzle of sizes) {
    const { fromNozzle } = shader({ nozzle });
    // How far a step ahead of the jet leads and one to its side.
    const step = (by, mirror) => minus(fromNozzle(by, mirror), fromNozzle([0, 0], mirror));
    const steps = (mirror) => [...step([1, 0], mirror), ...step([0, 1], mirror)];
    close(steps(none), [1, 0, 0, 1]);
    close(steps(line), [1 / (1 + off - middle(nozzle)), 0, 0, 1]);
    close(fromNozzle([middle(nozzle) - off, 0], line), [0, 0]);
    // What came from the mirror has the ink of the moment when it was in the middle.
    const inkOf = (_, __, time) => [-time * PERIOD, 1, 1];
    const { lay } = shader({ ...away, nozzle, inkOf, progress: () => 0.3, clockAt: () => [0, 1] });
    const [ago, , , ink] = lay([1, 0, 0, 0], [0, -off], [0, 0], 1, 0, 1, 1, { v: 1 });
    close(ago / ink, 1 - middle(nozzle) / off);
  }
});

// The place of the disc near another one at which a function of it is [0, 0].
function zeroOf(f, at, step) {
  for (let i = 0; i < 4; i++) {
    const [here, right, up] = [
      [0, 0],
      [step, 0],
      [0, step],
    ].map((by) => f(sum(at, by)));
    const [[a, b], [c, d]] = [right, up].map((there) => unit(minus(there, here), step));
    const whole = a * d - b * c;
    at = minus(at, [(d * here[0] - c * here[1]) / whole, (a * here[1] - b * here[0]) / whole]);
  }
  return at;
}
// The Jets of a surface with the functions of their shader, and every copy of a jet beside a mirror: its number,
// its place and radius, and the mirror as it sees it.
function mirrored(sig, given) {
  let code;
  const made = (name, text) => name.startsWith('finish') && (code = text);
  const { scene, uniforms } = jets(`#k=${sig}&tc=`, { made });
  const { jets: all, mirrors, copies, owners, places } = uniforms;
  const told = owners.map((id, i) => {
    const [ahead, aside, far] = mirrors.slice(3 * id, 3 * id + 3);
    const mirror = [ahead, copies[4 * i + 3] * aside, far];
    return { i, id, mirror, at: places.slice(4 * i, 4 * i + 2), radius: all[4 * id] };
  });
  const functions = functionsOf(code, { ...uniforms, ...given });
  return { scene, functions, told: told.filter(({ mirror }) => mirror[0] || mirror[1]) };
}

test('at every copy of a jet beside a mirror a very small nozzle stands on that mirror', () => {
  for (const sig of ['*642', '*532', '*442', '2*', '**', '*x', '*', 'f*']) {
    const { scene, functions, told } = mirrored(sig, { nozzle: 0.1 });
    const { G, walls, world } = scene;
    const { fromNozzle, seenFrom } = functions;
    for (const { i, at, mirror, radius } of told) {
      const [x, y] = zeroOf((z) => fromNozzle(seenFrom(z, i), mirror), at, 1e-3 * radius);
      const f = 1 / (1 + (G.curvature * (x * x + y * y)) / 4);
      const middle = placeOf(homeOf(scene, compose(world, G.lift([x * f, y * f, 2 * f - 1]))));
      const off = Math.min(...walls.map((w) => Math.abs(dot(w.normal, middle)))) / radius;
      assert.ok(off < 0.3, `${sig} has ink ${off} radii off a mirror`);
      // A jet that looks along the mirror has its ink straight beside it, and one that looks away behind it.
      const [ahead, aside] = mirror;
      const there = ahead > 0.7 ? [-1, 0] : unit([-ahead, -aside]);
      close(unit(seenFrom([x, y], i)), there, `${sig} has the ink of a jet elsewhere`, 1e-6);
    }
    assert.ok(told.length > 1, `${sig} ${told.length}`);
  }
});

test('a jet that leans away from its mirror and its image give one stream, and none reaches over to the other', () => {
  const given = { spotOf: same, side: [1, 1], span: [1, 1], grain: () => 0.02, clockAt: () => [0, 1] };
  for (const sig of ['*', 'f*'])
    for (const nozzle of sizes) {
      const { functions, told } = mirrored(sig, { ...given, nozzle, progress: () => 0.2 });
      const { fromNozzle, mouth, seenFrom, lay } = functions;
      const inkAt = (list, at) =>
        lay([...list.map(({ i }) => i + 1), 0, 0, 0].slice(0, 4), at, at, 1, 0, 0, 1, { v: 1 })[3];
      const [one] = told;
      const others = told.filter(({ i, id }) => i !== one.i && id === one.id);
      const image = leastBy(others, ({ at }) => Math.hypot(...minus(at, one.at)));
      const [mine, other] = [one, image].map(({ i, id, at, mirror, radius }) => {
        const middle = zeroOf((z) => fromNozzle(seenFrom(z, i), mirror), at, 1e-3 * radius);
        const way = seenFrom(middle, i);
        // The nozzle went back along the line of its jet, as far as its ball needs to reach its image.
        assert.ok(way[0] <= 0 && Math.abs(way[1]) < 1e-3, `${sig} has a nozzle of ${nozzle} at ${way}`);
        assert.ok(dot(mirror, [...way, 1]) < 1.45, `${dot(mirror, [...way, 1])} radii off`);
        // The front of a ball is still where it is when the ball stands in the place of its jet. Farther back
        // it would not reach the ink of the round before, and a dark seam would lie between the two.
        const [wide] = mouth(id, 0);
        if (nozzle > 0.7) assert.ok(fromNozzle([wide, 0], mirror)[0] < 1.02 * wide, `${sig} at ${nozzle}`);
        return middle;
      });
      // From the middle of the one to that of the other there is no gap.
      for (const t of range(41)) {
        const ink = inkAt([one, image], blend(mine, other, t / 40));
        assert.ok(ink > 0.5, `${sig} has a gap of ${ink} at a nozzle of ${nozzle}`);
      }
      for (const k of range(900)) {
        const at = sum(one.at, times(one.radius / 4, [(k % 30) - 15, Math.floor(k / 30) - 15]));
        if (dot(one.mirror, [...seenFrom(at, one.i), 1]) < -0.02)
          assert.equal(inkAt([one], at), 0, `${sig} ${at}`);
      }
    }
});

test('a dark nozzle wipes what passes, a ball swallows the ink of the other kind, and a light glows slowly', () => {
  // What is laid at a place so far from the middle, and what is left there of the rest.
  function lay({ nozzle, open = 1, x = 0, way = 1, push = 1, share = 1 }) {
    const look = { inkOf: () => [0.5, 0, 0], mouth: () => [1, open], jets: [1, push, 0, 0] };
    const left = { v: 0.8 };
    const laid = shader({ ...look, nozzle }).lay([1, 0, 0, 0], [x, 0], [x, 0], way, 0, 1 / 60, share, left);
    return [laid[3], left.v];
  }
  // The ink of a small nozzle has a clean side and lies over the rest, see over(). A ball covers it, but
  // for a trace.
  close(lay({ nozzle: 0.2 }), [0.8, 0.8]);
  close(lay({ nozzle: 0.2, x: 1.1 }), [0, 0.8]);
  const [ink, rest] = lay({ nozzle: 1 });
  assert.ok(ink > 0.79 && rest < 0.01 && Math.abs(ink + rest - 0.8) < 1e-6);
  for (const nozzle of [0.2, 0.5, 1]) {
    const [none, wiped] = lay({ nozzle, open: 0 });
    assert.ok(!none && wiped < 0.01, `${wiped} is left under a dark nozzle of ${nozzle}`);
  }
  // Where the time of a jet goes the other way.
  close(lay({ nozzle: 0.2, way: -1 }), [0, 0.8]);
  assert.ok(lay({ nozzle: 1, way: -1 })[1] < 0.01);
  // A light takes a quarter of a second, in steps of any length.
  const [glow] = lay({ nozzle: 1, push: 0 });
  assert.ok(glow > 0.05 && glow < 0.15, `${glow}`);
  close(lay({ nozzle: 1, push: 0, share: 0.5 })[0], glow);
});

test('the rim of a ball that a stream meets keeps still, whether a stretch of time is whole or has only begun', () => {
  const stretch = 1 / 30;
  const ball = {
    inkOf: () => [1, 1, 1],
    progress: () => 0.3,
    mouth: () => [1.35, 1],
    listAt: () => [1, 0, 0, 0],
  };
  const page = { home: () => true, textureSize: () => [1, 1], pressed: () => [0, 0, 0, 0], seconds: 10 };
  // The ink of a place in a stream of so many radii a second, with so much of the last stretch gone.
  function inkAt(x, speed, gone, nozzle) {
    const flow = { windOf: () => [speed, 0], drift: (v, p, dt) => [v[0] * dt, 0], swift: () => speed > 15 };
    const past = [gone * stretch, ...Array(5).fill(stretch)];
    return shader({ ...ball, ...page, ...flow, nozzle, stretch, past }).laid([x, 0], 0)[3];
  }
  // It went up and down by a tenth in every other picture, where a stream is slow. With half of the ink for
  // half of a stretch it would do so where a stream is faster.
  for (const nozzle of [0.8, 1])
    for (const speed of [1, 2, 4, 6, 12])
      for (const x of range(12).map((i) => -1 - i / 12)) {
        const [begun, whole] = [0.5, 1].map((gone) => inkAt(x, speed, gone, nozzle));
        assert.ok(Math.abs(begun - whole) < 0.06, `${begun} and ${whole} at ${x}, at a speed of ${speed}`);
      }
});

test('a page shows an ink as the copies with its shift do, white at first and then in bands of two tones', () => {
  // The two tones of ink 0 are red and green, and those of ink 1 green and red. White has some blue.
  const [red, green] = [
    [1, 0, 0],
    [0, 1, 0],
  ];
  const look = { tones: [red, green, green, red].flat(), shifted: (ink, by) => (ink + by) % 2 };
  const [here, shifted] = [0, 1].map((shift) => {
    const { inkOf } = shader({ ...look, slots: [1], copies: [1, 0, 1, 1], planes: 2, shiftAt: () => shift });
    return range(400).map((i) => inkOf(0, 0, i / 400));
  });
  // This copy shifts ink 1 on to ink 0, and on the page of the next shift it shows as ink 1 again.
  shifted.forEach(([x, y, z], i) => close(here[i], [y, x, z]));
  const most = [0, 1, 2].map((k) => Math.max(...here.map((color) => color[k])));
  assert.ok(most[0] > 0.95 && most[1] > 0.95 && most[2] > 0.5, `the tones and the white reach ${most}`);
  for (const [deep, light, white] of here) close(deep + light - white, 1);
});

test('a picture leaves out the thin ink of small nozzles, a kept sheet does not, and fresh ink is stronger', () => {
  const ink = (a) => [a / 2, a / 4, 0, a];
  const [kept, shown] = [0, 1].map((show) => shader({ show, nozzle: 0.2 }));
  for (const a of [0.04, 0.8]) close(kept.finish(ink(a)), ink(a));
  close(shown.finish(ink(0.04)), [0, 0, 0, 0]);
  close(shown.finish(ink(0.8)), ink(0.8));
  // That of balls fades away.
  close(shader({ show: 1, nozzle: 1 }).finish(ink(0.04)), ink(0.04));
  const strengths = [0.1, 0.3, 0.6, 0.9, 1].map((a) => shown.finish(ink(a))[3]);
  assert.equal(strengths[0], 0);
  assert.ok(strengths.every((s, i) => !i || s > strengths[i - 1]));
});

test('of two inks the one that shows more has the place, but balls give a start to what is round about', () => {
  // The ink that was laid is blue and the one that will be caught red. So strong are both round about.
  function at([blue, red], nozzle, about = [0.6, 0.6]) {
    const inks = { laid: () => [0, 0, blue, blue], coming: () => [red, 0, 0, red] };
    const read = () => [...about.map((a) => a * a), 0, 0];
    return shader({ ...inks, read, strong: 0, show: 1, dawn: 1, clocks: [0, 0], nozzle }).meet([0, 0]);
  }
  for (const nozzle of [0.2, 0.5, 1]) {
    for (const [blue, red] of [
      [0.5, 0],
      [0.5, 0.35],
      [0.9, 0.8],
    ]) {
      const [r, , b, a] = at([blue, red], nozzle);
      assert.ok(r < 1e-9 && b > 0.9 * blue && a === b, `${blue} beside ${red} gives ${r}, ${b}`);
      const [other, , none] = at([red, blue], nozzle);
      close([other, none], [b, r]);
    }
    // Where both are the same it goes over from the one to the other.
    const [r, , b] = at([0.8, 0.8], nozzle);
    close(r, b);
  }
  // Thin streams fall between the texels that tell what is round about. Where that had a say, pieces of them
  // came and went. The border of two balls has teeth without it, for both are nearly as strong there.
  close(at([0.9, 0.8], 0.2, [0, 1]), at([0.9, 0.8], 0.2));
  const [blues, reds] = [
    [0.7, 0.5],
    [0.5, 0.7],
  ].map((about) => at([0.8, 0.8], 1, about));
  close([blues[0], blues[2], reds[0], reds[2]], [0, 0.8, 0.8, 0]);
  // The small sheet has the squares of how strong both are.
  const small = { laid: () => [0, 0, 0.9, 0.9], coming: () => [0.8, 0, 0, 0.8], dawn: 1, clocks: [0, 0] };
  close(shader({ ...small, show: 0, nozzle: 1 }).meet([0, 0]), [0.81, 0.64, 0, 1]);
  // Thin old ink of either kind is left out where the nozzles are small.
  for (const inks of [
    [0.1, 0],
    [0, 0.1],
  ])
    close(at(inks, 0.2), [0, 0, 0, 0]);
});

test('a jet and its image look alike from both sides of the wall between them', () => {
  const { uniforms } = jets('#k=*442');
  const four = (list) => range(list.length / 4).map((i) => list.slice(4 * i, 4 * i + 4));
  const [places, copies] = [uniforms.places, uniforms.copies].map(four);
  const { aheadOf } = functionsOf(code, { ...uniforms, phases: 1 });
  let images = 0;
  for (const [i, a] of places.entries()) {
    for (const [j, b] of places.entries()) {
      if (uniforms.owners[i] !== uniforms.owners[j] || copies[i][3] <= copies[j][3]) continue;
      // They are images if the mirror half way between them turns the one direction into the other.
      const [u, v] = unit([b[0] - a[0], b[1] - a[1]]);
      const mirrored = (x, y) => [x - 2 * (x * u + y * v) * u, y - 2 * (x * u + y * v) * v];
      const [z, w] = mirrored(a[2], a[3]);
      if (Math.hypot(z - b[2], w - b[3]) > 1e-6) continue;
      images++;
      for (const time of [0, 0.4, 3.3]) {
        const [here, there] = [i, j].map((copy) => aheadOf(copy, time));
        close(mirrored(...here), there, 'a jet and its image', 1e-6);
      }
    }
  }
  assert.ok(images > 3);
});
