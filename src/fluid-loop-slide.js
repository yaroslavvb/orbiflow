// fluid-loop-slide.js — a slider on a hyperbolic surface, seen in the ink at every picture. His note of Fri 18 Dec 2026, 10:09, of a Twist: "the jets are moving nice, but they're jerky".
//
// A piece of the fluid is dear to make and has its ink by a sampling, so while a slider moves the fluid goes on on the piece that the stroke began on. What is shown is that ink on the piece of the shape that the surface has now, read once (fluid-slide-gl.js, dress):
// nothing of the fluid is sampled again, however many pictures there are. The fluid goes over to the new piece when the slider has rested, or has drawn the ink out too far (slider-pace.js), and what it has there is what was shown. A pencil, a snapshot, a cut
// and a join do not wait for that: they have it go over first (fluid-loop.js, stepAndRender, stepForShot, takeShape).
//
// A film of time that runs backwards (fluid-turn-gl.js) lies on the piece that it was solved for. So it goes on there while the slider moves, and its picture is read over like any ink. It is given up as the fluid goes over, and solved anew once the slider has rested.
//
// What cannot be shown so keeps the old way, a piece made anew once in nine or ten pictures (fluid-loop-domain.js, putOff): the ink over Swirls; a card that is late; and a machine on which the shape of now takes longer than a picture has room for.
//
// The ring of a tube and its geodesic strip show the fluid's own piece as long as the surface is by now, whatever lies on it (fluid-ring-round.js, ownScale). There no ink is read over for a picture, and all of those have the new pace too. What a longer waist leaves less room
// for is no longer shown (showOwn); and from one of these two to another view, or back, the fluid goes over with the view (isOtherView).

import { buildFluidDomain } from './fluid-domain.js';
import { isSlid } from './fluid-domain-slide.js';
import { ownNow } from './fluid-ring-round.js';
import { FLARE_STEP } from './fluid-veil.js';
import { readRealNow } from './perf.js';
import { defineFlag, flag } from './flags.js';
import { SLIDE_DRAWN, SLIDE_MS, SLIDE_REST, slideWait } from './slider-pace.js';

defineFlag('fluid.slideShown', true, { desc: 'Under a slider on a hyperbolic surface every picture shows the ink in the shape of now, while the fluid stays on its piece' });

/** Has the one piece the cusps of the other, in the same order? (Each has inks of its own, which stay where they are: fluid-cusp-gl.js.) */
const sameCusps = (a, b) => (a.cusps?.length || 0) === (b.cusps?.length || 0) && (a.cusps || []).every((c, i) => c.key === b.cusps[i].key);

/** Are the two pieces the same copies of one surface, at two Lengths or at one? */
const sameCopies = (a, b) => !!a?.tc && !!b?.tc && a.tc.sig === b.tc.sig && a.tc.uid === b.tc.uid;

/**
 * `goesOver(m, a, b)`: how the ink of the piece a lies on the piece b, for a picture alone (fluid-loop-domain.js); `isApart()`: the ink is on a canvas of its own over another print; `isByLength()`: the view shows the fluid's piece by the Length of now itself;
 * `getLevel()`: the level of quality.
 */
export function createSlideShow({ loop, fluidGL, goesOver, isApart, isByLength, getLevel }) {
  // (the piece that is shown: { domain, or null where the view shows the fluid's own; key, from: the fluid's own piece, drawn; room, reach: showOwn }; what the making of one takes, ms; how many pictures have had this one; the piece from which none could be shown; and for how many asks a machine that had no room for it is let alone)
  let shown = null, costMs = 0, pictures = 0, barred = null, tired = 0;
  const forget = () => { shown = null; return null; };
  /**
   * The strip and the ring show the fluid's own piece, on a surface whose shape by now is `key`. A piece of several copies has its ink as far out in the funnels as the grid holds on the farthest copy (fluid-veil.js, `flare`), and a longer waist leaves it less room: so in the end it is shown
   * as far out as the piece of that shape has it, { flare }; or null, where that is all of it. It goes there by a quarter of the way in each picture, for from piece to piece the room is less by steps of 0.06; and with a shorter waist it comes out again by no more than FLARE_STEP in one, all the way
   * once the fluid has gone over.
   * (All of that was seen with the fluid alone, at a stroke, a third of a second after the hand: the outer rows of ff's strip under a time reversal went out by 13.6 levels of 255. Found Wed 30 Dec 2026.)
   */
  function showOwn(m, key) {
    const piece = loop.fluidDomain, own = ownNow(piece), was = sameCopies(shown?.from, piece) ? shown : null; let room, reach;
    if (piece.cuffs?.length) {
      room = key === loop.fluidDomainKey ? piece.flare : was?.key === key && was.room ? was.room : buildFluidDomain(m)?.flare ?? piece.flare;
      const had = Math.min(piece.flare, was?.reach ?? piece.flare), left = Math.min(piece.flare, room) - had;
      reach = had + (Math.abs(left) < 1e-3 ? left : Math.min(FLARE_STEP, left / 4));
    }
    shown = { domain: null, key, from: piece, drawn: Math.max(own, 1 / own), room, reach };
    return reach < piece.flare ? { flare: reach } : null;
  }
  /** Is there more of the ink than the strip or the ring has shown so far? */
  const isComing = () => !!shown && shown.reach < loop.fluidDomain?.flare;
  /** No slider is ahead of the fluid: its own piece is shown, and on those two what is still to come of its ink. */
  const rest = () => (isComing() && isByLength() && sameCopies(shown.from, loop.fluidDomain) ? showOwn(null, loop.fluidDomainKey) : forget());

  /** Is a slider's step shown so, from the fluid's piece as it is? Asked before anything is made. */
  function may() {
    const from = loop.fluidDomain;
    if (!flag('fluid.slideShown') || from?.kind !== 'H') return false;
    if (isByLength()) return true;
    if (from === barred || isApart() || !fluidGL.canDress?.()) return false;
    if (shown?.from === from) return true;
    if (tired > 0) { tired--; return false; }
    if (slideWait(costMs, getLevel()) !== null) return true;
    // (a machine that has no room for it may have been busy for a moment: it is asked again after a second or two)
    if (slideWait(costMs) === null) { tired = 120; costMs = SLIDE_MS.at(-1); }
    return false;
  }

  return {
    may, isComing, rest,
    /** Has the picture gone over since the last one from a view that shows the Length itself to one that does not, or back? What the one has shown so far, its window of finer ink above all, is no use to the other: so the fluid goes over with it, and nobody sees that, for all of the picture is another. */
    isOtherView: () => !!shown && !shown.domain !== isByLength(),
    /**
     * Is it time for the fluid to go over? `still`: for how many pictures the slider has stood. (Where the machine turns out to have no room for it that is at once, and the old way goes on from there: in the middle of it the picture would leap back. But where the
     * view shows its piece by the Length itself not before the card has the programs for it: by one stiff motion, as without them, all that stands aside would leap by its share of what the waist has grown.)
     */
    isDue(still) {
      if (isByLength()) return !fluidGL.slidesAwaited?.() && (still >= SLIDE_REST || (shown?.from === loop.fluidDomain && shown.drawn > SLIDE_DRAWN));
      return still >= SLIDE_REST || (shown?.from === loop.fluidDomain && (shown.drawn > SLIDE_DRAWN || slideWait(costMs, getLevel()) === null));
    },
    /** The piece of that shape, where it was made for the picture. */
    pieceOf: (key) => (shown?.key === key ? shown.domain : null),
    /**
     * What the engine is to show in this picture, { domain, over }: the piece of the surface as it is now, whose key is `key`, and how it comes by the fluid's ink. null: the fluid's own piece is shown as it lies.
     * Or that one, and no more of its ink than { flare }: showOwn.
     */
    now(m, key) {
      const from = loop.fluidDomain, isNew = shown?.from !== from;
      if (key === loop.fluidDomainKey) return rest();
      if (!may()) return forget();
      if (isByLength()) return showOwn(m, key);
      const began = readRealNow();
      // (a Twist leaves what stands in the middle of the pane as it begins: goesOver. One that had been taken back to where the fluid is goes on from the same piece, and a hand may have slid the picture since)
      if (isNew) from.middle = null;
      if (isNew || !shown.domain || (shown.key !== key && ++pictures > (slideWait(costMs) ?? 2))) {
        const domain = buildFluidDomain(m);
        if (!isSlid(from, domain) || !sameCusps(from, domain)) { barred = from; return forget(); }
        shown = { domain, key, from, drawn: 1 }; pictures = 0;
      }
      const over = goesOver(m, from, shown.domain);
      shown.drawn = over.slide.map.drawn;
      const took = readRealNow() - began;
      // (the first of a visit takes several times as long as the next: the browser has yet to make the code quick)
      costMs = costMs ? costMs + 0.15 * (took - costMs) : Math.min(took, SLIDE_MS[0]);
      return { domain: shown.domain, over };
    },
  };
}
