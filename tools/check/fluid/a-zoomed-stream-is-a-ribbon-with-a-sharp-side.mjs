import { pick } from '../../lib/devices.mjs';
import { measureInkSides, measureJetRibs, measureSideWobble } from '../../lib/jet-bands.mjs';
import { pictureOf } from '../../lib/stepped-page.mjs';
import { section, errors, ok } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// His typed note of Sat 19 Dec 2026, 13:07, from the laptop, with a screenshot (Hub #439): "when I Zoom in on [∗238 in
// the band, Time + Color, 9.2×] I see significant pixelation … figure out ways I can maintain the aesthetic quality
// when I zoom in on turbulence", and then: "I want to avoid blur and keep edges sharp, but I don't necessarily need to
// create a faithful illustration of turbulence. Turbulence at the original scale should work."
//
// A jet lays a round soft spot of ink at every step. In a zoom's window, whose texels are many to the spot's width,
// a stream showed those steps as a row of spots (the ribs of his screenshot), each as soft as the spot is wide, and a
// colour that changes as a stair of bands. The page called the view sharp, at 0.88 device pixels to a sample of ink,
// with nothing counted. Now a window paints the fluid that passed a nozzle whole, with a side a few texels wide at any
// zoom, inside a line that keeps the light the soft spots gave a stream of that pace (STREAM_INK,
// src/stream-ink.js).
//
// Read from the fluid's own picture, with no interface over it, after seven seconds of a clock that this machine's
// load does not move. Three measures (tools/lib/jet-bands.mjs):
//   - the lines of the picture that hold a train of evenly spaced spots, three or more side by side (measureJetRibs:
//     what the page's own sampler counts, over the whole picture);
//   - how steep the steepest thousandth of the ink's sides is, in levels a device pixel (measureInkSides);
//   - how far the side of one stream of his view strays from an even line, in device pixels (measureSideWobble). The
//     row of spots gave that side a scallop to a step; and of the laws tried on the way here, every one whose ribbon
//     took its width from each texel's own pace gave it a tooth to a step, which the first two measures saw only in
//     part.
// The ink as it was (aaa09f9) and as it is, on the mini, by the same clock, both on the fluid of that day:
//   ribbed lines   his view on the laptop 85 → 0, in the frame 80 → 0, on the iPad 74 → 0; with no tune and no colours
//                  25 → 0; ∗642 13 → 0; under Play 226 → 0; none before or after on the phones and the other charts;
//   sides          12.6 to 32.9 levels a pixel on the tuned hyperbolic views → 49 to 68; with no tune 20.0 → 26.4;
//                  on the plane 23.1 and 38.0 → 28.0 and 48.5; on the sphere 21.5, as it was;
//   the side       strays 1.00 px → 0.14 px (0.49 to 0.67 by the laws that were dropped, 0.30 by the plainest form of
//                  this one);
//   light          the picture's mean level is within +7 % of what it was in every view (his: 21.2 → 21.9).
//
// On Sat 26 Dec 2026 the fluid became plain Navier and Stokes, with no swirl added, and its streams run otherwise. With the
// ink that asked for its line texel by texel, his view with the page's own Jets had its teeth back: 9 ribbed lines at the
// moment read here, 35 a little before it. That evening each nozzle was given one line for all of its fluid ("One line" at
// STREAM_INK), and there are none. The sides now: 47 to 62 levels a pixel with his tune, 31 with the page's own Jets, and 39
// on ∗642, where the soft spots have 37 on this fluid. Not mended, and the same on the page before: 6 ribbed lines at his view
// on the laptop at 30 pictures a second (SLOW).
//
// A flow's first seconds are in the class too. The first form of this ink asked the pace of each piece of fluid where
// it passed the nozzle, however far out; the slow fluid of a jet's flank then stood inside a line of its own and took
// ink as a second band, with a tooth to a step at its inner edge: 3 to 5 ribbed lines on ∗632 in the plane, two and
// four seconds in, where the soft spots had none. For a week the pace was asked no further out than 1.1 radii, and
// there were none (YOUNG); since 26 Dec 2026 it is asked at the nozzle's middle alone.
//
// A screen that draws fewer than sixty pictures a second is in the class too (SLOW). The fluid goes at its own pace,
// so a frame of it is longer there and ink is laid less often: at thirty pictures a second a lay has twice the way
// to bridge. The first form of this ink followed the fluid back as far as a sixtieth of a second takes it, and
// carried the window's dye twice between two lays: the ribbon had a notch or a bead to a frame (12 ribbed lines at
// his view on the laptop at 30 pictures a second, 8 at 25; 13 on the iPad at 25; teeth on a phone that the count of
// lines did not see), where the soft spots had 49, 11 and 0. Now a late lay follows the fluid as far as it went, and
// a long frame carries the window once (STREAM_INK.late, LONG_FRAME_S): none, on a clock whose frames are equally
// long, which is what is read here. Found in this Mac's own WebKit, which draws his view at about 25 pictures a second
// off the screen, in frames of a thirtieth and a twentieth of a second by turns. There, and on a steady clock of 20
// pictures a second, the ribbon still swells and breaks into shards downstream: not mended, and no check here holds
// it (QUEUE.md).
//
// The class is swept: his view at each of his screens; with and without Time + Color; another surface; each view of
// the hyperbolic plane that has a window (the band, the two discs, the half-plane and the four radial views); the
// flat window; and Play. On the flat plane the old ink showed no ribs and the new one changes the measures little
// (its streams are broad lobes whose sides the flow makes), so those two are a guard and prove little of the change.
// The sphere's window is not changed: the soft spots left no row of spots in it, a ribbon gained its sides little
// and cost two checks at the scale of the whole sphere, and it keeps the soft spot (STREAM_INK's note). Its view
// stands here to say that it is as it was.
const HIS = 'k=*238&p=k0-k1-k2&c=&chart=band&print=jets&tune=12_28_2.5_0.7_1&visc=1&tc=g1_c2.0.1_t2.1.1&v=0_2.5151751624_0.6935647083_1.3148683619&z=9.215&eye=-0.686_-0.156_0.751_0.676&dir=orbit.8';
const TUNED = (chart) => `k=*238&p=k0-k1-k2&c=&chart=${chart}&print=jets&tune=12_28_2.5_0.7_1&visc=1&tc=g1_c2.0.1_t2.1.1&z=6`;
// The upper side of one stream of his view on the laptop, right of the middle: a part of the picture, by shares of
// its width and height (measureSideWobble). A change that moves his view's streams has to name the part again.
const SIDE = { x0: 0.855, x1: 0.893, y0: 0.300, y1: 0.393 };
// Each view: its name, the screen, the address, the window it opens, the least its sides may rise (levels a device
// pixel; the old ink's and the new are beside each), and the part of the picture that holds one stream's side.
const VIEWS = [
  ['his view, the laptop', 'laptop', HIS, 'H', 40, SIDE],                                   // 12.6 → 66.1
  ['his view, the laptop in Spacesheep\'s frame', 'laptop-frame', HIS, 'H', 40],            // 12.9 → 68.1
  ['his view, the iPad', 'ipad-chrome', HIS, 'H', 40],                                      // 18.5 → 53.3
  ['his view, the Pixel 10', 'pixel-10', HIS, 'H', 40],                                     // 27.9 → 59.6
  ['his view, the Pixel 9', 'pixel-9', HIS, 'H', 40],                                       // 27.6 → 58.6
  // (the page's own Jets are slower than his tune's: broad streams, whose sides the flow makes as much as the ink)
  ['his view, the page\'s own Jets with no Time + Color', 'laptop', 'k=*238&p=k0-k1-k2&c=&chart=band&print=jets&v=0_2.5151751624_0.6935647083_1.3148683619&z=9.215&eye=-0.686_-0.156_0.751_0.676', 'H', 24],   // 20.0 → 27.6
  // (40 until the plain fluid of 26 Dec 2026, on which the soft spots are as steep here as the ribbon: a guard now)
  ['∗642 with Time + Color at 6×', 'laptop', 'k=*642&p=k0-k1-k2&c=&tc=c2.0.0.1_t2.0.0.1&print=jets&z=6', 'H', 32],   // 23.6 → 48.1
  ['∗238 on the disc at 6×', 'laptop', TUNED('disc'), 'H', 40],                             // 32.9 → 59.6
  ['∗238 in Klein\'s disc at 6×', 'laptop', TUNED('klein'), 'H', 40],                       // 13.1 → 62.3
  ['∗238 in the half-plane at 6×', 'laptop', TUNED('uhp'), 'H', 40],                        // 17.1 → 50.6
  // (the four radial views came to main the same afternoon: the old ink was not read in them)
  ['∗238 in the equidistant view at 6×', 'laptop', TUNED('equi'), 'H', 40],                 // 59.4
  ['∗238 in the log-radial view at 6×', 'laptop', TUNED('log'), 'H', 40],                   // 58.9
  ['∗238 in the equal-area view at 6×', 'laptop', TUNED('area'), 'H', 40],                  // 59.4
  ['∗238 in the soft disc at 6×', 'laptop', TUNED('soft'), 'H', 40],                        // 55.5
  ['∗632 in the plane at 7×', 'laptop', 'k=*632&print=jets&z=7', 'E', 15],                  // 23.1 → 24.8
  ['∗632 in two colours at 7×', 'laptop', 'k=*632&print=jets&tc=c2.1.1.1&z=7', 'E', 15],    // 38.0 → 43.1
  ['∗532 on the sphere at 7×', 'laptop', 'k=*532&print=jets&z=7', 'S', 15],                 // 21.5, the soft spot's
];
const PLAY = ['his view under Play', 'laptop', HIS + '&play=1', 'H', 40];                   // 13.5 → 49.3
// A slow screen: the frames it has run, and how long each is in milliseconds. The ribbed lines of the soft spots, of
// this ink's first form and of now are beside each.
const SLOW = [
  ['his view on the laptop at 45 pictures a second', 'laptop', HIS, 'H', 40, null, 240, 1000 / 45],     // 34, 0, 0
  ['his view on the laptop at 30 pictures a second', 'laptop', HIS, 'H', 40, null, 210, 1000 / 30],     // 49, 12, 0
  ['his view on the laptop at 25 pictures a second', 'laptop', HIS, 'H', 40, null, 180, 40],            // 11, 8, 0
  ['his view on the iPad at 30 pictures a second', 'ipad-chrome', HIS, 'H', 40, null, 210, 1000 / 30],  // 17, 0, 0
  ['his view on the iPad at 25 pictures a second', 'ipad-chrome', HIS, 'H', 40, null, 180, 40],         // 0, 13, 0
  ['his view on the Pixel 10 at 30 pictures a second', 'pixel-10', HIS, 'H', 40, null, 210, 1000 / 30], // 0, 0, 0
  ['∗238 on the disc at 30 pictures a second', 'laptop', TUNED('disc'), 'H', 40, null, 210, 1000 / 30], // 90, 0, 0
];
// A flow two and four seconds old (the last number: how many frames it has run). Soft spots: 0 ribbed lines in each;
// the ink that asked a flank's pace where it passed: 3, 3, 3 and 5.
const YOUNG = [
  ['∗632 in the plane at 7×, two seconds in', 'laptop', 'k=*632&print=jets&z=7', 'E', 0, null, 120],
  ['∗632 in the plane at 7×, four seconds in', 'laptop', 'k=*632&print=jets&z=7', 'E', 0, null, 240],
  ['∗632 in the plane at 8×, two seconds in', 'laptop', 'k=*632&print=jets&z=8', 'E', 0, null, 120],
  ['∗632 in the plane at 8×, four seconds in', 'laptop', 'k=*632&print=jets&z=8', 'E', 0, null, 240],
];

// (seven seconds: the streams of his view have run their length, and the colours of Time + Color have come round)
const FRAMES = 420;
// Ribbed lines: at rest the new ink has none in these views and the old had 13 at the least where it had any; under
// Play none where there were 226; in a young flow none where the first form of this ink had 3 at the least.
const RIBS_AT_REST = 3, RIBS_AT_PLAY = 10, RIBS_YOUNG = 1;
// How far the side of his stream may stray from an even line, in device pixels: 0.14 now, 1.00 by the soft spots,
// and 0.30 at the least by any law that was dropped.
const WOBBLE = 0.25;
const LIT = 0.05;

/** The picture as a still has it: rows from the top, as the measures were calibrated. */
const upright = (g) => {
  const rgba = Buffer.alloc(g.px.length), row = 4 * g.w;
  for (let y = 0; y < g.h; y++) g.px.copy(rgba, y * row, (g.h - 1 - y) * row, (g.h - y) * row);
  return { width: g.w, height: g.h, rgba };
};

const look = async ([name, device, hash, kind, floor, side, frames = FRAMES, ms = 1000 / 60]) => {
  const { ctx, page } = await steppedAt(pick(device)[0], hash, '');
  try {
    // (a slower screen: every frame of the page's clock is this much later than the last, from the first one on)
    await page.evaluate((each) => { window.__step.ms = each; }, ms);
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) ready = await page.evaluate(async () => { await window.__step.frames(10); const f = window.orbiflow?.fluid?.(); return !!(f && f.ready); });
    for (let done = 0; done < frames; done += 60) await page.evaluate((n) => window.__step.frames(n), Math.min(60, frames - done));
    const window_ = await page.evaluate(() => { const f = window.orbiflow.fluid() || {}; return f.hypZoomActive ? 'H' : f.zoomActive ? 'E' : f.sphereZoomActive ? 'S' : '-'; });
    const g = await pictureOf(page);
    if (!g) return { name, kind, floor, ready, window: window_, lit: 0, ribbed: Infinity, steep: 0, wobble: side ? { found: 0, rms: NaN } : null };
    const picture = upright(g), ribs = measureJetRibs(picture), sides = measureInkSides(picture);
    return { name, kind, floor, ready, window: window_, lit: sides.lit, ribbed: ribs.ribbed, trains: ribs.trains, steep: sides.steep, wobble: side ? measureSideWobble(picture, side) : null };
  } finally { await ctx.close(); }
};

section('his note of Sat 19 Dec 2026, 13:07 ("when I Zoom in … I see significant pixelation", "avoid blur and keep edges sharp"): a stream of the Jets in a zoom\'s window is a ribbon with a sharp side and no row of spots, at his view on each of his screens, on every chart that has a window, and under Play', async () => {
  const err0 = errors.length, rows = [];
  for (const view of VIEWS) rows.push(await look(view));
  const play = await look(PLAY);
  const young = [];
  for (const view of YOUNG) young.push(await look(view));
  const slow = [];
  for (const view of SLOW) slow.push(await look(view));
  const say = (r) => `${r.name}: ${r.ribbed} ribbed, sides ${r.steep}`;
  const open = (r) => r.ready && r.window === r.kind && r.lit >= LIT;
  ok(rows.length === VIEWS.length && young.length === YOUNG.length && slow.length === SLOW.length && [...rows, play, ...young, ...slow].every(open), 'each view is ready, has its window open and ink in the picture',
    [...rows, play, ...young, ...slow].filter((r) => !open(r)).map((r) => `${r.name}: ready ${r.ready}, window ${r.window} for ${r.kind}, ${(100 * r.lit).toFixed(1)} % lit`).join('; '));
  const hyperbolic = rows.filter((r) => r.kind === 'H'), others = rows.filter((r) => r.kind !== 'H');
  // (before: 85, 80, 74, 0, 0, 25, 13, 0, 0, 0 ribbed lines, in this order; the radial views were not read)
  ok(hyperbolic.every((r) => r.ribbed <= RIBS_AT_REST), `at rest no stream of a hyperbolic surface shows the fluid's steps as a row of spots (${RIBS_AT_REST} ribbed lines of the picture at most)`,
    hyperbolic.map(say).join('; '));
  // (before: 12.6, 12.9, 18.5, 27.9, 27.6, 20.0, 23.6, 32.9, 13.1, 17.1 levels a pixel; the radial views were not read)
  ok(hyperbolic.every((r) => r.steep >= r.floor), 'and its side is sharp: the steepest thousandth of the ink\'s sides rises 40 levels a device pixel or more with his tune, 32 on ∗642 and 24 with the page\'s own slower Jets',
    hyperbolic.map((r) => `${say(r)} of ${r.floor}`).join('; '));
  // (before: it strayed 1.00 px, a scallop to each of the fluid's steps)
  const sided = rows.filter((r) => r.wobble);
  ok(sided.length === 1 && sided.every((r) => r.wobble.found >= 0.8 && r.wobble.rms <= WOBBLE), `and even: the side of one stream of his view strays ${WOBBLE} device pixels or less from an even line`,
    sided.map((r) => `${r.name}: ${Number.isFinite(r.wobble.rms) ? r.wobble.rms.toFixed(2) + ' px' : 'no number'}, a side in ${(100 * r.wobble.found).toFixed(0)} % of the part's columns`).join('; '));
  // (a guard: the old ink had no ribs here either, and sides of 23.1, 38.0 and 21.5)
  ok(others.every((r) => r.ribbed <= RIBS_AT_REST && r.steep >= r.floor), 'the flat plane\'s and the sphere\'s windows show no row of spots and are no softer than they were',
    others.map(say).join('; '));
  // (before: 226 ribbed lines and sides of 13.5)
  ok(play.ribbed <= RIBS_AT_PLAY && play.steep >= play.floor, `under Play, with the camera in motion, ${RIBS_AT_PLAY} ribbed lines at most and a side as sharp`, say(play));
  // (the first form of this ink: 3, 3, 3 and 5 ribbed lines, the teeth of a second band outside the ribbon)
  ok(young.every((r) => r.ribbed <= RIBS_YOUNG), `in a flow's first seconds a jet has one outline: no band outside its ribbon with a tooth to a step (${RIBS_YOUNG} ribbed line of the picture at most)`,
    young.map((r) => `${r.name}: ${r.ribbed} ribbed`).join('; '));
  // (the first form of this ink: 0, 12, 8, 0, 13, 0 and 0 ribbed lines, in this order; the soft spots 34, 49, 11, 17, 0, 0 and 90)
  ok(slow.every((r) => r.ribbed <= RIBS_AT_REST && r.steep >= r.floor), `on a screen that draws 45, 30 or 25 pictures a second a lay bridges the longer way the fluid went: ${RIBS_AT_REST} ribbed lines at most, and a side as sharp`,
    slow.map(say).join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 24);
