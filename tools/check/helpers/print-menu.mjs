// The expected menu is independent of the template and the larger set of prints a saved address can name.
// (Every line of the list, in its order. A surface hides the lines it has no picture for: a rosette most of them,
// and the Pants wherever there are no pairs of pants to show, the page's own opening surface among them.)
const menu = {
  jets: 'Jets', chain: 'Voronoi', scrolls: 'Scrolls', clocks: 'Clocks',
  weave: 'Weave', pebbles: 'Pebbles', quotient: 'Quotient', pants: 'Pants', draw: 'Draw',
};
export const MENU_IDS = Object.keys(menu);
export const MENU_LABELS = Object.values(menu);
/** The lines a surface shows: all of them where it has pairs of pants to show (`pants`), and all but the Pants where it has none. */
export const menuIdsOn = (pants) => (pants ? MENU_IDS : MENU_IDS.filter((id) => id !== 'pants'));
/**
 * The Quotient's line is named for what the layer is on the surface (src/subtiling.js, subtilingName; his pick of
 * Sun 20 Dec 2026: "The fan stays for the rest, under its own name"): "Quotient" where the surface is made of whole
 * copies of a bigger group's piece (a rigid surface such as 237, 23∞ or the page's opening ∗642; every flat and
 * round one; a tube), and "Fan" on every other hyperbolic surface, 3333, 2345 and 33333 among them.
 * fanned(names): the list's names as such a surface has them.
 */
export const fanned = (names) => names.map((name) => (name === 'Quotient' ? 'Fan' : name));
export const menuLabelsOn = (pants, fan = false) => { const names = pants ? MENU_LABELS : MENU_LABELS.filter((name) => name !== 'Pants'); return fan ? fanned(names) : names; };
