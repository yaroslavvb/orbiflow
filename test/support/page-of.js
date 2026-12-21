// page-of.js — the page's records (src/page-state.js) for a test that builds a part with getters and setters of its
// own. The part reads page.view.m and writes page.pane.dirty2; here a field is read and written through the key the
// test's bag has for it (getModel, isDecomposing, setDirty2), and one the bag has no key for starts as it does there.
import { createPageState } from '../../src/page-state.js';

const NAMED = { m: 'Model', L: 'Layout' };
const nameOf = (field) => NAMED[field] || field[0].toUpperCase() + field.slice(1);

/** The records over `bag`'s keys, each asked as its field is used. A field the bag only gives cannot be written. */
export function pageOf(bag) {
  const page = {};
  for (const [rec, fields] of Object.entries(createPageState())) {
    if (rec === 'print') { Object.defineProperty(page, rec, { enumerable: true, get: () => (bag.getPrint ? bag.getPrint() : fields) }); continue; }   // (handed whole)
    page[rec] = {};
    for (const field of Object.keys(fields)) {
      const name = nameOf(field), given = () => bag['get' + name] || bag['is' + name], taken = () => bag['set' + name];
      Object.defineProperty(page[rec], field, {
        enumerable: true,
        get: () => (given() ? given()() : fields[field]),
        set: (v) => {
          if (taken()) taken()(v);
          else if (given()) throw new Error(`the test gives page.${rec}.${field} and hands no set${name}`);
          else fields[field] = v;
        },
      });
    }
  }
  return page;
}

/** A part's bag, with the page made over it. */
export const withPage = (bag) => Object.assign(bag, { page: pageOf(bag) });
