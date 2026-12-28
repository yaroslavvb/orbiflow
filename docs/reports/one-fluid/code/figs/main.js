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
function boot() {
  // (a figure is made when the reader comes near it, so that the films are solved in the order in which they are wanted)
  const near = new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting && !e.target._fig.made) { const f = e.target._fig; f.made = true; mount(e.target); f.running = false; sync(f); // (it may have come into view before it was made)
      near.unobserve(e.target); } }, { rootMargin: '900px 0px' });
  const seen = new IntersectionObserver((entries) => { for (const e of entries) { e.target._fig.visible = e.isIntersecting; sync(e.target._fig); } }, { rootMargin: '40px 0px' });
  for (const node of document.querySelectorAll('[data-fig]')) { node._fig = { api: {}, visible: false, running: false, made: false }; live.add(node._fig); near.observe(node); seen.observe(node); }
  document.addEventListener('visibilitychange', () => live.forEach(sync));
  const retheme = () => live.forEach((f) => f.api.theme?.());
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', retheme);
  new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  less.addEventListener?.('change', () => { if (less.matches) live.forEach((f) => f.api.still?.()); });
  window.ready = true;
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
