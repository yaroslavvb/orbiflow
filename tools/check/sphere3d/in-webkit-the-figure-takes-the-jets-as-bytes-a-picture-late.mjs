import { section, errors, ok } from '../harness.mjs';
import { APPLE } from '../helpers/apple.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His ask of Wed 23 Dec 2026, 12:40: "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches,
// fix the most impactful problems". On his iPad the Jets on a figure cost the page 13 to 25 ms of every picture in one call, the
// copy of their canvas into the figure's texture: 2567 pictures lost in 37 minutes of one torus. In WebKit the page takes the
// picture as bytes now, with the next one (src/canvas-bytes.js; test/canvas-bytes.test.js has its rules one by one).
//
// Here the whole page goes that way, in Chromium told that it is WebKit, on a clock that the check turns. The class: each way
// that a figure gets such a picture. The torus, whose tile the fluid makes itself; a flat surface, whose cell is laid on the
// tile; a hyperbolic one; that one with the scissors on, whose picture is the whole disc, with the page's ground in its corners;
// the page's own figure; that one with Unfold's sheet, which wears the same picture; and the prints of other painters, the Ripples and the Waves. The
// torus stands at the size of his iPad, and the others at a phone's, where they are drawn in less time.
//   1. While it runs no canvas is taken, and every picture is fetched once, whatever wears it.
//   2. What the figure wears is the picture before, as the canvas itself gives it: on a texel by at most two steps of 255.
//   3. Where the print stops the figure has the last picture at once, and it ends in it, there and where the theme changes.
//   4. In Chrome nothing is fetched, and every picture is taken by the canvas at once.
const VIEWS = [
  ['o, the torus', 'k=o&print=jets', 'ipad-chrome'],
  ['2222, a flat pillow', 'k=2222&print=jets'],
  ['3333, a hyperbolic pillow', 'k=3333&print=jets'],
  ['3333 with the scissors on, on a light page', 'k=3333&print=jets&dec=1&theme=light'],
  ['∗642, the page\'s own figure', 'k=*642&print=jets'],
  ['∗642 with Unfold\'s sheet', 'k=*642&print=jets&unf=0.5'],
  ['3333, Ripples', 'k=3333&print=waves'],
  ['3333, Waves', 'k=3333&print=fields'],
];

/**
 * What the textures of the figure and of the sheet are given, given to the page before its own scripts: by which way, how often
 * bytes are fetched, and (`read`) each texture as it stands then, beside the one that the canvas itself makes of the same
 * picture. For the latter the page's own lines to its 2D canvas are kept from the last time that it went that way.
 */
function worn() {
  const GL = WebGL2RenderingContext.prototype, TWO = CanvasRenderingContext2D.prototype, W = (window.__worn = { canvas: 0, bytes: 0, fetched: 0, read: false, pairs: [] });
  const put = GL.texSubImage2D, fetch = GL.getBufferSubData, pixels = GL.readPixels, own = {}, big = 4e5;
  let lines = [], recipe = null, asked = null, due = null, layer = null;
  for (const n of ['resetTransform', 'fillRect', 'setTransform', 'translate', 'drawImage']) {
    own[n] = TWO[n];
    TWO[n] = function (...a) {
      if (n === 'resetTransform') lines = [];
      lines.push([n, a, this.fillStyle]);
      if (n === 'drawImage' && /-gl/.test(a[0].className) && lines.map((l) => l[0]).join() === Object.keys(own).join()) recipe = { size: this.canvas.width, lines };
      return own[n].apply(this, a);
    };
  }
  /** The texture bound in gl, or the one that a canvas makes, as bytes. */
  const read = (gl, w, h) => {
    const was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), f = gl.createFramebuffer(), px = new Uint8Array(4 * w * h);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
    pixels.call(gl, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was); gl.deleteFramebuffer(f);
    return { w, h, px };
  };
  let tile = null, card = null;
  const byCanvas = () => {
    let source = layer;
    if (recipe) {
      tile ||= document.createElement('canvas').getContext('2d', { alpha: false });
      if (tile.canvas.width !== recipe.size) tile.canvas.width = tile.canvas.height = recipe.size;
      for (const [n, a, ink] of recipe.lines) { tile.fillStyle = ink; own[n].apply(tile, n === 'drawImage' ? [layer, ...a.slice(1)] : a); }
      source = tile.canvas;
    }
    card ||= document.createElement('canvas').getContext('webgl2');
    const tex = card.createTexture();
    card.bindTexture(card.TEXTURE_2D, tex);
    card.texStorage2D(card.TEXTURE_2D, 1, card.RGBA8, source.width, source.height);
    put.call(card, card.TEXTURE_2D, 0, 0, 0, card.RGBA, card.UNSIGNED_BYTE, source);
    const got = read(card, source.width, source.height);
    card.deleteTexture(tex);
    return got;
  };
  /** How far two textures lie apart: the most on one channel, the share of the channels that differ by more than one step, and the share of the first that has ink. */
  const apart = (a, b) => {
    if (!a || !b || a.w !== b.w || a.h !== b.h) return { most: 255, over: 1, ink: 0 };
    let most = 0, over = 0, ink = 0;
    for (let i = 0; i < a.px.length; i += 4) {
      for (let c = 0; c < 4; c++) { const d = Math.abs(a.px[i + c] - b.px[i + c]); if (d > most) most = d; if (d > 1) over++; }
      if (Math.max(a.px[i], a.px[i + 1], a.px[i + 2]) - Math.min(a.px[i], a.px[i + 1], a.px[i + 2]) > 30) ink++;
    }
    return { most, over: over / a.px.length, ink: 4 * ink / a.px.length };
  };
  GL.readPixels = function (...a) {
    pixels.apply(this, a);
    if (typeof a[6] === 'number' && a[2] * a[3] * 4 > big) { layer = this.canvas; if (W.read) asked = byCanvas(); }
  };
  GL.getBufferSubData = function (...a) { if (a[2].byteLength > big) { W.fetched++; due = asked; } return fetch.apply(this, a); };
  GL.texSubImage2D = function (...a) {
    const from = a[a.length - 1], canvas = from instanceof HTMLCanvasElement, bytes = ArrayBuffer.isView(from) && from.byteLength > big;
    put.apply(this, a);
    if (!canvas && !bytes) return;
    if (canvas) W.canvas++; else W.bytes++;
    if (!W.read) return;
    W.last = canvas ? read(this, from.width, from.height) : read(this, a[4], a[5]);
    if (bytes && due) W.pairs.push({ before: apart(W.last, due), now: apart(W.last, asked) });      // (none for the first: it was asked for before the reading began)
  };
  /** The texture that was given last, beside the last picture of the engine's canvas. */
  W.end = () => apart(W.last, layer && byCanvas());
}

/** A run counted; and as WebKit has it, a few frames more with every texture read, and how it ends: the print paused, then the other theme. */
const RUN = 12;
async function run(hash, device, webkit) {
  const { ctx, page } = await stepped(`${hash}&tab=surface`, device, [worn, ...(webkit ? [`Object.defineProperty(Navigator.prototype, 'vendor', { get: () => ${JSON.stringify(APPLE)}, configurable: true });`] : [])]);
  try {
    return await page.evaluate(async ({ webkit, RUN }) => {
      const S = window.__step, W = window.__worn, O = window.orbiflow;
      await S.frames(10); await S.breathe();
      W.canvas = W.bytes = W.fetched = 0;
      await S.frames(RUN);
      const n = { canvas: W.canvas, bytes: W.bytes, fetched: W.fetched };
      if (!webkit) return n;
      W.read = true;
      await S.frames(4);
      const pairs = W.pairs.slice();
      O.setPrintPaused(true);
      const ends = [W.pairs.at(-1).now];
      await S.frames(10); ends.push(W.end());
      O.setTheme(O.theme() === 'dark' ? 'light' : 'dark'); await S.frames(10); ends.push(W.end());
      return { ...n, pairs, ends };
    }, { webkit, RUN });
  } finally { await ctx.close(); }
}

section('his ask of Wed 23 Dec 2026, 12:40 ("problems with rendering speed, drops in frames, hitches"): in WebKit a figure takes the Jets as bytes, one picture late, and wears the same pictures; in Chrome nothing has changed', async () => {
  const err0 = errors.length, runs = [], same = [], ends = [], chrome = [], said = [];
  const right = (d) => d.most <= 2 && d.over < 1e-4 && d.ink > 0.02, tell = (d) => `${d.most} steps, ${(100 * d.over).toFixed(2)} % over one, ink ${(100 * d.ink).toFixed(0)} %`;
  for (const [name, hash, device = 'pixel-10'] of VIEWS) {
    const W = await run(hash, device, true), C = await run(hash, device, false);
    said.push(`${name}: ${W.fetched} fetched, ${W.bytes} worn`);
    if (!(W.canvas === 0 && W.fetched === RUN && W.bytes === C.canvas)) runs.push(`${name}: ${W.canvas} by the canvas, ${W.fetched} fetched, ${W.bytes} worn, in ${RUN} frames`);
    if (!(C.bytes === 0 && C.fetched === 0 && C.canvas >= RUN)) chrome.push(`${name}: ${C.canvas} by the canvas, ${C.fetched} fetched, ${C.bytes} worn`);
    // (and it is the picture before, not this one: the Jets have gone on)
    if (!(W.pairs.length >= 3 && W.pairs.every((d) => right(d.before)) && W.pairs.some((d) => d.now.most > 8))) same.push(`${name}: ${W.pairs.length} read; ${W.pairs.map((d) => `${tell(d.before)}, from the one of its own frame ${d.now.most}`).join('; ')}`);
    if (!W.ends.every(right)) ends.push(`${name}: stopped, ${tell(W.ends[0])}; then ${tell(W.ends[1])}; in the other theme, ${tell(W.ends[2])}`);
  }
  ok(!runs.length, 'in WebKit a print that runs is never taken by its canvas, and each picture is fetched once, for the figure and for Unfold\'s sheet together', runs.length ? runs.join(' | ') : `(${said.join('; ')}, in ${RUN} frames)`);
  ok(!same.length, 'the figure wears the picture before, as the canvas itself gives it', same.join(' | '));
  ok(!ends.length, 'where the print stops it has the last picture at once, and it ends in it, there and where the theme changes', ends.join(' | '));
  ok(!chrome.length, 'in Chrome every picture is taken by its canvas, at once, and nothing is fetched', chrome.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
