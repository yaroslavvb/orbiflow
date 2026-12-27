import { HY } from './hy.mjs';

// ---- his note, Wed 2 Dec 2026: inertial scrolling
export async function inertialHelpers(W) {
  const g = await W.evaluate(() => { const r = document.querySelector('.stage-disc').getBoundingClientRect(); return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) }; });
  const deg = (x) => (x * 180) / Math.PI;
  const frame2 = () => W.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0)))));
  const play = async (moves) => {
    const got = await W.evaluate(async ([x, y, moves]) => {
      const el = document.elementFromPoint(x, y), fr = () => new Promise((r) => requestAnimationFrame(() => r(0)));
      const rec = [], homes = [], began = performance.now();
      const snap = () => { const sc = window.orbiflow.scene(), out = []; if (sc) for (const c of sc.cones) if (!c.port && c.p[2] < 9) out.push(c.f, c.p[0], c.p[1], c.p[2]); rec.push(out); };
      const probe = () => { window.orbiflow.shot(); homes.push({ mid: window.orbiflow.home(), cones: window.orbiflow.scene().cones.filter((c) => !c.port && c.p[2] < Math.cosh(9)).map((c) => [c.f, c.p[0], c.p[1], c.p[2]]) }); };
      snap();
      for (const mv of moves) {
        if (mv.probe) { probe(); continue; }
        if (mv.wait) { const t0 = performance.now(); while (performance.now() - t0 < mv.wait) { await fr(); snap(); } continue; }
        if (mv.w) el.dispatchEvent(new WheelEvent('wheel', { deltaX: mv.w[0], deltaY: mv.w[1], clientX: x, clientY: y, bubbles: true, cancelable: true }));
        // (a finger at that place, and when: its speed is reckoned by its events' own times. By the machine's it was let go as fast as frames came, and a run of thirty lengths of the picture has no digits left below)
        else if (mv.t) el.dispatchEvent(Object.defineProperty(new PointerEvent(mv.t[0], { pointerId: 91, pointerType: 'touch', isPrimary: true, clientX: x + mv.t[1], clientY: y + mv.t[2], bubbles: true, cancelable: true, button: 0, buttons: mv.t[0] === 'pointerup' ? 0 : 1 }), 'timeStamp', { value: began + mv.t[3] }));
        await fr(); snap();
      }
      for (let i = 0; i < 900 && (window.orbiflow.state().moving || i < 12); i++) { await fr(); snap(); }
      probe();
      return { rec, homes };
    }, [g.cx, g.cy, moves]);
    const pts = (a) => { const out = []; for (let i = 0; i < a.length; i += 4) out.push({ f: a[i], p: [a[i + 1], a[i + 2], a[i + 3]] }); return out; };
    let T = HY.I3.slice(), all = 0, most = 0, lost = 0, last = HY.I3;
    for (let k = 1; k < got.rec.length; k++) {
      const was = pts(got.rec[k - 1]).sort((u, v) => u.p[2] - v.p[2]), now = pts(got.rec[k]);
      const p1 = was[0], p2 = p1 && was.find((q) => q !== p1 && HY.dist(q.p, p1.p) > 0.4);
      if (!p2 || now.length < 2) { lost++; last = HY.I3; continue; }
      let step = null, n = 0;
      for (const guess of [last, HY.I3]) {
        const g1 = HY.apply(guess, p1.p), g2 = HY.apply(guess, p2.p);
        step = null; n = 0;
        for (const q1 of now) {
          if (q1.f !== p1.f || HY.dist(q1.p, g1) > 0.6) continue;
          for (const q2 of now) {
            if (q2.f !== p2.f || HY.dist(q2.p, g2) > 0.8 || Math.abs(HY.dist(q1.p, q2.p) - HY.dist(p1.p, p2.p)) > 1e-6) continue;
            step = HY.mul(HY.frameToward(q1.p, q2.p), HY.inv(HY.frameToward(p1.p, p2.p))); n++;
          }
        }
        if (n === 1) break;
      }
      if (n !== 1) { lost++; last = HY.I3; continue; }
      last = step;
      if (HY.dist(HY.ORIGIN, HY.apply(step, HY.ORIGIN)) < 1e-10) continue;
      const t = Math.abs(deg(HY.turnOf(step)));
      all += t; most = Math.max(most, t);
      T = HY.mul(step, T);
    }
    const homes = got.homes.map((h) => { const back = HY.inv(HY.homeSlide(h.mid)); return h.cones.map((c) => [c[0], ...HY.apply(back, c.slice(1))]); });
    return { all, most, lost, frames: got.rec.length, turn: deg(HY.turnOf(T)), moved: HY.dist(HY.ORIGIN, HY.apply(T, HY.ORIGIN)), homes };
  };
  const sameHome = (A, B) => { let worst = 0, seen = 0; for (const c of A) { if (!(c[3] < Math.cosh(3))) continue; seen++; let bd = 9; for (const d of B) if (d[0] === c[0]) bd = Math.min(bd, HY.dist(d.slice(1), c.slice(1))); worst = Math.max(worst, bd); } return { worst, seen }; };
  const fling = (dx, dy, hand = 10, decay = 0.965) => { const out = []; let x = dx, y = dy; for (let i = 0; i < hand; i++) out.push({ w: [dx, dy] }); for (;;) { x *= decay; y *= decay; if (Math.hypot(x, y) < 1) break; if (Math.round(x) || Math.round(y)) out.push({ w: [Math.round(x), Math.round(y)] }); } return out; };
  const circle = (r, rounds, n, phase = 0) => { const m = Math.round(rounds * n), w = (2 * Math.PI) / n, out = []; for (let i = 0; i < m; i++) out.push({ w: [-r * w * Math.sin(phase + w * (i + 0.5)), r * w * Math.cos(phase + w * (i + 0.5))] }); return out; };
  const drag = async (x0, y0, dx, dy, n = 24) => { await W.mouse.move(g.cx + x0, g.cy + y0); await W.mouse.down(); for (let i = 1; i <= n; i++) { await W.mouse.move(g.cx + x0 + (dx * i) / n, g.cy + y0 + (dy * i) / n); await frame2(); } await W.waitForTimeout(150); await W.mouse.up(); await frame2(); };
  const aside = async () => { await drag(-150, 40, 300, -60); await drag(-150, 40, 300, -60); await W.waitForTimeout(200); };
  return { play, sameHome, fling, circle, aside };
}
