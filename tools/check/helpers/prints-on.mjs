import { makeModel, parseSignature } from '../../../src/model.js';
import { noPrintOn } from '../../../src/print-on.js';

/** Of `prints` (all that the page has, window.orbiflow.state().prints) those that the surface `sig` has something to show of, by the page's own rule. Any other is answered by the print that the surface opens in: the Pants on a tube, and since Fri 1 Jan 2027 the Checkerboard where a side is no mirror and the Triskele on a tube. (A print that the rule left out by mistake would not be looked at here, and nobody would miss it: what it says of a surface is held by test/print-kinds.test.js.) */
export const printsOn = (sig, prints) => { const m = makeModel(parseSignature(sig)); return prints.filter((print) => !noPrintOn(m, print)); };
