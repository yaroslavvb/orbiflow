// realm.mjs — a realm for the page's script, or for a worker's: the language's own globals, afresh, and the names it is
// given, nothing of Node's. Its Date tells the page's clock (clock.mjs) and its Math.random draws the same numbers every run:
// left as Node gives them, both would read this machine.
import vm from 'node:vm';
import { world } from './world.mjs';

export const EPOCH = 1797800000000;  // the day it is, to the page, when its clock stands at 0: 20 Dec 2026
/** A Date that tells the page's time, in the realm that asks (one of its own, so that `instanceof` holds). */
const DATE = `(now) => {
  const Real = Date;
  globalThis.Date = class Date extends Real {
    constructor(...a) { if (a.length) super(...a); else super(now()); }
    static now() { return now(); }
  };
  delete globalThis.Temporal;
}`;

/** Numbers that look drawn, the same for every run (mulberry32). */
export function seeded(seed = 0x9e3779b9) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A realm with these names in it; `drawn` gives its random numbers. */
export function newRealm(names, drawn = seeded()) {
  const realm = vm.createContext(vm.constants.DONT_CONTEXTIFY);
  const kept = { writable: true, configurable: true, enumerable: true };
  for (const [name, value] of Object.entries(names)) Object.defineProperty(realm, name, { value, ...kept });
  vm.runInContext(DATE, realm)(() => EPOCH + Math.floor(world.now));
  realm.Math.random = drawn;
  return realm;
}
