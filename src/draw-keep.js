// draw-keep.js — which drawing is up, the one of the surface the pattern shows or a link's, and his drawings in the browser's
// store (draw-ui.js; draw-model.js has what a drawing is).

import { drawingNo, foldedItems, joinDrawing, packDrawing, unpackDrawing, starterDrawing } from './draw-model.js';
import { drawnFrom, drawnWord } from './draw-word.js';

const DRAW_STORE = 'orbiflow.draw.1.';

/**
 * `ui`, `parts`: what the hand and the bar share (createDrawUi); `store`: the browser's, or null; `view`: draw-view.js.
 *   frame()        the piece as it is now, with the drawing that goes with it, in `ui`; null where the print has nothing to stand on
 *   itemsFor(fr)   the things of that drawing on this piece, folded; folded(): the same on the piece that is up
 *   save(), saveNow(), saveDue()   the drawing is kept soon; now; now, if that is due
 *   heard(key)     another tab of the browser has kept something by that name; with none, this one was asleep and may not have heard
 *   open(word, isOwn)   a surface is opened: what its address says of the drawing, '' for nothing; null where no address was asked. isOwn: this very tab wrote it, of his own drawing
 *   word(), isLent()    what the address is to say of the drawing that is up (draw-word.js), '' for the one that a surface comes with; and whether that is a link's, which he has not touched
 */
export function createDrawKeep({ ui, parts, store, view }) {
  const drawings = new Map();           // the surface's name → its drawing
  let saveTimer = 0;
  // (what a surface was opened with, until its drawing is up: see open, below)
  let opened = null;
  const numberOfItsOwn = () => 2 + Math.floor(Math.random() * 1e9);
  function load(sig, kind) {
    if (!store || !sig) return null;
    try { const known = store.getItem(DRAW_STORE + sig), dr = known ? unpackDrawing(JSON.parse(known), kind) : null; return dr && takenOver(Object.assign(dr, { known, no: drawingNo(known) }), sig, kind); } catch { return null; }
  }
  /**
   * One that a page of before Sat 26 Dec 2026 has kept gets a number of its own, and stands in the store with that from now on, for the next tab. A tab that was opened on such a page, and theirs stay open for days, names nothing and
   * never hears of what is drawn elsewhere. So its drawing and the one that is up here stay two, and the one that is kept last is in the store, as it was then. Made one, a line that it did not know of went from the picture here, and
   * a step back brought others twice.
   */
  function takenOver(dr, sig, kind) {
    if (dr.no) return dr;
    dr.no = numberOfItsOwn(); dr.known = JSON.stringify(packDrawing(dr, kind));
    try { store.setItem(DRAW_STORE + sig, dr.known); } catch { /* it stays there as it was */ }
    return dr;
  }
  /**
   * What another tab of this browser has kept of the drawing that is up, since this one last read or kept it (`known`, the text that it knows of), and what is here become one (draw-model.js, joinDrawing). True where there is
   * more here then than in the store. Until Fri 25 Dec 2026 each tab wrote its whole drawing over the other's, as soon as Draw was left, and lines that had been kept were gone.
   */
  function meet() {
    const { cur } = ui, was = cur.known ?? null; let now;
    try { now = store.getItem(DRAW_STORE + ui.sig); } catch { now = null; }
    const no = now === null ? 0 : drawingNo(now);
    if (now !== null && (!no || (no !== (cur.no || 1) && !cur.starter))) return false;       // (another drawing: takenOver)
    cur.known = now;
    if (now === null || now === was) return false;
    cur.no = no;
    const more = joinDrawing(cur, ui.kind, was, cur.known);
    if (!parts.acts.pickedItem()) parts.acts.pick(null);
    return more;
  }
  function heard(key = null) {
    if (!store || !ui.cur || !ui.sig || (key !== null && key !== DRAW_STORE + ui.sig)) return;
    const { rev } = ui.cur, more = meet();
    if (ui.cur.rev !== rev) parts.acts.showPicked();
    if (more) save();
  }
  /**
   * Whether his drawing of this surface is in the browser's store, said in the bar where it is not: '' (it is, or
   * nothing of his is there to keep), 'none' (the browser gives the page no store), 'full', 'refused'. The word is
   * the drawing's own, so that it is still said when he comes back to the surface. (Until Mon 14 Dec 2026 a save
   * that failed said nothing: the drawing was there until the page was closed, and then it was not.)
   */
  const sayKept = (why) => { const { cur } = ui; if (cur && (cur.notKept || '') !== why) { cur.notKept = why; parts.bar.sayState(); } };
  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
    // (the first drawing a surface comes with is not his: it is kept once he has changed it. An empty one is kept
    // too, so that what he cleared stays cleared)
    // (nor is anything kept while a link's is on loan, whichever step of it is up: his own stands there as it was)
    const { cur } = ui; if (!cur || !ui.sig || cur.starter || cur.loan) return;
    if (!store) { sayKept('none'); return; }
    const { rev } = cur;
    meet();
    if (cur.rev !== rev) parts.acts.showPicked();
    const text = JSON.stringify(packDrawing(cur, ui.kind));
    try { if (text !== store.getItem(DRAW_STORE + ui.sig)) store.setItem(DRAW_STORE + ui.sig, text); cur.known = text; sayKept(''); }
    catch (e) { sayKept(e && /quota|full/i.test(`${e.name} ${e.message}`) ? 'full' : 'refused'); }
  }
  const save = () => { if (!saveTimer) saveTimer = setTimeout(saveNow, 400); };

  const wordOf = (dr, kind) => drawnWord(packDrawing(dr, kind));
  const isHis = (dr) => !!dr && !dr.starter && !dr.lent;
  /** Does the address that was opened say another drawing than `dr`? It says one; or none, and then a link's is not the one that it means. */
  const asksAnother = (asked, dr) => !!asked && asked.word !== null && (asked.word !== '' || !!dr?.lent);
  /**
   * The drawing that an address says, over the one that this page has of the surface (`here`; null: none). It is lent: the one that he drew himself stays in the store as it was until he changes the link's (acts.mine), and it is the step
   * before that, so that Undo brings it back. (`loan`: the link's things, for as long as he has changed nothing: acts.stepped) An address that tells his own opens his own, which has its names and all its digits; and so does the page that
   * is loaded again, whose address may be a line behind.
   */
  function byAddress({ word, isOwn }, here, fr) {
    const his = here?.lent ? load(fr.sig, fr.kind) : isHis(here) ? here : null;
    if (!word || (his && (isOwn || wordOf(his, fr.kind) === word))) return his;
    if (here && wordOf(here, fr.kind) === word) return here;
    const dr = unpackDrawing(drawnFrom(word, fr.kind), fr.kind);
    return dr ? Object.assign(dr, { lent: true, loan: dr.items, no: numberOfItsOwn(), past: his ? [his.items] : [] }) : here;
  }
  const open = (word, isOwn = false) => { opened = { word, isOwn }; };
  const word = () => (opened ? opened.word ?? '' : ui.cur && !ui.cur.starter ? wordOf(ui.cur, ui.kind) : '');
  const isLent = () => (opened ? !!opened.word && !opened.isOwn : !!ui.cur?.lent);

  /** The drawing of the surface that is up, read or made where there is none yet. `fr`: the view's word of the piece. */
  function adopt(fr) {
    const isUp = ui.cur && fr.sig === ui.sig && fr.kind === ui.kind, asked = opened, was = ui.cur;
    opened = null;
    if (asked || !isUp) parts.acts.retell();
    if (isUp && !asksAnother(asked, ui.cur)) {
      // (a new piece of the same surface: a slider has given it another shape, or the assignment changed. The copy that
      // showed the chosen thing's two places was one of the old piece's: the copy he made shows them now)
      if (fr.set !== ui.set) { ui.set = fr.set; ui.locate = fr.locate; ui.pickedM = null; ui.pickedBy = 0; parts.bar.soon(); }
      return;
    }
    if (ui.cur) saveNow();
    ui.sig = fr.sig; ui.kind = fr.kind; ui.set = fr.set; ui.locate = fr.locate;
    let dr = drawings.get(fr.sig) || null;
    if (dr && dr.kind !== fr.kind) dr = null;
    if (!dr) dr = load(fr.sig, fr.kind);
    if (asksAnother(asked, dr)) dr = byAddress(asked, dr, fr);
    if (!dr) {
      // (where the picture shows it: the view says, which knows the picture)
      const at = fr.start ? fr.start() : { c: fr.set.q || fr.set.p0, r: fr.set.room || 1 };
      dr = starterDrawing(fr.kind, at.c, at.r);
    }
    dr.kind = fr.kind;
    drawings.set(fr.sig, dr);
    if (isUp && dr !== was) dr.rev += was.rev + 1;                           // (another one of the same surface: the view knows a drawing by the two)
    ui.cur = dr; parts.acts.pick(null); parts.hand.forget();
    if (store && meet()) save();                                             // (one that this page has had up before may have been drawn on in another tab since)
    parts.bar.soon();
  }
  /** The view asks, each frame: the things of this piece's drawing, folded, and a word that changes when they do. */
  function itemsFor(fr) {
    adopt(fr);
    return { items: foldedItems(ui.cur, fr.set, fr.locate), rev: ui.sig + ':' + ui.cur.rev };
  }
  /** The piece as it is now, with the drawing that goes with it; null where the print has nothing to stand on. */
  function frame() {
    const fr = view.frame();
    if (!fr) return null;
    adopt(fr);
    return fr;
  }
  const folded = () => (ui.cur && ui.set ? foldedItems(ui.cur, ui.set, ui.locate) : []);
  return { frame, itemsFor, folded, save, saveNow, heard, open, word, isLent, saveDue: () => { if (saveTimer) saveNow(); } };
}
