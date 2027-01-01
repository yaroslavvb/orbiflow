import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { base, browser, section, errors, ok, recordError, waitFrames } from '../harness.mjs';

// Found while his iPad's telemetry of Wed 23 Dec 2026, 17:28 (39992) was looked into, as he asked that day: on the Surface of 3333 he
// chose the Quotient after the Jets, and turned it. (What stood for 1.2 s there was another thing, the Pattern's own painter, which is
// made ready then: torus-print.js, warmLater.) The program that paints a figure read three slots for each corner of the Jets' figure,
// and four for the Quotient's. To the graphics driver that is another program, and it is built at its first draw: once for the canvas,
// as the print is chosen, and once for the shutter's frames, in the first turn. The whole sheet at the end of Unfold, which reads
// none, was a third. Each takes about a picture's time on a card that has not seen the program.
// The class: all that this program draws, on a hyperbolic surface and on a flat one: the figure in the Jets, turned; in the Quotient,
// turned; and Unfold, with the copies that come out round the open tile, to the whole sheet. By count, and not by time: the ways
// that it has drawn in once the Jets' figure has been turned, and at the end. A way is the slots it reads, what it draws into, and
// whether it is laid over what is there, or as a depth alone.
// (Since Thu 24 Dec 2026 every surface opens on the stage, and Unfold has two ways that no closed figure has: the last copies come up over what is there, and the depth of what comes as one thing is laid
// first. The page draws in them ahead, in its first rest of half a second: gl3-printed.js, draw.first. So the press comes when it has had that rest, and what is counted are the ways that a picture was the
// first to be drawn in)
// (ways: all that it has drawn in; drew: those that a picture was drawn in; met: those that a picture was the first to be drawn in)
const watch = () => {
  const P = WebGL2RenderingContext.prototype, W = window.__laid = { ways: [], drew: [], met: [], draws: 0, sheets: 0 };
  const source = new WeakSet(), prints = new WeakSet(), slots = new Map([[null, new Set()]]);
  let using = null, corners = null, onto = null, over = false, seen = true;
  const on = (name, first) => { const was = P[name]; P[name] = function (...a) { if (this.canvas.id === 'c3') first(this, ...a); return was.apply(this, a); }; };
  on('shaderSource', (gl, s, src) => { if (/uniform bool uSheet, uCopies\b[^;]*;[^]*vec4 printTile/.test(src)) source.add(s); });
  on('attachShader', (gl, p, s) => { if (source.has(s)) prints.add(p); });
  on('useProgram', (gl, p) => { using = p; });
  on('bindVertexArray', (gl, v) => { corners = v; if (!slots.has(v)) slots.set(v, new Set()); });
  on('enableVertexAttribArray', (gl, i) => slots.get(corners).add(i));
  on('disableVertexAttribArray', (gl, i) => slots.get(corners).delete(i));
  on('bindFramebuffer', (gl, target, f) => { if (target !== gl.READ_FRAMEBUFFER) onto = f; });
  on('enable', (gl, what) => { if (what === gl.BLEND) over = true; });
  on('disable', (gl, what) => { if (what === gl.BLEND) over = false; });
  on('colorMask', (gl, ...m) => { seen = m.some(Boolean); });
  const drawn = (gl, mode, ahead) => {
    if (!prints.has(using)) return;
    const way = `slots ${[...slots.get(corners)].sort().join('') || 'none'} into ${onto ? 'the shutter' : 'the canvas'}${over ? ', laid over' : ''}${seen ? '' : ', a depth alone'}`;
    if (!W.ways.includes(way)) { W.ways.push(way); if (!ahead) W.met.push(way); }
    if (!ahead && !W.drew.includes(way)) W.drew.push(way);
    if (!ahead) W.draws++;
    W.sheets += +(mode === gl.TRIANGLE_STRIP);                    // (the whole sheet is the one strip there is)
  };
  // (what is drawn ahead is three corners in one place)
  on('drawElements', (gl, mode) => drawn(gl, mode, false)); on('drawArrays', (gl, mode, from, count) => drawn(gl, mode, mode === gl.TRIANGLES && count === 3));
};

section('his ask of Wed 23 Dec 2026, 12:40 (hitches): a print chosen on the Surface, its first turn and Unfold find the program that paints the figure built', async () => {
  const err0 = errors.length, device = pickDevices('laptop')[0];
  for (const key of ['3333', '2222']) {
    const ctx = await browser.newContext({ ...contextOf(device), serviceWorkers: 'block' }), page = await ctx.newPage();
    page.on('pageerror', (e) => recordError(`${key}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' || /INVALID_|WebGL: too many/.test(m.text())) recordError(`${key}: ${m.text()}`); });
    try {
      await page.addInitScript(watch);
      await page.goto(`${base}#k=${encodeURIComponent(key)}&print=jets&tab=surface`, { waitUntil: 'load' });
      /** Until it has drawn so many times more, and the page has shown it. */
      const drawn = async (n = 3) => { const at = await page.evaluate(() => window.__laid.draws); await page.waitForFunction((to) => window.__laid.draws >= to, at + n, { timeout: 60000 }); await waitFrames(page, 2); };
      // (slowly, and then fast. Since Sun 27 Dec 2026 a turn of up to some 24 px a picture is drawn onto the canvas itself and smeared from there, and only a faster one into the shutter's own frames (gl3.js, BENT). A card that is late has those for a slow one too, one in time has not)
      const turned = async () => {
        const b = await page.locator('#c3').boundingBox(), x = b.x + b.width / 2 - 200, y = b.y + b.height / 2, at = [];
        for (let i = 1; i <= 12; i++) at.push([10 * i, 3 * i]);
        for (let i = 1; i <= 6; i++) at.push([120 + 50 * i, 36 - 6 * i]);
        await page.mouse.move(x, y); await page.mouse.down();
        for (const [u, v] of at) { await page.mouse.move(x + u, y + v); await waitFrames(page, 1); }
        await page.mouse.up(); await drawn(1);
      };
      const met = () => page.evaluate(() => window.__laid.met), drew = () => page.evaluate(() => window.__laid.drew);
      // (the figure stands for a moment, and then one frame of it goes through the shutter: gl3.js, warming)
      await page.waitForFunction(() => window.__laid.ways.some((w) => /shutter/.test(w)), null, { timeout: 90000 }).catch(() => {});
      await turned();
      const jets = await met(), both = await drew();
      await page.evaluate(() => window.orbiflow.setPrint('quotient')); await drawn(1);
      await turned();
      const quotient = await met();
      // (the page's rest: till it has drawn ahead in both of the ways that Unfold has for itself)
      await page.waitForFunction(() => ['laid over', 'a depth alone'].every((x) => window.__laid.ways.some((w) => w.endsWith(x))), null, { timeout: 30000 }).catch(() => {});
      const ahead = await page.evaluate(() => window.__laid.ways.length - window.__laid.met.length);
      await page.click('#unf-open');
      const whole = await page.waitForFunction(() => window.__laid.sheets > 0, null, { timeout: 90000 }).then(() => true, () => false);
      await waitFrames(page, 4);
      const end = await met(), more = (now, before) => { const l = now.filter((w) => !before.includes(w)); return `${l.length}${l.length ? ': ' + l.join('; ') : ''}`; };
      // (whether a picture was the first in the shutter's frames or not. Since Sun 27 Dec 2026 the page draws there ahead, where it has the time before the first turn, gl3.js, firstDraw: both Apple cards have it, and until Thu 31 Dec they failed this for what is as it should be)
      ok(both.length === 2, `${key}: the Jets' figure, turned, is drawn onto the canvas and into the shutter's frames`, `(${both.join('; ')}${jets.length < both.length ? '; the page had drawn in one of them ahead' : ''})`);
      ok(quotient.length === jets.length, `${key}: the Quotient, chosen there and turned, is drawn in no way that is new`, `(new ${more(quotient, jets)})`);
      ok(whole && end.length === quotient.length, `${key}: nor is Unfold, to the whole sheet`, `(new ${more(end, quotient)}; ${ahead} drawn in ahead, at rest; the whole sheet ${whole ? 'drawn' : 'not drawn'})`);
    } finally { await ctx.close(); }
  }
  ok(errors.length === err0, 'and the page and its cards say no error', `(${errors.slice(err0).join(' | ') || 'none'})`);
});
