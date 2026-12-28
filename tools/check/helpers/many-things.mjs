// A drawing with many things that move by themselves, as the word of an address (src/draw-word.js): so many wheels, cannons
// and pulses on some lines, round the place where a surface's first drawing stands.
import { buildClocks } from '../../../src/clocks.js';
import { someDir, step, turned } from '../../../src/draw-geom.js';
import { createDrawing, makeElement, makeStroke, packDrawing, startPlace } from '../../../src/draw-model.js';
import { drawnWord } from '../../../src/draw-word.js';
import { baseFluidDomain } from '../../../src/fluid-domain.js';
import { makeModel } from '../../../src/model.js';
import { tcGroup } from '../../../src/tc-kernel.js';

const INKS = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', '#f2b134', '#ffffff'];

export function manyThings(sig, { lines = 6, wheels = 5, cannons = 8, pulses = 2, balls = 8, alpha = 1 } = {}) {
  const base = baseFluidDomain(makeModel(sig)), { kind } = base, flat = kind === 'E' ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0 } : null;
  const { c, r } = startPlace(buildClocks(tcGroup(base), null, flat, !!(base.rosette || base.hasFunnel))), dr = createDrawing(), d0 = someDir(kind, c), at = (a, s) => step(kind, c, turned(kind, c, d0, a), s * r), ink = (k) => INKS[k % INKS.length], w = 0.03 * r;
  for (let k = 0; k < lines; k++) dr.items.push(makeStroke(kind, Array.from({ length: 19 }, (_, i) => at(1.3 * k + 0.16 * i, 0.3 + 0.05 * i + 0.02 * Math.sin(3 * i))).flat(), { ink: ink(k), w, a: alpha }));
  for (let k = 0; k < wheels; k++) dr.items.push(makeElement(kind, 'wheel', at(0.4 + 1.57 * k, 0.25 + 0.1 * k), d0, { ink: ink(k + 1), r: 0.22 * r, n: 5, speed: 1 + 0.25 * k, w }));
  for (let k = 0; k < cannons; k++) { const p = at(1.1 + 2.09 * k, 0.75 - 0.06 * k); dr.items.push(makeElement(kind, 'cannon', p, turned(kind, p, someDir(kind, p), 0.9 + k), { ink: ink(k + 3), r: 0.05 * r, n: balls, speed: 5 * r, life: 1, w })); }
  for (let k = 0; k < pulses; k++) dr.items.push(makeElement(kind, 'pulse', at(2.5 + k, 0.35), d0, { ink: ink(k + 2), n: 2, speed: 0.8 * r, life: 1, w }));
  return drawnWord(packDrawing(dr, kind));
}
