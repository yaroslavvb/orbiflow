#!/usr/bin/env node
// solve.mjs — a model written for this page: the length of the Jets' solve, its pace and its bar, from the app's own
// functions (src/tc-turn.js: turnSolveSteps, turnNeed, createTurnPace, TURN_SOLVE; src/shader-progress-ui.js:
// createShaderProgressUI, given a stand-in for the page). No fluid runs: this is the solve's bookkeeping.
//   1  the solve's steps at the default period, split into the first film, the ramp and the sweeps; other periods;
//   2  how long an ideal solve takes from the moment the piece stands still: every frame on time at 60 a second, with
//      a mouse and under a finger; and on a screen of 30 a second under the first rule, which judged a frame against a
//      picture's time alone, so that every frame was late;
//   3  the words of the bar partway through.
//
//   node docs/reports/time-reversal/code/models/solve.mjs [--check | --write]      (under a second)
import { model, src, int, fix } from './lib.mjs';

const T = await src('tc-turn.js');
const { TC_PERIOD } = await src('tc-store.js');
const { createShaderProgressUI } = await src('shader-progress-ui.js');

await model('solve', 'the solve\'s length, pace and bar (a model written for this page)', (put, note) => {
  // 1. the steps
  const steps = T.turnSolveSteps(TC_PERIOD), rate = T.TURN_SOLVE.rate;
  put('split', [T.turnNeed(TC_PERIOD) * rate, T.TURN_SOLVE.ramp * rate, T.TURN_SOLVE.sweeps * TC_PERIOD * rate].map((x) => int(x)).join(', '),
    `the ${int(steps)} steps at T = ${TC_PERIOD} s: for the first film, for the ramp and for the sweeps`);
  put('periods', [2, 3, 4, 8, 12].map((p) => `${int(T.turnSolveSteps(p))} (${p} s)`).join(', '), 'the solve\'s steps at other periods');
  // 2. the pace, every frame on time, from the moment the piece stands still (TURN_SOLVE.standMs, then the frames)
  const ideal = (touch, hz) => {
    const pace = T.createTurnPace(touch), due = 1000 / hz;
    let left = steps, frames = 0;
    while (left > 0) { left -= frames === 0 ? pace.n : pace.next(due, due); frames++; }
    return (frames * due + T.TURN_SOLVE.standMs) / 1000;
  };
  put('pace.mouse', fix(ideal(false, 60), 2), 'seconds for a whole solve with a mouse, every frame on time at 60 a second, the 350 ms stand included');
  put('pace.touch', fix(ideal(true, 60), 2), 'the same under a finger');
  {
    // the first rule: a frame was late beside a picture's time (1/60 s) alone, so at 30 a second every frame was late
    const due = 1000 / 60, frame = 1000 / 30;
    let n = 3, good = 0, left = steps, frames = 0;
    while (left > 0) {
      if (frame > 1.6 * due) { n = Math.max(1, n - 1); good = 0; } else if (frame < 1.25 * due && ++good >= 6) { n = Math.min(8, n + 1); good = 0; }
      left -= n; frames++;
    }
    put('pace.old30', fix((frames * frame + T.TURN_SOLVE.standMs) / 1000, 1), 'seconds for a whole solve on a screen of 30 a second under the first rule, the stand included');
    note(`under the first rule that screen took ${int(frames)} frames, ${frames > steps - 5 ? 'one step a frame after the first two' : 'more than one step a frame'}`);
  }
  // 3. the bar partway through: step 518 of 1,150 after 2.4 s
  {
    const el = () => ({ textContent: '', style: {}, dataset: {}, setAttribute(k, v) { this[k] = v; } });
    const label = el(), meta = el(), bar = el(), fill = el();
    const root = { hidden: true, dataset: {}, querySelector: (s) => ({ '.shader-progress-label': label, '.shader-progress-meta': meta, '.shader-progress-track': bar, '.shader-progress-fill': fill }[s]) };
    let state = { active: true, label: 'Solving the time reversal', doneLabel: 'Time reversal solved', counts: false, aria: 'Progress of the time reversal solve', total: steps, done: 518, elapsedMs: 2400 };
    const subs = new Set(), timers = [];
    createShaderProgressUI(root, { subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }, getState: () => state },
      { schedule: (fn) => { timers.push(fn); return timers.length; }, clearSchedule: () => {} });
    const tell = () => { for (const f of subs) f(state); for (let i = 0; i < 3 && timers.length; i++) timers.shift()(); };
    tell();
    put('bar.meta', meta.textContent, `the bar's figures at step 518 of ${int(steps)}, 2.4 s in`);
    note(`its words then: ${label.textContent}`);
    state = { ...state, active: false, done: steps, elapsedMs: 0 };
    tell();
    note(`and when the solve is done: ${label.textContent}`);
  }
  // (the solve step by step, when the ring first holds a period and when the gain is whole, is code/jets-check.mjs's)
});
