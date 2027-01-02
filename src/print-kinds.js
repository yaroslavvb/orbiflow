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
  // (wheels.js: a badge at every special point, whose blades swirl where the plane only turns and stand straight where mirrors meet. His typed word of Fri 1 Jan 2027, "Build Pinwheels", of the pattern study the same day.
  // The page calls them Pinwheels. The word `pinwheels` of an address is the planks', which left the list on 6 Dec 2026 at his word, and stays theirs)
  wheels: 'strands',
  // (checkerboard.js: the surface's own tile whole, light, and its mirror images dark, where it has mirrors for all its sides. His typed word of Fri 1 Jan 2027, "Yes, add the checkerboard layer")
  checker: 'strands',
  // (triskele.js: arms that wind out of eyes and meet by threes, leaves between them. His typed word of Sat 2 Jan 2027, "Build Triskele scroll", of the patterns drawn for wallpaper and carried to other surfaces.
  // The page calls it Triskele, for the Scrolls are another print)
  triskele: 'strands',
  fluid: 'flow',
  jets: 'flow',
  // (fields.js: the waves of a differential equation, one of a few to choose from, that keep to the colors and the times of the symmetries. His typed ask of Wed 30 Dec 2026: "implement another layer … with some
  // extra choices of layers using other differential equations. Differential equations that obey the color and time symmetries". The page calls them Waves. The word `waves` of an address is the Ripples', and stays theirs)
  fields: 'flow',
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
/** The two that the fluid's own engine draws (the Waves and the Ripples have renderers of theirs, fields-gl.js and waves-gl.js). */
export const engineDraws = (kind) => kind === 'fluid' || kind === 'jets';
/** (and a name that has no row is drawn as the chain is) */
export const isStrands = (kind) => FAMILY[kind] === 'strands' || !(kind in FAMILY);
/** Laid in every copy of the surface's piece: the Scrolls, the Clocks, and what he drew. */
export const usesScrollLayout = (kind) => FAMILY[kind] === 'copies';
/** The prints whose piece of the surface stands where it stood while a cut is made, with its middle and its axes (scroll-frame.js), and the offsets are said for the generators of that: these, and the Waves, whose field is on it. */
export const keepsFrame = (kind) => usesScrollLayout(kind) || kind === 'fields';
/** … and a scroll in each: the Scrolls, and the Clocks, which alone animate the fill. */
export const usesClockCopies = (kind) => usesScrollLayout(kind) && kind !== 'draw';
/** Of those the Scrolls stand still. The Clocks, and what he drew, go on by themselves while the pattern stands, as a flow does. */
const STANDS = { scrolls: true };
export const runsOn = (kind) => isFlow(kind) || (usesScrollLayout(kind) && !STANDS[kind]);
/** Which of its lines a picture has goes by how large it is drawn: the rings of the Ripples, so many px apart (paint-2d.js, ringStep). */
const THINS = { ripples: true };
export const thinsOut = (kind) => !!THINS[kind];
/** The prints that an assignment of "Time + Color" is live for (the Scrolls stand still, and take its colours alone). */
export const takesTc = (kind) => kind === 'jets' || kind === 'fields' || usesScrollLayout(kind);
/**
 * … and those in which time by itself can move the colours on, the card's tab "Coupled": they go by rounds, and each round has a colour. (The Scrolls stand still, and what he drew has no rounds. The Waves have it since Thu 31 Dec 2026,
 * his typed word: "also add the coupled tab")
 */
const COUPLED = { jets: true, clocks: true, fields: true };
export const takesStep = (kind) => !!COUPLED[kind];

/**
 * What a print has in the copies of a surface's tile that is not in the tile. The Pebbles have inks for them: four on the plain torus, by row and column, and another one where two of them that touch over a mirror
 * would have the same. The Pinwheels and the Checkerboard have one for each hand. A weave has the same bands in other colours, where a turn of the pattern carries those of one way onto those of another (weave-copies.js; and on the closed shape one colour to a strand, weave-strands.js).
 */
const COPIES = { pebbles: 'inks', wheels: 'hands', checker: 'hands', kagome: 'bands', weave: 'bands' };
export const inksCopies = (kind) => COPIES[kind] === 'inks';
/** Has a mirror image of the tile other inks than the tile itself? */
export const inksHands = (kind) => inksCopies(kind) || COPIES[kind] === 'hands';
export const turnsBands = (kind) => COPIES[kind] === 'bands';

/**
 * What runs in the Jets' seat in the fluid's loop: the engine, fed with jets, or a print that is worked out at every pixel and has a renderer of its own there (pixel-print.js), while the engine rests: the
 * Waves, `fields`, and the Ripples, `waves`.
 */
const IN_THE_SEAT = { fields: 'fields', waves: 'waves' };
export const programmeOf = (kind) => IN_THE_SEAT[kind] ?? 'jets';
/** The Jets, and those that have their place on the page. */
export const jetsLike = (kind) => kind === 'jets' || kind in IN_THE_SEAT;
/** The print as the fluid's loop is told it: for those the Jets. */
export const enginePrint = (kind) => (kind in IN_THE_SEAT ? 'jets' : kind);
/** The style of the figures: the print's own, and the commas' under any other. */
export const figureStyle = (kind) => (figured(kind) ? kind : 'commas');
/** The prints that lay whole pieces side by side and leave no ground between them. In a chart of the whole flat plane the card works them out by a law (flat-law.js). */
const FILLS = { quotient: true, pants: true, checker: true };
export const fillsPlane = (kind) => !!FILLS[kind];
/** The entry of the list that a print is ticked under. */
export const entryOf = (kind) => (kind === 'kagome' ? 'weave' : kind === 'commas' ? 'drops' : kind);
/** A frieze opens in none of these, though he may choose one: "freeze groups … only have one nice visualization … should default to the working one" (his note of Fri 4 Dec 2026, 09:13). */
export const poorOnFrieze = (kind) => (isStrands(kind) && !ON_POINTS[kind]) || isWoven(kind);
/** The prints that stand on the special points alone, a figure to each or a cell of the Triskele's, and so show a strip, a rosette and a plane alike. */
const ON_POINTS = { wheels: true, triskele: true };
export const standsOnPoints = (kind) => !!ON_POINTS[kind];
