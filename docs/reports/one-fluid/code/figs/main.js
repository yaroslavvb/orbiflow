// main.js — starts the page's figures. Each <div data-fig="name"> gets the figure of that name: its module's default export is called as mount(node, { reduced, opts }) and
// may give { start(), stop(), still(), theme() }. A figure runs only while it is on the screen and the tab is in front.
import { el, reducedMotion } from './ui.js';
import strip from './strip.js';
import mirrors from './mirrors.js';
import step from './step.js';
import rounds from './rounds.js';
import drop from './drop.js';
import rules from './rules.js';
import back from './back.js';
import three from './three.js';
import clip from './clip.js';
import { painter } from '../painter.js';

const FIGS = { strip, mirrors, step, rounds, drop, rules, back, three, clip };
const live = new Set();

function sync(f) {
  const want = f.visible && document.visibilityState !== 'hidden';
  if (want === f.running) return;
  f.running = want;
  try { want ? f.api.start?.() : f.api.stop?.(); } catch (e) { console.error(e); }
}
function mount(node) {
  const make = FIGS[node.dataset.fig];
  if (!make) { node.append(el('p', { class: 'fig-error' }, `No figure is named “${node.dataset.fig}”.`)); return; }
  try { node._fig.api = make(node, { reduced: reducedMotion(), opts: JSON.parse(node.dataset.opts || '{}') }) || {}; } catch (e) {
    console.error(e); node.append(el('p', { class: 'fig-error' }, `This figure could not start: ${e.message}`));
  }
}
/** Makes a figure. It is higher than its empty box: where the browser does not hold the reader's place by itself, and the figure is above it, the page is moved along. */
function make(node) {
  const was = node.getBoundingClientRect(); mount(node);
  if (was.bottom < 0 && !CSS.supports('overflow-anchor', 'auto')) scrollBy(0, node.getBoundingClientRect().height - was.height);
}
/** Tells of what comes within `margin` of the window. (In a page that stands in another's, a browser grants the margin only where the root is named.) */
function watch(hear, margin) { try { return new IntersectionObserver(hear, { root: document, rootMargin: margin }); } catch { return new IntersectionObserver(hear, { rootMargin: margin }); } }
function boot() {
  // (a figure is made when the reader comes near it, so films are solved about in the order in which they are wanted. It may have come into view before it was made)
  const near = watch((entries) => { for (const { isIntersecting, target } of entries) if (isIntersecting && !target._fig.made) { target._fig.made = true; make(target); target._fig.running = false; sync(target._fig); near.unobserve(target); } }, '900px 0px');
  const seen = watch((entries) => { for (const { isIntersecting, target } of entries) { target._fig.visible = isIntersecting; sync(target._fig); } }, '40px 0px');
  for (const node of document.querySelectorAll('[data-fig]')) { node._fig = { api: {}, visible: false, running: false, made: false }; live.add(node._fig); near.observe(node); seen.observe(node); }
  document.addEventListener('visibilitychange', () => live.forEach(sync));
  const retheme = () => live.forEach((f) => f.api.theme?.());
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', retheme);
  new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  less.addEventListener?.('change', () => { if (less.matches) live.forEach((f) => f.api.still?.()); });
  window.ready = true; window.painter = painter;                   // (for a check)
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
