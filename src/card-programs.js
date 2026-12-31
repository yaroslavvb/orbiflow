// card-programs.js — the programs that the card is linking now, whether all else waits for them, and those that it made on earlier visits.
//
// Whether it is through with one the card says at once (COMPLETION_STATUS_KHR). Any other question about a program, has it linked, where
// are its uniforms, takes its place in the card's line behind all that was begun there, and the page stands until the card has come to
// it. What that costs is not the same on every card:
//
//   beside its line   a Mac's links run side by side while the line goes on: one is finished as soon as the card says that it is through
//   in its line       a phone's stand in the line, one after another, and nothing else of any page has a turn until the last is through
//
// On his Pixel 10, at the first visit after each release from 24 to 26 Dec 2026, the page stood for 0.3 to 1.6 s over its first question
// while the thirty programs of an opening were being linked; and a third of a second after their first picture the Jets stood for 0.40 to
// 0.67 s, for the program by which the Surface wears a print, begun there ahead of a press that had not come. No card says which of the two
// it is. It shows: side by side a short one is through before a long one that was begun before it, and in a line none ever is. Where the system
// has kept them all from a visit that the page has forgotten, they are through too quickly to show it, and then nobody need know.

import { nowMs } from './browser.js';
import { theLine } from './card-line.js';
import { linksBeside } from './device-profile.js';

const KEPT = 'orbiflow.card', MOST_MET = 1500;
/** A short name for the texts of a program. */
export function nameOfTexts(...texts) {
  let h = 0x811c9dc5;
  for (const text of texts) for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
/**
 * What the card of this browser made on earlier visits: programs by the names of their texts, and first draws by theirs (first-draw.js, add's
 * `key`). The system keeps what was built at them, so they take next to nothing now: they are given to the card in one go, and nobody waits.
 * By the clock alone the page cannot tell: under a hand it looks at its card once in 30 to 50 ms, and with a few at a time between two looks
 * 3333's Quotient came to its card 380 ms later than before on every visit after the first (Chrome on an M5, Thu 24 Dec 2026). After a build
 * that changes some of the texts those alone are new to the card, and have their turns. (Where the system has let go of what it kept they
 * come in one long go, as they all did before.) Those that were met last are kept, some ten visits of them.
 */
export function createMet({ storage = () => localStorage, browser = globalThis.navigator?.userAgent || '' } = {}) {
  let before = null;                           // (as the page opened: what is made on this visit is for the next)
  // (nothing is thrown where nothing is kept yet: this is asked first from inside the page's script as it runs, and with its tools attached Chrome reads all of that anew for the trace of an error there, 0.25 s)
  const kept = () => { try { const it = JSON.parse(storage().getItem(KEPT)); return it?.browser === browser && Array.isArray(it.met) ? it.met : []; } catch { return []; } };
  return {
    has: (key) => !!key && (before ??= new Set(kept())).has(key),
    /** Was anything made here before, by this browser and whatever build of the page? Who comes back will move what they see (fluid-gl-compile.js, bringOwed). */
    isReturning: () => (before ??= new Set(kept())).size > 0,
    add(keys) {
      const now = new Set(keys), met = [...kept().filter((key) => !now.has(key)), ...now].slice(-MOST_MET);
      try { storage().setItem(KEPT, JSON.stringify({ browser, met })); } catch { /* a page that may keep nothing has them a few at a time each time */ }
    },
  };
}
export const metBefore = createMet();

/** That the card links beside its line, among those keys: seen once, it is known on the next visit, when all may be linked too quickly to show it. */
const BESIDE = 'beside';
/** So much source takes no card longer than a picture, whatever is in it; and of so much one can tell how long a card takes for more. */
const SHORT = 3000, TELLING = 20000, PICTURE_MS = 1000 / 60;
/** One that the card goes on saying nothing of keeps the others waiting no longer than this after the last word of any, ms (as a fence does: first-draw.js). */
const GIVEN_UP_MS = 8000;
/**
 * So many are linked at once on a card that has them done beside its line. LOT: of those that the picture of a canvas waits for. On an M4 that had never met them the 29 programs of the Jets' opening, linked and drawn with by themselves, were through after 1.74 s all at once, 1.94 four at a time, 1.63 six or eight at a time, 1.49 eight
 * with the longest first, and 1.75 ten; and after 2.08 where the first draws waited until the crowd had thinned. In the page the first pictures of ∗642, ∗442 and ∗532 came after 1.90, 1.49 and 1.96 s by eight with the three longest first, and 2.49, 1.70 and 2.01 all at once (five visits each, by turns).
 * BESIDE_PICTURES: of those that nobody waits for, beside pictures that run: an iPhone has fewer hands than that M4. AT_REST: while the page rests nobody sees what stands, and a press may come; but what that waits for finds a place beside them.
 */
const LOT = 8, AT_REST = 6, BESIDE_PICTURES = 3;
/**
 * So many signs make it a long one, that has a hand to itself for long. A shorter one hardly has: once there are pictures those numbers are the long ones', and there may be MANY of all of them, for what a press on the Surface waits for is one long one and fourteen short, and they are to be there before it. A first draw
 * goes beside FEW of all: from its question on, WAITS_MS long, there are no more.
 */
const LONG = 7000, MANY = 12, FEW = 5, WAITS_MS = 50;
/** So long is a picture's script at what the card has to say of its programs, ms, after the first of them (learn). */
const LEARN_MS = 1;

/** `hasHands`: is it known from the start that the card links beside its line (device-profile.js, linksBeside)? `isUnseen`: is the page out of sight, behind another tab? */
export function createLinks({ now = nowMs, met = metBefore, line = theLine, hasHands = () => false, isUnseen = () => !!globalThis.document?.hidden } = {}) {
  // those at the card, in the order in which they were begun: { gl, prog, status, vs, fs, learn }; and, for the next visit, the names of those that it is through with in its line
  const begun = [], linked = [], names = new Map(), silent = new WeakMap();     // (silent: one that was given up, by its program. Who began it goes on asking)
  // (those that it is through with and nobody has finished yet, by their programs: { learn, isTold }. isTold: what it has to say of the program was asked for as a picture began)
  const untold = new Map();
  let sawBeside = false, changedAt = 0;
  // (the system has kept them: a long one that the page has no record of was through as soon as it was looked at. Then they need no hands. And the names of those that were begun on this visit, for the same one on another canvas is kept by then on every card)
  let isKept = false;
  // (when a first draw was told last that it is to wait)
  let waitedAt = -Infinity;
  const begunNow = new Set();
  // (since when it is at them, and how many signs of theirs it had not made before; and how long it took for a sign of such the last time, ms)
  let rowAt = 0, rowSigns = 0, perSign = Infinity;
  const isBeside = () => sawBeside || met.has(BESIDE), worksBeside = () => isBeside() || hasHands();
  function noteBeside() {
    if (!isBeside()) met.add([BESIDE]);
    sawBeside = true;
  }
  /** (A program that waits for its turn is asked for in every picture: its name is worked out once.) */
  function nameOf(vs, fs) {
    const by = names.get(fs) || names.set(fs, new Map()).get(fs);
    return by.get(vs) || by.set(vs, nameOfTexts(vs, fs)).get(vs);
  }
  const isLong = ({ vs, fs }) => vs.length + fs.length >= LONG;
  /** What the card says of one: true, it is through with it; false, it is at it. null: it knows of none such, for the program was let go of, or its context was taken away and given back since. */
  const saysOf = ({ gl, prog, status }) => gl.getProgramParameter(prog, status) ?? null;
  function through(i) {
    const [one] = begun.splice(i, 1);
    changedAt = now();
    if (one.learn) untold.set(one.prog, { learn: one.learn, isTold: false });
    if (one.isTelling) isKept = now() - one.at < PICTURE_MS;
    // (of a context that was lost meanwhile it says that it is through with all of them, and has made none)
    if (!isBeside() && !one.gl.isContextLost?.()) linked.push(nameOf(one.vs, one.fs));
    if (!begun.length && linked.length) met.add(linked.splice(0));
    // (a Mac's, an iPad's and an iPhone's does, whether it showed or not: where the system has kept them they are through in their order, and then nothing long would be made ahead on this visit)
    if (!begun.length && hasHands()) noteBeside();
    if (!begun.length && rowSigns >= TELLING) perSign = (now() - rowAt) / rowSigns;
    return one;
  }
  /** Does it take no longer than a picture, by what this card has made before, and by its pace? */
  const isQuick = (vs, fs) => (vs.length + fs.length) * perSign < PICTURE_MS || met.has(nameOf(vs, fs));
  /** Where the card has said nothing for so long nobody waits for them any more, but who began them. */
  function giveUp() {
    if (begun.length && now() - changedAt > GIVEN_UP_MS) begun.splice(0).forEach(leave);
  }
  /** Nobody waits for that one any more but who began it. */
  const leave = (one) => { silent.set(one.prog, one); };
  /** Is the card at one of them, and all else behind it? In a line the last is through last. */
  function isInLine() {
    giveUp();
    for (let after = null; begun.length && !worksBeside();) {
      const last = begun.at(-1), says = saysOf(last);
      if (says === null) leave(begun.pop());     // (it is no word on the others: a context that came back was taken for one whose card links side by side, and that for good)
      else if (says) after = through(begun.length - 1);
      else if (after?.gl === last.gl) noteBeside();
      else return true;
    }
    return false;
  }
  /** Beside its line: whichever it is through with. (And where one is before another that was begun before it, that is seen here.) */
  function lookAtAll() {
    for (let i = begun.length - 1, after = null; i >= 0; i--) {
      const one = begun[i], says = saysOf(one);
      if (says === null) leave(...begun.splice(i, 1)); else if (says) after = through(i); else if (after?.gl === one.gl) noteBeside();
    }
  }
  /**
   * A picture begins: what the card has to say of each program that it is through with is asked now, before it is given anything of that picture (card-line.js). Until Wed 30 Dec 2026 each was asked as it was taken, in the middle of a picture or in the turn behind one: a phone's page stood for all the passes
   * of that picture, 4 to 9 ms for each of some twenty programs in a visit's first two seconds.
   * The first may wait for the rest of the last picture; and then as many more as LEARN_MS has room for, for each has some forty uniforms to be told of, and the finer window's come fourteen at a time.
   */
  function learn() {
    if (isInLine()) return;
    lookAtAll();
    let from = NaN;
    for (const one of untold.values()) {
      if (one.isTold) continue;
      if (now() - from > LEARN_MS) return;
      one.isTold = one.learn() !== false;
      if (Number.isNaN(from)) from = now();
    }
  }
  /** So many are given to it at once beside its line: for a picture that waits for them (`isAwaited`), while the page rests, and beside pictures that run. */
  const mostOf = (isAwaited) => (isAwaited ? LOT : line.isResting?.() ? AT_REST : BESIDE_PICTURES);
  /** And so many of all, the short ones too: those that somebody waits for have a place whatever else is there. Before the first picture that is so for what stands in front alone (`isInFront`: of the figure's fifteen one is long). */
  const allOf = (isAwaited, isInFront = false) => (isInFront ? MANY + LOT : !line.hasBegun?.() ? mostOf(isAwaited) : isAwaited ? MANY + LOT : now() - waitedAt < WAITS_MS ? FEW : MANY);
  /**
   * Is it at more than `most` long ones, or at `all` of them (`gl`: of those for that canvas)? It is asked only as long as there may be, and once there are pictures only where it answers at once: Safari's card says also whether it is through with a program when it has come to the question, behind all that it was given, and a page that asked in the middle of its pictures stood for 4 to 36 ms, three to ten times in a visit's
   * first seconds. While pictures run what it said as this one began will do (learn).
   */
  function isAtMoreThan(most, all, gl = null) {
    // (nobody sees what stands there, and it is given all of them at once: a page that is opened behind another tab has a turn once in a second, and by eight in each turn an opening's thirty were not at the card for three)
    if (isUnseen()) return false;
    giveUp();
    const isMore = () => { const its = gl ? begun.filter((one) => one.gl === gl) : begun; return its.length >= all || (its.length > most && its.filter(isLong).length > most); };
    if (isMore() && (!line.hasBegun?.() || line.isFree())) lookAtAll();
    return isMore();
  }
  return {
    isInLine, learn,
    /** Is it at so many beside its line that a first draw would wait for them? `isAwaited`: for one that no picture runs beside, for whoever waits is better off with every hand at work. */
    isCrowded(isAwaited = false) {
      const isIt = worksBeside() && (isAwaited ? isAtMoreThan(LOT, LOT + 1) : isAtMoreThan(BESIDE_PICTURES, (line.hasBegun?.() ? FEW : BESIDE_PICTURES) + 1));
      if (isIt) waitedAt = now();
      return isIt;
    },
    /** Has it as many beside its line as it may have of those that nobody waits for; or of those that somebody does (`isAwaited`)? */
    isFull: (isAwaited = false) => worksBeside() && isAtMoreThan(mostOf(isAwaited) - 1, allOf(isAwaited)) && !isKept,
    /** Are they given to it a few at a time, for it has them done beside its line? */
    worksBeside,
    /** One is begun on `gl` (gl-utils.js, stageProgramSpec). `learn()`: what the card has to say of it is asked, and kept; false: its context is lost. Of a card that never says when one is through nothing is kept. */
    begin(gl, prog, vs, fs, learn = null) {
      const status = gl.getExtension?.('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
      if (status === undefined || !gl.getProgramParameter) return;
      if (!begun.length) { rowAt = now(); rowSigns = 0; }
      if (!isBeside() && !met.has(nameOf(vs, fs))) rowSigns += vs.length + fs.length;
      const name = nameOf(vs, fs), isTelling = vs.length + fs.length >= TELLING && !met.has(name) && !begunNow.has(name);
      begunNow.add(name);
      begun.push({ gl, prog, status, vs, fs, learn, at: now(), isTelling });
      changedAt = now();
    },
    /** Nobody asks any more whether it is through: it was finished (`isMade`), or let go of. */
    end(prog, isMade = false) {
      const i = begun.findIndex((one) => one.prog === prog);
      if (i >= 0) { if (isMade) through(i); else begun.splice(i, 1); }
      untold.delete(prog);
    },
    /** Is the card through with that program of `gl`, and can it be finished without a wait? In its line, once it is through with them all; and under pictures that move from the next one on that begins (learn), but `atOnce`, where the first picture of its canvas waits for it. null: it knows of none such any more. */
    isLinked(gl, { prog }, atOnce = false) {
      giveUp();
      const i = begun.findIndex((one) => one.prog === prog);
      if (i >= 0) {
        const says = saysOf(begun[i]);
        if (says === null) leave(...begun.splice(i, 1));
        if (!says) return says;
        through(i);
        const before = isBeside() ? -1 : begun.findIndex((one) => one.gl === gl);
        if (before >= 0 && before < i && saysOf(begun[before]) === false) noteBeside();
      } else if (silent.has(prog)) {
        const one = silent.get(prog), says = saysOf(one);
        if (!says) return says;
        silent.delete(prog);
        if (one.learn) untold.set(prog, { learn: one.learn, isTold: false });
      }
      const its = untold.get(prog);
      return !!its?.isTold || (!isInLine() && (atOnce || !its || line.isClear()));
    },
    isBeside,
    /**
     * May another be begun that nobody waits for, beside those that are being linked? In a line they would add up to one long stand: there one at a time, with the
     * pictures between them. But for a quick one, and a short one behind another, which cost next to nothing there; and the short one shows whether they go side by side.
     */
    hasRoom: (vs, fs) => !isInLine() || isQuick(vs, fs) || (begun.length === 1 && vs.length + fs.length < SHORT),
    /**
     * And beside its line: as many as leave a hand for the first draws (LOT, BESIDE_PICTURES). `isAwaited`: a picture waits for it, and of those each canvas has a LOT of its own; `isInFront`: and it is what stands in front. What it has met, and what the system has kept, takes none.
     * (For some hours of Wed 30 Dec 2026 two canvases that a picture waits for shared eight places. A page that opened on the Surface in the Jets had its figure 1.2 to 2.6 s later than with all of them given to the card at once, for the pane that gives it its ink has twice as many programs, and is begun first)
     */
    hasHand: (gl, vs, fs, isAwaited, isInFront) => isKept || met.has(nameOf(vs, fs)) || !isAtMoreThan(isLong({ vs, fs }) ? mostOf(isAwaited) - 1 : MANY + LOT, allOf(isAwaited, isInFront), isAwaited ? gl : null) || isKept,
    /** May one be linked before anybody needs it, under a picture that moves? In the line, only what is short or quick. */
    mayBeAhead: (vs, fs) => isBeside() || vs.length + fs.length < SHORT || isQuick(vs, fs),
  };
}
/** The card's, whichever context of the page they are for. */
export const theLinks = createLinks({ hasHands: linksBeside });
