// "Time + Color" lists the generators of a surface one after another, and an address says the colours and the times by their places in that list: so the list has to be one and the same in every browser. The walls that the generators are
// read off were known to five digits far out, and which of two was one with a third, how many there were and in which order hung on the last ones: until Tue 29 Dec 2026 `oooo` had 12 or 13 generators in Chrome, by its version, and 10 in the iPad's WebKit, and
// 73 of these 651 surfaces had another list in some engine or other (QUEUE.md, item 60). Now they are told exactly (src/tc-walls.js). Here the catalogue, and what has a cusp or a funnel; closed surfaces by names that one may type are in
// gens-lists-typed.test.js and gens-lists-typed-more.test.js, and what a Cut leaves in gens-after-cuts.test.js.
import test from 'node:test';
import { holdLists } from './_tc-lists.js';

test('every surface of the catalogue lists the generators that it did, in the same order, whatever the last digits of a browser\'s sines and roots are', () => holdLists('catalogue', [1, 77, 4099]));
test('and so do a hundred with a cusp or a funnel, by names that one may type', () => holdLists('ends', [2, 78, 4100]));
