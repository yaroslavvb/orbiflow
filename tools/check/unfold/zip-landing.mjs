import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { still } from '../helpers/still.mjs';
import { stillsApart } from '../helpers/stills-apart.mjs';

// What a zip leaves open is drawn off into a loop of its own, a small round hole, which goes over the sheet to where the next
// picture has it (src/vendor/zipper/zipper/lie.js, moves.js). In node every border on every surface is measured
// (test/zip-landing.test.js); here the page is read as he sees it: at a moment before each landing and on it, along the third
// step of oo, where he was, and whether the renderer cuts the hole where its line runs.
section('his note of Wed 23 Dec 2026, 17:40, on oo ("the third step when the handles get merged. The other parts just jump to the other side ... the other lines should just gradually migrate to make the hole on the other side"): Zip it up goes from each shape to the next without a leap', async () => {
  const err0 = errors.length, leaps = [], pictures = [], eyes = [], said = [];
  const read = (P) => P.evaluate(() => { const z = window.orbiflow.zip.state(); return { edges: z.edges, cones: z.cones, corners: z.corners, ball: z.ball, steps: z.steps, pre: z.pre }; });
  const to = async (P, x) => { await P.evaluate((x) => window.orbiflow.zip.to(x), x); await waitFrames(P, 3); };
  const px = (a, b) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : Infinity);
  /** How far the middle of an edge, or the tip of a cone point or of a corner, is from where the other picture has it; of the two edges of a pair, from the nearer. */
  const farthest = (A, B) => {
    let most = 0;
    for (const e of A.edges) { const same = B.edges.filter((q) => q.id === e.id); if (same.length) most = Math.max(most, Math.min(...same.map((q) => px(e.at, q.at)))); }
    for (const k of ['cones', 'corners']) for (const c of A[k]) { const q = B[k].find((x) => x.id === c.id); if (q) most = Math.max(most, px(c.tip, q.tip)); }
    return most;
  };
  /** Another surface, at the start of its zipping. (The pane fades in as it opens: until then a still of it is paler.) */
  const show = async (P, sig) => {
    await P.evaluate((h) => { location.hash = h; }, `k=${encodeURIComponent(sig)}&print=quotient&marks=0&tab=surface&gk=zip&zip=0`);
    await P.waitForFunction((sig) => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy && !document.getElementById('zip-stage').style.opacity && window.orbiflow.state().address.includes(encodeURIComponent(sig).replace(/%2A/g, '*')); }, sig, { timeout: 60000 }).catch(() => null);
    await rest(P);
  };
  for (const id of ['laptop', 'ipad-chrome']) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices(id)[0]), 'k=oo&print=quotient&marks=0&tab=surface&gk=zip&zip=0');
    for (const sig of ['oo', 'oooo', 'o33', 'oiii', 'fff', '2222', '*22*', '2*32', 'xx', 'o2x']) {
      await show(P, sig);
      const { steps, pre } = await read(P), ways = [], rounds = [];
      for (let k = pre + 1; k <= steps; k++) {
        await to(P, k - 0.002);
        const near = await read(P); await still(P, 'near', '#stage3');
        await to(P, k);
        const there = await read(P); await still(P, 'there', '#stage3');
        const d = farthest(near, there), apart = await stillsApart(P, 'near', 'there', 0.9);
        ways.push(d); rounds.push(there.ball.r);
        if (!(d < 6)) leaps.push(`${id}/${sig}, step ${k}: ${d.toFixed(0)} px`);
        if (!(apart < 0.004)) pictures.push(`${id}/${sig}, step ${k}: ${(100 * apart).toFixed(2)} in a hundred of the picture`);
      }
      if (!(Math.max(...rounds) - Math.min(...rounds) < 0.5)) eyes.push(`${id}/${sig}: ${[...new Set(rounds)].join(', ')} px`);
      said.push(`${id} ${sig} ${Math.max(...ways).toFixed(1)}`);
    }
    await ctx.close();
  }
  ok(leaps.length === 0 && said.length === 20, 'at each landing the edges still to be zipped, the cone points and the mirrors\' corners stand where they stood a moment before, a five hundredth of a step: on oo, oooo, o33, o∞∞∞, fff, 2222, ∗22∗, 2∗32, ×× and o2×, at the laptop\'s size and the iPad\'s', leaps.length ? leaps.slice(0, 8).join('; ') : `(the farthest, px: ${said.join('; ')})`);
  ok(pictures.length === 0, 'and the picture stays as it was: a landing changes less than four in a thousand of it', pictures.slice(0, 8).join('; '));
  ok(eyes.length === 0, 'no zip moves the eye: the ball is as large in the picture after every one', eyes.slice(0, 8).join('; '));

  // ---- the third step of oo, where he was: something goes on at every moment, and nowhere at a stroke
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0&print=quotient&marks=0&sv=double&tab=surface&gk=zip&zip=2');
    await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy && !document.getElementById('zip-stage').style.opacity; }, null, { timeout: 60000 }).catch(() => null);
    await rest(P);
    const N = 40, moved = [], way = [];
    let last = await read(P); await still(P, 'p0', '#stage3');
    for (let i = 1; i <= N; i++) {
      await to(P, 2 + i / N);
      const now = await read(P); await still(P, 'p' + (i % 2), '#stage3');
      moved.push(await stillsApart(P, 'p' + (i % 2), 'p' + ((i + 1) % 2), 0.9)); way.push(farthest(last, now)); last = now;
    }
    const R = last.ball.r;
    ok(moved.every((d) => d > 0.0005) && Math.max(...moved) < 0.12 && Math.max(...way) < 0.45 * R, 'on the third step of oo every fortieth of the way is a picture of its own, and no edge goes farther between two of them than half the ball\'s radius: the four that are left ride on the handle, go down it and out to their hole', `(the picture changes by ${(100 * Math.min(...moved)).toFixed(2)} to ${(100 * Math.max(...moved)).toFixed(1)} in a hundred; an edge goes ${Math.max(...way).toFixed(0)} px at the most, the ball's radius is ${R})`);

    // ---- the hole on its way is cut into the sheet: in its middle one looks through, to the back of the far side
    await to(P, 2.93);
    const z = await read(P), c = [0, 1].map((k) => z.edges.reduce((s, e) => s + e.at[k], 0) / z.edges.length), r = z.edges.reduce((s, e) => s + px(e.at, c), 0) / z.edges.length;
    const shot = (await P.locator('#zipc').screenshot()).toString('base64');
    const ink = await P.evaluate(async ([b64, c, r]) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const o = document.createElement('canvas'); o.width = img.width; o.height = img.height;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const k = img.width / document.getElementById('zipc').getBoundingClientRect().width, at = (x, y) => [...g.getImageData(Math.round(k * x), Math.round(k * y), 1, 1).data].slice(0, 3);
      return { hole: [at(c[0], c[1]), at(c[0] + 0.5 * r, c[1]), at(c[0], c[1] + 0.5 * r)], sheet: [at(c[0] + 1.8 * r, c[1]), at(c[0], c[1] - 1.8 * r)] };
    }, [shot, c, r]);
    const warm = ([a, , b]) => a - b;                                       // (the sheet's front is teal, its back is sand)
    ok(z.edges.length === 4 && ink.hole.every((q) => warm(q) > 25) && ink.sheet.every((q) => warm(q) < 0), 'the hole on its way is cut into the sheet inside its line: in it one sees the sand of the ball\'s far side, and beside it the teal of the near one', `(red less blue: ${ink.hole.map(warm).join(', ')} in the hole, ${ink.sheet.map(warm).join(', ')} beside it; its radius ${r.toFixed(0)} px)`);

    // ---- and so do the points: a cone point on its way out to its place, a mirror's corner as it rises
    const dashes = [], points = [];
    for (const sig of ['2222', 'o33', '3*4', '*22*']) {
      await show(P, sig);
      const far = await P.evaluate(() => {
        const { zip } = window.orbiflow, { pre, steps } = zip.state(), tips = () => { const z = zip.state(); return new Map([...z.cones, ...z.corners].map((c) => [c.id, c.tip])); };
        zip.to(steps);
        const { r } = zip.state().ball; let most = 0, last = new Map();
        for (let i = 40 * pre; i <= 40 * steps; i++) { zip.to(i / 40); const now = tips(); for (const [id, p] of now) { const q = last.get(id); if (q) most = Math.max(most, Math.hypot(p[0] - q[0], p[1] - q[1]) / r); } last = now; }
        return most;
      });
      points.push(`${sig} ${far.toFixed(2)}`);
      if (!(far > 0 && far < 0.33)) dashes.push(points.at(-1));
    }
    ok(dashes.length === 0, 'and so do the points on the ball: on 2222, o33, 3∗4 and ∗22∗ the tip of no cone point and of no corner goes farther in a fortieth of a step than a third of the ball\'s radius', `(the farthest, in ball radii: ${points.join(', ')})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
