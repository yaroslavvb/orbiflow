// page-open-hand.js — a hand on a surface that Unfold has laid open: on its flat tile, and on the copies as they come.
//
// Asked on Thu 24 Dec 2026 whether a drag there should turn the sheet or slide the picture, as it does at the end of Unfold, he said: "Slide it". The picture is flat from the tile on, and it is the Pattern's:
// so the hand is the Pattern's own (pattern-gestures.js), with all that it can do: a drag and its run, two fingers that slide, turn and zoom, a trackpad, a wheel. Until then none of it moved anything there.
//
//   on()            does a hand on the stage hold the open tile and its copies now?   has()  has the Pattern the hand there, and the keys: so, or as it stands there itself at the end (page-print.js, lent)?
//   step(t, dt)     the frame's step of the Pattern's hand, wherever it is; and of the picture's way back
//   moved(M)        the Pattern has gone by the motion M (page-camera.js): what lies open goes with it (open-hand.js, torus-print.js);  isTooFar(M)  it is not to;  chartTaken()  it stands in another chart, in the middle of its pane
//   turns(find)     another chart has the Pattern go by the motion that `find` says;  → false: with no hand on what lies open that is the page's own to do
//   zoomBy(log)     a key brings it nearer, about the middle, by that logarithm
//   lands(p, q)     where the place p of a ball has to turn to, for it to be at q, under the hand, once the ball has drawn back, or come near again, by that turn (open-ball.js, heldAt; page-camera.js, slideSphere);  resized()  it has been brought nearer
//   comeBack()      the picture goes back to where it would have been without the hand, before the tile folds up. → the seconds that it takes
//   unroll(journey) the way, for the stage to show it: the tile stays flat until the picture is back
//   takeSide(anew)  the side of the figure that the eye sees is the one to open, and where the surface opens on the middle of its tile the Pattern stands about that one's, if nobody has moved it: lead();  stand()  the same, in another chart;  leadBack()  it stands as its surface opens again;  stays()  it is left where it stands
//   asOpened()      how an address is to tell the Pattern then: as its surface opens;  null: as it stands
//   put(part)       a hand's part as an address has it (open-hand.js, handOf), as the page opens;  part()  what the address is to say of it, null where there is none
//   stoodBy(stand)  the ball is stood for another chart, by stand()
//   placedBefore()  how near the Pattern stood before the hand, and where it had its middle: { zoom, off }; null where none has moved it
//   takes(ev)       will this pointer's or wheel's event have hold of what lies open? For the episode, which hears it first (skip-log-capture.js);  walls: so often the wall has held it (page-fidelity.js)
//
// What the hand does is done to the Pattern itself, which stands behind this stage as it will at the end: its view, its zoom and its middle. The hand's px are told to it in the picture as it is seen here, which is
// larger and higher up as yet (disc.js, seenAs).

import { request } from './loop.js';
import { standsAsItOpens, whileNamed } from './model.js';
import { opensAmid } from './tree.js';
import { calmMotion, nowMs } from './browser.js';
import { isNone, lessOf, wayOf } from './open-hand.js';
import { heldAt } from './open-ball.js';
import { liftToS2 } from './sphere.js';
import { I3, PLANES, apply, mul, sameView } from './three-planes.js';
import { ORIGIN } from './hyp.js';
import { DEEP_ENTER_LOG_Z } from './hyp-deep-zoom.js';
import { tcAddressText } from './fluid-domain.js';
import { tcStandAgain, tcStanding } from './tc-kernel.js';
import { isFrieze, isRosette } from './euclid-chart.js';
import { unfoldsOnto } from './chart-kinds.js';
import { smooth } from './gl-math.js';
import { WHEEL } from './wheel-kind.js';

/** So long the picture takes to come back, s: for a hand's width and for a long way. And so long the fold takes to come up with a thumb that has gone on into it meanwhile. */
const BACK = 0.3, BACK_FAR = 0.12, BACK_MOST = 0.7, CATCH = 0.25;
/** A thumb takes the picture back before it comes to the tile: so few copies are out by then, and so much farther out they were. (One that trembles as it goes on, or goes back a little, leaves it where it is) */
const FEW = 0.35, SWING = 0.06;
/** Out of sight by so much of the plane's own unit, and with no hand on it, the picture comes in. It sets off softly and comes to rest softly, and is the fastest after so long, ms. */
const BEYOND = 1e-3, IN = 60;
/**
 * But from far out it gathers pace by no more than that, px in an ms each ms, and goes no faster than a strong flick, px in an ms: from seven units off it set off as if it had been struck, a hundred px in a picture.
 * From farther off than AFAR, px, it is as much quicker, and takes no longer. (Two fingers that part by the rim of the disc bring it ten times nearer, and 13,000 px out of sight: at a flick's pace that was five seconds)
 */
const GATHERS = 0.029, FASTEST = 3, AFAR = 1400;
/** So far, of the plane's own unit: nothing of the tile is to be seen there, and a little farther on the numbers give out. */
const FARTHEST = 11;
/** The hand rests, ms after the picture last moved. */
const REST = 260;
/** So near to where its surface opens (model.js, standsAsItOpens) the Pattern is nobody's: a slider keeps what is in the middle there, and has the view so far from home by now at the most. */
const UNMOVED = 0.25;

export function createPageOpenHand({ page, ask, parts, dom: { $, stage3El } }) {
  const { disc, stage } = parts, canvas = $('c3');
  const print = () => parts.loop.torusPrint;
  const kappaOf = () => ({ H: 1, E: 0, S: -1 })[page.view.m.kind];
  const on = () => !!page.view.m && !!print().flat, has = () => on() || parts.print.lent();
  // (or does it lie there, and is still to be seen: put)
  const isLaid = () => !!page.view.m && !!print().isLaidOpen;

  // ---- what is done to the Pattern
  // (before: how that stood as what is under way began, for the first motion of a hand. null: nothing is, and what moves the Pattern then is no hand;  left: on the way back, what is left of the hand's motion then)
  let before = null, stirred = false, left = null;
  const standsNow = () => { const { st } = page.view.m; return { view: st.view.slice(), root: st.root, perm: st.colorPerm?.slice(), stood: tcStanding(st), zoom: page.view.patZoom, off: disc.placed().off }; };
  function under(act, given = over()) {
    if (before) return act();
    const was = before = standsNow();
    try { return act(); } finally {
      if (isLaid() && (page.view.patZoom !== was.zoom || disc.placed().off.some((v, i) => v !== was.off[i]))) { stirred = true; print().movedBy(null, was); }
      if (stirred && !home) keepIn(given);
      before = null;
      // (as a hand lets go, the page may tell the pattern from another tile, nearer to the middle: the same picture by another name, and what the tile wears is drawn by that)
      if (on() && !print().told) { stirred = true; print().stoodAnew(); }
      if (stirred) { stirred = false; print().layAnew(); }
    }
  }
  /**
   * What lies open stays in sight (open-wall.js): what is thrown, or slid on a trackpad, goes no farther, and what stood beyond already (`given`) is no farther then. But what a hand has hold of stays under it, wherever
   * that is, and comes in once it is let go of (stepIn). (A rosette stands about its point, which nothing slides. And a ball goes all the way round, as the Pattern's does, stays where it is let go of, and has no wall)
   */
  let walls = 0;
  function keepIn(given) { const back = !disc.hasHand() && wall(given)?.back; if (back) { walls++; inward = true; try { parts.camera.carryBy(back); } finally { inward = false; } } }
  const wall = (given) => (print().hand && on() && !isRosette(page.view.m) ? stage.sheetSeen(given)?.wall ?? null : null), over = () => wall()?.over ?? 0;
  /**
   * Is that motion one that a hand is not to make? (page-camera.js, moveStep) In the hyperbolic plane it takes the picture no farther than FARTHEST from where that stood: one finger that goes from rim to rim of the disc
   * makes ten units.   inward: while the picture is brought in again that is not asked
   */
  let inward = false;
  function isTooFar(M) {
    if (!before || home || inward || !isLaid() || kappaOf() <= 0) return false;
    const { hand } = print(), at = hand ? [hand.by[2], hand.by[5], hand.by[8]] : ORIGIN;
    return apply(M, at)[2] > Math.max(Math.cosh(FARTHEST), at[2]);
  }
  /** What a hand does, done where the picture is seen. moves: not while it only rests there. */
  function onSheet(act, moves = true) {
    if (!on()) return act();
    // (once it is home and the fold comes up with the thumb no hand is at work: what was given back then went again for a quarter of a second, and for good where Unfold was shut meanwhile)
    if (moves && free()) putAside();
    const seen = stage.sheetSeen();
    if (!seen) return act();
    disc.wall = disc.hasHand() || isRosette(page.view.m) ? null : seen.wall;
    high = seen.up;
    try { return under(() => disc.seenAs({ ...seen, zoom: page.view.patZoom }, act)); } finally { disc.wall = null; }
  }
  /**
   * What the Pattern has and the picture that lies open has not: its deep camera (hyp-deep-zoom.js), a zoom of Riemann's sphere that is nearer than the plane goes, and under Plain that ball's own middle, wherever a
   * wheel has brought it. A hand puts it aside with its first motion, and the picture goes on as it lies. The Pattern has it back once that is home again, or where nothing has moved after all. (Until Fri 25 Dec 2026
   * a look at Unfold took 735 times down to 16, with no hand on it, and at 126 times on the sphere the open tile shrank to a sixteenth of its size under the first drag. And under Plain it leapt then by as much as
   * the ball stood aside, 600 px)
   */
  let aside = null;
  function putAside() {
    const { deep, off } = disc.placed(), lies = print().ends();
    if (print().hand || aside || !(deep || page.view.patZoom > lies.zoom || lies.off.some((v, i) => v !== off[i]))) return;
    aside = { ...standsNow(), deep, log: page.view.patLogZoom };
    // (the view stays: the tile is laid by it, and would turn at a stroke)
    if (deep) disc.setDeep(null);
    parts.camera.placeAt(lies.zoom, lies.off);
    print().stoodAnew();
  }
  const placedBefore = () => (print().hand ? aside ?? print().hand : null);
  /**
   * With Time + Color, which copy the Pattern stands on told from the tile of before the hand: so it stood there, under whatever assignment is on now. (Kept as the hand came, it said nothing of one that was put on beside the slid
   * tile, and the link opened in other colours: Fri 25 Dec 2026)
   * (In the plane no hand changes it. What is kept there of 2222 is how that was told before a Cut; until Sat 26 Dec 2026 it was dropped where the end of Unfold came before the picture was home, and the next cut had other colours)
   */
  const stoodThen = ({ by, ...name }) => (kappaOf() > 0 ? whileNamed(page.view.m, { ...name, view: mul(by, name.view) }, () => tcStanding(page.view.m.st)) : tcStanding(page.view.m.st));
  function giveBack() {
    if (!aside) return;
    const { deep, log, zoom, off, ...name } = aside;
    aside = null;
    parts.pane.nameAgain(name);
    parts.camera.placeAt(zoom, off);
    if (deep) { disc.setDeep(deep); page.view.patLogZoom = log; }
    print().stoodAnew();
  }
  function moved(M) {
    if (!isLaid()) return;
    // (another chart was taken, and has a rule of its own for how the Pattern stands in it: what the hand did stays as it is)
    if (before) { stirred = true; print().movedBy(M, before, left); resized(); } else print().carriedBy(M);
  }
  /**
   * Another chart: the Pattern stands in the middle of its pane, and so it would have stood before the hand. (With no hand what lies open is told of that too: until Fri 25 Dec 2026 it kept the middle of the chart before, and leapt by as much
   * under the first px of a drag, or at the end. There it is the Pattern's own affair: the stage was told of the closed figure, which stood over it)
   */
  function chartTaken() {
    const { hand } = print();
    aside = null;
    // (a ball is as near as it was until it is seen in that chart: page-charts.js, keepZoomWithin)
    if (hand && on()) print().standsAt(kappaOf() < 0 ? hand.zoom : ask.clampPatZoom(hand.zoom), [0, 0]); else if (!hand && told && told.tile !== 1) print().stoodAnew();
    if (home) { home = null; comeBack(); }
  }
  /**
   * The band has its line level, and the next chart has it as it was before (page-charts.js). While a hand has slid what lies open that is asked of the Pattern as it stood before, for so it stands at home; and the open tile stays where it is.
   * (By the slid one it was level at home by a place that he had left, and the tile leapt by up to 340 px as the band was taken and by 270 more as it came home. Found by a walk by lot, Fri 25 Dec 2026)
   */
  function turns(find) {
    const { hand } = print();
    if (!hand || !told || !on() || kappaOf() <= 0) return false;
    const gone = page.view.gone;
    page.view.gone = mul(PLANES[1].inv(hand.by), gone);
    const M = whileNamed(page.view.m, hand, find);
    page.view.gone = gone;
    if (M) print().wentBefore(M);
    return true;
  }
  /**
   * Lee's triangle has the ball stand by its own axes (sphere.js, standSphere). It was to stand so before the hand, with the tile open that is nearest to the middle there; and what the hand did
   * comes after it. (Until Fri 25 Dec 2026 the sheet leaned once the picture had come home, and at the end the globe had nothing of a slide that was made while the Pattern had that sheet)
   */
  function stoodBy(stand) {
    const { hand } = print(), { st } = page.view.m, was = st.view;
    if (!hand || !isLaid()) { stand(); return; }
    st.view = hand.view;
    if (!stand()) { st.view = was; return; }
    print().letGo();
    const home = { ...standsNow(), zoom: hand.zoom, off: hand.off };
    st.view = mul(hand.by, st.view);
    print().movedBy(hand.by, home);
  }
  const zoomBy = (log) => { touched(); onSheet(() => disc.zoomBy(log)); };

  // ---- a ball that is as large as its turn leaves it (open-ball.js)
  // (high: so far its middle stood above the pane's as the disc was told of it last, px)
  let high = 0;
  /** How large it is and how high it stands, turned by M more. */
  const ballNow = (M = I3) => { const had = print().hand ?? { ...(before ?? standsNow()), by: I3 }; return stage.ballSeen({ hand: { ...had, by: mul(M, had.by) }, zoom: page.view.patZoom }); };
  function resized() { const now = kappaOf() < 0 && disc.isElsewhere() ? ballNow() : null; if (now?.own || (now && disc.ownBall())) { disc.ballIs({ ...now, up: now.up - high }); high = now.up; } }
  function lands(p, q) {
    const { r, up } = ballNow();
    return heldAt(liftToS2(p), [q[0] * r, q[1] * r], (M) => { const then = ballNow(M); return { r: then.r, up: then.up - up }; }, { r, own: disc.ownBall() });
  }

  // ---- the way back
  // home: { at: when it began, ms, less: what is left of the hand's part when a share of the way is gone, gone: that share };  late: since when the fold comes up with the way
  // strays: when it last came in a step from out of sight, ms (0: it is in sight);  pace: how fast, of the plane's own unit in an ms;  haste: and so many times quicker than a flick it may go, from afar
  // lifts: a hand has let go, and the next step sees what is to come of it.  (The page's loop may be asleep, for a finger that rests moves nothing; and it plays no frame in which nothing moves: frame-state.js, gate. Until
  // Fri 25 Dec 2026 what a finger had taken out of the pane, had held there and let go of stayed out there, under a print that is a rule)
  let home = null, late = null, strays = 0, pace = 0, haste = 1, lifts = false;
  disc.carried = () => !!(home || late || strays || lifts);
  const lifted = () => { lifts = true; request(); };
  function comeBack() {
    if (!print().hand || !isLaid()) return 0;
    if (!home) {
      letGo();
      held = false;
      const { hand } = print();
      const now = { zoom: page.view.patZoom, off: disc.placed().off }, kappa = kappaOf(), less = lessOf(hand, kappa, now);
      // (at once where it has gone nowhere, or where nobody has seen it as yet. And where little motion is asked for, and then another picture is no pop, as with the Pattern's own way home: page-places.js, goHome)
      const unseen = isNone(hand, now) || !on(), calm = !unseen && calmMotion();
      if (calm) parts.meters.fidelity.suppress(450);
      if (unseen || calm) { homeNow(); return 0; }
      const s = Math.min(BACK_MOST, BACK + BACK_FAR * wayOf(hand, kappa) + BACK_FAR * Math.abs(Math.log(now.zoom / hand.zoom)));
      home = { at: nowMs(), ms: 1000 * s, less, gone: 0 };
      request();
    }
    return Math.max(0, home.ms - (nowMs() - home.at)) / 1000;
  }
  /**
   * The Pattern goes a step on, to where so much of the hand's part is left, and what lies open goes along. (Both are told by the way itself: a step that was reckoned from where the last one had come to
   * had that one's error twice over. From five units off, in forty pictures, that threw the open tile across the pane. Found Thu 24 Dec 2026)
   */
  const goTo = ({ by, step, zoom, off }) => under(() => {
    left = by;
    try { parts.camera.carryBy(step); } finally { left = null; }
    if (page.view.patZoom !== zoom || off.some((v, i) => v !== disc.placed().off[i])) parts.camera.placeAt(zoom, off);
  });
  const homeNow = () => { const { hand } = print(); goTo(lessOf(hand, kappaOf(), { zoom: page.view.patZoom, off: disc.placed().off })(1)); isBack(); };
  /** Nothing is left of it. The Pattern has its first name again, too: a hand that has gone far has it told from another tile, which another picture may lie on. */
  function isBack() {
    home = null;
    parts.pane.nameAgain(print().hand);
    print().letGo();
    giveBack();
    print().layAnew();
    parts.url.touch();
  }
  function stepHome(t) {
    if (!home) return false;
    if (!print().hand || !on()) {
      // (the end of Unfold came first: the Pattern itself stands there now, and has what is left of the way at once)
      const { hand } = print();
      home = null;
      // (it is stood in another picture, and has the copy that it stood on there)
      if (hand && told?.tile === 1) { const stood = stoodThen(hand); parts.pane.nameAgain(hand); tcStandAgain(page.view.m.st, stood); parts.camera.placeAt(hand.zoom, hand.off); giveBack(); }
      return false;
    }
    const s = (t - home.at) / home.ms, gone = smooth(s);
    goTo(home.less(gone, home.gone));
    home.gone = gone;
    if (s >= 1) isBack();
    return true;
  }

  // ---- the way of Unfold, as the stage is to show it
  // told: how far the page has it;  peak: how far out the copies were at most since a hand last did anything
  let told = null, peak = 0;
  // ---- where nobody has moved the Pattern
  /**
   * Of oo, ooo and their like, whose Pattern opens on the middle of its tile (tree.js, opensAmid), what is in the middle as that lies flat is in the middle at the end as well, and as upright (his notes of Fri 1 Jan 2027, 14:04 and
   * 14:07). Seen from behind another tile opens, the mirror image of that one. So a Pattern that stands as its surface opens is stood about the tile that is to open, out of sight, before anything of it does; and as it stood again once the
   * figure has shut. And on every other surface where the Pattern has the tile in its middle that opens in front, 3333 and 2222 among them, the one that opens from behind is stood in its place (torus-print.js, toMiddle): else the last stretch took
   * that aside by as much as the two lie apart, 1.3 of the plane's units on 3333. Where the Pattern stands elsewhere, or he has moved it himself, the way ends on it as it stands. (Brought nearer about its middle it is not moved.)
   * led: how it stood before (its name, and the copies' colours), by what motion it was taken from there, the view that it has had since, and which copies of the tile looked alike (torus-print.js, alike). null: it is not Unfold's to
   * stand anywhere.   inFront: and the Pattern itself is in front so (stays)
   */
  let led = null, inFront = false;
  const isShut = (at) => !at || (at.t === 1 && !at.tile);
  const isPlain = ({ off, deep }) => !off.some(Boolean) && !deep;
  const isLed = () => { const m = page.view.m, { hand } = print(), at = hand ?? standsNow(); return !!led && led.m === m && sameView(at.view, led.at) && isPlain(hand ? placedBefore() : { ...at, deep: disc.placed().deep }); };
  function leadBack() {
    const was = isLed() && !print().hand ? led : null;
    led = null;
    if (!was || sameView(was.by, I3)) return;
    parts.camera.carryBy(PLANES[kappaOf()].inv(was.by));
    parts.pane.nameAgain(was); tcStandAgain(was.m.st, was.stood);
    parts.loop.camAcc.resetFidelity();
  }
  function lead() {
    leadBack();
    const m = page.view.m, now = standsNow();
    // (a globe has no such middle, and a strip and a rosette lie about a line or a point)
    if (kappaOf() < 0 || isFrieze(m) || isRosette(m) || !unfoldsOnto(ask.activeChart()) || !isPlain({ ...now, deep: disc.placed().deep }) || !standsAsItOpens(m, UNMOVED)) return;
    const by = print().toMiddle(m.kind === 'H' && opensAmid(m.st) && standsAsItOpens(m));
    if (!by) return;
    // (it is no travel to the meters, as in `put`. And where the copies are not alike the one that opens is the one that the Pattern is told from: so that stays, as far off as it lies now, or another one would open. Until the last build before it was
    // live ooo and oo ended 4.7 and 3.5 aside from behind under Time + Color)
    if (!sameView(by, I3)) { parts.camera.carryBy(by); if (print().alike !== true) { parts.pane.nameAgain({ ...now, view: mul(by, now.view) }); tcStandAgain(m.st, now.stood); } parts.loop.camAcc.resetFidelity(); }
    led = { ...now, m, by, at: m.st.view.slice(), alike: print().alike };
  }
  /** The side that the eye sees is the one to open; and with Unfold up the Pattern stands for it. (Asked as all of it is made, as the page opens, as Unfold comes up and as a hand has turned the figure: page-print.js, page-guests.js) */
  function takeSide(anew = false) {
    if (isShut(told) && (print().takeSide() || anew) && parts.guests.unfNow()) standAbout();
  }
  // (how long the way is laid out goes by how far the tile has to go: page-guests.js, ownOpening)
  function standAbout() { lead(); print().stoodAnew(); if (told) print().layAnew(); }
  /** From the end of Unfold he goes to the Pattern, which comes to the front as he sees it there, and is led on from where its surface opens the next time, if he has not moved it by then. (Shut otherwise, it is where its surface opens, out of sight) */
  const stays = () => { inFront = true; };
  /** A chart has been taken that the stage unfolds onto: back from one that it does not, the Pattern is stood about the tile again. */
  function stand() { if (!print().hand && !isLed()) standAbout(); }
  /**
   * An assignment that is put on or taken off, and another print, may have another copy of the tile lie open. That one is in the middle then, and what a hand has done comes after it, as in a page that is opened so. (At the end the Pattern
   * stays as he sees it.) Or the other side of the figure: the Swirls, the Scrolls and Draw lie open on its front alone (torus-print.js, seesBack), and by the key Unfold opens in the Quotient, on the side that he sees. Then the Pattern is stood
   * for that one at the end as well, for it is another picture there anyway, with its drawing in the middle
   */
  function keepMiddle() {
    const isOther = !!told && !isShut(told) && print().takeSide();
    if (!isOther && (!led || !told || led.alike === print().alike)) return;
    if (!isOther && (told.tile === 1 || !isLed())) { led = null; return; }
    const had = home ? null : part();
    if (print().hand) homeNow();
    standAbout();
    if (had) put({ by: had.by, ...had.now });
  }
  /** How an address is to tell the Pattern where Unfold itself has it about the tile: as its surface opens, and on which copy. null: as it stands */
  function asOpened() {
    if (!told || !isLed()) return null;
    const { view, root, perm, by } = led, { hand } = print();
    return { view, root, perm, stood: stoodThen({ view, root, perm, by: hand ? mul(hand.by, by) : by }) };
  }
  /** A hand does something: the way home that was under way stops, and how far out the copies are is counted from now. */
  const touched = () => { home = null; peak = told?.tile ?? 0; };
  function shownOf(journey) {
    // (shut where it lay slid: the Pattern stands so, in its own chart, as at the end. There that has been told already, and what he has done since is the Pattern's own)
    if (!journey) { if (print().hand && page.print.torusMode !== 'tiled') parts.charts.afterSheet(print().hand); home = late = null; return null; }
    if (!print().hand) return late && journey.t > 0 ? { ...journey, t: journey.t * late.share } : journey;
    peak = Math.max(peak, journey.tile);
    // (as far as the tile all of it goes back, and a little before that)
    if (journey.t > 0 || (!home && journey.tile < FEW && peak - journey.tile > SWING)) comeBack();
    // (the fold waits for a way home that is under way, and for nothing else: from the end the way sets out as the Pattern stands there, and a press on the thumb's rail before the tile had it wait half-way up for ever)
    if (!home || !(journey.t > 0)) return journey;
    late = { at: Infinity, share: 0 };
    return { ...journey, t: 0, tile: 0 };
  }
  function unroll(journey) {
    const wasEnd = told?.tile === 1;
    // (the way sets out: where a hand has just turned the figure round, what is left to be made of its other side is made now)
    if (isShut(told) && !isShut(journey) && print().facing !== print().behind) parts.print.makeOpening(true);
    if (!journey) { if (!inFront) leadBack(); inFront = false; }
    told = journey;
    print().unfold(shownOf(journey));
    // (shut, and from the end on, the Pattern stays as a hand has left it, and nothing is given back. Until Fri 25 Dec 2026 it leapt there under the first drag, from 1 to 29 times and to where it had stood before all
    // of it: step)
    if (!journey || (wasEnd && journey.tile < 1)) aside = null;
    // (as the copies go in again there is less room for what a hand has done, and the picture comes in with them: stepIn)
    if (!home && !before && print().hand && on() && !disc.hasHand() && over() > BEYOND) { strays ||= nowMs(); request(); }
    // (it folds up: the figure has the hands again that turn it, those that are down already too)
    if ((mine.size || pinches) && (!journey || journey.t > 0) && !on()) letGo();
    // (and shut, what still ran on of a throw ends: the disc is laid for the closed figure, and there it went twelve units in a picture, out of sight)
    if (!journey) disc.stop();
  }
  /** The tile has waited for the picture, and the thumb has gone on: the fold comes up with it, and does not leap there. */
  function stepLate(t) {
    if (!late || home) return false;
    if (late.at === Infinity) late.at = t;
    late.share = calmMotion() ? 1 : smooth((t - late.at) / (1000 * CATCH));
    const more = late.share < 1 && told?.t > 0;
    if (!more) late = null;
    unroll(told);
    return more;
  }
  /** As a spring has it that comes to rest and does not swing: so it goes on evenly too where the copies go in meanwhile, the one by the disc's rim by half a unit in one picture. */
  function stepIn(t) {
    const { over: far, px } = (!home && !disc.hasHand() && wall()) || { over: 0 };
    if (!(far > BEYOND)) { strays = pace = 0; haste = 1; return false; }
    haste = Math.max(haste, (far * px) / AFAR);
    const ms = Math.min(50, Math.max(0, strays ? t - strays : 17)), pull = pace + far / IN, less = Math.exp(-ms / IN), least = far - ms * Math.min((haste * FASTEST) / px, (haste * GATHERS * ms) / px - pace), next = (far + pull * ms) * less, held = next < least;
    under(() => { stirred = true; }, calmMotion() ? 0 : held ? least : next);
    pace = held ? (least - far) / ms : (pace - (pull * ms) / IN) * less;
    strays = t;
    return true;
  }
  /** What stands upright where a turn with Shift comes to rest is lit in the stage's own picture, for as long as the hand is down on that (open-upright.js). shown: by how much of a turn it was told last, and how strongly */
  let shown = '';
  function showUpright() {
    const sign = on() ? disc.turnSign?.() : null, now = sign?.elsewhere ? `${sign.by} ${sign.glow}` : '';
    if (now === shown) return;
    shown = now;
    const seen = now && stage.sheetSeen();
    stage.setUpright(seen ? { ...disc.seenAs({ ...seen, zoom: page.view.patZoom }, () => parts.pick.turnSign(sign.of, sign.by, ...sign.middle)), glow: sign.glow } : null);
  }
  let went = false, resting = 0;
  function step(t, dtMs) {
    lifts = false;
    keepMiddle();
    // (while no hand is at work nothing is asked of the picture there)
    const swiping = disc.hasHand() || disc.moving() ? onSheet(() => disc.step(t, dtMs), disc.moving()) : disc.step(t, dtMs), homing = stepHome(t), folding = stepLate(t), coming = stepIn(t), goes = swiping || homing || folding || coming;
    showUpright();
    // (a while after the last of it: what the tile wears may be made finer then, or as it was, and that takes longer than a picture has)
    if (aside && told?.tile !== 1 && !goes && !print().hand && !disc.hasHand()) giveBack();
    if (went && !goes) rests();
    went = goes;
    return goes;
  }
  function rests() { clearTimeout(resting); resting = setTimeout(() => { if (!went && !disc.hasHand()) print().rested(); }, REST); resting?.unref?.(); }

  // ---- in the address
  /**
   * It is done to the Pattern as the hand did it, and before anything is drawn: the first picture of the open tile has it, and nothing leaps. (The closed figure may stand there until then, for a print that is a
   * picture has to be painted first.) Where nothing lies open, before the tile or on a sheet of paper, nothing is done.
   */
  function put({ by, zoom, off }) {
    if (!isLaid()) return;
    const { view, root, perm, stood } = standsNow();
    peak = told.tile;
    putAside();
    // (which copy of the tile lies open is asked while the Pattern still stands as before the hand: nothing has been drawn of it yet, and from sixteen times on another one lay open, 80 px aside)
    isLaid();
    under(() => { parts.camera.carryBy(by); if (zoom) parts.camera.placeAt(Math.min(ask.clampPatZoom(zoom, 'globe'), Math.exp(DEEP_ENTER_LOG_Z)), off); });
    // (with Time + Color the copies are counted from the tile that the Pattern is told from as its first picture is drawn. That is to be the one of before: two units away it was another, and all had other colours)
    if (kappaOf() > 0 && tcAddressText(page.view.m)) { parts.pane.nameAgain({ view: mul(by, view), root, perm }); tcStandAgain(page.view.m.st, stood); print().stoodAnew(); }
    // (the commas are drawn by a pane of their own, page-pane.js, which follows in a frame that something moves in)
    parts.pane.panePush();
    // (and it is no travel to the meters, as no view is that an address sets: camera-accumulator.js. The hand that did it rests)
    parts.loop.camAcc.resetFidelity();
    print().rested();
  }
  /** (On the way back it is told as it stands when that is over; and at the very end the Pattern has all of it.  own: how that stood before the hand, with what is put aside) */
  function part() {
    const { hand } = print();
    if (!hand || !(told?.tile < 1)) return null;
    return { ...hand, stood: stoodThen(hand), own: aside ?? hand, ...(home ? { by: I3, now: hand } : { now: { zoom: page.view.patZoom, off: disc.placed().off } }) };
  }

  // ---- the pointers, the wheel and Safari's two fingers on the stage's canvas. The stage hears them too, and does nothing with them while the picture is flat (gl3.js).
  // mine: the pointers that the Pattern's hand has;  old: those that are down and that it has not, which came down before the tile lay flat, or were let go of. One of them holds the picture from its next move on.
  const mine = new Set(), old = new Set();
  let held = false, began = false, wheelAt = -Infinity, pinches = false;
  /**
   * May one take hold of it? Not once the fold is to come up: a pointer that was kept down and went on took hold again in the one picture between the way back and the fold, and the tile never folded. (Where the thumb has come back out of it
   * no fold is to come)
   */
  const free = () => on() && !(late && told?.t > 0);
  // (isTrusted: is it the browser's own? A flag of Alt that is stuck is not believed there: place-hand.js, holdsAlt)
  const asPress = ({ pointerId, pointerType, clientX, clientY, shiftKey, ctrlKey, altKey, metaKey, timeStamp, isTrusted }) =>
    ({ type: 'pointerdown', button: 0, target: canvas, pointerId, pointerType, clientX, clientY, shiftKey, ctrlKey, altKey, metaKey, timeStamp, isTrusted });
  // (what still comes of a pinch then would begin another one: it turned the picture on its way home, and the Pattern after it)
  // (what a hand had still to go is dropped first: it was told in the picture as it is seen here, and would be made in the Pattern's own pane)
  function letGo() { for (const id of mine) old.add(id); mine.clear(); pinches = false; disc.stop(); disc.letGo(); }
  function take(ev) {
    // (a mouse's other buttons hold nothing, and stop no way home)
    if (ev.pointerType === 'mouse' && ev.button) return;
    touched();
    if (onSheet(() => disc.pointer(ev), false)) { mine.add(ev.pointerId); old.delete(ev.pointerId); }
  }
  function pointer(ev) {
    if (ev.target !== canvas) return;
    const { pointerId: id, type } = ev, ends = type === 'pointerup' || type === 'pointercancel';
    // (at the end it is the Pattern's own, which lets go of it as the way back begins)
    if (type === 'pointerdown') { if (free()) take(ev); else old.add(id); return; }
    if (mine.has(id)) {
      // (the page may have let go of it, as the other hand drew the thumb over the end and back: it holds the picture again from this move on)
      const had = onSheet(() => disc.pointer(ev));
      if (ends || !had) mine.delete(id);
      if (ends) { rests(); lifted(); } else if (!had) old.add(id);
      if (ends || had) return;
    }
    if (ends) old.delete(id); else if (old.has(id) && (ev.buttons & 1) && !home && free()) take(asPress(ev));
  }
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) stage3El.addEventListener(type, pointer, { capture: true });

  // (a swipe on a trackpad is the picture's that it began on: what still runs on of one that turned the figure does not slide the tile, nor one that slid it the way back, or the figure as that folds up)
  const isNew = (ev) => ev.timeStamp - wheelAt > WHEEL.gap;
  stage3El.addEventListener('wheel', (ev) => {
    if (ev.target !== canvas) return;
    if (isNew(ev)) held = began = free();
    wheelAt = ev.timeStamp;
    if (began && !has()) { ev.preventDefault(); ev.stopPropagation(); return; }
    if (!held || !has()) return;
    page.hand.lastWheelAt = performance.now();
    touched();
    onSheet(() => disc.wheel(ev));
  }, { capture: true, passive: false });
  // (one that began here is told to its end, wherever the picture is by then: the page would wait for it for ever)
  const pinch = (ev) => {
    // (two fingers over a key of the stage are told to the picture by the page, as it makes them out: page-ui-input.js, pinchesBesidePicture. What the browser tells the key itself is not heard as well, or the tile would leap to the size that the fingers had come to before they were a pinch)
    if (ev.target !== canvas) return;
    // (an iPad tells of two fingers by their pointers too, and those are heard: with both a hand was left that never lifted)
    if (ev.type === 'gesturestart') { if (!free() || mine.size || old.size) return; pinches = true; touched(); }
    if (!pinches) return;
    onSheet(() => disc.gesture(ev));
    if (ev.type === 'gestureend') { pinches = disc.hasHand(); lifted(); }
  };
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) stage3El.addEventListener(type, pinch, { capture: true, passive: false });
  // (and one whose end never comes is over as the pointer leaves, as on the Pattern: pattern-gestures.js, gForget)
  stage3El.addEventListener('pointerleave', (ev) => { if (ev.target === canvas && pinches) { pinches = false; disc.letGo(); lifted(); } }, { capture: true });
  // (a second button opens nothing here, and no place under it is one that a menu could go to. Two taps on one place bring it nearer there, as on the Pattern, whose hand hears them: two-taps.js. Until Mon 28 Dec 2026 they took
  // it back to where it lay)
  stage3El.addEventListener('contextmenu', (ev) => { if (ev.target === canvas && on()) ev.preventDefault(); });

  function takes(ev) {
    if (ev.type === 'wheel') return isNew(ev) ? free() : held && has();
    return ev.type === 'pointerdown' ? free() : mine.has(ev.pointerId) || (old.has(ev.pointerId) && !home && free());
  }

  return { on, has, step, moved, isTooFar, chartTaken, turns, stoodBy, zoomBy, lands, resized, comeBack, unroll, takeSide, stand, stays, lead, leadBack, put, part, asOpened, placedBefore, takes, get walls() { return walls; } };
}
