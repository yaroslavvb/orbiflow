// plan-fluid-loop.js — the decisions of src/fluid-loop.js by print and level, moved out of it word for word: lane F of
// the levers' wave (docs/reports/skips-ghosts-refactors, request r7; his words, Sun 13 Dec 2026, 12:06: "The 706
// places to decide how to draw frame is too much. It needs to be centralized", and 13:07: "refactor things without
// changing functionality"). Each lever is a run of the loop's old lines with its names bound. The lines as git has
// them at BASE stand in test/legacy/plan-fluid-loop.mjs, and test/plan-fluid-loop.test.js proves each lever is its
// lines on every cell (the steps: the head of tools/lib/plan-proof.mjs). Nothing here was mended: what looks odd is
// said in the lever's `odd`.
//
// How the old lines were bound (the page's step 3):
//   - A call that asks for something that is no plain fact has a name of s in its place, and the loop puts the call's
//     answer there: deps.getPrintKind() is printKind; jetEngineFor(<the piece>) is jetsTuning and fluidTuning() is
//     fluidTuning (the loop makes both records before it asks; making one does nothing but make it); isJetsOn() is
//     jetsOn; deps.getTier(), the page's level, is tier, and deps.getTier itself, which the old lines ask first
//     (whether the loop was given a way to ask the level at all), is hasTier. The loop asks the level before it asks
//     the lever, where the old lines asked it only when what stood before it held: deps.getTier() reads the
//     governor's level, and does nothing else.
//   - JET_TUNE, the Jets' tuning (jet-look.js, TUNE), is a record of plain numbers: it is in s as it is.
//   - A line that hands its value to an effect (fluidGL.setTuning(…), a field of a record being made) moves as its
//     value, `return <the value>;`, and the loop hands the lever's answer to the effect, which stays where it was.
//   - A line `if (<condition>) <effect>`, or one that opens a block of effects, moves as its condition: the lever says
//     whether the effect runs, `if (<condition>) return true;` (or the block, holding `return true;`) and then
//     `return false;`. The loop keeps the effect where it was and asks the lever in the condition's place.
//   - A rule with memory reads its memory in s and fills `out` with the new; the loop stores it where it stood.
//
// The view a lever is handed. The loop holds one flag of the device, the engine's own (fluidGL.stats().isPhone), and
// no class: its levers are handed deviceView(glInitStats), the view of that flag alone (no touch, no class: the stats
// carry no isTouch). On a phone that is a phone with no touch, so the proof adds DRESSED_ROWS.
//
// Since the move, the levers' wave 3 has made the text simpler only where no value of any lever moved (node
// tools/plan-space.mjs --diff <commit>): one rule of the lowest level for the three levers that ask it (lowestLevel).

export const BASE = 'df5c945';

/**
 * The lowest level of quality: where the loop can ask the page's level at all (hasTier) and it is 2 or more. One rule
 * for the three levers that ask it, specksOn, sparkOff and brushSparksOff (the loop wrote it three times); each reads
 * hasTier and tier of s and hands them here, and keeps its own answer around it.
 */
function lowestLevel(hasTier, tier) {
  return hasTier && tier >= 2;
}

/**
 * The engine's numbers when the page's viscosity or multiscale changes (applyEngineTuning): the Jets' own, or the
 * Fluid's. The loop hands the answer to fluidGL.setTuning.
 */
export function engineRetuning(dev, s) {
  const { printKind, jetsTuning, fluidTuning } = s;
    return printKind === 'jets' ? jetsTuning : fluidTuning;
}

/**
 * The engine's numbers on a new piece (commitDomain, where the Ripples are not up): the Jets' own, or the Fluid's.
 * The loop hands the answer to fluidGL.setTuning.
 */
export function engineTuning(dev, s) {
  const { printKind, jetsTuning, fluidTuning } = s;
      return printKind === 'jets' ? jetsTuning : fluidTuning;
}

/** Whether the engine lays its own first ink on a new piece (commitDomain: fluidGL.setDomain's `burst`). */
export function pieceBurst(dev, s) {
  const { printKind } = s;
        return printKind === 'fluid';
}

/**
 * Under a slider, whether the Jets' sources get a slack slice of their own between the piece's build and its upload
 * (runSliderSlackSlice: the staged rebuild's `needsJets`), so that the two builds never stack in one slice.
 */
export function jetsSlice(dev, s) {
  const { printKind } = s;
          return printKind === 'jets';
}

/** The specks afloat in the Jets (feedSpecks): on where the Jets run and the print has specks, and none at the lowest level. */
export function specksOn(dev, s) {
  const { jetsOn, JET_TUNE, hasTier, tier } = s;
    const on = jetsOn && JET_TUNE.specks > 0 && !lowestLevel(hasTier, tier);
  return on;
}

/**
 * No sparks from the jets at the lowest level (feedJets): 1 there, else 0. The loop stores the answer in
 * JET_TUNE.sparkOff, which jet-packets.js reads, where the line stored it.
 */
export function sparkOff(dev, s) {
  const { hasTier, tier } = s;
      return lowestLevel(hasTier, tier) ? 1 : 0;   // (none at the lowest level of quality: there every pass counts)
}

/**
 * The most taps of the shutter: the loop's own governor of them (fluidShutter), a rule with memory. Two late frames in
 * a row after a shuttered one take two taps off, down to `least`, and double the wait; `wait` such frames on time give
 * one back, up to `top`. Its memory is two records of the loop's: SHUT_MOST (late, fine, wait, and top and least,
 * which nothing changes) and fluidShutLog.most. The lever reads them in s and works the old lines on a copy of them in
 * `out`; both old names are bound to `out`, whose fields they share none of. The loop stores late, fine, wait and
 * most back where the lines stored them.
 */
export function shutterMostNext(dev, s, out) {
  const { was, p } = s;
  const SHUT_MOST = out, fluidShutLog = out;
  out.top = s.SHUT_MOST.top; out.least = s.SHUT_MOST.least; out.late = s.SHUT_MOST.late; out.fine = s.SHUT_MOST.fine; out.wait = s.SHUT_MOST.wait;
  out.most = s.fluidShutLog.most;
    if (was && was.shut && p && !p.fresh && p.div > 0) {
      if (p.gap > p.div) {
        SHUT_MOST.fine = 0;
        if (++SHUT_MOST.late >= 2) {
          SHUT_MOST.late = 0;
          if (fluidShutLog.most > SHUT_MOST.least) {
            fluidShutLog.most = Math.max(SHUT_MOST.least, fluidShutLog.most - 2);
            SHUT_MOST.wait = Math.min(14400, 2 * SHUT_MOST.wait);
          }
        }
      } else if (++SHUT_MOST.fine >= SHUT_MOST.wait) {
        SHUT_MOST.fine = 0;
        SHUT_MOST.late = 0;
        if (fluidShutLog.most < SHUT_MOST.top) fluidShutLog.most++;
      }
    }
  return out;
}

/**
 * Whether this frame's picture moved too little to be blurred (fluidShutter): under 1.0 px of travel with the fast
 * shutter, 0.75 without it. The loop then holds the last blur for a beat or two, or shows the frame sharp.
 */
export function belowBlur(dev, s) {
  const { px, fastShut } = s;
    if (!(px >= (fastShut ? 1.0 : 0.75))) {
      return true;
    }
  return false;
}

/**
 * How many taps this frame's blur has (fluidShutter): by how far the picture moved (px), under the most the shutter's
 * own governor allows (fluidShutLog.most: shutterMostNext) and the knob fluid.shutterTaps (knobCap, the level's), and
 * under the fast shutter with a cap by device: 6 on a phone, 8 on a tablet. The phone is the view's flag (the loop's
 * isPhoneGl); the tablet is the loop's own reading of the browser (src/fluid-loop.js:319, which stays: it reads the
 * browser), handed in s as isTabletGl.
 */
export function shutterTaps(dev, s) {
  const isPhoneGl = dev.isPhone;
  const { knobCap, fluidShutLog, isTabletGl, fastShut, px } = s;
    const cap = Number.isFinite(knobCap) ? Math.min(fluidShutLog.most, knobCap) : fluidShutLog.most;
    const fastCap = isPhoneGl ? Math.min(cap, 6) : (isTabletGl ? Math.min(cap, 8) : cap);
    const taps = fastShut
      ? Math.max(2, Math.min(fastCap, Math.ceil(px / 2.2)))
      : Math.max(2, Math.min(cap, Math.max(3, Math.ceil(px / 3))));
  return taps;
}

/**
 * How fast the picture moves this frame (stepAndRender): px60, the shutter's travel (lastFramePx) as at 60 frames a
 * second, and the target of the motion envelope (motionAlphaNext), the largest of a ramp of the travel (1.5 px to 10),
 * a ramp of the zoom's rate (0.35 to 2.15 a second) and, under a moving touch from 2.5 px, a floor from 0.20 up to
 * 0.45. Fills out.px60 and out.targetAlpha.
 */
export function motionTarget(dev, s, out) {
  const { lastFramePx, stepSec, prevZoom, curZoom, movingTouch } = s;
    const px60 = lastFramePx / Math.max(0.5, stepSec * 60);
    const zoomRate = prevZoom !== null ? Math.abs(Math.log(curZoom / Math.max(1e-6, prevZoom))) / Math.max(1e-3, stepSec) : 0;
    const velAlpha = Math.max(0, Math.min(1, (px60 - 1.5) / 8.5));
    const zoomAlpha = Math.max(0, Math.min(1, (zoomRate - 0.35) / 1.8));
    const touchFloor = movingTouch && px60 >= 2.5 ? Math.min(0.45, 0.20 + (px60 - 2.5) * 0.04) : 0;
    const targetAlpha = Math.max(velAlpha, zoomAlpha, touchFloor);
  out.px60 = px60; out.targetAlpha = targetAlpha;
  return out;
}

/**
 * The motion envelope and motionAlpha (stepAndRender), a rule with memory: up at once to the target (motionTarget),
 * down from its peak over MOTION_SETTLE_MS by a smooth step, and 0 when the flag fluid.motionSurrogate is off. Every
 * saving in motion the engine makes is keyed on motionAlpha. The memory (motionEnv, motionPeak, motionRestMs) comes in
 * s and goes out in `out` with motionAlpha; the loop stores it where it stood. MOTION_SETTLE_MS, the loop's constant
 * (its line 265), moved with the lines that read it, and only they did.
 */
export function motionAlphaNext(dev, s, out) {
  const { targetAlpha, stepSec, motionSurrogate } = s;
  let { motionEnv, motionPeak, motionRestMs } = s;
  const MOTION_SETTLE_MS = 220;
    const dtMs = Math.max(0, Math.min(100, stepSec * 1000));
    if (targetAlpha >= motionEnv) {
      motionEnv = targetAlpha;
      motionPeak = targetAlpha;
      motionRestMs = 0;
    } else if (motionPeak > 1e-4) {
      motionRestMs = Math.min(MOTION_SETTLE_MS, motionRestMs + dtMs);
      const u = Math.max(0, 1 - motionRestMs / MOTION_SETTLE_MS);
      const c2 = u * u * u * (u * (u * 6 - 15) + 10);
      motionEnv = Math.max(targetAlpha, motionPeak * c2);
      if (motionEnv < 1e-4) { motionEnv = 0; motionPeak = 0; }
    } else {
      motionEnv = 0;
    }
    const motionAlpha = motionSurrogate === false ? 0 : motionEnv;
  out.motionEnv = motionEnv; out.motionPeak = motionPeak; out.motionRestMs = motionRestMs; out.motionAlpha = motionAlpha;
  return out;
}

/**
 * Whether four starter splats are laid when a print comes up (enterFluidMode): in the Fluid print, where a piece is
 * up (dom). The loop lays them, seedFluidBurst(4), where the line laid them.
 */
export function enterBurst(dev, s) {
  const { dom, kind } = s;
    if (dom && kind === 'fluid') return true;
  return false;
}

/** No sparks from the pencil at the lowest level (attachBrushSparks): where it holds, the loop returns before it adds them. */
export function brushSparksOff(dev, s) {
  const { hasTier, tier } = s;
    if (lowestLevel(hasTier, tier)) return true;
  return false;
}

export const LEVERS = Object.freeze({
  engineRetuning: {
    from: 'src/fluid-loop.js:392',
    dev: 'none',
    when: 'event',
    reads: ['printKind', 'jetsTuning', 'fluidTuning'],
    // (the two records stand in by a name each: the lever hands one on and looks into neither)
    edges: { printKind: ['jets', 'fluid', 'waves'], jetsTuning: ['the Jets\' numbers'], fluidTuning: ['the Fluid\'s numbers'] },
    odd: '',
  },
  engineTuning: {
    from: 'src/fluid-loop.js:495',
    dev: 'none',
    when: 'view',
    reads: ['printKind', 'jetsTuning', 'fluidTuning'],
    edges: { printKind: ['jets', 'fluid', 'waves'], jetsTuning: ['the Jets\' numbers'], fluidTuning: ['the Fluid\'s numbers'] },
    odd: 'the same choice as engineRetuning (392), written again here; and again, each in an arm the print has chosen already, at 437, 545, 1600 and 1606',
  },
  pieceBurst: {
    from: 'src/fluid-loop.js:499',
    dev: 'none',
    when: 'view',
    reads: ['printKind'],
    edges: { printKind: ['fluid', 'jets', 'waves'] },
    odd: '',
  },
  jetsSlice: {
    from: 'src/fluid-loop.js:599',
    dev: 'none',
    when: 'event',
    reads: ['printKind'],
    edges: { printKind: ['jets', 'fluid', 'waves'] },
    odd: '',
  },
  specksOn: {
    from: 'src/fluid-loop.js:740',
    dev: 'none',
    when: 'frame',
    reads: ['jetsOn', 'JET_TUNE', 'JET_TUNE.specks', 'hasTier', 'tier'],
    edges: { jetsOn: [false, true], JET_TUNE: [{ specks: -1 }, { specks: 0 }, { specks: 1 }, { specks: 5 }], hasTier: [false, true], tier: [0, 1, 2, 3] },
    odd: '',
  },
  sparkOff: {
    from: 'src/fluid-loop.js:830',
    dev: 'none',
    when: 'frame',
    reads: ['hasTier', 'tier'],
    edges: { hasTier: [false, true], tier: [0, 1, 2, 3] },
    odd: 'the lowest level is asked by the same test three times in the loop, each in its own words: here, for the specks (740, specksOn), and for the pencil\'s sparks (1265, brushSparksOff); and this answer reaches the jets by a field of a module record (jets.js TUNE) written every step. In this module the three ask one rule since the levers\' wave 3, lowestLevel',
  },
  shutterMostNext: {
    from: 'src/fluid-loop.js:895-910',
    dev: 'none',
    when: 'frame',
    reads: ['was', 'was.shut', 'p', 'p.fresh', 'p.div', 'p.gap', 'SHUT_MOST', 'SHUT_MOST.top', 'SHUT_MOST.least', 'SHUT_MOST.late', 'SHUT_MOST.fine', 'SHUT_MOST.wait', 'fluidShutLog', 'fluidShutLog.most'],
    edges: {
      was: [null, { shut: false }, { shut: true }],
      // (a pace: fresh or not, its division around 0, and a gap below, at and above it)
      p: [null, ...[false, true].flatMap((fresh) => [-1, 0, 1, 2].flatMap((div) => [div - 1, div, div + 1].map((gap) => ({ fresh, div, gap }))))],
      // (late around the 2 it counts to; the wait as it starts and around the half of 14400 it doubles up to; fine
      // from nothing to the wait)
      SHUT_MOST: [0, 1, 2].flatMap((late) => [240, 7199, 7200, 7201].flatMap((wait) => [0, wait - 2, wait - 1, wait].map((fine) => ({ top: 8, least: 3, late, fine, wait })))),
      fluidShutLog: [2, 3, 4, 5, 6, 7, 8, 9].map((most) => ({ shut: 0, apart: 0, most })),
    },
    odd: 'the wait only grows: each step down doubles it, up to 14400 frames, and nothing in the loop makes it shorter again, nor sets the most back (resetFluidState keeps SHUT_MOST and fluidShutLog.most across loads and prints); a governor of the quality outside the governor, which it never tells (only fluidShutter().most shows it)',
  },
  belowBlur: {
    from: 'src/fluid-loop.js:976',
    dev: 'none',
    when: 'frame',
    reads: ['px', 'fastShut'],
    edges: { px: [0, 0.74, 0.75, 0.76, 0.9, 1.0, 1.1, 5, NaN], fastShut: [false, true] },
    odd: '',
  },
  shutterTaps: {
    from: 'src/fluid-loop.js:992-996',
    dev: 'dev',
    when: 'frame',
    reads: ['knobCap', 'fluidShutLog', 'fluidShutLog.most', 'isTabletGl', 'fastShut', 'px'],
    edges: {
      // (the knob's values and none; and 9, beside the 8 the tablet's cap compares with, which neither the knob nor the
      // most reaches: the odd below)
      knobCap: [undefined, NaN, 0, 2, 4, 6, 8, 9],
      fluidShutLog: [3, 4, 5, 6, 7, 8, 9].map((most) => ({ shut: 0, apart: 0, most })),
      isTabletGl: [false, true],
      fastShut: [false, true],
      px: [0, 1, 2.2, 4.4, 4.5, 6, 6.5, 6.6, 6.7, 9, 9.5, 12, 13.2, 15, 17.6, 18, 21, 24, 30],
    },
    odd: 'the tablet\'s cap changes nothing: Math.min(cap, 8) where cap is never over 8 (the most is at most SHUT_MOST.top, 8, and the knob\'s largest value is 8), and isTabletGl has no other reader; the device caps hold under the fast shutter only, the other arm takes cap alone',
  },
  motionTarget: {
    from: 'src/fluid-loop.js:1103-1108',
    dev: 'none',
    when: 'frame',
    reads: ['lastFramePx', 'stepSec', 'prevZoom', 'curZoom', 'movingTouch'],
    edges: {
      // (with a step of 1/60 s px60 is the travel itself: around 1.5 and 10, where the travel's ramp begins and ends;
      // 2.5, where the touch's floor begins; 3, where that floor is still above the ramp; 8.75, where it would reach 0.45)
      lastFramePx: [0, 1.4, 1.5, 1.6, 2.4, 2.5, 2.6, 3, 5, 8.7, 8.75, 8.8, 9.9, 10, 10.1, 20],
      // (no step; under 1e-3 and between it and 2e-3; around half a frame at 60, where the travel's floor of 0.5 begins)
      stepSec: [0, 0.0005, 0.0015, 0.0075, 0.009, 1 / 60, 0.05],
      // (none; under 1e-6, where its floor stands; and plain zooms)
      prevZoom: [null, 0, 1, 2],
      curZoom: [1, 1.01e-6, 1.003, 1.01, 1.05, 2],
      movingTouch: [false, true],
    },
    odd: 'the touch\'s floor never decides at its cap: it would pass 0.45 only above a px60 of 8.75, where the travel\'s own ramp is past 0.85, so Math.min(0.45, …) changes no target; and each ramp\'s floor of 0, and the touch floor\'s 0 where it does not hold, changes nothing by itself: the target is the largest of the three, which the others keep at 0 or more',
  },
  motionAlphaNext: {
    from: 'src/fluid-loop.js:265,1109-1123',
    dev: 'none',
    when: 'frame',
    reads: ['targetAlpha', 'stepSec', 'motionSurrogate', 'motionEnv', 'motionPeak', 'motionRestMs'],
    edges: {
      // (the target and the envelope from one list, so that each meets the other at, under and over it; 0.0001, the 1e-4
      // the envelope is cut to 0 under)
      targetAlpha: [0, 0.00005, 0.0001, 0.3, 0.5, 1],
      // (no step, a step under none, around 0.1 s, where the step is held at 100 ms)
      stepSec: [-0.01, 0, 0.0005, 1 / 60, 0.099, 0.1, 0.101],
      motionSurrogate: [true, false, undefined],
      motionEnv: [0, 0.00005, 0.0001, 0.3, 0.5, 1],
      // (around the 1e-4 a peak must pass for the envelope to fall slowly, and over its double)
      motionPeak: [0, 0.00005, 0.0001, 0.00015, 0.5, 1],
      motionRestMs: [0, 100, 219, 220, 221],
    },
    odd: 'the floor of u, Math.max(0, …), changes nothing: the line before it has just held motionRestMs to MOTION_SETTLE_MS, so u is never under 0',
  },
  enterBurst: {
    from: 'src/fluid-loop.js:1232',
    dev: 'none',
    when: 'event',
    reads: ['dom', 'kind'],
    edges: { dom: [null, { kind: 'H' }], kind: ['fluid', 'jets', 'waves'] },
    odd: 'with pieceBurst (499) the Fluid print\'s first ink has two sources when it comes up: the engine\'s own burst on the new piece, and these four splats',
  },
  brushSparksOff: {
    from: 'src/fluid-loop.js:1265',
    dev: 'none',
    when: 'event',
    reads: ['hasTier', 'tier'],
    edges: { hasTier: [false, true], tier: [0, 1, 2, 3] },
    odd: 'the same test of the lowest level as sparkOff (830) and specksOn (740), in its own words (in this module one rule for the three since the levers\' wave 3, lowestLevel)',
  },
});
