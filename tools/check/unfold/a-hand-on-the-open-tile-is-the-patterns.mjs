import { section, errors, ok } from '../harness.mjs';
import { pick } from '../../lib/devices.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';
import { frames, hand, lies, prepare, stands } from '../helpers/open-hand.mjs';
import { PLANES, apply } from '../../../src/three-planes.js';

// Asked on Thu 24 Dec 2026, 22:32, whether from the flat tile of Unfold on a drag should slide the picture, as it does at the end, he typed: "Slide it". Until then no hand moved anything there.
// The class: every kind of surface, from its tile to its pattern, under every hand there is, in a print that is a rule, in one that is a picture, in one that flows, and under Plain. Each of them is in the
// rows below, and each hand on each of the three planes; not all their products. What is asked of each row:
//   the place under the hand stays under it, to a px and a half: by where the stage says that its picture stands, and for one finger or a mouse by the pixels round it as well;
//   a swipe runs on the way that it went and comes to rest, and however strong it was something of the surface is left near the middle of the pane (open-wall.js, SIGHT), but on a ball, which goes all the way round:
//   a-half-open-ball-turns-as-the-patterns-globe.mjs; where two fingers have drawn the picture back at the side it stays under them, and nothing leaps;
//   0 (on a touch screen a second tap at once) takes it home: the picture that lay there before the hand; so does the way back, and the closed figure is the one that was opened;
//   a hair before the end the stage's picture is the one that the Pattern has at the end;
//   no address is written while it moves, and nothing goes wrong.
const HELD = 1.5, E = encodeURIComponent;

const unfold = (page, what, ...a) => page.evaluate(([what, a]) => { window.orbiflow.unfold[what](...a); }, [what, a]);

/** The place of the picture that is at a px of the window, told from where it would be with no hand; and the px where a place is. */
const flatOf = ({ kappa, pole }, q) => (kappa < 0 ? q : kappa ? (pole ? PLANES[1].flat(q) : [q[0] / q[2], q[1] / q[2]]) : q);
export function placeAt(s, [x, y]) {
  const [o, a, b] = s.spots, u = [a[0] - o[0], a[1] - o[1]], v = [b[0] - o[0], b[1] - o[1]], d = u[0] * v[1] - u[1] * v[0], p = [((x - o[0]) * v[1] - (y - o[1]) * v[0]) / d, ((y - o[1]) * u[0] - (x - o[0]) * u[1]) / d];
  if (!s.kappa) return [...p, 1];
  const seen = s.kappa < 0 ? [...p, Math.sqrt(Math.max(0, 1 - p[0] ** 2 - p[1] ** 2))] : s.pole ? PLANES[1].lift(...p) : PLANES[1].unit([...p, 1]);
  return apply(PLANES[s.kappa].inv(s.by), seen);
}
export function pxOf(s, place) {
  const [o, a, b] = s.spots, p = flatOf(s, s.kappa ? apply(s.by, place) : place);
  return [0, 1].map((i) => o[i] + p[0] * (a[i] - o[i]) + p[1] * (b[i] - o[i]));
}
const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/** The Surface's box as it is seen, without the keys over it: kept in the page under a name, 240 px wide. (Two are compared by what is not the ground in both: beside a frieze's strip the Pattern has another ground than the stage) */
const KEYS = '#stage3 > :not(canvas, .labels, .unfview), #unfview > :not(canvas, .labels), .win-bar, .app > .top, .app::after, .fps-row, #ctrl-bar, #shader-progress { opacity: 0 !important; transition: none !important; }';
export async function take(page, name) {
  await page.evaluate(() => { window.orbiflow.stage.dropLast?.(); return window.__step.frames(2).then(() => 0); });
  const shot = (await page.locator('#stage3').screenshot({ style: KEYS })).toString('base64');
  await page.evaluate(async ([name, b64]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const o = document.createElement('canvas'), w = (o.width = 240), h = (o.height = Math.round((240 * img.height) / img.width)), g = o.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
    (window.__takes ??= {})[name] = g.getImageData(0, 0, w, h).data;
  }, [name, shot]);
}
export const differ = (page, a, b) => page.evaluate(([a, b]) => { const A = window.__takes[a], B = window.__takes[b], bare = (T, i) => Math.max(Math.abs(T[i] - T[0]), Math.abs(T[i + 1] - T[1]), Math.abs(T[i + 2] - T[2])) <= 1; let sum = 0, off = 0; for (let i = 0; i < A.length; i += 4) { if (bare(A, i) && bare(B, i)) continue; const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); sum += d; if (d > 24) off++; } return { mean: (4 * sum) / A.length, off: (4000 * off) / A.length }; }, [a, b]);
// (at the end one painter gives way to another, and their lines are smoothed each in its own way: more of the light, and no more places that the eye sees)
const SEEN = 1500, isSame = (d, mean = 0.5) => d.mean < mean && d.off < 4, words = (d) => `${d.mean.toFixed(2)} of 255, ${d.off.toFixed(1)} in a thousand places`;

/** Each hand, over what lies there now. → what is wrong with it, in words, or '' */
const HANDS = {
  async mouse(page, still) { return stroke(page, still, true); },
  async finger(page, still) { return stroke(page, still, false); },
  async 'two fingers'(page) {
    const at = await hand(page, 'middle'), from = [at[0] + 20, at[1] - 12], was = await stands(page), place = placeAt(was, from), way = [46, 28];
    await page.evaluate(([from, way]) => window.__hand.two(from, way), [from, way]);
    const now = await stands(page), off = apart(pxOf(now, place), [from[0] + way[0], from[1] + way[1]]), nearer = now.zoom / was.zoom;
    await page.evaluate(() => window.__step.frame(window.__hand.lift).then(() => 0));
    return off <= HELD && Math.abs(nearer - 68 / 46) < 0.05 ? '' : `the place between them is ${off.toFixed(1)} px off, and it is ${nearer.toFixed(2)} times nearer, not ${(68 / 46).toFixed(2)}`;
  },
  /**
   * Two fingers at the side of the pane draw it back to under half its size. (The disc stands aside then. Until Fri 25 Dec 2026 the picture was thrown out from under them to the disc's rim, by up to 360 px, and every other
   * hand here passed)
   */
  async 'drawn back'(page) {
    const at = await hand(page, 'middle'), { right, bottom, top } = await hand(page, 'clear'), wide = Math.min(120, 0.28 * (right - at[0]) + 40), from = [Math.min(right - wide - 6, at[0] + 0.62 * (right - at[0])), Math.min(bottom - 60, Math.max(top + 60, at[1] + 10))], was = await stands(page), place = placeAt(was, from), on = place.every(Number.isFinite);
    await page.evaluate(([from, wide]) => window.__hand.two(from, [0, 0], { n: 18, wide, to: 0.45 * wide, turn: 0 }), [from, wide]);
    const now = await stands(page), off = on ? apart(pxOf(now, place), from) : 0, nearer = now.zoom / was.zoom, stood = pxOf(now, [0, 0, 1]);
    await page.evaluate(() => window.__step.frame(window.__hand.lift).then(() => 0)); await frames(page, 70);
    const then = await stands(page), gone = apart(pxOf(then, [0, 0, 1]), stood), sight = await hand(page, 'inSight');
    return off <= HELD && Math.abs(nearer - 0.45) < 0.05 && gone < 40 && !then.moving && sight > SEEN / 3 ? '' : `drawn back to ${nearer.toFixed(2)} at the side the place between them is ${off.toFixed(1)} px off; let go of it went ${gone.toFixed(0)} px, and ${sight} px² of it are in the pane`;
  },
  /**
   * A finger takes hold beside it, takes all of it out of the pane in two strokes, and stays there. (What a hand holds is under the hand, wherever that takes it, and comes in once it is let go of. An empty pane is no fault then,
   * and the meters are to say none, who tell of a picture that is gone)
   */
  async 'taken away'(page) {
    const { left, right } = await hand(page, 'clear'), [, y] = await hand(page, 'middle'), way = Array.from({ length: 17 }, (_, i) => [left + 14 + ((right - left - 28) * i) / 16, y + 20 + i]);
    await page.evaluate(() => window.orbiflow.fidelity.reset());
    await hand(page, 'stroke', way); await hand(page, 'stroke', way, { up: false });
    // (a few pictures at a time: the meters hear of each look a while after it)
    for (let i = 0; i < 12; i++) await frames(page, 9);
    const held = await stands(page), away = await hand(page, 'inSight');
    await page.evaluate(() => window.__step.frame(window.__hand.lift).then(() => 0)); for (let i = 0; i < 10; i++) await frames(page, 9);
    // (the corner of a tile may be all that is near the middle: it is asked for in the pane)
    const then = await stands(page), sight = await hand(page, 'inSight'), told = await page.evaluate(() => { const { events, anomalies } = window.orbiflow.fidelity.get(); return [...events, ...anomalies].map((e) => e.channel || e.kind).filter((k) => /blank|vanished/.test(k)); });
    return away === 0 && !held.moving && !then.moving && sight > SEEN / 3 && !told.length ? '' : `held out of the pane ${away} px² of it are in there${held.moving ? ' and it moves' : ''}; let go of ${sight} px²${then.moving ? ' and it moves' : ''}; the meters say ${told.join(', ') || 'nothing'}`;
  },
  /** (the picture's middle goes as far as the fingers go: along a disc, over a globe's round, or straight on) */
  async trackpad(page) {
    const at = await hand(page, 'middle'), was = await stands(page), place = placeAt(was, at), R = was.spots[1][0] - was.spots[0][0], d = [-7, was.level ? 0 : -3], n = 12, far = n * Math.hypot(...d);
    await page.evaluate(([at, d, n]) => window.__hand.wheel(at, d, n), [at, d, n]);
    await frames(page, 60);
    const now = await stands(page), went = { 1: R * Math.tanh(far / R), 0: far, [-1]: R * Math.sin(far / R) }[was.kappa], to = pxOf(now, place), off = apart(to, [at[0] - (d[0] / Math.hypot(...d)) * went, at[1] - (d[1] / Math.hypot(...d)) * went]);
    return off <= HELD ? '' : `two fingers went ${far.toFixed(0)} px, and it is ${off.toFixed(1)} px off its place`;
  },
  /** (about the pointer; a ball is brought nearer about its middle, as the Pattern's own is, and a rosette about the picture's middle too, wherever the pointer is: there its point stands for good. His note of Sun 6 Dec 2026,
   *  16:00; until Fri 25 Dec a notch beside it took it along) */
  async notch(page) {
    const at = await hand(page, 'middle'), was = await stands(page), from = was.kappa < 0 ? at : [at[0] - 70, at[1] + 34], place = placeAt(was, from), turn = async (to, n) => { await page.evaluate(([to, n]) => window.__hand.wheel(to, [0, -100], n), [to, n]); await frames(page, 60); return stands(page); };
    if (was.point) {
      const half = await turn(from, 1), now = await turn([at[0] + 60, at[1] - 50], 1), still = [[was, half], [half, now]].map(([a, b]) => { const k = b.zoom / a.zoom; return a.spots[0].map((v, i) => (b.spots[0][i] - k * v) / (1 - k)); });
      return apart(...still) <= HELD && now.zoom / was.zoom > 1.2 ? '' : `two notches at two places were about places ${apart(...still).toFixed(1)} px apart, and it is ${(now.zoom / was.zoom).toFixed(2)} times nearer`;
    }
    const now = await turn(from, 2), off = apart(pxOf(now, place), from), nearer = now.zoom / was.zoom;
    return off <= HELD && nearer > 1.2 ? '' : `the place under the pointer is ${off.toFixed(1)} px off, and it is ${nearer.toFixed(2)} times nearer`;
  },
  async keys(page) {
    const was = await stands(page);
    await page.keyboard.press('+'); await frames(page, 40);
    const now = await stands(page), nearer = now.zoom / was.zoom, off = apart(now.spots[0], was.spots[0]);
    return Math.abs(nearer - 1.2) < 0.01 && off <= HELD ? '' : `+ has brought it ${nearer.toFixed(2)} times nearer, and its middle is ${off.toFixed(1)} px off`;
  },
};
/** (a frieze goes along its strip alone, as the Pattern's does) */
async function stroke(page, still, mouse) {
  const at = await hand(page, 'middle'), about = [at[0] - 24, at[1] + 14], from = still ? await hand(page, 'telling', about, 44) : about, was = await stands(page), place = placeAt(was, from), up = was.level ? 0 : 40, to = [from[0] + 62, from[1] - up], bad = [];
  const way = Array.from({ length: 15 }, (_, i) => [from[0] + (62 * i) / 14, from[1] - (up * i) / 14]);
  await hand(page, 'stroke', way, { mouse, hold: 30, up: false });
  const now = await stands(page), off = apart(pxOf(now, place), to), other = still ? await hand(page, 'other', to) : 0;
  if (!(off <= HELD)) bad.push(`the place under it is ${off.toFixed(1)} px off by the stage's word`);
  if (!(other < 0.25)) bad.push(`and round it there is another picture (${(100 * other).toFixed(0)} % of it)`);
  await page.evaluate(() => window.__step.frame(window.__hand.lift).then(() => 0));
  await frames(page, 20);
  // a swipe back across, and let go of as it goes
  const start = await stands(page), held = placeAt(start, to), quick = Array.from({ length: 6 }, (_, i) => [to[0] - 11 * i, to[1] + (start.level ? 0 : 7 * i)]);
  await hand(page, 'stroke', quick, { mouse });
  const left = pxOf(await stands(page), held);
  await frames(page, 10);
  const later = pxOf(await stands(page), held), runs = (later[0] - left[0]) * -11 + (later[1] - left[1]) * 7;
  if (!(runs > 0 && apart(later, left) > 4)) bad.push(`let go of in a swipe it went ${apart(later, left).toFixed(1)} px on${runs > 0 ? '' : ', another way'}`);
  // two strong ones the same way: the run of each alone is longer than the pane is wide
  for (let k = 0; k < 2; k++) { await hand(page, 'stroke', Array.from({ length: 6 }, (_, i) => [at[0] + 110 - 44 * i, at[1] + (start.level ? 0 : 16 * i)]), { mouse }); await frames(page, 50); }
  await frames(page, 130);
  const a = await stands(page); await frames(page, 12); const b = await stands(page), sight = await hand(page, 'inSight', 0.3);
  if (a.moving || b.moving || !b.by.every((v, i) => Math.abs(v - a.by[i]) <= 1e-9)) bad.push('it does not come to rest');
  if (a.kappa >= 0 && !(sight > SEEN)) bad.push(`two strong swipes, and ${sight} px² of it are near the middle of the pane`);
  return bad.join(', ');
}

/** The surfaces, each with its print, the screen, and the hands that are tried at places of its way. */
async function goThrough(rows) {
  const err0 = errors.length, bad = [], home = [], end = [], wrote = [], said = [];
  for (const [sig, more, device, tries] of rows) {
    const still = !/print=jets|coat=plane/.test(more), pictured = !/print=jets/.test(more), name = `${sig} ${/coat=plane/.test(more) ? 'under Plain' : `in the ${/print=(\w+)/.exec(more)[1]}`}`, touch = device !== 'laptop';
    const { ctx, page } = await steppedAt({ ...pick(device)[0], dpr: 1 }, `k=${E(sig)}&${more}&tab=surface&marks=0`, 'tier=0');
    try {
      for (let k = 0; k < 30; k++) { await frames(page, 10); if (await page.evaluate(() => !!window.orbiflow?.stage?.canvas && !window.orbiflow.state().moving)) break; }
      await prepare(page); await frames(page, 90);
      if (pictured) await take(page, 'closed');
      for (const [i, [j, by]] of tries.entries()) {
        await lies(page, j);
        const before = await stands(page), where = `${name} at ${j}, ${by}`;
        if (pictured && !i) await take(page, 'lies');
        const wrong = await HANDS[by](page, still);
        if (wrong) bad.push(`${where}: ${wrong}`);
        said.push(where);
        const soon = await page.evaluate(() => { const { soon } = window.__hand; window.__hand.soon = 0; return soon; });
        if (soon) wrote.push(`${where}: ${soon} times`);
        if (i || j === 1) continue;
        if (touch) await page.evaluate(() => { const [x, y] = window.__hand.middle(); document.elementFromPoint(x, y).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 2 })); });
        else await page.keyboard.press('0');
        await frames(page, 70);
        const now = await stands(page);
        if (pictured) await take(page, 'back');
        const d = pictured ? await differ(page, 'lies', 'back') : { mean: 0, off: 0 };
        if (!(now.none && now.view.every((v, k) => Math.abs(v - before.view[k]) < 1e-6) && Math.abs(now.zoom - before.zoom) < 1e-6 && isSame(d))) home.push(`${where}, then ${touch ? 'a second tap' : '0'}: ${now.none ? '' : 'the hand is still in it, '}${words(d)} from what lay there`);
      }
      // the way back, from where the last hand has left it
      await unfold(page, 'play', 'surface');
      for (let k = 0; k < 60; k++) { await frames(page, 15); if (await page.evaluate(() => { const u = window.orbiflow.unfold.state(); return !u.playing && u.j === 0; })) break; }
      await unfold(page, 'close'); await frames(page, 60);
      if (pictured && tries.at(-1)[0] < 1) { await take(page, 'shut'); const d = await differ(page, 'closed', 'shut'); if (!isSame(d)) home.push(`${name}, folded up again after ${tries.at(-1)[1]}: ${words(d)} from the figure that was opened`); }
      // and to the end, with what a hand has done on the way there
      if (still) {
        await lies(page, 0.78); await page.evaluate(() => { const [x, y] = window.__hand.middle(); return window.__hand.stroke(Array.from({ length: 12 }, (_, i) => [x + 7 * i, y - 4 * i]), { mouse: true, hold: 24 }); });
        await lies(page, 1 - 1e-5); await take(page, 'before'); await unfold(page, 'to', 1); await frames(page, 40); await take(page, 'after');
        const d = await differ(page, 'before', 'after');
        if (!isSame(d, 2)) end.push(`${name}: ${words(d)}`);
      }
    } finally { await ctx.close(); }
  }
  ok(bad.length === 0, 'the place under the hand stays under it, a swipe runs on and rests, and after two strong ones the surface is still there', bad.length ? bad.join('; ') : `(${said.join('; ')})`);
  ok(home.length === 0, '0, or a second tap at once, takes it home, and so does the way back: the closed figure is the one that was opened', home.join('; '));
  if (rows.some(([, more]) => !/print=jets|coat=plane/.test(more))) ok(end.length === 0, 'at the end the Pattern has the picture that the hand has made on the way', end.join('; '));
  ok(wrote.length === 0, 'no address is written while it moves', wrote.join('; '));
  ok(errors.length === err0, 'and nothing went wrong', errors.slice(err0, err0 + 3).join(' | ').slice(0, 600));
}

section('his word of Thu 24 Dec 2026, 22:32 ("Slide it"): from the flat tile of Unfold on the hand is the Pattern\'s, on the hyperbolic plane: 3333, ∗237 in Klein\'s disc, ooo', () => goThrough([
  ['3333', 'print=quotient', 'laptop', [[0.5, 'mouse'], [0.5, 'taken away'], [0.95, 'trackpad']]],
  ['*237', 'print=pebbles&chart=klein', 'ipad-chrome', [[0.62, 'finger'], [0.78, 'two fingers']]],
  ['ooo', 'print=jets', 'laptop', [[0.78, 'notch'], [0.62, 'drawn back'], [0.5, 'keys']]],
]), 25);

section('his word of Thu 24 Dec 2026, 22:32 ("Slide it"): from the flat tile of Unfold on the hand is the Pattern\'s, on the plane: 442, 22∞, o, ∗∗ and a rosette', () => goThrough([
  ['442', 'print=pebbles', 'pixel-10', [[0.5, 'two fingers'], [0.5, 'drawn back'], [0.5, 'taken away'], [0.95, 'finger']]],
  ['22i', 'print=quotient', 'laptop', [[0.62, 'trackpad'], [0.78, 'mouse']]],
  ['o', 'coat=plane', 'laptop', [[0.5, 'notch'], [1, 'mouse']]],
  ['**', 'print=jets', 'ipad-chrome', [[0.78, 'finger'], [0.5, 'two fingers']]],
  // (a hand turns it about its point, and brings it nearer: nothing slides it)
  // (a rosette wears few prints: of those that stand the Scrolls)
  ['5.', 'print=scrolls', 'laptop', [[0.62, 'notch'], [0.5, 'keys']]],
]), 25);

section('his word of Thu 24 Dec 2026, 22:32 ("Slide it"): from the flat tile of Unfold on the hand is the Pattern\'s, on the globe: 532, 33 and ×', () => goThrough([
  ['532', 'print=quotient', 'laptop', [[0.95, 'mouse'], [0.62, 'keys']]],
  ['33', 'coat=plane', 'pixel-10', [[0.5, 'finger'], [1, 'two fingers']]],
  ['x', 'print=pebbles', 'laptop', [[0.78, 'trackpad'], [0.5, 'notch']]],
]), 25);
