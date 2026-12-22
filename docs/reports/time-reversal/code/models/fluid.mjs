#!/usr/bin/env node
// fluid.mjs — a model written for this page: the Jets' fluid as the app sets it up when the page opens, read from the
// app's own code (src/jets.js, src/jet-style.js, src/fluid-quality.js, src/plan-fluid.js), and what its numbers mean
// over a second and over a period of 6 s. Nothing runs on a graphics card here: these are the settings and their
// arithmetic.
//
//   node docs/reports/time-reversal/code/models/fluid.mjs [--check | --write]      (under a second)
import { model, src, srcText, fix } from './lib.mjs';

const { JET_LOOKS, setJetLook } = await src('jets.js');
const { defaultJetStyle } = await src('jet-style.js');
const { resolveViscosityTuning } = await src('fluid-quality.js');
const { TC_PERIOD } = await src('tc-store.js');

await model('fluid', 'the Jets\' fluid at the page\'s defaults (a model written for this page)', (put, note) => {
  const look = setJetLook('glow') || 'glow', L = JET_LOOKS[look] || JET_LOOKS.glow, style = defaultJetStyle('glow');
  note(`the page opens with the look "${look}": ${JSON.stringify(L)}`);
  const grids = [128, 160, 224, 256].map((simRes) => resolveViscosityTuning({ velFade: L.velFade, curl: L.curl, viscosity: L.viscosity, simRes }));
  const one = (f) => { const s = new Set(grids.map(f)); if (s.size !== 1) throw new Error('a setting changes with the grid'); return [...s][0]; };
  const velFade = one((g) => g.velFade), curl = one((g) => g.curl), steps = 60 * TC_PERIOD;
  put('speed', String(style.speed), 'how hard a jet pushes: its stream settles at about this many nozzle radii a second');
  put('curl', String(curl), 'the vorticity confinement as the fluid takes it (resolveViscosityTuning, the same on grids of 128 to 256)');
  const iters = /\['any',\s*Object\.freeze\(\{[^}]*PRESSURE_ITERS:\s*(\d+)/.exec(srcText('plan-fluid.js'));
  put('jacobi', iters ? iters[1] : '?', 'Jacobi sweeps a step that make the flow lose no volume (plan-fluid.js, a desk; a phone has fewer)');
  put('viscosity', String(L.viscosity), 'the viscosity setting of the Jets');
  put('flow.step', String(velFade), 'what the flow keeps of itself each step of 1/60 s');
  put('flow.rate', fix(-60 * Math.log(velFade), 3), 'that as a friction λ per second, −60 ln(keep)');
  put('flow.period', fix(velFade ** steps, 4), `what is left of a motion after a period of ${TC_PERIOD} s (${steps} steps)`);
  put('ink.step', String(L.dyeFade), 'what the ink keeps of itself each step');
  put('ink.rate', fix(-60 * Math.log(L.dyeFade), 3), 'that as a fading μ per second');
  put('ink.period', fix(L.dyeFade ** steps, 3), 'what is left of the ink after a period');
});
