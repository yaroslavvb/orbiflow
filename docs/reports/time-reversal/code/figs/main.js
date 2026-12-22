// main.js — starts the tutorial's figures. Each <div data-fig="name" [data-opts='{…}']> in the page gets the figure of
// that name: its module's default export is called as mount(node, { reduced, opts }) and may return
// { start(), stop(), still(), theme() }. A figure runs only while it is on screen and the tab is visible (an
// IntersectionObserver and visibilitychange call start and stop), is told when the colour scheme changes (theme()), and
// is stopped where it is when the reader asks for less motion while the page is open (still()).
// code/build.mjs bundles this file and what it imports into one script inside index.html.
import { el, reducedMotion } from './ui.js';
import kaleido from './kaleido.js';
import wall from './wall.js';
import dial from './dial.js';
import corner from './corner.js';
import card from './card.js';
import heat from './heat.js';
import lag from './lag.js';
import jets from './jets.js';
import seam from './seam.js';

const FIGS = { kaleido, wall, dial, corner, card, heat, lag, jets, seam };
const live = new Set();

function sync(f) {
  const want = f.visible && document.visibilityState !== 'hidden';
  if (want && !f.running) { f.running = true; try { f.api.start && f.api.start(); } catch (e) { console.error(e); } }
  else if (!want && f.running) { f.running = false; try { f.api.stop && f.api.stop(); } catch (e) { console.error(e); } }
}

function boot() {
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
      for (const e of entries) { const f = e.target._fig; if (f) { f.visible = e.isIntersecting; sync(f); } }
    }, { rootMargin: '80px 0px' })
    : null;
  for (const node of document.querySelectorAll('[data-fig]')) {
    const make = FIGS[node.dataset.fig];
    if (!make) { node.append(el('p', { class: 'fig-error' }, `No figure is named “${node.dataset.fig}”.`)); continue; }
    let opts = {};
    try { opts = JSON.parse(node.dataset.opts || '{}'); } catch (e) { console.error('data-opts of', node.dataset.fig, e); }
    let api;
    try { api = make(node, { reduced: reducedMotion(), opts }) || {}; } catch (err) {
      console.error(err);
      node.append(el('p', { class: 'fig-error' }, `This figure could not start: ${err.message}`));
      continue;
    }
    const f = { api, visible: !io, running: false };
    node._fig = f;
    live.add(f);
    if (io) io.observe(node); else sync(f);
  }
  document.addEventListener('visibilitychange', () => live.forEach(sync));
  const retheme = () => live.forEach((f) => { try { f.api.theme && f.api.theme(); } catch (e) { console.error(e); } });
  if (typeof matchMedia === 'function') matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', retheme);
  // less motion asked for while the page is open: every figure that moves stops where it is (its Play goes on working)
  if (typeof matchMedia === 'function') {
    const rm = matchMedia('(prefers-reduced-motion: reduce)');
    rm.addEventListener?.('change', () => {
      if (rm.matches) live.forEach((f) => { try { f.api.still && f.api.still(); } catch (e) { console.error(e); } });
    });
  }
  new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
