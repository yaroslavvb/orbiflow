// page-of.js — the page's records (src/page-state.js) for a test that builds a part with getters and setters of its
// own. The part reads page.view.m and writes page.pane.dirty2; here a field is read and written through the key the
// test's bag has for it (getModel, isDecomposing, setDirty2), and one the bag has no key for starts as its row does.
import { PAGE } from '../../src/page-state.js';

const NAMED = { m: 'Model', L: 'Layout' };
const nameOf = (field) => NAMED[field] || field[0].toUpperCase() + field.slice(1);

/** The records over `bag`'s keys, each asked as its field is used. A field the bag only gives cannot be written. */
export function pageOf(bag) {
  const page = {};
  for (const [field, { rec, init }] of Object.entries(PAGE)) {
    const name = nameOf(field), given = () => bag['get' + name] || bag['is' + name], taken = () => bag['set' + name];
    let own = Array.isArray(init) ? init.slice() : init;
    page[rec] ||= {};
    Object.defineProperty(page[rec], field, {
      enumerable: true,
      get: () => (given() ? given()() : own),
      set: (v) => {
        if (taken()) taken()(v);
        else if (given()) throw new Error(`the test gives page.${rec}.${field} and hands no set${name}`);
        else own = v;
      },
    });
  }
  return page;
}

/** A part's bag, with the page made over it. */
export const withPage = (bag) => Object.assign(bag, { page: pageOf(bag) });
