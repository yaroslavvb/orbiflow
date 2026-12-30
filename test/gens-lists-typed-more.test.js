// The generators of closed surfaces by names that one may type, two hundred more: one list in every browser. (gens-lists.test.js says why)
import test from 'node:test';
import { holdLists } from './_tc-lists.js';

test('two hundred more closed surfaces by typed names list the generators that they did, in the same order, whatever the last digits of a browser\'s sines and roots are', () => holdLists('closed', [4, 80, 4102], 200, 400));
