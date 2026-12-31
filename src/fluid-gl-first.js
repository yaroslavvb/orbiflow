// fluid-gl-first.js — what the first picture of a piece of surface is drawn with, of all that the engine has on its lists for it
// (fluid-gl-compile.js): by the piece and its assignment, by the look of the print, and by what the card can keep.
//
// That picture waits until each program on its list is linked and has been drawn with once in each of its ways (fluid-gl-warm.js). A visitor's system has met none of them: on an M4 a link in the crowd of an opening
// takes one of the compiler's hands for a tenth of a second, and a first draw up to a sixth. Until Wed 30 Dec 2026 the list went by the kind of the piece alone. So the Jets of ∗642 waited for a program of swirl, which they
// have not; for three by which a hand pulls their flow, once half of its period has gone by; and ∗238c for the two dearest of all, which it is never drawn with. What the first picture has no use for comes behind it.

import { flag } from './flags.js';
import { holdOf } from './fluid-gl-film.js';
import { turnFor } from './tc-turn.js';

/** Can the places of a sharp picture of the hyperbolic piece `d` be kept (fluid-display-hyp-uv.js)? Not where it has three inks in slots, nor on a card without such pictures. */
export const keepsPlaces = ({ displayUvFmt, displayUvCuspFmt }, d) => d?.kind === 'H' && d.colorSym?.mode !== 1 && !!(d.cusps?.length ? displayUvCuspFmt : displayUvFmt);

/** Are the Jets up? They alone have the far part of the pressure (jet-look.js), throw sparks, and run backwards. */
export const isOfJets = (ctx) => ctx.farOn;

/**
 * Has the first picture of the piece `d` a use for it? (key) -> true or false, by the names of fluid-gl-compile.js, and 'sparks' for the four of those. (What a picture that moves is drawn with alone is ofMotion's to say.)
 * The film of a time reversal is not in that picture either, but its first step asks for all of it, and the solve waits for that.
 */
export function firstUse(ctx, d) {
  const isH = d?.kind === 'H', places = keepsPlaces(ctx, d), films = isOfJets(ctx) && !!turnFor(d), costs = (holdOf(d)?.list ?? []).map(({ parts }) => parts > 0);
  // (the hand on the flow, fluid-hold-gl.js: towards a generator that moves colours alone it pulls from the first step on; towards one that costs time when that time has gone by, and till then it keeps the flow, by the flat piece's program on either kind)
  const pulls = costs.includes(false), keeps = costs.includes(true);
  const use = {
    curlP: ctx.curlStrength > 0,
    syncVelP: pulls || !flag('fluid.fusePasses') || !flag('fluid.batchSplat'),
    'hold.flat': keeps || (pulls && !isH), 'hold.table': pulls || films, 'hold.plane': pulls,
    bakeDisplayUvP: places, displayCachedHP: places, displayHFastP: isH && !places,
    sparks: isOfJets(ctx),
  };
  return (key) => use[key] ?? (films || !key.startsWith('turn.'));
}
