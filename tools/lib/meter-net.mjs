// meter-net.mjs: the page's own meters read over the net's list of views: what tools/meter-net.mjs puts into the page, how it goes through a view, and what it makes of what the meters say.
//
// A meter that tells of what is not there costs as much trust as one that is silent. On the evening of Sat 26 Dec 2026 the top line told him 53 pops, and 39 of them were none: a closed figure in the Clocks that stood
// still. Fourteen commits of that week mended a wrong word of the meter one by one, each after he had seen it. The canaries (tools/lib/canary-cells.mjs) know six views, and none of a closed figure left alone. So the
// meters are read over the list of the net of sharp layers (gridOf, sharp-layers.mjs), which is made of the page's own lists, and over some views that are small, aside or far in, where they had gone wrong before.
//
// A view is left alone for some seconds with its print running, and then a hand rubs it to and fro in one of its motions. Nothing is wrong with the picture then, and every count has to be nought. Then four faults are put
// in, each in that same motion, and each has to be told: a picture that stays on the screen, a shutter that stays shut, a picture that is not drawn, and a pane in which nothing is drawn for half a second. Where the meter
// has no eye (Zip it up, the sheet of paper) the last two cannot be told, and that is said as such and not as none.
import { isPictureAlert } from '../../src/skip-log-history.js';
import { ownScreen } from '../check/helpers/own-screen.mjs';
import { paneReadyScript } from './pane-ready.mjs';
import { gridOf, netPage, partOf } from './sharp-layers.mjs';

/** Small, aside, far in, or cut on the way: his own ball of Sat 26 Dec among them, and the closed figure in the Clocks. (n: name, the address, its motions as in the grid) */
const ASIDE = [
  ['his ball', 'k=2222&e=01.32_2_0_0&chart=riemann&print=jets&v=-1.1852046_8.9404433_0&ball=-0.7404002_-0.6111316_0.2787698_0.0247607&z=0.403&pan=0.998788_-0.0492192', 'zoom'],
  ['his figure in the Clocks', 'k=2222&e=01.32_2_0_0&print=clocks&marks=0&eye=-2.269_-0.078_1_-0.806&tab=surface', 'turn'],
  ['a drawing on a figure', 'k=o2&print=draw&tab=surface', 'turn'],
  ['Klein aside', 'k=3333&chart=klein&print=chain&pan=0.6_-0.5', 'scroll'],
  ['a small globe above', 'k=*532&chart=globe&print=jets&z=0.6&pan=0_1', 'play'],
  ['a small Lambert at the left', 'k=532&chart=lambert&print=pebbles&z=0.5&pan=-1_0', 'place'],
  ['a small rosette in a corner', 'k=5.&chart=riemann&print=jets&z=0.6&pan=0.7_0.7', 'turn'],
  ['a small ring at the right', 'k=ii&chart=ring&print=jets&z=0.5&pan=0.8_0', 'scroll'],
  ['a small log view below', 'k=2224&chart=log&print=jets&z=0.6&pan=-0.7_-0.5', 'zoom'],
  ['near the rim of the disc', 'k=*642&chart=disc&print=jets&z=3&pan=2.4_1.2', 'scroll'],
  ['three times in on Riemann\'s sphere', 'k=2222&chart=riemann&print=pebbles&z=3&pan=-2_2', 'place'],
  ['twelve times in at the rim', 'k=2224&chart=disc&print=jets&z=12&pan=11.6_0.5', 'zoom'],
  ['far in', 'k=2223&chart=disc&print=chain&z=28', 'scroll'],
  ['one strand fills the pane', 'k=3333&chart=disc&print=weave&z=40', 'scroll'],
];

/** The views, { name, hash, act, motions }: the net's, each with one of its motions first (they take turns, so that every stage meets every hand), and those above. */
export function meterViews(lists) {
  const net = gridOf(lists).map((v, i) => ({ ...v, motions: v.motions.map((_, k) => v.motions[(i + k) % v.motions.length]) }));
  return [...net, ...ASIDE.map(([name, hash, motion]) => ({ name: `aside/${name}`, hash: `${hash}&dec=0`, act: '', motions: [motion, 'scroll'] }))];
}

/** A night's order of them: one night in five begins at each fifth, which has some of every kind, and goes on with the next; and in a later round at another place of it, for a night may end before its fifth is through. */
export function nightOrder(views, night, n = 5) {
  const day = Math.floor(Date.parse(`${night}T12:00:00Z`) / 86400000), turned = (l, by) => [...l.slice(by % l.length), ...l.slice(0, by % l.length)], round = Math.floor(day / n);
  return Array.from({ length: n }, (_, k) => turned(partOf(views, `${(day + k) % n + 1}/${n}`), 23 * round)).flat();
}

// ---------------------------------------------------------------------------------------------- in the page

/**
 * Given to a page before its own scripts, after the screen of the tool's own (check/helpers/own-screen.mjs), whose clock stands until it is asked for a picture. The net's hands (netPage) go by its window.__step. It has no name from outside.
 */
export function meterPage() {
  const S = window.__screen, P = 1000 / 60, M = (window.__meters = {}), page = () => window.orbiflow, STAYS = 3, MISSING = [1, 15, 29, 43];
  let held = 0, drawn = 0, idle = 0;
  // (with some of the machine's own time after a picture, as on a screen: the meter's looks come back from the card and from a worker some ms after it)
  const frame = async (hand = null) => {
    const more = held; held = 0;
    if (await S.refresh((1 + more) * P, { hand })) { drawn++; idle = 0; } else idle++;
    if (idle % 3 === 0) await S.breathe(4);
  };
  const rest = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  window.__step = { frame, frames: rest };

  // ---- a picture that is not drawn: while `empty`, a pass that has the pane's form empties what it was to fill, the canvas or a texture before it (the meter looks at the one with some painters, at the other with the rest), and a
  // 2D canvas of the pane takes no paint. What a print keeps from one picture to the next is square, and stays. (From the start, for the page keeps some of these functions as it finds them)
  let empty = false;
  const inPane = (c) => c.isConnected && c.width > 300 && document.getElementById('slot-main').contains(c), over = (proto, names, f) => { for (const m of names) { const was = proto[m]; proto[m] = function (...a) { return empty && f(this, m, a) ? undefined : was.apply(this, a); }; } };
  over(WebGL2RenderingContext.prototype, ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'blitFramebuffer'], (gl, m, a) => {
    const c = gl.canvas, [, , w, h] = m === 'blitFramebuffer' ? [0, 0, a[6] - a[4], a[7] - a[5]] : gl.getParameter(gl.VIEWPORT);
    if (!inPane(c) || w < 300 || Math.abs((w * c.height) / (h * c.width) - 1) > 0.02) return false;
    const cut = gl.isEnabled(gl.SCISSOR_TEST), was = gl.getParameter(gl.COLOR_CLEAR_VALUE);
    gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.clearColor(...was); if (cut) gl.enable(gl.SCISSOR_TEST);
    return true;
  });
  over(CanvasRenderingContext2D.prototype, ['fill', 'stroke', 'drawImage', 'putImageData'], (g) => inPane(g.canvas));

  // ---- what the meters say
  let was = { skips: 0, looks: 0 };
  /** What they have counted since they were asked last, once the looks at the last pictures are back and judged with those after them. */
  async function told() {
    await rest(36);
    const o = page(), f = o.fidelity.get(), skips = o.sync.get().skips, looks = f.readbacks, got = {
      skips: skips - was.skips, pops: f.events.map((e) => `${e.channel || e.kind} ${(e.score / (e.thresh || 1)).toFixed(1)}`), popped: f.pops, ghosts: f.ghost.ghostFrames, moved: f.ghost.movingFrames, step: Math.round(f.ghost.stepPx),
      alarms: f.anomalies.map((a) => a.kind), numbers: Object.fromEntries(f.anomalies.map((a) => [a.kind, a])), looks: looks - was.looks + f.blankProbes, drawn,
    };
    was = { skips, looks }; drawn = 0; o.fidelity.reset();
    return got;
  }

  // ---- the hand: to and fro, as one rubs, slow where it turns back. (Always so many whole ways that it ends where it began: a tile that lies open is soon out of sight)
  const WAY = 36, far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))), part = (i) => { const s = Math.sin((2 * Math.PI * (i + 1)) / WAY); return Math.abs(s) < 1e-9 ? 0 : s; };
  /** n pictures of a motion, and what is done at some of them ({ <picture>: () => … }). How far the pane went from where it stood, in its own numbers (netPage's pose); Play goes by itself. */
  async function moves(motion, n, at = {}) {
    const N = window.__net; let first = null, most = 0;
    for (let i = 0; i < n; i++) { at[i]?.(); const pose = await N.go(motion, motion === 'play' ? 0 : part(i)); first ??= pose; most = Math.max(most, far(pose, first)); }
    return most;
  }
  const stops = async (motion) => { if (motion === 'play') page().goOn(false); await window.__net.lift(); };

  /** The page up at its address, all its programs made, and what the view asks for beside its address done. What it shows. */
  M.ready = async (act) => {
    for (let i = 0; i < 900 && !page()?.state?.().sig; i++) await frame();
    await S.made(P); await window.__net.act(act); if (act) await S.made(P);
    page().fidelity.reset(); await told();
    const s = page().state();
    return { sig: s.sig, print: s.print, chart: s.chart, main: s.main, open: page().zip.state().open ? 'zip' : page().unfold.state().open ? 'unfold' : '', build: String(window.__ORBIFLOW_BUILD__ || ''), lacks: window.__paneLacks() };
  };
  /** Left alone for so many pictures. */
  M.alone = async (n) => { await rest(n); return told(); };
  /** The motion with nothing wrong in it, and let go. `went`: how far the pane went by it; none: the view takes no such motion. */
  M.clean = async (motion) => {
    if (motion === 'play') { window.__net.play(16); await rest(40); }
    const went = await moves(motion, 3 * WAY); await stops(motion); await rest(30);
    return { went, ...(await told()) };
  };
  /** The four faults, each in the same motion, with what the meters say of them. */
  M.spoilt = async (motion) => {
    const out = {}, { shutter } = page().motion.get();
    if (motion === 'play') { window.__net.play(16); await rest(40); await told(); }
    // (two of them at once, for each has a count of its own: the shutter shut, and a picture that stays so many refreshes longer than its time)
    page().motion.set({ shutter: 0 }); await moves(motion, WAY, { 27: () => { held = STAYS; } }); page().motion.set({ shutter }); out.shut = { asked: STAYS, ...(await told()) };
    // (four pictures, each alone. Play and the figure in space are looked at in runs, three pictures in every eleven (meter-probes.js, RUN and RUN_MS): wherever these begin, one of the four is in one)
    await moves(motion, 2 * WAY, Object.fromEntries(MISSING.flatMap((i) => [[i, () => { empty = true; }], [i + 1, () => { empty = false; }]]))); out.missing = await told();
    await moves(motion, WAY, { 3: () => { empty = true; }, 33: () => { empty = false; } }); out.empty = await told();
    await stops(motion);
    return out;
  };
  M.errors = () => S.errs.splice(0);
}

/**
 * A view gone through on a page of its own: { is, motion, alone, clean, spoilt, found, unseen, errors }, or { is, note } where there is nothing to judge (`stands`: the page has no such print here, or the view takes none of
 * its motions).   browser, url: an open Chromium, and where the built page is served;   context: what a Playwright context is given;   rest: the seconds it is left alone;   faults: put them in
 */
export async function goThrough(browser, url, view, { context, rest = 5, faults = true }) {
  const ctx = await browser.newContext(context), errors = [];
  try {
    for (const script of [ownScreen, meterPage, { content: paneReadyScript }]) await ctx.addInitScript(script);
    const page = await ctx.newPage(), ask = (what, arg) => page.evaluate(([what, arg]) => window.__meters[what](arg), [what, arg]);
    page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
    await page.goto(`${url}#${view.hash}`, { waitUntil: 'load' });
    await page.evaluate(netPage, { px: 40 });
    const is = await ask('ready', view.act), asked = new URLSearchParams(view.hash).get('print');
    if (is.lacks.length) return { is, note: `no picture: it still waits for ${is.lacks.join(' and ')}` };
    if (asked && is.print !== asked) return { is, note: `shows the ${is.print} in place of the ${asked}`, stands: true };
    const alone = await ask('alone', Math.round(60 * rest));
    let motion = '', clean = null;
    for (motion of view.motions) { clean = await ask('clean', motion); if (clean.went > 1e-6) break; }
    if (!(clean.went > 1e-6)) return { is, alone, note: `takes none of ${view.motions.join(', ')}`, stands: true };
    const spoilt = faults ? await ask('spoilt', motion) : null;
    return { is, motion, alone, clean, spoilt, ...judgeView({ alone, clean, spoilt, motion }), errors: [...errors, ...(await ask('errors'))].slice(0, 3) };
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------------------------------------- what is made of it

const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`, counted = (list) => [...new Set(list)].map((x) => { const n = list.filter((y) => y === x).length; return n > 1 ? `${x} ×${n}` : x; }).join(', ');
/** What the meters told of a stretch with nothing wrong in it, in words. */
export function falseWords(t) {
  const alarms = t.alarms.filter((kind) => isPictureAlert({ kind }) && !/ghosting$/.test(kind));
  return [t.skips && many(t.skips, 'skip'), t.popped && `${many(t.popped, 'pop')} (${counted(t.pops.map((p) => p.replace(/ [\d.]+$/, '')))})`, t.ghosts && many(t.ghosts, 'ghost'), alarms.length && counted(alarms)].filter(Boolean).join('; ');
}

/**
 * A view gone through, judged: [{ at, what }]. `r`: { alone, clean, spoilt } as the page gave them. Nothing: the meters are right there. `unseen` (of the answer): the meter did not look at the pane, so what only a look can tell is not asked.
 */
export function judgeView({ alone, clean, spoilt, motion }) {
  const found = [], say = (at, what) => { if (what) found.push({ at, what }); }, unseen = clean.drawn > 30 && !clean.looks;
  say('left alone', falseWords(alone)); say(motion, falseWords(clean));
  if (spoilt) {
    if (spoilt.shut.skips !== spoilt.shut.asked) say(`${motion}, a picture stays ${spoilt.shut.asked} refreshes longer`, `told as ${many(spoilt.shut.skips, 'skip')}`);
    if (!spoilt.shut.ghosts) say(`${motion}, the shutter shut`, `no ghost told in steps of ${spoilt.shut.step} px`);
    const silent = (t) => !unseen && !t.popped && !t.alarms.some((k) => /blank|vanish/.test(k));
    if (silent(spoilt.missing)) say(`${motion}, a picture not drawn`, 'nothing told');
    if (silent(spoilt.empty)) say(`${motion}, nothing drawn for half a second`, 'nothing told');
  }
  return { found, unseen };
}

/**
 * What is told and left so for now: { view, what: patterns of a view's name and of `<at>: <what>`, why }. Some of it is a wrong word of the meters, some a true one about the page, and some is what they cannot see. A line leaves when its cause is
 * mended. (All of Sun 27 Dec 2026, from the first 60 views of the walk, of 333)
 */
export const KNOWN = [
  { view: /./, what: /^turn: motion-cadence-jerk( ×\d+)?$/, why: 'a turn by two fingers on a trackpad, which Safari alone tells a page of, is no hand to the rhythm\'s judge (frame-travel.js, holdingNow), and where it turns back a picture that runs by itself has reversed' },
  { view: /^pattern\/\*532\/peirce\/chain$/, what: /^play: 1 pop \(luma-pop\)$/, why: 'wrong: Play at ×16 stops, and the smear that ends takes 1.4 in a hundred of the light with it' },
  { view: /^scissors\/3333\/uhp\/clocks$/, what: /^zoom: uhp-top-blur( ×\d+)?(, drs-flicker)?$/, why: 'true: with the scissors on, in the half-plane, which the page offers no more, the Clocks are drawn in fewer pixels as a zoom goes on' },
  { view: /^aside\/(a drawing on a figure|a small ring at the right)$/, what: /, a picture not drawn: nothing told$/, why: 'out of its sight: the picture is so faint, or so small in its pane, that all of it is less than a pop' },
  { view: /^aside\/near the rim of the disc$/, what: /: sampled-scene-(fringe|repeat)(, sampled-scene-repeat)?$/, why: 'wrong: by the rim the small copies of the Jets have lines that are two px wide of themselves. (The teeth along the arms of the star of ∗642 went on Mon 28 Dec 2026: fluid-shaders-parts-h.js, inkSlope)' },
  { view: /^aside\/twelve times in at the rim$/, what: /^(left alone|zoom): .*sampled-scene-fringe/, why: 'wrong: the same two-px lines; and as this quick zoom sets in again after its turn, a hundred px a picture, the change is told as a pop. (The grey comb beside the disc\'s edge went on Mon 28 Dec 2026: fluid-shaders-flow-h.js, rimShows)' },
  { view: /^aside\/a small log view below$/, what: /^left alone: center-pixelated/, why: 'true: the Jets of the log view are drawn from 512 texels, 1.9 pixels each' },
];
