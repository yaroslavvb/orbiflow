// print-kinds.js — the prints, one row each, and every question about a print that goes by its name: which family
// draws it, and whose place it takes. A new print begins with a row here. Imports nothing: the meters ask it too. Which
// prints a surface has is print-on.js.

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
  // (clocks.js, clocks-view.js; his note of Fri 11 Dec 2026: a scroll in every copy, filling and emptying once a period. The page calls them
  // Swirls since Mon 28 Dec 2026, his note of 13:52, "Clocks should be renamed to swirls"; this code, the telemetry and every address that the
  // page writes keep the first name)
  clocks: 'copies',
  // (draw-view.js, draw-ui.js; his note of Sat 12 Dec 2026, 19:51: what he draws on the picture, with things that move by
  // themselves, a wheel, a cannon, a pulse)
  draw: 'copies',
};
export const PRINTS = Object.keys(FAMILY);

/** The name that the page has for a print, where an address may say that in place of its row's. */
const ALSO = { swirls: 'clocks' };
/** The print, one of `prints`, that an address's word means, or null. */
export const printIn = (word, prints = PRINTS) => { const kind = ALSO[word] ?? word; return prints.includes(kind) ? kind : null; };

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
/** The two that the fluid's own engine draws (the Ripples have a renderer of theirs, waves-gl.js). */
export const engineDraws = (kind) => kind === 'fluid' || kind === 'jets';
/** (and a name that has no row is drawn as the chain is) */
export const isStrands = (kind) => FAMILY[kind] === 'strands' || !(kind in FAMILY);
/** Laid in every copy of the surface's piece: the Scrolls, the Clocks, and what he drew. */
export const usesScrollLayout = (kind) => FAMILY[kind] === 'copies';
/** … and a scroll in each: the Scrolls, and the Clocks, which alone animate the fill. */
export const usesClockCopies = (kind) => usesScrollLayout(kind) && kind !== 'draw';
/** Of those the Scrolls stand still. The Clocks, and what he drew, go on by themselves while the pattern stands, as a flow does. */
const STANDS = { scrolls: true };
export const runsOn = (kind) => isFlow(kind) || (usesScrollLayout(kind) && !STANDS[kind]);
/** Which of its lines a picture has goes by how large it is drawn: the rings of the Ripples, so many px apart (paint-2d.js, ringStep). */
const THINS = { ripples: true };
export const thinsOut = (kind) => !!THINS[kind];
/** The prints that an assignment of "Time + Color" is live for (the Scrolls stand still, and take its colours alone). */
export const takesTc = (kind) => kind === 'jets' || usesScrollLayout(kind);
/** … and those in which time by itself can move the colours on, the card's tab "Coupled": they go by rounds, and each round has a colour. (The Scrolls stand still, and what he drew has no rounds) */
const COUPLED = { jets: true, clocks: true };
export const takesStep = (kind) => !!COUPLED[kind];

/**
 * What a print has in the copies of a surface's tile that is not in the tile. The Pebbles have inks for them: four on the plain torus, by row and column, and another one where two of them that touch over a mirror
 * would have the same. A weave has the same bands in other colours, where a turn of the pattern carries those of one way onto those of another (weave-copies.js; and on the closed shape one colour to a strand, weave-strands.js).
 */
const COPIES = { pebbles: 'inks', kagome: 'bands', weave: 'bands' };
export const inksCopies = (kind) => COPIES[kind] === 'inks';
export const turnsBands = (kind) => COPIES[kind] === 'bands';

/** The Jets, and the Ripples, which have their place on the page. */
export const jetsLike = (kind) => kind === 'jets' || kind === 'waves';
/** The print as the fluid's loop is told it: for the Ripples, the Jets. */
export const enginePrint = (kind) => (kind === 'waves' ? 'jets' : kind);
/** The style of the figures: the print's own, and the commas' under any other. */
export const figureStyle = (kind) => (figured(kind) ? kind : 'commas');
/** The entry of the list that a print is ticked under. */
export const entryOf = (kind) => (kind === 'kagome' ? 'weave' : kind === 'commas' ? 'drops' : kind);
/** A frieze opens in none of these, though he may choose one: "freeze groups … only have one nice visualization … should default to the working one" (his note of Fri 4 Dec 2026, 09:13). */
export const poorOnFrieze = (kind) => isStrands(kind) || isWoven(kind);
