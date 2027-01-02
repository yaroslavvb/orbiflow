import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { steppedInit } from '../../lib/stepped-page.mjs';
import { baseFor, browser, errors } from '../harness.mjs';

// ---- Does the picture go on in every part of it, from each frame to the next? The page on a clock of its own (tools/lib/stepped-page.mjs), at rest, with a graphics card
// that says of every picture that it took so long (`ms`): a card that is late takes other ways in some places, and this one is late or in time on every machine.

/** Given to a page before its own scripts, after steppedInit: the card's timer (EXT_disjoint_timer_query_webgl2) says `ms` for each picture. */
function cardTakes(ms) {
  const P = WebGL2RenderingContext.prototype, TIME = 0x88BF, DISJOINT = 0x8FBB, was = Object.fromEntries(['getExtension', 'beginQuery', 'endQuery', 'getQueryParameter', 'getParameter'].map((k) => [k, P[k]]));
  P.getExtension = function (n) { return n === 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT: TIME, GPU_DISJOINT_EXT: DISJOINT } : was.getExtension.call(this, n); };
  P.beginQuery = function (t, q) { if (t !== TIME) was.beginQuery.call(this, t, q); };
  P.endQuery = function (t) { if (t !== TIME) was.endQuery.call(this, t); };
  P.getQueryParameter = function (q, p) { return p === this.QUERY_RESULT_AVAILABLE ? true : Math.round(1e6 * ms); };
  P.getParameter = function (p) { return p === DISJOINT ? false : was.getParameter.call(this, p); };
}

// What the card of a device calls itself, by which the page knows how much to ask of it (src/device-profile.js): the Pixel 10's begins at level 1. (The laptop's was the machine's own until Thu 31 Dec 2026. Since then a ball's window of finer ink goes by how large the two inks are on its card)
const CARDS = { laptop: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)', 'ipad-chrome': 'Apple GPU', 'pixel-9': 'Mali-G715', 'pixel-10': 'PowerVR D-Series DXT-48-1536' };
/** A page at a device's size on that clock and with that card (or another, `card`), its Jets having run for `warm` frames. */
export async function pageOn(id, hash, { ms = 5, warm = 200, card = CARDS[id] || '' } = {}) {
  const device = pickDevices(id)[0], ctx = await browser.newContext({ ...contextOf(device), serviceWorkers: 'block' });
  await ctx.addInitScript(steppedInit, { card, ipad: id.startsWith('ipad'), alike: true });
  await ctx.addInitScript(cardTakes, ms);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${baseFor({ shipped: true })}#${hash}`, { waitUntil: 'load' });
  await page.evaluate((n) => window.__step.frames(n), warm);
  return { ctx, page };
}

/**
 * How evenly the picture changes over `frames` frames, in squares of `cell` of its pixels: of each square how much its colours change from one frame to the next, and how much that differs from what they
 * change by in the frame after, as a part of the two together: near 0 where a place goes on evenly, and 1 where it stands and leaps by turns.
 *   stands   the part of all the change that is in squares that stand and leap (over a half; an eddy that comes through a square and is gone may come to that too, in one of a thousand)
 *   moves    how much a square that changes at all changes in a frame, in levels of 255;   part   how many of the squares do
 *   window   whether the page has a window of finer ink over the picture;   hot   whether it takes the card for a late one;   level   its quality (0 the full one);   pops   how many pops the page itself has counted in them, and in the
 *            `lead` frames before them
 */
export const evenPace = (page, { frames = 21, cell = 32, lead = 0 } = {}) => page.evaluate(async ({ frames, cell, lead }) => {
  const S = window.__step, o = window.orbiflow, pops = () => o.fidelity.get().pops || 0, before = pops();
  let was = null, now = null, w = 0, h = 0;
  await S.frames(lead);
  const look = async () => {
    [was, now] = [now, was];
    S.onDraw = (gl, a) => {
      S.rawDraw.apply(gl, a);
      if (gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) !== null || !gl.canvas.closest?.('#stage2')) return;
      w = gl.canvas.width; h = gl.canvas.height;
      if (now?.length !== 4 * w * h) now = new Uint8Array(4 * w * h);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, now);
    };
    await S.frame(); S.onDraw = null;
  };
  await look(); await look();
  const wide = Math.floor(w / cell), high = Math.floor(h / cell), all = [];
  for (let k = 0; k < frames; k++) {
    await look();
    const d = new Float32Array(wide * high);
    // (every second pixel, each way)
    for (let y = 0; y < high * cell; y += 2) for (let x = 0; x < wide * cell; x += 2) {
      const i = 4 * (y * w + x); d[Math.floor(y / cell) * wide + Math.floor(x / cell)] += Math.max(Math.abs(now[i] - was[i]), Math.abs(now[i + 1] - was[i + 1]), Math.abs(now[i + 2] - was[i + 2])) / ((cell * cell) / 4);
    }
    all.push(d);
  }
  let sum = 0, stands = 0, moving = 0;
  for (let c = 0; c < wide * high; c++) {
    let way = 0, turn = 0;
    for (let k = 1; k < frames; k++) { way += all[k][c] + all[k - 1][c]; turn += Math.abs(all[k][c] - all[k - 1][c]); }
    const much = way / (2 * (frames - 1));
    if (much < 0.25) continue;                                                // (a quarter of a level: a square of one colour, or the ground)
    sum += much; moving++; if (turn / way > 0.5) stands += much;
  }
  const f = o.fluid();
  return { stands: stands / sum, moves: sum / Math.max(1, moving), part: moving / (wide * high), window: !!(f.sphereZoomActive || f.hypZoomActive || f.zoomActive), hot: f.gpuHot, level: o.perf.tier().tier, pops: pops() - before };
}, { frames, cell, lead });
