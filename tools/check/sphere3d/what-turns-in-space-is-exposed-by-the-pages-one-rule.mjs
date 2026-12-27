import { section, ok } from '../harness.mjs';
import { exposureSteps } from '../../../src/exposure.js';
import { stepped } from '../helpers/stepped.mjs';
import { handOver, movedPatch, movedSurface, offTheLight } from '../helpers/light-of-way.mjs';

// ---- what turns in space has the page's one shutter (his note of Sat 26 Dec 2026, 13:41)
// "If I'm in the shape view and I scroll, I don't get motion blur … I thought there was a shared way of doing motion blur, or why do I keep
// finding new cases?" The Pattern's shutters go by one rule (src/exposure.js): a step, with a soft end where the picture goes fast, and no
// further back than it came. The Surface's was open for two even steps at any speed, that of Zip it up and of Unfold's sheet of paper for one, with
// up to six css px between its copies, and the picture at the lift of a flick there stood, sharp. The class is every motion of what is shown in
// space: closed, half open and in Zip it up; under a hand, by two fingers, run on from a hand, and brought nearer; slow and fast. Each is set
// beside the light of sixteen sharp pages along the same way, most of them at the phone's size, which are soon read.
section('his note of Sat 26 Dec 2026, 13:41 (the shape view "I don\'t get motion blur … why do I keep finding new cases?"): what turns in space is exposed by the page\'s one rule, whatever moves it', async () => {
  const far = [], long = [], said = [];
  for (const [name, device, hash, moves] of [
    ['3333', 'pixel-10', 'k=3333&print=pebbles', [['drag', 4], ['drag', 36], ['scroll', 12], ['run', 12], ['zoom', 4]]],
    ['3333 on the laptop', 'laptop', 'k=3333&print=pebbles', [['scroll', 24]]],
    ['∗×', 'pixel-10', 'k=*x&print=quotient&theme=light', [['drag', 12]]],
    ['o2 in one colour', 'pixel-10', 'k=o2&coat=plane', [['scroll', 5]]],
    ['o3× half open', 'pixel-10', 'k=o3x&print=quotient&unf=0.25', [['drag', 20]]],
    // (nearly open it faces the eye, and a turn hardly moves it: it was drawn as one that goes as far as if it were shut, small and soft)
    ['ooo nearly open', 'pixel-10', 'k=ooo&print=pebbles&unf=0.4', [['drag', 60]]],
    ['532 in Zip it up', 'pixel-10', 'k=532&print=pebbles&zip=99', [['drag', 4], ['drag', 30]]],
  ]) {
    const { ctx, page: P } = await stepped(`${hash}&tab=surface`, device);
    for (const [how, px] of moves) {
      const m = /zip=/.test(hash) ? await movedPatch(P, px) : await movedSurface(P, how, px), r = await offTheLight(P, { ...m, N: 16 });
      await m.home();
      const is = `${name}, ${how} ${px}`, rule = exposureSteps(m.step, 2, m.before, m.span);
      said.push(`${is}: ${r.off} (sharp ${r.sharp}) at ${m.step.toFixed(0)} px`);
      if (!(m.on && r.moved > 1000 && r.off < 4 && r.off < 0.25 * r.sharp)) far.push(`${is}: ${JSON.stringify(r)}`);
      if (!(Math.abs(m.steps - rule) < 0.02)) long.push(`${is}: ${m.steps} steps for ${rule.toFixed(2)}; ${JSON.stringify(m.said)}`);
    }
    await ctx.close();
  }
  ok(far.length === 0, 'closed, half open and in Zip it up, under a hand, by two fingers, running on and brought nearer, slow and fast: the page is within four levels of 255 of the light of sharp ones along its way', `(${said.join('; ')}) ${far.join('; ')}`);
  ok(long.length === 0, 'and it is exposed for as long as the rule says of the step and of the one before it', long.join('; '));

  // ---- a flick: every picture from the hand's to the run's goes on, and none is sharp
  // (in Zip it up the hand's pictures are drawn in the browser's frame and the run's after it, for the next one: at the lift there are two in one turn of this clock)
  const { ctx, page: P } = await stepped('k=532&print=pebbles&zip=99&tab=surface', 'pixel-10');
  await P.evaluate(handOver);
  const pictures = await P.evaluate(async () => {
    const f = window.orbiflow, D = window.__step, h = window.__hand(document.getElementById('zipc'), 83), seen = [];
    const look = () => { const z = f.zip.state(); if (seen.at(-1)?.draws !== z.blur.draws) seen.push({ draws: z.blur.draws, q: z.q, on: z.blur.blurActive, why: z.blur.why }); };
    // (asked for last, so that it looks at the end of the browser's frame, when the stage has drawn; and once more after what is drawn behind that)
    const frame = async (act) => { await D.frame(() => { act?.(); requestAnimationFrame(look); }); look(); };
    await D.frame(() => h.say('pointerdown'));
    for (let i = 0; i < 8; i++) await frame(() => { h.x += 14; h.y += 6; h.say('pointermove'); });
    await frame(() => h.say('pointerup'));
    for (let i = 0; i < 6; i++) await frame();
    return seen;
  });
  const turned = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0)))), steps = pictures.slice(1).map((p, i) => turned(pictures[i].q, p.q)), last = steps.slice(3);
  ok(pictures.length > 12 && pictures.slice(3).every((p) => p.on), 'a flick of the patch in Zip it up: no picture is a sharp one, the one at the lift and the first of the run among them', `(${pictures.map((p) => (p.on ? '+' : p.why)).join(' ')})`);
  ok(Math.min(...last) > 0.7 * Math.max(...last), 'and none stands: each goes on from the one before it at the pace of the hand', `(${steps.map((s) => (1000 * s).toFixed(0)).join(' ')} thousandths of a radian)`);
  await ctx.close();
}, 9);
