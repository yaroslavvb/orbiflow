import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('n-1217-120755-1: Mirror Play stays locked on Mirror A and hyperbolic mirrors without exponential drift', async () => {
  const err0 = errors.length;

  async function measureMirrorPlay(hash, frameChunks, expect = {}) {
    const { ctx, page } = await stepped(hash, 'laptop');
    try {
      return await page.evaluate(async ({ frameChunks, expect }) => {
        const app = window.orbiflow;
        const S = window.__step;
        function nearestMirror(segs, Fn) {
          let best = null;
          for (const seg of segs || []) {
            const a = seg[0], b = seg[1];
            if (!a || !b) continue;
            const c = [
              a[1] * b[2] - a[2] * b[1],
              a[2] * b[0] - a[0] * b[2],
              -(a[0] * b[1] - a[1] * b[0]),
            ];
            const q = c[0] * c[0] + c[1] * c[1] - c[2] * c[2];
            if (!(q > 1e-24)) continue;
            const s = Math.sqrt(q);
            const n = [c[0] / s, c[1] / s, c[2] / s];
            const err = Math.min(
              Math.hypot(n[0] - Fn[0], n[1] - Fn[1], n[2] - Fn[2]),
              Math.hypot(n[0] + Fn[0], n[1] + Fn[1], n[2] + Fn[2]),
            );
            if (!best || err < best.err) {
              best = { err, distOrigin: Math.asinh(Math.abs(n[2])) };
            }
          }
          return best;
        }

        const p0 = app.play();
        const Fn0 = p0 && p0.F ? [p0.F[1], p0.F[4], p0.F[7]] : null;
        const m0 = Fn0 ? nearestMirror(app.scene().segs, Fn0) : null;
        let maxErr = m0 ? m0.err : Infinity;
        let maxDistOrigin = m0 ? m0.distOrigin : Infinity;
        let maxDistDelta = 0;

        for (let i = 0; i < frameChunks; i++) {
          await S.frames(600);
          const p = app.play();
          const Fn = p && p.F ? [p.F[1], p.F[4], p.F[7]] : Fn0;
          const m = Fn ? nearestMirror(app.scene().segs, Fn) : null;
          if (!m) {
            maxErr = Infinity;
            maxDistOrigin = Infinity;
            maxDistDelta = Infinity;
          } else {
            maxErr = Math.max(maxErr, m.err);
            maxDistOrigin = Math.max(maxDistOrigin, m.distOrigin);
            if (m0) maxDistDelta = Math.max(maxDistDelta, Math.abs(m.distOrigin - m0.distOrigin));
          }
        }

        const pEnd = app.play();
        const stEnd = app.state();
        return { p0, pEnd, stEnd, m0, maxErr, maxDistOrigin, maxDistDelta, expect };
      }, { frameChunks, expect });
    } finally {
      await ctx.close();
    }
  }

  // Case 1: Exact user URL (*642 dir=mirror.0 paused Jets at rate=4)
  const r1 = await measureMirrorPlay(
    'k=*642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_1.5707963268_1.2909961846_0&rate=4&dir=mirror.0&play=1&paused=1',
    4,
  );
  const d1 = JSON.stringify({
    kind0: r1.p0?.kind, len0: r1.p0?.len, lapsEnd: r1.pEnd?.laps, doneEnd: r1.pEnd?.done,
    maxErr: r1.maxErr, maxDistOrigin: r1.maxDistOrigin, printPaused: r1.stEnd?.printPaused,
  });
  ok(r1.p0 && r1.p0.kind === 'go', '*642 Mirror A Play active', d1);
  ok(Math.abs((r1.p0?.len || 0) - Math.acosh(5)) < 1e-6, '*642 Mirror A has exact period acosh(5)', d1);
  ok((r1.pEnd?.laps || 0) >= 20 && (r1.pEnd?.done || 0) > 50, '*642 Mirror A completes >= 20 laps and > 50 hyp units', d1);
  ok(r1.maxErr < 1e-6 && r1.maxDistOrigin < 1e-6, '*642 Mirror A stays locked and centered at origin (<1e-6)', d1);
  ok(r1.stEnd?.printPaused === true, '*642 paused Jets flag remains preserved', d1);

  // Case 2: *237 mirror.2 on chain at rate=16 (at 8 until his note of Sun 27 Dec 2026, 20:27: a lap is two ways from a center to the next one like it, and takes two periods since, not one)
  const r2 = await measureMirrorPlay(
    'k=*237&print=chain&rate=16&dir=mirror.2&play=1',
    2,
  );
  const d2 = JSON.stringify({
    kind0: r2.p0?.kind, len0: r2.p0?.len, lapsEnd: r2.pEnd?.laps, doneEnd: r2.pEnd?.done,
    maxErr: r2.maxErr, maxDistDelta: r2.maxDistDelta,
  });
  ok(r2.p0 && r2.p0.kind === 'go', '*237 mirror.2 Play active', d2);
  ok((r2.p0?.len || 0) > 1, '*237 mirror.2 has positive closed period', d2);
  ok((r2.pEnd?.laps || 0) >= 15 && (r2.pEnd?.done || 0) > 60, '*237 mirror.2 completes >= 15 laps and > 60 hyp units', d2);
  ok(r2.maxErr < 1e-6 && r2.maxDistDelta < 1e-6, '*237 mirror.2 stays locked without drift (<1e-6)', d2);

  ok(errors.length === err0, 'no page errors during hyperbolic Mirror Play', errors.slice(err0).join('; '));
});
