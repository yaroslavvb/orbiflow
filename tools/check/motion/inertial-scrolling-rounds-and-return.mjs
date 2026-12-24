import { section, ok, open, rest, addressBar } from '../harness.mjs';
import { HY } from '../helpers/hy.mjs';
import { inertialHelpers } from '../helpers/inertial-helpers.mjs';

section('inertial scrolling: rounds and return', async () => {
  const HIS = 'k=3333&p=01a.a23&c=2.63392_0_0&v=1_-1.5590779669_1.0163410078_1.0628051956';
  const W = (await open({ viewport: { width: 1440, height: 900 } }, HIS, true)).page;
  await rest(W); await W.waitForTimeout(600);
  const { play, sameHome, circle, aside } = await inertialHelpers(W);
  await aside();
  {
    // n-1217-113747: with pointer at disc center, long straight + orthogonal trackpad scrolls keep constant 1:1 center speed (no acc drift),
    // while moving the pointer near the rim scales speed by the local hyperbolic metric at the pointer on both Poincaré and Klein discs.
    const measureWheel = async (page, u, v, dx, dy, n = 20) => {
      const res = await page.evaluate(async ([u, v, dx, dy, n]) => {
        const r = document.querySelector('.stage-disc').getBoundingClientRect();
        const x = r.left + r.width / 2 + u * (0.94 * Math.min(r.width, r.height) / 2);
        const y = r.top + r.height / 2 - v * (0.94 * Math.min(r.width, r.height) / 2);
        const pt = window.orbiflow.disc.toPoint(x - r.left, y - r.top);
        const el = document.elementFromPoint(x, y), fr = () => new Promise((res) => requestAnimationFrame(() => res()));
        const g0 = window.orbiflow.gone().slice();
        for (let i = 0; i < n; i++) {
          el.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: dy, clientX: x, clientY: y, bubbles: true, cancelable: true }));
          await fr();
        }
        for (let i = 0; i < 60 && window.orbiflow.state().moving; i++) await fr();
        const g1 = window.orbiflow.gone().slice();
        return { p: pt.p, g0, g1 };
      }, [u, v, dx, dy, n]);
      const S = HY.mul(res.g1, HY.inv(res.g0));
      return HY.dist(res.p, HY.apply(S, res.p));
    };
    const centerFirst = await measureWheel(W, 0, 0, -25, 0, 20); // 500 px right at center
    const centerOrtho = await measureWheel(W, 0, 0, 0, 25, 20);  // 500 px up right after (no 2.6x sideways acceleration)
    const rimDisc = await measureWheel(W, 0.75, 0, -10, 0, 12);  // 120 px at r=0.75 -> 1/(1-0.75^2) ≈ 2.286x per px
    const centerPerPx = centerFirst / 500;
    const orthoPerPx = centerOrtho / 500;
    const rimRatio = (rimDisc / 120) / centerPerPx;
    await addressBar(W);
    await W.evaluate(() => { window.location.hash = window.location.hash.replace(/&?chart=[^&]*/g, '') + '&chart=klein'; });
    await rest(W); await W.waitForTimeout(400);
    const kleinCenter = await measureWheel(W, 0, 0, -20, 0, 20);
    const kleinRimRad = await measureWheel(W, 0.75, 0, -10, 0, 12);
    const kleinRimTrn = await measureWheel(W, 0.75, 0, 0, 10, 12);
    const kCenterPerPx = kleinCenter / 400;
    const kRadRatio = (kleinRimRad / 120) / kCenterPerPx;
    const kTrnRatio = (kleinRimTrn / 120) / kCenterPerPx;
    ok(Math.abs(orthoPerPx / centerPerPx - 1) < 0.03 && Math.abs(rimRatio - 1 / (1 - 0.75 ** 2)) < 0.08 && Math.abs(kRadRatio - 1 / (1 - 0.75 ** 2)) < 0.08 && Math.abs(kTrnRatio - 1 / Math.sqrt(1 - 0.75 ** 2)) < 0.08,
      'two-finger scroll at the centre stays 1:1 without accelerating, and near the rim scales relative to the pointer on Poincaré and Klein discs',
      `(disc ortho/ctr=${(orthoPerPx / centerPerPx).toFixed(3)}, rim=${rimRatio.toFixed(2)} vs ${(1 / (1 - 0.75 ** 2)).toFixed(2)}; klein rad=${kRadRatio.toFixed(2)}, trn=${kTrnRatio.toFixed(2)} vs ${(1 / Math.sqrt(1 - 0.75 ** 2)).toFixed(2)})`);
    await addressBar(W);
    await W.evaluate(() => { window.location.hash = window.location.hash.replace(/&?chart=[^&]*/g, ''); });
    await rest(W); await W.waitForTimeout(400);
    await aside();
  }
  { const strokes = [];
    for (let q = 0; q < 8; q++) { strokes.push(...circle(120, 0.25, 66, (q * Math.PI) / 2)); if (q === 0) strokes.splice(3, 0, { probe: true }); strokes.push({ wait: 300 }); }
    const f = await play(strokes), same = sameHome(f.homes[0], f.homes[f.homes.length - 1]);
    ok(f.homes.length === 2 && same.seen >= 4 && same.worst < 1e-4, 'two rounds of the fingers in eight strokes, lifted between them: the picture keeps the bearings it set out with', `(${same.seen} cone points of the home picture within ${same.worst.toExponential(1)}; turned ${f.turn.toFixed(2)} degrees in all${f.lost ? ', ' + f.lost + ' frames not followed' : ''})`);
  }
  { const there = []; for (let i = 0; i < 50; i++) there.push({ w: [6, 2] });
    await W.waitForTimeout(1400);
    const b4 = await W.evaluate(() => { window.orbiflow.shot(); return window.orbiflow.scene().cones.filter((q) => !q.port && q.p[2] < Math.cosh(2.4)).map((q) => [q.f, q.p[0], q.p[1], q.p[2]]); });
    await play(there.concat(there.map((mv) => ({ w: [-mv.w[0], -mv.w[1]] }))));
    const aft = await W.evaluate(() => { window.orbiflow.shot(); return window.orbiflow.scene().cones.filter((q) => !q.port && q.p[2] < Math.cosh(9)).map((q) => [q.f, q.p[0], q.p[1], q.p[2]]); });
    const off = Math.max(...b4.map((p) => Math.min(...aft.filter((q) => q[0] === p[0]).map((q) => HY.dist(q.slice(1), p.slice(1))))));
    ok(b4.length >= 6 && off < 1e-4, 'two fingers 300 px out and the same way back, in one go: the picture is back where it was', `(${off.toExponential(1)} off)`);
  }
  await W.context().close();
}, 17);
