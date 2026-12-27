import { section, errors, ok } from '../harness.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- his note of Sat 26 Dec 2026, 21:34: "I should have an option, maybe like holding Alt, where I can pan the whole picture. So in Riemann's sphere, it's set in the wrong location, so I want to be able to Alt, Drag, to
// move it to a better place" (src/place-hand.js). Alt with a mouse, or three fingers, takes the picture along by whole pixels: at rest it is the picture of before so far beside, to the last digit of a color, and in motion
// the mean, as light, of the sharp ones that it went through. The one-line proof that a surface lay still in it is that nothing else of its picture changed.
/** In the page: a hand that takes the whole picture along, and what of the pane it is read from. */
function wholeHand() {
  const S = window.__step, O = window.orbiflow, W = (window.__whole = {}), $ = (id) => document.getElementById(id), kept = {}, LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const stage = () => $(O.state().main === 'surface' ? 'stage3' : 'stage2'), FINGERS = [[-46, 10], [0, -22], [46, 10]];
  /** Every canvas of the pane on one, at the screen's own pixels. */
  W.grab = (name) => {
    const st = stage(), box = st.getBoundingClientRect(), k = devicePixelRatio, w = Math.round(box.width * k), h = Math.round(box.height * k), cv = document.createElement('canvas'), cx = (cv.width = w, cv.height = h, cv.getContext('2d', { willReadFrequently: true }));
    cx.fillStyle = getComputedStyle(document.body).backgroundColor; cx.fillRect(0, 0, w, h);
    const layers = [...st.querySelectorAll('canvas')].map((c, i) => ({ c, i, cs: getComputedStyle(c) })).filter(({ c, cs }) => cs.visibility !== 'hidden' && cs.display !== 'none' && c.width && c.getBoundingClientRect().width >= 40).sort((a, b) => (+a.cs.zIndex || 0) - (+b.cs.zIndex || 0) || a.i - b.i);
    for (const { c, cs } of layers) { const r = c.getBoundingClientRect(); cx.globalAlpha = +cs.opacity || 0; cx.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k); }
    return (kept[name] = { w, h, k, d: cx.getImageData(0, 0, w, h).data });
  };
  /** How far the picture b is from a, taken by (dx, dy) CSS px, over what is in both, levels of 255. */
  W.apart = (a, b, dx = 0, dy = 0) => {
    const A = kept[a], B = kept[b], sx = Math.round(dx * A.k), sy = Math.round(dy * A.k), m = 8 * A.k; let sum = 0, n = 0;
    for (let y = m; y < A.h - m; y += 2) for (let x = m; x < A.w - m; x++) { const u = x - sx, v = y - sy; if (u < m || v < m || u >= A.w - m || v >= A.h - m) continue; const i = 4 * (y * A.w + x), j = 4 * (v * A.w + u); for (let c = 0; c < 3; c++) sum += Math.abs(B.d[i + c] - A.d[j + c]); n += 3; }
    return +(sum / n).toFixed(3);
  };
  const say = (type, id, x, y, on, more) => on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: id, isPrimary: id === 1, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, ...more }));
  /** It goes (dx, dy) px in n frames from there and rests: Alt with a mouse, or three fingers. at(i): asked after each of those frames. */
  W.take = async (three, dx, dy, n = 9, at = () => {}) => {
    const box = stage().getBoundingClientRect(), x = box.left + 0.34 * box.width, y = box.top + 0.5 * box.height, on = document.elementFromPoint(x, y), hands = three ? FINGERS : [[0, 0]], more = three ? { pointerType: 'touch' } : { pointerType: 'mouse', altKey: true };
    for (const [i, f] of hands.entries()) await S.frame(() => say('pointerdown', i + 1, x + f[0], y + f[1], on, more));
    for (let i = 1; i <= n; i++) { await S.frame(() => { for (const [k, f] of hands.entries()) say('pointermove', k + 1, x + f[0] + (dx * i) / n, y + f[1] + (dy * i) / n, on, more); }); at(i); }
    await S.frames(50); await S.frame(() => { for (const [k, f] of hands.entries()) say('pointerup', k + 1, x + f[0] + dx, y + f[1] + dy, on, more); }); await S.frames(50); await S.breathe(); await S.made(); await S.frames(4);
  };
  /**
   * A frame in the middle of a slide by (vx, vy) px a frame, against the mean of the sharp picture's way up to it, so many steps of that as one of `lengths` says, whichever is nearest: how far off, and how far a sharp one is, % of white.
   * (It is read inside the rim of a round picture, which is drawn where it is now)
   */
  W.blur = async (three, vx, vy, lengths) => {
    const D = O.disc, n = 8, spot = () => (O.state().main === 'surface' ? [O.stage.view.x, O.stage.view.y] : [D.cx(), D.cy()]), at = []; let moving = null;
    await W.take(three, vx * n, vy * n, n, (i) => { if (i >= n - 1) at.push(spot()); if (i === n) moving = W.grab('moving'); });
    const end = spot(), sharp = W.grab('sharp'), px = O.state().main === 'surface' ? (n * Math.hypot(vx, vy)) / Math.hypot(...end) : 1, [was, now] = at.map((p) => p.map((v) => v * px)), { w, h, k, d } = sharp, M = 24;
    const way = [now[0] - was[0], now[1] - was[1]], lag = [now[0] - end[0] * px, now[1] - end[1] * px], round = /^(disc|klein|soft|equi|area|log|proj|riemann|globe|lambert|projdisc)$/.test(O.state().chart) && O.state().main !== 'surface' ? 0.95 * D.Rpx() - Math.hypot(...way) : Infinity;
    const read = (X, Y, c) => { const x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0; if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) return NaN; const q = 4 * (y0 * w + x0) + c; return (1 - fy) * ((1 - fx) * LIN[d[q]] + fx * LIN[d[q + 4]]) + fy * ((1 - fx) * LIN[d[q + 4 * w]] + fx * LIN[d[q + 4 * w + 4]]); };
    const against = (steps) => {
      let off = 0, own = 0, count = 0;
      for (let y = 40; y < h - 40; y += 5) for (let x = 40; x < w - 40; x += 5) if (Math.hypot(x / k - now[0], y / k - now[1]) <= round) for (let c = 0; c < 3; c++) {
        let m = 0; for (let i = 0; i < M; i++) { const u = (steps * (i + 0.5)) / M; m += read(x - (lag[0] - u * way[0]) * k, y - (lag[1] - u * way[1]) * k, c) / M; }
        const s = read(x - lag[0] * k, y - lag[1] * k, c); if (!(m >= 0 && s >= 0)) continue;
        off += Math.abs(LIN[moving.d[4 * (y * w + x) + c]] - m); own += Math.abs(s - m); count++;
      }
      return { steps, off: (100 * off) / count, own: (100 * own) / count };
    };
    return { way, ...lengths.map(against).sort((a, b) => a.off / a.own - b.off / b.own)[0] };
  };
  /** How many of the screen's pixels are not the ground's, which is what the picture shows in the corner of it that is nearest to the ground's own color. */
  W.inked = (name) => { const { w, h, d } = kept[name]; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.max(...[0, 1, 2].map((c) => Math.abs(d[i + c] - d[4 * (3 * w + 3) + c]))) > 14 && Math.max(...[0, 1, 2].map((c) => Math.abs(d[i + c] - d[4 * ((h - 4) * w + w - 4) + c]))) > 14) n++; return n; };
  /** Two taps on the patch of Zip it up. */
  W.twoTaps = async () => { const box = stage().getBoundingClientRect(), x = box.left + 0.5 * box.width, y = box.top + 0.5 * box.height, on = document.elementFromPoint(x, y); for (let i = 0; i < 2; i++) { await S.frame(() => say('pointerdown', 1, x, y, on, { pointerType: 'mouse' })); await S.frame(() => say('pointerup', 1, x, y, on, { pointerType: 'mouse' })); await S.frames(3); } await S.frames(60); };
  W.words = (key) => (location.hash.match(new RegExp(`[#&]${key}=([^&]*)`)) || ['', ''])[1];
}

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
  const tapped = await page.evaluate(async () => { const W = window.__whole, was = W.words('put'); await W.twoTaps(); return { was, now: W.words('put'), at: [window.orbiflow.stage.view.x, window.orbiflow.stage.view.y] }; });
  ok(!lost.length, 'however far a hand takes it something of it is seen (the screen\'s own pixels)', `(${(lost.length ? lost : far).join('; ')})`);
  ok(tapped.was && !tapped.now && !tapped.at.some(Boolean), 'and two taps bring the patch of Zip it up home, with the figure under it and the address', `(${JSON.stringify(tapped)})`);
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
