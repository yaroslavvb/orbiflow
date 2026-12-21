// page-boot.js — the page's first surface: the address's, or the one it opens on; and what is made ready once it stands.

import { later } from './loop.js';
import { makeModel, parseSignature, decode } from './model.js';
import { shaderCompile } from './shader-compile.js';

export function createPageBoot({
  page, $, INITIAL_SEARCH, rootEl, theme, fluid, framed, openLook, fullAddress, activeAllPtrs, stage, disc, sizeLatencyCanvas,
  fitMain, shown3, playCtrl, load,
}) {
  const print = page.print;

  const HOME_HASH = 'k=*642&p=k0-k1-k2&c=&tc=c2.0.0.1_t2.0.0.1';

  /** The surface of the address the page was opened at, or the page's own first one. */
  function openFirst() {
    let d = null;
    try { d = decode(location.hash); } catch { /* not an address of a surface */ }
    if (d) { try { openLook(d, location.hash); return; } catch { /* then the page's own */ } }
    const homeModel = decode(HOME_HASH);
    if (homeModel) openLook(homeModel, HOME_HASH);
    else load(makeModel(parseSignature('*642')));
  }

  // The comparison report embeds this same simulation and its real controls.
  // Only mount the compact layout for an explicit Jets link in a frame.
  const isJetLab = () => framed && print.kind === 'jets' && new URLSearchParams(INITIAL_SEARCH).get('jetlab') === '1';
  function mountJetLab() {
    rootEl.classList.remove('bleed');
    rootEl.classList.add('jet-lab');
    const controls = $('jet-style');
    document.body.append(controls);
    $('jet-style-toggle').setAttribute('aria-expanded', 'true');
    $('jet-style-panel').hidden = false;
    const open = document.createElement('a');
    open.textContent = 'Open this mix in Orbiflow ↗';
    open.target = '_blank';
    open.rel = 'noopener';
    const refresh = () => { open.href = location.pathname + '?theme=dark#' + fullAddress(); };
    controls.append(open);
    controls.addEventListener('input', refresh);
    controls.addEventListener('change', refresh);
    controls.addEventListener('click', refresh);
    open.addEventListener('focus', refresh);
    fluid.setMode('draw');
    refresh();
  }

  /** The Surface's programs are made ready while the pattern alone is up and nothing moves. */
  function warmStageLater() {
    const idle = () => !shown3() && page.view.m && !playCtrl.getPlay() && !disc.moving() && !disc.holding() && !page.hand.glide && !activeAllPtrs.size;
    setTimeout(() => {
      // Stage setup queries GL synchronously. Don't make it wait behind
      // the initial pattern's driver work on a cold cache.
      if (idle()) shaderCompile.whenIdle().then(() => later('stage3.warm', () => { if (idle()) stage.warm(); }, 2));
    }, 650);
  }

  let pageBooted = false;
  const bootPageView = () => {
    if (pageBooted) return;
    pageBooted = true;
    openFirst();
    if (isJetLab()) mountJetLab();
    sizeLatencyCanvas(); fitMain(); theme();
    if (!stage.ok) { $('hint3').hidden = false; $('hint3').textContent = 'This browser has no WebGL2: the surface cannot be drawn here.'; }
    if (typeof window !== 'undefined' && stage.warm) warmStageLater();
  };

  return { bootPageView };
}
