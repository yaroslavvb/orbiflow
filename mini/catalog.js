// The surfaces of the catalog, sorted as in the full app. Each symbol is read like one
// that somebody types.
//
// A bag holds a kind of surface. It has a hue and a sign, and a few of its symbols stand
// on its outside, with a digit each for how far their family turns that hue. Inside are
// trays, a sign and a name for each, and a line or two of symbols, where those with
// mirrors come first. A dash leaves a place free.
const bag = (name, hue, sign, few, families, trays) => ({ name, hue, sign, few, families, trays });
export const bags = [
  bag('Spherical', 212, 'globe', '*532 532 *432 432 2*2 *222 222 *225', '00001111', [
    { sign: 'icosahedron', name: 'The icosahedron and the dodecahedron', lines: '*532/532' },
    { sign: 'cube', name: 'The cube and the octahedron', lines: '*432/432' },
    { sign: 'tetrahedron', name: 'The tetrahedron', lines: '*332 3*2/332' },
    { sign: 'prism', name: 'Prisms', lines: '*222 *223 *226/222 223 226' },
    { sign: 'antiprism', name: 'Antiprisms and rotoreflections', lines: '2*2 2*3/2x 3x' },
    { sign: 'pentagon', name: 'The pentagonal prism', lines: '*225/225' },
    { sign: 'ball', name: 'One axis or none', lines: '* 2* *22 *33/x 1 22 33' },
  ]),
  bag('Rosettes', 338, 'rose', '. 3. 5. 6. *. *3. *5. *6.', '00001111', [
    { sign: 'comma', name: 'No turn', lines: '*./.' },
    { sign: 'half', name: 'A half turn', lines: '*2./2.' },
    { sign: 'third', name: 'A third of a turn', lines: '*3./3.' },
    { sign: 'quarter', name: 'A quarter turn', lines: '*4./4.' },
    { sign: 'fifth', name: 'A fifth of a turn', lines: '*5./5.' },
    { sign: 'sixth', name: 'A sixth of a turn', lines: '*6./6.' },
    { sign: 'seventh', name: 'A seventh of a turn', lines: '*7./7.' },
    { sign: 'eighth', name: 'An eighth of a turn', lines: '*8./8.' },
  ]),
  bag('Friezes', 258, 'strip', 'ii ix i* *ii 22i 2*i - *22i', '00001111', [
    { sign: 'comma', name: 'No turn', lines: '*ii i*/ii ix' },
    { sign: 'half', name: 'A half turn', lines: '*22i 2*i/22i' },
  ]),
  bag('Wallpaper', 140, 'bricks', 'o *442 632 442 4*2 3*3 *x 22x', '30112233', [
    { sign: 'sixth', name: 'A sixth of a turn', lines: '*632/632' },
    { sign: 'quarter', name: 'A quarter turn', lines: '*442 4*2/442' },
    { sign: 'third', name: 'A third of a turn', lines: '*333 3*3/333' },
    { sign: 'half', name: 'A half turn', lines: '*2222 2*22 22*/2222 22x' },
    { sign: 'comma', name: 'No turn', lines: '** *x/o xx' },
  ]),
  bag('Hyperbolic triangles', 22, 'triangle', '*237 237 *238 238 *642 2*32 3*4 433', '00001111', [
    { sign: 'hexagons', name: 'Hexagons, four at a corner', lines: '*642 4*3 2*32 *3333/642' },
    { sign: 'heptagons', name: 'Heptagons, three at a corner', lines: '*237/237' },
    { sign: 'octagons', name: 'Octagons, three at a corner', lines: '*238 *248 *288/238 248 288' },
    { sign: 'thirty', name: 'Polygons of 30 sides, three at a corner', lines: '2.3.30' },
    { sign: 'pentagons', name: 'A fifth of a turn', lines: '*245 *335 *552/245 335 552' },
    { sign: 'squares', name: 'A third of a turn, with a quarter or a seventh', lines: '*433 3*4/433 337' },
  ]),
  bag('Cusped', 312, 'modular', '23i *23i iii *iii 24i 25i 26i 222i', '00001111', [
    { sign: 'modular', name: 'Two turns and a cusp', lines: '*23i - - -/23i 24i 25i 26i' },
    { sign: 'ideal', name: 'Cusps and mirrors', lines: '*iii -/iii iiii' },
    { sign: 'triangle', name: 'Modular subgroups with cone points', lines: '33i 2ii 3ii' },
    { sign: 'pillow', name: 'Pillows with cusps', lines: '22*i 333*i/222i 22ii' },
    { sign: 'horn', name: 'A handle with cusps', lines: 'o*i - -/oi oii oiii' },
  ]),
  bag('Funnels', 44, 'flare', 'fff *** iff iif of 22f 23f 222f', '00001111', [
    { sign: 'flare', name: 'Funnels and mirrors', lines: '*** *_*_* -/ff fff ffff' },
    { sign: 'spike', name: 'Funnels and cusps', lines: 'iff iif' },
    { sign: 'cap', name: 'Cone points and a funnel', lines: '2f* - -/22f 23f 222f' },
    { sign: 'stand', name: 'Handles and a funnel', lines: 'of off oof' },
  ]),
  bag('Surfaces', 182, 'torus', 'oo ooo oooo 2223 3333 22222 23x xxx', '00011122', [
    { sign: 'handles', name: 'Handles and nothing else', lines: 'oo ooo oooo ooooooo' },
    { sign: 'pillow', name: 'Four cones of order 3 on a sphere', lines: '3333' },
    { sign: 'star', name: 'Quadrilaterals and pillows', lines: '*2223 *2225 *2233/2223 2225 2233' },
    { sign: 'hexagon', name: 'Five or six corners', lines: '*22222 *222222/22222 222222' },
    { sign: 'horned', name: 'A handle with mirrors or cone points', lines: 'o** - -/o2 o22 o33' },
    { sign: 'crosscap', name: 'Mirrors and crosscaps', lines: '*22* 23*/23x xxx' },
  ]),
];
export const symbolsOf = ({ trays }) => trays.flatMap(({ lines }) => lines.match(/[^ /-]+/g));
export const catalog = bags.flatMap(symbolsOf);

// The famous ones stand behind three tabs, in trays without a sign.
const plain = ({ name, lines }) => ({ name, lines });
const [spherical, , , wallpaper] = bags;
const classics = { name: 'Brick, tennis ball, pillow and projective plane', lines: '*222 2*2/222 x' };
export const tabs = [
  { ...wallpaper, trays: wallpaper.trays.map(plain) },
  { ...spherical, trays: [...spherical.trays.slice(0, 3).map(plain), classics] },
  {
    name: 'Hyperbolic',
    hue: 22,
    sign: 'triangle',
    trays: [
      { hue: 22, name: 'Escher’s Circle Limits', lines: '2*32 3*4 *433 4*3/- - 433 *3333' },
      { hue: 40, name: 'Regular tilings', lines: '*642 *552 *288/642 552 288' },
      { hue: 58, name: 'The triangles of Hurwitz, Bolza and Bring', lines: '*237 *238 *245/237 238 245' },
      { hue: 312, name: 'The modular surface and the ideal triangle', lines: '*23i *iii/23i iii' },
      { hue: 182, name: 'Closed surfaces, a punctured torus and a pillow', lines: 'oo ooo/oi 3333' },
    ],
  },
];
