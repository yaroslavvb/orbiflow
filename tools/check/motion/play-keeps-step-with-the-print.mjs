import { section, ok, openBare, rest, waitFrames } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His note of Sun 27 Dec 2026, 20:27, of ∗642's Jets with half a period of delay: "If I go at speed one and I select the dot to go to the next six center, the time to get to it at speed one should be exactly one
// period … when I have the flower blooming, I want every time I switch, it switches from one to another, and they both bloom in the center of the screen".
//
// How far it is to the next place, and in what time, over the catalogue: test/play-legs.test.js. Here the light itself: a patch of 64 px in the middle of the picture, in the page as he had it, as each center comes there.
section('his note of Sun 27 Dec 2026, 20:27: at speed 1 Play goes from one center to the next in a period of the print, and each is in bloom in the middle as it comes', async () => {
  const film = async (hash, secs) => {
    const { ctx, page } = await stepped(hash, 'laptop');
    try {
      return await page.evaluate(async (secs) => {
        const o = window.orbiflow, K = 0.25, comes = [], lights = []; let last = [], pace = [];
        const light = () => {
          const { w, h, o: ink } = window.__ink.grab(K), a = document.getElementById('stage2').getBoundingClientRect(), b = document.getElementById('c2').getBoundingClientRect(), v = o.paintView();
          const x = Math.round((b.left - a.left + v.cx) * K), y = Math.round((b.top - a.top + v.cy) * K), r = 32 * K; let sum = 0, n = 0;
          for (let j = y - r; j < y + r; j++) for (let i = x - r; i < x + r; i++) if (i >= 0 && j >= 0 && i < w && j < h) { const q = 3 * (j * w + i); sum += 0.2126 * ink[q] + 0.7152 * ink[q + 1] + 0.0722 * ink[q + 2]; n++; }
          return sum / n;
        };
        // (how far the nearest six-center is from the middle, on the picture itself: as it goes straight through, the distances on either side say when it was there)
        const far = () => Math.min(9, ...o.scene().corners.filter((c) => c.k === 0).map((c) => Math.acosh(Math.max(1, c.p[2]))));
        for (let f = 0; f < secs * 60; f++) {
          await window.__step.frame();
          pace.push(o.play()?.v ?? 0);
          if (f % 6) continue;
          const here = { t: window.__step.now() / 1000, d: far(), light: light() }; lights.push(here.light); last = [...last.slice(-2), here];
          const [a, b, c] = last;
          if (c && b.d < 0.3 && b.d <= a.d && b.d < c.d) comes.push({ t: (a.t * c.d + c.t * a.d) / (a.d + c.d), light: b.light });
        }
        const most = lights.sort((a, b) => a - b)[Math.floor(0.98 * lights.length)]; pace = pace.slice(-180);
        return { comes, most, uneven: Math.max(...pace) / Math.min(...pace) - 1, leg: o.play()?.leg ?? null };
      }, secs);
    } finally { await ctx.close(); }
  };
  const HIS = 'k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1&v=0_-1.1874803101_1.5144306439_-0.2689554741&dir=300&play=1';
  for (const [what, hash, every, secs, blooms = true] of [
    ['his view: a flower that opens, blue and orange by turns, half a period after the last one', HIS, 3, 20],
    ['the same without Time + Color: the six-center\'s own round is 4.6 s', HIS.replace(/&tc=[^&]*/, ''), 4.6, 26],
    // (and in the Waves, whose crests go out from the same centers by the same law. What stands in the middle as one goes out is the equation's: a light or a dark)
    ['the Waves in his view', HIS.replace('print=jets', 'print=fields'), 3, 20, false],
  ]) {
    const { comes, most, uneven, leg } = await film(hash, secs), later = comes.slice(2), gaps = later.slice(1).map(({ t }, i) => t - later[i].t), told = comes.map(({ t, light }) => `${t.toFixed(1)} s ${(light / most).toFixed(2)}`).join(', ');
    ok(leg && Math.abs(leg.way - 1.7627) < 1e-3 && Math.abs(leg.time - every) < 1e-3, `${what}: the way to the next six-center takes ${every} s`, JSON.stringify(leg));
    ok(later.length >= 3 && gaps.every((g) => Math.abs(g - every) < 0.06), 'and that is how far apart they come, from the third on', `(${gaps.map((g) => g.toFixed(2)).join(' ')} s)`);
    if (blooms) ok(later.length >= 3 && later.every(({ light }) => light > 0.3 * most), 'each is in bloom as it comes to the middle', `(the light there as each comes, of the most that there is: ${told})`);
    ok(uneven < 1e-3, 'and the pace is even by then', `(by ${uneven.toExponential(1)})`);
  }
});

// His note of Mon 28 Dec 2026, 13:42: "I just clicked on the list of surfaces for, for one bare sphere. yeah, and it's very slow". By the presses that the page kept he had set speed 4, gone from Spin to a dot of the dial, and spoke five seconds later:
// Spin turned the ball 240 degrees a second, and the dot 54. Over every ball, chart and device: test/play-legs.test.js. Here the picture itself, in the page as he had it, and the press.
section('his note of Mon 28 Dec 2026, 13:42: a dot of Play\'s dial turns a bare sphere as fast as Spin does at the same speed, and once round the picture is itself', async () => {
  const { ctx, page } = await stepped('k=1&print=pebbles&v=0.0831345_-0.1693523_0.9818871_0.0174979&rate=4&dir=0&play=1', 'laptop');
  try {
    const r = await page.evaluate(async () => {
      const S = window.__step, K = window.__ink, grab = () => K.grab(0.25), seen = [grab()];
      for (let i = 0; i < 2; i++) { await S.frames(45); seen.push(grab()); }
      const off = (A, B) => K.apart(A, B);
      return { half: off(seen[0], seen[1]), whole: off(seen[0], seen[2]), v: window.orbiflow.play()?.v ?? 0 };
    });
    ok(r.half.max > 30 && r.half.over > 200 && r.whole.max < 12 && r.whole.over < r.half.over / 20, 'his view: after 90 pictures, a second and a half, the ball has gone once round and is the same picture; half way it is another',
      `(places more than 4 apart to the eye: ${r.whole.over} once round, ${r.half.over} half way; the worst ${r.whole.max.toFixed(1)} and ${r.half.max.toFixed(1)}; ${((r.v * 180) / Math.PI).toFixed(1)} degrees a second)`);
  } finally { await ctx.close(); }

  for (const [name, hash] of [['one bare sphere', 'k=1&print=pebbles'], ['∗', 'k=*&print=pebbles'], ['33', 'k=33&print=pebbles']]) {
    const { ctx: xc, page: P } = await openBare({ viewport: { width: 1331, height: 900 } }, hash);
    try {
      await rest(P);
      await P.evaluate(() => { window.orbiflow.path.set({ rate: 4 }); window.orbiflow.path.open(); });
      await waitFrames(P, 3);
      const pace = () => P.evaluate(() => ({ dir: window.orbiflow.path.get().dir, v: window.orbiflow.play()?.v ?? 0 }));
      await P.locator('#path-ways button[data-way="spin"]').click(); await waitFrames(P, 40);
      const spin = await pace(), box = await P.locator('#path-dial').boundingBox();
      await P.mouse.click(box.x + box.width * 0.85, box.y + box.height / 2); await waitFrames(P, 40);
      const dot = await pace();
      ok(spin.dir === 'spin' && dot.dir === 0 && spin.v > 4.1 && Math.abs(dot.v / spin.v - 1) < 1e-3, `${name}: a press on the dot at the right of the dial, while Spin goes, keeps the speed`, `(${spin.v.toFixed(3)} and ${dot.v.toFixed(3)} radians a second; ${spin.dir}, ${dot.dir})`);
    } finally { await xc.close(); }
  }

  // Found beside it: the page keeps the chart of the last flat surface, and after a wallpaper on Riemann's sphere Play took every surface for one that is on it. No way led from center to center any more, and no dot of a ball went by the period
  const { ctx: xc, page: P } = await openBare({ viewport: { width: 1331, height: 900 } }, 'k=442&chart=riemann&print=pebbles');
  try {
    await rest(P);
    const at = async (hash, dir) => {
      await P.evaluate((h) => { location.hash = h; }, hash); await P.waitForFunction((d) => window.orbiflow.play()?.v > 0 && window.orbiflow.path.get().dir === d, dir); await waitFrames(P, 40);
      return P.evaluate(() => ({ sig: window.orbiflow.state().sig, v: window.orbiflow.play()?.v ?? 0, leg: window.orbiflow.play()?.leg ?? null }));
    };
    const six = await at('k=*642&print=pebbles&dir=300&play=1', 300), bare = await at('k=1&print=pebbles&rate=4&dir=0&play=1', 0);
    ok(six.leg && Math.abs(six.leg.way - 1.7627) < 1e-3 && Math.abs(six.leg.time - 6) < 1e-3 && Math.abs(bare.v - (4 * Math.PI) / 3) < 1e-3, 'after a wallpaper on Riemann\'s sphere in the same tab ∗642 still goes from six-center to six-center in a period, and the bare sphere as fast as Spin',
      `(${six.sig}: ${JSON.stringify(six.leg)}; ${bare.sig}: ${bare.v.toFixed(3)} radians a second at 4)`);
  } finally { await xc.close(); }
});
