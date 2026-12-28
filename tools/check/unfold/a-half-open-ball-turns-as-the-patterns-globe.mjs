import { section, errors, ok } from '../harness.mjs';
import { pick } from '../../lib/devices.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';
import { frames, hand, lies, prepare, stands } from '../helpers/open-hand.mjs';

// His note of Sun 27 Dec 2026, 20:31, of ∗332 half open: "navigation seems stuck sometimes. Like, if I'm rotating up, I'm not able to do it from all orientations, so navigation seems to be different than navigation in the regular ball view of
// the pattern." What Unfold had laid open was kept near the middle of the pane, on a ball too (src/open-wall.js). The class, every ball and every hand, is in test/open-ball.test.js. Here the whole page goes, in his view: his trackpad, from where he
// had the ball then and from where each slide leaves it, and the Pattern's own globe under the same slides, in the same pane; all the way round; and what is there to be seen when what is open is on the far side.
const VIEW = 'v=-0.5361237_0.2963859_0.0497253_0.7888309', HIS = ['', '0.6083429_-0.6272754_-0.4700638_0.1244369', '-0.6374372_0.6597193_0.3577822_0.1744596', '-0.7984342_0.4518292_0.2328345_0.3227092', '-0.8237718_0.4219909_0.3779572_0.0217254', '-0.5931047_0.4553559_-0.1840388_0.6379715'];
const SLIDES = { up: [0, 16], down: [0, -16], 'to the left': [16, 0], 'to the right': [-16, 0], aslant: [11, 13] }, I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul = (A, B) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j])), inv = (M) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => M[3 * j + i]));
/** By how much two turns differ, degrees. */
const apart = (A, B = I) => (360 / Math.PI) * Math.asin(Math.min(1, Math.hypot(...A.map((v, i) => v - B[i])) / Math.sqrt(8)));

/** Two fingers on a trackpad go over a place of the pane, an event in each picture; then it runs out. */
const slide = (page, at, [dx, dy], n = 20, rest = 44) => page.evaluate(async ([[x, y], dx, dy, n, rest]) => {
  const el = document.elementFromPoint(x, y), D = window.__step;
  for (let i = 0; i < n; i++) await D.frame(() => el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, deltaX: dx, deltaY: dy, wheelDeltaX: -3 * dx, wheelDeltaY: -3 * dy })));
  await D.frames(rest);
}, [at, dx, dy, n, rest]);
const open = async (print, more = '') => {
  const { ctx, page } = await steppedAt({ ...pick('laptop')[0], dpr: 1 }, `k=*332&print=${print}&marks=1&${VIEW}&tab=surface&unf=0.849672299431459${more}`, 'tier=0');
  await page.evaluate(() => { window.__fnWheelAsIs = true; });
  for (let k = 0; k < 30; k++) { await frames(page, 10); if (await page.evaluate(() => !!window.orbiflow?.stage?.canvas && !window.orbiflow.state().moving)) break; }
  await prepare(page); await frames(page, 60); await lies(page, 0.849672299431459);
  return { ctx, page };
};

section('his note of Sun 27 Dec 2026, 20:31 ("navigation seems stuck sometimes"): his half-open ball turns under the trackpad as the globe of the Pattern does, from wherever it stands, all the way round', async () => {
  const err0 = errors.length, bad = [], said = [], still = [];
  const { ctx, page } = await open('quotient');
  try {
    const { left, top, right, bottom } = await hand(page, 'clear'), at = [left + 0.53 * (right - left), top + 0.62 * (bottom - top)], ball = {};
    for (const [i, turned] of HIS.entries()) {
      // (each of his orientations by the address, as he had it, and five slides from there: each sets out from where the one before has left the ball)
      await page.evaluate((h) => { location.hash = h; }, `k=*332&print=quotient&marks=1&${VIEW}&tab=surface&unf=0.849672299431459${turned && `&hand=${turned}`}`); await frames(page, 30); await lies(page, 0.849672299431459);
      const names = Object.keys(SLIDES);
      for (let k = 0; k < names.length; k++) {
        const name = names[(k + i) % names.length], was = await stands(page);
        await slide(page, at, SLIDES[name]);
        const now = await stands(page), turn = mul(now.by, inv(was.by));
        if (now.moving) still.push(`${name} from ${i}.${k}`);
        (ball[name] ??= []).push([turn, `${name} from ${i ? `his ${i}.` : 'where it opens'}${k ? ` and ${k} more` : ''}`]);
      }
    }
    // the Pattern itself, at the end of Unfold, in the same pane and as large. (A globe is turned by as much from wherever it stands: one slide of each kind says it)
    await lies(page, 1);
    for (const [name, d] of Object.entries(SLIDES)) {
      const was = await stands(page); await slide(page, at, d); const now = await stands(page), turn = mul(now.view, inv(was.view));
      if (apart(turn) < 25) bad.push(`the globe goes ${apart(turn).toFixed(1)} degrees ${name}`);
      for (const [own, says] of ball[name]) if (!(apart(own, turn) < 0.1)) bad.push(`${says}: ${apart(own).toFixed(1)} degrees, and the globe ${apart(turn).toFixed(1)}, ${apart(own, turn).toFixed(1)} beside it`);
      said.push(`${name} ${apart(turn).toFixed(1)}`);
    }
  } finally { await ctx.close(); }
  ok(bad.length === 0, 'thirty slides on the half-open ball, up, down, to either side and aslant, each from another orientation, his six among them, turn it as the Pattern\'s globe is turned', bad.length ? `${bad.length} of them do not: ${bad.slice(0, 6).join('; ')}` : `(degrees: ${said.join(', ')})`);
  ok(still.length === 0, 'and after each it rests', still.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 20);

section('his note of Sun 27 Dec 2026, 20:31: sixty slides up take the half-open ball in the Jets round over both of its poles and back, with something of it to be seen all the way, no pop and no ghost; and 0 brings it home from the far side', async () => {
  const err0 = errors.length, { ctx, page } = await open('jets', `&hand=${HIS[1]}`), seen = [];
  try {
    const { r, x, y } = await page.evaluate(() => { const s = window.orbiflow.stage.sheetSeen(); return { r: s.r, x: s.left + s.x, y: s.top + s.y }; }), was = await stands(page), step = (2 * Math.PI * r) / 60; let far = 0, home = null, behind = 0;
    await page.evaluate(() => window.orbiflow.fidelity.reset());
    for (let i = 0; i < 60; i++) {
      await slide(page, [x, y], [0, step / 4], 4, 14);
      const now = await stands(page); far = Math.max(far, apart(now.by, was.by)); if (i % 6 === 5) seen.push(await hand(page, 'inSight'));
      if (i === 29) behind = seen.at(-1);
    }
    await frames(page, 60);
    const end = await stands(page), told = await page.evaluate(() => { const f = window.orbiflow.fidelity.get(); return { pops: f.events.map((e) => e.channel || e.kind), said: f.anomalies.map((a) => a.kind), ghosts: f.ghost.ghostFrames, moved: f.ghost.movingFrames }; });
    ok(far > 170 && apart(end.by, was.by) < 0.2 && !end.moving, 'it goes to the far side and comes back to where it was', `it went as far as ${far.toFixed(1)} degrees, and is ${apart(end.by, was.by).toFixed(2)} from where it was`);
    ok(Math.min(...seen) > 60000, 'what is open is in the pane all the way, on the far side seen from within', `px² of it at every sixth slide: ${seen.join(', ')}; half way round ${behind}`);
    ok(!told.pops.length && !told.said.length && !told.ghosts && told.moved > 200, 'and the page counts no pop and no ghost in it', JSON.stringify(told));
    for (let i = 0; i < 30; i++) await slide(page, [x, y], [0, step / 4], 4, 4); await frames(page, 40);
    const away = await stands(page); let most = 0, last = away.by, n = 0; await page.keyboard.press('0');
    for (; n < 80; n++) { await frames(page, 1); const s = await stands(page); if (s.none) { home = s; break; } most = Math.max(most, apart(s.by, last)); last = s.by; }
    ok(!!home && apart(away.by) > 60 && most < (1.7 * apart(away.by)) / n + 0.5 && home.view.every((v, i) => Math.abs(v - was.view[i]) < 2) , '0 brings it home from there, and nothing leaps', `from ${apart(away.by).toFixed(0)} degrees away in ${n} pictures, ${most.toFixed(1)} degrees in one at the most`);
  } finally { await ctx.close(); }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);
