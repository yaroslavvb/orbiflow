// fluid-loop-slide.js — a slider on a hyperbolic surface, seen in the ink at every picture. His note of Fri 18 Dec 2026, 10:09, of a Twist: "the jets are moving nice, but they're jerky".
//
// A piece of the fluid is dear to make and has its ink by a sampling, so while a slider moves the fluid goes on on the piece that the stroke began on. What is shown is that ink on the piece of the shape that the surface has now, read once (fluid-slide-gl.js, dress):
// nothing of the fluid is sampled again, however many pictures there are. The fluid goes over to the new piece when the slider has rested, or has drawn the ink out too far (slider-pace.js), and what it has there is what was shown. A pencil, a snapshot, a cut
// and a join do not wait for that: they have it go over first (fluid-loop.js, stepAndRender, stepForShot, takeShape).
//
// What cannot be shown so keeps the old way, a piece made anew once in nine or ten pictures (fluid-loop-domain.js, putOff): a film of time that runs backwards, whose two inks lie on the piece that it was solved for; the ink over Swirls; a card that is
// late; and a machine on which the shape of now takes longer than a picture has room for.
//
// The ring of a tube and its geodesic strip show the fluid's own piece as long as the surface is by now, whatever lies on it (fluid-ring-round.js, ownScale). There nothing is made for a picture at all, and all of those have the new pace too.

import { buildFluidDomain } from './fluid-domain.js';
import { isSlid } from './fluid-domain-slide.js';
import { ownNow } from './fluid-ring-round.js';
import { readRealNow } from './perf.js';
import { defineFlag, flag } from './flags.js';
import { SLIDE_DRAWN, SLIDE_MS, SLIDE_REST, slideWait } from './slider-pace.js';

defineFlag('fluid.slideShown', true, { desc: 'Under a slider on a hyperbolic surface every picture shows the ink in the shape of now, while the fluid stays on its piece' });

/** Has the one piece the cusps of the other, in the same order? (Each has inks of its own, which stay where they are: fluid-cusp-gl.js.) */
const sameCusps = (a, b) => (a.cusps?.length || 0) === (b.cusps?.length || 0) && (a.cusps || []).every((c, i) => c.key === b.cusps[i].key);

/**
 * `goesOver(m, a, b)`: how the ink of the piece a lies on the piece b, for a picture alone (fluid-loop-domain.js); `isApart()`: the ink is on a canvas of its own over another print; `isByLength()`: the view shows the fluid's piece by the Length of now itself;
 * `getLevel()`: the level of quality.
 */
export function createSlideShow({ loop, fluidGL, goesOver, isApart, isByLength, getLevel }) {
  // (the piece that is shown: { domain, or null where the view shows the fluid's own; key, from: the fluid's own piece, drawn }; what the making of one takes, ms; how many pictures have had this one; the piece from which none could be shown; and for how many asks a machine that had no room for it is let alone)
  let shown = null, costMs = 0, pictures = 0, barred = null, tired = 0;
  const forget = () => { shown = null; return null; };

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
    may, forget,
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
    /** What the engine is to show in this picture, { domain, over }: the piece of the surface as it is now, whose key is `key`, and how it comes by the fluid's ink. null: the fluid's own piece is shown as it lies. */
    now(m, key) {
      const from = loop.fluidDomain, isNew = shown?.from !== from;
      if (key === loop.fluidDomainKey || !may()) return forget();
      if (isByLength()) { const own = ownNow(from); shown = { domain: null, key, from, drawn: Math.max(own, 1 / own) }; return null; }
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
