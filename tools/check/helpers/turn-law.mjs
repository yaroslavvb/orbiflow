import { tcParse, tcImages } from '../../../src/tc-store.js';
import { tcRecolour } from '../../../src/jets.js';

// ---- The law of a symmetry that turns time round, read off the Jets' own picture ("Time + Color" with a time
// reversal; src/tc-turn.js has the law and what a fluid can keep of it, src/fluid-turn-gl.js the film that keeps it).
//
//     picture(g x, s)  =  σ(g) · picture(x, τ(g) − s)
//
// g: the first generator of the card that turns time round; τ(g): its part of the period; σ(g): the turn of the
// colours it moves. The print is stopped, so the fluid goes only as far as this steps it: the same pictures on every
// run, whatever else the machine does.

/** How far an ink of each hue (whole degrees) is turned where the generator `gen` carries it; null where it moves no colour. */
export function turnsOf(text, gen, k) {
  const a = tcParse(text), im = a && a.n > 1 ? tcImages(a, k)[gen] : null;
  if (!im || im.p.every((x, c) => x === c)) return null;
  const pure = (h) => { const x = h / 60, f = x - Math.floor(x), q = 1 - f; return [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][Math.floor(x) % 6]; };
  const hue = ([r, g, b]) => { const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); return 60 * (mx === r ? (g - b) / d : mx === g ? (b - r) / d + 2 : (r - g) / d + 4); };
  return Array.from({ length: 360 }, (_, h) => hue(tcRecolour(a.n, pure(h), im.p)) - h);
}

const stageOf = (page) => page.evaluate(() => { const { width, height } = document.getElementById('stage2').getBoundingClientRect(); return { width, height }; });

/**
 * With the card open and the pointer on the row of its first generator that turns time round (or that `which` names), what `ask(card, its number)` gives; null where
 * no generator does. While it stands there the page says where that generator carries places of the picture (carriedTo).
 */
export async function onTurnsRow(page, ask, which = (g) => g.back) {
  await page.evaluate(() => window.orbiflow.tcCard('time'));
  await page.waitForSelector('#tc-pop .tc-gen');
  const card = await page.evaluate(() => { const t = window.orbiflow.tc(); return { gens: t.card.gens, m: t.card.m, text: t.text, period: t.period }; });
  const gi = card.gens.findIndex(which);
  if (gi >= 0) await page.hover(`.tc-gen[data-gen="${gi}"] .tc-name`);
  const answer = gi >= 0 ? await ask(card, gi) : null;
  await page.evaluate(() => window.orbiflow.tcCard(false));
  await page.mouse.move(5, 5);
  return answer;
}
/** Where the generator under the pointer carries points of the picture (css px), each, or null for one that it carries out of the picture; null where the page has no map of it. `reach`: how far from the picture's middle both may stand. */
export async function carriedTo(page, pts, reach) {
  let to = null;
  for (let i = 0; i < 40 && !to; i++) {
    await page.waitForTimeout(100);
    to = await page.evaluate(({ pts, reach }) => window.orbiflow.tcCarry(pts, reach), { pts, reach });
  }
  return to;
}

/**
 * The stopped Jets stepped through a period and a half, the picture read `PER` times a period, small and blurred
 * (`wide` px across, 160 where nothing is said: more where a generator carries the middle far out, for there the blur covers more of the surface). For each reading of the last half period, the mean absolute difference of the colours (0..255)
 * over the places the generator carries to a place the picture shows:
 *
 *   turned   the picture at g x now against the picture at x at the time τ − s: the law. Where the generator moves
 *            the colours, the picture at x has every ink turned as far as its colour is moved on, and `plain` is the
 *            same without the inks' turn
 *   film     `turned` over those places alone that g carries into a copy that runs backwards, most of whose ink is the film's
 *   onward   against the picture at x at the time s − τ: what a symmetry that keeps time's way would ask
 *   still    against the picture at x now
 *   half     the picture against itself half a period before: how much there is to see
 *   round    the picture against itself a period before: how truly the fluid comes round
 *   places   how many places of the picture were read so
 *
 * The picture is blurred as it stands on the screen, so the law is read truly only where the chart draws a place and its copy about as large as
 * each other: toward a globe's limb it does not (`reach`), and on the ring of 22∞, whose half turns change the outer rim for the inner one, it
 * does nowhere: there this gave 17.7 against 23.1, and a reading by equal patches of the surface 3.0 against 10.5 (Thu 24 Dec 2026).
 *
 * `which`: another generator than the first that turns time round. For one that keeps time's way and costs a part of the period the law is `onward`, and the
 * other two say nothing.
 *
 * Gives { gen, name, tau, turned, film, plain, onward, still, half, round, lit, places, readings } or { why }.
 */
export async function turnLaw(page, { reach = 1.6, PER = 24, wide = 160, which } = {}) {
  // (the places of the picture, so many px across, that the page is asked for)
  const box = await stageOf(page), W = wide, H = Math.round(W * box.height / box.width), sx = W / box.width, sy = H / box.height, pts = [];
  for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2) pts.push([(x + 0.5) / sx, (y + 0.5) / sy]);
  const asked = await onTurnsRow(page, async (card, gi) => ({ card, gi, to: await carriedTo(page, pts, reach) }), which);
  if (!asked) return { why: which ? 'no such generator' : 'no generator of the card turns time round' };
  const { card, gi, to } = asked;
  if (!to) return { why: 'the page gave no map of the generator' };
  // (sparks and specks go where chance sends them, so they keep no law and never come round: the reading is of the ink)
  const lit = await page.evaluate(() => { const f = window.orbiflow, { sparks, sparkWell, specks } = f.jetsTune().jets; f.jetsTune({ jets: { sparks: 0, sparkWell: 0, specks: 0 } }); f.jetsStep(60); return { sparks, sparkWell, specks }; });
  const gen = card.gens[gi], grid = to.map((q) => (q ? [q[0] * sx - 0.5, q[1] * sy - 0.5] : null));
  const res = await page.evaluate(async ({ PER, W, tauK, grid, turns, T }) => {
    const f = window.orbiflow, box = document.getElementById('stage2').getBoundingClientRect(), H = Math.round(W * box.height / box.width);
    const small = document.createElement('canvas'); small.width = W; small.height = H;
    const g = small.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    const mid = document.createElement('canvas'); mid.width = 2 * W; mid.height = 2 * H;
    const gm = mid.getContext('2d'); gm.imageSmoothingEnabled = true; gm.imageSmoothingQuality = 'high';
    let full = null, gf = null;
    const read = () => {
      const sh = f.shot(), w = sh.w, h = sh.data.length / 4 / w;
      if (!full || full.width !== w || full.height !== h) { full = document.createElement('canvas'); full.width = w; full.height = h; gf = full.getContext('2d'); }
      gf.putImageData(new ImageData(sh.data, w, h), 0, 0);
      gm.drawImage(full, 0, 0, mid.width, mid.height); g.filter = 'blur(1.6px)'; g.drawImage(mid, 0, 0, W, H); g.filter = 'none';
      return g.getImageData(0, 0, W, H).data;
    };
    // (the readings stand at whole parts of the period on the Jets' own clock, counted in its steps)
    const step = Math.round(60 * T / PER), clock = () => Math.round(60 * f.jets().clock);
    const pre = (step - (clock() % step)) % step;
    if (pre) f.jetsStep(pre);
    const frames = [], total = PER + PER / 2 + 1;
    for (let i = 0; i < total; i++) {
      if (i) f.jetsStep(step);
      frames.push({ k: Math.round(clock() / step), px: read() });
      if (i % 6 === 5) await new Promise((r) => setTimeout(r, 0));          // (the page's own turn, now and then)
    }
    const byK = new Map(frames.map((fr) => [fr.k, fr]));
    // (which way time runs where a place is carried to)
    const kept = grid.map((q, i) => (q ? i : -1)).filter((i) => i >= 0), sideOf = new Map((f.jetsTurn({ at: kept.map((i) => [(grid[i][0] + 0.5) * box.width / W, (grid[i][1] + 0.5) * box.height / H]) }).sides || []).map((v, i) => [kept[i], v]));
    // (this frame at g x against the other frame at x; `side`: where g x runs so alone)
    const diff = (A, B, carried, side = -1) => {
      let sum = 0, n = 0, k = 0;
      for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2, k++) {
        const q = grid[k];
        if (!q || (side >= 0 && sideOf.get(k) !== side)) continue;
        const u = q[0], v = q[1], u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
        if (u0 < 8 || v0 < 8 || u0 + 1 >= W - 8 || v0 + 1 >= H - 8) continue;
        const i = 4 * (y * W + x);
        for (let ch = 0; ch < 3; ch++) {
          const at = (X, Y) => A[4 * (Y * W + X) + ch];
          const a = carried ? (1 - fu) * (1 - fv) * at(u0, v0) + fu * (1 - fv) * at(u0 + 1, v0) + (1 - fu) * fv * at(u0, v0 + 1) + fu * fv * at(u0 + 1, v0 + 1) : A[i + ch];
          sum += Math.abs(a - B[i + ch]); n++;
        }
      }
      return n ? sum / n : null;
    };
    // (a picture with every ink turned as far as the generator moves its colour on)
    const inked = (px) => {
      if (!turns) return px;
      const out = new Uint8ClampedArray(px.length);
      for (let i = 0; i < px.length; i += 4) {
        const r = px[i], g2 = px[i + 1], b = px[i + 2], mx = Math.max(r, g2, b), mn = Math.min(r, g2, b), d = mx - mn;
        if (d < 1) { out[i] = r; out[i + 1] = g2; out[i + 2] = b; continue; }
        const h = ((60 * (mx === r ? (g2 - b) / d : mx === g2 ? (b - r) / d + 2 : (r - g2) / d + 4)) % 360 + 360) % 360;
        const x = (((h + turns[Math.floor(h) % 360]) % 360 + 360) % 360) / 60, k = Math.floor(x) % 6, fr = x - Math.floor(x), q = mx - d * fr, t = mn + d * fr;
        const c = [[mx, t, mn], [q, mx, mn], [mn, mx, t], [mn, q, mx], [t, mn, mx], [mx, mn, q]][k];
        out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2];
      }
      return out;
    };
    const mod = (a) => ((a % PER) + PER) % PER;
    const acc = { turned: 0, film: 0, plain: 0, onward: 0, still: 0, half: 0, round: 0 }, cnt = { turned: 0, film: 0, plain: 0, onward: 0, still: 0, half: 0, round: 0 };
    const add = (name, v) => { if (v !== null) { acc[name] += v; cnt[name]++; } };
    for (const fr of frames) {
      if (fr.k < frames[0].k + PER) continue;                                 // (the readings that have a period behind them)
      const lag = mod(2 * fr.k - tauK), a = byK.get(fr.k - lag), b = byK.get(fr.k - mod(tauK)), h = byK.get(fr.k - PER / 2), was = byK.get(fr.k - PER);
      if (a) { const then = inked(a.px); add('turned', diff(fr.px, then, true)); add('film', diff(fr.px, then, true, 1)); if (turns) add('plain', diff(fr.px, a.px, true)); }
      if (b) add('onward', diff(fr.px, inked(b.px), true));
      add('still', diff(fr.px, inked(fr.px), true));
      if (h) add('half', diff(fr.px, h.px, false));
      if (was) add('round', diff(fr.px, was.px, false));
    }
    const px = frames[frames.length - 1].px;
    let lit = 0;
    for (let i = 0; i < px.length; i += 4) lit += px[i] + px[i + 1] + px[i + 2];
    const out = { lit: lit / (px.length / 4), readings: cnt.turned, places: grid.filter((q) => q && q[0] >= 8 && q[1] >= 8 && q[0] < W - 9 && q[1] < H - 9).length };
    for (const k of Object.keys(acc)) out[k] = cnt[k] ? acc[k] / cnt[k] : null;
    return out;
  }, { PER, W, tauK: Math.round(PER * gen.time / card.m), grid, turns: turnsOf(card.text, gi, card.gens.length), T: card.period || 6 });
  await page.evaluate((jets) => window.orbiflow.jetsTune({ jets }), lit);
  return { gen: gi, name: gen.name, what: gen.what, tau: gen.time / card.m, ...res };
}
