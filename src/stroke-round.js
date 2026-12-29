// stroke-round.js — the pencil under "Time + Color": the copies of a stroke that wait for their time, and the
// stroke's coming round every period. No picture and no clock of its own: fluid-paint.js says what time it is by
// the Jets' clock and lays what falls due.
//
// The law of the film (fluid-hold-gl.js writes it out) is that a symmetry carries the picture into the picture a
// part of the period later, in the colours it gives. What the page puts in has the law: the jets do, and since his
// note of Fri 11 Dec 2026, 18:31, a stroke of the pencil does once, laid again in the copy of every other kind
// (fluid-domain-splats.js, strokeEchoes, plans where and when).
//
// It comes round. His note of that evening, 23:07: "if I have an animation with a time offset and I paint on it,
// then the thing repeats exactly once. Is it possible to have ... periodic animation? Like, how it continues
// repeating. So maybe do like a super fast solver for this, time offset symmetry, which allows drawing". Where the
// assignment has offsets in time the film has a period, and the law, kept for good, has what was drawn come again
// every period: a symmetry that costs one part of m, done m times, costs the whole period and carries the picture
// onto itself. So the stroke is laid again in its own copy a period after the hand laid it, each copy a period
// after it was laid, and so on. Nothing is solved for: the stroke is put in with the law, as the jets are, and the
// hand on the flow (fluid-hold-gl.js) is the page's solver, which holds the flow to the film that has it. Where the
// assignment has colours alone its copies are laid at once and the film has no period to keep: nothing comes round.
//
// Where time by itself moves the colours (tc-store.js, `step`; his ask of Mon 28 Dec 2026, 18:27) the film has a beat, and what was
// drawn comes again with each, in the next colour, whether any copy is offset or not: as each blow of a jet does.
//
// A copy throws its sparks as the stroke did, in its own colour. His note of 23:15: "the painting looks nice
// because it gets sparkles, but when the time delayed copy appears, it's without sparkles, which makes it look
// weird". A spark takes its colour from its emitter for as long as it lives (fluid-sparks-gl.js keeps one tint for
// each emitter), and the pencil has BRUSH_SLOTS of them: so what is laid in another colour throws its sparks from
// another of them, or the sparks of the hand's stroke would change colour as the copy came.

/** Splats that may wait at once (a long stroke is some hundreds). */
export const ECHO_MOST = 6000;
/**
 * Splats that go on coming round. At twelve a step (ECHO_STEP) the fluid can lay 4320 in a period of six seconds;
 * these are a little over half of that, so a crowd that falls due together is still laid within its period.
 * Beyond it the oldest strokes are let go, whole.
 */
export const ROUND_MOST = 2400;
/**
 * Copies laid per 60 Hz step. A longer step takes more to keep up with the clock. A
 * stroke's copies in many colours at once would push the jets' own out: they are let in a few steps later instead,
 * which is not seen.
 */
export const ECHO_STEP = 12;
/** The pencil's spark emitters (fluid-paint.js gives it the last four of the engine's). */
export const BRUSH_SLOTS = 4;

/**
 * The period a stroke comes round by under the assignment `tc` of the fluid's piece (seconds of the Jets' clock):
 * the film's, where some symmetry costs a part of it, or time by itself moves the colours (a beat, then); 0 where neither
 * does (no assignment, or colours alone).
 */
export const strokePeriod = (tc) => (tc && (tc.m > 1 || tc.step) && tc.period > 0 ? tc.period : 0);

const sameTint = (a, b) => !!a && !!b && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 0.03;

/**
 * The strokes that wait and go round.
 *   most, roundMost, step   the three limits above
 *   slot0                   the engine's number of the pencil's first emitter
 */
export function createStrokeRound({ most = ECHO_MOST, roundMost = ROUND_MOST, step = ECHO_STEP, slot0 = 0 } = {}) {
  /**
   * What waits, soonest first: { due (the Jets' clock), s (the splat), id (its stroke), round (its period; 0: laid
   * once), turn (how often it has been laid there already: its next laying is a return where this is 1 or more), of }.
   * `of`: where each return is of another colour, { ink, tint, perm, onward }: the hand's own ink and that of its sparks, how the
   * colours go in this copy, and add's `onward`. (Each is told from the hand's ink, and not from the return before it: a
   * hue is turned by the colour that it is nearest to, and an ink between two of them went over to the other after some turns.)
   */
  const q = [];
  let head = 0, laid = 0, lost = 0, rounds = 0, letGo = 0, going = 0, sparked = 0;
  // A timed drawing shares the advected ink field with the jets. In Glow the
  // ordinary 0.9955 per tick leaves just 44% before a half-period copy.
  // Give the ink a half-life of at least one cycle while the drawing is
  // circulating. Fill already retains all the ink. No field is replaced.
  let cycle = 0;
  const dyeFade = base => cycle > 0 ? Math.max(base, Math.pow(0.5, 1 / (60 * cycle))) : base;
  const slotTint = new Array(BRUSH_SLOTS).fill(null), slotAt = new Array(BRUSH_SLOTS).fill(-Infinity);
  const again = [];
  /** The splat `s` in the ink that it has when it is laid there for the `turn`-th time after the first. */
  const inked = (s, of, turn) => (of ? { ...s, color: of.onward(of.ink, turn, of.perm), ...(of.tint ? { sparkTint: of.onward(of.tint, turn, of.perm) } : null) } : { ...s });

  const compact = () => { if (head > 0) { q.splice(0, head); head = 0; } };
  // (kept in the order they fall due via binary search: a stroke's copies of one kind come in order; another kind's go in by their time)
  const put = (e) => {
    let lo = head, hi = q.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (q[mid].due <= e.due) lo = mid + 1;
      else hi = mid;
    }
    if (lo === q.length) q.push(e);
    else q.splice(lo, 0, e);
    if (e.round) going++;
  };

  /** The hand's own stroke threw sparks of this tint from its emitter `slot` (0 to BRUSH_SLOTS − 1) at the time `now`. */
  function hand(slot, tint, now) {
    if (!(slot >= 0 && slot < BRUSH_SLOTS) || !tint) return;
    slotTint[slot] = tint;
    slotAt[slot] = now;
  }

  /** The emitter for sparks of this tint now: one that has it already, or else the one left alone the longest. */
  function slotFor(tint, now) {
    let best = -1;
    for (let i = 0; i < BRUSH_SLOTS && best < 0; i++) if (sameTint(slotTint[i], tint)) best = i;
    if (best < 0) { best = 0; for (let i = 1; i < BRUSH_SLOTS; i++) if (slotAt[i] < slotAt[best]) best = i; }
    slotTint[best] = tint;
    slotAt[best] = now;
    return best;
  }

  /**
   * A piece of a stroke that the hand has just laid.
   *   splats     what it laid (the caller has given them to the fluid)
   *   plan       strokeEchoes' answer for them: [{ wait, perm, s }]
   *   now        the Jets' clock
   *   period     the film's period where the assignment has offsets in time; 0 where it has none
   *   stroke     the number of the hand's stroke this is a piece of (the oldest are let go first, whole)
   *   recolour   (rgb, perm) → the ink as the copy's colours show it
   *   onward     (rgb, k, perm) → that ink as it is laid there k periods later; null: it is the same with each
   * Returns how many splats were set waiting.
   */
  function add(splats, plan, now, period, stroke, recolour, onward = null) {
    const round = period > 0 ? period : 0, ofHand = (s, perm = null) => (onward && s.color ? { ink: s.color, tint: s.sparks > 0 && s.sparkTint ? s.sparkTint : null, perm, onward } : null);
    let n = 0;
    if (round) {
      for (const s of splats || []) {
        if (!s) continue;
        if (q.length - head >= most) { lost++; continue; }
        const of = ofHand(s);
        put({ due: now + round, s: inked(s, of, 1), id: stroke, round, turn: 1, of });      // (the hand laid it once)
        n++;
      }
    }
    for (const e of plan || []) {
      if (q.length - head >= most) { lost++; continue; }
      const echo = e.s, of = round ? ofHand(echo, e.perm) : null;
      if (e.perm && recolour) {
        if (echo.color) echo.color = recolour(echo.color, e.perm);
        if (echo.sparks > 0 && echo.sparkTint) echo.sparkTint = recolour(echo.sparkTint, e.perm);
      }
      put({ due: now + e.wait, s: echo, id: stroke, round, turn: 0, of });
      n++;
    }
    // (more going round than the fluid can lay in a period: the oldest strokes go, whole; never the one under the hand)
    while (going > roundMost) {
      let old = Infinity;
      for (let i = head; i < q.length; i++) if (q[i].round && q[i].id < old) old = q[i].id;
      if (!(old < stroke)) break;
      let w = head;
      for (let i = head; i < q.length; i++) {
        const x = q[i];
        if (x.id === old) { if (x.round) going--; letGo++; }
        else q[w++] = x;
      }
      q.length = w;
    }
    if (round && n) cycle = round;
    return n;
  }

  /**
   * What has fallen due by `now` is laid (`lay(splat)`). What goes round is set waiting
   * again a period after it was due, so a splat laid a few steps late is not late the next time. Returns how many.
   */
  function feed(now, lay, dt = 1 / 60) {
    // At half rate 12 splats per step would replay only 2160 of 2400
    // each period. An uninterrupted stroke can itself exceed ROUND_MOST.
    // Make room for one full round, up to the solver's maximum step of 50 ms.
    const span = Math.min(1 / 20, dt);
    const budget = cycle > 0 ? Math.max(step, Math.round(step * 60 * span), Math.ceil(going * span / cycle)) : step;
    let n = 0;
    again.length = 0;
    while (head < q.length && n < budget && q[head].due <= now + 1e-9) {
      const e = q[head++], s = e.s;
      n++;
      if (e.round) going--;
      if (s.sparks > 0 && s.sparkTint) s.sparkFrom = slot0 + slotFor(s.sparkTint, now);
      if (s.sparks > 0) sparked += s.sparks | 0;
      lay(s);
      if (e.turn > 0) rounds++;
      if (e.round) again.push({ due: e.due + e.round, s: inked(s, e.of, e.turn + 1), id: e.id, round: e.round, turn: e.turn + 1, of: e.of });
    }
    if (!n) return 0;
    if (head > 128 && head * 2 >= q.length) compact();
    laid += n;
    for (let i = 0; i < again.length; i++) put(again[i]);
    return n;
  }

  /** All of them are let go (the fluid's piece changed, or its clock began again). */
  function clear() { q.length = 0; head = 0; going = 0; cycle = 0; slotTint.fill(null); slotAt.fill(-Infinity); }

  /**
   * waiting: splats that wait; going: those of them that come round; rounds: how often a splat was laid again
   * where it had been laid a period before; laid: copies and returns laid so far; sparked: the sparks those asked
   * the engine for (the engine's own count of sparks born is orbiflow.fluid().sparks.born); lost: refused because too many waited; let: let go because too many went
   * round; next: when the soonest falls due (the Jets' clock; null: none waits).
   */
  const stats = () => ({ waiting: q.length - head, going, rounds, laid, sparked, lost, let: letGo, next: head < q.length ? q[head].due : null });

  return { hand, add, feed, clear, stats, slotFor, dyeFade, get cycle() { return cycle; }, waiting: () => (compact(), q) };
}
