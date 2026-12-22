// Public menu order. Symbols are the data. Every item takes the same
// parser and geometry path as a signature typed in the search field.
export const catalog = `
*642 3333 *2223 *2222 *22222 *238 23i *23i 2222 oo *222 632 2*2 344 *732 442 o **
*532 532 *432 432 *332 3*2 332 222 *225 * x 1 *33 *22 22 2*3 *223 223 *226 226
225 2x 3x 2* 33 *632 *442 *333 333 4*2 3*3 2*22 22* *x 22x xx *237 237 238
*245 245 2.3.30 *248 248 337 2*32 3*4 433 4*3 *3333 *552 *288 642 *433 *335 335
552 288 iii *iii 2ii 3ii oi iiii 33i 22ii oii oiii 24i 25i 26i 222i 22*i o*i 333*i
fff *** iff iif ff of 22f 23f 222f ffff oof 2f* *_*_* off ooo oooo ooooooo o2
o33 o22 2223 22222 222222 *222222 2225 *2225 2233 *2233 23x xxx *22* 23* o**
`
  .trim()
  .split(/\s+/);

// The famous ones, as in the short book of the full viewer. A group has a hue, a
// name and two lines of symbols, with a dash where a place stays free.
export const famous = {
  E: [
    [140, 'A sixth of a turn', '*632/632'],
    [150, 'A quarter turn', '*442 4*2/442'],
    [161, 'A third of a turn', '*333 3*3/333'],
    [171, 'A half turn', '*2222 2*22 22*/2222 22x'],
    [182, 'No turn', '** *x/o xx'],
  ],
  S: [
    [212, 'Icosahedron and dodecahedron', '*532/532'],
    [226, 'Cube and octahedron', '*432/432'],
    [240, 'Tetrahedron', '*332 3*2/332'],
    [254, 'A brick, a tennis ball, a pillow and the projective plane', '*222 2*2/222 x'],
  ],
  H: [
    [22, 'Escher’s Circle Limits', '2*32 3*4 *433 4*3/- - 433 *3333'],
    [40, 'Regular tilings', '*642 *552 *288/642 552 288'],
    [312, 'The modular surface and the ideal triangle', '*23i *iii/23i iii'],
    [58, 'The triangles of Hurwitz, Bolza and Bring', '*237 *238 *245/237 238 245'],
    [182, 'Closed surfaces, a punctured torus and a pillow', 'oo ooo/oi 3333'],
  ],
};
