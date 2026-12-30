// The generators of closed surfaces by names that one may type, the first two hundred: one list in every browser. (gens-lists.test.js says why; the other two hundred are in gens-lists-typed-more.test.js)
import test from 'node:test';
import { holdLists } from './_tc-lists.js';

test('two hundred closed surfaces by typed names list the generators that they did, in the same order, whatever the last digits of a browser\'s sines and roots are', () => holdLists('closed', [3, 79, 4101], 0, 200));
