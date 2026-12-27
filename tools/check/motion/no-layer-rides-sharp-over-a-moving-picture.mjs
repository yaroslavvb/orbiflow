import { contextOf, pick } from '../../lib/devices.mjs';
import { readTaken, takeView } from '../../lib/sharp-layers.mjs';
import { LAYERS } from '../../../src/moving-layers.js';
import { baseFor, browser, errors, ok, section } from '../harness.mjs';

// ---- his note of Sat 26 Dec 2026, 13:41, of a slide after Unfold: "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?" Since 3 Dec twenty-five of his notes had each named
// one more layer that rode sharp over a blurred print. tools/sharp-layers.mjs reads the picture itself: in the middle of an even motion one still of the whole pane, against the mean, as light, of the sharp pictures
// that it went through. What keeps fine structure along the way that the mean has not has been through no exposure. Here are the few cells that matter most, his own first; the whole grid is the tool's.
//
// WRITTEN AHEAD OF ITS FIX: on the build of that day (493290e) every cell fails but those of the last two rows, and it passes once the lanes that mend them are joined: the edges at the end of Unfold; the names, what
// is chosen and a mark over a print; the marks on a sheet that opens; and Zip's names.
// (A zoom is asked for on the plane alone. The outline of a round chart, and what it cuts off, stands sharp under one: QUEUE.md, 17.)
const HIS = 'k=o3x&p=aAc.c0b&c=2_0_1_o0/2.4_0_2_x0/3.6_0_0&print=pebbles&v=0_-0.6934452593_1.4125851653_-1.3645567411&tab=surface&dec=0';
const CELLS = [
  ['his own surface at the end of Unfold, with the edges of its tiles', `${HIS}&unf=1`, ['scroll', 'turn']],
  ['a flat one there', 'k=2222&print=quotient&tab=surface&dec=0&unf=1', ['zoom']],
  ['his surface as it opens, with its marks', `${HIS}&unf=0.3`, ['scroll']],
  ['the disc with the names, two features chosen and the cut that they offer', 'k=3333&print=pebbles&dec=1', ['scroll'], 'choose:0,1'],
  ['the plane with the same', 'k=632&print=jets&dec=1', ['turn', 'zoom'], 'choose:0,1'],
  ['the Clocks on Riemann\'s sphere, with a mark', 'k=5•&chart=riemann&print=clocks&dec=0', ['scroll']],
  ['Zip it up, with its names', 'k=22i&print=quotient&tab=surface&dec=0&zip=1.5', ['scroll']],
  // (the hand that takes the whole picture along, Alt and a drag: src/place-hand.js. It passes only where what is laid over a ball goes through its shutter by how far the ball's middle went as well: src/lit-exposure.js, openShutter. Without that the names
  // stand there with 83 % of what a sharp picture has. What the ball's rim cuts off of the print is sharp in this motion as under a zoom, QUEUE.md, 17, and nothing is asked of the print's own canvas)
  ['the globe with its names and two features chosen', 'k=*532&chart=globe&print=pebbles&z=0.6&dec=1', ['place'], 'choose:0,1', '', '.chain-gl'],
  // (and these are right on every build: all of the one goes through the exposure, and over the other the check draws a ring that does not)
  ['a print with nothing over it', 'k=442&print=pebbles&marks=0&dec=0', ['scroll', 'zoom']],
  ['the same print', 'k=442&print=pebbles&marks=0&dec=0', ['scroll'], 'plant:0.6', '#planted'],
];

section('no layer rides sharp over a moving picture ("I thought there was a shared way of doing motion blur, or why do I keep finding new cases?")', async () => {
  // (his laptop's window, with one pixel to a CSS px: a still takes a quarter of the time, and what has no exposure has none at any density)
  const context = { ...contextOf(pick('laptop')[0]), deviceScaleFactor: 1, serviceWorkers: 'block' }, seen = new Map(), unknown = new Set(), todo = CELLS.slice();
  // (two views at a time: one is read while the browser draws the other)
  const some = async () => { for (let cell; (cell = todo.shift());) { const [, hash, motions, act = '', planted = ''] = cell; await takeView(browser, baseFor({ shipped: true }), { hash, motions, act }, { context, each: async (motion, got) => {
    for (const { name } of got.hidden || []) if (!LAYERS[name] && name !== planted) unknown.add(name);
    seen.set(cell[0] + motion, { note: got.note, errors: got.errors, places: got.note ? [] : readTaken(got).places.filter((p) => !p.edge) });
  } }); } };
  await Promise.all([some(), some()]);
  for (const [what, , motions, , planted, print] of CELLS) for (const motion of motions) {
    const { note, places: all } = seen.get(what + motion), places = all.filter((p) => p.by !== print), [p] = places;
    const more = note || (p ? `${places.length} places, the worst ${p.w} by ${p.h} px at ${p.x}, ${p.y} on ${p.by || 'no one layer'}, ${p.strong.toFixed(1)} L* over the mean, ${Math.round(100 * Math.min(1, p.kept))} % of what a sharp picture has there` : 'nothing was found');
    if (planted) ok(!note && places.some((q) => q.by === planted && q.kept > 0.5), `a ring that the check lays over ${what} is found, under a ${motion}`, more);
    else ok(!note && !p, `nothing rides sharp over ${what}, under a ${motion}`, more);
  }
  ok(!unknown.size, 'and every layer in sight has its row in src/moving-layers.js', [...unknown].join(' '));
  errors.push(...new Set([...seen.values()].flatMap((s) => s.errors || [])));
}, 60);
