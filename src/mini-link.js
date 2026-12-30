// mini-link.js — the view that is on the screen, as a link to Orbiflow Mini: what M opens.
//
// His words, typed Mon 28 Dec 2026: "When I press M, it should take me to Orbiflow Mini with the same screen." Mini reads the full app's
// words (mini/viewer/link.js) and has opening views and usual settings of its own. So what this page leaves out of its address, for it
// opens like that anyhow, is said here: the chart, the place, the zoom, the marks, the print and how large the Jets' nozzles are (nozzle.js:
// both open with the same size since Tue 29 Dec 2026, but either may change before the other). The other way is mini's own fullLink, which says the size too.

import { ballFrom } from './ball-words.js';
import { asBall } from './chart-kinds.js';
import { defaultRiemannView, isRosette } from './euclid-chart.js';
import { decode } from './model.js';
import { JETS_NOZZLE } from './nozzle.js';
import { isRingChart } from './ring-chart.js';
import { isStripChart } from './strip-chart.js';
import { turnToken } from './sphere.js';

const PRINTS = ['jets', 'clocks', 'pebbles', 'quotient'];                    // (what Mini draws; any other print opens there in the Jets)
const TAKES = ['k', 'p', 'print', 'nozzle', 'chart', 'tc', 'dir', 'rate', 'play', 'paused', 'marks', 'v', 'copy'], LENS = ['z', 'pan', 'ball'];
export const NEAREST = 128;                                                  // (Mini's largest zoom)

/** How near the picture is, how far aside, and how its ball stands. Past 8 times Riemann's ball has words of its own for that (ball-words.js), and a rosette opens here on a ball that leans back, which stands upright in Mini. The inverted
 *  plane is a ball too, seen from over infinity: Mini has it not and opens the flat plane, where none of this says anything. */
function lensOf(said, words, chart) {
  if (chart === 'inverted') return {};
  const far = said.has('bz') && ballFrom(said, decode(words)), part = far && Math.min(1, NEAREST / far.zoom);
  if (far) return { z: far.zoom * part, pan: far.off.map((v) => v * part).join('_'), ball: turnToken(far.ball) };
  const lens = Object.fromEntries(LENS.filter((key) => said.has(key)).map((key) => [key, said.get(key)]));
  return asBall(chart) && isRosette(decode(words)) ? { ball: turnToken(defaultRiemannView('rosette')), ...lens } : lens;
}
/** A view that Mini has not, and the one of its own that is most like it; any other opens there in the first. (A tube's ring is its band, wound round. The flat strips' has that name too) */
const likeOf = (chart, words) => (isStripChart(chart) || (isRingChart(chart) && decode(words)?.kind === 'H') ? 'band' : chart);

/** Mini's address beside this page's own: a folder of it on GitHub Pages and at home, a space of its own on Spacesheep. */
export function miniHome(href, elsewhere = false) {
  return elsewhere || /spacesheep\./.test(new URL(href).hostname) ? 'https://spacesheep.dev/@yaroslavvb/orbiflow-mini' : new URL('orbiflow-mini/', href.replace(/[?#].*$/, '')).href;
}

/** words: this page's address (page-address.js, fullAddress); chart, v, marks: how it stands, whether the address says so or not; tc: the assignment by the usual
 *  generators, where the address has others or a step of Coupled, which Mini does not know; null: without that nothing is on. stands: how the picture stands in
 *  its pane and which way it goes, in words that take the place of the address's (mini-view.js). */
export function miniLink(words, { chart = '', v = '', marks = false, tc = '', stands = {} } = {}, home = 'orbiflow-mini/') {
  const said = new URLSearchParams(words), link = new URLSearchParams();
  for (const key of TAKES) if (said.has(key)) link.set(key, said.get(key));
  if (link.get('print') === 'jets' && !link.has('nozzle')) link.set('nozzle', String(JETS_NOZZLE));
  if (!PRINTS.includes(link.get('print'))) link.set('print', 'jets');
  if (chart) link.set('chart', likeOf(chart, words));
  for (const [key, value] of Object.entries(lensOf(said, words, chart))) link.set(key, value);
  if (tc && link.has('tc')) link.set('tc', tc); else if (tc === null) link.delete('tc');
  if (v && !link.has('v')) link.set('v', v);
  for (const [key, value] of Object.entries(stands)) link.set(key, value);
  if (!link.has('z')) link.set('z', '1');      // (Mini opens three maps of a ball at a size of its own, and this page says a zoom of one with no word)
  link.set('marks', marks ? '1' : '0');
  // (Spacesheep keeps a view in its own address bar, but not one with a star in it)
  return `${home}#${String(link).replaceAll('*', '%2A')}`;
}
