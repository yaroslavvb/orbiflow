// The expected menu is independent of the template and the larger set of prints a saved address can name.
// (Every line of the long list, in its order: a hold on its key, a right click or an arrow key opens it. A surface hides the
// lines it has no picture for: a rosette most of them, and the Pants wherever there are no pairs of pants to show, the page's
// own opening surface among them.)
const menu = {
  jets: 'Jets', fields: 'Waves', chain: 'Voronoi', scrolls: 'Scrolls', clocks: 'Swirls',
  weave: 'Weave', pebbles: 'Pebbles', quotient: 'Quotient', wheels: 'Pinwheels', pants: 'Pants', draw: 'Draw',
};
export const MENU_IDS = Object.keys(menu);
export const MENU_LABELS = Object.values(menu);
/** The short list, which a press opens; the print in front is in it too, at its place, where it is another ("just jets, clocks, weave, and fan", his note of Tue 22 Dec 2026, 11:56, and 12:14: "rename the fan to Quotient"; and the Waves, Thu 31 Dec: "Yes, add it to the short list of layers as well"). */
export const SHORT_IDS = ['jets', 'fields', 'clocks', 'weave', 'quotient'];
export const shortIdsWith = (front) => MENU_IDS.filter((id) => SHORT_IDS.includes(id) || id === front);
/** The lines a surface shows: all of them where it has pairs of pants to show (`pants`), and all but the Pants where it has none. */
export const menuIdsOn = (pants) => (pants ? MENU_IDS : MENU_IDS.filter((id) => id !== 'pants'));
export const menuLabelsOn = (pants) => menuIdsOn(pants).map((id) => menu[id]);
