// drawing-lines.js: how thick the lines on a drawing of a surface are, and in which colours, on the stage (gl3-model.js, gl3-mesh.js) and in its small picture (surface-thumb.js). th: the stage's inks.

/** The rail along a mirror. */
export const RAIL = 0.028;
/** The line where a drawing passes through itself, and the bead at its end. */
export const SEAM = 0.021, SEAM_BEAD = 0.034;
/** The cord where a wide end is cut off that runs on for ever, in the page's ink, let down a little by the sheet's own. */
export const CORD = 0.019;
export const cordCol = (th) => { const ink = th.ink || [0.13, 0.13, 0.16], front = th.front || [0.5, 0.79, 0.75]; return ink.map((v, i) => 0.78 * v + 0.22 * front[i]); };
/** A line that lies on the sheet (the heptagons of Klein's surface): the sheet's own colour, deep, as if it were cut in. */
export const LINE = 0.0125;
export const lineCol = (th) => (th.front || [0.5, 0.79, 0.75]).map((v) => 0.36 * v);
