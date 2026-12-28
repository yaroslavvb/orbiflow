// slide-within.test.js — a ball that Unfold has laid open, turned by a hand, goes through the shutter as it goes: what is seen of it in front along its way, what is seen of it from within along another, and the one over the other where both come
// by. globe-shutter.js in its own words, on pictures that are easy to reckon; which half a pixel shows the stage tells it (gl3.js, tellFar), and the page's own pictures are looked at by
// tools/check/unfold/an-open-ball-is-seen-from-within-as-it-is-from-without.mjs. His note of Sun 27 Dec 2026, 20:31, was of such a ball, ∗332 half open; until Mon 28 Dec each pixel went as the near half does.
import test from 'node:test';
import assert from 'node:assert/strict';

import { glsl, square } from './_glsl-lines.js';
import { FAR, GLOBE_GATHER, createGlobeShutter } from '../src/globe-shutter.js';
import { reachesFar } from '../src/open-wall.js';
import { backTo } from '../src/printed-unfold.js';
import { openSheet, pictureOn } from './_open-hand-helpers.js';
import { PLANES, apply, mul } from '../src/three-planes.js';

const [W, H] = [480, 360], TAPS = 64, about = ([x, y, z], a) => { const l = Math.hypot(x, y, z), [u, v, w] = [x / l, y / l, z / l], c = Math.cos(a), s = Math.sin(a), k = 1 - c; return [c + k * u * u, k * u * v - s * w, k * u * w + s * v, k * u * v + s * w, c + k * v * v, k * v * w - s * u, k * u * w - s * v, k * v * w + s * u, c + k * w * w]; };
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), out = (l) => (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055), GROUND = 0.08;

/**
 * A ball in the middle of an exposure in which a hand turns it by `angle` about `axis`. A picture of it is a function of a place on the screen, px, up is up: { half: 1, the near one, -1, the far one, 0, bare ground, ink: 0 to 1, cover: of a
 * soft px, how much of it is covered }. laid: is the page's ground under what is soft in front, as the stage has it?
 *   place(x, y, side, s)   where in that picture the shader has what is seen at (x, y) on that half when the part s of the exposure is still to come, -.5 to .5;  truly: where it is
 *   shows(x, y)            what the shader has a pixel show, 0 to 1;  light(x, y, under): what it shows by the light of 400 sharp ones, with the far sheet's ink told by under(x, y), where the near one lies over it too
 */
function exposed(sig, tile, by, { axis, angle }, picture, laid = true) {
  const S = openSheet(sig, { tile, size: [W, H], corner: [0, 0] }); S.parts.openHand.put({ by }); S.frames(2);
  const { told } = S, lies = (a) => pictureOn({ ...told, hand: { ...told.hand, by: mul(about(axis, a), told.hand.by) } }, 'S', S.pane), mid = lies(0), { back, now, then } = backTo(lies(angle / 2).f, mid.f), f = mid.f;
  const src = Object.assign(([u, v]) => { const { half, ink, cover = 1 } = picture(u * W, v * H), under = half > 0 && laid ? 1 - cover : 0, c = ink * cover + under * GROUND; return half ? [c, c, c, half > 0 ? cover + under : (cover * FAR) / 255] : [0, 0, 0, 0]; }, { size: [W, H] }), had = new Map(), size = [W, H].map((v) => Math.ceil(v / 16));
  const block = (i, j) => { const [k, l] = [i, j].map((v, n) => Math.max(0, Math.min(size[n] - 1, v))), key = k + size[0] * l; if (!had.has(key)) had.set(key, run('inBlock', [16 * k, 16 * l])); return had.get(key); };
  // (a small picture is read between its pixels)
  const blocks = Object.assign(([u, v]) => { const x = u * size[0] - 0.5, y = v * size[1] - 0.5, [i, j] = [x, y].map(Math.floor), [p, q] = [x - i, y - j]; return [0, 1, 2].map((k) => (1 - q) * ((1 - p) * block(i, j)[k] + p * block(i + 1, j)[k]) + q * ((1 - p) * block(i, j + 1)[k] + p * block(i + 1, j + 1)[k])).concat(1); }, { size });
  const said = { uSrc: src, uBlocks: blocks, uDoes: 0, uMarks: false, uBack: square(back), uNow: now, uThen: then, uInv: [1 / W, 1 / H], uSpan: [-0.5, 0.5], uTaps: TAPS, uTap: Array(TAPS).fill(1 / TAPS), uMuch: 1, uLinear: 0, uEncode: 1, uGround: [GROUND, GROUND, GROUND], gl_FragCoord: [0, 0, 0, 1] }, run = glsl(GLOBE_GATHER, said);
  const truly = (x, y, side, s) => { const u = ((2 * x) / W - 1 - f.shift[0]) / f.x, v = ((2 * y) / H - 1 - f.shift[1]) / f.y, r = u * u + v * v; if (r >= 1) return null; const [p, q, z] = apply(about(axis, -s * angle), [u, v, side * Math.sqrt(1 - r)]); return [(1 + f.shift[0] + p * f.x) * (W / 2), (1 + f.shift[1] + q * f.y) * (H / 2), side * z]; };
  return {
    mid: [(1 + f.shift[0]) * (W / 2), (1 + f.shift[1]) * (H / 2)], r: (f.x * W) / 2, truly,
    place: (x, y, side, s) => run('placeAt', [x, y], run('goesOn', [(2 * x) / W - 1, (2 * y) / H - 1], side), s).map((v, i) => v * [W, H][i]),
    shows(x, y) { said.gl_FragCoord = [x, y, 0, 1]; const [ink, , , a] = run('main').o; return ink + (1 - a) * GROUND; },
    light(x, y, under) { let sum = 0; for (let i = 0; i < 400; i++) { const s = (i + 0.5) / 400 - 0.5, a = truly(x, y, 1, s), b = truly(x, y, -1, s), near = a && a[2] > 0 && picture(a[0], a[1]), far = b && b[2] > 0 && under(b[0], b[1]); sum += lin(near?.half > 0 ? softly(near) : far?.half ? far.ink : GROUND); } return out(sum / 400); },
  };
}
/** What is seen of a soft px, over the page's ground. */
const softly = ({ ink, cover = 1 }) => ink * cover + GROUND * (1 - cover);
const FLIPPED = about([1, 0.2, 0], 2.6), TURNS = [{ axis: [1, 0, 0], angle: 0.3 }, { axis: [0.4, 0.3, 1], angle: 0.24 }, { axis: [0.2, -1, 0.7], angle: 0.34 }, { axis: [0, 0, 1], angle: 0.25 }], levels = (a, b) => 255 * Math.abs(a - b);
const NOTHING = { half: 0, ink: 0 };
/** Every family of balls. (test/open-ball.test.js) */
const FAMILIES = ['332', '*332', '3*2', '432', '*432', '532', '*532', '33', '*44', '3*', '3x', '223', '*223', '2*3'];

test('each place of a turned ball goes its own way, on either half of it, and bends as it does', () => {
  let apart = 0;
  for (const turn of TURNS) {
    const { mid: [cx, cy], r, place, truly } = exposed('*332', 0.7, FLIPPED, turn, () => NOTHING);
    for (const [a, d] of [[0.3, 0.2], [1.4, 0.55], [2.6, 0.8], [4.1, 0.9], [5.5, 0.7]]) for (const side of [1, -1]) for (const s of [-0.5, -0.25, 0.25, 0.5]) {
      const x = cx + d * r * Math.cos(a), y = cy + d * r * Math.sin(a), want = truly(x, y, side, s), other = truly(x, y, -side, s), got = place(x, y, side, s);
      if (truly(x, y, side, 0.5)[2] <= 0 || truly(x, y, side, -0.5)[2] <= 0) continue;
      assert.ok(Math.hypot(got[0] - want[0], got[1] - want[1]) < 0.35, `${turn.axis} by ${turn.angle}, at ${d} of the radius, ${side > 0 ? 'in front' : 'within'}, ${s}: at ${got.map((v) => v.toFixed(1))}, and it is ${want.slice(0, 2).map((v) => v.toFixed(1))}`);
      apart = Math.max(apart, Math.hypot(other[0] - want[0], other[1] - want[1]));
    }
  }
  assert.ok(apart > 25, `the two halves are up to ${apart.toFixed(0)} px apart`);
});

test('a pixel shows what comes by on the near half for as long as it is there, and what is seen within for the rest of the time: across a border, and under a line of three px', () => {
  const stripes = (x, y) => ({ half: -1, ink: 0.3 + 0.12 * Math.sin((x + 0.6 * y) / 9) });
  for (const [what, near] of [['a border', (x) => x > 262], ['a line', (x) => x > 236 && x < 239]]) for (const turn of [{ axis: [0.2, -1, 0.7], angle: 0.34 }, { axis: [0.1, 1, 0.1], angle: 0.3 }, { axis: [0, 1, 1.4], angle: 0.4 }]) {
    const { mid: [, cy], shows, light } = exposed('*332', 0.7, FLIPPED, turn, (x, y) => (near(x) ? { half: 1, ink: 0.85 } : stripes(x, y)));
    let most = 0, where = 0, moved = 0;
    for (let x = 190.5; x < 300; x += 3) { const y = Math.round(cy) + 30.5, got = shows(x, y), want = light(x, y, stripes), off = levels(got, want); moved = Math.max(moved, levels(want, near(x) ? 0.85 : stripes(x, y).ink)); if (off > most) [most, where] = [off, x]; }
    assert.ok(most < 9, `${what}, ${turn.axis}: ${most.toFixed(1)} levels off at ${where}`); assert.ok(moved > 40, `and the smear is a long one: ${moved.toFixed(0)}`);
  }
});

test('a thin line in front, which covers its px by half, goes as what is in front does, beside what is seen within as beside bare ground: for the page\'s ground is laid under it, by the picture\'s own depth', () => {
  // (in a small picture of a moment there is no other line than such a one. It was taken for what is not in front, and went the other way in those blocks of 16 px that had something of the far half in them: pale rectangles stood by the rim of ×, and
  // dashes over the edge of 3∗. Found in stills beside the truth, Mon 28 Dec 2026)
  const turn = { axis: [0.2, -1, 0.7], angle: 0.24 }, line = (x) => x > 262 && x < 265, seen = (within) => (x, y) => (line(x) ? { half: 1, ink: 0.95, cover: 0.5 } : within(x, y));
  const patch = (x, y) => (y < 214 && y > 208 ? { half: -1, ink: 0.08 } : NOTHING), off = (laid) => { const { shows, light } = exposed('*332', 0.7, FLIPPED, turn, seen(patch), laid); let most = 0; for (let x = 240.5; x < 292; x += 2) most = Math.max(most, levels(shows(x, 220.5), light(x, 220.5, patch))); return most; };
  assert.ok(off(true) < 4, `${off(true).toFixed(1)} levels off`); assert.ok(off(false) > 12, `and without the ground it is ${off(false).toFixed(1)}: the test would see it`);
  // and that it is laid: of all that stands before the middle of the picture's depth what is not covered is made the ground, and nothing else is touched
  const log = [], gl = new Proxy({}, { get: (_, k) => (/^[A-Z0-9_]+$/.test(String(k)) ? String(k) : (...v) => { log.push([k, ...v]); return {}; }) }), shutter = createGlobeShutter(gl, { p: 'gather', u: new Proxy({}, { get: (_, k) => String(k) }) }); log.length = 0; shutter.fill([0.1, 0.2, 0.3]);
  const drawn = log.findIndex(([k]) => k === 'drawArrays'), last = (what, l) => l.filter(([k]) => k === what).at(-1)?.slice(1), before = log.slice(0, drawn);
  assert.deepEqual([last('blendFunc', before), last('depthFunc', before), last('depthMask', before), before.find(([k, u]) => k === 'uniform1i' && u === 'uDoes')?.[2], last('uniform3fv', before)], [['ONE_MINUS_DST_ALPHA', 'ONE'], ['GREATER'], [false], 2, ['uGround', [0.1, 0.2, 0.3]]]);
  assert.deepEqual([last('depthFunc', log), last('depthMask', log), last('uniform1i', log)], [['LESS'], [true], ['uDoes', 0]], 'and what is drawn next is as before');
  const run = glsl(GLOBE_GATHER, { uDoes: 2, uGround: [0.1, 0.2, 0.3], uMarks: false, gl_FragCoord: [0, 0, 0, 1] }); assert.deepEqual(run('main').o, [0.1, 0.2, 0.3, 1]);
});

test('where nothing comes by a pixel is what it was: bare ground, far from all that is open', () => {
  const { mid: [cx, cy], shows } = exposed('*332', 0.7, FLIPPED, TURNS[2], (x) => (x > 330 ? { half: 1, ink: 0.85 } : NOTHING));
  assert.equal(shows(Math.round(cx) - 59.5, Math.round(cy) + 0.5), GROUND); assert.ok(shows(328.5, Math.round(cy) + 0.5) > GROUND + 0.1, 'and beside what is open that is seen to pass');
});

test('a ball is one to see into where something of it is open on its far half, and not where nothing is', () => {
  const said = { into: 0, not: 0, 'said to be, and is not': 0 };
  for (const sig of FAMILIES) for (const tile of [0, 0.3, 0.7]) for (const by of [about([0, 0, 1], 0.4), about([1, 0.4, 0], 0.5), about([0.3, 1, 0], 1.3), FLIPPED]) {
    const S = openSheet(sig, { tile, size: [W, H], corner: [0, 0] }); S.parts.openHand.put({ by }); S.frames(2);
    const { shape } = S.told, { f } = pictureOn(S.told, 'S', S.pane), { uv } = shape.flat, far = reachesFar(shape, S.told.tile, f);
    let low = 1; for (let i = 0; i < shape.copies.landed(S.told.tile); i++) { const M = mul(f.camera, shape.copies.at(i, 1)); for (let k = 0; k < uv.length; k += 2) low = Math.min(low, apply(M, PLANES[-1].lift(uv[k], uv[k + 1]))[2]); }
    if (!far) assert.ok(low > -1e-6, `${sig} at ${tile}: it lies open as far as ${low.toFixed(3)} on the far half, and nobody says so`);
    said[!far ? 'not' : low < -1e-6 ? 'into' : 'said to be, and is not']++;
  }
  assert.ok(said.not > 10 && said.into > 60 && said['said to be, and is not'] < 0.2 * said.into, JSON.stringify(said));
});
