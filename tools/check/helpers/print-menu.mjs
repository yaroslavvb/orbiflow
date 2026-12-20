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
export const menuLabelsOn = (pants) => (pants ? MENU_LABELS : MENU_LABELS.filter((name) => name !== 'Pants'));
