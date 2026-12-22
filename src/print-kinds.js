// print-kinds.js — the prints, one row each, and every question about a print that goes by its name: which family
// draws it, whose place it takes, which surfaces have it. A new print begins with a row here.

import { hasPants } from './pants-cuts.js';
import { isFrieze, isRosette } from './euclid-chart.js';
import { rosetteStreams } from './euclidean.js';

/**
 * Every print that an address can name, with the family that draws it. The list in the bar has some of them, in an
 * order of its own (page.template.html).
 *
 *   strands   bands about the features: the chain's own, or closed curves laid as it lays them
 *   figures   a figure on each feature
 *   weave     ribbons that go over and under each other
 *   flow      moved by the fluid's engine, or by one that stands in its place
 *   copies    laid in every copy of the surface's piece, on a canvas of its own under the pattern's marks
 *
 * (The Geodesics, travellers along straight lines from every feature on the Jets' engine, came on Wed 9 Dec 2026 and
 * left the page on Fri 11 Dec: his note of 12:09, "I can get rid of the geodesics. Geodesics looks kind of weird",
 * then his word that afternoon, "remove geodesics". An address that still names them opens the surface's own print, as
 * any name does that has no row here.)
 */
const FAMILY = {
  chain: 'strands',
  commas: 'figures',
  scrolls: 'copies',
  pinwheels: 'figures',
  drops: 'figures',
  weave: 'weave',
  kagome: 'weave',
  pebbles: 'strands',
  rings: 'strands',
  // (rings about every feature. It left the list on 2 Dec 2026. The Ripples of the list are `waves`)
  ripples: 'strands',
  quotient: 'strands',
  // (pants-print.js: every pair of pants in a colour of its own, its cuts as bold lines. His typed ask of Sat 19 Dec
  // 2026: "Add the pairs of pants view from Klein's surface, and also add extra control (similar to how jets have a
  // control) to let me choose between different pairs of pants")
  pants: 'strands',
  fluid: 'flow',
  jets: 'flow',
  // (the Ripples, waves.js; his note of Wed 9 Dec 2026, 09:14. They have the Jets' place on the page, the marks over
  // them, the picture's own motion, and a renderer of their own, waves-gl.js. They left the list: a link opens them)
  waves: 'flow',
  // (clocks.js, clocks-view.js; his note of Fri 11 Dec 2026: a scroll in every copy, filling and emptying once a period)
  clocks: 'copies',
  // (draw-view.js, draw-ui.js; his note of Sat 12 Dec 2026, 19:51: what he draws on the picture, with things that move by
  // themselves, a wheel, a cannon, a pulse)
  draw: 'copies',
};
export const PRINTS = Object.keys(FAMILY);

/** What the page opens in. The three below take its place for a while, unless he has chosen a print himself. */
export const HOME_PRINT = 'jets';
/** While a cut is made or slid: "When I'm adjusting the parameters in the Fenchel-Nielsen, make Pebbles the default view" (his note of Mon 14 Dec 2026, 10:03). */
export const FN_PRINT = 'pebbles';
/** While the Surface wears the print: "the default visualization should be quotient", "only in 3d view" (his note of Sun 20 Dec 2026, 11:21, and his answer). */
export const SURFACE_PRINT = 'quotient';
/** On a frieze, and on a rosette that has no piece for the fluid. */
export const FIGURE_PRINT = 'scrolls';

export const figured = (kind) => FAMILY[kind] === 'figures';
export const isWoven = (kind) => FAMILY[kind] === 'weave';
export const isFlow = (kind) => FAMILY[kind] === 'flow';
/** (and a name that has no row is drawn as the chain is) */
export const isStrands = (kind) => FAMILY[kind] === 'strands' || !(kind in FAMILY);

/** The Jets, and the Ripples, which have their place on the page. */
export const jetsLike = (kind) => kind === 'jets' || kind === 'waves';
/** The print as the fluid's loop is told it: for the Ripples, the Jets. */
export const enginePrint = (kind) => (kind === 'waves' ? 'jets' : kind);
/** The style of the figures: the print's own, and the commas' under any other. */
export const figureStyle = (kind) => (figured(kind) ? kind : 'commas');
/** The entry of the list that a print is ticked under. */
export const entryOf = (kind) => (kind === 'kagome' ? 'weave' : kind === 'commas' ? 'drops' : kind);

/** Does the fluid have a piece of a rosette to run on? One of more than twelve symmetries has none. */
export const rosetteFlows = (model) => isRosette(model) && rosetteStreams(model.st.rosette);
/** The print a surface opens in when nothing else is asked. */
export const defaultPrintOf = (model) => (isRosette(model) ? (rosetteFlows(model) ? 'jets' : FIGURE_PRINT) : isFrieze(model) ? FIGURE_PRINT : 'chain');
/** The prints that a surface has nothing to show of. The list leaves them out. */
export function noPrintOn(model, kind) {
  if (kind === 'pants' && !hasPants(model)) return true;
  if (!isRosette(model) || figured(kind) || kind === 'scrolls' || kind === 'draw') return false;
  // (what moves on a rosette needs the fluid's piece, and so do the Clocks, a scroll in each of its wedges: tc-kernel.js, tcGroup)
  return !((isFlow(kind) || kind === 'clocks') && rosetteFlows(model));
}
/** A frieze opens in none of these, though he may choose one: "freeze groups … only have one nice visualization … should default to the working one" (his note of Fri 4 Dec 2026, 09:13). */
export const poorOnFrieze = (kind) => isStrands(kind) || isWoven(kind);
export const canUseFnPrint = (model) => !!model && model.kind !== 'B' && !noPrintOn(model, FN_PRINT) && !(isFrieze(model) && poorOnFrieze(FN_PRINT));
