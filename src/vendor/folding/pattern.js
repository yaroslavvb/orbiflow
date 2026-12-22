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
//   printFor(group, key)     the print of a group for the key of a built-in pattern (its key or its label, in any case),
//                            or null for any other key and for a shape pattern whose find threw, gave a motif that cannot
//                            be used, or one that breaks the rules of a shape print (src/shapes.js printable: it would be
//                            drawn wrong) — console.warn says so once, naming the problem. The same object every time.
//   printUniforms(print)     what the renderer's shader needs (render3d.js setStyle({ print }))
//
// A Print: the Print of src/shapes.js (key, kind 'shapes', tone, winding, margin, polys, cell, …; its name is the
// pattern's key).

import { makeShapePrint, bakeShapes, printable } from './shapes.js';
import { SHAPE_PATTERNS } from './patterns/index.js';

/** The shape patterns built in (src/patterns/), by key: { meta, find }. */
const BUILT_IN = new Map(SHAPE_PATTERNS.map((p) => [p.meta.key, p]));
export const DEFAULT_PATTERN = 'paisley';

/** The key of a built-in pattern from its key or its label in any case ('Paisley', ' PAISLEY '); null if none. */
function resolvePattern(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase();
  if (!s) return null;
  for (const { meta: p } of SHAPE_PATTERNS) if (p.key === s || p.label.toLowerCase() === s) return p.key;
  return null;
}

const warned = new Set();
/**
 * The print of a shape pattern (one of src/patterns/): the orbit of the motif its find gives; null (and one warning)
 * when there is none — find threw, the motif cannot be read, or it breaks the rules (src/shapes.js printable; a design
 * that is not finished: its copies cross or lie in each other, a polygon touches itself, ... — shown, it would have
 * hairlines in 3D).
 */
function findShapes(group, key) {
  const r = BUILT_IN.get(key);
  if (!r) return null;
  try {
    const res = r.find(group);
    if (!res || res.shapes == null) throw new Error('find(group) gave no { shapes }');
    const print = makeShapePrint(group, { key, name: key, shapes: res.shapes, info: res.info });
    const v = printable(print);
    if (!v.ok) throw new Error(`the motif breaks the rules of a shape print: ${v.problems.slice(0, 2).join('; ')}${v.problems.length > 2 ? ` (and ${v.problems.length - 2} more)` : ''}`);
    return print;
  } catch (e) {
    const why = String((e && e.message) || e).split('\n')[0];
    const msg = `pattern.js: the pattern '${key}' has no print for the group ${group.id != null ? group.id : '(no id)'}: ${why}. The comma is shown instead, on the sheet.`;
    if (!warned.has(msg)) { warned.add(msg); if (typeof console !== 'undefined' && console.warn) console.warn(msg); }
    return null;
  }
}

const cache = new WeakMap();
/**
 * The print `key` of a group (Paisley: src/patterns/); null for any other key and for a shape pattern whose find threw,
 * gave a motif that cannot be used (makeShapePrint throws: no polygon, a point that is no number) or one that breaks
 * the rules of a shape print (src/shapes.js printable: validateShapes with the gap the 3D texture holds; GAP_MIN, the
 * wider gap of a finished design, is the kit's) — console.warn says so, once. Cached per group: the same object every
 * time. The first ask runs find, makeShapePrint and printable (Paisley draws a table since 15 Nov).
 */
export function printFor(group, key) {
  const k = resolvePattern(key);
  if (!group || !k) return null;
  let m = cache.get(group);
  if (!m) { m = new Map(); cache.set(group, m); }
  if (!m.has(k)) m.set(k, findShapes(group, k) || null);
  return m.get(k);
}

/**
 * What the renderer's fragment shader needs (render3d.js): { mode: 0 | 3, L: Float32Array(9), A: Float32Array(4),
 * I: Float32Array(4), O: Float32Array(3) }. mode 0: no print. mode 3 (a shape print): tex = the print's distance texture
 * (src/shapes.js bakeShapes: baked at the first call, the SAME object after that, so the renderer uploads it once),
 * A = the texture's cell (e1, e2), I = the rows of [e1 e2]^-1, O = (origin, range); L is unused (zeros).
 */
export function printUniforms(print) {
  const L = new Float32Array(9), A = new Float32Array(4), I = new Float32Array(4), O = new Float32Array(3);
  if (!print) return { mode: 0, L, A, I, O };
  const tex = bakeShapes(print), e1 = tex.e1, e2 = tex.e2, d = e1[0] * e2[1] - e1[1] * e2[0];
  A.set([e1[0], e1[1], e2[0], e2[1]]);
  I.set([e2[1] / d, -e2[0] / d, -e1[1] / d, e1[0] / d]);
  O.set([tex.origin[0], tex.origin[1], tex.range]);
  return { mode: 3, L, A, I, O, tex };
}
