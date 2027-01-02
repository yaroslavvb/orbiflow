// late-picture.js: what each of the last pictures has to say of itself, for the few that come late.
//
// Until Thu 31 Dec 2026 a lost picture was laid to the page's script wherever a slow frame stood near it, whatever that frame had done:
// 304 of the 466 that his Pixel 10 lost from 28 to 30 Dec, and script had been at work in some twenty. And 73 of the 91 that began
// late did not say what had held them, for the words stood with the picture after. So the monitor (vsync.js) keeps here, in rings:
//   when the draw of each picture began and ended, whichever of the page's loops drew it;
//   how late each frame was that came late, and what of the page's own was still at work as it was due: the draw before it, and the page's
//   queue (loop.js, which knows when it was due, whatever time the browser gives it);
//   how long the card's line was as a picture was begun, where that was longer than a picture's time;
//   when a program was linked, or a target was made.
// A picture that is in time costs three of these numbers, and no object. What they come to is worked out where a loss is told, and
// whose it was in skip-log-format.js (CAUSE_RULE).

const MADE = 32;                  // so many things made for the card are remembered
export const AROUND = 30;         // pictures, half a second: by those before a late one and after it is the card's usual line told (under a finger his phone's stands at 31 ms, and else at half of that)

const lastOf = (size) => {
  const at = new Float64Array(size);
  let n = 0;
  return { push(t) { at[n++ % size] = t; }, within: (from, to) => at.some((t) => t >= from && t <= to) };
};

const msOf = (held) => (held ? held.draw + held.queue : 0);
export const overlapWords = ({ draw, queue }) => `overlap with prior draw ${draw.toFixed(1)} ms, queue ${queue.toFixed(1)} ms`;

/** Of the last `ring` pictures: `tRaf`, `work` and `takenAt`, the monitor's own rings, have the time of each one's frame, how long it took in all, and the time of the frame that took it over (0: none yet); `has(s)`: is picture `s` still one of them? */
export function createLatePictures({ ring, tRaf, work, takenAt, has }) {
  const drawnAt = new Float64Array(ring), from = new Float64Array(ring), to = new Float64Array(ring);
  const lineAt = new Float64Array(ring), lineMs = new Float64Array(ring);
  const lateAt = new Float64Array(ring), lateDraw = new Float64Array(ring), lateQueue = new Float64Array(ring), lateMs = new Float64Array(ring);      // (as many held beats as pictures: where every draw takes 9 ms WebKit begins each second beat late)
  const makes = { compiled: lastOf(MADE), fboAlloc: lastOf(MADE) };
  let lates = 0;

  /** The loop drew the frame of time `t` from `start` to `end`. (Each number stands with the frame's time, by which it is known for that picture's.) */
  function drew(i, t, start, end) { drawnAt[i] = t; from[i] = start; to[i] = end; }

  /** How the time of the picture in slot `i` was spent, in ms: before its draw, in it, and until its end was told. Null where the loop did not time it. */
  function splitOf(i) {
    const before = from[i] - tRaf[i], draw = to[i] - from[i], after = tRaf[i] + work[i] - to[i];
    return drawnAt[i] === tRaf[i] && before >= 0 && draw >= 0 && after >= 0 ? { before, draw, after } : null;
  }

  /** As the frame of time `t` was due, the draw before it was at work for another `draw` ms and the page's queue for `queue`; and it was `late` ms late in all, until it had handed the picture before over. */
  function overlap(t, draw, queue, late) { const k = lates++ % ring; lateAt[k] = t; lateDraw[k] = draw; lateQueue[k] = queue; lateMs[k] = late; }
  function overlapOf(t) {
    const k = t > 0 ? lateAt.indexOf(t) : -1;
    return k < 0 ? null : { draw: lateDraw[k], queue: lateQueue[k], late: lateMs[k] };
  }
  const later = (a, b) => (b && !(a?.late >= b.late) ? b : a);
  /** What held the frame of picture `s`: that frame itself, or the beat between it and the picture before (at 120 Hz in WebKit a beat begins as soon as the page is through, and the picture's own is then on time). */
  const heldBy = (s) => later(overlapOf(tRaf[s % ring]), has(s - 1) ? overlapOf(takenAt[(s - 1) % ring]) : null);

  /** As the picture in slot `i` was begun, the oldest that the card was not through with had been in its line for `ms`. (Each painter says so of its own: the longest.) */
  function line(i, ms) { if (lineAt[i] !== tRaf[i] || ms > lineMs[i]) { lineAt[i] = tRaf[i]; lineMs[i] = ms; } }
  const lineOf = (s) => (has(s) && lineAt[s % ring] === tRaf[s % ring] ? lineMs[s % ring] : 0);
  function usualLine(s) {
    const near = [];
    for (let k = s - AROUND; k <= s + AROUND; k++) if (has(k)) near.push(lineOf(k));
    return near.sort((a, b) => a - b)[near.length >> 1];
  }

  /** At the time `at` a program was linked (`what` is 'compiled') or a target was made ('fboAlloc'). */
  function made(what, at) { makes[what].push(at); }

  /**
   * What picture `s` says of itself:
   *   late, isHeld   how late the later one of its two frames was, its own and the one that took it over; and whether the page's own work had held that one, for
   *             half of the time or more. A draw that was over as the next frame was due has held nothing up, however long it was. `inTime`: by so much, ms, a frame
   *             may be late and the picture is in time all the same (0 where the page's own clocks told of the loss)
   *   ownMs     the page's own work for it: what of the draw before it and of the queue held its frame, its draw, and what of the queue held the frame that took
   *             it over. NaN where the loop did not time its draw
   *   lineMs    the card's line, the longest as it and the next two were begun; usualMs   the middle one of the pictures around it
   *   compiled, fboAlloc   whether a program was linked in it, or a target made; or in the draw before it, where that held it. What was made in a picture whose own frame was the late one came too late to hold that up
   */
  function ask(s, inTime) {
    const i = s % ring, times = splitOf(i), before = heldBy(s), behind = overlapOf(takenAt[i]), held = later(before, behind);
    const from = before?.draw > 0 && has(s - 1) ? tRaf[(s - 1) % ring] : tRaf[i], until = held && held === before ? tRaf[i] : tRaf[i] + work[i];
    const longest = Math.max(lineOf(s), lineOf(s + 1), lineOf(s + 2));
    return {
      late: held?.late ?? 0, isHeld: held?.late > inTime && 2 * msOf(held) >= held.late,
      ownMs: times ? msOf(before) + times.draw + (behind?.queue ?? 0) : NaN,
      lineMs: longest, usualMs: longest > 0 ? usualLine(s) : 0,
      compiled: makes.compiled.within(from, until), fboAlloc: makes.fboAlloc.within(from, until),
    };
  }

  return { drew, splitOf, overlap, overlapOf, heldBy, line, made, ask };
}
