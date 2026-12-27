// The Surface wears the Quotient and the Pants as a rule asked for each of its own pixels, and no longer as a picture of
// the pattern laid over it. His notes of Tue 22 Dec 2026, at the laptop: "I'm looking at the surface visualization of OO
// ... it's actually quite blurry and pixelated, so I want to be able to change the fan to be much less blurry" (12:02);
// "the OOO ... using the same fan coloring, things are quite pixelated and blurry, so that needs to be improved" (12:04);
// "I'm looking at OOO, and when I'm rotating, the surface gets pixelated a little bit, and it's visible, so it's just the
// pixelation on the border between black and white. Maybe the quality could be improved on my laptop" (12:04).
import { section, ok, mainTab, openBare, rest, state, waitFrames } from '../harness.mjs';
import { contextOf, pick } from '../../lib/devices.mjs';
import { decodePng } from '../../lib/png.mjs';
import { decode, makeModel } from '../../../src/model.js';
import { FAMOUS_SHAPES } from '../../../src/famous-shapes.js';
import { skinPrint } from '../../../src/skin-print.js';
import { skinByCard, skinByRule, skinApart } from '../helpers/skin-card.mjs';

const HIS_OO = 'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0&print=quotient&marks=0&sv=double&tab=surface';
const HIS_OOO = 'k=ooo&p=aAd.bBe.cCf.def&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/3.6_0_0/3.6_0_0/3.6_0_0&print=quotient&marks=0&eye=1.817_-1.222_1_3.136&sv=triple&tab=surface';
/** The laptop's window as he had it that noon. */
const laptop = (o = {}) => ({ ...contextOf(pick('laptop')[0], o), viewport: { width: 1582, height: 885 } });

section('the Quotient and the Pants on the graphics card are the rule that the unit tests hold to the Pattern', async () => {
  // (every way a rule has of finding a pixel's piece: over cuts, mirrors, crosscaps and open ends; the two famous shapes; a
  //  flat plane and a round one folded; a tube; the flat Pants' cells. Each as a whole picture, near, and at the disc's rim)
  const SWEEP = ['oo', 'ooo', '3333', '237', '222222', 'o2', 'xx2', '*642', '*2222', '2*222', '22*∞', 'fff', '2ff', 'ff', 'f*', 'fx', '632', '2222', '22*', 'o', '**', '*x', 'xx', '∞∞', '532', '*532', '*2,2,12', '226', '77', 'o7.', '3*3'];
  const models = [...SWEEP.map((sig) => [sig, makeModel(sig)]), ...FAMOUS_SHAPES.map((f) => [f.name, decode(f.address)])], n = 64, pictures = [], names = [];
  for (const [sig, model] of models) {
    for (const kind of ['quotient', 'pants']) for (const dark of [true, false]) {
      const rule = skinPrint(model, kind, { dark });
      if (!rule || (!dark && kind === 'pants')) continue;
      const views = rule.kappa > 0 ? [[[0, 0], 2 / n], [[0.31, 0.18], 0.006], [[0.86, -0.3], 0.0012]] : rule.kappa < 0 ? [[[0, 0], 2.6 / n], [[0.2, 0.1], 0.004]] : [[[0.2, 0.3], 4 / n], [[7.3, -5.1], 0.01]];
      for (const [at, size] of dark ? views : views.slice(0, 1)) { pictures.push({ rule, at, size, px: 2, wide: 1 }); names.push(`${sig} ${kind} ${at}`); }
    }
  }
  const { ctx, page } = await openBare(laptop(), 'k=*642&print=quotient');
  try {
    const card = await skinByCard(page, pictures, n);
    if (typeof card === 'string') { ok(false, 'the shader is made and draws', card.slice(0, 300)); return; }
    let off = 0, worst = ['', 0];
    const bad = [];
    pictures.forEach((p, k) => {
      const d = skinApart(card[k], skinByRule(p, n), n, p), share = d.off / (n * n);
      off += d.off;
      if (share > worst[1]) worst = [names[k], share];
      // (a pixel or two in a hundred may fall on the other side of a line in the card's 24 bits, where pieces are as small as pixels)
      if (share > 0.02) bad.push(`${names[k]}: ${d.off} pixels, by ${d.far}`);
    });
    ok(pictures.length > 100 && !bad.length && off < 0.002 * pictures.length * n * n, 'pixel for pixel the shader gives what its twin in JavaScript gives, on surfaces of every kind, whole, near and at the rim', `(${pictures.length} pictures of ${n} by ${n}; ${off} pixels of ${pictures.length * n * n} differ by more than 3 of 255, the most of them on ${worst[0] || 'none'}: ${(100 * worst[1]).toFixed(2)} %)${bad.length ? ' ' + bad.slice(0, 5).join(' | ') : ''}`);
  } finally { await ctx.close(); }
}, 25);

/** A piece of the page as it stands on the screen, in the screen's own pixels. */
async function figureOf(page, clip) {
  const { rgba, width, height } = decodePng(await page.screenshot({ clip, scale: 'device' }));
  return { rgba, w: width, h: height };
}
/**
 * What a still says of its print. `soft`: the middle width of a step from a light piece to a deep one, px, read along every
 * third row and column, with the line that lies between them. `patch`: the side of the largest square that is dark and has
 * no colour, px, which is a line's width where there are only lines (the page's own ground is left out).
 */
function bordersOf({ rgba, w, h }) {
  const L = new Uint8Array(w * h), ground = [0, 1, 2].map((k) => rgba[4 * w * (h >> 1) + k]);
  let row = new Uint16Array(w + 1), above = new Uint16Array(w + 1), patch = 0;
  for (let y = 0; y < h; y++) {
    [row, above] = [above, row];
    for (let x = 0; x < w; x++) {
      const o = 4 * (y * w + x), r = rgba[o], g = rgba[o + 1], b = rgba[o + 2], most = Math.max(r, g, b);
      L[y * w + x] = most;
      const dark = most < 66 && most - Math.min(r, g, b) < 26 && Math.max(Math.abs(r - ground[0]), Math.abs(g - ground[1]), Math.abs(b - ground[2])) > 1;
      row[x + 1] = dark ? 1 + Math.min(row[x], above[x], above[x + 1]) : 0;
      if (row[x + 1] > patch) patch = row[x + 1];
    }
  }
  const steps = [];
  const walk = (at, count) => {
    for (let k = 1; k + 12 < count; k++) {
      const a = L[at(k - 1)];
      if (Math.abs(L[at(k)] - a) <= 6) continue;
      let e = k;
      while (e < k + 40 && e + 2 < count && (Math.abs(L[at(e + 1)] - L[at(e)]) > 3 || Math.abs(L[at(e + 2)] - L[at(e + 1)]) > 3)) e++;
      if (Math.abs(L[at(e)] - a) > 40 && L[at(e)] > 60 && a > 60) steps.push(e - k + 1);
      k = e;
    }
  };
  for (let y = 0; y < h; y += 3) walk((k) => y * w + k, w);
  for (let x = 0; x < w; x += 3) walk((k) => k * w + x, h);
  steps.sort((x, y) => x - y);
  return { patch, soft: steps[steps.length >> 1] || 0, steps: steps.length };
}

section('the Quotient on the Surface is as sharp as the screen, at rest and in a turn, and nothing is painted off the screen for it', async () => {
  for (const [name, hash, clip] of [['oo', HIS_OO, { x: 190, y: 190, width: 900, height: 480 }], ['ooo', HIS_OOO, { x: 260, y: 110, width: 760, height: 640 }]]) {
    const { ctx, page } = await openBare(laptop(), hash);
    try {
      await rest(page);
      const s = await state(page), at = bordersOf(await figureOf(page, clip));
      ok(s.surfacePrint === 'quotient' && at.steps > 200 && at.soft <= 5 && at.patch <= 14, `${name} as he had it: from one piece to the next is a line and no more, and no dark patch lies over the handles' far ends`, `(a step from light to deep ${at.soft} px, its line in it; the largest dark patch ${at.patch} px across; ${at.steps} steps read)`);
      const painted = await page.evaluate(async () => {
        const fn = window.orbiflow, D = fn.disc, was = D.draw, frames = (n) => new Promise((done) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : done()); go(); });
        let n = 0;
        D.draw = (...a) => { n++; return was.apply(D, a); };
        try { fn.setPrint('pants'); await frames(12); const seen = fn.state().surfacePrint; fn.setPrint('quotient'); await frames(12); return { n, seen, now: fn.state().surfacePrint }; } finally { D.draw = was; }
      });
      ok(painted.n === 0 && painted.seen === 'pants' && painted.now === 'quotient', `${name}: put into the Pants and back, it is never painted off the screen`, `(${painted.n} pictures of the pattern painted)`);
      const moved = await page.evaluate(() => {
        const S = window.orbiflow.stage, to = { roll: 0, ...S.view }, by = (az) => { S.expose(to, { ...to, az: to.az - az }); return S.blurInfo(); };
        S.setMotion({ moments: 6 }); S.expose(to);
        const calm = by(0.12);
        let i = calm, az = 0.12;
        while (i.moments < 2 && az < 1) i = by((az += 0.02));
        S.expose(to);
        return { fine: calm.blurActive && !calm.small, moments: i.moments, size: i.size, css: [S.canvas.clientWidth, S.canvas.clientHeight] };
      });
      ok(moved.fine && moved.moments > 1 && moved.size[0] >= moved.css[0], `${name}: a turn is drawn as fine as the screen, and of the first that takes several moments each with a pixel to a CSS pixel or more on a card like his`, `(${moved.moments} moments of ${moved.size.join(' by ')}, for a picture of ${moved.css.join(' by ')} CSS px)`);
    } finally { await ctx.close(); }
  }
}, 30);

section('unfolded to the end, the Quotient on its sheet is the picture that the Pattern then draws', async () => {
  const bad = [], said = [];
  for (const [name, theme] of [['oo', 'dark'], ['oo', 'light']]) {
    const still = async (unf) => {
      const { ctx, page } = await openBare(laptop({ colorScheme: theme }), `${HIS_OO}&theme=${theme}&unf=${unf}`);
      try { await rest(page); await waitFrames(page, 3); return await figureOf(page, { x: 30, y: 10, width: 860, height: 760 }); } finally { await ctx.close(); }
    };
    const a = await still(0.99999), b = await still(1);
    let off = 0, sum = [0, 0, 0];
    for (let i = 0; i < a.rgba.length; i += 4) {
      const d = [0, 1, 2].map((k) => a.rgba[i + k] - b.rgba[i + k]);
      d.forEach((v, k) => { sum[k] += v; });
      if (Math.max(...d.map(Math.abs)) > 48) off++;
    }
    const n = a.rgba.length / 4, tint = Math.max(...sum.map((v) => Math.abs(v / n)));
    said.push(`${name}, ${theme}: ${((100 * off) / n).toFixed(2)} % of the pixels, ${tint.toFixed(2)} of 255 on the whole`);
    if (off / n > 0.012 || tint > 1.5) bad.push(name + ' ' + theme);
  }
  ok(!bad.length, 'the last of the sheet and the first of the Pattern differ in no more than a hair along the lines', `(${said.join('; ')})`);
}, 20);

section('a print that the companion pane draws lies on the surface with the lines round it, in one picture', async () => {
  // (that pane knows the whole of Poincaré's disc alone: a stage that comes nearer for the other prints tore its commas, found on the second reading)
  const { ctx, page } = await openBare(laptop(), 'k=3333&print=commas&tab=surface');
  try {
    const zoomOf = async (print) => { await page.evaluate((p) => { window.orbiflow.setPrint(p); }, print); await rest(page); await waitFrames(page, 6); return page.evaluate(() => [window.orbiflow.disc.zoom, document.querySelector('#stage2').dataset.pane === '1']); };
    const commas = await zoomOf('commas'), voronoi = await zoomOf('chain'), again = await zoomOf('commas');
    ok(commas[1] && again[1] && commas[0] === 1 && again[0] === 1 && voronoi[0] > 1, 'the stage is the whole disc for the commas, and near for the Voronoi between them', `(zoom ${commas[0]}, ${voronoi[0]?.toFixed?.(2)}, ${again[0]})`);
  } finally { await ctx.close(); }
  // (a phone's picture stands as large and in the same place under both tabs, and nothing told that pane to draw for the figure: from the Pattern the pillow came up black until Fri 25 Dec 2026)
  const { ctx: xp, page: P } = await openBare(contextOf(pick('pixel-10')[0]), 'k=3333&print=commas');
  try {
    const light = [];
    for (const tab of ['surface', 'pattern', 'surface']) {
      await mainTab(P, tab); await rest(P); await waitFrames(P, 6);
      if (tab === 'pattern') continue;
      const middle = await P.evaluate(() => { const r = document.getElementById('c3').getBoundingClientRect(); return { x: Math.round(r.left + 0.36 * r.width), y: Math.round(r.top + 0.42 * r.height), width: Math.round(0.28 * r.width), height: Math.round(0.2 * r.height) }; });
      const { rgba, w, h } = await figureOf(P, middle);
      let sum = 0;
      for (let i = 0; i < rgba.length; i += 4) sum += rgba[i] + rgba[i + 1] + rgba[i + 2];
      light.push(Math.round(sum / (3 * w * h)));
    }
    ok(light.every((v) => v > 100), 'on the Pixel 10 the figure wears the commas as it comes from the Pattern, the first time and the second', `(the middle of it is ${light.join(' and ')} of 255 light)`);
  } finally { await xp.close(); }
}, 10);
