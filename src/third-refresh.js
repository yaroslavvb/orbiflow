// third-refresh.js: Chrome on a Mac brings every picture to the screen three refreshes after its frame.
//
// Left to itself it takes two or three, and keeps to one of them for a visit. With two some pictures miss their refresh: 3.0
// lost a second on his M5 with the helper's square, .6 with three (28 Dec 2026, tools/frame-truth/README.md, "What the square
// does not help"). His word on it that evening: "yes, try". A filter that changes nothing, on the stage in the main slot,
// makes it three (page.css, [data-third]). It costs a refresh of delay under the hand, 17 ms at 60 Hz.
//
// It changes nothing where the picture under it covers all: so the stage has the pane's ground of its own there.
//
// `?opt=mac.third:0` leaves the choice to the browser again. Off a Mac nobody has measured it, and nothing is set.

import { defineFlag, flag, onFlagsChange } from './flags.js';
import { slowsWhenCovered as chromeOnMac } from './covered-clock.js';

defineFlag('mac.third', true, { desc: 'Chrome on a Mac shows each picture three refreshes after its frame, never two: fewer are lost, and the picture follows the hand 17 ms later' });

/** Marks the page (`root`) for the filter where the browser is Chrome on a Mac, now and whenever the switch is turned. */
export function installThirdRefresh(root, nav) {
  if (!root || !chromeOnMac(nav)) return;
  const mark = () => root.toggleAttribute('data-third', !!flag('mac.third'));
  mark();
  onFlagsChange(mark);
}
