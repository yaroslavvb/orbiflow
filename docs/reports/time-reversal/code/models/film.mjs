#!/usr/bin/env node
// film.mjs — a model written for this page: how the page reads its film, from the app's own functions where they are
// plain JavaScript (src/tc-turn.js: turnTimes; src/fluid-turn-gl.js: turnInkRes) and, for what runs on the graphics
// card, from the shader's own lines (checked to be in src/fluid-turn-gl.js) worked again here:
//   1  ink kept as its cube root in eight bits;
//   2  how large an ink picture may be within the ring's memory budgets;
//   3  the fade's weight w₂ and the film's clock at τ = 1.5 s (turnTimes);
//   4  the carry: a moving blob read halfway between two kept pictures, carried along the flow by the shader's film()
//      (two midpoint steps) or faded; and the midpoint step against one Euler step in a rigid turn.
//
//   node docs/reports/time-reversal/code/models/film.mjs [--check | --write]      (under a second)
import { model, src, srcText, sci, fix } from './lib.mjs';

const T = await src('tc-turn.js');
const GL = await src('fluid-turn-gl.js');
const num = (x) => String(+x.toFixed(5)).replace('-', '\u2212');

await model('film', 'reading the film: the ring, the fade and the carry (a model written for this page)', (put, note) => {
  // 1. the cube root
  const shader = srcText('fluid-turn-gl.js');
  const lines = ['pow(max(c, vec4(0.0)), vec4(1.0 / 3.0))', 'return uEnc > 0.5 ? c * c * c : c;'];
  const present = lines.every((l) => shader.includes(l));
  note(`the ring's ink code in src/fluid-turn-gl.js (the cube root in, the cube out): ${present ? 'present' : 'MISSING'}`);
  if (!present) throw new Error('the cube-root lines are not in src/fluid-turn-gl.js');
  const code = Math.round(255 * Math.cbrt(0.001));
  put('cube.code', `${code}/255`, 'ink of 0.001 kept as its cube root in eight bits');
  put('cube.back', fix((code / 255) ** 3, 5), 'and read back as the cube of that');
  // 2. the ink pictures' size within the budgets (a large dye grid, 42 places)
  put('ink.desk', String(GL.turnInkRes(4096, T.turnSlots(6), false)), 'the most pixels across an ink picture of the ring may have on a desk (turnInkRes)');
  put('ink.touch', String(GL.turnInkRes(4096, T.turnSlots(6), true)), 'the same under a finger');
  // 3. the fade's weight, and the film's clock at τ = 1.5 s
  const w2 = [0, 0.1, 0.2, 0.3, 0.4].map((lag) => T.turnTimes(0.75 + lag / 2, 1.5, 6).w2);
  put('w2', w2.map(num).join(', '), 'the fade\'s weight w₂ at lags 0, 0.1, 0.2, 0.3 and 0.4 s (turnTimes at τ = 1.5 s)');
  for (const s of [0, 0.75, 0.8, 1, 2, 3.75, 5.9]) {
    const r = T.turnTimes(s, 1.5, 6), key = String(s).replace('.', '_');
    put(`clock${key}.lag`, num(r.lag), `τ = 1.5 s, T = 6 s, clock ${s} s: the lag`);
    put(`clock${key}.at`, r.at < 0 ? `${num(r.at)} (≡ ${num(r.at + 6)})` : num(r.at), `clock ${s} s: the film time read, a₁`);
    put(`clock${key}.w2`, num(r.w2), `clock ${s} s: the weight of the film a period before, w₂`);
  }
  // 4. the carry: the shader's film() for a flat grid, flows and inks as functions of a place
  const mixv = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const film = (ia, ib, va, vb, x, t) => {   // t = (mix, da, db): read between picture A (da back) and B (db on)
    const ka = 0.5 * t[0], kb = 0.5 + 0.5 * t[0], fa = va(x), fb = vb(x);
    const g1 = mixv(fa, fb, ka), xm = [x[0] - 0.5 * t[1] * g1[0], x[1] - 0.5 * t[1] * g1[1]];
    const g2 = mixv(va(xm), vb(xm), ka), xa = [x[0] - t[1] * g2[0], x[1] - t[1] * g2[1]];
    const g3 = mixv(fa, fb, kb), xn = [x[0] + 0.5 * t[2] * g3[0], x[1] + 0.5 * t[2] * g3[1]];
    const g4 = mixv(va(xn), vb(xn), kb), xb = [x[0] + t[2] * g4[0], x[1] + t[2] * g4[1]];
    const k = Math.max(0, Math.min(1, t[0]));
    return { ink: ia(xa) * (1 - k) + ib(xb) * k, xa };
  };
  {
    const c = 0.3, w = 0.02, span = 1 / 6, blob = (x0) => (x) => Math.exp(-((x[0] - x0) ** 2) / (2 * w * w));
    const ia = blob(0), ib = blob(c * span), flow = () => [c, 0], t = [0.5, 0.5 * span, 0.5 * span];
    const xs = Array.from({ length: 81 }, (_, i) => (i - 10) * 0.001);
    const peaks = (arr) => arr.filter((v, i) => i > 0 && i < arr.length - 1 && v > arr[i - 1] && v >= arr[i + 1]);
    const carried = peaks(xs.map((x) => film(ia, ib, flow, flow, [x, 0], t).ink));
    const faded = peaks(xs.map((x) => 0.5 * ia([x, 0]) + 0.5 * ib([x, 0])));
    note(`a blob ${w} wide moving ${c} a second, pictures 1/6 s apart, read halfway: carried, ${carried.length} peak; faded, ${faded.length}`);
    if (carried.length !== 1 || faded.length !== 2) throw new Error('the blob does not show one peak carried and two faded');
    put('carry.peak', fix(carried[0], 3), 'the one peak of the blob carried along the flow');
    put('fade.peak', fix(faded[0], 3), 'each of the two peaks of the same blob faded between the two pictures');
  }
  {
    const om = 2, flow = (x) => [-om * x[1], om * x[0]], x = [0.3, 0], da = 1 / 12;
    const exact = [0.3 * Math.cos(-om * da), 0.3 * Math.sin(-om * da)];
    const mid = film(() => 0, () => 0, flow, flow, x, [0, da, 0]).xa, euler = [x[0] - da * flow(x)[0], x[1] - da * flow(x)[1]];
    const err = (q) => Math.hypot(q[0] - exact[0], q[1] - exact[1]);
    put('carry.midpoint', sci(err(mid), 2), 'a rigid turn of 2 rad/s, a point 0.3 out carried back 1/12 s: the midpoint step\'s error');
    put('carry.euler', sci(err(euler), 2), 'the same carried by one Euler step');
  }
});
