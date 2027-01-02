// print-on.js — the prints and a surface: which of them it has, and which it opens in. What a print's name alone says is
// print-kinds.js.

import { hasPants } from './pants-cuts.js';
import { isChecked } from './checkerboard.js';
import { isFrieze, isRosette } from './euclid-chart.js';
import { rosetteStreams } from './euclid-rosette.js';
import { hasTriskele } from './triskele.js';
import { FIGURE_PRINT, FN_PRINT, figured, isFlow, poorOnFrieze, standsOnPoints } from './print-kinds.js';

/** Does the fluid have a piece of a rosette to run on? One of more than twelve symmetries has none. */
export const rosetteFlows = (model) => isRosette(model) && rosetteStreams(model.st.rosette);
/** The print a surface opens in when nothing else is asked. */
export const defaultPrintOf = (model) => (isRosette(model) ? (rosetteFlows(model) ? 'jets' : FIGURE_PRINT) : isFrieze(model) ? FIGURE_PRINT : 'chain');
/** The prints that a surface has nothing to show of. The list leaves them out. */
export function noPrintOn(model, kind) {
  if (kind === 'pants' && !hasPants(model)) return true;
  if (kind === 'checker' && !isChecked(model)) return true;
  if (kind === 'triskele' && !hasTriskele(model)) return true;
  if (!isRosette(model) || figured(kind) || standsOnPoints(kind) || kind === 'scrolls' || kind === 'draw') return false;
  // (what moves on a rosette needs the fluid's piece, and so do the Clocks, a scroll in each of its wedges: tc-kernel.js, tcGroup)
  return !((isFlow(kind) || kind === 'clocks') && rosetteFlows(model));
}
/** Can the Pebbles stand in on it while a cut is made or slid (print-kinds.js, FN_PRINT)? */
export const canUseFnPrint = (model) => !!model && model.kind !== 'B' && !noPrintOn(model, FN_PRINT) && !(isFrieze(model) && poorOnFrieze(FN_PRINT));
