import { section, errors, ok } from '../harness.mjs';
import { pick } from '../../lib/devices.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// ---- His answer of Thu 24 Dec 2026, 22:32, "Slide it": from the flat tile of Unfold on a hand slides the picture, and brings it nearer. The tile wears a picture that is painted once, and eight times nearer a px of it lay over
// eight of the screen's. So once what lies open rests the parts of that picture that the pane shows are painted finer (src/open-picture.js, src/torus-print.js, paintParts). Blurriness is what he complains of most often.
// The class: the disc, the plane and the globe; the tile alone, its copies on their way and at rest, and the whole of the pattern; a hand that has brought it near, one that has thrown it far, none at all, one in the middle of a
// stroke, and a card that has lost what it had. What is asked of each: that an edge of the print is as narrow as the screen has it, or nearly, that it is much wider without the parts, and that nothing in the picture lies elsewhere for
// them, or is of another width. (By the pixels: the places are reckoned in test/open-picture.test.js and test/open-hand-print.test.js. Until Fri 25 Dec 2026 no check asked the card for them at all)

/** What the check has of its own on the page: how the stage was last told, and what its canvas shows. */
const prepare = (page) => page.evaluate(() => {
  const S = window.orbiflow.stage, own = S.setTorusUnfold, H = (window.__sharp = { told: null, parts: () => H.told?.parts?.length ?? 0 });
  S.setTorusUnfold = (f) => { H.told = f; return own(f); };
  // (a wheel that a check drives is a trackpad's slide else: tools/check.mjs, launchBrowser)
  window.__fnWheelAsIs = true;
  /** The middle of the pane as the canvas has it now, with the finer parts or without them. */
  H.take = (bare = false) => {
    if (bare) own({ ...H.told, parts: null, partsIn: null });
    S.dropLast?.(); S.render(performance.now());
    const { width: W, height: H0 } = S.canvas, x = Math.round(0.08 * W), y = Math.round(0.1 * H0), w = Math.round(0.6 * W), h = Math.round(0.74 * H0), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.drawImage(S.canvas, -x, -y); if (bare) own(H.told);
    return { w, h, d: g.getImageData(0, 0, w, h).data };
  };
  /** How many px an edge of the print takes from a tenth of its way to nine tenths: the median, over rows and columns, of the edges between two even colours. */
  H.edge = ({ w, h, d }) => {
    const out = [], far = (a, b) => Math.max(Math.abs(d[a] - d[b]), Math.abs(d[a + 1] - d[b + 1]), Math.abs(d[a + 2] - d[b + 2]));
    const scan = (at, n) => {
      const even = (i, way) => { for (let k = 1; k <= 6; k++) if (far(at(i), at(i + way * k)) >= 5) return false; return true; };
      for (let i = 8; i < n - 72; i++) {
        if (far(at(i), at(i + 1)) < 4 || !even(i, -1)) continue;
        let j = i + 1; while (j < i + 60 && !even(j, 1)) j++;
        const a = at(i), b = at(j), c = [0, 1, 2].reduce((m, k) => (Math.abs(d[b + k] - d[a + k]) > Math.abs(d[b + m] - d[a + m]) ? k : m), 0), D = d[b + c] - d[a + c];
        if (j < i + 60 && Math.abs(D) > 70) { const v = Array.from({ length: j - i + 1 }, (_, q) => (d[at(i + q) + c] - d[a + c]) / D), when = (s) => { const q = v.findIndex((x, k) => k + 1 < v.length && x <= s && v[k + 1] > s); return q < 0 ? NaN : q + (s - v[q]) / (v[q + 1] - v[q]); }; if (v.every((x, q) => !q || x >= v[q - 1] - 0.03)) { const e = when(0.9) - when(0.1); if (e >= 0) out.push(e); } }
        i = j;
      }
    };
    for (let y = 0; y < h; y += 14) scan((i) => 4 * (y * w + i), w); for (let x = 0; x < w; x += 14) scan((i) => 4 * (i * w + x), h);
    out.sort((a, b) => a - b); return { px: out.length ? out[out.length >> 1] : NaN, n: out.length };
  };
  /** Both blurred alike, how far the two are apart at the most: an edge that is only sharper is no other, and a line that lies elsewhere, or is of another width, is. */
  H.apart = (A, B, R = 9) => {
    const { w, h } = A, N = w * h, box = (s) => { for (let r = 0; r < 3; r++) { const t = new Float32Array(N), u = new Float32Array(N), n = 2 * R + 1; for (let y = 0; y < h; y++) { let m = 0; for (let x = -R; x <= R; x++) m += s[y * w + Math.max(0, x)]; for (let x = 0; x < w; x++) { t[y * w + x] = m / n; m += s[y * w + Math.min(w - 1, x + R + 1)] - s[y * w + Math.max(0, x - R)]; } } for (let x = 0; x < w; x++) { let m = 0; for (let y = -R; y <= R; y++) m += t[Math.max(0, y) * w + x]; for (let y = 0; y < h; y++) { u[y * w + x] = m / n; m += t[Math.min(h - 1, y + R + 1) * w + x] - t[Math.max(0, y - R) * w + x]; } } s = u; } return s; };
    let most = 0; for (let c = 0; c < 3; c++) { const s = new Float32Array(N); for (let i = 0; i < N; i++) s[i] = A.d[4 * i + c] - B.d[4 * i + c]; const b = box(s); for (let y = 30; y < h - 30; y++) for (let x = 30; x < w - 30; x++) most = Math.max(most, Math.abs(b[y * w + x])); }
    return most;
  };
  H.look = () => { const a = H.take(), b = H.take(true); return { parts: H.parts(), edge: H.edge(a), bare: H.edge(b), apart: H.apart(a, b), zoom: window.orbiflow.state().zoom }; };
});
const go = (page, n) => page.evaluate((n) => window.__step.frames(n).then(() => 0), n);
/** The place of the pane that is taken for its middle, CSS px of the window. */
const middle = (page) => page.evaluate(() => { const r = window.orbiflow.stage.canvas.getBoundingClientRect(); return [Math.round(r.left + 0.38 * r.width), Math.round(r.top + 0.45 * r.height)]; });
async function nearer(page, n) { const [x, y] = await middle(page); await page.mouse.move(x, y); for (let i = 0; i < Math.abs(n); i++) { await page.mouse.wheel(0, n > 0 ? -100 : 100); await go(page, 3); } }
async function stroke(page, dx, dy, { n = 10, up = true } = {}) { const [x, y] = await middle(page), x0 = x - dx / 2, y0 = y - dy / 2; await page.mouse.move(x0, y0); await go(page, 1); await page.mouse.down(); for (let i = 1; i <= n; i++) { await page.mouse.move(x0 + (dx * i) / n, y0 + (dy * i) / n); await go(page, 1); } if (up) await page.mouse.up(); }
/** Until the parts are there, and a moment more. */
async function rests(page) { for (let i = 0; i < 40; i++) { await go(page, 10); if (i > 6 && await page.evaluate(() => window.__sharp.parts() > 0 && !window.orbiflow.disc.moving())) break; } await page.evaluate(() => window.__step.breathe?.()); await go(page, 20); }

/** What is done before it is looked at. */
const DOES = {
  async near(page, n) { await nearer(page, n); await rests(page); },
  async thrown(page, n) { for (let i = 0; i < 2; i++) { await stroke(page, 460, 150); await go(page, 170); } await nearer(page, n); await rests(page); },
  // (the Pattern itself is brought nearer at the very end, and the thumb comes back a little: with no hand on what lies open)
  async 'back from the end'(page, n) { await page.evaluate(() => window.orbiflow.unfold.to(1)); await go(page, 40); await nearer(page, n); await go(page, 60); for (const j of [0.995, 0.985, 0.97]) { await page.evaluate((j) => window.orbiflow.unfold.to(j), j); await go(page, 3); } await rests(page); },
  // (the finger is still down, and the disc's picture has been painted anew about another place on the way: src/torus-print.js, drawnFrom)
  async 'in the middle of a stroke'(page, n) { await nearer(page, n); await rests(page); await stroke(page, -330, 60, { n: 60, up: false }); await go(page, 20); },
  async 'a card that lost it all'(page, n) {
    await nearer(page, n); await rests(page);
    await page.evaluate(() => { const x = window.orbiflow.stage.canvas.getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lost = x; x.loseContext(); }); await page.waitForTimeout(200); await go(page, 10);
    await page.evaluate(() => window.__lost.restoreContext()); for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); await go(page, 10); if (i > 5 && await page.evaluate(() => window.__sharp.parts() > 0 && !window.orbiflow.stage.awaiting())) break; } await go(page, 30);
  },
};

async function goThrough(rows) {
  const err0 = errors.length, soft = [], other = [], said = [];
  for (const [sig, hash, at, what, n, most = 4, least = 1.6] of rows) {
    const { ctx, page } = await steppedAt(pick('laptop')[0], `k=${encodeURIComponent(sig)}&${hash}&tab=surface&marks=0&unf=${at}`, 'tier=0'), says = `${sig}, ${/print=(\w+)/.exec(hash)[1]}, at ${at}, ${what}`;
    try {
      for (let k = 0; k < 30; k++) { await go(page, 10); if (await page.evaluate(() => !!window.orbiflow?.stage?.sheetSeen?.() && !window.orbiflow.state().moving)) break; }
      await prepare(page); await go(page, 60); await DOES[what](page, n);
      const { parts, edge, bare, apart, zoom } = await page.evaluate(() => window.__sharp.look()), words = `${says}, ${zoom.toFixed(1)} times nearer: an edge takes ${edge.px.toFixed(1)} px (${edge.n} of them), and ${bare.px.toFixed(1)} (${bare.n}) without its ${parts} finer parts`;
      // (of a picture so coarse that few edges are narrow enough to be measured it tells of those few: 532 in the Weave, at 0.8, where each copy is read in its own place of one picture of the whole globe, a px of it over ten of the screen's)
      said.push(words); if (!(parts > 0 && edge.n > 20 && edge.px < most && (bare.px > least * edge.px || bare.n < edge.n / 4))) soft.push(words);
      // (a line that lay under the bands instead of over them was 58 and more. The painter of the picture has some px of it a little beside, where it reads its own cell between two of that one's px: 26)
      if (!(apart < 40)) other.push(`${says}: ${apart.toFixed(0)} of 255 apart, both blurred alike`);
      await page.mouse.up();
    } finally { await ctx.close(); }
  }
  ok(soft.length === 0, 'an edge of the print is as narrow as the screen has it, or nearly, and was much wider without the finer parts', soft.length ? soft.join('; ') : `(${said.join('; ')})`);
  ok(other.length === 0, 'and nothing lies elsewhere for them, or is of another width', other.join('; '));
  ok(errors.length === err0, 'and nothing went wrong', errors.slice(err0, err0 + 3).join(' | ').slice(0, 600));
}

section('his answer of Thu 24 Dec 2026, 22:32 ("Slide it"): what a hand has brought nearer on the open tile and its copies is as sharp as the screen once it rests, on the disc, the plane and the globe', () => goThrough([
  ['3333', 'print=pebbles', 0.5, 'near', 20], ['3333', 'print=chain', 0.86, 'near', 20], ['442', 'print=pebbles', 0.75, 'near', 34], ['532', 'print=weave', 0.5, 'near', 20], ['532', 'print=weave', 0.8, 'near', 24],
  // (the line at a funnel's waist lies over the bands, there too)
  ['23f', 'print=chain', 0.86, 'near', 20],
  // (and is as wide in the parts, in the Kagome too, which another painter draws there: it went from 10 px to 4 as they came)
  ['33f', 'print=kagome', 0.7, 'near', 24],
]), 30);

section('his answer of Thu 24 Dec 2026, 22:32 ("Slide it"): what lies open stays so sharp thrown nine repeats away, back from the end of Unfold with no hand on it, in the middle of a stroke, and on a card that had lost it', () => goThrough([
  ['632', 'print=pebbles', 0.95, 'thrown', 16], ['3333', 'print=pebbles', 0.95, 'back from the end', 18], ['3333', 'print=pebbles', 0.85, 'in the middle of a stroke', 12], ['3333', 'print=pebbles', 0.5, 'a card that lost it all', 18],
]), 30);
