// The prints Unfold bakes, byte for byte. Every surface Unfold opens bakes one print: a signed-distance texture of
// commas over a square of the paper (src/vendor/folding/hyperbolic/print.js): bakePrint for a hyperbolic tile, and
// bakeDiscs, which bakePrint calls, for the rest: a closed surface with handles (unfold-handle.js), an open surface,
// a rosette or a frieze (unfold-open.js), and the sphere (unfold-sph.js).
//
// Each digest below covers the texture's bytes, its square, its reach, the count of its discs, its commas and the
// order of the print's fields, for one surface of each the Unfold tests play (unfold-hyp, unfold-cusp,
// unfold-handle, unfold-open, unfold-sph). They were made at 85bd60c (Sun 13 Dec 2026), before the refactor put the
// two copies of the bake into one (the audit's row uv-07: his typed word of that day, 13:07, "refactor things without
// changing functionality"). A change that means to move texels moves them, and says so: the bucket grid's fault, for
// one (G = 48 does not divide the texture's size, so a texel at a bucket's edge is filed one bucket off).
// UNFOLD_PRINT_DIGESTS=1 prints the digests of the tree that runs.
//
// (The digests are of node's arithmetic too, Math.acosh, tanh, hypot and the like: node 26.6 and 26.13 gave the
// same ones.)
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { buildUnfoldHyp } from '../src/unfold-hyp.js';

// a hyperbolic tile (bakePrint): the cone points, the mirrors, the funnels and the cusps of unfold-hyp and unfold-cusp
// (non-GROWN entries updated after fallback Paisley placement was bounded inside each fundamental domain for n-1216-124234)
const HYP = {
  'h:2.3.7': '20a7cb6289998ca6', 'h:2.2.2.3': 'a198bb1caba824db', 'h:3.3.3.3': 'a0ceb81f3202831b',
  'h:2.2.2.2.2': '9aa4d8a0cf0bff65', 'h:2.2.2.2.2.2': 'f6573515ab4732db', 'h:4.3.3': '38a4478586a916ad',
  'h:2.3.13': 'c71d9e048dd4cc25', 'h:2.3.30': 'a8ab6132d1cd2014', 'h:*2.3.7': '7ac9b1da82602dbc',
  'h:*2.2.2.3': '4730e78394b08850', 'h:*3.3.3.3': '2657a94b8b8198f4', 'h:*2.2.2.2.2': '1864da577d7d1b56',
  'h:3*4': 'c6eb5020fcc78cde', 'h:4*3': 'f014bcad650bdb22', 'h:2.3*': 'a19cfb52e7a15016',
  'h:3.3.3*': '61e95b5a9a2f97f4', 'h:2*2.3': 'e6b5ed566f71750d', 'h:3.3*2.2': 'ac81fed1a215f4f9',
  'h:***': 'eb8d465f9866de74', 'h:*2.2*': '938995bbe05ec71b', 'h:*3*': 'b3145e6acdc43c83',
  'h:2**': '1c1afd88e30dda14', 'h:****': '0ab91c8c31cf039f', 'h:*2*2*2': '7ba087a8bfc13fd0',
  'h:fff': 'c4d64f7eb4e79fa5', 'h:2.3f': '9451307f97e8e76d', 'h:2.2.2f': '2ea9b1040e1b5f8b',
  'h:ffff': '3c757da3f6afcb03', 'h:2*f': 'fd651ede43261d1d', 'h:*|||': 'fb4cb17c1ca3e219',
  'h:2.3.i': '2849599ecf8467db', 'h:i.i.i': '591016f6e5afc90d', 'h:2.i.i': 'e04fa5d06bac46b9',
  'h:3.i.i': '519008512ad322c2', 'h:2.4.i': '42391f3ebd09e0b9', 'h:2.2.2.i': '7c90aaabefe3daf9',
  'h:*2.3.i': 'f511e1866df061db', 'h:*i.i.i': 'b623c4368a24ceec', 'h:2.2*i': 'cc44b0efd9898645',
  'h:3.3.3*i': 'cdbdbce7aa5982e1', 'h:3*i': 'bf8d507348f7b604', 'h:i*2': '41cc5f50840fc29a',
};
// a closed surface with handles (bakeDiscs): unfold-handle's
const HANDLE = {
  'h:o2': '3073fdb67dac4dc9', 'h:o3': '716ed6ad1c634a94', 'h:o3.3': 'a33300c83adb4c35',
  'h:o2.2.2.2': '526fc433898fcfae', 'h:oo': '247f94a44f5f8d57', 'h:oo3': '443a75196c8b9fc5',
  'h:ooo': '3f198f665553f654', 'h:oooo': '835b1a9ed3243d0c', 'h:ooooooo': 'af69beda56ae69e5',
};
// an open surface (bakeDiscs): unfold-open's rosettes and friezes
const OPEN = {
  'e:3.': 'a72bf84761dc939e', 'e:5.': 'a59a8ca68b40f67e', 'e:6.': 'ebd2bef4ab2f12b1', 'e:2.': '4a05b7be57021621',
  'e:4.': 'e445d4738abca173', 'e:7.': '1053068786da8764', 'e:8.': 'b2cf3e72e1cbaa54', 'e:*.': '159f26a854eb4894',
  'e:*3.': '93f902698cc7d74b', 'e:*5.': '98c9c7c161d4ed21', 'e:*6.': '14e799cdb65741d2', 'e:*2.': '6439649bb18daa41',
  'e:*4.': '7baa952f4d0311f9', 'e:*7.': 'a3cabbee28443b6c', 'e:*8.': '3b6cc5e79e51b57f', 'e:ii': 'b287e1091f9945d4',
  'e:ix': 'c2e86f5fcc4a91d5', 'e:i*': '124245a0a4cf476a', 'e:*ii': '81feeb027a0887d9', 'e:22i': 'f9987996deeb08c2',
  'e:2*i': '68a1c64db899ce81', 'e:*22i': 'f7e0b646f40bafad', 'e:9.': 'c4447c9571c8f4de', 'e:*9.': 'feb9cc3e62f22a7d',
  'e:12.': 'e25788a75940fd76', 'e:*12.': 'd86baf81c9a54ce8',
};
// the sphere (bakeDiscs): unfold-sph's pillows, kaleidoscopes, pouches and cross-caps
const SPHERE = {
  's:5.3.2': 'da4f28528d6ede0c', 's:4.3.2': 'ff245f3885af291d', 's:3.3.2': 'fb05e5ddf23ef01d',
  's:2.2.2': '9a053dcb98c872b6', 's:2.2.5': '619c02ee02658165', 's:2.2': '754073204962021c',
  's:3.3': 'ade25fe81dc22451', 's:7.7': '5b4896915f0cd400', 's:*5.3.2': '2cad864a95464ad9',
  's:*4.3.2': '27e021e839abad35', 's:*3.3.2': '138ca5f92b9f293a', 's:*2.2.2': '0bcbb2254737fd72',
  's:*2.2.6': 'dd1ff42799c4aad3', 's:*2.2': '8ab29ebbe7ca55e9', 's:*3.3': '033ad44c5ed777b1',
  's:*': 'db28fd3b5a89a0a4', 's:3*2': '0845c8b6585b395d', 's:2*2': 'a52ae48aaa604733', 's:2*3': '2653445205230109',
  's:2*': 'fa5cf6eb8bbe008a', 's:3*': '23d6474fc874373a', 's:5*': '591c32a42c360891', 's:x': '64a5afe2ae31e19b',
  's:2x': 'f5b3aab0f69cfcad', 's:3x': '2e8b0e643934dfc4', 's:5x': 'ace63a81dcff7591', 's:12x': '8e303dd49c0e62d3',
  's:60x': '125f22f6c35885f5',
};

/** The print's digest: its fields' order and numbers, then the texture's bytes. */
function digestOf(p) {
  const head = JSON.stringify({
    keys: Object.keys(p), mode: p.mode, size: p.tex.size, range: p.tex.range, box: p.box, discs: p.discs, kind: p.kind,
    A: Array.from(p.A), I: Array.from(p.I), O: Array.from(p.O), texKeys: Object.keys(p.tex),
    marks: typeof p.marks === 'number' ? p.marks : JSON.stringify(p.marks),
  });
  return crypto.createHash('sha256').update(head).update(p.tex.data).digest('hex').slice(0, 16);
}

const now = {};
const holds = (pinned, how) => {
  for (const [key, want] of Object.entries(pinned)) {
    const sc = buildUnfoldHyp(key);
    assert.ok(sc && sc.print, `${key}: a scene with a print`);
    assert.equal(sc.printU, sc.print, `${key}: one print for both sides`);
    assert.equal(sc.print.kind, 'shapes', `${key}: a shape print`);
    now[key] = digestOf(sc.print);
    assert.equal(now[key], want, `${key}: the print ${how} bakes is not 85bd60c's`);
  }
};

test('a hyperbolic tile\'s print (bakePrint) is 85bd60c\'s, texel for texel', () => holds(HYP, 'bakePrint'));
test('a handle\'s print (bakeDiscs) is 85bd60c\'s, texel for texel', () => holds(HANDLE, 'bakeDiscs'));
test('an open surface\'s print (bakeDiscs) is 85bd60c\'s, texel for texel', () => holds(OPEN, 'bakeDiscs'));
test('the sphere\'s print (bakeDiscs) is 85bd60c\'s, texel for texel', () => holds(SPHERE, 'bakeDiscs'));
test.after(() => { if (process.env.UNFOLD_PRINT_DIGESTS) console.log(JSON.stringify(now, null, 1)); });
