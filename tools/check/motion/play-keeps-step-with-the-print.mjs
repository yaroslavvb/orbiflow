import { section, ok } from '../harness.mjs';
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
  for (const [what, hash, every, secs] of [
    ['his view: a flower that opens, blue and orange by turns, half a period after the last one', HIS, 3, 20],
    ['the same without Time + Color: the six-center\'s own round is 4.6 s', HIS.replace(/&tc=[^&]*/, ''), 4.6, 26],
  ]) {
    const { comes, most, uneven, leg } = await film(hash, secs), later = comes.slice(2), gaps = later.slice(1).map(({ t }, i) => t - later[i].t), told = comes.map(({ t, light }) => `${t.toFixed(1)} s ${(light / most).toFixed(2)}`).join(', ');
    ok(leg && Math.abs(leg.way - 1.7627) < 1e-3 && Math.abs(leg.time - every) < 1e-3, `${what}: the way to the next six-center takes ${every} s`, JSON.stringify(leg));
    ok(later.length >= 3 && gaps.every((g) => Math.abs(g - every) < 0.06), 'and that is how far apart they come, from the third on', `(${gaps.map((g) => g.toFixed(2)).join(' ')} s)`);
    ok(later.length >= 3 && later.every(({ light }) => light > 0.3 * most), 'each is in bloom as it comes to the middle', `(the light there as each comes, of the most that there is: ${told})`);
    ok(uneven < 1e-3, 'and the pace is even by then', `(by ${uneven.toExponential(1)})`);
  }
});
