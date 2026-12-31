#!/usr/bin/env node
// motion-naturalness.mjs: how natural motion looks at 60 Hz, read from the page's own pixels.
//
// The built page is captured twice on a clock this tool owns:
//   the display pass     the page as it draws at 60 Hz, its shutter on: the frames a screen would show
//   the reference pass   no shutter, and the page told it is on a 240 Hz display: four sharp snapshots a frame,
//                        which stand for the motion itself
// An eye is then simulated over both (tools/lib/retina.mjs). It adds up the light of the last 117 ms by
// Watson's temporal response, either fixating a point of the screen or tracking the local motion. A display's
// score is how far what the eye sees of its frames is from what it sees of the motion, in CIE lightness (the rms of
// the difference in L*; 0 is the same picture). The two are set side by side at the lag that suits the display
// best, to an eighth of a slot: a display is marked for how it looks, not for being late, and its lag is printed
// beside its score. Beside the page's frames, ideal shutters made from the reference get the same score (none; a
// box of 0.5, 1 or 2 frames; a trapezoid of 1.5; a tent of 2): they say how good 60 Hz can look on that view.
// The fixating eye is scored a second time through the channel that answers change and not light (a band-pass
// about 8 Hz, flickerWeights): judder and flicker show there, and a shutter is not chosen on the first score alone.
// --fingerprint also rebuilds one of the page's frames from the reference snapshots around it, which shows the
// exposure the page really made: its window, its centre, and whether it lost light.
//
// Copies are read apart ("copies:" in the print, `fine` in the result). The eye of the scores blurs 0.02 of a
// degree, which closes anything finer than about 3 px: just what the taps of a shutter leave when they stand
// apart. So one frame of the page is also read by a sharper eye (0.008 of a degree) for the fine structure it
// keeps along its own motion, under 4 CSS px: an even exposure keeps next to none there, a comb keeps its teeth,
// a frame with no shutter keeps the whole picture. A one-frame camera's frame and the sharp picture are read the
// same way beside it. It needs no comparison in time, so a steady lead or lag does not enter it. Its yardstick
// is made by smearing the reference along each patch's one direction: where the picture turns inside a patch (the
// globe's rim) the page's true streaks curve and read above it, the globe's still outline is smeared in the
// yardstick and rightly sharp in the page, and one such patch can carry the whole reading. So the line also says
// how many patches keep over one and a half times the camera's, and names the worst.
//
// Ghosts are read apart too ("ghosts:" in the print, `ghost` in the result; tools/lib/retina.mjs, ghostSeen, and
// src/ghost-model.js for the reasons). His note of Sat 12 Dec 2026, on the Voronoi of *532 on the globe, Play at
// x16: "I'm seeing ghosting there, but the ghosting detector isn't logging them". The scores above had that view
// at 1.39 against 1.36 for an even step and 1.39 for a tent of two, and the copies line at 0.15: none of them
// could tell his frames from better ones. They ask how far the eye's picture is from the motion's, point by
// point, and a contrast the exposure took from the picture weighs in them like a pattern that should not be
// there; the copies line looks under 4 CSS px. What an even exposure leaves of a thin line is a flat ribbon one
// step long, and its two hard ends are neither. So the frames themselves are read, in windows several steps
// wide: every wave of them that turns three quarters of a cycle or more in a frame, by how it really changes
// from frame to frame, weighed by the eye's sensitivity to that wave at that pace (Kelly 1979, Daly 1998). In
// the motion itself such a wave passes over 45 times a second and the eye does not see it; in the frames it
// stands, crawls or pulses. The count is in just-noticeable differences, for an eye at rest. What stands still in
// the window (the globe's outline) is taken off first, by the reference. The page's frames and each ideal
// shutter get the same reading. An ideal that fades is its own heights at the reference's snapshots (fadingTaps),
// each snapshot smeared by its own slot's flow: it follows the path the picture really took from snapshot to
// snapshot, and has no steps of its own. On that view, as the page stood that day (Chromium at the iPad's size),
// at Play x4, x8 and x16: the page 4.0, 7.6 and 12.6; with no exposure 38, 79 and 133; an even step 4.0, 7.6 and
// 12.3; and, made the first way (below), a step and a half 2.8, 4.8 and 7.7 and a tent of two 0.7, 1.5 and 2.2.
// And at x16 on the same globe, every print's frames an even step's: Clocks 11.6 (even step 11.1), Pebbles 3.8
// (3.7), Ripples 2.8 (2.5), Commas 1.1 (1.1).
//
// Four things the reading needs, each of which gave a wrong number first. What stands still is the reference's
// mean weighed by a Hann window in time, smeared for the page as its own flow smears it: a plain mean of sharp
// snapshots keeps every wave that turns a whole number of times between two of them, and taken off the page's
// frames it puts a standing pattern in. The windows are 256 CSS px or five steps wide: in a window of 64 px a
// block match finds flows a whole period of the print off. A window's flow is kept only if it is no faster than
// the fastest patch of the whole frame. And an ideal that fades follows the real path. The first ones were the
// even frame smeared by one more whole step along the window's one flow. On the globe at x16 the flow turns about
// 18 degrees from one window to the next; a straight smear a whole step long blurs lines the real motion leaves
// standing, and in the centre window the tent read 2.5 where a tent along the real path reads 4.2 to 4.6. The
// page's frames there, once the globe exposed a tent of two, read 5.2 and are that tent: rebuilt from the
// reference's snapshots, their weights at the slots are 0.008, 0.063, 0.123, 0.189, 0.232, 0.190, 0.124, 0.063
// and 0.008, with 0.5 % left over. The difference had been looked for in the globe's shutter for an hour and a
// half (its twelve stairs, its margin, its rule of rest: each cleared), and it was the yardstick's.
//
// What the count still gets wrong. A window has one flow. Where the picture's flow bends inside it, a thin line
// that runs along its own motion slides along itself: it is nearly still in the true motion too, the reading takes
// it for a ghost that stands, and every shutter reads high there (the bottom right quarter of his view at x16:
// the page 30.8, an even step 31.5, the tent 28.5; the top left: 7.8, 15.8 and 7.9). In the centre window that
// floor is 3 to 4.5 of the jnd above, so the tent's own ghosts are nearer 2.5 than 4.2, which is what the model
// says (2.1 to 2.4). Read a shutter against the ideals of the same window, never against a number from another
// view. The mend is not made (QUEUE.md): take from each wave the power the motion itself has at that pace, as
// the reference shows it.
//
// Where a patch does not slide as one piece. The motion between two of the reference's snapshots is filled in by
// smearing along the patch's one flow, and the ideal shutters are made the same way. Where the picture turns
// inside a patch, or part of it stands still (the globe's rim: the surface turns there, and the globe's outline
// does not move at all), that filling is a guess: it smears the still outline with the rest and the turning part
// the wrong way, the yardsticks agree with it, the page's true exposure does not, and the patch reads against the
// page whatever its shutter does (the Ripples at x16 on the globe, before and after their shutter was turned
// round: 0.71 and 0.69 against a camera's 0.38 over all twelve patches, 0.52 and 0.54 against 0.39 over the eight
// that slide; the patches at the rim read 1.0 to 1.4 in both, where the frames after, looked at, are a clean
// streak behind the picture). The print gives the score over the sliding patches (match gain 0.9 or more) on a
// line of its own when some do not; the copies line is biased the same way there, by the outline.
//
// Usage:
//   node tools/perf/motion-naturalness.mjs [--view <id>[,<id>…] | --hash '<hash>' [--drag vx,vy | --tap]]
//        [--device <id>] [--html <path>] [--out <dir>] [--keep] [--json <file>] [--pictures]
//        [--ideal none,box1,tent2,…] [--fingerprint] [--no-refine] [--ghosts-only]
//
//   --view         views of VIEWS below, by id (default: all of them); --hash measures any address instead,
//                  and --drag vx,vy drags it by that many CSS px a frame, or --tap clicks a generator on it
//                  (a view that plays needs neither)
//   --device       a screen of tools/lib/devices.mjs (default ipad-chrome)
//   --html         the built page (default docs/index.html)
//   --out          where the frames go, in a folder for each view (default: a new folder under the system's
//                  temporary one); without --keep the captured frames are deleted at the end
//   --json         everything measured, without pixels, for other tools
//   --pictures     percept-fix.png for each view: what the fixating eye sees in the fastest patch, the motion
//                  first, then the page, then each ideal
//   --ideal        the ideal shutters to score: none, box<frames>, trap<frames>, tent<frames>
//   --fingerprint  the exposure fit, in linear light and in sRGB values, for the three fastest patches
//   --no-refine    fit each display's lag to a whole slot (a quarter frame) only
//   --ghosts-only  the ghosts reading alone: the scores of the two eyes and the copies line are left out (they
//                  take most of the time)
//
// What it is not: it is Chromium at a device's size, drawn on this machine with a clock that never skips. It says
// how the page's frames look when every one of them is shown on time, and nothing of a device's own timing or of
// how WebKit draws. Pure parts are exported and tested without a browser (test/motion-naturalness.test.js).
//
// What changes by itself in a print. The two passes are in step on the clock as well as by Play's count (the line
// "sync by Play's progress" then names the slot the clock names, 35 on this timeline: a display frame is shown at
// its step's end, which is the end of the reference's slot before * 4 + 3), so what a print does by the clock alone (the
// Clocks' filling, the Ripples' rings) is at the same place in both, and the page is marked for leaving that
// change unexposed. The fluid is the exception: it is stepped once a draw, 60 times a second in one pass and 240
// in the other, so its dye differs between them and the Jets' own numbers cannot be read as a shutter's.
//
// A hand's drag. The page follows the hand through a filter stepped once a draw (pattern-gestures.js, DRAG_TAU), and
// the filter's steady lag is not the same at 60 Hz and at the reference's 240 Hz (14.7 ms and 20.0 ms for a mouse):
// at one instant of the clock the two passes are not at one pose, and set side by side by the clock every exposure
// read 0.3 of a frame ahead of where it was. So a drag is captured a third time, at the display's rate with the
// shutter off, and that pass's sharp frame says which reference slot has its pose ("sync by the picture"). The
// page's own count of each draw's step cannot do it: it leaves out a motion's first step, 10.6 px in one pass and
// 1.7 px in the other at 20 px a frame.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEVICES, contextOf } from '../lib/devices.mjs';
import { cardAtOnce, paneLacks } from '../lib/pane-ready.mjs';
import { loadPlaywright, resolveChromeBin, REPO_ROOT } from '../lib/playwright.mjs';
import { decodePng, encodeGreyPng } from '../lib/png.mjs';
import { servePage } from '../lib/serve.mjs';
import {
  blockMatch, exposureFit, eyeWeights, fineAlong, flickerError, flickerWeights, gaussian, ghostSeen, lightnessError, lumaPlane,
  perceptOf, planeWindow, shiftImage, smear, srgbEncode, toSrgbBytes,
} from '../lib/retina.mjs';

// The reference's slots in a frame. It has to stay 4. The page's pacer takes frames less than 3.6 ms apart for a
// burst and joins them into 60 Hz draws (src/vendor/motion/motion-60hz.js, observeTs), so a reference finer than
// 240 Hz (4.17 ms a slot) is drawn at 60 Hz without a word. checkReference() refuses a capture where that happened.
export const SLOTS_A_FRAME = 4;
export const FRAME_MS = 1000 / 60;

// One line of virtual time for both passes, in 60 Hz frames: warm | transition | the hand goes down | settle |
// capture. The reference turns to 240 Hz with no shutter at the transition. It captures from `before` frames
// earlier than the display pass, because the eye's window and a display's lag reach back, to `after` frames later.
// The transition is long enough for the page to have measured its display again in both passes (12 frames in the
// display pass; capturePass), with as much again of plain running before the hand goes down.
export const TIMELINE = Object.freeze({ warm: 90, transition: 24, settle: 14, before: 8, frames: 12, after: 4 });
/**
 * How many times the reference pass is told its tab came back, once for the display pass: the page holds Play for
 * twelve refreshes each time, a quarter as long at 240 Hz, and the two passes are to hold it for the same time
 * (capturePass). It is SLOTS_A_FRAME, and the transition is a whole number of frames for each.
 */
const HOLDS = SLOTS_A_FRAME;

/**
 * The views the tool knows by name: `hash` is the page's address, `drag` the CSS px a frame a hand drags it,
 * `tap` a click on a generator (the page then plays that generator's turn). The first six are the cases the
 * measure was made on (his notes of 11 Dec 2026: Play at 16x, the Clocks, Ripples at 8x). The rest are the sweep
 * (principle 0): the three geometries by the prints that have a shutter of their own or go through the pane's,
 * the sphere's other two charts, and a generator's click.
 */
export const VIEWS = Object.freeze([
  { id: 'clocks16', hash: 'k=532&print=clocks&marks=0&rate=16&play=1', about: 'Play at 16x, Clocks on the 532 globe' },
  { id: 'clocks4', hash: 'k=532&print=clocks&marks=0&rate=4&play=1', about: 'Play at 4x, Clocks on the 532 globe' },
  { id: 'ripples16', hash: 'k=532&print=waves&marks=0&rate=16&play=1', about: 'Play at 16x, Ripples on the 532 globe' },
  { id: 'ripples8-star532', hash: 'k=*532&print=waves&marks=0&rate=8&play=1', about: 'Play at 8x, Ripples on the *532 globe' },
  { id: 'voronoi16-532', hash: 'k=532&print=chain&marks=0&rate=16&play=1', about: 'Play at 16x, Voronoi on the 532 globe' },
  { id: 'voronoi442-drag20', hash: 'k=442&print=chain&marks=0', drag: [-20, 0], about: 'A drag of 20 px a frame to the left, Voronoi on the 442 plane' },
  { id: 'pebbles16-532', hash: 'k=532&print=pebbles&marks=0&rate=16&play=1', about: 'Play at 16x, Pebbles on the 532 globe' },
  { id: 'commas16-532', hash: 'k=532&print=commas&marks=0&rate=16&play=1', about: 'Play at 16x, Commas on the 532 globe' },
  { id: 'clocks16-peirce', hash: 'k=532&chart=peirce&print=clocks&marks=0&rate=16&play=1', about: 'Play at 16x, Clocks on 532 in the Peirce chart' },
  { id: 'clocks16-stereo', hash: 'k=532&chart=stereo&print=clocks&marks=0&rate=16&play=1', about: 'Play at 16x, Clocks on 532 in the stereographic chart' },
  { id: 'ripples16-peirce', hash: 'k=532&chart=peirce&print=waves&marks=0&rate=16&play=1', about: 'Play at 16x, Ripples on 532 in the Peirce chart' },
  { id: 'voronoi16-lee', hash: 'k=532&chart=lee&print=chain&marks=0&rate=16&play=1', about: "Play at 16x, Voronoi on 532 on Lee's triangle" },
  { id: 'clocks16-lee', hash: 'k=532&chart=lee&print=clocks&marks=0&rate=16&play=1', about: "Play at 16x, Clocks on 532 on Lee's triangle" },
  { id: 'ripples16-lee', hash: 'k=532&chart=lee&print=waves&marks=0&rate=16&play=1', about: "Play at 16x, Ripples on 532 on Lee's triangle" },
  { id: 'voronoi16-mercator', hash: 'k=532&chart=mercator&print=chain&marks=0&rate=16&play=1', about: "Play at 16x, Voronoi on 532 on Mercator's strip" },
  { id: 'clocks16-mercator', hash: 'k=532&chart=mercator&print=clocks&marks=0&rate=16&play=1', about: "Play at 16x, Clocks on 532 on Mercator's strip" },
  { id: 'ripples16-mercator', hash: 'k=532&chart=mercator&print=waves&marks=0&rate=16&play=1', about: "Play at 16x, Ripples on 532 on Mercator's strip" },
  { id: 'voronoi16-237', hash: 'k=237&print=chain&marks=0&rate=16&play=1', about: 'Play at 16x, Voronoi on the 237 disc' },
  { id: 'clocks16-237', hash: 'k=237&print=clocks&marks=0&rate=16&play=1', about: 'Play at 16x, Clocks on the 237 disc' },
  { id: 'ripples16-237', hash: 'k=237&print=waves&marks=0&rate=16&play=1', about: 'Play at 16x, Ripples on the 237 disc' },
  { id: 'pebbles16-237', hash: 'k=237&print=pebbles&marks=0&rate=16&play=1', about: 'Play at 16x, Pebbles on the 237 disc' },
  { id: 'voronoi16-442', hash: 'k=442&print=chain&marks=0&rate=16&play=1', about: 'Play at 16x, Voronoi on the 442 plane' },
  { id: 'clocks16-442', hash: 'k=442&print=clocks&marks=0&rate=16&play=1', about: 'Play at 16x, Clocks on the 442 plane' },
  { id: 'ripples16-442', hash: 'k=442&print=waves&marks=0&rate=16&play=1', about: 'Play at 16x, Ripples on the 442 plane' },
  // (the Waves, `fields`, since Wed 30 Dec 2026: nobody has read them yet, and their weight in src/ghost-model.js, PRINT_EDGES, is an estimate)
  { id: 'waves16-532', hash: 'k=532&print=fields&marks=0&rate=16&play=1', about: 'Play at 16x, Waves on the 532 globe' },
  { id: 'waves16-peirce', hash: 'k=532&chart=peirce&print=fields&marks=0&rate=16&play=1', about: 'Play at 16x, Waves on 532 in the Peirce chart' },
  { id: 'waves16-237', hash: 'k=237&print=fields&marks=0&rate=16&play=1', about: 'Play at 16x, Waves on the 237 disc' },
  { id: 'waves16-442', hash: 'k=442&print=fields&marks=0&rate=16&play=1', about: 'Play at 16x, Waves on the 442 plane' },
  { id: 'generator237', hash: 'k=237&print=chain', tap: true, about: "A generator's click (its turn), Voronoi on the 237 disc" },
].map((v) => Object.freeze(v)));

/** The ideal shutters scored when --ideal names none. */
export const IDEALS = Object.freeze(['none', 'box0.5', 'box1', 'trap1.5', 'tent2', 'box2']);

// ---------------------------------------------------------------------------------------------------------------
// The analysis: pure, on planes (tools/lib/retina.mjs)
// ---------------------------------------------------------------------------------------------------------------

/**
 * An ideal shutter by its name, as taps on the reference: [{ back, weight }], `back` slots before the frame's own
 * moment, the weights summing to 1. `none` is the snapshot of that moment. `box<f>`, `trap<f>` and `tent<f>` are
 * exposures of f frames that end there: even, with ramps of half a frame, and a triangle.
 */
export function idealTaps(kind, K = SLOTS_A_FRAME) {
  const taps = [], shape = /^(box|trap|tent)(\d+(?:\.\d+)?)$/.exec(kind);
  if (kind === 'none') taps.push({ back: 0, weight: 1 });
  else if (shape) {
    const frames = Number(shape[2]);
    for (let k = 0; k < frames * K; k++) {
      const u = (k + 0.5) / K;   // the tap's age, in frames
      const weight = shape[1] === 'box' ? 1 : shape[1] === 'tent' ? 1 - Math.abs(u / (frames / 2) - 1) : Math.min(1, u / 0.5, (frames - u) / 0.5);
      if (weight > 0) taps.push({ back: k, weight });
    }
  }
  if (!taps.length) throw new Error(`no such ideal shutter: ${kind} (none, box<frames>, trap<frames>, tent<frames>; for one, box1, trap1.5, tent2)`);
  const sum = taps.reduce((s, t) => s + t.weight, 0);
  for (const t of taps) t.weight /= sum;
  return taps;
}

/**
 * The taps of an exposure that fades, for the ghost reading: an even frame averaged once more over `soft` frames
 * behind it (exposure.js: a trapezoid, a tent of two at 1; over a whole frame at a time beyond that). Each tap is
 * the shape's own height at a slot's moment, `back` slots before the frame's own, the weights summing to 1: joined
 * by straight lines (each snapshot smeared twice by a slot's motion) they are the shape itself wherever its
 * corners fall on slots.
 */
export function fadingTaps(soft, K = SLOTS_A_FRAME) {
  // the shape by age u, in frames: the even frame is 1 from 0 to 1; averaged over p frames behind it, it is the
  // part of [u - p, u] that the frame before held. The first average is exact, the later ones summed on a fine grid.
  const fine = 64, top = 1 + soft, n = Math.round(top * K * fine), du = top / n;
  const first = Math.min(1, soft), clamp01 = (v) => Math.max(0, Math.min(1, v));
  let shape = Float64Array.from({ length: n + 1 }, (_, i) => (clamp01(i * du) - clamp01(i * du - first)) / first);
  for (let left = soft - first; left > 1e-9; left -= 1) {
    const p = Math.min(1, left), span = Math.max(1, Math.round(p / du)), area = new Float64Array(n + 1);
    for (let i = 1; i <= n; i++) area[i] = area[i - 1] + 0.5 * (shape[i - 1] + shape[i]) * du;
    shape = Float64Array.from({ length: n + 1 }, (_, i) => (area[i] - area[Math.max(0, i - span)]) / (span * du));
  }
  const taps = [];
  for (let k = 0; k * fine <= n; k++) if (shape[k * fine] > 1e-9) taps.push({ back: k, weight: shape[k * fine] });
  const sum = taps.reduce((q, t) => q + t.weight, 0);
  for (const t of taps) t.weight /= sum;
  return taps;
}

/**
 * Where each display frame stands on the reference's line of time, from what the page said at each capture
 * (`info`: [{ now, play }]). Play moves the picture by its own progress, which the two passes do not reach at the
 * same instant of the clock (the reference draws four times as often): so when Play runs in both, they are set
 * side by side by `orbiflow.play().done`, and otherwise by the virtual clock. A hand's drag is not at one pose at
 * one instant of the clock either: the page follows the hand through a filter stepped once a draw, whose steady
 * lag at 60 Hz is not its lag at the reference's rate (14.7 ms and 20.0 ms for a mouse on Sat 12 Dec 2026, which
 * read as an exposure centred 0.3 of a frame ahead of where it was). `shiftSlots` is how many slots after the
 * clock's the reference has the display's pose, as the pictures themselves say (poseShift): with it the passes are
 * set side by side by the picture. Throws when the display's frames are not inside the reference, or do not
 * advance K slots a frame.
 */
export function syncPasses(displayInfo, referenceInfo, K = SLOTS_A_FRAME, { shiftSlots = null } = {}) {
  const plays = (x) => !!(x && x.play && x.play.kind === 'go' && Number.isFinite(x.play.done));
  const byPlay = displayInfo.every(plays) && referenceInfo.every(plays);
  const byPicture = !byPlay && Number.isFinite(shiftSlots);
  const phase = (x) => (byPlay ? x.play.done : x.now);
  const slotOf = (ph) => {
    for (let i = 0; i + 1 < referenceInfo.length; i++) {
      const p0 = phase(referenceInfo[i]), p1 = phase(referenceInfo[i + 1]);
      if (ph >= p0 && ph <= p1) return i + (p1 > p0 ? (ph - p0) / (p1 - p0) : 0);
    }
    return NaN;
  };
  const slots = displayInfo.map((x) => slotOf(phase(x)) + (byPicture ? shiftSlots : 0));
  // where the clock alone has the display's frame 0: what a print does by the clock is in step only if this is the slot found
  let clockSlot0 = NaN;
  for (let i = 0; i + 1 < referenceInfo.length; i++) {
    const a = referenceInfo[i].now, b = referenceInfo[i + 1].now, t = displayInfo.length ? displayInfo[0].now : NaN;
    if (t >= a && t <= b) { clockSlot0 = i + (b > a ? (t - a) / (b - a) : 0); break; }
  }
  const by = byPlay ? "Play's progress" : byPicture ? 'the picture' : 'the clock';
  if (byPicture && !(slots[0] >= 0 && slots.at(-1) <= referenceInfo.length - 1)) {
    throw new Error(`the two passes do not meet: by the picture the display's frames run from slot ${slots[0].toFixed(2)} to ${slots.at(-1).toFixed(2)}, and the reference has ${referenceInfo.length}`);
  }
  if (!slots.length || !slots.every(Number.isFinite)) {
    throw new Error(`the two passes do not meet: by ${by} the display's frames run from ${phase(displayInfo[0])} to ${phase(displayInfo.at(-1))}, the reference's from ${phase(referenceInfo[0])} to ${phase(referenceInfo.at(-1))}`);
  }
  const slope = slots.length > 1 ? (slots.at(-1) - slots[0]) / (slots.length - 1) : K;
  if (Math.abs(slope - K) > 0.05) throw new Error(`the two passes do not keep one time: by ${by} a display frame is ${slope.toFixed(3)} reference slots, not ${K}`);
  return { by: byPlay ? 'play' : byPicture ? 'picture' : 'clock', slots, slot0: Math.round(slots[0]), slope, clockSlot0, ...(byPicture ? { shiftSlots } : {}) };
}

/**
 * Whether the reference really advanced in every slot, from what the page said at each capture: the pacer says it
 * draws at 60 x K Hz, the page drew in every slot, and Play's progress grew in every slot. Throws with what it
 * found otherwise: such a capture looks like a reference and is a 60 Hz film of the page. (A page that drew nothing
 * at all is at rest, and the error says that instead.)
 */
export function checkReference(referenceInfo, K = SLOTS_A_FRAME) {
  const hz = 60 * K, faults = [];
  // a page at rest draws nothing at all: that is no fault of the reference
  const draws = referenceInfo.map((x) => (x.motion ? x.motion.draws : NaN)).filter(Number.isFinite);
  if (draws.length > 1 && draws.at(-1) === draws[0]) throw new Error('nothing moves: the page drew nothing while the reference was captured (does the view play, or is it dragged?)');
  const said = referenceInfo.filter((x) => x.motion && Number.isFinite(x.motion.drawHz));
  const slow = said.find((x) => Math.abs(x.motion.drawHz - hz) > 0.02 * hz);
  if (slow) faults.push(`the page says it draws at ${slow.motion.drawHz} Hz, not ${hz}`);
  const stalled = (value) => {
    for (let i = 0; i + 1 < referenceInfo.length; i++) {
      const a = value(referenceInfo[i]), b = value(referenceInfo[i + 1]);
      if (Number.isFinite(a) && Number.isFinite(b) && !(b > a)) return i + 1;
    }
    return -1;
  };
  const noDraw = stalled((x) => (x.motion ? x.motion.draws : NaN));
  if (noDraw >= 0) faults.push(`no draw in slot ${noDraw}`);
  const plays = referenceInfo.every((x) => x.play && x.play.kind === 'go');
  const noPlay = plays ? stalled((x) => x.play.done) : -1;
  if (noPlay >= 0) faults.push(`Play did not move on in slot ${noPlay}`);
  if (faults.length) {
    throw new Error(`the reference did not advance in each of its ${K} slots a frame (${faults.join('; ')}). The page joins frames less than 3.6 ms apart into 60 Hz draws, so nothing finer than 240 Hz can be a reference.`);
  }
  return { drawHz: said.length ? said.at(-1).motion.drawHz : null, checked: { drawHz: said.length > 0, draws: referenceInfo.some((x) => x.motion && Number.isFinite(x.motion.draws)), play: plays } };
}

/**
 * Scores a 60 Hz display against the motion itself, for a fixating and for a tracking eye.
 *   display        planes, one for each 60 Hz frame, as the page drew them
 *   reference      planes, K for each frame, sharp: the motion
 *   slotOfFrame0   the reference slot that has display frame 0's pose (syncPasses gives it)
 *   K, frameMs     slots a frame, and a frame's length
 *   dpr, ppd       the planes' pixels to a CSS pixel, and the CSS pixels to a degree at the eye (45: an iPad at 50 cm)
 *   patch, margin  the side of a patch, and the border left out of each comparison, in CSS pixels
 *   stepPx         the largest motion expected, CSS px a frame, for the search of each patch's flow (0: 40)
 *   ideals         the ideal shutters to score beside the page (idealTaps)
 *   refine         fit each lag to an eighth of a slot after the whole slot (see `scoreOf` inside)
 *   pictures       also return what the fixating eye sees in the fastest patch
 * Frame n of the display is taken to be on the screen for the K slots from slot slotOfFrame0 + nK.
 * Returns the patches (their place, speed and flow), and for the page and each ideal the lag in frames and the
 * error of each eye: the rms difference in L* over the patches, the worst patch, and the patches a tracking eye
 * could be judged on; and `fine`, the copies a frame keeps along its motion (null where nothing goes fast enough). Throws when nothing moves, or when the reference does not move in every slot.
 */
export function analyzeSequences({
  display, reference, slotOfFrame0, K = SLOTS_A_FRAME, frameMs = FRAME_MS, dpr = 1, ppd = 45, patch = 96, margin = 8,
  stepPx = 0, ideals = IDEALS, maxPatches = 12, probes = 7, minLagFrames = -1, maxLagFrames = 3, maxTrackDeg = 60,
  refine = true, pictures = false, ghosts = true, ghostsOnly = false, ghostWindows = 3,
}) {
  const D = display, R = reference, N = D.length, A = slotOfFrame0;
  if (!N || !R.length) throw new Error('analyzeSequences: no frames');
  const FW = R[0].w, FH = R[0].h;
  if ([...D, ...R].some((p) => p.w !== FW || p.h !== FH)) throw new Error('analyzeSequences: the frames are not all of one size');
  const lastSlot = A + N * K - 1;   // the last slot the display's frames cover
  if (!Number.isInteger(A) || A < 0 || lastSlot >= R.length || lastSlot < 3 * K) {
    throw new Error(`analyzeSequences: the display's ${N} frames stand at reference slots ${A} to ${lastSlot}, and the reference has ${R.length}`);
  }
  const P = Math.round(patch * dpr), edge = Math.round(margin * dpr);
  if (P > FW || P > FH) throw new Error(`analyzeSequences: a patch of ${P} px does not fit a picture of ${FW} x ${FH}`);
  const sigma = 0.02 * ppd * dpr;   // the eye's own blur: 0.02 of a degree
  const slotMs = frameMs / K, weights = eyeWeights({ slotMs }), M = weights.length;
  const meanAgeMs = weights.reduce((s, w, a) => s + w * (a + 0.5), 0) * slotMs;
  // The eye's second channel, which answers change and not light (flickerWeights): judder and flicker are seen
  // through it. It is scored for the fixating eye only, at the lag the sustained channel chose.
  const flick = flickerWeights({ slotMs });
  const warnings = [];

  // ---- patches: a grid over the picture, and of it the patches where the picture moves
  const cols = Math.max(1, Math.floor((FW - 2 * edge) / P)), rows = Math.max(1, Math.floor((FH - 2 * edge) / P));
  const ox = Math.floor((FW - cols * P) / 2), oy = Math.floor((FH - rows * P) / 2);
  // how much a patch changed from one plane to another: the rms of the bytes' difference, 0 to 1
  const change = (a, b, win) => {
    let e = 0, n = 0;
    for (let y = 0; y < P; y += 2) for (let x = 0; x < P; x += 2) { const o = (win.y + y) * FW + win.x + x, d = (a.data[o] - b.data[o]) / 255; e += d * d; n++; }
    return Math.sqrt(e / n);
  };
  const grid = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const win = { x: ox + c * P, y: oy + r * P, w: P, h: P };
    grid.push({ c, r, win, energy: change(R[lastSlot], R[lastSlot - K], win) });
  }
  const active = grid.filter((p) => p.energy > 0.02).sort((a, b) => b.energy - a.energy).slice(0, maxPatches);
  if (!active.length) throw new Error('nothing moves: no patch of the reference changes over its last frame (does the view play, or is it dragged?)');

  // ---- the reference has to be a new picture in every slot. If the page joined its 240 Hz frames into 60 Hz
  // draws (SLOTS_A_FRAME above), three slots in four repeat the one before, and every score below would be of
  // a film that jumps.
  const moved = [];
  for (let s = lastSlot - 2 * K + 1; s <= lastSlot; s++) {
    let e = 0;
    for (const p of active) e += change(R[s], R[s - 1], p.win) ** 2;
    moved.push(Math.sqrt(e / active.length));
  }
  const least = Math.min(...moved), most = Math.max(...moved);
  if (least < 0.05 * most) {
    const s = lastSlot - 2 * K + 1 + moved.indexOf(least);
    throw new Error(`the reference does not move in every slot: slot ${s} repeats slot ${s - 1} where the others move (changes of the last ${2 * K} slots: ${moved.map((v) => v.toFixed(3)).join(' ')}). The page did not draw in each slot, or the motion stops there.`);
  }

  // ---- each patch's flow, in pixels a slot, from neighbouring snapshots of the reference: the middle of three
  const radius = Math.max(6, Math.ceil((stepPx > 0 ? stepPx * 1.25 : 40) * dpr / K) + 3);
  for (const p of active) {
    const three = [lastSlot - 1, lastSlot - 1 - K, lastSlot - 1 - 2 * K].map((i) => blockMatch(R[i], R[i + 1], p.win, radius));
    three.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
    const mid = three[1], v = Math.hypot(mid.dx, mid.dy);
    p.flow = [mid.dx, mid.dy];
    p.speed = v * K / dpr;   // CSS px a frame
    p.matchGain = mid.zero > 0 ? 1 - mid.cost / mid.zero : 0;
    // A percept is made on the patch and `pad` pixels around it, so that the smears, the blur and the shift of
    // a lag's fraction read the picture beside the patch and never a repeated edge; it is compared on the patch
    // less its margin.
    p.pad = Math.max(0, Math.ceil(v) + 2 + Math.ceil(3 * sigma) - edge);
    p.size = P + 2 * p.pad;
    p.wide = { x: p.win.x - p.pad, y: p.win.y - p.pad, w: p.size, h: p.size };
    // a tracking eye is judged where its track over the eye's window stays on the picture, up to a speed it can follow
    const reach = Math.max(M * v + edge, (M - 1) * v + p.pad + 1);
    const onPicture = p.win.x - reach > 0 && p.win.y - reach > 0 && p.win.x + P + reach < FW && p.win.y + P + reach < FH;
    p.tracked = onPicture && p.speed * (1000 / frameMs) / ppd <= maxTrackDeg;
    if (v > radius - 1.5) warnings.push(`patch ${p.c},${p.r} moves ${v.toFixed(1)} px a slot, the most the search looks for (${radius}): its flow may be more`);
  }

  // ---- what is on the screen in each slot of the eye's window before slot T
  const clampI = (i, n) => Math.min(n - 1, Math.max(0, i));
  const refAt = (i) => R[clampI(i, R.length)];
  const pageAt = (i) => D[clampI(Math.floor((i - A) / K), N)];
  const pageTerms = (T, w = weights) => Array.from(w, (weight, age) => ({ plane: pageAt(T - age), weight, age }));
  const refTerms = (T, w = weights) => Array.from(w, (weight, age) => ({ plane: refAt(T - age), weight, age }));
  // an ideal shutter: frame n is exposed from the reference over a window that ends at the frame's own moment
  const idealTerms = (taps) => (T, w = weights) => {
    const out = [];
    for (let age = 0; age < w.length; age++) {
      const end = A + clampI(Math.floor((T - age - A) / K), N) * K;
      for (const t of taps) out.push({ plane: refAt(end - t.back), weight: w[age] * t.weight, age });
    }
    return out;
  };
  const probeSlots = Array.from({ length: probes }, (_, j) => lastSlot - 3 * j);
  const minLag = Math.round(minLagFrames * K), maxLag = Math.round(maxLagFrames * K);
  if (probeSlots.at(-1) - M < A) warnings.push("the eye's window reaches before the first display frame");
  if (probeSlots.at(-1) - maxLag - M < 0) warnings.push(`the eye's window reaches ${M + maxLag - probeSlots.at(-1)} slots before the reference's first: capture more frames before`);
  if (lastSlot - minLag > R.length - 1) warnings.push(`the reference ends ${lastSlot - minLag - R.length + 1} slots short of the earliest lag tried: capture more frames after`);

  // what the eye sees of the motion at slot `at`; g is 0 for a fixating eye and 1 for one that tracks the patch's flow
  const motionSeen = new Map();
  const motionAt = (p, at, g) => {
    const key = `${p.c},${p.r},${at},${g}`;
    if (!motionSeen.has(key)) {
      let im = perceptOf(refTerms(at), { eye: [g * p.flow[0], g * p.flow[1]], win: p.wide });
      im = smear(im, p.size, p.size, (1 - g) * p.flow[0], (1 - g) * p.flow[1]);   // the motion between two snapshots
      motionSeen.set(key, gaussian(im, p.size, p.size, sigma));
    }
    return motionSeen.get(key);
  };
  const fastest = [...active].sort((a, b) => b.speed - a.speed)[0];
  // The flicker channel is read at K moments three slots apart, which are the K phases of a held frame (for the
  // K of 4 the tool uses), and its window is longer than the sustained one: the part of it that falls before the
  // display's first frame reads that frame again, which is right only while that part weighs next to nothing.
  const flickSlots = probeSlots.slice(0, K);
  { let early = 0; for (let age = Math.max(0, flickSlots.at(-1) - A + 1); age < flick.length; age++) early += Math.abs(flick[age]);
    if (early > 0.02) warnings.push(`the flicker channel's window reaches before the first display frame with ${(100 * early).toFixed(0)}% of its weight: capture more frames`); }
  const motionFlick = new Map();
  const motionFlickAt = (p, at) => {
    const key = `${p.c},${p.r},${at}`;
    if (!motionFlick.has(key)) {
      let im = perceptOf(refTerms(at, flick), { eye: [0, 0], win: p.wide });
      im = smear(im, p.size, p.size, p.flow[0], p.flow[1]);
      motionFlick.set(key, gaussian(im, p.size, p.size, sigma));
    }
    return motionFlick.get(key);
  };

  function scoreOf(name, termsOf, exposed) {
    const shownSeen = new Map();
    const shownAt = (p, at, g) => {
      const key = `${p.c},${p.r},${at},${g}`;
      if (!shownSeen.has(key)) {
        let im = perceptOf(termsOf(at), { eye: [g * p.flow[0], g * p.flow[1]], win: p.wide });
        // An ideal exposure is a sum of snapshots a slot apart: smeared along the flow by one slot's motion it
        // is the continuous exposure they stand for. (The page's own frames are taken as they are.)
        if (exposed) im = smear(im, p.size, p.size, p.flow[0], p.flow[1]);
        im = smear(im, p.size, p.size, g * p.flow[0], g * p.flow[1]);   // a tracking eye slips over a frame that is held
        shownSeen.set(key, gaussian(im, p.size, p.size, sigma));
      }
      return shownSeen.get(key);
    };
    // The display at slot T against the motion `lag + frac` slots earlier. A whole slot earlier is an earlier
    // snapshot. A fraction of a slot earlier is, where the picture slides, the same percept moved back along the
    // patch's flow by that fraction of it.
    const earlier = (p, at, g, frac) => (frac ? shiftImage(motionAt(p, at, g), p.size, p.size, frac * p.flow[0], frac * p.flow[1]) : motionAt(p, at, g));
    const apart = (p, T, g, lag, frac, p95 = true) => lightnessError(shownAt(p, T, g), earlier(p, T - lag, g, frac), p.size, p.size, p.pad + edge, { p95 });
    // the fixating eye's error at a lag, over some patches and moments: the root of the mean square
    const fitError = (lag, frac, ps, Ts) => {
      let s = 0;
      for (const p of ps) for (const T of Ts) { const e = apart(p, T, 0, lag, frac, false).rms; s += e * e; }
      return Math.sqrt(s / (ps.length * Ts.length));
    };
    // The lag is the one that makes the fixating eye's error least. First to a whole slot, over the four liveliest
    // patches at two moments.
    const fitP = active.slice(0, 4), fitT = [probeSlots[0], probeSlots[probeSlots.length >> 1]];
    let lag = 0, frac = 0, best = Infinity;
    for (let l = minLag; l <= maxLag; l++) { const e = fitError(l, 0, fitP, fitT); if (e < best) { best = e; lag = l; } }
    // Then (refine) to an eighth of a slot, up to a slot either side of that, one lag for every patch and both
    // eyes. A whole slot is a quarter of a frame: at 49 px a frame a lag that falls between two slots would leave
    // the display 6 px out of place, more than the difference between two good shutters. This fit is over every
    // patch and every moment the score below is made of, for two reasons that were measured. The two moments of
    // the first fit stand at two of a frame's four slots, and a held frame is older at the fourth than at the
    // first, so on them alone the lag comes out up to a quarter slot late. And where the picture does not slide
    // as one piece (ripples), a fraction fitted on four patches made the other eight worse: fitted on what is
    // scored, the fraction can only lower the score, since none at all is among those tried.
    // A fit that ends a whole slot from where it began has reached the end of what it looked at, and the least may
    // lie beyond: it is begun again from there (the Ripples at x16 on the globe: four patches said 3 slots, all of
    // them 4 and more), three times at most.
    if (refine) {
      let first = lag;
      for (let round = 0; round < 3; round++) {
        first = lag; frac = 0;
        best = fitError(first, 0, active, probeSlots);
        for (let k = 1; k <= 8; k++) for (const f of [-k / 8, k / 8]) {
          // a lag more than half a slot from the first fit is counted from the next snapshot, so that no shift is
          // of more than half a slot's motion
          const whole = first + (Math.abs(f) > 0.5 ? Math.sign(f) : 0), part = first + f - whole;
          if (whole < minLag || whole > maxLag) continue;
          const e = fitError(whole, part, active, probeSlots);
          if (e < best) { best = e; lag = whole; frac = part; }
        }
        if (Math.abs(lag + frac - first) < 1) break;
      }
      if (Math.abs(lag + frac - first) >= 1) warnings.push(`${name}: its lag moved a whole slot from the first fit three times over, as far as the fit looks`);
    }
    if (lag === minLag || lag === maxLag) warnings.push(`${name}: its lag is at the end of what was tried (${lag / K} frames)`);

    const out = { name, lagFrames: (lag + frac) / K, lagSlots: lag, lagFraction: frac, perPatch: [] };
    let sumFix = 0, sumTrack = 0, nTrack = 0, worst = 0, sumFlick = 0;
    const shift = (im, p) => (frac ? shiftImage(im, p.size, p.size, frac * p.flow[0], frac * p.flow[1]) : im);
    for (const p of active) {
      const row = { c: p.c, r: p.r, speed: p.speed };
      let s = 0, p95 = 0;
      for (const T of probeSlots) { const e = apart(p, T, 0, lag, frac); s += e.rms * e.rms; p95 = Math.max(p95, e.p95); }
      row.fix = Math.sqrt(s / probeSlots.length);
      row.fixP95 = p95;
      sumFix += s / probeSlots.length;
      worst = Math.max(worst, row.fix);
      if (p.tracked) {
        const few = probeSlots.slice(0, 3);
        s = 0;
        for (const T of few) { const e = apart(p, T, 1, lag, frac); s += e.rms * e.rms; }
        row.track = Math.sqrt(s / few.length);
        sumTrack += s / few.length; nTrack++;
      }
      // the flicker channel, fixating: the display's answer against the motion's, laid on the steady picture
      s = 0;
      for (const T of flickSlots) {
        let im = perceptOf(termsOf(T, flick), { eye: [0, 0], win: p.wide });
        if (exposed) im = smear(im, p.size, p.size, p.flow[0], p.flow[1]);
        im = gaussian(im, p.size, p.size, sigma);
        const e = flickerError(im, shift(motionFlickAt(p, T - lag), p), earlier(p, T - lag, 0, frac), p.size, p.size, p.pad + edge);
        s += e * e;
      }
      row.flick = Math.sqrt(s / flickSlots.length);
      sumFlick += s / flickSlots.length;
      out.perPatch.push(row);
    }
    out.fix = Math.sqrt(sumFix / active.length);
    out.fixWorst = worst;
    out.flick = Math.sqrt(sumFlick / active.length);
    out.track = nTrack ? Math.sqrt(sumTrack / nTrack) : null;
    out.trackN = nTrack;
    if (pictures) out.tile = { shown: shownAt(fastest, probeSlots[0], 0), motion: earlier(fastest, probeSlots[0] - lag, 0, frac) };
    return out;
  }

  // (with ghostsOnly the two eyes' scores are left out: they take most of the time)
  const displays = ghostsOnly ? [] : [scoreOf('page', pageTerms, false)];
  if (!ghostsOnly) for (const kind of ideals) displays.push(scoreOf(kind, idealTerms(idealTaps(kind, K)), kind !== 'none'));

  // ---- copies: the fine structure a frame keeps along its own motion (retina.mjs, fineAlong). The scores above
  // are of an eye that blurs 0.02 of a degree, which closes a comb finer than about 3 px: just what the taps of a
  // shutter leave when they stand apart (the Ripples of 83f1eae at x16, whose striations the scores could not
  // tell from an even smear). This reading is of a sharper eye (0.008 of a degree), on the display's last three
  // frames, in the patches whose step is long enough for an even exposure to have smoothed everything under
  // 4 CSS px along it, and whose flow was found. Beside it the same reading of a one-frame camera's frame (the K
  // snapshots, each smeared along the flow by a slot's motion) and of the sharp picture.
  const fineSigma = 0.008 * ppd * dpr, fineSpan = 4 * dpr;
  const finePatches = ghostsOnly ? [] : active.filter((p) => K * Math.hypot(p.flow[0], p.flow[1]) >= 3 * fineSpan && p.matchGain >= 0.5);
  let fine = null;
  if (finePatches.length) {
    const sums = { page: 0, box1: 0, none: 0 }, own = new Map(finePatches.map((p) => [p, { page: 0, box1: 0, none: 0, n: 0 }]));
    let count = 0;
    for (const n of [N - 1, N - 2, N - 3].filter((i) => i >= 0)) {
      const slot = A + n * K;
      for (const p of finePatches) {
        const v = Math.hypot(p.flow[0], p.flow[1]), ux = p.flow[0] / v, uy = p.flow[1] / v;
        const read = (im) => fineAlong(im, p.size, p.size, ux, uy, fineSpan, fineSigma, p.pad + edge);
        const camera = perceptOf(Array.from({ length: K }, (_, k) => ({ plane: refAt(slot - k), weight: 1 / K, age: k })), { win: p.wide });
        const got = { page: read(planeWindow(D[n], p.wide)) ** 2, box1: read(smear(camera, p.size, p.size, p.flow[0], p.flow[1])) ** 2, none: read(planeWindow(refAt(slot), p.wide)) ** 2 };
        const o = own.get(p);
        for (const k of ['page', 'box1', 'none']) { sums[k] += got[k]; o[k] += got[k]; }
        o.n++; count++;
      }
    }
    fine = {
      patches: finePatches.length, sigmaPx: fineSigma, spanPx: fineSpan, page: Math.sqrt(sums.page / count), box1: Math.sqrt(sums.box1 / count), none: Math.sqrt(sums.none / count),
      // each patch's own reading: where on the picture the copies are
      byPatch: finePatches.map((p) => { const o = own.get(p); return { c: p.c, r: p.r, page: Math.sqrt(o.page / o.n), box1: Math.sqrt(o.box1 / o.n), none: Math.sqrt(o.none / o.n) }; }),
    };
  }

  // ---- ghosts: what the frames show of detail that moves too fast for the frame rate (retina.mjs, ghostSeen; the
  // head of this file). Read in windows at least five steps wide, where the picture moves as one piece: the
  // fastest few. What stands still in a window is taken off: the mean of the reference over the capture, faded to
  // its ends in time (an even mean of twelve frames keeps a thirtieth of every wave that moves, which read as 5
  // jnd of standing ghost in each display), and smeared by a slot's motion as each display's snapshots are (the
  // reference is K sharp snapshots a frame, so its plain mean keeps whole every wave that turns K times a frame:
  // taken off the page's frames it put 4 jnd of standing ghost into them that no ideal got).
  let ghost = null;
  if (ghosts) {
    // (a window holds five steps of the fastest patch or more, so that a wave's turns a frame are told apart to a
    //  fifth; never under 256 px, where a window of the Voronoi held two lines and its flow was found a period off;
    //  never over 512, where the globe's surface no longer goes one way)
    const hz = 1000 / frameMs, topSpeed = Math.max(...active.map((p) => p.speed)), fastPx = topSpeed * dpr;
    let side = 256;
    while (side < 5 * fastPx && side < 512) side <<= 1;
    while (side > 64 && (side > FW || side > FH)) side >>= 1;
    const gcols = Math.max(1, Math.floor(FW / side)), grows = Math.max(1, Math.floor(FH / side));
    const gx = Math.floor((FW - gcols * side) / 2), gy = Math.floor((FH - grows * side) / 2);
    const sub = Math.min(P, side);
    const found = [];
    if (side <= FW && side <= FH) for (let r = 0; r < grows; r++) for (let c = 0; c < gcols; c++) {
      const win = { x: gx + c * side, y: gy + r * side, w: side, h: side };
      const mid = { x: win.x + ((side - sub) >> 1), y: win.y + ((side - sub) >> 1), w: sub, h: sub };
      if (change(R[lastSlot], R[lastSlot - K], { x: mid.x, y: mid.y }) <= 0.02 && sub === P) continue;
      const three = [lastSlot - 1, lastSlot - 1 - K, lastSlot - 1 - 2 * K].map((i) => blockMatch(R[i], R[i + 1], mid, radius));
      three.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
      const m = three[1], speed = Math.hypot(m.dx, m.dy) * K / dpr, matchGain = m.zero > 0 ? 1 - m.cost / m.zero : 0;
      // (a flow faster than every patch's is a match a period off, or at the end of the search)
      if (speed >= 2 && speed <= 1.15 * topSpeed + 1 && matchGain >= 0.5) found.push({ c, r, win, flow: [m.dx, m.dy], speed, matchGain });
    }
    // the fastest of those that slide as one piece; the others only when there are none
    const whole = found.filter((g) => g.matchGain >= 0.9);
    if (whole.length) found.splice(0, found.length, ...whole);
    found.sort((a, b) => b.speed - a.speed);
    const kinds = ideals.filter((k) => /^(none|(box|trap|tent)\d+(\.\d+)?)$/.test(k));
    const wins = [];
    for (const g of found.slice(0, ghostWindows)) {
      const cut = new Map();
      const at = (i) => { const k = clampI(i, R.length); if (!cut.has(k)) cut.set(k, planeWindow(R[k], g.win)); return cut.get(k); };
      const still = new Float32Array(side * side);
      {
        const span = lastSlot - A + 1;
        let sum = 0;
        for (let i = A; i <= lastSlot; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i - A + 0.5) / span), im = at(i); sum += w; for (let q = 0; q < still.length; q++) still[q] += w * im[q]; }
        for (let q = 0; q < still.length; q++) still[q] /= sum;
      }
      const stillShown = smear(still, side, side, g.flow[0], g.flow[1]);
      const step = [g.flow[0] * K, g.flow[1] * K], opts = { ppd: ppd * dpr, hz };
      const read = (frames, stood) => { const v = ghostSeen(frames, side, step, { ...opts, still: stood }); return { jnd: v.jnd, slow: v.slow, flicker: v.flicker }; };
      const row = { c: g.c, r: g.r, x: g.win.x, y: g.win.y, speed: g.speed, flow: g.flow, matchGain: g.matchGain, page: read(D.map((p) => planeWindow(p, g.win)), stillShown), ideals: {} };
      for (const kind of kinds) {
        // An ideal exposure of the window: `none` is the snapshot; a box is its snapshots, each smeared along the
        // flow by a slot's motion. One that fades (a trapezoid, a tent: the page's own family, exposure.js) is
        // the snapshots weighed by its shape (fadingTaps), each smeared twice by a slot's motion: straight lines
        // from one snapshot's height to the next, so it has no steps and follows the path the picture really
        // took, straight only for a slot at a time. (It was the even frame smeared again by a whole step along
        // the window's one flow. On the globe at Play x16 the flow turns 18 degrees across two windows; that
        // smear went across the lines that run along the motion and read 2.5 jnd where this reads 4.2 and the
        // page's own frames, a tent of two by their fit, 5.2.)
        const shape = /^(box|trap|tent)(\d+(?:\.\d+)?)$/.exec(kind);
        const soft = shape && shape[1] !== 'box' ? Number(shape[2]) - 1 : 0;
        const taps = kind === 'none' ? [{ back: 0, weight: 1 }] : soft > 0 ? fadingTaps(soft, K) : idealTaps(kind, K);
        const finish = (im) => {
          if (kind === 'none') return im;
          const out = smear(im, side, side, g.flow[0], g.flow[1]);
          return soft > 0 ? smear(out, side, side, g.flow[0], g.flow[1]) : out;
        };
        const frames = [];
        for (let n = 0; n < N; n++) {
          const end = A + n * K, acc = new Float32Array(side * side);
          for (const t of taps) { const im = at(end - t.back); for (let q = 0; q < acc.length; q++) acc[q] += t.weight * im[q]; }
          frames.push(finish(acc));
        }
        row.ideals[kind] = read(frames, kind === 'none' ? stillShown : finish(still));
      }
      wins.push(row);
    }
    if (wins.length) {
      const rms = (pick) => Math.sqrt(wins.reduce((sum, w) => sum + pick(w) ** 2, 0) / wins.length);
      ghost = {
        windowPx: side, windows: wins, page: rms((w) => w.page.jnd), pageSlow: rms((w) => w.page.slow),
        ideals: Object.fromEntries(kinds.map((k) => [k, rms((w) => w.ideals[k].jnd)])),
      };
    } else warnings.push('ghosts: no window of the picture moves as one piece (a step of 2 CSS px a frame or more, found again in the next snapshot)');
  }

  const result = {
    K, frames: N, slots: R.length, size: [FW, FH], dpr, patchPx: P, slotOfFrame0: A,
    eye: { slots: M, ms: M * slotMs, meanAgeMs, blurPx: sigma },
    searchRadius: radius,
    patches: active.map((p) => ({ c: p.c, r: p.r, x: p.win.x, y: p.win.y, speed: p.speed, flow: p.flow, matchGain: p.matchGain, tracked: p.tracked })),
    displays,
    fine,
    ghost,
    verdict: null,
    warnings,
  };
  const idealsScored = displays.slice(1);
  if (idealsScored.length) {
    const bestIdeal = idealsScored.reduce((a, b) => (b.fix < a.fix ? b : a));
    result.verdict = { ratio: bestIdeal.fix > 0 ? displays[0].fix / bestIdeal.fix : null, page: displays[0].fix, best: bestIdeal.name, bestFix: bestIdeal.fix };
  }
  if (pictures && displays.length) {
    // the tiles of a sheet: the motion as the page's lag sets it, then each display; each cut back to the patch
    const inner = (im) => { const o = new Float32Array(P * P), q = fastest; for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) o[y * P + x] = im[(y + q.pad) * q.size + x + q.pad]; return o; };
    result.pictures = {
      patch: { c: fastest.c, r: fastest.r, speed: fastest.speed }, slot: probeSlots[0], size: P,
      names: ['motion', ...displays.map((d) => d.name)],
      tiles: [inner(displays[0].tile.motion), ...displays.map((d) => inner(d.tile.shown))],
    };
  }
  for (const d of displays) delete d.tile;
  return result;
}

/**
 * The exposure one display frame was made with, read in one window of the picture: the frame is rebuilt from the
 * reference snapshots from `back` slots before its own moment to `fwd` after (exposureFit), once in linear light
 * and once in sRGB values. Both are blurred by `sigma` pixels first, which closes the gaps between snapshots a
 * slot apart. Returns for each space the weights by offset in slots, the centre in frames, the light kept, and the
 * residual. `past` is how far after `slot` the frame's own pose stands, in slots (a drag's passes are matched by the
 * picture, and its pose need not fall on a slot): the centre is counted from the pose.
 */
export function exposureFingerprint({ frame, reference, slot, win, sigma, K = SLOTS_A_FRAME, back = 3 * K, fwd = 2 * K, past = 0 }) {
  const offsets = [];
  for (let j = -back; j <= fwd; j++) if (slot + j >= 0 && slot + j < reference.length) offsets.push(j);
  const fitIn = (space) => {
    const prepared = (plane) => {
      const im = planeWindow(plane, win);
      if (space === 'srgb') for (let i = 0; i < im.length; i++) im[i] = srgbEncode(im[i]);
      return gaussian(im, win.w, win.h, sigma);
    };
    const fit = exposureFit(prepared(frame), offsets.map((j) => prepared(reference[slot + j])), offsets);
    return { weights: fit.weights, centreFrames: (fit.centre - past) / K, lightKept: fit.sum, residual: fit.residual };
  };
  return { slot, offsets, sigma, linear: fitIn('linear'), srgb: fitIn('srgb') };
}

/**
 * Where on the reference's line of time a sharp frame's pose stands: the frame (the page at the display's rate with
 * its shutter off) is rebuilt from the reference's snapshots about `slot`, and a sharp frame is one snapshot, or a
 * mix of two neighbours when its pose falls between them. Returns { slots, residual }: the pose stands `slots`
 * after `slot`. Null when the frame is no one pose of the reference's (the fit leaves a quarter of it, or its
 * weight is not on two neighbouring slots): the caller then keeps the clock.
 */
export function poseShift({ frame, reference, slot, win, sigma, K = SLOTS_A_FRAME, back = 2 * K, fwd = 2 * K }) {
  const fit = exposureFingerprint({ frame, reference, slot, win, sigma, K, back, fwd }).linear;
  const offsets = [];
  for (let j = -back; j <= fwd; j++) if (slot + j >= 0 && slot + j < reference.length) offsets.push(j);
  let best = 0;
  for (let i = 0; i + 1 < offsets.length; i++) best = Math.max(best, fit.weights[i] + fit.weights[i + 1]);
  const sum = fit.weights.reduce((q, w) => q + w, 0);
  if (!(fit.residual < 0.25) || !(sum > 0) || best < 0.85 * sum) return null;
  return { slots: fit.centreFrames * K, residual: fit.residual };
}

// ---------------------------------------------------------------------------------------------------------------
// The capture: the built page in a browser, on a virtual clock
// ---------------------------------------------------------------------------------------------------------------

/**
 * The virtual clock. It runs in the page before any of the page's scripts, and is written to be handed over as it
 * stands (it uses nothing from this file). Time, frames and timers are the tool's from then on: window.__gm.step
 * moves the clock on and runs what is due, so that a "frame" is whatever length the tool says, and both passes see
 * the very same instants.
 */
export function clockInit() {
  const real = performance.now.bind(performance);
  const RawMC = window.MessageChannel;
  const W = (window.__gm = { real, gls: [], errs: [] });
  // a WebGL canvas keeps its picture after it is shown, so that a screenshot finds it
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, opts, ...rest) {
    let nextOpts = opts;
    if (/webgl/i.test(String(kind))) nextOpts = Object.assign({}, opts || {}, { preserveDrawingBuffer: true });
    const c = origGetContext.call(this, kind, nextOpts, ...rest);
    if (c && /webgl/i.test(String(kind)) && !W.gls.includes(c)) W.gls.push(c);
    return c;
  };
  let now = 0, next = 1, rafs = [];
  const timers = new Map();
  const t0 = 1796000000000;
  performance.now = () => now;
  Date.now = () => t0 + now;
  // The Clocks read the frame's own time, document.timeline.currentTime, and not performance.now(). Left on the
  // real clock, their hands would stand at different angles in the two passes.
  try { Object.defineProperty(document.timeline, 'currentTime', { get: () => now, configurable: true }); } catch { /* an engine without it */ }
  window.requestAnimationFrame = (cb) => { const id = next++; rafs.push({ id, cb }); return id; };
  window.cancelAnimationFrame = (id) => { rafs = rafs.filter((r) => r.id !== id); };
  window.setTimeout = (cb, ms, ...a) => { const id = next++; timers.set(id, { at: now + Math.max(0, Number(ms) || 0), cb, a }); return id; };
  window.clearTimeout = (id) => { timers.delete(id); };
  window.setInterval = (cb, ms, ...a) => { const id = next++; const ev = Math.max(1, Number(ms) || 0); timers.set(id, { at: now + ev, cb, a, every: ev }); return id; };
  window.clearInterval = (id) => { timers.delete(id); };
  const run = (f, ...a) => { try { if (typeof f === 'function') f(...a); } catch (e) { W.errs.push(String((e && e.stack) || e)); } };
  // the timers that fall due, in order and each at its own time, then one frame at the end
  W.advance = (ms) => {
    const end = now + ms;
    for (let g = 0; g < 10000; g++) {
      let id = null, t = null;
      for (const [k, v] of timers) { if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; } }
      if (!t) break;
      now = Math.max(now, t.at);
      if (t.every) t.at += t.every; else timers.delete(id);
      run(t.cb, ...t.a);
    }
    now = end;
    const due = rafs; rafs = [];
    for (const r of due) run(r.cb, now);
  };
  const mine = new RawMC();
  let waiting = null;
  mine.port1.onmessage = () => { const w = waiting; waiting = null; if (w) w(); };
  const afterTasks = () => new Promise((r) => { waiting = r; mine.port2.postMessage(0); });
  const px = new Uint8Array(4);
  // one step: the clock moves on, the page's own tasks run, and every WebGL context finishes what it was given
  W.step = async (dtMs, before) => {
    if (before) before();
    W.advance(dtMs);
    await afterTasks(); await afterTasks();
    for (const gl of W.gls) { try { if (gl && !gl.isContextLost()) { gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } } catch { /* a lost context */ } }
  };
  // A drag along a straight line: where the pointer is depends on the virtual time alone, so the display pass and
  // the reference, which steps four times as often, drag the picture along the same path.
  W.drag = null;
  W.pointer = (type, x, y, buttons) => {
    const c2 = document.getElementById('c2');
    c2.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, buttons, isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  };
  W.stepDrag = async (dtMs) => {
    const d = W.drag;
    await W.step(dtMs, d ? () => { const t = now + dtMs - d.t0; W.pointer('pointermove', d.x0 + d.vx * t, d.y0 + d.vy * t, 1); } : null);
  };
}

const frameFile = (dir, pass, i) => path.join(dir, pass, `f${String(i).padStart(3, '0')}.png`);

// One pass over a view. `made` is told every file and folder this run makes, before it is made.
async function capturePass(browser, baseUrl, { hash, drag, tap, device, dir, reference, sharp = false, made, recordGhosts = false }) {
  const T = TIMELINE, sub = reference ? SLOTS_A_FRAME : 1, dt = FRAME_MS / sub;
  const ctx = await browser.newContext(contextOf(device));
  try {
    const page = await ctx.newPage();
    const logs = [];
    page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => logs.push(`pageerror ${String(e).slice(0, 300)}`));
    await page.addInitScript(cardAtOnce);
    await page.addInitScript(clockInit);
    await page.goto(`${baseUrl}#${hash}`, { waitUntil: 'load' });
    // The page comes up on the tool's clock: twelve frames, and more only if it has not read its address by then
    // (waiting on the page's own frames would wait for ever, they are the tool's to give).
    const up = await page.evaluate(async (ms) => {
      for (let i = 1; i <= 600; i++) {
        await window.__gm.step(ms);
        if (i >= 12 && window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig) return i;
      }
      return 0;
    }, FRAME_MS);
    if (!up) throw new Error(`the page did not come up at #${hash} (no orbiflow.state().sig after 600 frames)${logs.length ? `: ${logs[0]}` : ''}`);
    const stepN = (n, ms) => page.evaluate(async ({ n, ms }) => { for (let i = 0; i < n; i++) await window.__gm.stepDrag(ms); }, { n, ms });
    await stepN(T.warm, FRAME_MS);
    const lacks = await page.evaluate(paneLacks);
    if (lacks.length) throw new Error(`no picture to compare at #${hash}: the pane still waits for ${lacks.join(' and ')}`);
    const box = await page.evaluate(() => { const c = document.getElementById('c2'); const r = (c.parentElement || c).getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; });
    const build = await page.evaluate(() => String(window.__ORBIFLOW_BUILD__ || ''));
    // the two passes' common start: every time below is counted from here
    await page.evaluate(() => { window.__gm.t0 = performance.now(); });
    if (reference) {
      // No shutter, and a display of 240 Hz. The page takes its display's rate from the times of its frames, and
      // begins that measure again when the tab comes back to the front: the event makes it take the new rate
      // within the transition rather than hold 60 Hz.
      await page.evaluate(() => {
        window.orbiflow.motion.set({ shutter: 0 });
        window.orbiflow.motion.set({ rate: 'native' });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    } else {
      // (a sharp pass: the display's own rate with the shutter off, to see where the picture stands at each frame)
      await page.evaluate((off) => {
        if (off) window.orbiflow.motion.set({ shutter: 0 });
        document.dispatchEvent(new Event('visibilitychange'));
      }, sharp);
    }
    // The two passes hold Play for the same time. A tab that comes back measures its display again over twelve
    // refreshes and holds Play meanwhile, while what a print does by the clock alone (the Clocks' filling, the
    // Ripples' rings) goes on. Twelve refreshes are 200 ms at 60 Hz and 50 ms at 240 Hz, so the display pass is
    // given the event once and the reference HOLDS times, a quarter of the transition apart. (With the event in
    // the reference alone, as this stood until the morning of Sat 12 Dec 2026, the two passes matched by Play's
    // count stood three frames apart on the clock: a print's own change was compared with itself 50 ms later,
    // and every score of the Clocks and the Ripples carried that difference.)
    // And Play takes up again one draw after a hold ends: a draw is a frame in the display pass and a slot in the
    // reference, so with equal holds the reference's Play still stood sub - 1 slots (12.5 ms) ahead of the display's
    // on the clock. The tool's own check did not see it until later that morning: it looked for the display's frame
    // 0 at slot before * K, and the clock has it at before * K + sub - 1. Those 12.5 ms were most of what the page
    // seemed to lose by leaving a print's own change unexposed (the Clocks at x4: 1.85 for 1.52, beside a camera's
    // 1.51). So the reference's last hold is begun again `sub` slots in, which makes it sub - 1 slots longer (found
    // by trial: begun again 3, 4 and 5 slots in, Play's count named slot 34, 35 and 36, and the clock names 35).
    // analyzeCapture warns whenever the two do not name one slot.
    // (Since the night of Sat 12 Dec 2026 the pacer holds nothing while it measures: Play goes on from the first beat, by the
    // time that has gone by. The events below do no harm, a build from before needs them, and both name slot 35.)
    if (reference) {
      const each = (T.transition / HOLDS) * sub;
      for (let k = 0; k < HOLDS; k++) {
        if (k > 0) await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
        if (k < HOLDS - 1) { await stepN(each, dt); continue; }
        await stepN(sub, dt);
        await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
        await stepN(each - sub, dt);
      }
    } else await stepN(T.transition, dt);
    const notes = [];
    if (drag) {
      // the hand goes down so that it crosses the middle of the picture half way through the settle and the capture
      const span = T.settle + T.frames, far = span / 2 + T.after;   // frames from the middle to the reference's last
      if (Math.abs(drag[0]) * far > box.width / 2 || Math.abs(drag[1]) * far > box.height / 2) {
        notes.push(`a drag of ${drag.join(',')} px a frame takes the hand out of the picture (${Math.round(box.width)} x ${Math.round(box.height)} CSS px) before the capture ends: within it up to ${Math.floor(box.width / 2 / far)},${Math.floor(box.height / 2 / far)}`);
      }
      await page.evaluate(({ box, drag, span, frameMs }) => {
        const W = window.__gm, total = span * frameMs;
        const vx = drag[0] / frameMs, vy = drag[1] / frameMs;
        const x0 = box.x + box.width / 2 - vx * total / 2, y0 = box.y + box.height / 2 - vy * total / 2;
        W.pointer('pointerdown', x0, y0, 1);
        W.drag = { x0, y0, vx, vy, t0: performance.now() };
      }, { box, drag, span, frameMs: FRAME_MS });
    }
    let tapped = null;
    if (tap) {
      // A generator's click: the point of the picture the page calls playable, a turn before any other kind, the
      // nearest first. The page then plays that generator on the virtual clock, the same in both passes.
      tapped = await page.evaluate(() => {
        const o = window.orbiflow, r = document.getElementById('c2').getBoundingClientRect();
        let best = null;
        for (let gy = 0.15; gy <= 0.85; gy += 0.025) for (let gx = 0.15; gx <= 0.85; gx += 0.025) {
          const x = r.width * gx, y = r.height * gy;
          let h = null;
          try { h = o.playable(x, y); } catch { /* nothing to play there */ }
          if (h && (!best || (h.kind === 'turn') > (best.kind === 'turn') || (h.kind === best.kind && h.d < best.d))) best = { x, y, kind: h.kind, d: h.d };
        }
        if (!best) return null;
        window.__gm.pointer('pointerdown', r.left + best.x, r.top + best.y, 1);
        window.__gm.pointer('pointerup', r.left + best.x, r.top + best.y, 0);
        return best;
      });
      if (!tapped) throw new Error(`no generator to click at #${hash}: orbiflow.playable() found none over the picture`);
    }
    await stepN((reference ? T.settle - T.before : T.settle) * sub, dt);
    const count = reference ? (T.before + T.frames + T.after) * sub : T.frames;
    const passName = reference ? 'reference' : sharp ? 'sharp' : 'display';
    const passDir = path.join(dir, passName);
    made.folder(passDir);
    if (recordGhosts) await page.evaluate(() => {
      const o = window.orbiflow;
      if (o.skipLog.getEndpoint() !== '') throw new Error('Ghost comparison requires local episodes only');
      window.__gm.marker = o.skipLog.flush('marker');
      window.__gm.before = o.fidelity.get().ghost?.ghostFrames;
    });
    const info = [];
    for (let i = 0; i < count; i++) {
      // what the page says of itself right after the step: the passes are set side by side by it, and the page's
      // own meter is printed beside the tool's (motion.blurInfo() is the pane's word, with the Clocks' shutter
      // folded in: the Ripples and the fluid have shutters of their own that it does not speak for, so for them
      // the line reads "the pane's blur off, 0 taps" beside a ghost score that did count their shutter)
      const said = await page.evaluate(async (ms) => {
        await window.__gm.stepDrag(ms);
        const o = window.orbiflow, out = { now: performance.now() - window.__gm.t0 };
        const quiet = (f) => { try { return f(); } catch { return null; } };
        const pl = quiet(() => o.play());
        out.play = pl ? { done: pl.done, v: pl.v, laps: pl.laps, kind: pl.kind } : null;
        const mo = quiet(() => o.motion.get());
        out.motion = mo ? { rate: mo.rate, hz: mo.hz, div: mo.div, drawHz: mo.drawHz, shutter: mo.shutter, draws: mo.draws, blurredDraws: mo.blurredDraws } : null;
        const b = quiet(() => o.motion.blurInfo());
        out.blur = b ? { blurActive: !!b.blurActive, blurTaps: b.blurTaps || 0, effectiveTaps: b.effectiveTaps || 0, blurPasses: b.blurPasses || 0 } : null;
        const g = quiet(() => o.fidelity.get().ghost);
        out.ghost = g ? { score: g.score, maxScore: g.maxScore, grade: g.grade, stepPx: g.stepPx, copies: g.copies, shutterCoveredPct: g.shutterCoveredPct } : null;
        const c = quiet(() => o.clocks());
        out.clocks = c ? { on: c.on, baked: c.baked, shutter: c.shutter, why: c.why } : null;
        out.errs = window.__gm.errs.slice(0, 3);
        return out;
      }, dt);
      info.push(said);
      const file = frameFile(dir, passName, i);
      made.file(file);
      await page.screenshot({ path: file, clip: box });
    }
    const counts = recordGhosts ? await page.evaluate(() => {
      const o = window.orbiflow, gm = window.__gm;
      const ghosts = o.fidelity.get().ghost?.ghostFrames - gm.before;
      o.skipLog.flush('marker');
      const log = o.skipLog.list(), i = log.lastIndexOf(gm.marker);
      if (i < 0 || !gm.marker) throw new Error('Ghost comparison lost the start of the capture');
      const reports = log.slice(i + 1);
      const total = key => reports.reduce((n, ep) => n + ep[key], 0);
      const state = o.state();
      return { ghosts, reported: total('ghostFrames'), samples: total('ghostSamples'),
        lostDetail: reports.some(ep => ep.ghostLostDetail), frames: total('frames'), sig: state.sig,
        print: state.print, chart: state.chart, pane: state.main };
    }) : null;
    return { sub, shutter: reference || sharp ? 0 : null, native: reference, count, box, build, notes, logs: logs.slice(0, 8), info,
      ...(tapped ? { tapped } : {}), ...(counts ? { counts } : {}) };
  } finally {
    await ctx.close();
  }
}

/**
 * Captures both passes of a view into `dir` (display/ and reference/, f000.png onward) and returns the manifest:
 * the view, the line of time, and for each pass the picture's box and what the page said at every frame.
 */
export async function captureView(browser, baseUrl, { view, device, dir, made, recordGhosts = false }) {
  const started = Date.now(), T = TIMELINE;
  const manifest = {
    id: view.id, hash: view.hash, drag: view.drag || null, tap: !!view.tap, device: device.id, K: SLOTS_A_FRAME, nFrames: T.frames, frameMs: FRAME_MS,
    warm: T.warm, transition: T.transition, settle: T.settle, before: T.before, after: T.after, passes: {},
  };
  manifest.passes.display = await capturePass(browser, baseUrl, { hash: view.hash, drag: view.drag, tap: view.tap, device, dir, reference: false, made, recordGhosts });
  manifest.passes.reference = await capturePass(browser, baseUrl, { hash: view.hash, drag: view.drag, tap: view.tap, device, dir, reference: true, made });
  // A hand's drag once more, at the display's rate with the shutter off: the page follows the hand through a filter
  // whose lag is not the same at the two rates, so the clock does not say which reference slot has a display frame's
  // pose. A sharp frame says it itself (poseShift).
  // Meter checks also need the actual unexposed frames at 60 Hz, not just an ideal shutter.
  if (view.drag || recordGhosts) manifest.passes.sharp = await capturePass(browser, baseUrl, { hash: view.hash, drag: view.drag, tap: view.tap, device, dir, reference: false, sharp: true, made, recordGhosts });
  manifest.build = manifest.passes.display.build;
  manifest.captureSec = (Date.now() - started) / 1000;
  return manifest;
}

/**
 * Analyses a capture: the frames in `dir` and its manifest. Returns the two passes set side by side (sync), the
 * scores (analysis), the page's own meter at the last display frame, and with `fingerprint` the exposure fit of
 * the three fastest patches.
 */
export function analyzeCapture(dir, manifest, { ideals = IDEALS, refine = true, pictures = false, fingerprint = false, ghosts = true, ghostsOnly = false, sharpDisplay = false } = {}) {
  const display = sharpDisplay ? 'sharp' : 'display';
  const K = manifest.K, shown = manifest.passes[display], ref = manifest.passes.reference;
  const reference = checkReference(ref.info, K);
  const load = (pass, i) => { const img = decodePng(fs.readFileSync(frameFile(dir, pass, i))); return lumaPlane(img.rgba, img.width, img.height); };
  const D = shown.info.map((_, i) => load(display, i)), R = ref.info.map((_, i) => load('reference', i));
  const dpr = R[0].w / ref.box.width;
  // a drag: which reference slot has the display's pose, by a sharp frame of the same drag at the display's rate
  let shiftSlots = null;
  const unmatched = [];
  const sharp = manifest.passes.sharp;
  if (sharp && manifest.drag) {
    const clock = syncPasses(shown.info, ref.info, K);
    const n = Math.max(0, sharp.info.length - 4), slot = Math.round(clock.slots[n]), S = load('sharp', n);
    const side = Math.floor(Math.min(S.w, S.h) / 3), win = { x: (S.w - side) >> 1, y: (S.h - side) >> 1, w: side, h: side };
    const got = clock.by === 'clock' ? poseShift({ frame: S, reference: R, slot, K, win, sigma: Math.max(1, 0.4 * Math.hypot(manifest.drag[0], manifest.drag[1]) * dpr / K) }) : null;
    if (got) shiftSlots = got.slots + (slot - clock.slots[n]);
    else if (clock.by === 'clock') unmatched.push("the sharp pass of the drag is no one pose of the reference's: the passes are set side by side by the clock, and the fitted centres carry the difference of the hand filter's lag between them");
  }
  const sync = syncPasses(shown.info, ref.info, K, { shiftSlots });
  const stepPx = Math.max(0, ...shown.info.map((x) => (x.ghost && x.ghost.stepPx) || 0));
  const analysis = analyzeSequences({ display: D, reference: R, slotOfFrame0: sync.slot0, K, frameMs: manifest.frameMs, dpr, stepPx, ideals, refine, pictures, ghosts, ghostsOnly });
  const last = shown.info.at(-1);
  const meter = {
    ghostScore: last.ghost ? last.ghost.score : null, grade: last.ghost ? last.ghost.grade : null, stepPx: last.ghost ? last.ghost.stepPx : null,
    blurActive: last.blur ? last.blur.blurActive : null, taps: last.blur ? (last.blur.blurTaps ?? null) : null,
    effectiveTaps: last.blur ? (last.blur.effectiveTaps ?? null) : null, clocks: last.clocks || null,
  };
  // the display's frames should stand on the reference's slots: both passes step through the same instants
  const offSlots = Math.max(...sync.slots.map((s) => Math.abs(s - Math.round(s))));
  // ... and at the same instants of the clock: the display's frame 0 has its slot by the clock (syncPasses,
  // clockSlot0). Set side by side by Play's count or by the picture anywhere else, the passes differ on the clock
  // by the rest, and what a print does by the clock alone is compared with itself that much later.
  const clockSlots = sync.by !== 'clock' && Number.isFinite(sync.clockSlot0) ? sync.slots[0] - sync.clockSlot0 : 0;
  const matchedBy = sync.by === 'picture' ? "the picture (the page follows the hand through a filter whose lag is not the same at 60 Hz and at the reference's rate)" : "Play's count";
  const out = {
    sync, reference, stepPx, analysis, meter,
    notes: [...new Set([
      ...(shown.notes || []), ...(ref.notes || []), ...unmatched,
      ...(offSlots > 0.05 ? [`the display's frames stand up to ${offSlots.toFixed(2)} of a slot off the reference's slots: the lag takes that up, and the exposure fit counts its centre from the frame's own pose`] : []),
      ...(Math.abs(clockSlots) > 0.25 ? [`matched by ${matchedBy} the two passes stand ${Math.abs(clockSlots).toFixed(1)} slots (${(Math.abs(clockSlots) * manifest.frameMs / K).toFixed(0)} ms) apart on the clock: what this print does by the clock alone is compared with itself that much later, and the page's scores carry it`] : []),
    ])],
    pageErrors: [...new Set([...shown.info, ...ref.info].flatMap((x) => x.errs || []))].slice(0, 5),
    logs: [...(shown.logs || []), ...(ref.logs || [])].slice(0, 8),
  };
  if (fingerprint && !ghostsOnly) {
    // a frame late in the capture that still has two frames of reference after it
    const n = Math.max(0, D.length - 4), slot = Math.round(sync.slots[n]), past = sync.slots[n] - slot;
    out.fingerprint = [...analysis.patches].sort((a, b) => b.speed - a.speed).slice(0, 3).map((p) => ({
      c: p.c, r: p.r, speed: p.speed, frame: n, slot, past,
      // the blur: 0.4 of the patch's motion in a slot, which joins neighbouring snapshots and keeps them apart
      ...exposureFingerprint({ frame: D[n], reference: R, slot, past, K, win: { x: p.x, y: p.y, w: analysis.patchPx, h: analysis.patchPx }, sigma: Math.max(1, 0.4 * Math.hypot(p.flow[0], p.flow[1])) }),
    }));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The command
// ---------------------------------------------------------------------------------------------------------------

const USAGE = `usage: node tools/perf/motion-naturalness.mjs [--view <id>[,<id>…] | --hash '<hash>' [--drag vx,vy | --tap]]
         [--device <id>] [--html <path>] [--out <dir>] [--keep] [--json <file>] [--pictures]
         [--ideal none,box1,tent2,…] [--fingerprint] [--no-refine] [--ghosts-only]
views:   ${VIEWS.map((v) => `${v.id.padEnd(18)} ${v.about}`).join('\n         ')}
devices: ${DEVICES.map((d) => d.id).join(', ')}`;

/** The command line as options; throws with a sentence on anything it does not know. */
export function parseArgs(argv) {
  const o = { views: null, hash: null, drag: null, tap: false, device: 'ipad-chrome', html: path.join(REPO_ROOT, 'docs', 'index.html'), out: null, keep: false, json: null, pictures: false, ideals: [...IDEALS], fingerprint: false, refine: true, ghostsOnly: false, help: false };
  const pair = (s) => { const v = String(s).split(',').map(Number); if (v.length !== 2 || !v.every(Number.isFinite)) throw new Error(`--drag takes two numbers, vx,vy: ${s}`); return v; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i]; };
    if (a === '--view') o.views = value().split(',').filter(Boolean);
    else if (a === '--hash') o.hash = value().replace(/^#/, '');
    else if (a === '--drag') o.drag = pair(value());
    else if (a === '--tap') o.tap = true;
    else if (a === '--device') o.device = value();
    else if (a === '--html') o.html = path.resolve(value());
    else if (a === '--out') o.out = path.resolve(value());
    else if (a === '--json') o.json = path.resolve(value());
    else if (a === '--ideal') o.ideals = value().split(',').filter(Boolean);
    else if (a === '--keep') o.keep = true;
    else if (a === '--pictures') o.pictures = true;
    else if (a === '--fingerprint') o.fingerprint = true;
    else if (a === '--no-refine') o.refine = false;
    else if (a === '--ghosts-only') o.ghostsOnly = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (o.views && o.hash) throw new Error('--view and --hash are two ways to say what to measure: give one');
  if (o.drag && !o.hash) throw new Error('--drag goes with --hash (a view of the list has its own drag)');
  if (o.tap && !o.hash) throw new Error('--tap goes with --hash (a view of the list has its own click)');
  if (o.tap && o.drag) throw new Error('--tap and --drag are two ways to move the picture: give one');
  for (const kind of o.ideals) idealTaps(kind);
  if (!DEVICES.some((d) => d.id === o.device)) throw new Error(`no such device: ${o.device} (${DEVICES.map((d) => d.id).join(', ')})`);
  if (o.hash) o.list = [{ id: 'custom', hash: o.hash, ...(o.drag ? { drag: o.drag } : {}), ...(o.tap ? { tap: true } : {}), about: `#${o.hash}` }];
  else if (!o.views || o.views.includes('all')) o.list = [...VIEWS];
  else o.list = o.views.map((id) => { const v = VIEWS.find((x) => x.id === id); if (!v) throw new Error(`no such view: ${id} (${VIEWS.map((x) => x.id).join(', ')})`); return v; });
  return o;
}

const num = (v, digits = 2, width = 6) => (v === null || v === undefined || !Number.isFinite(v) ? 'n/a' : v.toFixed(digits)).padStart(width);

/** The lines the command prints for one view, from what analyzeCapture returned. */
/** The match gain from which a patch is taken to slide as one piece (1 is a pure slide). */
export const SLIDES = 0.9;

/**
 * The fixating eye's score over the patches that slide as one piece. The motion between two of the reference's
 * snapshots is filled in by smearing along a patch's one flow, and the ideal shutters are made the same way: where
 * the picture turns or spreads inside a patch (a globe's rim, a ring that grows) that filling is a guess, the
 * yardsticks agree with it and the page's true exposure does not, so such a patch reads against the page. Returns
 * null when every patch slides, or none does; else { gain, patches, of, displays: [{ name, fix }] }, each `fix` the
 * root of the mean square over those patches, as the whole score is over all of them.
 */
export function slidingScores(analysis, gain = SLIDES) {
  const rows = analysis.displays[0] ? analysis.displays[0].perPatch : [];
  const scored = new Set(rows.map((r) => `${r.c},${r.r}`));
  const keep = new Set(analysis.patches.filter((p) => p.matchGain >= gain && scored.has(`${p.c},${p.r}`)).map((p) => `${p.c},${p.r}`));
  if (!keep.size || keep.size === scored.size) return null;
  const displays = analysis.displays.map((d) => {
    const xs = d.perPatch.filter((r) => keep.has(`${r.c},${r.r}`)).map((r) => r.fix);
    return { name: d.name, fix: Math.sqrt(xs.reduce((sum, x) => sum + x * x, 0) / xs.length) };
  });
  return { gain, patches: keep.size, of: scored.size, displays };
}

export function reportLines(res) {
  const a = res.analysis, lines = [];
  lines.push(`sync by ${res.sync.by === 'play' ? "Play's progress" : res.sync.by === 'picture' ? 'the picture (a sharp pass of the same drag)' : 'the clock'}: display frame 0 at reference slot ${res.sync.slots[0].toFixed(2)}, ${res.sync.slope.toFixed(3)} slots a frame (K = ${a.K}); the reference draws at ${res.reference.drawHz ?? '?'} Hz`);
  lines.push(`frames ${a.size[0]}x${a.size[1]} at ${+a.dpr.toFixed(2)} px a CSS px, ${a.frames} of the display and ${a.slots} of the reference; eye window ${a.eye.slots} slots (${a.eye.ms.toFixed(0)} ms, mean age ${a.eye.meanAgeMs.toFixed(1)} ms)`);
  lines.push(`page's own step ${res.stepPx.toFixed(1)} CSS px/frame; search radius ${a.searchRadius} px/slot`);
  lines.push(`patches (col,row: CSS px/frame, match gain): ${a.patches.map((p) => `${p.c},${p.r}: ${p.speed.toFixed(1)} (${p.matchGain.toFixed(2)})`).join(' | ')}`);
  lines.push('');
  if (a.displays.length) lines.push('display      lag (frames)   fixating eye: rms dL* / worst patch   its flicker channel   tracking eye: rms dL* (patches)');
  for (const d of a.displays) lines.push(`${d.name.padEnd(12)} ${num(d.lagFrames)}          ${num(d.fix)} / ${num(d.fixWorst)}                       ${num(d.flick)}                ${num(d.track)} (${d.trackN})`);
  const slid = slidingScores(a);
  if (slid) lines.push(`where the picture slides as one piece (${slid.patches} of ${slid.of} patches, match gain ${slid.gain} or more), the fixating eye: ${slid.displays.map((d) => `${d.name} ${num(d.fix, 2, 0)}`).join(', ')}; in the other patches the yardsticks are a guess`);
  if (a.fine) {
    // where they are: one patch at the rim of a globe can carry the whole reading, and there the yardstick is a guess
    const over = (a.fine.byPatch || []).filter((b) => b.page > 1.5 * b.box1 + 0.05).sort((x, y) => y.page - x.page);
    const where = !a.fine.byPatch ? '' : over.length ? `; ${over.length} of ${a.fine.patches} patches ${over.length === 1 ? 'keeps' : 'keep'} over one and a half times the camera's (the worst, ${over[0].c},${over[0].r}: ${over[0].page.toFixed(2)} against ${over[0].box1.toFixed(2)})` : "; no patch keeps over one and a half times the camera's";
    lines.push(`copies: the fine structure left along the motion (rms dL*, a sharp eye, under 4 CSS px; ${a.fine.patches} patches): page ${num(a.fine.page, 2, 0)}, a one-frame camera ${num(a.fine.box1, 2, 0)}, a sharp frame ${num(a.fine.none, 2, 0)}${where}`);
  }
  if (a.ghost) {
    const g = a.ghost, kinds = Object.keys(g.ideals);
    lines.push(`ghosts: what an eye at rest sees of detail too fast for the frame rate (jnd; ${g.windows.length} window${g.windows.length === 1 ? '' : 's'} of ${Math.round(g.windowPx / a.dpr)} CSS px): page ${num(g.page, 1, 0)} (${num(g.pageSlow, 1, 0)} of it standing, crawling or pulsing up to 12 Hz)${kinds.length ? '; ' + kinds.map((k) => `${k} ${num(g.ideals[k], 1, 0)}`).join(', ') : ''}`);
    for (const w of g.windows) lines.push(`  window ${w.c},${w.r} (${w.speed.toFixed(1)} CSS px/frame, match gain ${w.matchGain.toFixed(2)}): page ${num(w.page.jnd, 1, 0)}${kinds.length ? '; ' + kinds.map((k) => `${k} ${num(w.ideals[k].jnd, 1, 0)}`).join(', ') : ''}`);
  }
  const m = res.meter;
  lines.push(`page's meter at the last display frame: ghost score ${num(m.ghostScore, 3, 0)} (${m.grade ?? 'n/a'}), step ${num(m.stepPx, 1, 0)} px, the pane's blur ${m.blurActive === null ? 'n/a' : m.blurActive ? 'on' : 'off'}, ${m.taps ?? 'n/a'} taps`);
  for (const f of res.fingerprint || []) {
    lines.push(`exposure of display frame ${f.frame} in patch ${f.c},${f.r} (${f.speed.toFixed(1)} CSS px/frame), rebuilt from reference slots ${f.offsets[0]} to +${f.offsets.at(-1)} about its own (weights by slot, 0 = ${Math.abs(f.past || 0) > 0.01 ? `the slot ${Math.abs(f.past).toFixed(2)} of a slot ${f.past > 0 ? 'before' : 'after'} the frame's own pose, from which the centre is counted` : "the frame's own pose"}):`);
    for (const [label, s] of [['linear light', f.linear], ['sRGB values ', f.srgb]]) {
      const shown = f.offsets.map((j, i) => [j, s.weights[i]]).filter(([, w]) => w >= 0.005).map(([j, w]) => `${j}:${w.toFixed(2)}`).join(' ');
      lines.push(`  ${label}: ${shown}; centre ${s.centreFrames.toFixed(2)} frames, light kept ${s.lightKept.toFixed(2)}, residual ${(100 * s.residual).toFixed(1)} %`);
    }
  }
  if (a.verdict) lines.push(`verdict: the page's fixating error is ${num(a.verdict.ratio, 2, 0)} x the best ideal's (${a.verdict.page.toFixed(2)} against ${a.verdict.best}: ${a.verdict.bestFix.toFixed(2)})`);
  for (const w of [...res.notes, ...a.warnings]) lines.push(`warning: ${w}`);
  for (const e of res.pageErrors) lines.push(`the page threw: ${e.split('\n')[0]}`);
  for (const l of res.logs) lines.push(`the page's console: ${l}`);
  return lines;
}

/**
 * What a run made, so that nothing else is ever deleted: `file` notes a frame it is about to write, `folder` makes
 * a folder and notes it if it was not there, `made` notes one it made by other means. `clear` deletes the noted
 * files, then each noted folder that is empty by then, and no path that was not noted.
 */
export function makeLedger() {
  const files = [], folders = [];
  return {
    file: (f) => { files.push(f); },
    folder: (d) => { if (!fs.existsSync(d)) { fs.mkdirSync(d, { recursive: true }); folders.push(d); } },
    made: (d) => { folders.push(d); },
    clear: () => {
      for (const f of files) { try { fs.unlinkSync(f); } catch { /* never written */ } }
      for (const d of [...folders].reverse()) { try { fs.rmdirSync(d); } catch { /* something else is in it */ } }
    },
  };
}

async function main() {
  let o;
  try { o = parseArgs(process.argv.slice(2)); } catch (err) { console.error(`${err.message}\n\n${USAGE}`); process.exit(2); }
  if (o.help) { console.log(USAGE); return; }
  if (!fs.existsSync(o.html)) { console.error(`no built page at ${o.html}: build it (npm run build), or name one with --html`); process.exit(2); }
  const device = DEVICES.find((d) => d.id === o.device);
  const htmlBuf = fs.readFileSync(o.html);
  const made = makeLedger();
  let outDir = o.out;
  if (outDir) made.folder(outDir);
  else { outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-naturalness-')); made.made(outDir); }
  const { server, origin } = await servePage(htmlBuf, { headers: { 'Cache-Control': 'no-store' } });
  const baseUrl = `${origin}/`;
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ headless: true, executablePath: resolveChromeBin(), args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const report = { tool: 'motion-naturalness', html: o.html, device: { id: device.id, viewport: device.viewport, dpr: device.dpr }, K: SLOTS_A_FRAME, timeline: TIMELINE, refine: o.refine, ideals: o.ideals, views: [] };
  let failed = 0;
  try {
    for (const view of o.list) {
      const dir = path.join(outDir, view.id), entry = { id: view.id, hash: view.hash, drag: view.drag || null, about: view.about };
      report.views.push(entry);
      console.log(`== ${view.id}: ${view.about}  (#${view.hash}${view.drag ? `, drag ${view.drag.join(',')}` : ''}; ${device.name}, ${device.viewport.width}x${device.viewport.height})`);
      try {
        made.folder(dir);
        const manifest = await captureView(browser, baseUrl, { view, device, dir, made });
        const t0 = Date.now();
        const res = analyzeCapture(dir, manifest, { ideals: o.ideals, refine: o.refine, pictures: o.pictures, fingerprint: o.fingerprint, ghostsOnly: o.ghostsOnly });
        const sheet = res.analysis.pictures;
        delete res.analysis.pictures;   // pixels: for the sheet, never for the JSON
        Object.assign(entry, { build: manifest.build, box: manifest.passes.display.box, captureSec: manifest.captureSec, analyzeSec: (Date.now() - t0) / 1000, ...res, passes: { display: manifest.passes.display.info, reference: manifest.passes.reference.info } });
        for (const line of reportLines(res)) console.log(line);
        if (sheet) {
          const gap = 4, S = sheet.size, W = S * sheet.tiles.length + gap * (sheet.tiles.length - 1), bytes = new Uint8Array(W * S).fill(40);
          sheet.tiles.forEach((im, k) => { const b = toSrgbBytes(im); for (let y = 0; y < S; y++) bytes.set(b.subarray(y * S, (y + 1) * S), y * W + k * (S + gap)); });
          entry.pictures = { file: path.join(dir, 'percept-fix.png'), patch: sheet.patch, slot: sheet.slot, tiles: sheet.names };
          fs.writeFileSync(entry.pictures.file, encodeGreyPng(bytes, W, S));
          console.log(`${entry.pictures.file}: what the fixating eye sees in patch ${sheet.patch.c},${sheet.patch.r} (${sheet.patch.speed.toFixed(1)} CSS px/frame); tiles: ${sheet.names.join(', ')}`);
        }
        if (o.keep) { fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1)); entry.kept = dir; }
        console.log(`build ${manifest.build || '?'}; capture ${manifest.captureSec.toFixed(1)} s, analysis ${entry.analyzeSec.toFixed(1)} s${o.keep ? `; frames kept in ${dir}` : ''}\n`);
      } catch (err) {
        failed++;
        entry.error = String((err && err.message) || err);
        console.error(`${view.id}: failed: ${entry.error}\n`);
      }
    }
  } finally {
    await browser.close();
    server.close();
    if (!o.keep) made.clear();
  }
  if (o.json) { fs.writeFileSync(o.json, JSON.stringify(report, null, 1)); console.log(`wrote ${o.json}`); }
  if (failed) process.exitCode = 1;
}

// run as the command, and not when a test imports it (by real paths: the repository may be reached through a link)
const isCli = (() => {
  try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (isCli) main().catch((err) => { console.error(err); process.exit(1); });
