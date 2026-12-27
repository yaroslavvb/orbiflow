// The ways that a half-open figure is smeared along (gl3.js, figureWays; blur3.js, HULL_VS; gl3-printed.js, sweep), by the words that the card is handed, run in Node (_glsl-card.js).
//
// A picture of a turn is one drawing, as the figure stood in the middle of the exposure, and each pixel of it is smeared along the way that is told there. A closed figure tells its ways by its normals: what turns away is left where it was,
// and so the mesh is drawn out over all that it has passed. A sheet has an edge, and at a tip of it all the normals point one way: that was drawn where it was and where it is, and nowhere between. So the tip of the drawing had no way, and
// stood there as a sharp shard with black beside it, on nearly every surface that stands part of the way open (Sun 27 Dec 2026, with Alt and under a twist of two fingers). Now the border says itself what it sweeps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shader } from './_glsl-card.js';
import { eyeAt } from './_eye.js';
import { CELL, opening, shapeOf } from './_open-helpers.js';
import { makeModel, parseSignature } from '../src/model.js';
import { printFrame, printedUnfold } from '../src/printed-unfold.js';
import { WAYS_PROGRAM } from '../src/blur3.js';
import { createPrintPass, printedHullCamera } from '../src/gl3-printed.js';
import { torusCell } from '../src/torus-print.js';
import { torusSheet } from '../src/torus-unfold.js';

const SIZE = 120, HALF = SIZE / 2;

/** A card that keeps what is in its buffers, and draws triangles into a mask. put(p, n): where a corner comes to be, of the picture. */
function card() {
  const slots = { buffer: null, vao: null };
  let mask = null, put = null;
  function draw(numbers) {
    const { at, normal } = slots.vao, known = new Map(), corner = (i) => { if (!known.has(i)) { const [x, y, , w] = put(at.data.slice(3 * i, 3 * i + 3), normal.data.slice(3 * i, 3 * i + 3)); known.set(i, [(x / w + 1) * HALF, (y / w + 1) * HALF]); } return known.get(i); };
    for (let k = 0; k + 2 < numbers.length; k += 3) {
      const [a, b, c] = [corner(numbers[k]), corner(numbers[k + 1]), corner(numbers[k + 2])], all = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (!all) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)); y < Math.min(SIZE, Math.max(a[1], b[1], c[1]) + 0.5); y++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)); x < Math.min(SIZE, Math.max(a[0], b[0], c[0]) + 0.5); x++) {
        const px = x + 0.5, py = y + 0.5, u = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / all, v = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / all;
        if (u >= 0 && v >= 0 && u + v <= 1) mask[y * SIZE + x] = 1;
      }
    }
  }
  const own = {
    createBuffer: () => ({ data: null }), createVertexArray: () => ({ at: null, normal: null, tri: null }), bindVertexArray: (v) => { slots.vao = v; },
    bindBuffer: (to, b) => { if (to === 'ELEMENT_ARRAY_BUFFER') { if (slots.vao) slots.vao.tri = b; } else slots.buffer = b; },
    bufferData: (to, data) => { (to === 'ELEMENT_ARRAY_BUFFER' ? slots.vao.tri : slots.buffer).data = ArrayBuffer.isView(data) ? Array.from(data) : null; }, vertexAttribPointer: (i) => { if (i < 2) slots.vao[i ? 'normal' : 'at'] = slots.buffer; },
    drawElements: (mode, n) => { if (put) draw(slots.vao.tri.data.slice(0, n)); }, drawArrays: (mode, from, n) => { if (put) draw(Array.from({ length: n }, (_, i) => i)); },
  };
  const gl = new Proxy(own, { get: (t, k) => (k in t ? t[k] : /^[A-Z0-9_]+$/.test(String(k)) ? String(k) : () => null) });
  return { gl, program: { p: {}, u: new Proxy({}, { get: (t, k) => String(k) }) }, drawn(how, f, into = new Uint8Array(SIZE * SIZE)) { put = how; mask = into; f(); put = null; return into; } };
}
const M4 = (v) => [0, 4, 8, 12].map((k) => Array.from(v.slice(k, k + 4)));

/** The picture of a sheet that opens as it stands at three moments of a way from the one eye to the other: how many pixels of it there are (drawn), and of how many no way is told (bare), and was by the normals alone (before). */
function waysOf(shape, t, eyeOf) {
  const c = card(), pass = createPrintPass(c.gl, c.program, 3), hull = shader(WAYS_PROGRAM[0]), slot = () => ({ VP: new Float32Array(16), r: new Float32Array(3), u: new Float32Array(3) });
  const motion = pass({ shape, t, tile: 0, zoom: 1, cell: null }, eyeOf(0), 600, 600, () => {}, 600, { theme: null }), at = (x) => printedHullCamera(motion.frame, eyeOf(x), slot()), now = at(0), was = at(1);
  hull.set({ uVP: M4(now.VP), uVPs: M4(was.VP), uBall: [0, 0, 0, 0], uPrevBall: [0, 0, 0, 0], uBack: 0, uRight: Array.from(now.r), uUp: Array.from(now.u), uHalf: [HALF, HALF], uStepScale: 1 });
  const byCard = (uOut) => (aPos, aNrm) => { hull.set({ uOut }); return hull.run({ aPos, aNrm }).gl_Position; }, ways = c.drawn(byCard(-1), motion.draw);
  c.drawn(byCard(1), motion.draw, ways);
  const alone = ways.slice(), got = { drawn: 0, bare: 0, before: 0 };
  c.drawn(byCard(0), motion.sweep, ways);
  for (const x of [0.2, 0.5, 0.8]) {
    const { VP } = at(x);
    c.drawn((p) => [0, 1, 2, 3].map((j) => VP[j] * p[0] + VP[4 + j] * p[1] + VP[8 + j] * p[2] + VP[12 + j]), motion.draw).forEach((on, i) => {
      if (!on) return;
      // (the gather asks the four places about a pixel: a hair at the outline is no shard)
      const near = (of) => [i, i - 1, i + 1, i - SIZE, i + SIZE].some((k) => of[k]);
      got.drawn++; if (!near(ways)) got.bare++; if (!near(alone)) got.before++;
    });
  }
  return got;
}
/** The shape as it opens: the donut and the strip have ways of their own. */
function surface(name) {
  const model = makeModel(parseSignature(name));
  return name === 'o' ? torusSheet(model, torusCell(model, 'quotient')) : name === '**' ? printedUnfold(model, CELL) : shapeOf(opening(name).model);
}

test('a sheet that stands part of the way open has a way wherever it has been while the shutter was open, out to its tips: under a twist, and as it is taken along in its pane', () => {
  const twist = (x) => eyeAt(0.3 * x), along = (x) => eyeAt(0, [0.16 * x, -0.09 * x]);
  for (const eyeOf of [along, twist]) {
    const { drawn, bare, before } = waysOf(surface('fff'), 0.4, eyeOf), says = `${eyeOf === twist ? 'a twist' : 'Alt'}: of ${drawn} pixels ${bare} have no way, and ${before} had none by the normals alone`;
    assert.ok(drawn > 10000 && bare <= 1 && before > 15, says);
  }
});

test('what sweeps is all of the border, each stretch of it once: also where that is neither a side nor a mirror, past the waist of a funnel and at a cusp', () => {
  for (const name of ['fff', '23i', '**', 'o']) {
    const shape = surface(name), { round, opening } = shape.edges, { tri } = shape.mesh.at(0.5), border = new Map(), key = (a, b) => (a < b ? `${a} ${b}` : `${b} ${a}`);
    for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) { const e = key(tri[i + k], tri[i + ((k + 1) % 3)]); border.set(e, (border.get(e) || 0) + 1); }
    const alone = [...border].filter(([, n]) => n === 1).map(([e]) => e).sort(), told = Array.from({ length: round.length / 2 }, (_, i) => key(round[2 * i], round[2 * i + 1])).sort();
    assert.deepEqual(told, alone, `${name}: the edges that one triangle alone has`);
    assert.ok(round.length >= opening.ends.length, name);
  }
});

// (A figure on its way comes to face the eye by the shorter way round, and past half a turn that is another one: it leaps. That is old, and stays. But the shutter took the leap for no way at all, and drew that one picture sharp among smeared ones)
test('all of an exposure is on the side of the picture\'s own eye: where the figure leaps the way that it has come is as long as in the pictures about it, and what it looks like is what it did', () => {
  const slot = () => ({ VP: new Float32Array(16), r: new Float32Array(3), u: new Float32Array(3) }), px = ({ VP: m }, [x, y, z]) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [HALF * (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, HALF * (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]; };
  for (const name of ['3333', 'o3x', '532', 'oo']) {
    const shape = surface(name), { pos } = shape.mesh.at(0.6), points = [0, 0.2, 0.45, 0.7, 0.95].map((k) => { const i = 3 * Math.floor((k * pos.length) / 3); return pos.slice(i, i + 3); }), f = (eye) => printFrame({ shape, t: 0.6, tile: 0, zoom: 1, cell: null, eye }, 600, 600);
    const N = 120, eyes = Array.from({ length: N + 1 }, (_, i) => eyeAt(0, [0, 0], 9, (2 * Math.PI * i) / N)), at = (eye, own) => points.map((p) => px(printedHullCamera(f(own), eye, slot()), p)), far = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));
    // (from each eye to the next, each picture as it is drawn; and the way that the shutter has it come)
    const goes = eyes.slice(1).map((e, i) => far(at(eyes[i], eyes[i].q), at(e, e.q))), way = eyes.slice(1).map((e, i) => far(at(eyes[i], e.q), at(e, e.q))), leap = Math.max(...goes), usual = goes.slice().sort((a, b) => a - b)[N >> 1];
    assert.ok(leap > 6 * usual, `${name}: it leaps by ${leap.toFixed(1)} px, where it goes ${usual.toFixed(1)}`);
    assert.ok(Math.max(...way) < 2.5 * usual, `${name}: and no picture is smeared along more than ${Math.max(...way).toFixed(1)} px`);
    assert.deepEqual(at(eyes[7], eyes[7].q), at(eyes[7], null), name);
  }
});
