// world.mjs — what the parts of the stand-in browser share: the page's realm, its document, its screen and its time.
//
// The page runs in a realm of its own (vm.createContext): it has the language's own globals, afresh for every visit, and
// of a browser only what window.mjs puts there. Node's globals are not in it: a name the stand-in lacks is a name this
// browser lacks, and what the page sends goes to network.mjs or nowhere. (It is a guest's room, not a cell: made for our
// own page, not for a script that looks for a way out.)
//
// A name that ends in _ is the stand-in's own, never a browser's: what it keeps on an object that the page holds.

export const world = {
  window: null,         // the page's global object: its Array, its Error, its Math, and every name of the browser's
  document: null,
  now: 0,               // the page's clock in milliseconds (clock.mjs moves it; nothing else does)
  version: 0,           // goes up at every change of the tree, a class or a style: what is worked out from them is
                        // worked out once for each value of it
  screen: { width: 1470, height: 760, dpr: 2, touch: false, dark: true, still: false, beats: 1 },     // still: he asks for little
                        // motion; beats: how often it is drawn in a 60th of a second
  card: { renderer: '', vendor: '', compilesBeside: false, timesItself: false, holdsFacts: false },            // (card.mjs)
  isAnswered: false,    // what the page fetches is taken, by an answer made up here (network.mjs)
  beside: null,         // (address) => the bytes of a file that stands beside the page, or null (network.mjs)
};

/** A new visit: no page yet. */
export function emptyWorld({ screen, card, isAnswered = false, beside = null }) {
  world.window = world.document = null;
  world.now = 1000;
  world.version++;
  Object.assign(world.screen, screen);
  Object.assign(world.card, card);
  world.isAnswered = isAnswered;
  world.beside = beside;
}
