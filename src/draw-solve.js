// draw-solve.js — Solve, for the things that move by themselves: every wheel at a speed that closes, every cannon moved until
// its ball comes back to it, by steps that are shown (the head of draw-ui.js says what; draw-motion.js has how).

import { foldedItems, replaceItems, unfolded } from './draw-model.js';
import { DRAW_PERIOD, solveCannon, closeWheel, restand } from './draw-motion.js';
import { gapText } from './draw-bar.js';

const SOLVE_STEP_MS = 110;          // how long each Newton step is shown

/** `ui`, `parts`: what the hand and the bar share (createDrawUi); `view`: draw-view.js; `redraw`: the page's; `loopProblem`: as createDrawBar has it. */
export function createDrawSolve({ ui, parts, view, redraw, loopProblem }) {
  const { chip, solveKey } = parts.bar, { mine, changed } = parts.acts;
  /**
   * Every wheel that leaves a seam gets the nearest speed that closes; every cannon whose way is open is moved until
   * it closes. The cannons' Newton steps are shown one after another. Resolves to { closed, failed, steps, gap,
   * wheels }, or to null where there was nothing to stand on.
   */
  return function solve({ show = true } = {}) {
    const fr = parts.keep.frame();
    if (!fr || !ui.cur || ui.solving) return Promise.resolve(null);
    // Never solve on the unshifted fallback after the requested plan failed.
    const problem = loopProblem();
    if (problem) return Promise.resolve({ closed: 0, failed: 1, problem });
    const plans = [], changes = [];
    for (const f of foldedItems(ui.cur, fr.set, fr.locate)) {
      const it = f.of;
      if (it.type === 'wheel' && fr.loop) { const next = closeWheel(it); if (next.speed !== it.speed) changes.push([it.id, next]); }
      if (it.type === 'stroke' && it.beads > 0 && fr.loop && Math.abs(it.speed - Math.round(it.speed)) > 1e-9) changes.push([it.id, { ...it, speed: Math.round(it.speed) || (it.speed < 0 ? -1 : 1) }]);
      if (it.type === 'cannon' && !f.closed) plans.push({ f, res: solveCannon(fr.set, fr.locate, f, DRAW_PERIOD) });
    }
    const wheels = changes.length;
    const finish = () => {
      let closed = 0, failed = 0, steps = 0, gap = 0;
      for (const p of plans) {
        if (!p.res.ok) { failed++; continue; }
        closed++; changes.push([p.f.id, unfolded(fr.kind, p.res.el)]);
        steps = Math.max(steps, p.res.steps.length - 1); gap = Math.max(gap, p.res.gap);
      }
      ui.solving = null;
      view.setLive(null);
      if (changes.length) { mine(); replaceItems(ui.cur, changes); }
      changed('solve');
      if (plans.length) {
        if (failed) {
          chip.textContent = closed ? `${closed} closed · ${failed} failed` : 'No cannon loop found';
          chip.title = plans.find(p => !p.res.ok).res.why;
        } else {
          chip.textContent = `${fr.loop ? `loop ${DRAW_PERIOD} s` : 'free'} · closed in ${steps} step${steps === 1 ? '' : 's'}`;
        }
      }
      return { closed, failed, steps, gap, wheels };
    };
    const most = plans.reduce((n, p) => Math.max(n, p.res.ok ? p.res.steps.length : 0), 0);
    if (!show || !most || typeof setTimeout !== 'function') return Promise.resolve(finish());
    // (the steps, shown: each cannon where the step has it, its way dashed, and how far it still is from closing)
    ui.solving = { k: 0 };
    parts.bar.sync();
    solveKey.disabled = true;
    const hide = new Set(plans.filter((p) => p.res.ok).map((p) => p.f.id));
    return new Promise((done) => {
      const tick = () => {
        const k = ui.solving.k, items = [];
        let gap = 0;
        for (const p of plans) {
          if (!p.res.ok) continue;
          const st = p.res.steps[Math.min(k, p.res.steps.length - 1)];
          gap = Math.max(gap, st.gap);
          items.push(restand(fr.set, fr.locate, { ...p.f, speed: st.len / p.f.life, closed: null }, st.q, st.dir));
        }
        view.setLive({ items, ways: items, hide, rev: ++ui.liveRev });
        redraw();
        chip.textContent = `step ${Math.min(k, most - 1)} · gap ${gapText(gap)}`;
        if (k >= most - 1) { setTimeout(() => { solveKey.disabled = false; done(finish()); }, 2 * SOLVE_STEP_MS); return; }
        ui.solving.k++;
        setTimeout(tick, SOLVE_STEP_MS);
      };
      tick();
    });
  };
}
