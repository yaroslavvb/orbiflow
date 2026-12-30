import { section, ok, open, rest } from '../harness.mjs';

// ---- the Weave is one at every Length
// Left of the pass that he had asked for on Sat 26 Dec 2026 ("go through requests and keep improving the main orbiflow app"). A band went by the shortest closed line alone, so as a Length was pulled to either end all but one left the
// picture: on oo at 15 Lengths of 25, on o3 at 20, and on fff, which is all ends, three bands that never meet were all there ever was. Now two bands cross at every Length (src/weave-across.js). Here a slider is pulled in the page itself, and
// what is judged is what the page hands its painter: test/weave-across.test.js asks the rule on every surface.
section('the Weave of a hyperbolic surface is one at every Length: two of its bands cross in the picture, and none leaps as the slider is pulled from end to end', async () => {
  const { ctx, page: W } = await open({ viewport: { width: 1100, height: 800 } }, 'k=oo&print=weave&marks=0&dec=1', true, true);
  await W.evaluate(() => { const d = window.orbiflow.disc, draw = d.draw; d.draw = function (o) { window.__lastDraw = o; return draw.apply(this, arguments); }; });
  for (const [sig, steps] of [['oo', 320], ['o3', 160], ['fff', 160]]) {
    await W.evaluate((h) => { location.hash = h; }, `k=${sig}&print=weave&marks=0&dec=1`);
    await W.waitForFunction((s) => window.orbiflow.state().sig === s && window.orbiflow.state().print === 'weave' && !!window.orbiflow.weave() && document.querySelectorAll('.card input[type=range]').length > 0, sig);
    await rest(W);
    const r = await W.evaluate(async (steps) => {
      const fn = window.orbiflow, el = document.querySelectorAll('.card')[0].querySelectorAll('input[type=range]')[0], lo = Number(el.min), hi = Number(el.max), later = (ms) => new Promise((done) => setTimeout(done, ms));
      const md = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2], mc = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])];
      /** How far from the middle of the disc, 1 at its rim, two bands cross that are both two thirds as wide as the widest there is: the nearest such crossing. */
      const crossedAt = () => {
        const all = window.__lastDraw.weave.flatMap((g) => g.lines), most = Math.max(...all.map((l) => l.half)), on = all.filter((l) => l.half >= (2 / 3) * most);
        let best = 1;
        on.forEach((a, i) => { for (const b of on.slice(0, i)) { const g = md(a.n, b.n); if (!(g * g < 1 - 1e-9)) continue; const x = mc(a.n, b.n), q = -md(x, x); if (q > 0) best = Math.min(best, Math.tanh(Math.acosh(Math.max(1, Math.abs(x[2]) / Math.sqrt(q))) / 2)); } });
        return best;
      };
      /** Each class with its share of a full band: the shortest line has all of one. */
      const shares = () => { const cs = fn.weave().classes, full = Math.max(...cs.map((c) => c.half)); return new Map(cs.filter((c) => c.half > 0).map((c) => [c.key, c.half / full])); };
      const far = (a, b) => { let c = 0; for (let j = 0; j < a.length; j += 4) if (Math.abs(a[j] - b[j]) + Math.abs(a[j + 1] - b[j + 1]) + Math.abs(a[j + 2] - b[j + 2]) > 40) c++; return c / (a.length / 4); };
      const put = async (v) => {
        el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true }));
        let shot = fn.shot();
        // (lines carried too far are looked for anew at once where that is quick, else when the slider has stood for a moment)
        if (fn.weave().stale >= 1) { await later(200); shot = fn.shot(); }
        return shot.data.slice();
      };
      const out = { lo, hi, worst: 0, worstAt: 0, none: [], leap: 0, leapAt: 0, moved: [], fresh: 0 };
      let last = await put(lo), was = shares();
      for (let i = 0; i <= steps; i++) {
        const v = lo + ((hi - lo) * i) / steps;
        if (i) {
          const now = await put(v), has = shares();
          for (const k of new Set([...was.keys(), ...has.keys()])) { const d = Math.abs((was.get(k) ?? 0) - (has.get(k) ?? 0)); if (d > out.leap) { out.leap = d; out.leapAt = v; } }
          out.moved.push(far(last, now)); last = now; was = has;
        }
        const x = crossedAt(); if (x > out.worst) { out.worst = x; out.worstAt = v; } if (x >= 1) out.none.push(v);
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
      out.step = (hi - lo) / steps;
      return out;
    }, steps);
    ok(!r.none.length && r.worst < 0.98, `on ${sig} two bands, each two thirds as wide as the widest, cross at every Length from ${r.lo} to ${r.hi}, inside the picture and not by its rim alone`,
      r.none.length ? `(none do at ${r.none.length} of ${steps + 1}, first at ${r.none[0].toFixed(2)})` : `(the farthest out, at Length ${r.worstAt.toFixed(2)}, ${(100 * r.worst).toFixed(0)} % of the way to the rim)`);
    const spike = r.moved.reduce((s, m, i) => (i && i + 1 < r.moved.length ? Math.max(s, m / (Math.max(r.moved[i - 1], r.moved[i + 1]) + 0.004)) : s), 0);
    ok(r.leap <= 0.08 * (r.step / 0.01) && spike < 3, `on ${sig} no band leaps as its Length is pulled from end to end in small steps: none changes by more than 0.08 of a full one in a hundredth of a Length, and no step changes the picture far more than the steps beside it`,
      `(at the most ${(r.leap / (r.step / 0.01)).toFixed(3)} in a hundredth, at Length ${r.leapAt.toFixed(2)}; the picture ${spike.toFixed(1)} times as much as beside)`);
    // and a page that is opened where the slider was let go has the same bands
    await rest(W);
    const mine = () => W.evaluate(() => { const cs = window.orbiflow.weave().classes, full = Math.max(...cs.map((c) => c.half)); return cs.filter((c) => c.half > 0.01 * full).map((c) => `${c.len.toFixed(4)} ${(c.half / full).toFixed(3)}`).sort().join(', '); });
    const slid = await mine(), { ctx: c2, page: P } = await open({ viewport: { width: 1100, height: 800 } }, (await W.evaluate(() => window.orbiflow.state().address)), true, true);
    await P.waitForFunction(() => !!window.orbiflow.weave()); await rest(P);
    const opened = await P.evaluate(() => { const cs = window.orbiflow.weave().classes, full = Math.max(...cs.map((c) => c.half)); return cs.filter((c) => c.half > 0.01 * full).map((c) => `${c.len.toFixed(4)} ${(c.half / full).toFixed(3)}`).sort().join(', '); });
    ok(slid === opened, `on ${sig} a page that is opened at the Length where the slider was let go has the bands that the slider came to`, `(${slid === opened ? opened : `${slid} beside ${opened}`})`);
    await c2.close();
  }
  await ctx.close();
}, 30);
