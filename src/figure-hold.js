// figure-hold.js — a hand that brings a figure in space nearer, or turns it in its picture, has hold of the place of it that is under the hand: that stays there, and the figure's middle goes aside for it. One hold for the Surface's
// figure (gl3.js) and for the patch of Zip it up (vendor/zipper/render3d-motion.js), and for every hand: two fingers, a trackpad's pinch, a wheel, Safari's gestures, two taps (two-taps.js). No WebGL and no DOM here.
//
// On the Pattern and on what Unfold has laid open a place stays under the hand, and of that he said "Feels right" (Fri 25 Dec 2026). The figure came nearer about its own middle under every hand but two taps, until Thu 31 Dec 2026: the tip
// that he pinched at ran out of his fingers, by 219 px on an iPad as the figure came twice as near.
//
// How far a figure stands aside for that is told in four, in the measure of its own place (place-hand.js, placeUnit), right and down:
//   stood     the zoom that it had before a hand brought it nearer
//   lean      what a zoom about a place has made of it since. It goes with the zoom, and at `stood` there is nothing of it: made smaller again the figure stands where it stood
//   towed     and of that, how far two fingers have taken it that turned its picture, or went along as they pinched, as it was at the zoom `held`: it goes with the way back from there, and does not grow with the zoom under a key
//   carried   as much of what such two have taken it as the zoom has no room for, to take it back. A quarter of a turn about a tip, at the size that it stood in, leaves the figure beside its place. (Made half as large it comes home from that as well:
//             on a phone it could be lost beside the pane)

import { smooth, wrapTurn } from './gl-math.js';

const NO_WAY = Object.freeze([0, 0]);
/** A figure that no such hand has taken aside. */
export const NOT_ASIDE = Object.freeze({ stood: 1, lean: NO_WAY, towed: NO_WAY, held: 1, carried: NO_WAY });
/** The way back from a figure so many times as large, less one, has room for so many of its radii that two fingers have carried it. (More of them would be a leap) */
const ROOM = 1;
/** Two fingers pinch once they have parted, or closed, by so much, in logarithm, and turn the picture once they have turned by so much, radians;  and so far, px, their middle may slip until then: less than a fingertip. */
export const PINCH_SLACK = 0.045, TWIST_SLACK = 0.12;
const SLIPS = 24;
/** So far apart, px, two fingers have to stand for how they stand to one another to be read: nearer, and a px of either is many degrees. */
const TWIST_APART = 48;
/** Two that slide together part a little as well, and turn. For as long as that is less than so much of the way that they have gone, it is a slide;  and after so many px of one it is told anew, for they may stop and pinch there. */
const OF_THE_WAY = 1 / 8, ANEW = 2 * SLIPS;

const both = (f) => [f(0), f(1)], isNone = ([x, y]) => !x && !y;
/** Is there as much of a way aside as is seen, and as an address tells? (Under a quarter of a px on an iPad. A pinch in and out again leaves less than that) */
export const isSeen = ([x, y]) => Math.hypot(x, y) > 5e-4;

/** How far aside the figure stands, seen at that zoom. (What it has been carried by goes softly, and is gone softly) */
export function asideAt({ stood, lean, carried }, zoom) {
  const part = smooth((2 * zoom) / stood - 1);
  return both((i) => lean[i] + part * carried[i]);
}
/** How much of its lean is a hand's own way, at that zoom. (By the zoom alone, and not by the way there: two fingers that slide over the patch zoom it out and in again at each of their words) */
const towedAt = ({ stood, towed = NO_WAY, held = stood }, zoom) => { const part = zoom >= held ? 1 : Math.max(0, (zoom - stood) / (held - stood)); return both((i) => part * towed[i]); };
/**
 * It is as near as `zoom`, and was as near as `was`, by no hand that has hold of a place: by a key, or once a hold has been let go of. A lean goes in proportion, and so that is about the place that was held last, as two taps have had it since Mon 28 Dec 2026;
 * but not what of it a hand has gone itself. (Four presses of + after a pinch to 1.15 that had gone along by 60 px took the figure 760 px aside on an iPad, and nearly out of its pane)
 */
export function asZoomed(aside, was, zoom) {
  const { stood, lean } = aside;
  // (as small as it stood it leans only while it gives way at its end, for a moment: two-taps.js. And of a hair of a lean is nothing left: two fingers that had slid over the patch, or been in and out again, left one, and a key made it 30 px)
  if (isNone(lean) || !(was > stood)) return aside;
  if (!isSeen(lean)) return { ...aside, lean: NO_WAY, towed: NO_WAY };
  const k = Math.max(0, zoom - stood) / (was - stood), had = towedAt(aside, was), has = towedAt(aside, zoom);
  return { ...aside, lean: both((i) => k * (lean[i] - had[i]) + has[i]) };
}

/**
 * A hand takes hold of a place of the figure, which is as near as `zoom` and stands so far aside.
 * off(z) → [x, y]: how far from the figure's middle that place is seen at the zoom z, as the figure is turned now (offMiddle);   from: the zoom that the way back is reckoned from, where a hand goes on from another place without a rest
 */
export function takesHold(aside, zoom, off, from = zoom) {
  const isNearer = !isNone(aside.lean) && zoom > aside.stood, stood = isNearer ? aside.stood : zoom, first = off(stood), now = off(zoom);
  return { taken: zoom, from: isNearer ? Math.max(from, zoom) : zoom, stood, first, towed: isNearer ? towedAt(aside, zoom) : NO_WAY, carried: isNearer ? aside.carried : asideAt(aside, zoom), rest: both((i) => (isNearer ? aside.lean[i] : 0) + now[i] - first[i]) };
}
/**
 * How much is left, on the way back to `stood`, of what is to be gone there: at first hardly less, for whoever steps out a little holds a place too, and at the end it comes to rest by and by. (By the square of the way it came home at its fastest: on an iPad the
 * figure's middle went by 40 px in a picture under a quick pinch, and in the next stood still)
 */
function leftAt({ from, stood }, zoom) {
  if (zoom >= from) return 1;
  const way = Math.max(0, (zoom - stood) / (from - stood));
  return way ** 2 * (6 - 8 * way + 3 * way ** 2);
}
/**
 * How far aside it stands for that hold, as near as `zoom` now.   off: as above, as the figure is turned now;   went: how far the hand itself has gone since, in the same measure
 * It is held to the last digit from the size on that it was taken at, however the picture is turned and wherever the hand goes. Made smaller than that it is on its way to where it stood: so is the place, if it is the one that was held on the way in,
 * and any other gives way by and by.   always: it is held at every size (two taps, at whose end the picture gives way and comes back)
 */
export function heldAt(hold, zoom, off, went = [0, 0], always = false) {
  const { taken, stood, first, rest } = hold, at = off(stood), by = both((i) => went[i] + first[i] - at[i]), far = Math.hypot(...by);
  const room = ROOM * (Math.max(zoom, taken) / stood - 1), part = far > room ? room / far : 1, left = zoom < taken && !always ? leftAt(hold, zoom) / leftAt(hold, taken) : 1, near = off(always ? zoom : Math.max(zoom, stood));
  return { stood, lean: both((i) => left * (rest[i] + part * by[i]) + at[i] - near[i]), towed: both((i) => left * (hold.towed[i] + part * by[i])), held: zoom, carried: both((i) => hold.carried[i] + (1 - part) * by[i]) };
}

/** The same hold in another frame, where the figure has been given one meanwhile (a step of Zip it up, another drawing that came in its place): `was` and `is` are `off` of its place in the two, as it is turned now. No hand has done that: it goes with the way back */
export function reframed(hold, was, is) {
  const a = was(hold.stood), b = is(hold.stood);
  return { ...hold, first: both((i) => hold.first[i] + b[i] - a[i]), rest: both((i) => hold.rest[i] + a[i] - b[i]) };
}

/**
 * How far from the middle of its figure a place is seen, for `off` above: `right`, `up` and `near` (toward the eye) are how far it is from that middle along the eye's own axes, `far` is how far the eye is from it at a zoom of 1, and wide, high:
 * how large a length of 1 is seen from 1 away, along and up the picture.
 */
export const offMiddle = ({ right, up, near, far, wide, high }) => (zoom) => { const k = 1 / (far / zoom - near); return [k * wide * right, -k * high * up]; };

/**
 * Two fingers have come from `was` to `now`, { x, y, d } each, their middle and how far they are apart, and have turned by so much: do they pinch by that, or turn the picture? → [x, y], where the place is that they have hold of, and that comes between them
 * now; null: they do not, or only slide together, and that moves no figure. The place is what was between them as they came down. (One of them may rest, and the middle goes half as far then as the other.) But two that have slid farther than that together
 * hold what is between them by now.
 */
export function placeOfPinch(was, now, turned = 0) {
  const go = [now.x - was.x, now.y - was.y], far = Math.hypot(...go), own = (Math.abs(now.d - was.d) + now.d * Math.abs(turned)) / 2;
  if (own < OF_THE_WAY * far || !(Math.abs(Math.log(now.d / was.d)) > PINCH_SLACK || Math.abs(turned) > TWIST_SLACK)) return null;
  return far > Math.max(own, SLIPS) ? [now.x - (go[0] * own) / far, now.y - (go[1] * own) / far] : [was.x, was.y];
}

/**
 * Two fingers that have come down on a figure as `was`, { x, y, d, a }, a: how they stand to one another. They have hold of what is between them from the first step of theirs that moves it, and it goes with them as soon as they are known to pinch (placeOfPinch). Two
 * that slide let go of it, and hold what is between them where they pinch in the end.
 *   holds(x, y)   they have hold of what is seen there;   comes(x, y)   that is to come so far, between them;   letsGo()
 *   → goes()   does the place go with them;   moves(id, now, { begun, turns })   one of them has moved, id, and the place does not go with them as yet. begun: do they bring the figure nearer or turn it by now;  turns: do they turn it?
 * A browser tells of one finger and then of the other, and whether they pinch is asked at every second word alone: between the two of an even slide of 6 px in a picture they stand farther apart by more than a pinch begins with, and the whole figure went along
 * with it. (Where one of them rests the other is told of twice on end)
 */
export function createPair(was, { holds, comes, letsGo }) {
  let from = was, half = null, is = '';
  return {
    goes: () => is === 'goes',
    moves(id, now, { begun = true, turns = false } = {}) {
      const isWhole = half !== null, at = isWhole && begun ? placeOfPinch(from, now, turns ? wrapTurn(now.a - from.a) : 0) : null, far = Math.hypot(now.x - from.x, now.y - from.y);
      half = isWhole && half !== id ? null : id;
      if (at) {
        if (is !== 'holds' || at[0] !== from.x || at[1] !== from.y) holds(...at);
        comes(now.x - at[0], now.y - at[1]); is = 'goes';
      } else if (isWhole && far > SLIPS) {
        if (is === 'holds') letsGo();
        is = 'slides';
        if (far > ANEW) from = now;
      } else if (begun && !is) { holds(was.x, was.y); is = 'holds'; }
    },
  };
}

/**
 * How two such fingers turn the figure's picture: not before they have gone round by TWIST_SLACK, for two that pinch turn a little without meaning to.
 *   goes({ d, a }) → how far they have gone round since they were asked last, radians, as a clock goes;   isOn()   do they turn it by now;   anew()   one of them is another one, or has gone on without: how they stand is read afresh
 */
export function createTwist() {
  let was = null, gone = 0, on = false;
  return {
    isOn: () => on,
    anew() { was = null; },
    goes({ d, a }) {
      const by = d > TWIST_APART && was !== null ? wrapTurn(a - was) : 0;
      was = d > TWIST_APART ? a : null;
      if (on) return by;
      gone += by; on = Math.abs(gone) > TWIST_SLACK;
      return 0;
    },
  };
}

/**
 * The hold that hands have of one figure. Its places are px of the pane.
 *   placeOn(x, y)   the place of the figure that is seen there, in the figure's own space, for `off`;   null: a hand holds none there, and the figure comes nearer about its middle
 *   off(p, frame)   offMiddle of such a place, as the figure is turned now, in that frame, or in the one that it has now
 *   pane()          [wide, high, the measure of a figure's own place in it, px]
 *   stands()        { zoom, aside, kind, frame, by }: how near the figure is, how far aside, what body is seen, to be told from another by ===, how it is framed, and all else that it stands by, each to be told from another by ===
 *   isAtWork()      is a hand on it that holds a place, or something of the way of one still to come?
 *   isTurning()     is something of a turn still to come, that another hand has made?
 */
export function createFigureHold({ placeOn, off, pane, stands, isAtWork, isTurning = () => false }) {
  // (spot: the place that is held, { p, at, where it was as it was taken, went, how far the hand has gone from there, seen, seenAt then, hold, always: as above, kind: the body's, frame: the last picture's;  on: a hand has it now, and does not only remember it;  left: how all stood as that let go;
  //  tapped: it was a finger's or a pencil's two taps, and nothing has pointed at a place of the figure since;  turns: another hand's turn was still being played out as it was taken })
  // (bare: where a cursor has found nothing to hold;  looked: what two fingers have found between them as they came down, { at, p, left, as above })
  let spot = null, bare = null, looked = null;
  const isBy = (at, x, y) => Math.abs(at[0] - x) < 0.5 && Math.abs(at[1] - y) < 0.5;
  /** Where the hand has the place now. (No farther than the pane goes: fingers may go on beside it, and what they hold stays in sight. But two that took hold beside it have it there, or it would leap to the edge) */
  const at = () => { const ends = pane(); return both((i) => Math.min(Math.max(ends[i], spot.at[i]), Math.max(Math.min(0, spot.at[i]), spot.at[i] + spot.went[i]))); };
  const asLeft = () => { const { zoom, aside, by } = stands(); return { zoom, aside, by }; }, isLeftSo = (was) => { const now = asLeft(); return !!was && was.zoom === now.zoom && was.aside === now.aside && was.by.every((v, i) => v === now.by[i]); };
  /** Where the place p is seen, from where the figure's middle would stand by itself. */
  const seenAt = (p) => { const { zoom, aside } = stands(), by = asideAt(aside, zoom), far = off(p)(zoom); return both((i) => by[i] + far[i]); };
  /** Is the place that it remembers still where the hand had it? (A figure made smaller than it stood, or on its way home from another place, has taken it from there) */
  const isThere = () => { const now = seenAt(spot.p), hand = at(), unit = pane()[2]; return Math.hypot(...both((i) => (now[i] - spot.seen[i]) * unit - (hand[i] - spot.at[i]))) < 0.5; };
  const H = {
    isOn: () => !!spot?.on,
    drop() { spot = bare = null; },
    /** A hand has gone. Once nothing of its way is still to come the place is only remembered. (Told as it lifts, too: from fingers that have come to rest no picture comes any more) */
    lifts() { if (spot?.on && !isAtWork()) Object.assign(spot, { on: false, left: asLeft() }); },
    /** Two fingers have come down with that place between them. It is looked for now, when nothing moves as yet: a large figure takes some ms the first time, and that would be in the first picture of the pinch */
    looks(x, y) { H.points(); bare = null; looked = { at: [x, y], p: placeOn(x, y), left: asLeft() }; },
    /** A hand takes hold of what is seen there. → does it hold anything? */
    take(x, y, { always = false, tapped = false } = {}) {
      const { zoom, aside, kind, frame } = stands(), p = looked?.at[0] === x && looked.at[1] === y && isLeftSo(looked.left) ? looked.p : placeOn(x, y);
      // (a pointer that goes on while its wheel turns takes one place after another, and the way back is that of the first)
      spot = p && { p, at: [x, y], went: [0, 0], seen: seenAt(p), hold: takesHold(aside, zoom, off(p), spot?.on ? spot.hold.from : undefined), always, kind, frame, tapped, turns: isTurning(), on: true, left: null };
      return !!spot;
    },
    /**
     * The cursor of a wheel, or of two fingers on a trackpad, brings the figure nearer from there. Where it has not moved, and the place that it had last is still there, that goes on, and in and out again is the very view. (But where a finger has tapped twice the cursor rests
     * somewhere, and not where he points: until it moves its wheel is at no place of the figure, as a key is.) And while something of its way is still to come it holds what it held as that began, or nothing, though the figure may have come under it since
     */
    grip(x, y) {
      if (spot?.tapped || (!spot?.on && bare && isBy(bare, x, y) && isAtWork())) return;
      if (!Number.isFinite(x + y)) { spot = null; return; }
      if (spot && isBy(at(), x, y) && (spot.on || (isLeftSo(spot.left) && isThere()))) Object.assign(spot, { on: true, always: false }); else bare = H.take(x, y) ? null : [x, y];
    },
    /** A pointer moves over the figure, and is not down; or two fingers have come down on it. It is where he points, from now on. */
    points() { if (spot) spot.tapped = false; },
    /**
     * The figure has been turned on by so much as another hand's turn still had to go, a finger's before the second one came to pinch, or that of two on a trackpad, as this hand took hold. That goes about the figure's middle, as it began, and what is under the hand now is
     * held from here on. (Held through it, a place took the figure aside for good)
     */
    turns() { if (spot?.on && spot.turns) H.take(...at(), spot); },
    /** The hand that has it goes on by so much. */
    goes(dx, dy) { if (spot) spot.went = [spot.went[0] + dx, spot.went[1] + dy]; },
    /** How far aside the figure would stand for it at that zoom, as all else stands now. */
    asideFor: (zoom) => heldAt(spot.hold, zoom, off(spot.p), at().map((v, i) => (v - spot.at[i]) / pane()[2]), spot.always),
    /**
     * A picture: tell(aside) is told how far aside the figure stands for it now. (As the figure begins to open under the hand, or has shut, or another drawing has come in its place, what is seen there is another place, and that one goes on)
     */
    keep(tell) {
      const { always, tapped } = spot, { zoom, kind, frame } = stands();
      Object.assign(spot, { hold: reframed(spot.hold, off(spot.p, spot.frame), off(spot.p, frame)), frame });
      tell(H.asideFor(zoom));
      if (spot.kind !== kind && !H.take(...at(), { always, tapped })) return;
      H.lifts();
    },
  };
  return H;
}
