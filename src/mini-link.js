// mini-link.js — the view that is on the screen, as a link to Orbiflow Mini: what M opens.
//
// His words, typed Mon 28 Dec 2026: "When I press M, it should take me to Orbiflow Mini with the same screen." Mini reads the full app's
// words (mini/viewer/link.js) and has opening views and usual settings of its own. So what this page leaves out of its address, for it
// opens like that anyhow, is said here: the chart, the place, the zoom, the marks, the print and how large the Jets' nozzles are (nozzle.js:
// large ones here, where Mini opens with very small ones). The other way is mini's own fullLink, which says the size too.

import { JETS_NOZZLE } from './nozzle.js';

const PRINTS = ['jets', 'clocks', 'pebbles', 'quotient'];                    // (what Mini draws; any other print opens there in the Jets)
const NEAREST = { geodesic: 'band' };                                        // (a view that Mini has not, and the one of its own that is most like it; any other opens there in the first)
const TAKES = ['k', 'p', 'print', 'nozzle', 'chart', 'tc', 'dir', 'rate', 'play', 'paused', 'marks', 'v', 'z', 'pan', 'ball'];

/** Mini's address beside this page's own: a folder of it on GitHub Pages and at home, a space of its own on Spacesheep. */
export function miniHome(href, elsewhere = false) {
  return elsewhere || /spacesheep\./.test(new URL(href).hostname) ? 'https://spacesheep.dev/@yaroslavvb/orbiflow-mini' : new URL('orbiflow-mini/', href.replace(/[?#].*$/, '')).href;
}

/** words: this page's address (page-address.js, fullAddress); chart, v, marks: how it stands, whether the address says so or not; tc: the assignment by the usual
 *  generators, where the address has others. */
export function miniLink(words, { chart = '', v = '', marks = false, tc = '' } = {}, home = 'orbiflow-mini/') {
  const said = new URLSearchParams(words), link = new URLSearchParams();
  for (const key of TAKES) if (said.has(key)) link.set(key, said.get(key));
  if (link.get('print') === 'jets' && !link.has('nozzle')) link.set('nozzle', String(JETS_NOZZLE));
  if (!PRINTS.includes(link.get('print'))) link.set('print', 'jets');
  if (chart) link.set('chart', NEAREST[chart] || chart);
  if (tc && link.has('tc')) link.set('tc', tc);
  if (v && !link.has('v')) link.set('v', v);
  if (!link.has('z')) link.set('z', '1');      // (Mini opens a wallpaper farther away, and this page says a zoom of one with no word)
  link.set('marks', marks ? '1' : '0');
  // (Spacesheep keeps a view in its own address bar, but not one with a star in it)
  return `${home}#${String(link).replaceAll('*', '%2A')}`;
}
