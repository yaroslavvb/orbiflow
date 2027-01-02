// fine-coat.js — a printed surface that has come to rest wears its print sharp.
//
// While anything moves the figure is read off one picture of the print, drawn anew in every frame (torus-print.js). Once the page has
// stood still for a moment the print is painted a few times more, each time about another place of the surface and from nearer by
// (fine-pictures.js says where, and has the numbers), one picture at a time in the page's spare time, and the figure is read off all
// of them. It turns so too, and opens so (Unfold): from the press till the sheet is as good as flat, when the one picture, of the tile alone, is as
// sharp as the screen. As soon as the print is another one it is read off the one picture again, and the others come anew at the next rest.
//
//   createFineCoat({ stage, page, busy, subject, paint, tell }) -> {
//     behind()       the print looks another way now, or runs: what was painted is no good any more. It comes again at the next rest
//     renew(why)     it has been painted once more, and is as it was by all that one can say, but for what is chosen under the scissors: those that are worn stay, and are painted over one after another, and the stage is told of all of them at once.
//                    why, and so when: ONCE_MORE.  false: they are to go after all, for a hand has it painted from picture to picture
//     again()        the same print, but the figure may be another: seen to at the next rest
//     of(key, open)  what the stage is told of it (torus-print.js, updateRoll), for the closed figure `key`, or for the one that opens, whose mesh is `open`: null while it is read off the one picture. (A figure opens on either of its two sides:
//                    what was told of the one says nothing of the other)
//     drop()         none are wanted: the card has its room back
//   }
//     subject()      the figure as it stands: null where none is to be read so; else { model, key, mesh, made(), open(), side, handed }. key: what the
//                    places on it go by; made(): the closed mesh in parts (skin-print.js, skinParts); open(): the opened one's, { mesh, parts() in steps }, or null as long as that is not made
//     paint(p, k, back)  paints the k-th picture, seen from p.from and p.lens times nearer, and hands it to the stage. back: and then what the stage showed before
//     tell()         the stage is to be told anew

import { afterPicture } from './loop.js';
import { nowMs } from './browser.js';
import { inv, mul } from './hyp.js';
import { isFlow } from './print-kinds.js';
import { finePlaces, fineParts } from './fine-pictures.js';

/** How long the page has stood still, ms, before the first of them is painted (the names have come to rest by then, page-lod.js). */
export const REST = 230;
/**
 * And where the print has been painted once more as it was, by why it was. 'chosen': something else is chosen under the scissors, and shows in it. That is over with the press, and no hand goes on with it: from the next picture on. 'by hand': somebody has
 * pressed or turned something since the last one. 'alone': the page itself has asked for it. Beside the small pane it makes something ready once a second for some seconds, and has the pane painted over each (chain-gl-programs.js, firstDraw): once, when all that is over.
 * Until Thu 31 Dec 2026 each of these sent the sharp pictures away for a third of a second: ooo under the scissors went soft five times in the seven seconds after the press, and once more at every end that was chosen. (His word, Mon 7 Dec 2026: "I don't want to have these
 * sharp transitions between qualities while I'm looking at the picture")
 */
export const ONCE_MORE = Object.freeze({ chosen: 0, 'by hand': REST, alone: 1200 });
/** No more of them than this: of the largest pictures, 22 MB to each on the card, and of smaller ones. */
const MOST = 6, MOST_SMALL = 8, LARGE = 1600;
/** A figure that is shown so many times larger than the pictures were chosen for has others. */
const NEARER = 1.6;
/** So long at a time, ms, the places are looked for. */
const SPARE = 4;

export function createFineCoat({ stage, page, busy, subject, paint, tell, inSight = () => false }) {
  // set: { key, root, figure px, places: [{ from, lens }], closed, open: the two meshes in parts, painted: how many of the pictures are }
  // told: the pattern's view by which what is half made is told;  old: why those that are worn are being painted over, '' where they are not;  still: how long the page is to have stood still for it;  due: when the timer comes;
  // lit: something else is chosen since they were painted;  mixed: and some of those that are worn have it by now, and the others not
  let set = null, steps = null, told = null, on = false, timer = 0, since = 0, still = REST, old = '', due = 0, lit = false, mixed = false;

  function wait(ms = REST) {
    if (timer && due <= nowMs() + ms) return;
    clearTimeout(timer); due = nowMs() + ms;
    timer = setTimeout(() => { timer = 0; begin(); }, ms);
    timer.unref?.();
  }
  /** They are worn no more: the one picture is. */
  function takeOff(quietly) { mixed = false; if (on) { on = false; tell(quietly); } }
  function behind() {
    since = nowMs(); still = REST; old = ''; lit = false;
    if (set?.closed) set.painted = 0;
    takeOff();
    wait();
  }
  function renew(why) {
    if (why === 'by hand' && old === why) return false;
    // (what was chosen is not to wait for what the page does by itself meanwhile. And where none are worn yet they come at the next rest at the latest)
    if (why !== 'alone' || !old) old = why;
    if (why === 'chosen') lit = true;
    since = nowMs(); still = on ? ONCE_MORE[old] : Math.min(REST, ONCE_MORE[old]);
    if (set?.closed) set.painted = 0;
    wait(still);
    return true;
  }
  function again() {
    if (!timer) { since = nowMs(); wait(still); }
  }
  function begin() {
    const left = still - (nowMs() - since);
    if (left > 8) { wait(left); return; }
    if (!subject()) return;
    if (busy()) { notNow(); return; }
    afterPicture('fine coat', turn, SPARE);
  }
  /**
   * The page is at something else: later. (Where a hand comes in the middle of them, as a finger does that has chosen an end and turns the shape, half of that would be lit, up to a seam, for as long as it goes: it has the one picture
   * meanwhile, which is all lit. Found by a reader, Thu 31 Dec 2026, before it was live)
   */
  function notNow() { if (mixed) takeOff(); wait(120); }
  /**
   * From here on the figure is read off them. A flow that is stopped goes over to them by and by, as any picture of the figure gives way to another (gl3.js, keepLast). Where its ink is thin the one picture is the brighter,
   * for much of it is the average of the light there (fluid-shaders-parts-h.js, applyHyperbolicRimAndMip): ∗23∞ lost a seventh of its light, and at a stroke, half a second after the 3D view had come up.
   */
  function putOn() {
    if (isFlow(page.print?.kind)) stage.keepLast?.();
    on = true; old = ''; still = REST; lit = mixed = false; tell();
  }
  /**
   * Is that the figure that they were made for? The pattern may have gone by since, as in the small pane beside the scissors, and be told from another pair of pants: then the same corners of the same surface have other places in it, and each is read where it was.
   */
  const isIts = (key) => !!set && (set.key === key || (!!key.pos && key.pos === set.key.pos && key.tri === set.key.tri && set.rev === page.view?.m?._rev));
  /** The view of a picture, told for the pair of pants that the model stands on now (tree.js, reroot): any copy of the place does. */
  function seenNow({ st, geo }, from, root) {
    return st.root === root ? from : mul(from, inv(mul(inv(st.view), geo.M[root])));
  }
  function* laidFor(it) {
    const made = it.made(), px = stage.figurePx();
    yield;
    let r = 0;
    const { pos } = it.mesh, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
    for (let i = 0; i < pos.length; i += 3) r = Math.max(r, Math.hypot(pos[i] - (lo[0] + hi[0]) / 2, pos[i + 1] - (lo[1] + hi[1]) / 2, pos[i + 2] - (lo[2] + hi[2]) / 2));
    const places = yield* finePlaces(it.model, made, it.mesh, { scale: px / r, side: it.side, most: it.side >= LARGE ? MOST : MOST_SMALL, handed: it.handed });
    const closed = places && (yield* fineParts(it.model, made, places.pictures, false, it.handed));
    return closed && { key: it.key, rev: it.model._rev, handed: it.handed, root: it.model.st.root, side: it.side, px, closed, open: null, opened: null, painted: 0, blur: places.blur, one: places.one };
  }
  function* openFor(model, sheet, pictures, handed) {
    const made = yield* sheet.parts();
    yield;
    return yield* fineParts(model, made, pictures, true, handed);
  }
  /** One turn of the page's spare time. true: there is more to do. */
  function turn(left = SPARE) {
    const it = subject();
    if (!it) { steps = null; if (mixed) takeOff(); return false; }
    if (busy()) { notNow(); return false; }
    if (nowMs() - since < still - 8) { wait(120); return false; }
    // (What is made in many turns is told by one view of the pattern. Has a chart been taken since, or the pattern slid, it is begun again. Until Fri 25 Dec 2026 it went on: the places told half by the one
    // view and half by the other left o∗642 and ooo soft, or threw, and a sheet told so was read at other places of the pattern, until the surface had another shape)
    const { view } = it.model.st;
    if (!told || view.some((x, i) => x !== told[i])) { told = view.slice(); steps = null; if (set) set.going = null; }
    // Where they are to stand. (A figure brought much nearer wants more of them.)
    if (!set || !isIts(it.key) || set.handed !== it.handed || set.side !== it.side || !(stage.figurePx() < NEARER * set.px)) {
      if (steps?.key !== it.key || steps.handed !== it.handed) steps = { key: it.key, handed: it.handed, go: laidFor(it) };
      const end = nowMs() + Math.max(1, Math.min(left, SPARE));
      do {
        const { done, value } = steps.go.next();
        if (!done) continue;
        // (one that is read off some already, and has been brought so much nearer that it is given others: those are painted over the ones before, at whose places the stage has it read. So it is told of the one picture first, and nothing is
        // drawn for that: what stands there stays, sharp as it was, and only where something asks for a picture meanwhile, as a hand does, that is of the one. Until Sat 26 Dec 2026 such a hand turned a torn figure where it slowed)
        takeOff(true);
        steps = null; set = value || { key: it.key, handed: it.handed, side: it.side, px: Infinity, closed: null };
        if (set.closed) { stage.setFine(set.closed.pictures.length, null); stage.whenLarger?.(NEARER * set.px, again); }
        break;
      } while (nowMs() < end);
      return true;
    }
    if (!set.closed) return false;
    if (set.key !== it.key) { set.key = it.key; set.open = set.opened = null; }       // (what opens is told by the places that it has now)
    const { pictures } = set.closed;
    if (set.painted < pictures.length) {
      const k = set.painted, last = k === pictures.length - 1;
      if (!paint({ from: seenNow(it.model, pictures[k].from, set.root), lens: pictures[k].lens }, k, last || inSight())) return false;
      set.painted++; mixed = on && lit;
      if (last) putOn();
      return true;
    }
    if (!on) putOn();
    // And the figure that opens is read off them as well, once it is made.
    const sheet = it.open();
    if (sheet && set.opened !== sheet.mesh) {
      if (set.going?.mesh !== sheet.mesh) set.going = { mesh: sheet.mesh, go: openFor(it.model, sheet, pictures.map(({ from, lens }) => ({ from: seenNow(it.model, from, set.root), lens })), it.handed) };
      const { done, value } = set.going.go.next();
      if (done) { set.going = null; set.opened = sheet.mesh; set.open = value; }
      return !done;
    }
    return false;
  }
  return {
    behind, renew, again,
    of: (key, open = null) => (!on || !isIts(key) ? null : open ? (set.key === key && set.opened === open ? set.open : null) : set.closed),
    drop() { clearTimeout(timer); timer = 0; still = REST; old = ''; lit = false; steps = set = null; takeOff(); stage.setFine?.(0, null); },
    /** For the checks: how many pictures there are and are painted, and how many of the screen's pixels one of theirs has, with them and with the one alone. */
    state: () => ({ on, pictures: set?.closed?.pictures.length ?? 0, painted: set?.painted ?? 0, opens: !!set?.open, blur: set?.blur ?? null, one: set?.one ?? null }),
  };
}
