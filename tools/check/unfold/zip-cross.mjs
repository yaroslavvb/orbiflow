import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { still } from '../helpers/still.mjs';
import { stillsApart } from '../helpers/stills-apart.mjs';

// Every crosscap of the zip proof is joined as Unfold joins ×'s (src/vendor/zipper/geo/crosscap.js; zipper/moves.js, crosscap). What the motion is, on
// every surface and crosscap, is held in node (test/zip-cross.test.js). Here the page is read as he sees it: that the two edges come together while the
// rim is still open, by the picture (the sand of the inside round a red line), at his screens by night and by day, and as the key plays it.
section('his note of Tue 29 Dec 2026, 11:35, on the third step of f× ("the cross handle is not being merged correctly. It needs to switch orientation ... in the unfolding of X ... I\'ve had some correct visualizations, but the zip proof, something\'s missing"): in the zip proof the rim of every crosscap loops over itself and lies twice round an oval, with a red line where the sheet passes through itself', async () => {
  const err0 = errors.length, never = [], pictures = [], seen = [], drawn = [];
  const show = async (P, sig, theme) => {
    await P.evaluate((h) => { location.hash = h; }, `k=${encodeURIComponent(sig)}&print=quotient&marks=0&tab=surface&gk=zip&zip=0${theme === 'light' ? '&theme=light' : ''}`);
    await P.waitForFunction((sig) => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy && !document.getElementById('zip-stage').style.opacity && window.orbiflow.state().address.includes(encodeURIComponent(sig).replace(/%2A/g, '*')); }, sig, { timeout: 60000 }).catch(() => null);
    await rest(P);
  };
  /** Along each step that makes a crosscap: how far apart the middles of the pair's two edges are, in ball radii, and how long the red line is; and the place where that is longest. */
  const steps = (P) => P.evaluate(() => {
    // (the ball is as large in every picture; while the patch is flat the page tells of none)
    const { zip } = window.orbiflow, { kinds, order, pre, steps } = zip.state(); zip.to(steps); const { r } = zip.state().ball;
    return kinds.flatMap((kind, e) => {
      if (kind !== 'crosscap') return [];
      const row = Array.from({ length: 21 }, (_, i) => {
        const x = pre + e + (i + 0.5) / 21; zip.to(x);
        const z = zip.state(), [a, b] = z.edges.filter((q) => q.id === order[e]).map((q) => q.at);
        return { x, apart: a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) / r : Infinity, red: z.cross.lines === 1 ? z.cross.length : 0 };
      });
      const best = row.reduce((a, b) => (b.red > a.red ? b : a));
      return [{ e, r, x: best.x, red: best.red, apart: best.apart, most: Math.max(...row.filter((q) => q.apart < Infinity).map((q) => q.apart)), after: Math.max(...row.filter((q) => q.x > best.x && q.apart < Infinity).map((q) => q.apart)) }];
    });
  });
  /** By the picture at that place: how much red there is, how the sheet looks on both sides of the middle of it, and further out. (red, green, blue) */
  const read = async (P, { x, r }) => {
    await P.evaluate((x) => window.orbiflow.zip.to(x), x); await waitFrames(P, 3);
    const shot = (await P.locator('#zipc').screenshot()).toString('base64');
    return P.evaluate(async ([b64, px]) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const W = img.width, H = img.height, o = document.createElement('canvas'); o.width = W; o.height = H;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, W, H).data, k = W / document.getElementById('zipc').getBoundingClientRect().width, r = px * k;
      const xs = [], ys = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 4 * (y * W + x); if (d[i] > 170 && d[i + 1] < 85 && d[i + 2] > 25 && d[i + 2] < 85) { xs.push(x); ys.push(y); } }      // (an orange pair has no blue in it)
      if (xs.length < 20) return { red: 0, near: [], far: [] };
      // the way that the red line runs, by the spread of its points; and the way across it
      const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length, cx = mean(xs), cy = mean(ys), a = mean(xs.map((v) => (v - cx) ** 2)), b = mean(xs.map((v, i) => (v - cx) * (ys[i] - cy))), c = mean(ys.map((v) => (v - cy) ** 2)), t = Math.atan2(2 * b, a - c) / 2, across = [-Math.sin(t), Math.cos(t)];
      const at = (s) => { const i = 4 * (Math.round(cy + s * r * across[1]) * W + Math.round(cx + s * r * across[0])); return [d[i], d[i + 1], d[i + 2]]; };
      return { red: xs.length / (r * k), near: [at(-0.09), at(0.09)], far: [at(-0.33), at(0.33)] };
    }, [shot, r]);
  };
  const warm = ([r, , b]) => r - b;                                          // (the inside of the sheet is sand, its outside teal)
  for (const [id, theme, list] of [['laptop', 'dark', ['fx', '2x', '3x', '22x', 'xx', '23x', '333x', 'xxx', '*x', '**xx', 'ix', 'xff']], ['ipad-chrome', 'dark', ['fx', '333x']], ['pixel-10', 'light', ['2x', '**xx']]]) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices(id)[0]), 'k=fx&print=quotient&marks=0&tab=surface&gk=zip&zip=0' + (theme === 'light' ? '&theme=light' : ''));
    for (const sig of list) {
      await show(P, sig, theme);
      for (const s of await steps(P)) {
        const where = `${id}/${theme}/${sig}, step ${s.e + 1}`;
        seen.push(where); drawn.push(s.red);
        if (!(s.red > 0.45 && s.apart < 0.05 && s.most > 0.4 && s.after < 0.05)) never.push(`${where}: where the red line is longest (${s.red.toFixed(2)}) the middles of the two edges are ${s.apart.toFixed(3)} apart, ${s.most.toFixed(2)} at the most and ${s.after.toFixed(3)} later`);
        const q = await read(P, s);
        if (!(q.red > 0.7 && q.near.length === 2 && q.near.every((c) => warm(c) > 25) && q.far.every((c) => warm(c) < 12))) pictures.push(`${where}: red ${q.red.toFixed(2)}, beside it ${JSON.stringify(q.near)}, further out ${JSON.stringify(q.far)}`);
      }
    }
    await ctx.close();
  }
  ok(never.length === 0 && seen.length === 21, 'on every surface of the page with a crosscap, and on f× and ×ff, at his laptop\'s size by night, the iPad\'s by night and the phone\'s by day: along each step that makes one a red line comes, as long as the oval is high, and where it is longest the middles of the pair\'s two edges are one point, which were across the hole from one another', never.length ? never.slice(0, 6).join('; ') : `(${seen.length} steps; the red line ${Math.min(...drawn).toFixed(2)} to ${Math.max(...drawn).toFixed(2)} of the ball's radius)`);
  ok(pictures.length === 0, 'and by the picture the rim is open there: on both sides of the red line one sees the sand of the inside, and further out the teal of the outside or the ground', pictures.slice(0, 5).join('; '));

  // ---- the third step of f×, where he was: played by the key, and every fortieth of the way a picture of its own
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=fx&c=2.4_0_1&chart=disc&print=quotient&marks=0&tab=surface&gk=zip&zip=2');
    await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy && !document.getElementById('zip-stage').style.opacity; }, null, { timeout: 60000 }).catch(() => null);
    await rest(P);
    const N = 40, moved = [], ball = new Set();
    await still(P, 'p0', '#stage3');
    for (let i = 1; i <= N; i++) { await P.evaluate((x) => window.orbiflow.zip.to(x), 2 + i / N); await waitFrames(P, 2); await still(P, 'p' + (i % 2), '#stage3'); moved.push(await stillsApart(P, 'p' + (i % 2), 'p' + ((i + 1) % 2), 0.9)); ball.add(await P.evaluate(() => window.orbiflow.zip.state().ball.r)); }
    ok(moved.filter((d) => d > 0.0005).length > 32 && Math.max(...moved) < 0.12 && ball.size === 1, 'on the third step of f× the picture goes on all the way, none is far from the one a fortieth before it, and the ball stays as large', `(the picture changes by ${(100 * Math.min(...moved)).toFixed(2)} to ${(100 * Math.max(...moved)).toFixed(1)} in a hundred)`);
    await still(P, 'rail', '#stage3');
    await P.evaluate(() => window.orbiflow.zip.to(2)); await waitFrames(P, 3);
    await P.click('#zip-next'); await P.mouse.move(2, 2);
    const told = [];
    for (let i = 0; i < 60; i++) { const z = await P.evaluate(() => { const z = window.orbiflow.zip.state(); return { busy: z.busy, pos: z.pos, red: z.cross.lines, cap: z.cap }; }); told.push(z); if (i > 3 && !z.busy) break; await P.waitForTimeout(150); }
    await waitFrames(P, 3); await still(P, 'played', '#stage3');
    const red = told.map((z) => z.red), first = red.indexOf(1), end = told.at(-1), same = await stillsApart(P, 'rail', 'played', 0.9);
    ok(first > 2 && red.lastIndexOf(1) - first >= 4 && end.pos === 3 && !end.busy && end.red === 0 && /the rim closes twice round an oval/.test(told[1].cap) && same < 0.0005, 'one press of the key plays it: the red line comes on the way, stays and is gone in the end, the words say what is done, and it lands on the picture that the rail ends on', `(red ${red.join('')}; at ${end.pos}; ${(100 * same).toFixed(3)} in a hundred from the rail's end)`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 3).join(' | '));
}, 34);
