// jets-list.mjs — orbifold signatures for Jets sweeps (famous list union the 20 preset chips).
import { FAMOUS } from '../src/famous-data.js';

/** The twenty preset chips. */
export const CHIPS = ['3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23∞', '∞∞∞∞', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f'];

/** A signature as an address spells it: i for ∞, * for ∗, x for ×. */
export const ascii = (sig) => sig.replace(/∞/g, 'i').replace(/∗/g, '*').replace(/×/g, 'x');

/** What is in no list and a link still opens (∗238c left the catalogue on Mon 28 Dec 2026): what a build makes ahead for each surface it makes for these too. */
export const BY_LINK = ['*238c'];

/** Chips and famous orbifolds, deduplicated in ASCII URL form. */
export const precoded = () => [...new Set([...CHIPS, ...FAMOUS.entries.map((e) => e.ascii)].map(ascii))];
