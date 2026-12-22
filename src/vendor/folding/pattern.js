// pattern.js — the print of the Unfold: a two-tone pattern of the plane that every element of the group leaves as it is,
// so it is a pattern OF THE ORBIFOLD. The plane shows it everywhere, the tile carries its share, and folded up it closes
// without a break across every seam. Pure (no DOM, no WebGL): the renderer's fragment shader evaluates it per pixel from
// printUniforms.
//
// Why (13 Nov 2026, the owner: "use the Checkerboard choice … I want more of the surface to be covered with pattern,
// for instance in *x, most of the surface is empty, so it's not obvious how the unfolding is happening. Maybe add a
// selector at the top which allows me to pick different patterns"): one comma leaves most of a shape bare; a print covers
// all of it, shows which side of the paper is up (front teal, back sand) and how the sheet bends.
//
// What is left of The Folding's prints (Sun 13 Dec 2026): Paisley, the SHAPE print (src/shapes.js) of the motif of
// src/patterns/paisley.js, the one print src/unfold.js asks for. The checkerboard and the rings, the registry of shape
// patterns, the selector's list and fillPrint (the plane view's canvas fill) were never reached from the page and are
// gone; render3d.js's modes 1 and 2 (the checkerboard's and the rings' formulas in its shader) went with them on Mon 14
// Dec 2026 (the take-out lane hands).
//
//   DEFAULT_PATTERN          'paisley': the five judges of the round all asked for a new default, and Paisley had their
//                            best mean score (notes/patterns-round.md)
//   printFor(group, key)     the print of a group for the key DEFAULT_PATTERN, the same object every time; null for any
//                            other key, and for a group whose default tile has no row in Paisley's table (console.warn
//                            says so)
//   printUniforms(print)     what the renderer's shader needs (render3d.js setStyle({ print }))

import { makeShapePrint, bakeShapes } from './shapes.js';
import { find } from './patterns/paisley.js';

export const DEFAULT_PATTERN = 'paisley';

const prints = new WeakMap();
/** The print `key` of a group: Paisley, or null (see the top of the file). */
export function printFor(group, key) {
  if (key !== DEFAULT_PATTERN) return null;
  if (!prints.has(group)) {
    const motif = find(group);
    if (!motif) console.warn(`pattern.js: the pattern '${key}' has no print for the group ${group.id}: paisley: the default tile of the group ${group.id} is not in the table. The comma is shown instead, on the sheet.`);
    prints.set(group, motif && makeShapePrint(group, { key, shapes: motif.shapes }));
  }
  return prints.get(group);
}

/**
 * What the renderer's fragment shader needs (render3d.js): { mode: 0 | 3, A: Float32Array(4), I: Float32Array(4),
 * O: Float32Array(3) }. mode 0: no print. mode 3 (a shape print): tex = the print's distance texture
 * (src/shapes.js bakeShapes: baked at the first call, the SAME object after that, so the renderer uploads it once),
 * A = the texture's cell (e1, e2), I = the rows of [e1 e2]^-1, O = (origin, range).
 */
export function printUniforms(print) {
  const A = new Float32Array(4), I = new Float32Array(4), O = new Float32Array(3);
  if (!print) return { mode: 0, A, I, O };
  const tex = bakeShapes(print), { origin, e1, e2 } = tex, d = e1[0] * e2[1] - e1[1] * e2[0];
  A.set([...e1, ...e2]);
  I.set([e2[1] / d, -e2[0] / d, -e1[1] / d, e1[0] / d]);
  O.set([...origin, tex.range]);
  return { mode: 3, A, I, O, tex };
}
