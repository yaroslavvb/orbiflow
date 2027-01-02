// ink-carried.test.js: how sharp the ink of the Jets stays while the flow carries it from cell to cell, sixty times a second, by the texts of the passes that do it, in every state in which the page has it: at rest, under a hand, in a run,
// under Play, beside a zoom's window and in it, up a cusp, on the figure and on the ball; on a laptop, a tablet and a phone; on every level of the quality.
//
// His words: "I want to avoid blur and keep edges sharp" (Sat 19 Dec 2026), "the rendering feels of low quality" (Wed 23 Dec). Until Thu 31 Dec 2026 a cell's new ink was read once, plainly, between four old ones wherever a second pass that takes the blur
// out again was thought too dear: on the laptop as soon as Play or a drag set in and under every zoom, on the tablets under a quick hand, on the phones always. An edge was ten cells wide then after one second and fourteen after two, where it had been five.
//
// The texts run in plain Node (_glsl-card.js), and which of them is drawn with, and what it is told, is asked of the engine itself on a card that draws nothing (_fluid-card.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { flatEngine } from './_fluid-card.js';
import { shader } from './_glsl-card.js';
import * as STEP from '../src/fluid-shaders-sim.js';
import { SPHERE_FLUID_SHADERS } from '../src/fluid-sphere-shaders.js';
import { ZOOM_SHADERS } from '../src/fluid-flat-zoom-shaders.js';
import { HYP_ZOOM_SHADERS } from '../src/fluid-hyp-zoom-shaders.js';
import { SPHERE_ZOOM_SHADERS } from '../src/fluid-sphere-zoom-shaders.js';
import { CUSP_SHADERS } from '../src/fluid-cusp-shaders.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { buildJets, jetPackets } from '../src/jets.js';
import { JET_LOOKS } from '../src/jet-look.js';
import { makeModel, parseSignature } from '../src/model.js';
import { coatInk } from '../src/plan-surface.js';
import { resetFlags, setFlags } from '../src/flags.js';

const N = 128, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), mod = (v, n) => v - n * Math.floor(v / n);

// ---- a row of cells, carried

/** A picture whose every row is `a`, read as a card reads one: between two cells, and past its ends as they are, or round (`isRound`). */
const picture = (a, isRound) => {
  const at = isRound ? (i) => a[mod(i, N)] : (i) => a[clamp(i, 0, N - 1)];
  return Object.assign((uv, lod, isTexel) => { if (isTexel) { const v = at(uv[0]); return [v, v, v, v]; } const x = uv[0] * N - 0.5, i = Math.floor(x), v = at(i) + (x - i) * (at(i + 1) - at(i)); return [v, v, v, v]; }, { size: [N, N] });
};
/** A picture of n by n such cells, `a` row by row. */
const sheet = (a, n) => Object.assign(([s, t]) => { const x = clamp(s * n - 0.5, 0, n - 1), y = clamp(t * n - 0.5, 0, n - 1), i = Math.min(n - 2, Math.floor(x)), j = Math.min(n - 2, Math.floor(y)), f = x - i, g = y - j, k = j * n + i, v = (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + n] * (1 - f) + a[k + n + 1] * f) * g; return [v, v, v, v]; }, { size: [n, n] });
const still = (v) => Object.assign(() => v, { size: [N, N] }), NOTHING = { uSeepRate: 0, uSeepCap: 0, uSeepReach: 1, uAnchorRate: 0, uDyeLock: 0, uDissip: 1, uDt: 1 }, h = 0.02;
const PIECE = { ...NOTHING, uRes: N, uFrieze: 0, uFuseSync: 0, uRosette: [0, 0, 0], uHasFunnel: 0, uColorSym: 0, uSheets: 0, uDomCenter: [0, 0], uDomHalf: [h, h], uInv: [1 / N, 0, 0, 1 / N] };
const WINDOW = { ...NOTHING, uTexelSize: [1 / N, 1 / N], uParentDye: still([0, 0, 0, 0]), uInvSpan: 1 / N, uHalfR: h, uWinMode: 0, uWinCenter: [0, 0], uWinHalf: [h, h], uWinRound: 0, uInkIn: 0, uHasParentDye: 0, uRes: N, uRes2: [N, N], uSize: [N, N], uSpan: N, uOrigin: [0, 0], uDomainType: 0, uInv: [0, 0, 0, 0], uParentRes: N, uParentCrisp: 0 };
/** A flow of so many cells a step along the row, as each pass is told one (in the middle of a small piece of the disc and of the ball a length is twice that of the chart). */
const flat = (d) => still([d, 0, 0, 0]), onDisc = (d) => still([(4 * h * d) / N, 0, 0, 0]);
/** On the ball's first face the row is its middle one, and the flow turns the ball about its axis. (Past the face's sides there is what its last cells have: no edge comes near) */
const onBall = (d) => Object.assign(([x, , z]) => { const w = (2 * d) / N; return [w * z, 0, -w * x, 0]; }, { size: [N, N] }), ballInk = (a) => { const row = picture(a); return Object.assign(([x, , z]) => row([0.5 - (0.5 * z) / Math.max(1e-6, x), 0.5]), { size: [N, N] }); };
/** (the card of _glsl-card.js knows no names that a text defines for itself) */
const plainFold = (text) => text.replace(/FETCH_FOLD\(\w+, (\w+)\)/g, 'texelFetch(uFoldFace, $1, 0)');
/**
 * Every text by which ink is carried in one pass: what it is told besides the ink and the flow, `alone` (is it the whole of the step?) as it is told that, and the text that mends it where it is the first of two.
 */
const PASSES = {
  'the piece, flat': { text: STEP.ADVECT_DYE_FS, mend: STEP.MACCORMACK_DYE_FS, set: { ...PIECE, uMode: 1 }, flow: flat },
  'the piece, hyperbolic': { text: STEP.ADVECT_DYE_FS, mend: STEP.MACCORMACK_DYE_FS, set: { ...PIECE, uMode: 0 }, flow: onDisc },
  'the piece that a figure wears': { text: STEP.ADVECT_DYE_MIDWAY_FS, mend: STEP.MACCORMACK_DYE_MIDWAY_FS, set: { ...PIECE, uMode: 0 }, flow: onDisc },
  'the flat window': { text: ZOOM_SHADERS.ZOOM_ADVECT_DYE_FS, mend: ZOOM_SHADERS.ZOOM_MACCORMACK_DYE_FS, set: WINDOW, flow: flat },
  'the hyperbolic window': { text: HYP_ZOOM_SHADERS.HYP_ZOOM_ADVECT_DYE_FS, mend: HYP_ZOOM_SHADERS.HYP_ZOOM_MACCORMACK_DYE_FS, set: WINDOW, flow: onDisc },
  'the ball\'s window': { text: SPHERE_ZOOM_SHADERS.SPHERE_ZOOM_ADVECT_DYE_FS, mend: SPHERE_ZOOM_SHADERS.SPHERE_ZOOM_MACCORMACK_DYE_FS, set: WINDOW, flow: onDisc },
  'a cusp': { text: CUSP_SHADERS.CUSP_ADVECT_DYE_FS, mend: CUSP_SHADERS.CUSP_MACCORMACK_DYE_FS, set: { ...NOTHING, uSize: [N, N], uIdeal: 0, uFuseSync: 0, uYRange: [0.5, 4], uSRange: [-1, 1], uTime: 0 }, flow: (d) => still([d / N, 0, 0, 0]), isRound: true },
  'the ball': { text: SPHERE_FLUID_SHADERS.ADVECT_DYE_FS, mend: SPHERE_FLUID_SHADERS.MACCORMACK_DYE_FS, set: { ...NOTHING, uRes: N, uFace: 0, uFuseFold: 0, uReachCS: [1, 0], uIdIdx: 0 }, flow: onBall, ink: ballInk },
};
const told = (isAlone) => ({ uSharp: isAlone ? 1 : 0, uAnchorParent: isAlone ? 1 : 0 }), ready = new Map(), program = (text) => { if (!ready.has(text)) ready.set(text, shader(plainFold(text))); return ready.get(text); };
/** One step of the row `a` by a pass, `d` cells on: alone, or with the pass behind it that mends what it lost. */
function step(name, a, d, isMended) {
  const { text, mend, set, flow, isRound, ink = (row) => picture(row, isRound) } = PASSES[name], by = flow(d);
  const run = (sh, more) => { sh.set({ ...set, uVelocity: by, uDye: ink(a), ...told(!isMended), ...more }); return Float64Array.from({ length: N }, (_, i) => sh.run({ gl_FragCoord: [i + 0.5, N / 2 + 0.5, 0, 1] }).o[0]); };
  const once = run(program(text)); return isMended ? run(program(mend), { uDyeHat: ink(once) }) : once;
}
/** So many cells a step, there for half a second and back for as long: the ink stays about the middle. */
const PACES = [0.27, 0.42, 0.63], carried = (name, a, d, steps, isMended, each = () => {}) => { for (let k = 0; k < steps; k++) { a = step(name, a, Math.floor(k / 30) % 2 ? -d : d, isMended); each(a, k + 1); } return a; };
/** From nine tenths of the ink to one tenth, in cells, about the middle of the row. */
const wide = (a) => { const at = (v) => { for (let i = 24; i < N - 24; i++) if (a[i] >= v && a[i + 1] < v) return i + (a[i] - v) / (a[i] - a[i + 1]); return NaN; }; return at(0.1) - at(0.9); };
const EDGE = Float64Array.from({ length: N }, (_, i) => clamp(N / 2 - i + 0.5, 0, 1)), widths = new Map();
/** How wide an edge is after one second, and after two: the middle one of three paces. */
function edgeOf(name, isMended) {
  const key = `${name} ${isMended}`;
  if (!widths.has(key)) { const got = PACES.map((d) => { const w = {}; carried(name, EDGE, d, 120, isMended, (a, k) => { if (k % 60 === 0) w[k] = wide(a); }); return w; }); widths.set(key, [60, 120].map((k) => got.map((w) => w[k]).sort((p, q) => p - q)[1])); }
  return widths.get(key);
}

test('an edge of ink is five cells wide at the most after a second in the flow and six after two, by the one pass that carries it: on a piece of any kind, on the one that a figure wears, on a ball, up a cusp and in a zoom\'s window', () => {
  // (as it was read until Thu 31 Dec 2026: 9.7 and 13.6 in every one of them but on the ball and in its window, where that was so on the small grids of a phone alone)
  for (const name of Object.keys(PASSES)) {
    const [one, two] = edgeOf(name, false);
    assert.ok(one > 1.5 && one <= 5 && two <= 6, `${name}: ${one.toFixed(2)} cells and ${two.toFixed(2)}`);
  }
});

test('nothing is added: ink that is carried so stays between what was there, an edge has no lighter line before it and no darker one behind, and a thread of three cells keeps more than half of its height for a second, and its light', () => {
  const thread = Float64Array.from({ length: N }, (_, i) => clamp(2 - Math.abs(i + 0.5 - N / 2), 0, 1)), sum = (a) => a.reduce((s, v) => s + v, 0), rough = Float64Array.from({ length: N }, (_, i) => (Math.sin(i * i) + 1) / 2);
  for (const name of Object.keys(PASSES)) for (const d of PACES) {
    const edge = carried(name, EDGE, d, 60, false).slice(24, N - 24); assert.ok(edge.every((v, i) => v >= -1e-6 && v <= 1 + 1e-6 && (!i || v <= edge[i - 1] + 1e-5)), `${name}, ${d} cells a step: the edge falls all the way`);
    const now = carried(name, thread, d, 60, false); assert.ok(Math.max(...now) > 0.5 && Math.abs(sum(now) / sum(thread) - 1) < 0.03, `${name}, ${d}: ${Math.max(...now).toFixed(2)} of the thread's height, ${(sum(now) / sum(thread)).toFixed(3)} of its light`);
    // (one step, from any ink: between the two cells that the place lies between)
    const next = step(name, rough, d, false); for (let i = 30; i < N - 30; i++) { const x = i - d, p = rough[Math.floor(x)], q = rough[Math.ceil(x)]; assert.ok(next[i] >= Math.min(p, q) - 0.02 && next[i] <= Math.max(p, q) + 0.02, `${name}, ${d}, cell ${i}: ${next[i]} of ${p} and ${q}`); }
  }
});

test('ink that comes round a cusp is as sharp where the picture of it ends and begins again as anywhere on its way', () => {
  // (half of the circle has ink: one of its two edges lies on the seam)
  const half = Float64Array.from({ length: N }, (_, i) => clamp(Math.min(i - 0.5, N / 2 - i + 0.5), 0, 1)), rolled = (a, by) => Float64Array.from({ length: N }, (_, i) => a[mod(i + by, N)]);
  for (const d of PACES) { const a = carried('a cusp', rolled(half, N / 2), d, 60, false), seam = wide(rolled(a, N / 2)), other = wide(rolled(a, 0).map((v) => 1 - v)); assert.ok(seam <= 5 && Math.abs(seam - other) < 0.05, `${d} cells a step: ${seam.toFixed(2)} on the seam, ${other.toFixed(2)} across it`); }
});

test('where the flow turns there is as much ink after a second as there was, to four parts in a hundred, and it lies nearer to the true picture than it came by a plain reading or by two passes', () => {
  // (a stream across an eddy of 48 cells, .7 of a cell a step at its fastest, and the true picture: each place walked back along that steady flow, which adds nothing and takes nothing away. The plain reading has .93 of the ink after a second and the two passes 1.08, off by .227 and .264: a view had one light at rest and another in motion, and a phone's was darker than
  // the same view is with finer ink, Fri 1 Jan 2027. After two seconds, in an eddy of 60: .91, 1.20 and, for this one, 1.03. A cubic that nothing holds has 1.13 then, for what it takes below nothing at a dark side is cut off)
  const n = 48, steps = 60, turn = (u, v) => [0.7 * Math.sin(Math.PI * u) * Math.cos(Math.PI * v), -0.7 * Math.cos(Math.PI * u) * Math.sin(Math.PI * v)], stream = (x) => clamp(3.5 - Math.abs(x - n / 2), 0, 1), cells = (f) => Float64Array.from({ length: n * n }, (_, k) => f((k % n) + 0.5, Math.floor(k / n) + 0.5));
  const back = (x, y) => { for (let s = 0; s < 4 * steps; s++) { const a = turn(x / n, y / n), b = turn((x - a[0] / 8) / n, (y - a[1] / 8) / n); x -= b[0] / 4; y -= b[1] / 4; } return stream(x); };
  const ink = (a) => sheet(a, n);
  const { text, set } = PASSES['the piece, flat'], sh = program(text), truth = cells(back), sum = (a) => a.reduce((s, v) => s + v, 0); let a = cells(stream); const was = sum(a);
  for (let k = 0; k < steps; k++) { sh.set({ ...set, uRes: n, uInv: [1 / n, 0, 0, 1 / n], uVelocity: Object.assign(([u, v]) => [...turn(u, v), 0, 0], { size: [n, n] }), uDye: ink(a), ...told(true) }); a = cells((x, y) => sh.run({ gl_FragCoord: [x, y, 0, 1] }).o[0]); }
  const inked = [...a.keys()].filter((k) => a[k] > 0.02 || truth[k] > 0.02), off = sum(inked.map((k) => Math.abs(a[k] - truth[k]))) / inked.length, much = sum(a) / was;
  assert.ok(Math.abs(much - 1) < 0.04 && off < 0.215, `${much.toFixed(3)} of the ink, and off by ${off.toFixed(3)}`);
});

/** What the flat window's pass over a rosette is told on a phone: the engine's own numbers, a list for each list of the program, and where the rosette's middle is in cells of a window of `n` a side. */
function toldOver(sig, zoom, n) {
  const m = makeModel(parseSignature(sig)), piece = buildFluidDomain(m), e = flatEngine('phone'), [W, H] = e.size, picToDom = picToDomMatrix(m, piece);
  try {
    e.f.setTuning({ ...JET_LOOKS.glow, multiscale: false }); e.f.setDomain(piece, { preserve: false, burst: false, chart: 'plane' });
    for (let i = 0; i < 12; i++) { e.f.step(1 / 60, { tier: 0 }); e.wait(16); e.f.render({ W, H, dpr: 2, chart: 'plane', zoom, dark: true, jets: true, picToDom, tier: 0 }); }
    const { u } = e.draws.filter((d) => ends(d, ZOOM_SHADERS.ZOOM_ADVECT_DYE_FS)).pop(), list = (a, k) => Array.from({ length: a.length / k }, (_, i) => a.slice(k * i, k * i + k));
    return { told: { ...u, uSymM: list(u.uSymM ?? [], 4), uParentDye: still([1, 1, 1, 1]), uTexelSize: [1 / n, 1 / n], uDt: 1, uDissip: 1, uDyeLock: 0, uAnchorRate: 0, uSeepRate: 0 }, mid: u.uOrigin.map((o) => ((piece.e1[0] / 2 - o) / u.uSpan) * n), cell: u.uSpan / n, petals: piece.rosette.n };
  } finally { e.restore(); }
}

test('a rosette\'s petals are one petal in the window too: a dark line down the middle of each, which the flow carries out and presses together, is as dark in the one that stands upright as in the others', () => {
  // (On a Pixel 10 a rosette opens with such a window, and ∗5• had a line a pixel wide down its upright petal and none in the other four (Sat 2 Jan 2027). A line that goes out along a column is never mixed with the columns beside it, and one that goes aslant is at every step.
  // Here, with each petal carried by itself, there is .02 or .03 of the ink on that line in the upright one and .21 to .29 in the others; by the plain reading of before .02 or .03 and .53 to .60)
  const n = 56, FAST = 0.7, FOOT = 8;
  for (const sig of ['*5•', '*3•', '*6•', '5•']) {
    const { told: set, mid, cell, petals } = toldOver(sig, 1, n), ways = Array.from({ length: petals }, (_, k) => Math.PI / 2 + (2 * Math.PI * k) / petals), ink = (a) => sheet(a, n);
    /** A cell's way out along a petal and its distance from that petal's middle, in cells. */
    const by = (q, a) => { const x = (q % n) + 0.5 - mid[0], y = Math.floor(q / n) + 0.5 - mid[1]; return [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a)]; };
    // (out along the petals and in between them, as fast everywhere: it gathers nowhere, for its stream function is r sin(n a))
    const flow = Object.assign(([s, t]) => { const w = Math.atan2(t * n - mid[1], s * n - mid[0]), a = petals * (w - Math.PI / 2), o = FAST * cell * Math.cos(a), r = (-FAST * cell * Math.sin(a)) / petals; return [o * Math.cos(w) - r * Math.sin(w), o * Math.sin(w) + r * Math.cos(w), 0, 0]; }, { size: [n, n] });
    const line = (q) => Math.min(1, ...ways.map((a) => by(q, a)).map(([out, off]) => (out > 0 ? clamp(Math.abs(off) - 0.5, 0, 1) : 1)));
    const cells = [...Array(n * n).keys()].filter((q) => ways.some((a) => { const [out, off] = by(q, a); return out > 0 && Math.abs(off) < 5; })), foot = cells.filter((q) => Math.hypot(...by(q, 0)) < FOOT);
    const sh = program(ZOOM_SHADERS.ZOOM_ADVECT_DYE_FS); sh.set({ ...set, uVelocity: flow });
    let a = Float64Array.from({ length: n * n }, (_, q) => line(q));
    for (let k = 0; k < 30; k++) { sh.set({ uDye: ink(a) }); const next = a.slice(); for (const q of cells) next[q] = sh.run({ gl_FragCoord: [(q % n) + 0.5, Math.floor(q / n) + 0.5, 0, 1] }).o[3]; for (const q of foot) next[q] = line(q); a = next; }
    // (the mean along each petal, from where the line comes in to well inside the border)
    const seen = ways.map((w) => { let sum = 0, all = 0; for (let r = FOOT + 3; r < 0.38 * n; r += 0.5) { sum += ink(a)([(mid[0] + r * Math.cos(w)) / n, (mid[1] + r * Math.sin(w)) / n])[0]; all++; } return sum / all; });
    assert.ok(Math.max(...seen) - Math.min(...seen) < 20 / 255, `${sig}: on the middles of its petals ${seen.map((v) => v.toFixed(2)).join(', ')} of the ink`);
  }
});

test('and where a petal can be carried nowhere aslant, near by, in ∗4• and in ∗•, a dark line on its upright mirror, towards which the flow runs from both sides, fills as soon as it did by the plain reading', () => {
  // (by the sharp reading a line two cells wide has .70 of its dark after a second and by the plain one .61, where the flow comes nearer by a fiftieth of its way in a step)
  for (const [sig, zoom] of [['*5•', 3], ['*4•', 3], ['*•', 1]]) {
    const { told: set, mid, cell } = toldOver(sig, zoom, N), flow = Object.assign(([s]) => [-0.02 * cell * (s * N - mid[0]), 0, 0, 0], { size: [N, N] }), sh = program(ZOOM_SHADERS.ZOOM_ADVECT_DYE_FS);
    const left = (more) => { let a = Float64Array.from({ length: N }, (_, i) => (Math.abs(i + 0.5 - mid[0]) < 1 ? 0 : 1)); for (let k = 0; k < 60; k++) { sh.set({ ...set, uVelocity: flow, uDye: picture(a), ...more }); a = a.map((v, i) => (Math.abs(i + 0.5 - mid[0]) < 8 ? sh.run({ gl_FragCoord: [i + 0.5, mid[1] + 30.5, 0, 1] }).o[3] : v)); } return a.reduce((dark, v) => dark + 1 - v, 0) / 2; };
    const now = left(), plain = left({ uAnchorParent: 0 }), sharp = left({ uDomainType: 0 });
    assert.ok(now < plain + 0.01 && sharp > plain + 0.05, `${sig} at ${zoom}: ${now.toFixed(2)} of the line is left after a second, by the plain reading ${plain.toFixed(2)}, and by the sharp one ${sharp.toFixed(2)}`);
  }
});

/** The windows that go along with the camera, by the text that reads their ink over into its new place, `d` cells to the side (a flat window goes by whole cells, and reads nothing). */
const OVER = {
  'the hyperbolic window': { text: HYP_ZOOM_SHADERS.HYP_ZOOM_SHIFT_INIT_FS, set: (d) => { const l = (4 * h * d) / N; return { uRes2: [N, N], uPrevRes2: [N, N], uForceInit: 0, uIsVel: 0, uWinMode: 0, uWinCenter: [0, 0], uWinHalf: [h, h], uPrevWinMode: 0, uPrevWinCenter: [0, 0], uPrevWinHalf: [h, h], uPrevRound: 0, uJoin: [0, 0], uOwnTo: [1, 2], uShiftM: [[Math.cosh(l), 0, Math.sinh(l)], [0, 1, 0], [Math.sinh(l), 0, Math.cosh(l)]] }; } },
  'the ball\'s window': { text: SPHERE_ZOOM_SHADERS.SPHERE_ZOOM_SHIFT_INIT_FS, set: (d, was = 1, is = 1) => { const a = (4 * h * d) / N; return { uRes: N, uForceInit: 0, uIsVel: 0, uHalfR: h * is, uPrevHalfR: h * was, uBNow: [[Math.cos(a), 0, -Math.sin(a)], [0, 1, 0], [Math.sin(a), 0, Math.cos(a)]], uBPrev: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }; } },
};
/** The row read over into its new place; `was` and `is`: a side of the window before and now. (Towards its ends it gives way to the piece's ink, and that is none of this) */
function readOver(name, a, d, was, is) { const { text, set } = OVER[name], sh = program(text); sh.set({ uSelf: picture(a), ...set(d, was, is) }); return a.map((v, i) => (i < 20 || i >= N - 20 ? v : sh.run({ gl_FragCoord: [i + 0.5, N / 2 + 0.5, 0, 1] }).o[0])); }
/** How steep a side is at its steepest, of the ink from cell to cell. (In the middle of the row: what is beyond it has come in from the ends) */
const steepest = (a) => { let most = 0; for (let i = 40; i < N - 40; i++) most = Math.max(most, a[i] - a[i + 1]); return most; };

test('in a window that goes along with the camera, whose ink is read over into its new place in every picture and carried on with the flow besides, an edge stays an edge, and a soft side stays as soft as it was', () => {
  // (seen in 3333 under Play at the Pixel 10's size, on the day on which the pass that carries the ink began to read sharp: the reading over sharpened it by 0.15, for a pass that blurs, and a soft side became steps with ripples beside them. In a row, as here, it was
  // 1.8 times as steep after two seconds, and in a picture 6 times)
  const soft = Float64Array.from({ length: N }, (_, i) => 1 / (1 + Math.exp((i + 0.5 - N / 2) / 3.2)));
  // (over a sheet of the ball its window has a side of its own at every place, and so one that is a little another at each lay)
  for (const [name, pan, other = 1] of [['the hyperbolic window', 0.61], ['the hyperbolic window', 2.37], ['the ball\'s window', 2.37], ['the ball\'s window', 2.37, 1.03]]) {
    // (the camera goes to and fro, so that the ink stays about the middle)
    const run = (a, each = () => {}) => { for (let k = 0; k < 120; k++) { const to = Math.floor(k / 10) % 2 ? -1 : 1; a = step(name, readOver(name, a, to * pan, ...(k % 2 ? [other, 1] : [1, other])), to * PACES[1], false); each(a, k + 1); } return a; };
    const w = {}; run(EDGE, (a, k) => { if (k % 60 === 0) w[k] = wide(a); }); assert.ok(w[60] > 1.5 && w[60] <= 5 && w[120] <= 6, `${name}, ${pan} cells a picture: an edge of ${w[60].toFixed(2)} cells and ${w[120].toFixed(2)}`);
    const by = steepest(run(soft)) / steepest(soft); assert.ok(by > 0.8 && by < 1.25, `${name}, ${pan} cells a picture: a soft side is ${by.toFixed(2)} times as steep after two seconds`);
  }
});

test('the ink that comes in over the border of a window that goes along, the piece\'s, is joined to the window\'s own by degrees, on a flat surface, on a hyperbolic one and on a ball', () => {
  // (with a hard edge a stream whose nozzle passed the border had a tooth to every picture, for the piece's streams have wider sides than the window's: 3333 at 3.5 times under Play at an iPad's size, Thu 31 Dec 2026)
  // (and the ball's window, which goes by hops, had a step to a hop: 432 at 5 times under Play at the Pixel 10's size)
  const own = still([1, 1, 1, 1]), piece = still([0, 0, 0, 0]), one = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const FILLS = {
    'a flat window': [ZOOM_SHADERS.ZOOM_SHIFT_INIT_FS, { uSelf: own, uParent: piece, uPrevTex: piece, uSize: [N, N], uShiftTexels: [5, 0], uForceInit: 0, uIsVel: 0, uParentRes: N, uOrigin: [0, 0], uSpan: N, uHasPrevChild: 0, uInv: [0.1 / N, 0, 0, 0.1 / N], uDomainType: 0, uRosette: [0, 0], uParentCrisp: 0 }],
    'a hyperbolic window': [OVER['the hyperbolic window'].text, { ...OVER['the hyperbolic window'].set(5), uSelf: own, uParent: piece, uMNow: one, uWallTex: piece, uWallCount: 0, uMaxFoldSteps: 0, uInradiusCosh: 9, uDomCenter: [0, 0], uDomHalf: [1, 1], uParentRes: N, uParentCrisp: 0 }],
    'a ball\'s window': [OVER['the ball\'s window'].text, { ...OVER['the ball\'s window'].set(0.075 * N), uSelf: own, uHasParentDye: 1, uParentDye: piece, uParentCrisp: 0 }],
  };
  for (const [name, [text, set]] of Object.entries(FILLS)) {
    const sh = program(text); sh.set(set); const row = Float64Array.from({ length: N }, (_, i) => sh.run({ gl_FragCoord: [i + 0.5, N / 2 + 0.5, 0, 1] }).o[0]);
    const step = Math.max(...Array.from({ length: N - 1 }, (_, i) => Math.abs(row[i + 1] - row[i])));
    assert.ok(row[N - 1] < 0.01 && row[N / 2] === 1 && step < 0.2, `${name}: ${row[N - 1].toFixed(2)} of its own ink at the side where the piece's comes in, ${row[N / 2].toFixed(2)} in its middle, and from cell to cell by ${step.toFixed(2)} at the most`);
  }
});

// ---- what the page draws with

const ends = (d, text) => d.src.endsWith(text), passOf = (d) => Object.keys(PASSES).find((name) => ends(d, PASSES[name].text));
/** By which passes the ink went in these draws: '<name>: alone' or '<name>: mended', each once. */
function waysOf(draws, kind) {
  const ways = new Set();
  draws.forEach((d, i) => {
    const pass = passOf(d); if (!pass) return;
    // (the one that mends comes behind it, before the ink of another grid is carried)
    const name = PASSES[pass].text === STEP.ADVECT_DYE_FS ? (kind === 'E' ? 'the piece, flat' : 'the piece, hyperbolic') : pass, behind = draws.slice(i + 1), other = behind.findIndex((x) => ![undefined, pass].includes(passOf(x)));
    const isMended = behind.slice(0, other < 0 ? undefined : other).some((x) => ends(x, PASSES[name].mend)), isAlone = (d.u.uSharp ?? d.u.uAnchorParent) === 1;
    assert.equal(isAlone, !isMended, `${name}: it is told ${isAlone ? 'that it is alone, and is mended' : 'that it is mended, and is alone'}`);
    ways.add(`${name}: ${isMended ? 'mended' : 'alone'}`);
  });
  return [...ways].sort();
}
/** How a hand, Play and a zoom are told to the engine: what a step of it hears, whether the picture is exposed over a motion, and whether the card is late with it. */
const STATES = {
  'at rest': [{}, false], 'under a slow drag': [{ motionAlpha: 0.1, movingTouch: true, px60: 3 }, true], 'under a quick one': [{ motionAlpha: 0.9, movingTouch: true, swipeFast: true, px60: 40 }, true], 'in a run': [{ motionAlpha: 0.6, swipeFast: true, px60: 25 }, true],
  'under Play': [{ playing: true }, true], 'under a pinch': [{ motionAlpha: 0.5, zooming: true, movingTouch: true }, true], 'under a slider': [{ motionAlpha: 0.3, sliderActive: true }, false], 'on a card that is late': [{}, false, true], 'at rest again': [{}, false],
};
const VIEWS = [['*642', 1], ['3333', 3.5], ['23∞', 1], ['oo', 1.3], ['oo', 1, { worn: true }], ['632', 1], ['*442', 5], ['∞∞', 1], ['4•', 1], ['*5•', 1], ['*532', 1], ['432', 5]];
/** The Jets of `sig` on such a screen: { kind, ways: { state: the ways } }. */
function waysIn(sig, zoom, { worn } = {}, device, tier) {
  const m = makeModel(parseSignature(sig)), piece = buildFluidDomain(m), set = buildJets(m, piece), e = flatEngine(device), [W, H] = e.size, picToDom = picToDomMatrix(m, piece), chart = piece.kind === 'S' ? 'globe' : piece.kind === 'E' ? 'plane' : 'disc', got = {};
  const gpuClass = { desktop: 'desktop_high', tablet: 'tablet_high', phone: 'mobile_mid' }[device], by = worn ? coatInk(gpuClass, device !== 'desktop', tier, 4000) : 0;
  let t = 0, isLate = false;
  // (this card is through with each picture at once, but where it is to be late)
  e.gl.getSyncParameter = () => (isLate ? e.gl.UNSIGNALED : e.gl.SIGNALED); e.gl.clientWaitSync = () => (isLate ? e.gl.TIMEOUT_EXPIRED : e.gl.ALREADY_SIGNALED);
  resetFlags(); setFlags({ 'fluid.bloom': false });
  const picture = (more, isOpen) => e.f.render({ W, H, dpr: 2, chart, zoom, dark: true, jets: true, picToDom, tier, gpuClass, worn: by, ...(isOpen ? { before: { ...picToDom, M: picToDom.M && picToDom.M.map((v, i) => v + (i === 2 ? 0.02 : 0)) }, open: 1, taps: 4 } : {}), playing: !!more.playing });
  try {
    e.f.setTuning({ ...JET_LOOKS.glow, multiscale: false }); e.f.setDomain(piece, { preserve: false, burst: false, chart });
    for (const [state, [more, isOpen, late]] of Object.entries(STATES)) {
      isLate = !!late;
      for (let i = 0; i < (state === 'at rest' ? 60 : 12); i++) { if (i === 6 || i === 54) e.draws.length = 0; t += 1 / 60; for (const p of jetPackets(set, t, 1 / 60)) e.f.queueSplat(p); e.f.step(1 / 60, { tier, gpuClass, ...more, movingTouch: !!more.movingTouch && device !== 'desktop' }); e.wait(16); picture(more, isOpen); }
      got[state] = waysOf(e.draws, piece.kind);
    }
  } finally { resetFlags(); e.restore(); }
  return got;
}

test('it goes one way in every state: what carries the ink at rest carries it under a hand, in a run, under Play, a pinch and a slider, on each of his screens and on every level of the quality; and by that way an edge stays sharp', () => {
  // (the laptop went from two passes to the plain one as Play or a hand set in, and back as it ended: "I don't want to have these sharp transitions between qualities while I'm looking at the picture", Mon 7 Dec 2026)
  let asked = 0;
  for (const [device, tiers] of [['desktop', [0]], ['tablet', [0, 1]], ['phone', [0, 1, 2]]]) for (const tier of tiers) for (const [sig, zoom, more] of VIEWS) {
    const name = `${device}, level ${tier}, ${sig} at ${zoom}${more ? ', on its figure' : ''}`, ways = waysIn(sig, zoom, more, device, tier), rest = ways['at rest'];
    assert.ok(rest.length > 0, `${name}: some pass carries the ink`);
    for (const [state, by] of Object.entries(ways)) for (const way of by) {
      // (a cusp, and a window that comes in or goes, need not be in every state)
      const part = way.split(': ')[0], was = rest.find((x) => x.startsWith(`${part}: `)); assert.ok(!was || was === way, `${name}, ${state}: ${way}, and at rest ${was}`);
      const [one, two] = edgeOf(part, way.endsWith('mended')); assert.ok(one <= 5 && two <= 6, `${name}, ${state}: ${way}, an edge of ${one.toFixed(2)} cells and ${two.toFixed(2)}`); asked++;
    }
  }
  assert.ok(asked > 400, `${asked} ways asked for`);
});
