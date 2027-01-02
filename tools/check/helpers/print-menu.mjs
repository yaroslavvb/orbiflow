// The expected menu is independent of the template and the larger set of prints a saved address can name.
// (Every line of the long list, in its order: a hold on its key, a right click or an arrow key opens it. A surface hides the
// lines it has no picture for: a rosette most of them, the Pants wherever there are no pairs of pants to show, the page's
// own opening surface among them, and the Checkerboard wherever a tile has a side that is no mirror.)
const menu = {
  jets: 'Jets', fields: 'Waves', chain: 'Voronoi', scrolls: 'Scrolls', clocks: 'Swirls',
  weave: 'Weave', pebbles: 'Pebbles', quotient: 'Quotient', wheels: 'Pinwheels', checker: 'Checker', triskele: 'Triskele', pants: 'Pants', draw: 'Draw',
};
export const MENU_IDS = Object.keys(menu);
export const MENU_LABELS = Object.values(menu);
/** The short list, which a press opens; the print in front is in it too, at its place, where it is another ("just jets, clocks, weave, and fan", his note of Tue 22 Dec 2026, 11:56, and 12:14: "rename the fan to Quotient"; and the Waves, Thu 31 Dec: "Yes, add it to the short list of layers as well"; and the Triskele, Sat 2 Jan 2027: "Add to short list"). */
export const SHORT_IDS = ['jets', 'fields', 'clocks', 'weave', 'quotient', 'triskele'];
export const shortIdsWith = (front) => MENU_IDS.filter((id) => SHORT_IDS.includes(id) || id === front);
/** The lines a surface shows: the Pants where it has pairs of pants to show (`pants`), the Checkerboard where its tile has mirrors for all its sides (`mirrors`), and all the others. */
export const menuIdsOn = (pants, mirrors = false) => MENU_IDS.filter((id) => (id !== 'pants' || pants) && (id !== 'checker' || mirrors));
export const menuLabelsOn = (pants, mirrors = false) => menuIdsOn(pants, mirrors).map((id) => menu[id]);
