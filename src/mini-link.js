// mini-link.js — the view that is on the screen, as a link to Orbiflow Mini: what M opens.
//
// His words, typed Mon 28 Dec 2026: "When I press M, it should take me to Orbiflow Mini with the same screen." Mini reads the full app's
// words (mini/viewer/link.js) and has opening views and usual settings of its own. So what this page leaves out of its address, for it
// opens like that anyhow, is said here: the chart, the place, the zoom, the marks and the print. The other way is mini's own fullLink.

import { ballFrom } from './ball-words.js';
import { defaultRiemannView } from './euclid-chart.js';
import { decode } from './model.js';
import { turnToken } from './sphere.js';

const PRINTS = ['jets', 'clocks', 'pebbles', 'quotient'];                    // (what Mini draws; any other print opens there in the Jets)
const TAKES = ['k', 'p', 'print', 'chart', 'tc', 'dir', 'rate', 'play', 'paused', 'marks', 'v', 'z', 'pan', 'ball'];
const NEAREST = 128;                                                         // (Mini's largest zoom)

/** How Riemann's ball stands where the address does not say it in Mini's words: past 8 times it has words of its own (ball-words.js), and a rosette opens on a ball that leans back, which stands upright in Mini. */
function ballIn(said, words, chart) {
  const far = said.has('bz') && ballFrom(said, decode(words)), part = far && Math.min(1, NEAREST / far.zoom);
  if (far) return { ball: turnToken(far.ball), z: far.zoom * part, pan: far.off.map((v) => v * part).join('_') };
  return !said.has('ball') && chart === 'riemann' && /\.$/.test(said.get('k')) ? { ball: turnToken(defaultRiemannView('rosette')) } : {};
}

/** Mini's address beside this page's own: a folder of it on GitHub Pages and at home, a space of its own on Spacesheep. */
export function miniHome(href, elsewhere = false) {
  return elsewhere || /spacesheep\./.test(new URL(href).hostname) ? 'https://spacesheep.dev/@yaroslavvb/orbiflow-mini' : new URL('orbiflow-mini/', href.replace(/[?#].*$/, '')).href;
}

/** words: this page's address (page-address.js, fullAddress); chart, v, marks: how it stands, whether the address says so or not; tc: the assignment by the usual
 *  generators, where the address has others. */
export function miniLink(words, { chart = '', v = '', marks = false, tc = '' } = {}, home = 'orbiflow-mini/') {
  const said = new URLSearchParams(words), link = new URLSearchParams();
  for (const key of TAKES) if (said.has(key)) link.set(key, said.get(key));
  if (!PRINTS.includes(link.get('print'))) link.set('print', 'jets');
  if (chart) link.set('chart', chart);
  for (const [key, value] of Object.entries(ballIn(said, words, chart))) link.set(key, value);
  if (tc && link.has('tc')) link.set('tc', tc);
  if (v && !link.has('v')) link.set('v', v);
  if (!link.has('z')) link.set('z', '1');      // (Mini opens a wallpaper farther away, and this page says a zoom of one with no word)
  link.set('marks', marks ? '1' : '0');
  // (Spacesheep keeps a view in its own address bar, but not one with a star in it)
  return `${home}#${String(link).replaceAll('*', '%2A')}`;
}
