// pace.js — how finely the ink is drawn, and how much of the next film is made ready behind it, so that every picture comes in
// time. No DOM and no clock: the stage says how long after the last one each picture came.
const SIXTY = 1000 / 60;   // milliseconds from one picture to the next
const ROOM = 10, MORE = 13, LESS = 7; // of these the ink takes so many, or when all goes well so many; while a hand drags a jet only so many, for then films are made ready
const LEAST = 0.4;         // the coarsest ink, in its dots to a dot of the canvas
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** @param {boolean} coarse  whether a finger is what points here: such a chip is taken for a slow one until it is timed */
export function createPace(coarse) {
  let dots = 1, scale = 1, light = 1, rest = 0;  // of the canvas; how fine the ink is, and how much coarser for a hand
  let each = ROOM / (coarse ? 1.1e6 : 2.6e6), fixed = 0, timed = false; // what a dot of ink costs, and a picture without any
  let limit = MORE / each;                       // dots of ink in a picture: no more than that, but on trial
  let gaps = [], usual = SIXTY, beat = SIXTY;    // how far apart the last pictures came, the middle one of these, and the browser's own beat
  let slow = 0, calm = 0, from = null;           // late pictures of late, those in time since, and where the ink began to be made coarser
  let wait = 600, trial = false;                 // how many pictures in time it takes to try finer ink, and whether that is being done
  let ease = coarse ? 0.3 : 1, roof = 1;         // the part of the time left over that the chip bears, and the most of it that is tried
  let since = 99;                                // pictures in time since the last late one, while a film comes
  const cost = (size) => (timed ? fixed + each * dots * size * size : ROOM);
  const fits = (count) => clamp(Math.sqrt(count / dots), LEAST, 1);
  function refine() { scale = fits(Math.min(limit, Math.max(0, ROOM - fixed) / each)); trial = false; }

  /** Does this picture come late? The browser's own beat is sixty a second, or slower where it gives no more: a phone that saves
   *  its battery gives thirty. It is heard while nothing is on show yet, and so nothing is drawn. */
  function late(gap, blank) {
    gaps = [gap, ...gaps.slice(0, 14)]; usual = Math.max(SIXTY, [...gaps].sort((a, b) => a - b)[gaps.length >> 1]);
    beat = Math.min(usual, blank ? 50 : beat);
    return gap > 1.3 * beat;
  }
  /** When pictures come late the ink is drawn coarser at once. When all is calm it grows finer by steps too small to see, up to just
   *  under what was too much. Beyond that it goes on trial, two seconds later, for others may have kept the chip busy. The second
   *  late picture ends a trial, and the next one is then twice as far off; after one that went well it is twice as near. Where the
   *  coarsest ink is no quicker, it is the browser's beat that has become slower, and the ink is again what it was. */
  function judge(isLate) {
    if (isLate) { slow += 1; calm = 0; } else { slow = Math.max(0, slow - 0.1); calm += 1; }
    if (slow > (trial ? 1.5 : 3)) {
      wait = trial ? Math.min(3600, 2 * wait) : 120;
      slow = 0; trial = false; from ??= { scale, worst: 0 }; from.worst = Math.max(from.worst, usual);
      if (scale > LEAST) { scale = Math.max(LEAST, scale * 0.85); limit = dots * (1.08 * scale) ** 2; }
      else if (usual > 1.3 * beat) { beat = usual; if (usual > 0.7 * from.worst) { scale = from.scale; limit = dots * scale ** 2; } from = null; }
    } else if (calm && calm % 15 === 0) {
      from = null;
      if (scale < fits(limit)) scale = Math.min(fits(limit), scale * 1.04);
      else if (calm >= wait) { if (trial) wait = Math.max(120, wait / 2); trial = scale < 1; if (trial) limit *= 1.44; calm = 0; }
    }
  }

  return {
    /** Dots of ink to a dot of the canvas, along a side: when it plays, and while a hand is at work too. */
    get scale() { return scale; }, get fine() { return scale * light; }, get beat() { return beat; }, get timed() { return timed; },
    /** The canvas has so many dots. What was found out about the chip still holds. */
    fit(count) { dots = count; refine(); },
    /** A picture took so many milliseconds with a quarter of the dots to a side, and so many with half of them. */
    time(quarter, half) {
      each = Math.max(0.2, half - quarter) / (dots * (0.25 - 0.0625)); timed = true;
      fixed = clamp(quarter - each * dots * 0.0625, 0, 4); // more than that is a chip kept busy by others: judge() will tell
      limit = (MORE - fixed) / each; refine();
    },
    /** A hand begins to drag: the ink is only as much coarser as it has to be. */
    lighten() { const still = cost(0); light = clamp(Math.sqrt(Math.max(0, LESS - still) / Math.max(0.1, cost(scale) - still)), 0.7, 1); },
    /** One picture more, `gap` milliseconds after the last. The stage says whether nothing is on show yet (`blank`), whether a film
     *  is being made ready (`coming`), whether a hand is at work, whether it plays, and how fine the ink of this picture is (0
     *  where none is drawn). The answer is the time on the chip that the coming film may take. A late picture halves the part
     *  of it that is used; that grows back to just under what was too much, and only by and by beyond it. A row of late pictures
     *  says that once. Where pictures are very slow the film gets a share of the time that went by, or it would never come. */
    next(gap, { blank, coming, hand, playing, ink }) {
      const isLate = late(gap, blank);
      if (coming) {
        if (isLate) { if (ease < 0.1) judge(true); if (since > 4) roof = Math.max(0.05, ease * 0.85); ease = Math.max(0.03, ease / 2); since = 0; } else { ease = Math.min(roof, ease * 1.06); roof = Math.min(1, roof * (1 + 5e-6 * (100 + since))); since += 1; }
        return Math.max(gap > 45 ? Math.min(12, 0.024 * gap) : 0.4, ease * clamp(0.9 * beat - (ink ? cost(ink) : 0), 3, 12));
      }
      if (light < 1) { if (!hand) light = !playing ? 1 : ++rest % 10 ? light : Math.min(1, light * 1.04); } else if (playing) judge(isLate);
      return 0;
    },
  };
}
