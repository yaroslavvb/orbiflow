import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, open, rest } from '../harness.mjs';

section('his note of Tue 15 Dec 2026, 13:27 ("they should zip up to cone points"): Zip shows crystallographic cone-point marks where zipped edges meet and at the end across cone-point orbifolds', async () => {
  const err0 = errors.length;
  const cases = [
    ['2222', [2, 2, 2, 2]],
    ['333', [3, 3, 3]],
    ['236', [6, 3, 2]],
    ['244', [4, 4, 2]],
    ['442', [4, 4, 2]],
    ['237', [7, 3, 2]],
    ['22x', [2, 2]],
    ['o33', [3, 3]],
    ['5.', [5]],
    ['(12).', [12]],
    ['23i', [Infinity, 3, 2]],
    ['o', []],
    ['x', []],
  ];
  const devIds = ['laptop', 'pixel-10'];
  const bad = [], seen = [];
  // His note of Fri 18 Dec 2026, 13:33, on 732 (n-1218-133313): "when I'm doing the zip proof, I want the endpoints to be
  // more pointed, like in the original visualization of the shape." A zipped cone point is a spike on the ball, in the
  // shape the Surface's figure gives it (src/zipspike.js): how high each stands, in ball radii, on a ball its points
  // have to themselves (the figure's own heights), and on one with a handle or a crosscap (0.62 of them).
  const HEIGHT = { 2: 0.3002, 3: 0.4903 }, CUSP = 0.62 * 1.02, SMALL = 0.62;        // (from order 4 on: 0.62, the tallest)
  const ALONE = new Set(['2222', '333', '236', '244', '442', '237', '5.', '(12).', '23i']);
  const spikes = [], spikeSaid = [], eye = [], eyeSaid = [], jumps = [], jumpSaid = [];
  for (const id of devIds) {
    const dev = pickDevices(id)[0];
    for (const theme of ['dark', 'light']) {
      const { ctx, page: P } = await open(contextOf(dev, { colorScheme: theme }), 'k=2222&tab=surface&zip=5', true, true);
      for (const [sig, want] of cases) {
        await P.evaluate((h) => { location.hash = h; }, `k=${encodeURIComponent(sig)}&tab=surface&zip=9`);
        await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && z.pos === z.steps && !z.busy; }, null, { timeout: 30000 });
        await waitFrames(P, 2);
        const z = await P.evaluate(() => {
          const s = window.orbiflow.zip.state();
          const c = document.getElementById('zipc').getBoundingClientRect();
          return {
            cones: s.cones,
            marks: s.marks,
            inBox: s.marks.every((m) => m.x > 0 && m.x < c.width && m.y > 0 && m.y < c.height && m.alpha > 0.5),
            fills: new Set(s.marks.map((m) => m.fill)).size,
            w: c.width,
            h: c.height,
          };
        });
        const got = z.marks.map((m) => (Number.isFinite(m.order) ? m.order : Infinity)).sort((a, b) => b - a);
        const exp = want.slice().sort((a, b) => b - a);
        const same = got.length === exp.length && got.every((v, i) => v === exp[i]);
        if (!same || !z.inBox || (exp.length > 0 && z.fills !== exp.length)) {
          bad.push(`${id}/${theme}/${sig}: got [${got.join(',')}] want [${exp.join(',')}], inBox=${z.inBox}, fills=${z.fills}`);
        }
        seen.push(`${id}/${theme}/${sig}:${got.length}`);
        // every point is a spike of its order's height, its tip in the picture, its mark beyond the tip
        {
          const cones = z.cones || [], k = ALONE.has(sig) ? 1 : SMALL, tall = [];
          for (const c of cones) {
            const want = (c.kind === 'cusp' ? CUSP : HEIGHT[c.order] || 0.62) * k, mark = z.marks.find((m) => m.id === c.id);
            const long = c.tip && c.foot ? Math.hypot(c.tip[0] - c.foot[0], c.tip[1] - c.foot[1]) : -1;
            const beyond = mark && c.foot ? Math.hypot(mark.x - c.foot[0], mark.y - c.foot[1]) : -1;
            tall.push(c.height.toFixed(2));
            if (!(Math.abs(c.height - want) < 0.02 && c.tip && c.foot && c.tip[0] > 0 && c.tip[0] < z.w && c.tip[1] > 0 && c.tip[1] < z.h && mark && beyond > long - 1)) {
              spikes.push(`${id}/${theme}/${sig} point ${c.id} of order ${c.order}: ${c.height.toFixed(3)} high where ${want.toFixed(3)} is its order's, its tip at ${JSON.stringify(c.tip)} of ${z.w} by ${z.h}, ${long.toFixed(0)} px long on the screen, its mark ${beyond.toFixed(0)} px from its foot`);
            }
          }
          if (cones.length !== exp.length) spikes.push(`${id}/${theme}/${sig}: ${cones.length} spikes for ${exp.length} points`);
          if (theme === 'dark') spikeSaid.push(`${id} ${sig} ${tall.join(' ') || 'none'}`);
          // by the picture, where a spike is seen from the side (a ball its points have to themselves): the sheet is drawn
          // on the way from its foot to its tip, and the ground beyond its tip and its mark
          if (ALONE.has(sig) && cones.length) {
            const shot = await P.locator('#zipc').screenshot();
            const px = await P.evaluate(async ([b64, cones]) => {
              const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
              const W = img.width, H = img.height, o = document.createElement('canvas'); o.width = W; o.height = H;
              const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
              const d = g.getImageData(0, 0, W, H).data, box = document.getElementById('zipc').getBoundingClientRect(), k = W / box.width;
              const at = (x, y) => { const i = 4 * (Math.max(0, Math.min(H - 1, Math.round(y * k))) * W + Math.max(0, Math.min(W - 1, Math.round(x * k)))); return [d[i], d[i + 1], d[i + 2]]; };
              const ground = at(4, 4), far = (c) => Math.abs(c[0] - ground[0]) + Math.abs(c[1] - ground[1]) + Math.abs(c[2] - ground[2]);
              return cones.map((c) => {
                const dx = c.tip[0] - c.foot[0], dy = c.tip[1] - c.foot[1], long = Math.hypot(dx, dy);
                return { id: c.id, long, on: far(at(c.foot[0] + 0.55 * dx, c.foot[1] + 0.55 * dy)), off: far(at(c.tip[0] + 0.45 * dx, c.tip[1] + 0.45 * dy)) };
              });
            }, [shot.toString('base64'), cones]);
            for (const q of px) {
              if (q.long < 24) continue;                    // (seen from its tip, a spike is no line on the screen)
              eyeSaid.push(Math.round(q.long));
              if (!(q.on >= 40 && q.off < 24)) eye.push(`${id}/${theme}/${sig} point ${q.id}: ${q.long.toFixed(0)} px long; half way up it the picture is ${q.on} from the ground's colour, and beyond its tip ${q.off}`);
            }
          }
        }
      }
      // a point that has just been zipped is where the next picture has it: no leap at the end of its step
      if (theme === 'dark') {
        for (const [sig, k] of [['237', 3], ['237', 4], ['2222', 5]]) {
          const read = async (pos) => {
            await P.evaluate((h) => { location.hash = h; }, `k=${encodeURIComponent(sig)}&tab=surface&zip=${pos}`);
            await P.waitForFunction((want) => { const s = window.orbiflow.zip.state(); return s.open && s.drawn && Math.abs(s.pos - want) < 0.011 && !s.busy; }, pos, { timeout: 30000 });
            await waitFrames(P, 2);
            return P.evaluate(() => window.orbiflow.zip.state().cones);
          };
          const near = await read(k - 0.02), there = await read(k), last = there[there.length - 1], was = near.find((c) => c.id === last.id);
          const gone = was && was.tip && last.tip ? Math.hypot(was.tip[0] - last.tip[0], was.tip[1] - last.tip[1]) : Infinity;
          jumpSaid.push(`${id} ${sig} ${k}: ${Number.isFinite(gone) ? gone.toFixed(0) : 'none'}`);
          if (!(gone < 40 && was.height > 0.9 * last.height)) jumps.push(`${id}/${sig}: the point zipped by step ${k} stands ${Number.isFinite(gone) ? gone.toFixed(0) + ' px' : 'nowhere'} from where the next picture has it, ${was ? was.height.toFixed(2) : '?'} high of ${last.height.toFixed(2)}`);
        }
      }
      // Mid-zip purse phase on 2222 (step 4 of 5 at 4.7): 3 previous + 1 active = 4 cone marks, non-overlapping
      await P.evaluate(() => { location.hash = 'k=2222&tab=surface&zip=4.7'; });
      await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && Math.abs(z.pos - 4.7) < 0.05 && !z.busy; }, null, { timeout: 30000 });
      await waitFrames(P, 2);
      const mid = await P.evaluate(() => {
        const s = window.orbiflow.zip.state();
        let minD = Infinity;
        for (let i = 0; i < s.marks.length; i++) {
          for (let j = i + 1; j < s.marks.length; j++) {
            minD = Math.min(minD, Math.hypot(s.marks[i].x - s.marks[j].x, s.marks[i].y - s.marks[j].y));
          }
        }
        return { orders: s.marks.map((m) => m.order), minD };
      });
      if (mid.orders.length !== 4 || !mid.orders.every((o) => o === 2) || !(mid.minD > 16)) {
        bad.push(`${id}/${theme}/2222@4.7: orders=${JSON.stringify(mid.orders)}, minD=${mid.minD.toFixed(1)}`);
      }
      await ctx.close();
    }
  }
  ok(bad.length === 0, 'across laptop and Pixel 10 in dark and light themes, cone-point surfaces show their order-matched crystallographic cone-point marks during zip and at the end while non-cone surfaces (o, ×) show none', bad.length ? bad.join('; ') : `(${seen.length} views checked)`);
  ok(spikes.length === 0 && spikeSaid.length === 26, 'every zipped cone point is a spike on the ball, as high as the Surface\'s figure makes one of its order (0.62 of that beside a handle or a crosscap; a cusp: a horn), its tip in the picture and its mark beyond the tip, on the laptop and the Pixel 10, by night and by day', spikes.length ? spikes.slice(0, 8).join('; ') : `(heights in ball radii: ${spikeSaid.join('; ')})`);
  ok(eye.length === 0 && eyeSaid.length >= 40, 'by the picture, on a ball its points have to themselves: the sheet is drawn half way up each spike that is seen from the side, and the ground beyond its tip', eye.length ? eye.slice(0, 6).join('; ') : `(${eyeSaid.length} spikes, ${Math.min(...eyeSaid)} to ${Math.max(...eyeSaid)} px long)`);
  ok(jumps.length === 0 && jumpSaid.length === 6, 'a point is where the next picture has it as its step ends: on 237 and 2222 its tip moves under 40 px over the last fiftieth of the step, at its whole height', jumps.length ? jumps.join('; ') : `(px: ${jumpSaid.join('; ')})`);
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
}, 36);
