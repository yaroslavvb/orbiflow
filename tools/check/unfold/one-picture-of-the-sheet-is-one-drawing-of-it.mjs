import { section, errors, ok } from '../harness.mjs';
import { pick } from '../../lib/devices.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// His ask of Wed 23 Dec 2026, 12:40: "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches, fix the most impactful
// problems". That morning his laptop had lost 111 pictures in 11.4 s of Unfold on *642 with the Jets. For each of their pictures the sheet was drawn two or
// three times: for the print, for the eye that a hand had turned and for the step of the journey, each time with all of its geometry sent anew; the figure
// behind it, which nobody sees then, was given the print as well; and a turn was a row of sharp copies, for a new print counted as another thing.
// The class: whatever moves the sheet (a print that flows, a hand, a play, the strip), on a sheet of each kind: one picture, one drawing, and only what is new.
// (Since Thu 24 Dec 2026 the sheet is the figure itself, on the page's own stage: src/open-unfold.js. So there is no second one behind it, and what is counted is the stage's own: c3)

/** What the page's contexts are handed from now on, by the canvas and by what it is. */
const watch = (page) => page.evaluate(() => {
  const P = WebGL2RenderingContext.prototype, n = (window.__handed = {});
  const on = (name, what, when = () => true) => { const was = P[name]; P[name] = function (...a) { if (when(a)) { const k = `${this.canvas.id} ${what}`; n[k] = (n[k] || 0) + 1; } return was.apply(this, a); }; };
  const picture = (a) => a.some((x) => x instanceof HTMLCanvasElement);
  // (what a look at the picture is read into is no geometry. mesh: more than a copy's few corners, which is sent anew where a flat copy is drawn after one that comes over a mirror in small triangles, open-fine.js)
  const corners = (a) => a[0] !== P.PIXEL_PACK_BUFFER, large = (a) => corners(a) && (a[1]?.byteLength ?? 0) > 4096;
  on('texImage2D', 'print', picture); on('texSubImage2D', 'print', picture); on('bufferData', 'geometry', corners); on('bufferData', 'mesh', large); on('getBufferSubData', 'look');
});
/** n frames, with a wheel or a finger on the picture or the thumb of the strip under way: how often the stage was drawn in each, how many were exposed, and what was handed to its card; and whether a guest drew anything. */
const go = (page, n, hand = '') => page.evaluate(async ([n, hand]) => {
  const O = window.orbiflow, strip = document.getElementById('unf-range');
  // (at the pattern in a print it is the Pattern's own canvas that lies in the box, under the stage's edges, and the hand is on that)
  const work = document.getElementById('work'), el = work.dataset.torus === 'tiled' ? document.getElementById('stage2') : document.getElementById('c3'), r = el.getBoundingClientRect();
  const was0 = { ...window.__handed }, got = { figure: [], exposed: 0, tiled: work.dataset.torus === 'tiled' };
  for (let i = 0, was = O.stage.blurInfo().draws; i < n; i++) {
    await window.__step.frame(() => {
      // (a finger goes to and fro, so that something of the surface stays under it)
      if (hand === 'finger') el.dispatchEvent(new PointerEvent(i ? 'pointermove' : 'pointerdown', { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2 + 90 * Math.sin(i / 4), clientY: r.top + 0.45 * r.height + 40 * Math.sin(i / 3), pointerId: 7, pointerType: 'touch', isPrimary: true, button: i ? -1 : 0, buttons: 1 }));
      if (hand === 'wheel') document.elementFromPoint(r.left + r.width / 2, r.top + 0.45 * r.height).dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + 0.45 * r.height, deltaX: 14, deltaY: 3 }));
      if (hand === 'thumb') { strip.value = String(0.4 + 0.01 * i); strip.dispatchEvent(new Event('input', { bubbles: true })); }
    });
    const b = O.stage.blurInfo();
    got.figure.push(b.draws - was); if (b.blurActive) got.exposed++;
    was = b.draws;
  }
  const now = { ...window.__handed }, handed = (k) => (now[k] || 0) - (was0[k] || 0);
  if (hand === 'finger') await window.__step.frame(() => el.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true })));
  return { ...got, print: handed('c3 print'), geometry: handed('c3 geometry'), mesh: handed('c3 mesh'), looks: handed('c3 look'), guest: Object.keys(now).filter((k) => /^(unfc|zipc)/.test(k)).reduce((s, k) => s + handed(k), 0) };
}, [n, hand]);
const frames = (page, n) => page.evaluate((n) => window.__step.frames(n).then(() => 0), n);
const viewOf = (page) => page.evaluate(() => Array.from(window.orbiflow.model().st.view));
const unfold = (page, f, ...a) => page.evaluate(([f, a]) => { window.orbiflow.unfold[f](...a); }, [f, a]);
/** Opened on the way of Unfold (or not at all) and come to rest, on a clock of its own at the size of his laptop's window (one pixel to a CSS pixel: the counts do not go by the density). */
const opened = async (hash, at = null, { device = 'laptop', marks = 0 } = {}) => {
  const got = await steppedAt({ ...pick(device)[0], dpr: 1 }, `${hash}&tab=surface&marks=${marks}${at === null ? '' : `&unf=${at}`}`, 'tier=0');
  for (let k = 0; k < 40; k++) { await frames(got.page, 10); if (await got.page.evaluate((at) => !!window.orbiflow?.stage && (at === null || window.orbiflow.unfold.state().drawn === true), at)) break; }
  await frames(got.page, 60);
  await watch(got.page);
  return got;
};
/** The page's bars put away, or back, and n frames: how often the stage was drawn, whether it was smeared, how far the flat picture has gone, and how far it stands from where a view drawn anew has it, css px. */
const bars = (page, away, n) => page.evaluate(async ([away, n]) => {
  const O = window.orbiflow, U = O.unfold, stands = () => [[0, 0], [0.5, 0], [0, 0.5]].map((p) => U.probe(p).screen);
  const was = O.stage.blurInfo().draws, before = stands();
  O.setFull(away);
  await window.__step.frame();
  const b = O.stage.blurInfo(), drawings = b.draws - was, moments = b.blurActive ? b.moments : 0;
  await window.__step.frames(n);
  const now = stands();
  U.to(U.state().j); await window.__step.frame();
  const far = (a, b) => (a.every(Boolean) && b.every(Boolean) ? Math.max(...a.map((m, i) => Math.hypot(m[0] - b[i][0], m[1] - b[i][1]))) : 1e9);
  return { drawings, moments, went: far(now, before), off: far(now, stands()) };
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
/** How many arrays of its geometry each picture was handed, the same number for every one: what is over is the border of the sheet, once for each picture that is exposed (gl3-printed.js, sweep: by it the tips are smeared), and for the first after a hand
 *  has come one of its layout. */
const perPicture = (g) => { const n = g.figure.length, each = Math.floor(g.geometry / n), over = g.geometry - each * n; return over === 0 || (over >= g.exposed && over <= g.exposed + 1) || (g.exposed >= n - 4 && over <= 1) ? each : Infinity; };

const tellOf = (g) => `drawings a frame ${tally(g.figure)}; in ${g.figure.length} frames ${g.print} prints, ${g.geometry} arrays (${g.mesh} of them a mesh), ${g.looks} looks at the picture, ${g.exposed} exposed`;

section('one picture of Unfold\'s sheet is one drawing of it, whatever moves it: a print that flows, a hand, a play, the strip; the card is handed only what is new, and a turn is exposed under the Jets', async () => {
  const err0 = errors.length;
  // (a plate between mirrors, a sheet that is cut and passes through itself, and a globe)
  for (const sig of ['*642', '22x', '532']) {
    const { ctx, page } = await opened(`k=${sig}&print=jets`, 1);
    const still = await go(page, 40), from = await viewOf(page), turned = await go(page, 24, 'wheel');
    await frames(page, 60);
    const went = Math.hypot(...(await viewOf(page)).map((v, i) => v - from[i]));
    // (the pattern is the Pattern's own canvas, which has its print, and the stage has the edges of the tiles over it)
    ok(still.tiled && still.figure.every((v) => v === 0) && still.print === 0 && still.geometry === 0 && still.looks === 0 && still.guest === 0,
      `${sig}, the Jets at rest on the pattern: they flow on the Pattern's own canvas, and the stage, which has the edges of the tiles there, draws nothing anew and is handed nothing`, `(${tellOf(still)})`);
    // (the Pattern has the hand there: it slides, or turns the globe, and the edges on the stage go with it)
    ok(turned.figure.every((v) => v <= 1) && turned.figure.filter((v) => v === 1).length >= 22 && went > 0.2 && turned.print === 0 && turned.geometry === 0 && turned.guest === 0, `${sig}, the Jets on the pattern under two fingers: it goes with them, with one drawing of the edges for the step, and nothing else goes to the stage's card`, `(${tellOf(turned)}; the view is ${went.toFixed(2)} off where it was)`);
    await unfold(page, 'to', 0.4); await frames(page, 30);
    const thumb = await go(page, 16, 'thumb');
    ok(once(thumb.figure) && thumb.guest === 0, `${sig}, the Jets while the strip's thumb is moved: one drawing for the step and the print`, `(${tellOf(thumb)})`);
    await unfold(page, 'to', 0.3); await frames(page, 30);
    const lies = await go(page, 24);
    ok(once(lies.figure) && lies.print === 24 && lies.geometry === 0 && lies.guest === 0, `${sig}, the Jets on the sheet as it stands half open: each picture is one drawing with the new print, and no geometry goes to the card`, `(${tellOf(lies)})`);
    // (among its copies, where a hand slides what lies open. The Jets run on, a picture for each; a print that stands is drawn for none, but on the globe, whose picture has in its middle what is seen: it is laid anew
    // each third of a radian or so)
    await unfold(page, 'to', 0.7); await frames(page, 60);
    const slides = [await go(page, 24, 'wheel'), await go(page, 24, 'finger')]; await frames(page, 40);
    ok(slides.every((g) => once(g.figure) && g.print === 24 && g.mesh === 0 && g.guest === 0 && g.exposed >= 18), `${sig}, the Jets among its copies as two fingers slide them, and one: each step is one drawing with the new print, exposed, and no geometry goes to the card`, `(${slides.map(tellOf).join('; and under one finger ')})`);
    // (from near its beginning, and under the fingers first: a plate lies face to the eye from a third of the way on, and a turn moves nothing of it then. Once it lies flat a hand slides the picture, and turns nothing)
    await unfold(page, 'to', 0.1); await frames(page, 80); await unfold(page, 'play', 'pattern'); await frames(page, 3);
    const both = await go(page, 40, 'wheel'), play = await go(page, 40), going = await page.evaluate(() => window.orbiflow.unfold.state().playing);
    ok(going && once(play.figure) && once(both.figure) && play.print === 40 && perPicture(play) <= 6 && perPicture(both) <= 6 && both.exposed >= 36 && play.guest + both.guest === 0, `${sig}, the Jets in a play, and in a play under two fingers: one drawing for the step, the print and the turn, its geometry sent once; the turn is exposed`,
      `(${tellOf(play)}; and under two fingers ${tellOf(both)})`);
    await unfold(page, 'to', 0); await frames(page, 60);
    const start = await go(page, 24), spun = await go(page, 24, 'wheel');
    ok(once(start.figure) && once(spun.figure) && start.print === 24 && start.geometry + spun.geometry === 0 && start.guest + spun.guest === 0,
      `${sig}, the Jets before the first step, where the figure is shut: each picture is one drawing of it, at rest and under two fingers`,
      `(${tellOf(start)}; and under two fingers ${tellOf(spun)})`);
    await ctx.close();
  }
  for (const sig of ['*642', '442', '532']) {
    const { ctx, page } = await opened(`k=${sig}&print=pebbles`, 0.7), slides = [await go(page, 24, 'wheel'), await go(page, 24, 'finger')];
    ok(slides.every((g) => g.figure.every((v) => v <= 1) && g.figure.filter((v) => v === 1).length >= 20 && g.print <= (sig === '532' ? 4 : 0) && g.mesh === 0 && g.guest === 0 && g.exposed >= 18),
      `${sig} in the Pebbles, which stand, among its copies as two fingers slide them, and one: one drawing a step, and the print is not drawn again for it`, `(${slides.map(tellOf).join('; and under one finger ')})`);
    await ctx.close();
  }
  // (the page's bars put away, and back: another part of the canvas is open, and the sheet goes to its middle)
  for (const [sig, print, at] of [['*642', 'jets', 1], ['532', 'weave', 1], ['3333', 'weave', 0.5]]) {
    const { ctx, page } = await opened(`k=${sig}&print=${print}`, at, { device: 'laptop-frame', marks: 1 }), got = [await bars(page, true, 10), await bars(page, false, 10)];
    ok(got.every((b) => b.drawings === 1 && !b.moments && b.went > 50 && b.off < 0.5),
      `${sig} in ${print} at ${at}, the page's bars put away and back: one sharp drawing each, and the sheet stands where a view drawn anew has it`,
      `(${got.map((b) => `${b.drawings} drawings, ${b.moments} moments; ${b.went.toFixed(0)} px on and ${b.off.toFixed(1)} px off`).join(' | ')})`);
    await ctx.close();
  }
  // (and the two that the stage unrolls by ways of their own)
  for (const sig of ['o', '**']) {
    const { ctx, page } = await opened(`k=${encodeURIComponent(sig)}&print=jets`, 0.3);
    await unfold(page, 'play', 'pattern'); await frames(page, 3);
    const play = await go(page, 40, 'wheel');
    ok(once(play.figure) && play.print === 40 && play.guest === 0, `${sig}, which opens in its own drawing: a play under two fingers is one drawing of the figure for each picture, with one print`, `(${tellOf(play)})`);
    await ctx.close();
  }
  // (a still print brings no next picture that would mend a stale one: what is changed while the surface lies open has to be on the figure as it is shut)
  const wear = (page) => page.evaluate(() => { window.orbiflow.theme('light'); window.orbiflow.setPrint('scrolls'); });
  const plain = await opened('k=532&print=weave'), before = await figure(plain.page);
  await wear(plain.page); await frames(plain.page, 60);
  const seen = await figure(plain.page); await plain.ctx.close();
  const under = await opened('k=532&print=weave', 1);
  await wear(under.page); await go(under.page, 60);
  await unfold(under.page, 'close'); await frames(under.page, 90);
  const back = await figure(under.page); await under.ctx.close();
  ok(apart(before, seen) > 0.3 && apart(back, seen) < 0.01, '532: a theme and a still print changed while the surface lies open as its pattern are on the figure when it is shut', `(${(100 * apart(back, seen)).toFixed(2)} % of it another colour than where they were changed in sight; the change itself is ${(100 * apart(before, seen)).toFixed(0)} %)`);
  ok(errors.length === err0, 'no console or page error', errors.slice(err0).join(' | '));
}, 40);
