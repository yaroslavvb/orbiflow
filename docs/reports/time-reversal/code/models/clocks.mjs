#!/usr/bin/env node
// clocks.mjs — a model written for this page: the Clocks, the pencil and Draw under a time reversal, run headless
// from the app's own code (src/clocks.js, src/fluid-domain.js, src/draw-motion.js, with the surfaces of src/model.js).
// No browser: each function is called as the page calls it, on the plan the app makes for the address.
//   1  the law on the Clocks: at g x and time ±t + τT/m the print shows what it shows at x and t (clockAt, at seven
//      places and six moments a generator), and how often the reversing copies would agree if read forwards instead;
//   2  the same on ∗642 at t4.r1.0.r2 for the words a, b, c, ab, ac, ca, bc, six points and seven moments;
//   3  one point of a scroll's band and when it is inked, at home and across a and c;
//   4  the shutter: what fillSweep and fillSweepBack lay at one moment;
//   5  a pencil stroke's copies in a copy that turns time (strokeEchoes), and a Draw wheel (copyTime, wheelTurn).
//
//   node docs/reports/time-reversal/code/models/clocks.mjs [--check | --write]      (under a second)
import { model, src, fix } from './lib.mjs';

const { makeModel } = await src('model.js');
const FD = await src('fluid-domain.js');
const S = await src('tc-store.js');
const K = await src('tc-kernel.js');
const { apply3, mul3 } = await src('tc-group.js');
const C = await src('clocks.js');
const D = await src('draw-motion.js');

FD.tcSetRetryMs(0);
/** The app's plan for a surface at an address, and its Clocks. */
function clocksAt(sig, text) {
  const m = makeModel(sig);
  S.tcClear();
  S.tcSet({ ...S.tcParse(text), sig: FD.tcSigOf(m) });
  const base = FD.baseFluidDomain(m), grp = K.tcGroup(base), plan = FD.tcPlanOn(m, base);
  if (!plan || !plan.tc) throw new Error(`${sig} ${text}: the app makes no plan`);
  const flat = base.kind === 'E' ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0 } : null;
  const set = C.buildClocks(grp, plan.tc, flat, !!(base.rosette || base.hasFunnel));
  const onSurface = set.kind === 'H' ? (x) => [x[0], x[1], Math.hypot(1, x[0], x[1])]
    : set.kind === 'S' ? (x) => { const l = Math.hypot(...x); return x.map((c) => c / l); } : (x) => [x[0], x[1], 1];
  return { m, base, set, onSurface, gens: K.tcGens(base, 0), a: S.tcGet() };
}
const at = (set, x, t) => C.clockAt(set, (tc, y) => K.tcLocate(tc, y), x, t);

await model('clocks', 'the Clocks, the pencil and Draw under a time reversal, from the app\'s own code (a model written for this page)', (put, note) => {
  // 1. the law on the Clocks
  const PLACES = [[0, 0], [0.3, 0.42], [-0.28, -0.4], [0.2, -0.3], [-0.1, 0.55], [0.5, 0.1], [-0.45, 0.2]];
  const MOMENTS = [0.4, 1.7, 3.3, 4.9, -2.2, 5.5];
  const lawOf = (sig, text) => {
    const { set, onSurface, gens, a } = clocksAt(sig, text), T = C.CLOCK_PERIOD, images = S.tcImages(a, gens.length);
    const places = PLACES.map((uv) => onSurface(set.lay([uv])[0]));
    let agree = 0, total = 0, fwdAgree = 0, fwdTotal = 0;
    gens.forEach((g, i) => {
      const im = images[i], then = (t) => (im.r ? -t : t) + (im.t * T) / a.m;
      for (const x of places) for (const t of MOMENTS) {
        const here = at(set, x, t), y = onSurface(apply3(g.M, x)), there = at(set, y, then(t));
        total++;
        if (here.inside === there.inside && here.full === there.full) agree++;
        if (im.r) { fwdTotal++; if (at(set, y, t + (im.t * T) / a.m).full === here.full) fwdAgree++; }
      }
    });
    return { law: `${agree} of ${total}`, fwd: `${fwdAgree} of ${fwdTotal}` };
  };
  {
    const r642 = lawOf('*642', 't4.r1.0.r2'), r442 = lawOf('*442', 't4.r1.0.r2');
    if (r642.law !== r442.law || r642.fwd !== r442.fwd) throw new Error(`∗642 and ∗442 differ: ${JSON.stringify([r642, r442])}`);
    put('law.642', r642.law, '∗642 and ∗442 at t4.r1.0.r2 (the same counts on both): looks that agree with the law, of all checked');
    put('fwd.642', r642.fwd, 'the same with the reversing copies read forwards (t + τT/m): looks that still agree');
    const ro = lawOf('o', 't4.r0.2');
    put('law.o', ro.law, 'o at t4.r0.2: looks that agree with the law');
    put('fwd.o', ro.fwd, 'o at t4.r0.2, read forwards');
    const r333 = lawOf('*333', 't3.r1.r2.r0');
    put('law.333', r333.law, '∗333 at t3.r1.r2.r0: looks that agree with the law');
    put('fwd.333', r333.fwd, '∗333 at t3.r1.r2.r0, read forwards');
  }
  // 2. words on ∗642, with the phase too
  const { set, onSurface, gens } = clocksAt('*642', 't4.r1.0.r2'), T = C.CLOCK_PERIOD, N = set.N, M = set.m;
  const Gm = { a: gens[0].M, b: gens[1].M, c: gens[2].M }, Wv = { a: set.walls[0].vi, b: set.walls[1].vi, c: set.walls[2].vi };
  const valOf = (w) => [...w].reduce((v, ch) => set.mul[v * N + Wv[ch]], 0);
  const matOf = (w) => [...w].reduce((A, ch) => mul3(A, Gm[ch]), [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  {
    const pts = set.lay([[0, 0], [0.3, 0.42], [-0.28, -0.4], [0.2, -0.3], [-0.1, 0.55], [0.5, 0.1]]);
    let checks = 0, bad = 0, differ = 0;
    for (const w of ['a', 'b', 'c', 'ab', 'ac', 'ca', 'bc']) {
      const g = matOf(w), v = set.vals[valOf(w)], then = (s) => (v.r ? -s : s) + (v.t * T) / M;
      for (const x of pts) for (const s of [0.4, 1.7, 3.3, 4.9, -2.2, 0.75, 3.75]) {
        const y = onSurface(apply3(g, x)), here = at(set, x, s), there = at(set, y, then(s));
        checks++;
        if (here.inside !== there.inside || here.full !== there.full || Math.abs(((here.phase - there.phase) % 1 + 1.5) % 1 - 0.5) > 1e-9) bad++;
        if (v.r && here.inside && at(set, y, s + (v.t * T) / M).full !== here.full) differ++;
      }
    }
    put('words.checks', String(checks), '∗642 at t4.r1.0.r2, the words a, b, c, ab, ac, ca, bc at 6 points and 7 moments: checks of the law (look and phase)');
    put('words.bad', String(bad), 'of those, failures');
    put('words.fwd', String(differ), 'read forwards, the places where a reversing copy differs from the law');
  }
  // 3. one point of the middle line of a scroll, about 30 % along its band
  {
    let best = null;
    for (let i = 0; i < C.SCROLL.K; i++) {
      const p = C.SCROLL.spine[i], f = C.alongScroll(p[0], p[1]);
      if (!best || Math.abs(f - 0.3) < Math.abs(best.f - 0.3)) best = { p, f };
    }
    put('point.along', fix(best.f, 4), 'the point of a scroll\'s middle line nearest 0.3 along its band: how far along it is');
    const [x] = set.lay([best.p]);
    // read every millisecond of a period, then each change of the look found between its two readings by halving
    // the gap 40 times (to 1e−15 s), so the ends are clockAt's own, not the nearest millisecond's
    const inked = (w) => {
      const y = w ? onSurface(apply3(matOf(w), x)) : x, out = [], STEP = T / 6000, full = (s) => at(set, y, s).full;
      const edge = (lo, hi) => {
        const was = full(lo);
        for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (full(mid) === was) lo = mid; else hi = mid; }
        return (lo + hi) / 2;
      };
      let prev = full(0), open = prev ? 0 : null;
      for (let k = 1; k <= 6000; k++) {
        const s = k * STEP, now = full(s);
        if (now !== prev) { const e = edge(s - STEP, s); if (now) open = e; else { out.push([open, e]); open = null; } }
        prev = now;
      }
      if (open !== null) out.push([open, T]);
      return out.map(([p, q]) => `${+p.toFixed(3)}–${+q.toFixed(3)} s`).join(' and ');
    };
    put('point.home', inked(''), 'that point at home on ∗642 at t4.r1.0.r2: when it is inked, over one period (the ends found by halving)');
    put('point.a', inked('a'), 'its copy across a (value r1): when it is inked');
    put('point.c', inked('c'), 'its copy across c (value r2): when it is inked');
  }
  // 4. the shutter at part 0.2 of the period, open for 0.03 of it
  {
    const span = (sw) => `${fix(Math.min(...sw.slices.map((s) => s.s0)), 2)}, ${fix(Math.max(...sw.slices.map((s) => s.s1)), 2)}`;
    const solid = (sw) => sw.solids.map(([a, b]) => `${fix(a, 0)}, ${fix(b, 2)}`).join('; ');
    const f = C.fillSweep(0.2, 0.03, 0, 6), b = C.fillSweepBack(0.2, 0.03, 0, 6);
    put('shutter.fwd.solid', solid(f), 'a forward band at q = 0.2, dΦ = 0.03 (fillSweep): solid over this stretch of the band');
    put('shutter.fwd.smear', span(f), 'and smeared over this one');
    put('shutter.back.solid', solid(b), 'a backward band at the same part (fillSweepBack): solid over');
    put('shutter.back.smear', span(b), 'and smeared over');
  }
  // 5. a pencil stroke drawn at home from 1.0 s to 1.4 s, and a Draw wheel
  {
    const m = makeModel('*642');
    S.tcClear();
    FD.buildFluidDomain(m);
    S.tcSet({ ...S.tcParse('t4.r1.0.r2'), sig: FD.tcSigOf(m) });
    const d = FD.buildFluidDomain(m), tc = d.tc;
    const onH = (p) => [p[0], p[1], Math.hypot(1, p[0], p[1])];
    const sp = FD.strokeSplats(m, d, { p: onH([0.05, 0.02]) }, { p: onH([0.17, 0.09]) }, [0.9, 0.5, 0.1], { targetPx: 0, zoom: 1 });
    const r1 = tc.vals.findIndex((v) => v.r && v.t === 1), n = sp.length;
    const due = sp.map((s, i) => {
      const now = 1 + (0.4 * i) / Math.max(1, n - 1), e = FD.strokeEchoes(d, [s], now).find((x) => x.kind === r1);
      return fix(now + e.wait, 1);
    });
    put('pencil.r1', due.join(', '), `a stroke of ${n} splats drawn at home from 1.0 s to 1.4 s: when each comes out in the copy of value r1, first point first`);
    const el = { phase: 0, speed: 1 }, Tm = D.DRAW_PERIOD, deg = (x) => fix(((x * 180) / Math.PI % 360 + 360) % 360, 0);
    const wheel = (v) => [1, 1 + 1 / 60].map((t) => deg(D.wheelTurn(el, D.copyTime(t, v.t / tc.m, Tm, true, !!v.r), Tm)));
    const home = wheel({ t: 0 }), back = wheel(tc.vals[r1]);
    put('wheel.home', `${home[0]}° to ${home[1]}°`, 'a Draw wheel at home, from t = 1 s to a frame later');
    put('wheel.r1', `${back[0]}° to ${back[1]}°`, 'the same wheel in the copy of value r1');
    note(`Draw's period ${Tm} s; the pencil's copies are laid by strokeEchoes, the wheel's angle by wheelTurn at copyTime`);
  }
  S.tcClear();
});
