// The six views that the visual meter checks were made on (tools/meter-canaries.mjs): his of 13 Dec 2026 and two controls. Every view of the page is
// read by tools/meter-net.mjs, over the list of the net of sharp layers; the grid that stood here had no Surface at rest and was never run whole.
// The caller chooses the screen and engine and starts Play after taking the initial meter readings.
import { parseSignature } from '../../src/model.js';
import { sigTextOf } from '../../src/signature.js';
import { cellId, hashOf } from './golden.mjs';

// page-play.js's isAnimatedPrint (`fields` is the print that the page calls Waves, `waves` the Ripples). Each gets a long clean interval at rest and under Play.
const movesOnItsOwn = (p) => ['jets', 'fields', 'waves', 'fluid', 'clocks', 'draw'].includes(p);

function cell(sig, chart, print, motion, pane = 'pattern', view = '') {
  const spec = { sig, chart, print, motion };
  const play = motion === 'play' || motion === 'play16';
  const args = [hashOf(spec)];
  if (play) args.push(motion === 'play16' ? 'rate=16' : 'rate=1');
  if (pane === 'surface') args.push('tab=surface');
  if (view) args.push(view);
  return {
    ...spec, id: cellId(spec) + (pane === 'surface' ? '-surface' : ''), hash: args.join('&'),
    pane, target: pane === 'surface' ? 'c3' : 'c2',
    // state().sig uses ×, ∞ and • for the URL's x, i and dot. Chart and print are literal.
    displaySig: sigTextOf(parseSignature(sig)),
    ambient: pane === 'pattern' && motion !== 'drag' && movesOnItsOwn(print),
  };
}

export function canaryCells() {
  return [
    // Sun 13 Dec. Keep both cameras from episodes 14115 and 14308, with Surface in front for 14308.
    cell('*2222', 'riemann', 'scrolls', 'play', 'pattern',
      'e=1.41421&marks=0&v=-6.5500415_-3.9080849_0&ball=0.9364598_0.2814883_-0.1734041_0.1172108&z=2.877&eye=-0.036_0.079_1_-3.066'),
    cell('*237', 'disc', 'pebbles', 'drag', 'surface',
      'p=k0-k1-k2&c=&marks=0&v=0_1.954901857_0.1856997437_1.187090303&eye=-0.102_0.26_1_0.017&dec=1'),
    // Episode 14094 was Clocks on the globe. Keep the default Jets as a separate control.
    cell('x', 'globe', 'clocks', 'rest'),
    cell('x', 'globe', 'jets', 'rest'),
    // Both the spoken 237 and a flat, translating shutter control from motion-naturalness.mjs.
    cell('237', 'disc', 'pebbles', 'play16', 'pattern', 'marks=0'),
    cell('442', 'plane', 'chain', 'play16', 'pattern', 'marks=0'),
  ];
}
