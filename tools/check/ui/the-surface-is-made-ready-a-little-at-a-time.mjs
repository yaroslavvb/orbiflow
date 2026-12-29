import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { base, browser, section, errors, ok, recordError, waitFrames } from '../harness.mjs';

// The telemetry of 12 to 23 Dec 2026, which he asked to be looked through on Wed 23 Dec ("Look at the fn-telemetry to see
// problems with rendering speed, drops in frames, hitches, fix the most impactful problems"): most openings lost pictures two
// thirds of a second in, when the Surface was made ready behind the Pattern in a single turn: eight programs begun at once, and
// the canvas given its size right behind them, which the browser's card process answers only when it has got through them. And
// a figure that was painted for the first time waited in its own draw for the program of the print, 75 to 800 ms.
// The class: whatever the Surface's context begins, and whatever it is asked, on a figure with the print of its own shape, a
// torus that wears a rule, a ball, and a disc. By count, so that a busy machine does not change the answer:
//   1. one program is begun in a turn while the Surface is made ready;
//   2. nothing is asked of the card while one is being linked, and none is taken, or drawn with, before it is linked;
//   3. no picture of the Surface is without its print, neither when all is ready nor when its tab is pressed at once; and until the
//      first one the page does not say that it is at rest;
//   4. nothing of it is begun under a hand, and all of it once the hand has let go;
//   5. the first picture under the tab is drawn in no way that the card has not drawn in before (each has a program built at its
//      first draw), and none is tried ahead while a print runs, whose own pictures would wait: not before a mouse rests on the tab (his M5 stood
//      for 0.2 s at the press, 25 Dec 2026).
// (and in how many ways it is drawn ahead. The print's program in three: as it stands, laid over what is there, and as a depth alone; the edges of a figure
// that opens in two, and the copies that wear no print in two; the stage's last picture in one; the figure's own programs in five; a torus's rule in one. Until Thu 24 Dec
// 2026 they were five, and six for a torus: every surface opens on the stage since then, and what that is drawn with is made ready with the rest. And into a frame of the shutter in six: four are the
// edges' own, and two the print's and its lines', since Sun 27 Dec: the second picture under the tab is smeared, and had them.
// And in six more since Mon 28 Dec: the shutter of an open ball in four, its blocks, a picture, the moments that it adds up and the ground under them; what stands upright over an open tile; and what tells the shutter of a ball's far half)
const VIEWS = [
  ['3333 in the Quotient', 'k=3333&print=quotient', 25],
  ['the torus o in the Quotient', 'k=o&print=quotient', 26],
  ['the ball 223 in the Quotient', 'k=223&print=quotient', 25],
  ['*642 in the Jets', 'k=*642&print=jets', 0],
];

/** Runs in the page before its own script, and keeps the account of what stands above. */
const watch = () => {
  const P = WebGL2RenderingContext.prototype, LINKED = 0x91b1, W = window.__made = { begun: 0, most: 0, waits: [], early: [], looks: [], ways: 0 };
  const open = new Map(), names = new Set();       // the programs that are being linked, by their number; the extensions that were asked for
  let inTurn = 0, seen = false;
  // each way in which it was drawn: the program, the slots that its corners come by, laid over what is there or not, with its colours or as a depth alone, onto the canvas or into a frame of the shutter
  const ways = new Set(), number = new Map(), slots = new Map([[null, new Set()]]);
  let using = null, corners = null, onto = null, laid = false, seenAll = true, anew = 0;
  const wait = (what) => { if (open.size) W.waits.push(what); };
  const early = (p, what) => { if (open.has(p)) W.early.push(`${what} of program ${open.get(p)}`); };
  /** How much of what the canvas shows is the bare figure's green, and how much of it there is. */
  const look = (cv) => {
    const t = document.createElement('canvas'), n = 96; t.width = t.height = n;
    const g = t.getContext('2d'); g.drawImage(cv, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    let all = 0, bare = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 200) continue;
      all++;
      if (d[i + 1] > 100 && d[i + 1] - d[i] > 30 && Math.abs(d[i + 1] - d[i + 2]) < 30) bare++;
    }
    return { all, bare };
  };
  const on = (name, first, then) => {
    const was = P[name];
    P[name] = function (...a) {
      const mine = this.canvas.id === 'c3';
      if (mine) first?.(this, ...a);
      const r = was.apply(this, a);
      if (mine) then?.(r, ...a);
      return r;
    };
  };
  on('linkProgram', (gl, p) => {
    open.set(p, W.begun++);
    if (!inTurn++) queueMicrotask(() => { W.most = Math.max(W.most, inTurn); inTurn = 0; });
  });
  on('getProgramParameter', (gl, p, name) => {
    if (name === LINKED) return;
    if (open.has(p)) early(p, name === gl.LINK_STATUS ? 'the link' : 'the uniforms');
    else wait('another program');
  }, (r, p, name) => { if (name === LINKED && r) open.delete(p); });
  on('getExtension', (gl, name) => { if (!names.has(name)) { names.add(name); wait(name); } });
  for (const name of ['getParameter', 'checkFramebufferStatus', 'getError', 'getShaderParameter', 'getShaderInfoLog', 'getProgramInfoLog', 'getSupportedExtensions']) on(name, () => wait(name));
  on('useProgram', (gl, p) => { early(p, 'a draw'); if (p && !number.has(p)) number.set(p, number.size); using = p; });
  on('bindVertexArray', (gl, v) => { corners = v; if (!slots.has(v)) slots.set(v, new Set()); });
  on('enableVertexAttribArray', (gl, i) => slots.get(corners).add(i));
  on('disableVertexAttribArray', (gl, i) => slots.get(corners).delete(i));
  on('bindFramebuffer', (gl, target, f) => { if (target !== gl.READ_FRAMEBUFFER) onto = f; });
  on('enable', (gl, what) => { if (what === gl.BLEND) laid = true; });
  on('disable', (gl, what) => { if (what === gl.BLEND) laid = false; });
  on('colorMask', (gl, ...m) => { seenAll = m.some(Boolean); });
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    on(name, (gl) => {
      const way = `${number.get(using)}: ${[...slots.get(corners)].sort()}${laid ? ', laid over' : ''}${seenAll ? '' : ', a depth alone'}${onto ? ', into a frame' : ''}`;
      if (!ways.has(way)) { ways.add(way); anew++; W.ways++; }
      if (seen) return;
      seen = true;
      queueMicrotask(() => { seen = false; if (W.looks.length < 40) W.looks.push({ ...look(gl.canvas), anew }); anew = 0; });
    });
  }
  for (const side of ['width', 'height']) {
    const was = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side);
    Object.defineProperty(HTMLCanvasElement.prototype, side, { ...was, set(v) { if (this.id === 'c3') wait(`the canvas's ${side}`); was.set.call(this, v); } });
  }
  W.open = () => open.size;
};

/**
 * The page, watched from its first line, on the laptop. It has seen on an earlier visit that this card links programs side by side (src/card-programs.js): here the system may have them all from the runs
 * before, and then they are through too quickly to show it.
 */
async function openWatched(hash) {
  const ctx = await browser.newContext(contextOf(pickDevices('laptop')[0]));
  await ctx.addInitScript(() => localStorage.setItem('orbiflow.card', JSON.stringify({ browser: navigator.userAgent, met: ['beside'] })));
  await ctx.addInitScript(watch);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => recordError({ kind: 'pageerror', message: e.message, stack: e.stack || '' }));
  await page.goto(`${base}#${hash}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.orbiflow && window.orbiflow.state);
  await waitFrames(page, 2);
  return { ctx, page };
}
const account = (page) => page.evaluate(() => { const { begun, most, waits, early, looks } = window.__made; return { begun, most, waits, early, looks }; });
/** Until nothing more has been begun, found linked or drawn with for a second and a half, and it has been drawn with in so many ways. */
const made = (page, ways = 0) => page.waitForFunction((ways) => {
  const W = window.__made, now = performance.now(), is = `${W.begun} ${W.open()} ${W.ways}`;
  if (W.begun < 8 || W.ways < ways || is !== W.was) { W.was = is; W.at = now; }
  return now - W.at > 1500;
}, ways, { timeout: 60000 });
/** Until the figure is seen, and half a second more: at rest it is drawn once or twice. */
const drawn = async (page) => { await page.waitForFunction(() => window.__made.looks.some((l) => l.all > 200), null, { timeout: 30000 }); await page.waitForTimeout(500); };
const few = (list) => `${list.length}${list.length ? ': ' + [...new Set(list)].slice(0, 6).join(', ') : ''}`;
/** Is there a picture of the figure, and is none of them bare? (Of 3333's Quotient four tenths are as green as the bare figure, which is it all over.) */
const dressed = (looks) => { const figure = looks.filter((l) => l.all > 200); return figure.length > 0 && figure.every((l) => l.bare < 0.6 * l.all); };
const looksOf = (looks) => looks.filter((l) => l.all > 200).slice(0, 5).map((l) => `${Math.round((100 * l.bare) / l.all)} %`).join(', ');

section('the Surface is made ready a little at a time: nothing is asked of the card while a program is being linked, and none is taken or drawn with before it is', async () => {
  const err0 = errors.length;
  {
    const { ctx, page } = await openWatched('k=3333&print=plain&tab=surface');
    try {
      await drawn(page);
      const { looks } = await account(page), figure = looks.filter((l) => l.all > 200);
      ok(figure.length > 0 && figure.every((l) => l.bare > 0.75 * l.all), 'a bare figure is seen to be one: 3333 with no print', `(bare: ${looksOf(looks)})`);
    } finally { await ctx.close(); }
  }
  let all = 0;
  for (const [name, hash, ways] of VIEWS) {
    // -- the Pattern alone in sight, until all of it is there; then its tab
    {
      const { ctx, page } = await openWatched(hash);
      try {
        await made(page, ways).catch(() => {});
        const ready = await account(page);
        all ||= ready.begun;
        ok(ready.most === 1, `${name}: one program is begun in a turn`, `(${ready.begun} in all, at most ${ready.most} in a turn)`);
        ok(!ready.waits.length && !ready.early.length, `${name}: nothing is asked while one of them is being linked, and none is taken before it is`, `(asked ${few(ready.waits)}; too early ${few(ready.early)})`);
        await page.click('#tab-surface');
        await drawn(page);
        const up = await account(page), ahead = ready.looks.map((l) => l.anew), first = up.looks[ready.looks.length].anew;
        if (!ways) ok(!ahead.length, `${name}: while the print runs no draw is tried ahead`, `(${ahead.length})`);
        else ok(ahead.filter(Boolean).length === ways && ahead.every((n) => n <= 1) && first === 0, `${name}: at rest each way of drawing it is tried ahead, one in a turn, and the first picture has no new one`, `(${ahead.join(' ') || 'none'}, then ${first})`);
        ok(up.begun === ready.begun && !up.early.length && dressed(up.looks), `${name}: the tab finds them made, and its pictures wear the print from the first`, `(${up.begun - ready.begun} more begun; too early ${few(up.early)}; bare: ${looksOf(up.looks)})`);
      } finally { await ctx.close(); }
    }
    // -- a mouse rests on the tab while the print runs
    if (!ways) {
      const { ctx, page } = await openWatched(hash);
      try {
        await made(page).catch(() => {});
        await page.hover('#tab-surface');
        await page.waitForFunction(() => window.__made.looks.length > 4, null, { timeout: 30000 }).catch(() => {});
        const ahead = (await account(page)).looks.map((l) => l.anew);
        await page.click('#tab-surface');
        await drawn(page);
        const up = await account(page), pressed = up.looks.slice(ahead.length), first = pressed.find((l) => l.all > 200);
        ok(ahead.length > 4 && ahead.every((n) => n === 1) && first?.anew === 0, `${name}: with a mouse at rest on the tab they are tried, one in a turn, and the first picture has no new one`, `(${ahead.join(' ') || 'none'}, then ${first?.anew})`);
      } finally { await ctx.close(); }
    }
    // -- its tab pressed at once
    {
      const { ctx, page } = await openWatched(hash);
      try {
        await page.evaluate(() => {
          const W = window.__made; W.saidRest = 0;
          const frame = () => { const s = window.orbiflow.state(); if (W.looks.some((l) => l.all > 200)) return; if (s.main === 'surface' && !s.settling) W.saidRest++; requestAnimationFrame(frame); };
          frame();
        });
        await page.click('#tab-surface');
        await drawn(page);
        const up = await account(page);
        ok(!up.early.length && dressed(up.looks), `${name}: pressed at once, it is drawn when its programs are linked, with the print from the first picture`, `(too early ${few(up.early)}; bare: ${looksOf(up.looks)})`);
        const said = await page.evaluate(() => window.__made.saidRest);
        ok(said === 0, `${name}: and until then the page says that it is still settling`, `(at rest, it said, in ${said} frames)`);
      } finally { await ctx.close(); }
    }
  }
  // -- two fingers on the Pattern from the first moment, back and forth for three seconds
  {
    const { ctx, page } = await openWatched(VIEWS[0][1]);
    try {
      const box = await page.locator('#c2').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const stroke = async (i) => { await page.mouse.wheel(i % 2 ? 8 : -8, 0); await page.waitForTimeout(60); };
      await stroke(0);
      const { begun } = await account(page), t0 = Date.now();
      for (let i = 1; Date.now() - t0 < 3000; i++) await stroke(i);
      const under = (await account(page)).begun - begun;
      await made(page).catch(() => {});
      const after = (await account(page)).begun;
      // (all of them: as many as with no hand. They were eight until Thu 24 Dec 2026)
      ok(under === 0 && after === all && all >= 8, 'under a hand none is begun, and all of them once it has let go', `(${under} under it, ${after} in the end, and ${all} where no hand was)`);
    } finally { await ctx.close(); }
  }
  ok(errors.length === err0, 'and the page reports no error', errors.slice(err0).join(' ').slice(0, 300));
}, 24);
