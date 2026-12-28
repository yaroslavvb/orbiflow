// fluid-sheets.js — the pictures of the fluid's piece cut in squares, with a sheet of it in each: how "Time + Color" keeps a copy of the surface for each time where the copies do not fit side by side into one disc.
//
// With an offset in time the jets of the next copy of the surface blow so many parts of the period later. Its flow is another one, so the fluid needs a copy of the surface for each time (a colour needs none: tc-inks.js). They are kept
// side by side on one piece of the hyperbolic plane where the grid holds that (fluid-domain-kernel.js). Two copies of a surface with a handle reach out of any grid: his note of Sun 27 Dec 2026, 15:01, on oo, "The piece of the surface that two copies
// make is too large for the fluid. Maybe try to solve it. I want to be able to see what it looks like."
//
// So here the copies are not laid beside one another in the plane. Each lies on the very same places of the disc, the surface's own piece, and has a sheet to itself; the sheets stand in squares of one picture. A sheet is the surface as it is
// one step of time after the sheet before it, and a wall of the piece leads from a place on one sheet to a place on another: as many sheets on as the symmetry across the wall costs steps. Every surface that has a fluid has one so,
// as fine as without the offsets.
//
// No pass is run for each sheet, and most know nothing of them. The half sides of the piece's box (uDomHalf) are told as many times as large as there are squares in a row, so a texel is as long as it is where there are no sheets, and every measure
// that is taken by it stays as it is. Three things alone are told otherwise: where a texel stands in the disc and where a place of the disc stands in the picture (uvToZ and zToUv, fluid-shaders-common.js), what a wall does (crossInk, which counts the
// sheets along with the colours), and that nothing is read over the side of a square.

/** So many sheets a picture can have: a period is cut in twelve parts at the most. */
export const MOST_SHEETS = 16;

/** How many squares stand in a row of a picture with so many sheets, as in a column; and how many of its rows have any. (0 sheets: the piece's picture is one square) */
export const acrossOf = (sheets) => (sheets < 2 ? 1 : sheets < 5 ? 2 : sheets < 10 ? 3 : 4);
export const rowsOf = (sheets) => Math.max(1, Math.ceil(sheets / acrossOf(sheets)));

/** The place u, v of the square of the sheet `s`, 0 to 1 either way, as a place of the picture; and a place of the picture as [u, v, the sheet]. */
export function onSheet(sheets, s, u, v) {
  const n = acrossOf(sheets);
  return [(s % n + u) / n, (Math.floor(s / n) + v) / n];
}
export function offSheet(sheets, x, y) {
  const n = acrossOf(sheets), i = Math.max(0, Math.min(n - 1, Math.floor(x * n))), j = Math.max(0, Math.min(n - 1, Math.floor(y * n)));
  return [x * n - i, y * n - j, i + n * j];
}

/**
 * The same for the programs. A place `at` is one of a square, 0 to 1 either way, and `uv` one of the picture. inSquareOf: the place `to` of the picture as one of the square that `uv` lies in, or beyond it; heldOnSheet: the same held inside, `edge` of its
 * side from the border, as a place of the picture.
 * (Told more than once in one text, for each of the pieces that a program is put together from brings it along.)
 */
export const SHEETS_GLSL = `
#ifndef SHEETS
#define SHEETS
uniform int uSheets;                     // (how many there are; 0 where the piece has none)
int sheetsAcross() { return uSheets < 2 ? 1 : uSheets < 5 ? 2 : uSheets < 10 ? 3 : 4; }
vec2 squareAt(vec2 uv) { float n = float(sheetsAcross()); return clamp(floor(uv * n), 0.0, n - 1.0); }
int sheetAt(vec2 uv) { vec2 sq = squareAt(uv); return int(sq.x) + sheetsAcross() * int(sq.y); }
vec2 onSheet(vec2 at, int s) { int n = sheetsAcross(); return uSheets == 0 ? at : (vec2(float(s % n), float(s / n)) + at) / float(n); }
vec2 offSheet(vec2 uv) { return uv * float(sheetsAcross()) - squareAt(uv); }
vec2 inSquareOf(vec2 uv, vec2 to) { return to * float(sheetsAcross()) - squareAt(uv); }
vec2 heldOnSheet(vec2 uv, vec2 to, float edge) { return (squareAt(uv) + clamp(inSquareOf(uv, to), edge, 1.0 - edge)) / float(sheetsAcross()); }
#endif
`;

/**
 * The splats of a step are packed sheet by sheet, for a texel asks those of its own sheet alone: which of a block's copies are on the sheet `s`, the first of them and the first that is not. With as many copies more as there are sheets, every texel asked
 * every one of them.
 */
export const SHEET_RANGE_GLSL = `
uniform int uSheetFrom[${MOST_SHEETS + 1}];
ivec2 ofSheet(int s, int count) { return uSheets == 0 ? ivec2(0, count) : ivec2(uSheetFrom[s], uSheetFrom[s + 1]); }
`;
/** What it is told, `from`, while a block is packed: it is begun on the sheet `s`, and that sheet's copies end at the number `count`. */
export function sheetRange() {
  const from = new Int32Array(MOST_SHEETS + 1);
  return { from, begin(s) { from.fill(0, 0, s + 1); }, end(s, count) { from.fill(count, s + 1); } };
}
