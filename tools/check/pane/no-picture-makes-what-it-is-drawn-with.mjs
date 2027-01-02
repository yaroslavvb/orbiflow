import { section, errors, ok, browser, baseFor, recordError } from '../harness.mjs';

// The telemetry he asked to be looked through on Wed 23 Dec 2026 ("Look at the fn-telemetry to see problems with rendering
// speed, drops in frames, hitches, fix the most impactful problems") had the page standing for 60 to 225 ms each time a print
// was first drawn on a chart: its programs were linked in that picture and asked at once whether they had linked, and some
// pictures opened a context of their own. The class: every painter of the Pattern, come to by a change of print and by a
// change of chart, on every kind of surface, at rest and under Play. (The Jets are the fluid's, which has its own way.)
//   1. No turn of the page's thread that draws a picture links a program, asks the card whether one has linked or whether
//      it can draw into a texture, or opens a context: each of those waits until the card is through with all it was told.
//      (The Surface's stage, which is not in sight here, asks whether it can draw into a texture as a picture of the Pattern begins,
//      since Wed 30 Dec 2026, before anything of that is given to the card and once it is through with the last: src/card-line.js,
//      early. That stands for nothing. So its questions are counted where the turn has drawn already, and every other one in any
//      turn that draws: a painter of the Pattern asks just before its own first draw. Until Thu 31 Dec the stage's were too, and
//      an M5 was the one card on which its five fell into such a turn.)
//   2. The picture is drawn all the same while they are made, and with them once they are there.
//   3. A browser that cannot say when a program is done (Firefox) has them made between the pictures too.
//   4. What one press can bring is made before it, once nothing has moved for a second; and nothing while anything does, for a
//      card that meets a program for the first time holds every picture of the page while it reads it.
//   5. What is drawn ahead, where nobody sees it, is sent to the card in its own turn. A hidden canvas sends nothing until its
//      first picture, and the driver built there what the rehearsal had been to build: 125 to 145 ms on the mini's card.

/** Given to the page before its own scripts: window.__made, all that is made or waited for in a turn that draws a picture, how many such turns there were, how many programs were linked in any;
 *  and of the turns that drew no picture, how often one drew on a canvas nobody sees, and how often it ended with that unsent. */
function watch(cannotSay) {
  const M = (window.__made = { on: false, pictures: 0, list: [], linked: 0, hidden: 0, unsent: 0 }), GL = WebGL2RenderingContext.prototype, DONE = 0x91B1, done = new WeakSet(), viewport = new WeakMap();
  let turn = null;
  const now = () => {
    if (!turn) {
      const t = (turn = { picture: false, given: false, list: [], drew: new Map() });
      queueMicrotask(() => {
        turn = null;
        if (M.on && t.picture) { M.pictures++; M.list.push(...t.list); }
        if (!t.picture) for (const sent of t.drew.values()) { M.hidden++; if (!sent) M.unsent++; }
      });
    }
    return turn;
  };
  const over = (P, names, f) => { for (const n of names.split(' ')) { const was = P[n]; P[n] = function (...a) { return f.call(this, was, a, n); }; } };
  const shown = (cv) => !!cv && cv.isConnected && cv.width * cv.height > 40000;
  over(HTMLCanvasElement.prototype, 'getContext', function (was, a) { const c = was.apply(this, a); if (c && /^webgl/.test(a[0]) && !done.has(c)) { done.add(c); now().list.push('a context'); } return c; });
  over(GL, 'linkProgram', function (was, a) { M.linked++; now().list.push('a program linked'); return was.apply(this, a); });
  over(GL, 'checkFramebufferStatus', function (was, a) { if (now().given || this.canvas.id !== 'c3') now().list.push('a texture tried'); return was.apply(this, a); });
  over(GL, 'getProgramParameter getUniformLocation getAttribLocation getActiveUniform getUniformBlockIndex', function (was, a) {
    const got = was.apply(this, a);
    if (a[1] === DONE) { if (got) done.add(a[0]); } else if (a[0] && !done.has(a[0])) { done.add(a[0]); now().list.push('a program waited for'); }
    return got;
  });
  over(GL, 'viewport', function (was, a) { viewport.set(this, a[2] * a[3]); return was.apply(this, a); });
  over(GL, 'drawArrays drawElements drawArraysInstanced drawElementsInstanced', function (was, a) { now().given = true; if (shown(this.canvas) && viewport.get(this) > 1000 && !this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)) now().picture = true; if (!shown(this.canvas) || this.canvas.hidden) now().drew.set(this, false); return was.apply(this, a); });
  over(GL, 'flush finish', function (was, a) { if (now().drew.has(this)) now().drew.set(this, true); return was.apply(this, a); });
  over(CanvasRenderingContext2D.prototype, 'drawImage fill stroke putImageData', function (was, a) { if (shown(this.canvas)) now().picture = true; return was.apply(this, a); });
  if (cannotSay) over(GL, 'getExtension', function (was, a) { return /parallel_shader/.test(a[0]) ? null : was.apply(this, a); });
}

const USES = [
  // (what is up, and the press: another print, or another chart; `play`: in motion. Between them they ask for every painter there is)
  ['k=3333&print=quotient', { print: 'clocks' }], ['k=442&print=quotient&chart=riemann', { print: 'scrolls' }, 'play'], ['k=442&print=pebbles&chart=plane', { chart: 'riemann' }, 'play'],
  ['k=*432&print=quotient', { print: 'clocks' }, 'play'], ['k=*642&print=quotient', { print: 'draw' }, 'play'], ['k=*642&print=pebbles&chart=klein', { chart: 'disc' }, 'play'],
  ['k=23f&print=quotient', { print: 'scrolls' }, 'play'], ['k=2222&print=clocks&chart=plane', { chart: 'proj' }, 'play'], ['k=22i&print=quotient', { print: 'clocks' }, 'play'],
  ['k=532&print=quotient', { print: 'draw' }, 'play'], ['k=*432&print=quotient', { chart: 'peirce' }, 'play'], ['k=532&print=pebbles', { chart: 'lee' }, 'play'],
  ['k=5.&print=scrolls&chart=plane', { chart: 'riemann' }, 'play'],
];

section('no picture makes what it is drawn with: the first of each print on a chart, at rest and under Play, links no program and waits for none, tries no texture and opens no context', async () => {
  const err0 = errors.length;
  const opened = async (hash, cannotSay = false) => {
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 760 } }), page = await ctx.newPage();
    page.on('pageerror', (e) => recordError({ kind: 'pageerror', message: e.message, stack: e.stack || '' }));
    await page.addInitScript(watch, cannotSay);
    await page.goto(`${baseFor()}#${hash}&tab=pattern`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.orbiflow && window.orbiflow.state);
    await page.evaluate(() => window.orbiflow.waitShaders());
    return { ctx, page };
  };
  const first = async ([hash, to, how], cannotSay = false) => {
    const { ctx, page } = await opened(hash, cannotSay);
    if (how) await page.evaluate(() => window.orbiflow.goOn(true));
    await page.waitForTimeout(400);
    const got = await page.evaluate(async (to) => {
      const M = window.__made, f = window.orbiflow, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      M.pictures = 0; M.list = []; M.on = true;
      if (to.print) f.setPrint(to.print); else f.setChart(to.chart);
      // (until it is drawn and nothing has been made for a second)
      let calm = 0;
      for (let n = 0; n < 600 && (calm < 10 || !M.pictures); n++) { await wait(100); calm = f.shaders().active ? 0 : calm + 1; }
      const s = f.state();
      return { pictures: M.pictures, list: M.list, there: to.print ? s.print === to.print : s.chart === to.chart, busy: !calm };
    }, to);
    await ctx.close();
    const n = {};
    for (const what of got.list) n[what] = (n[what] || 0) + 1;
    return { ...got, what: `${hash.replace(/k=|print=|chart=/g, '').replace(/&/g, ' ')} to ${to.print || to.chart}${how ? ', Play' : ''}`, made: Object.entries(n).map(([k, v]) => `${k}${v > 1 ? ` (${v})` : ''}`).join(', ') };
  };
  const judge = (all, what) => {
    const bad = all.filter((r) => r.list.length), none = all.filter((r) => !r.there || !r.pictures || r.busy);
    ok(bad.length === 0, `${what}: nothing is made in a picture`, bad.length ? `${bad.length} of ${all.length}: ${bad.map((r) => `${r.what}: ${r.made}`).join('; ')}` : `(${all.length} first uses, ${all.reduce((n, r) => n + r.pictures, 0)} pictures)`);
    ok(none.length === 0, `${what}: and each is drawn, and all it needs is made in the end`, none.map((r) => `${r.what}: ${r.pictures} pictures`).join('; '));
  };
  const all = [];
  for (const use of USES) all.push(await first(use));
  judge(all, `${USES.length} first uses`);
  const blind = [];
  for (const use of USES.slice(0, 4)) blind.push(await first(use, true));
  judge(blind, 'where the browser cannot say when a program is done');
  const rests = [];
  for (const hash of ['k=3333&print=quotient', 'k=442&print=quotient&chart=riemann', 'k=*432&print=quotient']) {
    const { ctx, page } = await opened(hash);
    rests.push({ hash, ...await page.evaluate(async () => {
      const M = window.__made, f = window.orbiflow, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      f.goOn(true); await wait(1500); await f.waitShaders();
      const n0 = M.linked; await wait(3000);
      const moving = M.linked - n0;
      f.goOn(false);
      // (one thing after another, each once nothing has been drawn for a second. A machine that draws in software is still at the pictures of Play)
      for (let n = 0, calm = 0, had = M.linked; n < 600 && calm < (had === n0 + moving ? 200 : 60); n++) { await wait(100); calm = f.shaders().active || M.linked !== had ? 0 : calm + 1; had = M.linked; }
      const still = M.linked - n0 - moving, { hidden, unsent } = M;
      f.setPrint('clocks'); await wait(2000); await f.waitShaders();
      return { moving, still, hidden, unsent, press: M.linked - n0 - moving - still };
    }) });
    await ctx.close();
  }
  const said = (r) => `${r.hash.replace(/k=|print=|chart=/g, '').replace(/&/g, ' ')}: ${r.moving} programs in 3 s of Play, ${r.still} once it stood, ${r.press} after the press for the Clocks`;
  ok(rests.every((r) => r.moving === 0 && r.still > 0 && r.press === 0), 'what one press can bring is made while nothing moves, and nothing while the pattern plays: then the press has nothing made', rests.map(said).join('; '));
  ok(rests.every((r) => r.hidden > 0 && r.unsent === 0), 'and what is drawn ahead, where nobody sees it, is sent to the card in its own turn', rests.map((r) => `${said(r).split(':')[0]}: ${r.unsent} of ${r.hidden} turns kept it`).join('; '));
  ok(errors.length === err0, 'and nothing went wrong', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
