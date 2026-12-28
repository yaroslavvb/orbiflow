// The Clocks and the Scrolls on a closed figure are worked out at each of its own pixels (src/skin-scrolls.js), as the Quotient is, and no longer read off a picture of the pattern while they run. That one picture had two to
// six px of the screen to one of its own at the laptop's size, and the telemetry had 2222 soft in each of its 4,723 pictures in the Clocks. His notes of 19 to 23 Dec are of other prints on the figure: "it's actually quite blurry and
// pixelated" (Tue 22 Dec 2026, 12:02).
import { section, ok, openBare, state, waitFrames } from '../harness.mjs';
import { contextOf, pick } from '../../lib/devices.mjs';
import { decodePng } from '../../lib/png.mjs';

/** The eye from behind, where the streams and the scrolls of most closed figures stand. */
const BEHIND = '&eye=3.4_0.35_1_0';
/** So many px of the screen a step from one colour to another takes, from a tenth of it to nine tenths, over all the steps of more than fifty levels along the rows and the columns: the middle one, and the one that three quarters are under. */
function stepsOf({ rgba, width: w, height: h }) {
  const L = Float32Array.from({ length: w * h }, (_, i) => 0.3 * rgba[4 * i] + 0.59 * rgba[4 * i + 1] + 0.11 * rgba[4 * i + 2]), wide = [];
  const walk = (at, n) => {
    for (let k = 1; k < n - 1;) {
      const way = Math.sign(L[at(k)] - L[at(k - 1)]);
      if (!way) { k++; continue; }
      let e = k; while (e + 1 < n && Math.sign(L[at(e + 1)] - L[at(e)]) === way) e++;
      const a = L[at(k - 1)], b = L[at(e)], far = Math.abs(b - a);
      if (far > 50) { let p = k - 1, q = e; while (Math.abs(L[at(p)] - a) < 0.1 * far) p++; while (Math.abs(L[at(q)] - b) < 0.1 * far) q--; wide.push(Math.max(1, q - p + 1)); }
      k = e + 1;
    }
  };
  for (let y = 0; y < h; y += 2) walk((k) => y * w + k, w);
  for (let x = 0; x < w; x += 2) walk((k) => k * w + x, h);
  wide.sort((x, y) => x - y);
  return { middle: wide[wide.length >> 1] || 0, most: wide[Math.floor(0.75 * wide.length)] || 0, n: wide.length };
}

section('the Clocks on a closed figure are as sharp as the screen while they run, and nothing is painted for them', async () => {
  for (const [id, list] of [['laptop', ['532', '2222', 'oo', 'o']], ['ipad-chrome', ['3333', '532']], ['pixel-10', ['3333']]]) for (const sig of list) {
    const device = pick(id)[0], { ctx, page } = await openBare(contextOf(device), `k=${sig}&print=clocks&tab=surface&dec=0${BEHIND}`), words = `${sig}, ${id}`;
    try {
      const s = await state(page), ran = await page.evaluate(async () => {
        const o = window.orbiflow, S = o.stage, D = o.disc, frames = (n) => new Promise((done) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : done()); go(); }), wear = S.setTorusTile, draw = D.draw;
        let worn = 0, drawn = 0;
        S.setTorusTile = (...a) => { worn++; return wear(...a); }; D.draw = (...a) => { drawn++; return draw.apply(D, a); };
        // (the first moments of a page have pictures still: what each pixel reads is made in its spare time, and the Pattern's painter draws until its programs are there)
        for (let k = 0; k < 40; k++) { worn = 0; await frames(12); if (!worn && o.fidelity.get().ppt === 1) break; }
        worn = drawn = 0;
        const t = o.clocks().t;
        await frames(20);
        S.setTorusTile = wear; D.draw = draw;
        const { ppt, grade } = o.fidelity.get();
        const went = o.clocks().t - t, c = document.getElementById('c3');
        // (what is full of a scroll ends in a front, which is smeared by its way in a picture's time while it goes)
        o.setPrintPaused(true); await frames(6);
        return { worn, drawn, went, ppt, grade, px: c.width / c.getBoundingClientRect().width / devicePixelRatio };
      });
      const { x, y, w, h } = await page.evaluate(() => { const b = document.getElementById('c3').getBoundingClientRect(), c = window.orbiflow.stage.camera(); return { x: b.x, y: b.y, w: c.openAspect * b.height, h: b.height }; }), near = 0.28 * Math.min(w, h);
      const steps = stepsOf(decodePng(await page.screenshot({ clip: { x: x + w / 2 - near, y: y + h / 2 - near, width: 2 * near, height: 2 * near }, scale: 'device' })));
      // (in px of the canvas: a phone's has fewer than its screen. The donut's inside goes into the dark by and by, and is a quarter of its steps)
      const [middle, most] = [steps.middle, steps.most].map((n) => n * ran.px);
      ok(s.surfacePrint === 'clocks' && steps.n > 60 && middle <= 2 && (most <= 3.5 || sig === 'o'), `${words}: from a scroll to the ground is a pixel or two of the figure's own`, `(${middle.toFixed(1)} px, three quarters of ${steps.n} within ${most.toFixed(1)}; the one picture had 3 and 5 at the laptop's size)`);
      ok(ran.went > 0.1 && ran.worn === 0 && ran.drawn === 0, `${words}: they run, and nothing is painted off the screen for them`, `(${ran.went.toFixed(2)} s on; ${ran.drawn} pictures of the pattern, ${ran.worn} for the figure)`);
      ok(ran.ppt === 1 && ran.grade === 'sharp', `${words}: and the page counts them as sharp`, `(${ran.ppt} px to one, ${ran.grade})`);
    } finally { await ctx.close(); }
  }
}, 25);

section('stopped, the Clocks on a closed figure stand as they ran, and a press of Unfold opens them as sharp, until the tile lies flat', async () => {
  const { ctx, page } = await openBare(contextOf(pick('laptop')[0]), `k=3333&print=clocks&tab=surface&dec=0${BEHIND}`);
  try {
    await waitFrames(page, 40);
    const said = await page.evaluate(async () => {
      const o = window.orbiflow, S = o.stage, frames = (n) => new Promise((done) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : done()); go(); }), tell = S.setTorusUnfold, told = [];
      const as = (f) => [f?.shape?.opens ? 'open' : 'closed', f?.scrolls ? (f.scrolls.runs ? 'runs' : 'stands') : 'a picture'].join(', ');
      S.setTorusUnfold = (f, q) => { const s = as(f); if (told.at(-1) !== s) told.push(s); return tell(f, q); };
      const look = async (name, act, n) => { told.length = 0; act(); await frames(n); return [name, told.slice()]; };
      const out = [await look('stopped', () => o.setPrintPaused(true), 60), await look('pressed', () => o.unfold.open(0.25), 60), await look('flat', () => o.unfold.to(0.5), 40)];
      out.push(await look('shut', () => o.unfold.close(), 90), await look('runs', () => o.setPrintPaused(false), 20));
      S.setTorusUnfold = tell;
      return Object.fromEntries(out);
    });
    ok(said.stopped.at(-1) === 'closed, stands' && !said.stopped.includes('closed, a picture'), 'stopped it goes on as it was, and wears no softer picture', `(${said.stopped.join('; ')})`);
    ok(said.pressed.at(-1) === 'open, stands' && !said.pressed.some((s) => s.endsWith('a picture')) && said.flat.at(-1) === 'open, a picture', 'from the press on it stays so, and the tile has its picture as it lies flat', `(${said.pressed.join('; ')} | ${said.flat.join('; ')})`);
    ok(said.shut.at(-1) === 'closed, stands' && said.runs.at(-1) === 'closed, runs', 'and shut again it is as before', `(${said.shut.join('; ')} | ${said.runs.join('; ')})`);
  } finally { await ctx.close(); }
}, 12);
