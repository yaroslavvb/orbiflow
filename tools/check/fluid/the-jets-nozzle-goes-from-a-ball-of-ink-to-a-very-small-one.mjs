import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His ask, typed Mon 28 Dec 2026, about 16:54, after Orbiflow Mini had got a very small nozzle in place of large soft balls of ink: "Can you make this a parameter to Jets, which appears on long
// press? I want to experiment with it. Identify the relevant parameter which lets me get the old view and the new view" (Hub #616). The parameter is how wide a nozzle is (src/nozzle.js). By itself
// that made the streams dim: a spot of ink is laid at every step, and fluid is under one that is five times as narrow for a fifth of the time. So here, wherever ink is laid by programs of its own:
// a very small nozzle inks far less of the picture than a ball, in streams that are as bright as the ball's, and a page that is told of another size while it runs has the picture of that size.
section('The Jets\' nozzle goes from a large ball of ink to a very small one: thin streams as bright as the ball\'s, on the plane, a disc, a ball, up a cusp, in a window of the zoom and where time runs backwards', async () => {
  const err0 = errors.length, pct = (x) => `${(100 * x).toFixed(0)} %`;
  const VIEWS = [['2222', 'k=2222'], ['2223', 'k=2223'], ['∗23∞', 'k=*23i'], ['432', 'k=432'], ['∗238 at 9.2×', 'k=*238&z=9.2'], ['ff on the geodesic strip', 'k=ff&chart=geodesic'], ['ff on its ring', 'k=ff&chart=ring'], ['442 with a time reversal', 'k=442&tc=t2.r0.0']];
  /** How much of the picture is inked, and how bright the brightest twentieth of that is, the mean of ten looks over five seconds. */
  const look = (page) => page.evaluate(async () => {
    const S = window.__step; let lit = 0, peak = 0;
    for (let k = 0; k < 10; k++) {
      await S.frames(30);
      const { data, w } = window.orbiflow.shot(), h = data.length / 4 / w, round = window.orbiflow.state().kind !== 'E', { geom: G } = window.orbiflow.paintView(), hole = G?.hole ? (1.02 * G.hole * G.Rpx * w) / document.getElementById('c2').getBoundingClientRect().width : 0, many = new Uint32Array(256); let n = 0, on = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (round) { const far = Math.hypot(x - w / 2, y - h / 2); if (far > 0.44 * Math.min(w, h) || far < hole) continue; }      // (a disc or a ball, and nothing round it; nor what is in a ring's hole)
        const i = 4 * (y * w + x), m = Math.max(data[i], data[i + 1], data[i + 2]); n++; if (m > 70) { many[m]++; on++; }
      }
      let left = 0.05 * on, at = 255; while (at > 0 && (left -= many[at]) > 0) at--;
      lit += on / n / 10; peak += at / 10;
    }
    return { lit, peak };
  });
  const rows = await Promise.all(VIEWS.map(async ([name, hash]) => {
    const { ctx, page } = await stepped(`${hash}&print=jets&marks=0&theme=dark&nozzle=0.2`), r = { name };
    await page.evaluate(() => window.__step.frames(240)); r.small = await look(page);
    await page.evaluate(async () => { window.orbiflow.fluid.nozzle(1); await window.__step.frames(480); }); r.ball = await look(page);
    await page.evaluate(async () => { window.orbiflow.fluid.nozzle(0.2); await window.__step.frames(480); }); r.again = await look(page);
    // (a page that is stopped, told of balls: it grows on for six seconds, two steps to a picture, and ends at the moment at which it stood; with a time reversal twice round its period, which is as long, for half of its picture is the ink of a round before)
    if (name === '2222' || name.startsWith('442')) r.stopped = await page.evaluate(async () => {
      const o = window.orbiflow, S = window.__step, lit = () => { const { data } = o.shot(); let on = 0; for (let i = 0; i < data.length; i += 4) on += Math.max(data[i], data[i + 1], data[i + 2]) > 70; return on / data.length; };
      const jumps = () => { const f = o.fidelity.get(); return (f.pops || 0) + (f.events || []).filter((e) => e.kind === 'visual-jump').length; };
      o.setPrintPaused(true); await S.frames(10); const was = lit(), { clock, wanted } = o.jetsTurn(), before = jumps();
      o.fluid.nozzle(1); await S.frames(380); const now = o.jetsTurn(), then = lit(); await S.frames(20);
      return { times: then / was, off: Math.abs(now.clock - clock - (wanted ? 12 : 0)), film: !!now.ready === wanted, rests: o.jetsTurn().clock === now.clock, jumps: jumps() - before };
    });
    r.film = await page.evaluate(() => { const t = window.orbiflow.jetsTurn(); return !!t?.ready && t.shown >= 1; });
    await ctx.close(); return r;
  }));
  const say = (r) => `${r.name}: inked ${pct(r.small.lit)}, by balls ${pct(r.ball.lit)}, again ${pct(r.again.lit)}; bright ${r.small.peak.toFixed(0)}, ${r.ball.peak.toFixed(0)}, ${r.again.peak.toFixed(0)}`;
  ok(rows.every((r) => r.small.lit > 0.004 && r.small.lit < 0.7 * r.ball.lit), 'at 0.2 far less of the picture is inked than at 1', rows.map(say).join(' | '));
  ok(rows.every((r) => r.small.peak > 0.6 * r.ball.peak), 'and what is inked is bright', rows.map(say).join(' | '));
  ok(rows.every((r) => Math.abs(r.again.lit / r.small.lit - 1) < 0.35 && Math.abs(r.again.peak / r.small.peak - 1) < 0.25), 'a page that is told of balls and of the small nozzle again while it runs has the picture of that one', rows.map(say).join(' | '));
  const stopped = rows.filter((r) => r.stopped);
  ok(stopped.length === 2 && stopped.every(({ stopped: s }) => s.times > 1.5 && s.off < 0.02 && s.film && s.rests && s.jumps === 0), 'a page that is stopped has balls too once it is told, and stands again at the same moment, with a time reversal too, whose film is kept; and the page\'s own meter counts no jump of the picture',
    stopped.map(({ name, stopped: s }) => `${name}: ${s.times.toFixed(1)} times as much ink, the clock ${s.off.toFixed(3)} s off${s.film ? '' : ', and no film'}${s.rests ? '' : ', still running'}, ${s.jumps} jumps`).join(' | '));
  ok(rows.at(-1).film && !rows[0].film, 'the last of the views has its film', String(rows.at(-1).film));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
