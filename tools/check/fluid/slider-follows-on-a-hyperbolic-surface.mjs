import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { scrubSliders } from '../helpers/slider-scrub.mjs';

// His note of Fri 18 Dec 2026, 10:09, for the surfaces that were left that day (tools/check/fluid/slider-follows-every-frame.mjs has the flat ones): "the jets are moving nice, but they're jerky. Find a way to move this motion with less jerkiness". On a hyperbolic
// surface the fluid's piece was made anew once in nine pictures, its ink sampled anew each time and laid over the last one by one stiff motion: 4 of 36 pictures changed, the plumes tore along the piece's walls, and after three seconds of a stroke the steepest of
// their edges had three quarters of what they had. Since Tue 29 Dec 2026 the fluid stays on the piece that the stroke began on, and every picture shows its ink on the piece of now, tile by tile (src/fluid-loop-slide.js, src/fluid-slide-gl.js).
//
// Read by the picture, with the print stopped, as there. Every kind of end that a slider can have beside it is in one of the lists: cone points, handles, crosscaps, mirrors with their corners, a cusp on a disc and on a mirror, a funnel; a surface that a hand has cut;
// the Fluid; an iPad's and a phone's pane; the other charts; and a time that runs backwards, whose film lies on the piece that it was solved for. (33∞ has no slider: three cone points and a cusp are one pair of pants. o∞ stands for its cusp.)
const NOTE = 'his note of Fri 18 Dec 2026, 10:09 ("Find a way to move this motion with less jerkiness"), on a hyperbolic surface', CUT = '3333&p=01a.a23&c=2.63392_0_1';
const LISTS = [
  ['a handle and a cone point: o2', [['o2']]], ['two handles: oo', [['oo']]], ['mirrors that meet: ∗2223', [['*2223']]], ['a cusp: o∞', [['o∞']]], ['a cusp on a mirror: 22∗∞', [['22*∞']]], ['a funnel: off', [['off']]], ['a crosscap: 23×', [['23x']]],
  ['a surface that is cut: 3333', [[CUT]]], ['the Fluid, and an iPad\'s pane', [['o2', { print: 'fluid' }], ['o2', { at: 'ipad-chrome' }]]], ['a phone\'s pane, and a zoom', [['o2', { at: 'pixel-10' }], ['o2', { more: '&z=2' }]]],
  ['the half-plane and the band', [['o2', { more: '&chart=uhp' }], ['o2', { more: '&chart=band' }]]], ['Klein\'s disc, and the log radial one', [['o2', { more: '&chart=klein' }], ['o2', { more: '&chart=log' }]]],
  ['a tube on its strip, on its ring and on the band: ff', [['ff', { more: '&chart=geodesic' }], ['ff', { more: '&chart=ring&z=2.2' }], ['ff', { more: '&chart=band' }]]],
  // (`film`: it is solved first. Its two inks are finer than the fluid's, whose they become as that goes over: the picture changes by half a level to one then, where it leapt by 10 to 14)
  ['a time that runs backwards: o2, and ff on the band', [['o2', { more: '&tc=t2.r0', film: true }], ['ff', { more: '&chart=band&tc=t2.r0', film: true }]]],
];
for (const [what, list] of LISTS) section(`${NOTE}: every picture of a slider's stroke has the ink in the shape of now, in even steps, and nothing changes as it is let go of (${what})`, async () => {
  const err0 = errors.length, rows = [];
  for (const [sig, { print = 'jets', at = 'laptop', more = '', film = false } = {}] of list) {
    const { page, ctx } = await stepped(`k=${encodeURI(sig)}&print=${print}&dec=1${more}`, at);
    try { rows.push(...(await scrubSliders(page, { once: true, warm: film ? 160 : 0 })).map((r) => ({ film, says: `${sig.split('&')[0]}${more.replace('&', ' ')}, ${print === 'jets' ? '' : 'the Fluid, '}${r.id || ''} at ${at}`, ...r }))); } finally { await ctx.close(); }
  }
  ok(rows.length >= list.length && rows.every((r) => !r.why && r.kind === 'H' && r.stood < 0.02), 'each has a slider in sight, and the stopped print stands until it is moved', rows.map((r) => `${r.says}: ${r.why || r.stood}`).join(' | '));
  // (before: 4 or 5 of the 36)
  ok(rows.every((r) => !r.why && r.changed >= 33), 'at least 33 of the 36 pictures of a slow stroke have changed', rows.map((r) => `${r.says}: ${r.why || r.changed} of 36`).join(' | '));
  ok(rows.every((r) => !r.why && r.changed >= 33 && r.most <= 2.5 * r.mid + 0.05), 'and none by more than two and a half times the middle one\'s change', rows.map((r) => `${r.says}: ${r.most} against ${r.mid}`).join(' | '));
  // (before: up to 8.5 levels, as the last piece came with the ink of nine pictures of the stroke)
  ok(rows.every((r) => !r.why && r.after < (r.film ? 1.5 : 0.05)), 'and once the slider is let go of the picture stands, also as the fluid goes over to the piece of its shape', rows.map((r) => `${r.says}: ${r.after}, after ${r.pieces} pieces`).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 45);

// (a tube on its strip and on its ring was shown in the shape of now already, but its piece was made anew in every ninth picture all the same, and the window of finer ink did not go over to a new one on a print that is stopped: it lay right again where the
// stroke came back to the Length that it had begun at, and out at the far end of it more than half of the edges were gone. So the two are asked there. Wed 30 Dec 2026)
for (const [what, hash] of [['', 'k=oo'], [', and at its far end, on the strip of a tube', 'k=ff&chart=geodesic'], [', and at its far end, on the ring of a tube', 'k=ff&chart=ring&z=2.2']]) section(`${NOTE}: after three seconds of a stroke, out and back${what}, the plumes are as sharp as they were`, async () => {
  const err0 = errors.length, { page, ctx } = await stepped(`${hash}&print=jets&dec=1`, 'laptop');
  let said;
  try {
    said = await page.evaluate(async () => {
      const f = window.orbiflow, S = window.__step; f.setPrintPaused(true); await S.frames(12);
      const el = [...document.querySelectorAll('input[type=range]')].find((x) => (x.offsetWidth || x.offsetHeight) && /^len\d+$/.test(x.id)), fl = document.querySelector('#stage2 canvas.fluid-gl'); if (!el || !fl) return { why: 'no slider, or no fluid' };
      const c = document.createElement('canvas'), w = c.width = fl.width, h = c.height = fl.height, x = c.getContext('2d', { willReadFrequently: true });
      // (an edge is how much the light of the ink changes from one pixel of the canvas to the next; the steepest hundredth of all pixels, within .8 of the disc. By its rim the picture is finer than the pixels)
      const edges = () => { x.clearRect(0, 0, w, h); x.drawImage(fl, 0, 0); const d = x.getImageData(0, 0, w, h).data, at = (i) => 0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2], g = []; for (let v = 1; v < h - 1; v += 2) for (let u = 1; u < w - 1; u += 2) if (Math.hypot(u - w / 2, v - h / 2) < 0.376 * h) { const i = v * w + u; g.push(Math.hypot(at(i + 1) - at(i - 1), at(i + w) - at(i - w)) / 2); } g.sort((a, b) => b - a); const n = Math.floor(g.length / 100); return g.slice(0, n).reduce((a, b) => a + b) / n; };
      const before = edges(), v0 = Number(el.value), far = 0.08 * (Number(el.max) - Number(el.min)), had = f.fluid().slackCommits; let out = 0;
      for (let i = 1; i <= 180; i++) { await S.frame(() => { el.value = String(v0 + far * Math.sin((Math.PI * i) / 180)); el.dispatchEvent(new Event('input', { bubbles: true })); }); if (i === 90) out = edges(); }
      el.dispatchEvent(new Event('change', { bubbles: true })); await S.frames(40);
      return { before, out, after: edges(), back: Number(el.value) === v0, pieces: f.fluid().slackCommits - had };
    });
  } finally { await ctx.close(); }
  // (before: 0.74 of it on oo, after 39 pieces)
  ok(!said.why && said.back && said.before > 10 && said.after > 0.95 * said.before, 'the steepest edges of the ink have what they had', said.why || `${said.before.toFixed(1)} levels to a pixel before and ${said.after.toFixed(1)} after, over ${said.pieces} pieces`);
  // (the waist is longer by a fifth there, and on the strip the picture with it. Before: 11.4 levels of 34.1 on the strip, and 20.0 of 44.6 on the ring)
  if (what) ok(!said.why && said.out > 0.85 * said.before, 'and nearly as much out where the stroke turns', said.why || `${said.before.toFixed(1)} levels to a pixel before and ${said.out.toFixed(1)} there`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 45);

section(`${NOTE}: what comes with a slider, or right after it, goes on from its shape: a hand that slides the picture smears it along its own way alone, and a join is no leap`, async () => {
  const err0 = errors.length, { page, ctx } = await stepped(`k=${CUT}&print=jets&dec=1`, 'laptop');
  let said;
  try {
    said = await page.evaluate(async () => {
      const f = window.orbiflow, S = window.__step, el = [...document.querySelectorAll('input[type=range]')].find((x) => (x.offsetWidth || x.offsetHeight) && /^len\d+$/.test(x.id)), pane = document.getElementById('c2'), box = pane.getBoundingClientRect(), fl = document.querySelector('#stage2 canvas.fluid-gl');
      if (!el || !fl) return { why: 'no slider, or no fluid' };
      const v0 = Number(el.value), hair = 0.002 * (Number(el.max) - Number(el.min)), set = (v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, letGo = () => el.dispatchEvent(new Event('change', { bubbles: true }));
      const hand = (type, x, down) => pane.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: box.top + 0.5 * box.height, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down }));
      // (how far each picture is exposed under a hand that goes six px a picture. The first drag of a visit brings what a motion is drawn with. The hand stands before it lets go: one that lets go at that pace throws the picture on, and then the join
      // below is looked at on a picture that glides. 82 pictures later that was .4 of a level from one to the next on an M4, and up to 5 on an M5, so that his laptop's chip failed this on every build until Thu 31 Dec 2026)
      const drag = async (each = () => {}) => { let x = box.left + 0.4 * box.width; const far = []; await S.frame(() => hand('pointerdown', x, 1)); for (let i = 1; i <= 16; i++) { x += 6; await S.frame(() => { each(i); hand('pointermove', x, 1); }); far.push(f.fluid().flowTaps?.tentTravel || 0); } await S.frames(12); await S.frame(() => hand('pointerup', x, 0)); await S.frames(40); return Math.max(...far); };
      await drag(); await S.made(); const own = await drag(), both = await drag((i) => set(v0 + hair * i)), dressed = f.fluid().slidPictures; letGo(); await S.frames(30);
      f.setPrintPaused(true); await S.frames(12);
      const c = document.createElement('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d', { willReadFrequently: true }), read = () => { g.clearRect(0, 0, 320, 240); g.drawImage(fl, 0, 0, 320, 240); return Uint8ClampedArray.from(g.getImageData(0, 0, 320, 240).data); }, apart = (a, b) => a.reduce((t, x, i) => t + Math.abs(x - b[i]), 0) / (a.length / 4) / 3;
      const cut = f.state().cuts[0].id, v = Number(el.value), glides = f.state().moving; for (let i = 1; i <= 12; i++) await S.frame(() => set(v + hair * i)); await S.frame(letGo);
      let was = read(), leap = 0; for (let i = 0; i < 12; i++) { await S.frame(i ? null : () => f.join(cut)); const now = read(); leap = Math.max(leap, apart(was, now)); was = now; }
      return { own, both, dressed, leap, glides, left: f.state().cuts.length };
    });
  } finally { await ctx.close(); }
  // (until Tue 29 Dec 2026 over 35 px and more, farther with every step of the slider)
  ok(!said.why && said.dressed >= 16 && said.own > 4 && said.both < 1.1 * said.own, 'a picture that a hand slides is exposed as far with the slider as without it', said.why || `${said.own.toFixed(1)} px without it, ${said.both.toFixed(1)} with it, ${said.dressed} pictures shown in the shape of now`);
  // (and 12 levels in the picture of the press, and 11 a few after it)
  ok(!said.why && said.left === 0 && !said.glides && said.leap < 0.6, 'and the picture stands as the cut is joined in the picture after the slider was let go of', said.why || `${said.leap.toFixed(2)} levels at the most${said.glides ? ', of a picture that a hand had thrown on' : ''}`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 45);
