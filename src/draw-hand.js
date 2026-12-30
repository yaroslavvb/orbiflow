// draw-hand.js — the hand of Draw: what a finger, a pencil or a mouse makes on the picture with the tool that is chosen (the
// head of draw-ui.js says which does what).

import { toward, beginLine, extendLine, slide } from './draw-geom.js';
import { undo, thinLine, makeStroke, makeElement, removeItems, foldItem, locateOn, hitItems, copyNear, gripOn, sameCopy, movedItem, sizedItem, toldNearer, movesByItself } from './draw-model.js';
import { nowMs } from './browser.js';

const HIT_PX = 18;                  // how near a press must be to a thing to mean that thing
const LEAST_MOVE_PX = 0.75;         // a pen's point nearer than this to the last one is not kept
const THIN_PX = 0.35;               // a finished stroke keeps the points that stand farther than this from its line
const BESIDE_PX = 0.5, LONG_PX = 24;   // in a radial view: the line may lie so far beside the hand's way between two places of it, told at the middle of them, and by that alone where they are nearer than LONG_PX (between)
const HALVED = 9;                   // … and at the most so often in halves
const TAP_PX = 4;                   // a press that moved less than this is a tap
const TOUCH_TAP_PX = 10;            // and a finger's that moved less than this: a finger does not stand still on glass
const GRIP_PX = 22;                 // how near a press must be to a chosen thing's middle or end to take it by that, on the screen
const SIZE_LEAST_PX = 8;            // the nearest its middle that a thing's end can be put
const PALM_MS = 350;                // a finger that lands this soon after a pencil lifted is the hand that held it
const TAKEN_MS = 350, TAKEN_PX = 12;   // a line younger or shorter than this, when a second finger comes down, was the start of two fingers
const WHEEL_TAP_PX = 56, CANNON_TAP_PX = 260, PULSE_TAP_PX = 90;   // what a tap stands, by the screen

/** How far a press of this hand may move and still be a tap. */
const slopOf = (hand) => (hand === 'touch' ? TOUCH_TAP_PX : TAP_PX);
const handOf = (ev) => (ev && ev.pointerType === 'pen' ? 'pen' : ev && ev.pointerType === 'touch' ? 'touch' : 'mouse');
// (two symmetries show one copy where they put its middle within a tenth of the piece's room of each other)
const sameTol = (set) => (set && set.room > 0 ? 0.1 * set.room : 1e-6);

/**
 * `ui`, `parts`: what the hand and the bar share (createDrawUi); `view`: draw-view.js; `redraw`, `placeOf`, `cutTap`: the
 * page's (createDrawUi's deps).
 *   start, move, end   a pointer on the picture, as pattern-gestures.js tells of it
 *   letGo()            the hand is gone without a word
 *   drop(), off()      what it holds makes no mark: another tool is chosen; the print is off
 *   forget()           what it holds was of a drawing that is up no more
 *   gripAt, hitAt, copyAt   for the checks: what a press at a place of the window would do
 */
export function createDrawHand({ ui, parts, view, redraw, placeOf, cutTap }) {
  const { chosen } = ui, { frame, folded } = parts.keep, { pick, pickedItem, mine, addMade, putInPlace, changed, showPicked } = parts.acts;
  let stroke = null;                    // the line under the pen: { id (the pointer's), line, px, style, most (the most px that a length has where it began, and in a radial view all along its way), step (how far the hand's last move went, px) }, and for a radial view { pen, two, gone, wide } (widen)
  let stand = null;                     // the thing being stood: { id, type, P, scale, at, hit, item, moved }; or
                                        // the chosen thing in the hand: the same with { grip, of } (see start)
  let penId = null, penUpAt = -Infinity;   // the pencil that is down, and when the last one lifted
  let nearer = { by: 0, at: null };     // on a tube's ring: by how many repeats nearer the hand's places are told, and the last of them, as it was told, and `p`, as the picture has it (ring-copies.js, handRound)

  /**
   * The picture's point under the hand, p, and as a point of the piece's frame, P, and how many pixels a length is there; `two`: in a radial view the two scales there, along the radius and across it, and `least` and `most` of them. On a tube's ring the point is
   * told from nearer (`how`).
   */
  function under(fr, at, how = nearer) {
    const p = at && at.p && fr.round ? fr.round.told(at.p, how.by, how.at) : at?.p;
    if (!p) return null;
    how.at = p; how.p = at.p;
    const P = fr.toPiece(p), scale = fr.scaleAt(at.p), two = fr.radial?.scalesAt ? fr.radial.scalesAt(at.p) : null;
    return scale > 0 && Number.isFinite(scale) && P.every(Number.isFinite) ? { p, P, scale, two, least: two ? Math.min(...two) : scale, most: two ? Math.max(...two) : scale } : null;
  }
  /** How a press at that place is told: as the chosen thing's copy is that shows its two places, where that is near enough. */
  const pressed = (fr, at) => ({ by: !(at && at.p && fr.round) ? 0 : ui.pickedId && fr.round.isClose(at.p, ui.pickedBy) ? ui.pickedBy : fr.round.by(at.p), at: null });
  /** Is the press told as the copy is that shows the chosen thing's two places? On the ring one that is told by more or fewer repeats is on another copy. (In any other view all are told alike, whatever the ring left there) */
  const isToldSo = (fr, by = nearer.by) => !fr.round || by === ui.pickedBy;
  /** What a thing that is made now keeps of that (draw-model.js, `on`); and a line begun now at the point P of the piece's frame. */
  const onNow = (fr) => (fr.round ? fr.round.on(nearer.by) : 0);
  const lineFrom = (fr, P) => { const on = onNow(fr); return Object.assign(beginLine(fr.set, locateOn(fr.set, fr.locate, on), P), { on }); };
  const styleNow = (scale) => ({ ink: chosen.ink, w: chosen.sizePx / scale, a: chosen.alpha, beads: chosen.beads, speed: 1, r: 0 });

  function endStroke(keep) {
    const s = stroke;
    stroke = null;
    if (!s) return;
    view.setLive(null);
    if (!keep || !ui.cur) return;
    const items = [...s.runs, s.line].filter((l, i) => !i || l.raw.length > 3).map((l) => makeStroke(ui.kind, thinLine(ui.kind, l.raw, THIN_PX / s.most), { ...s.style, on: l.on })).filter(Boolean);
    if (items.length) addMade(items, nearer.by);
  }
  /** The line under the pen, as it is shown. */
  const partsNow = () => (stroke.runs.length ? [...stroke.runs, stroke.line].flatMap((l) => l.parts) : stroke.line.parts);

  /** What stands under the eraser goes; 1 where something went (one step of undo), else 0. */
  function erase(fr, u) {
    const { cur } = ui;
    if (!cur) return 0;
    const ids = hitItems(folded(), fr.set, fr.locate, u.P, Math.max(6, 0.5 * chosen.sizePx + 5) / u.scale);
    if (!ids.length) return 0;
    mine(); removeItems(cur, ids); if (ids.includes(ui.pickedId)) pick(null); changed('erase');
    return 1;
  }

  /** The thing that is being stood, as the hand has it now: from the press at s.P to the point P1. */
  function standing(fr, s, P1) {
    const kind = fr.kind, way = toward(kind, s.P, P1), far = way.d ? way.s : 0, tap = !(far * s.scale > slopOf(s.hand));
    const w = chosen.sizePx / s.scale, base = { ink: chosen.ink, a: chosen.alpha, on: onNow(fr) }, D = tap ? null : way.d;
    if (s.type === 'wheel') {
      const r = tap ? WHEEL_TAP_PX / s.scale : far;
      return makeElement(kind, 'wheel', s.P, D, { ...base, w: Math.min(w, 0.4 * r), r, n: chosen.spokes, speed: chosen.turns });
    }
    if (s.type === 'cannon') {
      // (a ball flies four times as far as the drag is long, in one period; a ball is a little wider than the line)
      const reach = tap ? CANNON_TAP_PX / s.scale : 4 * far;
      return makeElement(kind, 'cannon', s.P, D, { ...base, w, r: Math.max(1.4 * w, 5 / s.scale), n: chosen.balls, speed: reach, life: 1 });
    }
    return makeElement(kind, 'pulse', s.P, D, { ...base, w, n: chosen.rings, speed: tap ? PULSE_TAP_PX / s.scale : far, life: 1 });
  }
  /** A thing as the hand has it now; `hide`: in place of the one that stands (which is not drawn meanwhile), its id in a set. */
  const showInHand = (fr, item, hide = null) => {
    const f = foldItem(item, fr.set, fr.locate);
    view.setLive({ items: [f], ways: item.type === 'cannon' ? [f] : [], hide, rev: ++ui.liveRev });
  };

  /**
   * What a press at `u` takes the chosen thing `own` by, or null: by the one copy that shows its two places, where
   * the picture shows that copy (the view's frame says). Every other place of the picture is free: a stroke begun
   * there stands a new thing, as it did, however many copies the pattern has.
   */
  const gripOf = (fr, own, u, by = nearer.by) => {
    if (!isToldSo(fr, by)) return null;
    // (where the press and each place stand on the screen, as the picture shows them)
    const at = fr.screenAt(u.P);
    if (!at) return null;
    return gripOn(fr.kind, own, ui.pickedM, u.P, (X) => { const s = fr.screenAt(X); return s ? Math.hypot(s[0] - at[0], s[1] - at[1]) / GRIP_PX : Infinity; });
  };
  // (the thing of the tool in hand that a press at u is on, the last made first, and the copy of it whose middle is
  // nearest the press: { hit, near: { M, at } }; or null where the press is on none)
  const tapOn = (fr, u, tool) => {
    const ids = hitItems(folded(), fr.set, fr.locate, u.P, HIT_PX / u.scale);
    const hit = ids.map((id) => ui.cur.items.find((x) => x.id === id)).find((x) => x && x.type === tool);
    return hit ? { hit, near: copyNear(fr.set, fr.locate, hit.at, u.P, Infinity) } : null;
  };
  /**
   * The hand is gone without a word: the window was left or put away, and a press whose release goes elsewhere never
   * ends here. A line stays as far as it was drawn; a thing half stood is not stood; what the eraser took stays
   * taken. Nothing is left that would refuse the next press: until Mon 14 Dec 2026 a mark whose end was lost stood
   * open for good, and no pointer could make another.
   */
  function letGo() {
    if (stroke) endStroke(true);
    if (stand) { const s = stand; stand = null; view.setLive(null); s.back?.(); if (s.type !== 'eraser') redraw(); }
    penId = null;
  }
  function start(at, pointerId, xy, t, ev) {
    if (ui.solving) return;
    const hand = handOf(ev);
    if (hand === 'pen') {
      // (a finger that was making a mark when the pencil came down is the hand that holds the pencil: its mark goes)
      if (stroke && stroke.hand === 'touch') endStroke(false);
      if (stand && stand.hand === 'touch') end(stand.id, false, null, 0, null);
      penId = pointerId;
    } else if (hand === 'touch' && (penId !== null || nowMs() - penUpAt < PALM_MS)) return;
    // (one mark at a time: the pointer that began it makes it, and one that comes down meanwhile makes none. But a
    // mouse is one thing and so is a pencil: where it comes down while a mark of its own is in the making, that
    // mark's end never came, its release having gone to another window, and the mark ends here)
    const open = stroke || stand;
    if (open) { if (hand === 'touch' || open.hand !== hand) return; letGo(); if (hand === 'pen') penId = pointerId; }
    const fr = frame();
    if (fr) nearer = pressed(fr, at);
    const u = fr && under(fr, at);
    if (!u) return;
    const tool = chosen.tool;
    if (tool === 'eraser') { const { starter, lent, loan, known } = ui.cur; stroke = null; stand = { id: pointerId, hand, type: 'eraser', took: 0, was: { starter, lent, loan, known } }; stand.took += erase(fr, u); return; }
    if (tool === 'pen') {
      // (a press that goes nowhere leaves a round dot, by the lesser scale: draw-ink.js)
      stroke = { id: pointerId, hand, runs: [], line: lineFrom(fr, u.P), at: u.p, px: [xy[0], xy[1]], style: styleNow(u.least), least: u.least, most: u.most, far: 0, t0: nowMs(), pen: chosen.sizePx, two: u.two, gone: 0, wide: 0 };
      pick(null);
      view.setLive({ parts: partsNow(), style: stroke.style, rev: ++ui.liveRev });
      return;
    }
    if (movesByItself(tool)) {
      // (the thing that is chosen is in the hand where the press is on its middle or on its end, the two places the
      // picture marks on one copy of it: the middle carries it, the end gives it its size and its heading again. His
      // note, Mon 14 Dec 2026, 16:26: "I need to have editing for the wheels, like selecting a wheel. I should be
      // able to … move it around." A tap anywhere else on a thing of this kind chooses it, with the two places on
      // the copy under the tap; on the copy that has them it lets the thing go. A stroke begun anywhere but on the
      // two places stands a new thing, as it did. So a wheel can still be stood inside a wheel)
      const own = pickedItem(), grip = own && own.type === tool ? gripOf(fr, own, u) : null;
      if (grip) { stand = { id: pointerId, hand, type: tool, P: u.P, scale: u.scale, at: [xy[0], xy[1]], hit: own.id, item: null, moved: 0, grip, of: own }; return; }
      const on = tapOn(fr, u, tool), hit = on && on.hit;
      stand = { id: pointerId, hand, type: tool, P: u.P, scale: u.scale, at: [xy[0], xy[1]], hit: hit ? hit.id : null, item: null, moved: 0 };
      if (hit) {
        // (what a tap here will do: `same`, it is on the copy that has the two places; `copy`, the copy under it)
        const near = on.near;
        stand.same = hit.id === ui.pickedId && !!near && isToldSo(fr) && sameCopy(fr.kind, hit, near.M, ui.pickedM, sameTol(fr.set));
        stand.copy = near ? near.M : null;
      } else { stand.item = standing(fr, stand, u.P); if (stand.item) showInHand(fr, stand.item); }
    }
  }
  /** One more place of the line under the pen; true where the line grew by it. */
  function lineTo(fr, at, xy) {
    if (fr.round) return lineRound(fr, xy);
    const u = under(fr, at), d = Math.hypot(xy[0] - stroke.px[0], xy[1] - stroke.px[1]);
    if (!u || d < LEAST_MOVE_PX) return false;
    stroke.step = d;
    const was = fr.radial?.placeAt(...stroke.px)?.p, to = { xy: [xy[0], xy[1]], u };
    return was ? between(fr, { p: was, xy: stroke.px }, to, 0) : growTo(fr, to.u, to.xy);
  }
  /**
   * And of one on a tube's ring. The hand's way is gone there in parts, each told from the one before it: a quick hand goes ten units between two words of it, and that is as far as any numbers go on. Where it goes over the hole, or beside the ring, there is no line: that
   * is begun anew where the hand comes back. (By the straight way between the two places of the surface it went half-way round the ring there.)
   */
  function lineRound(fr, xy) {
    const [x0, y0] = stroke.px, d = Math.hypot(xy[0] - x0, xy[1] - y0), parts = Math.ceil(d / LONG_PX);
    if (d < LEAST_MOVE_PX) return false;
    let grew = false;
    for (let i = 1; i <= parts; i++) {
      const to = [x0 + ((xy[0] - x0) * i) / parts, y0 + ((xy[1] - y0) * i) / parts], at = fr.radial.placeAt(...to);
      if (!at) { stroke.at = null; stroke.px = to; continue; }
      if (!stroke.at) { nearer = pressed(fr, at); goOnFrom(fr, under(fr, at), to); continue; }
      const u = under(fr, at); if (!u) continue;
      stroke.step = d / parts;
      grew = between(fr, { p: stroke.at, xy: stroke.px }, { xy: to, u }, HALVED - 5) || grew;      // (so short a part, in no more than thirty-two)
      // (nor does it go on without end: past what its numbers carry it is another one from there, begun at the same place, told nearer. All of them are one step of undo)
      const more = fr.round.goesOn(stroke.at), p = more ? fr.round.told(stroke.at, more) : null;
      if (p) { nearer = { by: nearer.by + more, at: p }; goOnFrom(fr, { p, P: fr.toPiece(p), least: u.least }, to); }
    }
    return grew;
  }
  /** The line goes on as another one from the place `u` (under), where the hand is at `px`. */
  const goOnFrom = (fr, u, px) => { if (u) { stroke.runs.push(stroke.line); Object.assign(stroke, { line: lineFrom(fr, u.P), at: u.p, least: u.least, px }); } };
  /**
   * Nor does a thing that is carried round it (`s`, as `stand` has it) stop there: its numbers are told `more` repeats nearer too, and it stands where it stood, the same copy of it in the hand. So it is once more as it is let go, told as a press there would be: carried over
   * the seam it was a whole round off by its numbers, and the next hand that took it moved it by another way than its own. `back` has the two places on the copy that had them, for a hand that leaves the thing where it was.
   */
  function carryNearer(fr, s, more, by = nearer.by + more) {
    if (!more && by === nearer.by) return;
    const { pickedId, pickedM, pickedBy } = ui, at = fr.round.told(nearer.at, more), it = at && toldNearer(fr.kind, s.item ?? s.of, pickedM, fr.round.from(-more), fr.round.on(more, pickedM), fr.set);
    if (!it) return;
    s.back ??= () => pick(pickedId, pickedM, pickedBy);
    nearer = { ...nearer, by, at };
    pick(pickedId, pickedM, by);
    Object.assign(s, { of: it, item: it, P: fr.toPiece(at) });
  }
  /** The place under a quick hand that has carried a thing too far round the ring to be told from where it was: the thing is told nearer first, so that both have their digits. Null where it is no such place, or too far for that too. */
  function farOn(fr, at) {
    const more = fr.round && at?.p && nearer.at ? fr.round.reaches(at.p, nearer.by, nearer.at) : 0;
    if (more) carryNearer(fr, stand, more);
    return more ? under(fr, at) : null;
  }
  /**
   * In a radial view the straight line of the surface between two places of the hand is no straight one on the screen: far out it swings in toward the middle and back, by many times as far as the two are
   * apart (on oo in the equidistant disc by 20 px, between two that a quick hand left 25 px apart). So the hand's way is filled in, with places that are on it, until the line lies along it. (And round a tube's ring the same, off its waist)
   */
  function between(fr, a, b, depth) {
    const [x, y] = [0.5 * (a.xy[0] + b.xy[0]), 0.5 * (a.xy[1] + b.xy[1])], [mx, my] = fr.radial.midway(a.p, b.u.p);
    const c = depth < HALVED && (Math.hypot(mx - x, my - y) > BESIDE_PX || Math.hypot(b.xy[0] - a.xy[0], b.xy[1] - a.xy[1]) > LONG_PX) ? fr.radial.placeAt(x, y) : null, u = c && under(fr, c);
    if (!u) return growTo(fr, b.u, b.xy);
    const half = { p: u.p, xy: [x, y], u }, grew = between(fr, a, half, depth + 1);
    return between(fr, half, b, depth + 1) || grew;
  }
  function growTo(fr, u, xy) {
    const [dx, dy] = [xy[0] - stroke.px[0], xy[1] - stroke.px[1]], d = Math.hypot(dx, dy);
    // (how far the hand went, as a length of the surface: by the smaller of the chart's sizes at the two ends)
    const grew = extendLine(stroke.line, u.P, stroke.step / Math.min(u.least, stroke.least));
    if (fr.radial && d > 0) { if (stroke.two) widen(fr.radial, dx, dy, d); stroke.most = Math.max(stroke.most, u.most); }
    stroke.px = xy; stroke.at = u.p; stroke.least = u.least; stroke.far += d;
    return grew;
  }
  /**
   * How wide the line is, in a radial view: a length of the surface has two sizes at the press there, along the radius and across it, and a line is as wide as the way straight across it has them. So the pen's width is
   * told by the ways that the hand went, each by how far. By the lesser of the two, as a dot has it, a pen of 9 px left a line of 50 px round the middle of oo, and one that hid the whole of the middle tile.
   */
  function widen({ middle: [cx, cy], way }, dx, dy, d) {
    const s = stroke, ex = way ? way[0] : s.px[0] + 0.5 * dx - cx, ey = way ? way[1] : s.px[1] + 0.5 * dy - cy, r = Math.hypot(ex, ey), round = r > 1e-6 ? (ex * dy - ey * dx) / (r * d) : 0;
    s.wide += d * Math.hypot(s.two[0] * round, s.two[1] * Math.sqrt(Math.max(0, 1 - round * round))); s.gone += d;
    s.style = { ...s.style, w: (s.pen * s.gone) / s.wide };
  }
  function move(from, to, pointerId, xy, t, ev) {
    if (ui.solving) return;
    const fr = frame();
    if (!fr) return;
    if (stroke && stroke.id === pointerId) {
      // (a pencil, and a fast mouse, report several places between two frames: every one is a place of the line)
      const more = ev && placeOf && typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : null;
      let grew = false;
      if (more && more.length > 1) {
        for (const e of more) { const pl = placeOf(e); if (pl && pl.at) grew = lineTo(fr, pl.at, pl.xy) || grew; }
      } else grew = lineTo(fr, to, xy);
      if (grew) view.setLive({ parts: partsNow(), style: stroke.style, rev: ++ui.liveRev });
      return;
    }
    if (!stand || stand.id !== pointerId) return;
    // (an eraser goes where it likes: each place of it is a press of its own)
    const isErasing = stand.type === 'eraser', u = under(fr, to, isErasing ? pressed(fr, to) : nearer) || (stand.grip?.what === 'move' ? farOn(fr, to) : null);
    if (!u) return;
    if (isErasing) { stand.took += erase(fr, u); return; }
    stand.moved = Math.max(stand.moved, Math.hypot(xy[0] - stand.at[0], xy[1] - stand.at[1]));
    if (stand.hit && stand.moved <= slopOf(stand.hand)) return;
    if (stand.grip) {
      // (by where the hand is now, from where it took hold: the hand brought back puts the thing back. A place the
      // numbers do not carry leaves it where it last was)
      const g = stand.grip, next = g.what === 'move'
        ? movedItem(fr.kind, stand.of, g.M, slide(fr.kind, stand.P, u.P))
        : sizedItem(fr.kind, stand.of, g.M, u.P, SIZE_LEAST_PX / stand.scale);
      if (next) { stand.item = next; if (fr.round && g.what === 'move') carryNearer(fr, stand, fr.round.by(u.p)); showInHand(fr, stand.item, new Set([next.id])); }
      return;
    }
    stand.hit = null;
    stand.item = standing(fr, stand, u.P);
    if (stand.item) showInHand(fr, stand.item);
  }
  /**
   * The hand has let go. Or a second finger has come down (pattern-gestures.js ends the first finger's stroke with no
   * place: `at` and `xy` are null): the two hold the picture between them now, as with every print, and what the first
   * had begun was the start of that and no mark of his. A line that young or that short is dropped, a thing half
   * stood is not stood, and what the eraser took in that touch comes back. A line he had been drawing stays.
   */
  function end(pointerId, wasTap, at, unit, xy) {
    if (pointerId === penId) { penId = null; penUpAt = nowMs(); }
    // (a pointer that made no mark, the hand that holds the pencil or one that came down during a mark, ends none)
    if (!(stroke && stroke.id === pointerId) && !(stand && stand.id === pointerId)) return;
    // (with the scissors on, a tap on one of the cut view's marks chooses that mark, as it does under the Jets: the
    // press was no mark of his, and goes the way of a touch that a second finger took. But a tap on a thing of the
    // tool in hand, or on the chosen thing's two places, is the thing's (Mon 14 Dec 2026): on ∗2222's opening view a
    // mark is within reach of about a quarter of the picture and of up to a sixth of a thing, and a thing there was
    // chosen by one tap and not by the next. With another tool in hand the same tap chooses the mark)
    const onThing = !!(stand && stand.id === pointerId && (stand.hit || stand.grip));
    const cut = !onThing && !!(wasTap && at && at.p && (stroke || stand) && cutTap && cutTap(at.p, unit));
    const taken = cut || (at == null && xy == null && wasTap === false);
    if (stroke && stroke.id === pointerId) { endStroke(!(taken && (nowMs() - stroke.t0 < TAKEN_MS || stroke.far < TAKEN_PX))); return; }
    if (!stand || stand.id !== pointerId) return;
    const s = stand;
    stand = null;
    view.setLive(null);
    const { cur } = ui;
    if (s.type === 'eraser') {
      // (and whose the drawing was it is again, if none of that has been kept: a link's, over which two fingers came down with the eraser in the hand, stood in the store in the place of his own)
      if (taken && cur && s.took) { for (let i = 0; i < s.took; i++) undo(cur); cur.future.length = Math.max(0, cur.future.length - s.took); if (cur.known === s.was.known) Object.assign(cur, s.was); changed('erase-back'); }
      return;
    }
    if (!cur || taken) { s.back?.(); redraw(); return; }
    // (the chosen thing where the hand left it: one step of undo. What Solve had found for it is to find again)
    if (s.grip && s.item) {
      const fr = frame();
      if (fr?.round && s.grip.what === 'move') carryNearer(fr, s, fr.round.anew(nearer.p, nearer.at), fr.round.by(nearer.p));
      putInPlace(s.of.id, s.item, s.grip.what);
      return;
    }
    // (a press that did not move: on a thing of this kind it chooses that thing, with its two places on the copy
    // under the press; on the copy of the chosen one that has them it lets the thing go, so that the ring and the two
    // places leave the picture. No press on a thing does nothing)
    if (s.grip) { if (s.moved <= slopOf(s.hand)) pick(null); showPicked(); return; }
    if (s.hit) { if (s.hit === ui.pickedId && s.same) pick(null); else pick(s.hit, s.copy, nearer.by); showPicked(); return; }
    if (s.item) addMade([s.item], nearer.by);
  }

  const drop = () => { endStroke(false); stand?.back?.(); stand = null; };
  /** For a check: a press at this place of the window, { fr (the piece), pl (the place in the picture), u (under the hand, or null), by (by how many repeats nearer it is told) }. */
  function pressAt(clientX, clientY) {
    const fr = frame(), pl = fr && placeOf ? placeOf({ clientX, clientY }) : null, how = pl ? pressed(fr, pl.at) : null;
    return { fr, pl, u: pl ? under(fr, pl.at, how) : null, by: how ? how.by : 0 };
  }
  /** For a check: what a press at this place of the window would take the chosen thing by, 'move', 'size' or ''. */
  function gripAt(clientX, clientY) {
    const { fr, u, by } = pressAt(clientX, clientY), own = pickedItem();
    const g = u && own && own.type === chosen.tool ? gripOf(fr, own, u, by) : null;
    return g ? g.what : '';
  }
  /** For a check: the things of the tool in hand that a press at this place of the window would be on (a tap there chooses the first), their ids. */
  function hitAt(clientX, clientY) {
    const { fr, u } = pressAt(clientX, clientY);
    if (!u || !ui.cur) return [];
    return hitItems(folded(), fr.set, fr.locate, u.P, HIT_PX / u.scale).filter((id) => { const x = ui.cur.items.find((y) => y.id === id); return !!x && x.type === chosen.tool; });
  }
  /**
   * For a check: where a tap at this place of the window would put the two places, the middle of that copy as a place
   * of the window, [x, y]; null where the press is on no thing of the tool in hand, or the picture does not show it.
   */
  function copyAt(clientX, clientY) {
    const { fr, pl, u, by } = pressAt(clientX, clientY);
    const on = u && ui.cur ? tapOn(fr, u, chosen.tool) : null, s = on && on.near ? fr.screenAt(on.near.at, by) : null;
    return s ? [clientX - pl.xy[0] + s[0], clientY - pl.xy[1] + s[1]] : null;
  }
  return { start, move, end, letGo, drop, forget: () => { stroke = null; stand = null; }, off: () => { drop(); penId = null; }, gripAt, hitAt, copyAt };
}
