// page-of.js — the page's records (src/page-state.js) for a test that builds a part with getters and setters of its
// own. The part reads page.view.m and writes page.pane.dirty2; here each field is read and written through the key the
// test's bag has for it (getModel, isDecomposing, setDirty2), so a test says each piece of its state once.
import { PAGE } from '../../src/page-state.js';

const NAMED = { m: 'Model', L: 'Layout' };
const nameOf = (field) => NAMED[field] || field[0].toUpperCase() + field.slice(1);

/** The records over `bag`'s keys, asked as they are used. A field the bag has no key for throws, by its name. */
export function pageOf(bag) {
  const page = {};
  for (const [field, { rec }] of Object.entries(PAGE)) {
    const ask = (heads) => {
      const key = heads.map((head) => head + nameOf(field)).find((k) => typeof bag[k] === 'function');
      if (!key) throw new Error(`the test hands no ${heads[0]}${nameOf(field)}, for page.${rec}.${field}`);
      return bag[key];
    };
    page[rec] ||= {};
    Object.defineProperty(page[rec], field, { enumerable: true, get: () => ask(['get', 'is'])(), set: (v) => { ask(['set'])(v); } });
  }
  return page;
}

/** A part's bag, with the page made over it. */
export const withPage = (bag) => Object.assign(bag, { page: pageOf(bag) });
