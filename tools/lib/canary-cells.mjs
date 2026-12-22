// The visual meter checks use the same surface representatives and URL spelling as golden frames.
// The caller chooses the screen and engine and starts Play after taking the initial meter readings.
import { readFileSync } from 'node:fs';
import { CHARTS } from '../../src/chart.js';
import { euclidChartsFor, euclidSubtype } from '../../src/euclid-chart.js';
import { rosetteStreams } from '../../src/euclid-rosette.js';
import { makeModel, parseSignature } from '../../src/model.js';
import { isMotif } from '../../src/motifs.js';
import { sigTextOf } from '../../src/signature.js';
import { sphereChartsFor, sphereSubtype } from '../../src/sphere-chart.js';
import { SURFACES, cellId, hashOf } from './golden.mjs';

// page-play.js's isAnimatedPrint. Each gets a long clean interval at rest and under Play.
const movesOnItsOwn = (p) => ['jets', 'waves', 'fluid', 'clocks', 'draw'].includes(p);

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

function sample() {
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

function listedPrints() {
  const html = readFileSync(new URL('../../src/page.template.html', import.meta.url), 'utf8');
  const prints = new Set(Array.from(html.matchAll(/\bdata-print=["']([^"']+)["']/g), (m) => m[1]));
  if (!prints.size) throw new Error('No prints in the Orbiflow menu');
  return prints;
}

// Mirror print-on.js's noPrintOn for the one family whose menu hides entries.
function offered(model, print) {
  if (!model.st.rosette || isMotif(print) || print === 'draw' || print === 'commas') return true;
  return movesOnItsOwn(print) && rosetteStreams(model.st.rosette);
}

export function canaryCells({ full = false } = {}) {
  const cells = sample();
  if (!full) return cells;
  const prints = listedPrints();
  // 532 adds Lambert to the charts exercised on *532, whose fourth chart is the projective disc.
  for (const { sig } of [...SURFACES, { sig: '532' }]) {
    const model = makeModel(sig);
    const charts = model.kind === 'E' ? euclidChartsFor(euclidSubtype(model))
      : model.kind === 'S' ? sphereChartsFor(sphereSubtype(model)) : CHARTS;
    for (const print of prints) {
      if (!offered(model, print)) continue;
      for (const chart of charts) {
        // Play belongs to Pattern. With Surface in front the same key can leave Play waiting.
        for (const motion of ['rest', 'drag', 'play', 'play16']) cells.push(cell(sig, chart, print, motion));
        cells.push(cell(sig, chart, print, 'drag', 'surface'));
      }
    }
  }
  return cells;
}
