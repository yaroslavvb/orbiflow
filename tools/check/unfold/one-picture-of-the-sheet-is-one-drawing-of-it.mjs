import { section, errors, ok } from '../harness.mjs';
import { pick } from '../../lib/devices.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// His ask of Wed 23 Dec 2026, 12:40: "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches, fix the most impactful
// problems". That morning his laptop had lost 111 pictures in 11.4 s of Unfold on *642 with the Jets. For each of their pictures the sheet was drawn two or
// three times: for the print, for the eye that a hand had turned and for the step of the journey, each time with all of its geometry sent anew; the figure
// behind it, which nobody sees then, was given the print as well; and a turn was a row of sharp copies, for a new print counted as another thing.
// The class: whatever moves the sheet (a print that flows, a hand, a play, the strip), on a sheet of each kind: one picture, one drawing, and only what is new.

/** What the page's contexts are handed from now on, by the canvas and by what it is. */
const watch = (page) => page.evaluate(() => {
  const P = WebGL2RenderingContext.prototype, n = (window.__handed = {});
  const on = (name, what, when = () => true) => { const was = P[name]; P[name] = function (...a) { if (when(a)) { const k = `${this.canvas.id} ${what}`; n[k] = (n[k] || 0) + 1; } return was.apply(this, a); }; };
  const picture = (a) => a.some((x) => x instanceof HTMLCanvasElement);
  on('texImage2D', 'print', picture); on('texSubImage2D', 'print', picture); on('bufferData', 'geometry'); on('getBufferSubData', 'look');
});
/** n frames, with a wheel on the picture or the thumb of the strip under way: how often the sheet and the figure were drawn in each, how many were exposed, and what was handed over. */
const go = (page, n, hand = '') => page.evaluate(async ([n, hand]) => {
  const O = window.orbiflow, el = document.getElementById('c3'), r = el.getBoundingClientRect(), strip = document.getElementById('unf-range');
  const drawn = () => [O.unfold.state().stats?.frames || 0, O.stage.blurInfo().draws], was0 = { ...window.__handed }, got = { sheet: [], figure: [], exposed: 0 };
  for (let i = 0, was = drawn(); i < n; i++) {
    await window.__step.frame(() => {
      if (hand === 'wheel') el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + 0.45 * r.height, deltaX: 14, deltaY: 3 }));
      if (hand === 'thumb') { strip.value = String(0.4 + 0.01 * i); strip.dispatchEvent(new Event('input', { bubbles: true })); }
    });
    const now = drawn(), b = O.unfold.state().blur;
    got.sheet.push(now[0] - was[0]); got.figure.push(now[1] - was[1]);
    if (b && b.blurActive) got.exposed++;
    was = now;
  }
  const handed = (k) => (window.__handed[k] || 0) - (was0[k] || 0);
  return { ...got, veiled: O.stage.veiled().on, printBehind: handed('c3 print'), print: handed('unfc print'), geometry: handed('unfc geometry'), looks: handed('unfc look') };
}, [n, hand]);
const frames = (page, n) => page.evaluate((n) => window.__step.frames(n).then(() => 0), n);
const unfold = (page, f, ...a) => page.evaluate(([f, a]) => { window.orbiflow.unfold[f](...a); }, [f, a]);
/** Opened on the way of Unfold (or not at all) and come to rest, on a clock of its own at the size of his laptop's window (one pixel to a CSS pixel: the counts do not go by the density). */
const opened = async (hash, at = null, { device = 'laptop', marks = 0 } = {}) => {
  const got = await steppedAt({ ...pick(device)[0], dpr: 1 }, `${hash}&tab=surface&marks=${marks}${at === null ? '' : `&unf=${at}`}`, 'tier=0');
  for (let k = 0; k < 40; k++) { await frames(got.page, 10); if (await got.page.evaluate((at) => !!window.orbiflow?.stage && (at === null || window.orbiflow.unfold.state().drawn === true), at)) break; }
  await frames(got.page, 60);
  await watch(got.page);
  return got;
};
/** The page's bars put away, or back, and n frames: how often the sheet was drawn, whether it was smeared, how far its marks have gone, and how far they stand from where the view drawn anew has them, css px. */
const bars = (page, away, n) => page.evaluate(async ([away, n]) => {
  const O = window.orbiflow, U = O.unfold, drawn = () => U.state().stats.frames, stands = () => U.state().marks.map((m) => [m.x, m.y]);
  const was = drawn(), before = stands();
  O.setFull(away);
  await window.__step.frame();
  const drawings = drawn() - was, moments = U.state().stats.moments;
  await window.__step.frames(n);
  const now = stands();
  U.to(U.state().j);
  const far = (a, b) => (a.length === b.length ? Math.max(...a.map((m, i) => Math.hypot(m[0] - b[i][0], m[1] - b[i][1]))) : 1e9);
  return { drawings, moments, marks: now.length, went: far(now, before), off: far(now, stands()) };
}, [away, n]);
/** The figure's own pixels, as the stage draws it now. */
const figure = (page) => page.evaluate(() => {
  window.orbiflow.stage.render(performance.now());
  const t = document.createElement('canvas'), n = 200; t.width = t.height = n;
  const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(document.getElementById('c3'), 0, 0, n, n);
  return Array.from(g.getImageData(0, 0, n, n).data);
});
/** Of the pixels where either has the figure, the part that is another colour. */
const apart = (a, b) => { let of = 0, far = 0; for (let i = 0; i < a.length; i += 4) { if (a[i + 3] < 200 && b[i + 3] < 200) continue; of++; if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) far++; } return of ? far / of : 1; };
const tally = (l) => Object.entries(l.reduce((m, v) => ({ ...m, [v]: (m[v] || 0) + 1 }), {})).map(([k, n]) => `${n} x ${k}`).join(', ');
const once = (l, n = l.length) => l.length === n && l.every((v) => v === 1);

section('one picture of Unfold\'s sheet is one drawing of it, whatever moves it: a print that flows, a hand, a play, the strip; it is handed only what is new, the figure behind it nothing, and a turn is exposed under the Jets', async () => {
  const err0 = errors.length;
  // (a plate between mirrors, a sheet that is cut and passes through itself, and a globe. byView: the arrays that another view needs: the second sheet
  //  can be seen through, and has its triangles put in order for each)
  for (const [sig, byView] of [['*642', 0], ['22x', 1], ['532', 0]]) {
    const { ctx, page } = await opened(`k=${sig}&print=jets`, 1);
    const still = await go(page, 40), turned = await go(page, 24, 'wheel');
    await frames(page, 60);
    ok(still.veiled && once(still.sheet) && still.print === 40 && still.printBehind === 0 && still.geometry === 0 && still.looks === 0,
      `${sig}, the Jets at rest on the pattern: each picture is one drawing of the sheet with the new print, and nothing else goes to the card: not the print to the figure behind it, no geometry, no look at the picture`, `(drawings a frame ${tally(still.sheet)}; in 40 frames ${still.print} prints and ${still.printBehind} behind, ${still.geometry} arrays, ${still.looks} looks)`);
    ok(once(turned.sheet) && turned.exposed >= 22 && turned.geometry === byView * 24, `${sig}, the Jets under two fingers: one drawing for the print and the turn, no geometry but the order for the view, and the turn is exposed`, `(drawings a frame ${tally(turned.sheet)}; ${turned.exposed} of 24 exposed; ${turned.geometry} arrays)`);
    await unfold(page, 'to', 0.4); await frames(page, 30);
    const thumb = await go(page, 16, 'thumb');
    ok(once(thumb.sheet), `${sig}, the Jets while the strip's thumb is moved: one drawing for the step and the print`, `(drawings a frame ${tally(thumb.sheet)})`);
    await unfold(page, 'to', 0.3); await frames(page, 30); await unfold(page, 'play', 'pattern'); await frames(page, 3);
    const play = await go(page, 40), both = await go(page, 40, 'wheel'), going = await page.evaluate(() => window.orbiflow.unfold.state().playing);
    ok(going && once(play.sheet) && once(both.sheet) && play.geometry === (3 + byView) * 40 && both.exposed >= 36, `${sig}, the Jets in a play, and in a play under two fingers: one drawing for the step, the print and the turn, its geometry sent once; the turn is exposed`,
      `(drawings a frame ${tally(play.sheet)}, and ${tally(both.sheet)}; ${play.geometry} arrays in 40 frames; ${both.exposed} of 40 exposed)`);
    // (*642 is its own tile, and has its sheet in sight from the start)
    if (sig !== '*642') {
      await unfold(page, 'to', 0); await frames(page, 60);
      const start = await go(page, 24), spun = await go(page, 24, 'wheel'), none = (l) => l.every((v) => v === 0);
      ok(once(start.figure) && once(spun.figure) && start.printBehind === 24 && none(start.sheet) && none(spun.sheet) && start.print + spun.print + start.geometry + spun.geometry === 0,
        `${sig}, the Jets before the first step, where the figure stands alone: each picture is one drawing of the figure, at rest and under two fingers, and nothing of the sheet`,
        `(drawings of the figure a frame ${tally(start.figure)}, and ${tally(spun.figure)}; of the sheet ${tally(start.sheet)}, and ${tally(spun.sheet)}; prints to the sheet ${start.print + spun.print})`);
    }
    await ctx.close();
  }
  // (the page's bars put away, and back: another part of the canvas is open, and the sheet goes to its middle)
  for (const [sig, print] of [['*642', 'jets'], ['532', 'weave']]) {
    const { ctx, page } = await opened(`k=${sig}&print=${print}`, 1, { device: 'laptop-frame', marks: 1 }), got = [await bars(page, true, 10), await bars(page, false, 10)];
    ok(got.every((b) => b.drawings === 1 && !b.moments && b.marks > 1 && b.went > 50 && b.off < 0.5),
      `${sig} in ${print}, the page's bars put away and back: one sharp drawing each, and the sheet's marks stand where a view drawn anew has them`,
      `(${got.map((b) => `${b.drawings} drawings, ${b.moments} moments; ${b.marks} marks, ${b.went.toFixed(0)} px on and ${b.off.toFixed(1)} px off`).join(' | ')})`);
    await ctx.close();
  }
  // (the surfaces that the stage unrolls itself have no sheet: there it is the figure)
  for (const sig of ['o', 'oo']) {
    const { ctx, page } = await opened(`k=${sig}&print=jets`, 0.3);
    await unfold(page, 'play', 'pattern'); await frames(page, 3);
    const play = await go(page, 40, 'wheel');
    ok(!play.veiled && once(play.figure) && play.sheet.every((v) => v === 0) && play.printBehind === 40, `${sig}, which opens in its own drawing: a play under two fingers is one drawing of the figure for each picture, with one print`, `(drawings a frame ${tally(play.figure)}; ${play.printBehind} prints in 40 frames)`);
    await ctx.close();
  }
  // (a still print brings no next picture that would mend a stale one: what is changed under the sheet has to be on the figure as it comes back)
  const wear = (page) => page.evaluate(() => { window.orbiflow.theme('light'); window.orbiflow.setPrint('scrolls'); });
  const plain = await opened('k=532&print=weave'), before = await figure(plain.page);
  await wear(plain.page); await frames(plain.page, 60);
  const seen = await figure(plain.page); await plain.ctx.close();
  const under = await opened('k=532&print=weave', 1);
  await wear(under.page); const veiled = await go(under.page, 60);
  await unfold(under.page, 'close'); await frames(under.page, 90);
  const back = await figure(under.page); await under.ctx.close();
  ok(veiled.veiled && veiled.print > 0 && veiled.printBehind === 0 && apart(before, seen) > 0.3 && apart(back, seen) < 0.01, '532: a theme and a still print changed while the sheet covers the figure are on the figure when the sheet is away', `(${(100 * apart(back, seen)).toFixed(2)} % of it another colour than where they were changed in sight; the change itself is ${(100 * apart(before, seen)).toFixed(0)} %)`);
  ok(errors.length === err0, 'no console or page error', errors.slice(err0).join(' | '));
}, 30);
