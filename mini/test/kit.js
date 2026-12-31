// What the tests share. A view comes from a link, as on the page. Under it stand a
// canvas and a hand, or a graphics card that only notes what it is asked to do.
import assert from 'node:assert/strict';
import { charts } from '../charts.js';
import { homeOf } from '../fold.js';
import { TAU, apply, compose, dot, inv, mul, placeOf, range } from '../math.js';
import { meter } from '../meter.js';
import { COLORS } from '../palette.js';
import { withPage } from '../prints/jets/page.js';
import { viewer } from '../viewer.js';
import { decode } from '../viewer/link.js';
import { update } from '../viewer/state.js';
import { functionsOf } from './glsl.js';

// In CSS pixels, the laptop first. They are those of tools/lib/devices.mjs.
export const screens = [
  { width: 1705, height: 1082 },
  { width: 1376, height: 894 },
  { width: 1376, height: 900 },
  { width: 443, height: 771 },
  { width: 448, height: 875 },
];
export const example = { H: '*642', E: 'o', S: '*532', strip: '22i', rosette: '5.' };
export const sampleFor = ({ kind }) => example[kind];
export const load = (hash) => update({}, decode(hash));
// The charts as a surface shapes them. On a tube the log-radial disc reaches farther than on most.
export const shaped = charts.map(({ on, ...chart }) => {
  const { scene, tc } = load('#k=' + (chart.id === 'log' ? 'ff' : sampleFor(chart)));
  return { ...chart, ...on?.(scene, tc) };
});

// What a hand moves in a chart, the matrix of the view or the turn of a ball that the model lies on, and the space
// that this is a motion of.
export const heldBy = ({ ball }, pose) => (ball ? pose.ball : pose.matrix);
export const spaceOf = ({ chart, scene }) => (chart.ball ?? scene).G;

// A rosette has the group and the cell of a ball that has a second pole.
export const ballOf = (sig) => sig.replace(/^(\*?)(\d*)\.$/, (_, star, n) => star + n + n || '1');

// Numbers and lists of them agree when they differ by a small part of their size.
export const same = (a, b, error = 1e-8) =>
  [a].flat().every((x, i) => Math.abs(x - [b].flat()[i]) <= error * (1 + Math.abs(x)));
export const close = (a, b, label = '', error) => assert.ok(same(a, b, error), `${label} ${a} ≠ ${b}`);

// What a path does to the points of the cell.
export const along = ({ frame, motion }, seconds) => compose(frame, motion(seconds), inv(frame));

// What Quotient paints at a frame of the cell, by the steps of its shader: the hue, light (1) or
// deep (−1), how far the nearest ray, seam and cut are, for a short way, and how much room two sides
// that meet in a cusp leave there. Beyond the waist of a funnel there is only how far that is.
export function pieceAt({ G, tiles: { entry, list } }, frame) {
  let p = apply(entry, placeOf(frame));
  let side = G.hand(frame);
  let tile = list[0];
  for (let i = 0, n = 0; i < tile.sides.length; i++) {
    const { line, to, motion } = tile.sides[i];
    if (dot(line, p) < 1e-6 * Math.max(1, p[2])) continue;
    if (!motion) return { cut: dot(line, p) };
    assert.ok(n++ < 50, 'the walk comes to an end');
    p = apply(motion, p);
    side *= G.hand(motion);
    tile = list[to];
    i = -1;
  }
  const along = ([x, y]) => x * p[0] + y * p[1];
  const [ray] = tile.rays.toSorted((a, b) => along(b) - along(a));
  const off = ray ? ray[2] * (ray[0] * p[1] - ray[1] * p[0]) : Infinity;
  const inside = tile.sides.map(({ line }) => -dot(line, p));
  const [seam, cut] = [inside.slice(0, 3), inside.slice(3)].map((list) => Math.min(...list));
  const rooms = tile.sides.slice(0, 3).flatMap(({ line: [x, y, z] }, i, { length }) => {
    const j = (i + 1) % length;
    const [u, v, w] = tile.sides[j].line;
    const isCusp = G.curvature < 0 && Math.abs(z * w - x * u - y * v - 1) < 1e-4;
    return isCusp ? [Math.asinh(inside[i]) + Math.asinh(inside[j])] : [];
  });
  const room = Math.min(...rooms);
  return { hue: tile.hue, side: side * Math.sign(off), ray: Math.abs(off), seam, cut, room };
}

// What Pebbles paints in the middle of a frame of the cell, by the steps of its shader: the ink
// of the stone, and how far inside its outline that is, in inradii. Outside it the gap is below 0.
// Also the ink of the next one, and how much farther away that is.
export function stoneAt({ G, inradius }, { stones, stoneCount, across }, frame) {
  const p = placeOf(frame);
  const n = COLORS.length;
  const weight = (d) => d ** -16;
  let others = weight(across);
  let [first, second] = [{ d: Infinity }, { d: Infinity }];
  for (let i = 0; i < 4 * stoneCount; i += 4) {
    const site = stones.slice(i, i + 3);
    const far = G.curvature < 0 && site[2] < 0 ? Math.log(-dot(site, p)) : G.dist(p, site);
    const stone = {
      d: Math.max(0.01, far / inradius),
      ink: G.hand(frame) > 0 ? stones[i + 3] % n : Math.floor(stones[i + 3] / n),
    };
    others += weight(Math.max(stone.d, first.d));
    if (stone.d < first.d) [first, second] = [stone, first];
    else if (stone.d < second.d) second = stone;
  }
  const gap = (0.75 * others ** (-1 / 16) - first.d) / 1.75;
  return { ink: first.ink, gap, next: second.ink, farther: second.d / first.d };
}
// The outline of the stone around a middle, as frames on it in so many directions.
export function outlineOf(scene, uniforms, middle, count) {
  const step = 0.02 * scene.inradius;
  return range(count).map((i) => {
    const place = (r) => mul(middle, scene.G.slide(r, (i * TAU) / count));
    const inside = (r) => stoneAt(scene, uniforms, homeOf(scene, place(r))).gap > 0;
    let low = 0;
    while (inside(low + step)) low += step;
    for (let half = step / 2; half > step / 1e4; half /= 2) if (inside(low + half)) low += half;
    return place(low);
  });
}

// Numbers at random that are the same in every run.
export function dice(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// The page without its screen and its controls: the viewer, opened at a link, over a canvas that hears what
// a hand does. Time goes on by whole pictures, 60 a second or as many as asked for.
export function stand(
  hash,
  { width, height } = screens[0],
  { hz = 60, configure = () => {}, draw = () => {} } = {},
) {
  globalThis.location = new URL(hash, github);
  globalThis.history = { replaceState: (_, title, link) => (location.hash = link) };
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: width,
    clientHeight: height,
    getBoundingClientRect: () => ({ left: 10, top: 20 }),
  });
  let synced = 0; // how often the controls had to catch up
  const app = viewer(canvas, { configure, draw }, () => synced++);
  // Count how many radians counterclockwise the hand turns the view.
  const { turn } = app.eye;
  let turned = 0;
  app.eye.turn = (point, angle) => {
    turned -= angle;
    turn(point, angle);
  };
  const complaint = app.open();
  let now = 100;
  // Take so many pictures, and give the record of the last one.
  function step(n = 1) {
    let picture;
    while (n--) picture = app.step((now += 1000 / hz), { at: now, dt: 1 / hz, drawHz: hz });
    return picture;
  }
  // An event at the middle of the canvas, or at so many pixels from it.
  function send(type, { at: [x, y] = [0, 0], time = now, ...details } = {}) {
    const event = Object.assign(new Event(type), { deltaX: 0, deltaY: 0, deltaMode: 0, ...details });
    Object.assign(event, { clientX: 10 + width / 2 + x, clientY: 20 + height / 2 + y });
    Object.defineProperty(event, 'timeStamp', { value: time });
    canvas.dispatchEvent(event);
  }
  // What fingers do from now on, as [ms, type, id, x, y], and then so many ms more. An event
  // is 8 ms old before the page hears of it, as on an iPad. It gives the record of every picture,
  // and when that was.
  function touch(events, more = 0, pointerType = 'touch') {
    const shots = [];
    const start = now;
    const list = [...events];
    const end = list.at(-1)[0] + 8 + more;
    while (now - start < end) {
      while (list.length && list[0][0] + 8 <= now - start + 1000 / hz) {
        const [ms, type, pointerId, ...at] = list.shift();
        send('pointer' + type, { pointerId, pointerType, button: 0, at, time: start + ms });
      }
      shots.push({ ...step(), ms: now - start });
    }
    return shots;
  }
  return { ...app, complaint, step, send, touch, turned: () => turned, synced: () => synced };
}
// Fingers as `touch` takes them. Each is a function from ms to a place, [x, y] from the middle
// of the canvas, and lifts after so many ms. An iPad tells 120 places a second, on half pixels
// and at whole ms.
export function fingers(ways, lifts, rate = 120) {
  const events = ways.flatMap((way, i) => {
    const lift = [lifts].flat()[i] ?? [lifts].flat()[0];
    const times = Array.from({ length: Math.ceil((lift * rate) / 1000) }, (_, k) =>
      Math.floor((k * 1000) / rate),
    );
    const say = (ms, type) => [ms, type, i + 1, ...way(ms).map((x) => Math.round(2 * x) / 2)];
    return [...times.map((ms) => say(ms, ms ? 'move' : 'down')), say(lift, 'up')];
  });
  return events.sort((a, b) => a[0] - b[0]);
}

// The Jets of a link on a card that draws nothing. It tells of every pass by its
// target and its inputs, and knows what was given to all and how many fields are in use.
// Nothing may use a field that was given back.
export function jets(hash, { seen = () => {}, made = () => {} } = {}) {
  const { scene, print, tc } = load(hash);
  const { span } = withPage(scene);
  let live = 0;
  const uniforms = {};
  const gpu = {
    field(width, height, options, old) {
      if (old?.width === width && old.height === height) return old;
      old?.release();
      const texture = { live: true }; // a copy of the field shares it
      const buffers = range(options?.layers ?? 1).map(() => ({}));
      const release = () => (live--, (texture.live = false));
      return (live++, { width, height, ...options, texture, buffers, buffer: buffers[0], release });
    },
    load: ({ width, height }) => gpu.field(width, height),
    mipmap: ({ mipmaps }) => assert.ok(mipmaps, 'only a field with mip levels can be shown'),
    pass(code, given) {
      Object.assign(uniforms, given);
      const [, name = ''] = code.match(/pack\((.*),turn\)/) ?? [];
      made(name, code);
      return (target, inputs) => {
        for (const { texture } of [target, ...Object.values(inputs)].filter(Boolean))
          assert.ok(texture?.live ?? true, name);
        seen(target, inputs, name);
      };
    },
  };
  const advance = print.create(gpu, scene, tc);
  // One picture, with the cell so many pixels long.
  const draw = ({ delta = 1 / 60, paused = false, nozzle = 0.8, pixels = 300, step } = {}) => {
    const scale = pixels / Math.max(...span);
    const shot = advance({ delta, step, paused, nozzle, scale });
    const { dye } = shot.uniforms;
    assert.ok(dye.texture.live, 'the picture is gone');
    return { ...shot, dye };
  };
  return { draw, scene, tc, uniforms, live: () => live };
}

// What the picture of the landing's flow depends on, a line of numbers each: the jets, and what the functions of
// the shaders that move the flow make of smooth sheets beside a dozen of them. No wording counts.
export function fluidMark() {
  let code, layout;
  const { uniforms } = jets('', {
    made: (name, text) => name.startsWith('vec3(push') && (code = text),
    seen: (target) => (layout = target.layout),
  });
  // A sheet is a number here, and what a look at it gives are waves. A step is a second long, or a change of
  // the drag would hardly show.
  const sheets = { velocity: 1, shot: 2, mirrored: 3, far: 4, surplus: 5 };
  const read = (sheet, [x, y]) => range(4).map((k) => Math.sin(sheet + k + 9 * x - 7 * y));
  const moment = { dt: 1, seconds: 4, ahead: 0, sum: 0.5, pull: 0.5 };
  const given = { ...uniforms, ...layout, ...sheets, ...moment, read, listAt: (p) => flow.nearby(p) };
  const flow = functionsOf(code, given);
  const { low, span, side } = layout;
  const spots = range(12).map((i) => {
    const at = uniforms.places.slice(4 * i, 4 * i + 2);
    const [u, v] = at.map((x, k) => (x + 0.02 - low[k]) / span[k]);
    return [(u + (i % side[0])) / side[0], v / side[1]]; // on the pages in turn
  });
  const names = ['nearby', 'moved', 'early', 'late', 'fall', 'surplusOf', 'farOf', 'hold'];
  const lines = {
    ...Object.fromEntries(
      ['jets', 'rhythms', 'slots', 'owners', 'places', 'copies'].map((n) => [n, uniforms[n]]),
    ),
    push: spots.map((p) => flow.push(p, [0, 0])),
    ...Object.fromEntries(names.map((name) => [name, spots.map((p) => flow[name](p))])),
  };
  const short = (x) => +x.toPrecision(5);
  return Object.entries(lines)
    .map(([name, list]) => [name, ...list.flat().map(short)].join(' '))
    .join('\n');
}

export const github = 'https://yaroslavvb.github.io/orbiflow/orbiflow-mini/';
export const space = 'https://7af71966-39c9-4879-b3ff-f2dc1d227d9d.spacesheep.app/';
export const tick = 1000 / 60;
// The record of one moving picture, as the page hands it to the account.
export function record(id, now, hz = 60) {
  return {
    id,
    now,
    active: true,
    action: 'pan',
    beat: { nominalMs: 1000 / hz, hz, div: hz / 60, drawHz: 60, refresh: Math.round((now * hz) / 1000) },
    gpu: { simRes: 160, dyeRes: 640, renderW: 800, renderH: 600 },
    refused: [],
    cpuMs: 4,
    work: { ms: 9, done: now + 9 },
    step: 8,
    blur: 8,
    view: {
      ...{ sig: '*642', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, hash: 'k=*642&print=jets' },
      playing: false,
    },
  };
}

// A visit on a wire in memory.
export function visit(url, { webdriver = false, userAgent, process, disabled = false } = {}) {
  const wire = [];
  const sendBeacon = (_, body) => wire.push(body) > 0;
  const env = Object.assign(new EventTarget(), {
    process,
    performance,
    location: new URL(url),
    navigator: { webdriver, userAgent, sendBeacon },
  });
  if (disabled) env.localStorage = { getItem: (key) => (key === 'orbiflow.skipLog.disabled' ? '1' : null) };
  const { drawn, handed, leave: close, episodes } = meter('12345678', () => {}, env);
  // The graphics card answers for a picture when the next one is drawn.
  let last;
  function take(picture, ms = 0.5) {
    if (last) last.work.answered = true;
    drawn((last = picture));
    handed(picture.beat, ms);
    return picture;
  }
  return { record: take, close, episodes, wire, env };
}
