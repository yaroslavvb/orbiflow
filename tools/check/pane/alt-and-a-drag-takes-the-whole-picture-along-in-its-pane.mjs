import { section, errors, ok } from '../harness.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { wholeHand } from '../helpers/whole-hand.mjs';

// ---- his note of Sat 26 Dec 2026, 21:34: "I should have an option, maybe like holding Alt, where I can pan the whole picture. So in Riemann's sphere, it's set in the wrong location, so I want to be able to Alt, Drag, to
// move it to a better place" (src/place-hand.js). Alt with a mouse, or three fingers, takes the picture along by whole pixels: at rest it is the picture of before so far beside, to the last digit of a color, and in motion
// the mean, as light, of the sharp ones that it went through. The one-line proof that a surface lay still in it is that nothing else of its picture changed.
const HAND = [false, true];
section('Alt and a drag, or three fingers, take the whole picture along in its pane: on every chart, on the Surface, in Unfold and in Zip it up, and the frames of it are exposed along the way ("I want to be able to Alt, Drag, to move it to a better place")', async () => {
  const err0 = errors.length, says = [], beside = [], again = [], home = [], blurred = [], smeared = [], VIEWS = [
    ['k=2222&chart=riemann&print=pebbles&z=0.4&pan=0.9_-0.05'], ['k=*642&chart=disc&print=quotient'], ['k=3333&chart=klein&print=jets'], ['k=3333&chart=soft&print=pebbles'], ['k=442&chart=proj&print=commas'], ['k=*22i&chart=ring&print=scrolls'], ['k=*22i&chart=plane&print=quotient'], ['k=5•&chart=plane&print=clocks'],
    ['k=*532&chart=globe&print=quotient'], ['k=*532&chart=stereo&print=scrolls'], ['k=*532&chart=projdisc&print=weave'], ['k=332&chart=lambert&print=pebbles'], ['k=442&chart=plane&print=pebbles'], ['k=3333&chart=band&print=pebbles', [90, 0]], ['k=*532&chart=peirce&print=quotient'], ['k=*642&chart=disc&print=quotient&z=40'],
    ['k=3333&tab=surface'], ['k=22222&tab=surface&unf=0.3'], ['k=*642&tab=surface&unf=0.8'], ['k=2223&tab=surface&zip=1'],
  ];
  const { ctx, page } = await stepped('k=3333&print=quotient&marks=0&dec=0&theme=dark', 'ipad-chrome');
  await page.evaluate(wholeHand);
  const rested = () => page.evaluate(async () => { const S = window.__step, O = window.orbiflow, p = O.state().print; if (p === 'clocks') O.clocks(1.5); if (p === 'jets') { O.setPrintPaused(false); await S.pictured(); await S.frames(60); O.setPrintPaused(true); } await S.frames(60); await S.breathe(); await S.made(); await S.frames(6); });
  for (const [i, [hash, by = [120, -60]]] of VIEWS.entries()) {
    const three = HAND[i % 2], z = Number((hash.match(/&z=([\d.]+)/) || [])[1] || (/tab=surface/.test(hash) ? 1 : 0.8)), full = `${hash}${/&z=/.test(hash) || /tab=surface/.test(hash) ? '' : `&z=${z}`}&marks=0&dec=0&theme=dark`;
    await standAt(page, full, { zoom: z }); await rested();
    const r = await page.evaluate(async ([three, by]) => { const W = window.__whole; W.grab('a'); await W.take(three, ...by); W.grab('b'); return { beside: W.apart('a', 'b', ...by), stood: W.apart('a', 'b'), hash: location.hash.slice(1), words: `${W.words('pan')} ${W.words('put')}` }; }, [three, by]);
    const line = `${hash} by ${three ? 'three fingers' : 'Alt'}: ${r.beside} beside, ${r.stood} where it was`; says.push(line); if (!(r.beside < 0.2 && r.stood > 0.8)) beside.push(line);
    // (the Jets go on from where they are, and a page that is opened anew begins them)
    if (!/jets/.test(hash)) { await standAt(page, 'k=333&print=pebbles&dec=0&theme=dark'); await standAt(page, r.hash, { zoom: z }); await rested(); const off = await page.evaluate(() => { window.__whole.grab('c'); return window.__whole.apart('b', 'c'); }); if (!(off < 0.3)) again.push(`${hash}: ${off}`); }
    if (!/unf=0.8/.test(hash)) { const left = await page.evaluate(async () => { const W = window.__whole, S = window.__step; document.getElementById(window.orbiflow.state().main === 'surface' ? 'reset3' : 'reset2').click(); await S.frames(60); return `${W.words('pan')}${W.words('put')}`; }); if (left) home.push(`${hash}: ${left}`); }
  }
  ok(!beside.length, 'the picture of after is that of before so far beside, to a fifth of a level of 255', `(${(beside.length ? beside : says).join('; ')})`);
  ok(!again.length, 'opened again from its address it stands there, to a third of a level', `(${again.join('; ')})`);
  ok(!home.length, 'and the target brings it home', `(${home.join('; ')})`);
  // (what is printed in a frieze's ring and on a rosette's plane, and a figure in space, does not reach the rim of the frame that it is fitted into. With 48 px of that in the pane there was nothing to be seen)
  const far = [], lost = [];
  for (const hash of ['k=3333&tab=surface&print=pebbles', 'k=22i&chart=ring&print=quotient', 'k=5.&chart=plane&print=quotient', 'k=*642&chart=disc&print=quotient', 'k=2223&tab=surface&zip=1']) {
    await standAt(page, `${hash}&marks=0&dec=0&theme=dark`); await rested();
    for (const [dx, dy] of [[-3000, 0], [0, 3000]]) { const px = await page.evaluate(async (by) => { const W = window.__whole; await W.take(false, ...by); W.grab('far'); return W.inked('far'); }, [dx, dy]), line = `${hash} by ${dx}, ${dy}: ${px} px`; far.push(line); if (!(px > 1000)) lost.push(line); }
  }
  const pressed = await page.evaluate(async () => { const W = window.__whole, was = W.words('put'); await W.zero(); return { was, now: W.words('put'), at: [window.orbiflow.stage.view.x, window.orbiflow.stage.view.y] }; });
  ok(!lost.length, 'however far a hand takes it something of it is seen (the screen\'s own pixels)', `(${(lost.length ? lost : far).join('; ')})`);
  ok(pressed.was && !pressed.now && !pressed.at.some(Boolean), 'and the key 0 brings the patch of Zip it up home, with the figure under it and the address', `(${JSON.stringify(pressed)})`);
  // (how long the Surface's shutter is, one step of its eye or two, is asked where that is turned: here it is that the figure's way is in it)
  for (const [hash, three, lengths = [1]] of [['k=2222&chart=riemann&print=pebbles&z=0.6', false], ['k=*642&chart=disc&print=quotient&z=0.8', true], ['k=*532&chart=globe&print=quotient&z=0.8', false], ['k=*532&chart=stereo&print=clocks&z=0.8', true], ['k=*22i&chart=ring&print=scrolls&z=0.8', false], ['k=5•&chart=plane&print=clocks&z=0.8', true], ['k=3333&tab=surface', false, [1, 2]], ['k=2223&tab=surface&zip=1', true]]) {
    await standAt(page, `${hash}&marks=0&dec=0&theme=dark`, { zoom: Number((hash.match(/&z=([\d.]+)/) || [])[1] || 1) }); await rested();
    const r = await page.evaluate((a) => window.__whole.blur(...a), [three, 9, -3, lengths]), line = `${hash}: ${r.off.toFixed(2)} off the mean of ${r.steps === 1 ? 'a step' : `${r.steps} steps`}, a sharp one ${r.own.toFixed(2)}`;
    blurred.push(line); if (!(r.off < 0.25 * r.own)) smeared.push(line);
  }
  await ctx.close();
  ok(!smeared.length, 'and a frame of it, at 9 px a frame, is the mean of the sharp ones that it went through (% of white)', `(${(smeared.length ? smeared : blurred).join('; ')})`);
  ok(errors.length === err0, 'no console errors', errors.slice(err0).join(' | '));
});
