// page-boot.js — the page opens, and rests while it is out of sight.
//
//   start(coiReady)            the first surface: the address's, or the one the page opens on; and what is made ready once it stands
//   restOutOfSight(…)          the meters rest while the page is hidden
//   drawWhenBackInSight(…)     both pictures are drawn anew as it is seen again

import { requestBeat, restedFor } from './ahead.js';
import { loop, request } from './loop.js';
import { makeModel, parseSignature, decode } from './model.js';
import { named } from './page-address.js';
import { shaderCompile } from './shader-compile.js';
import { jetsLike } from './print-kinds.js';

export function createPageBoot({ page, parts, dom: { $, search, rootEl, framed, activeAllPtrs } }) {
  const { fluid, disc, stage } = parts;
  const print = page.print;

  const HOME_HASH = 'k=*642&p=k0-k1-k2&c=&tc=c2.0.0.1_t2.0.0.1';

  /** The surface of the address the page was opened at, or the page's own first one. */
  function openFirst() {
    let d = null;
    const asked = named(location.hash);
    try { d = decode(asked); } catch { /* not an address of a surface */ }
    if (d) { try { parts.url.openLook(d, asked); return; } catch { /* then the page's own */ } }
    const homeModel = decode(HOME_HASH);
    if (homeModel) parts.url.openLook(homeModel, HOME_HASH);
    else parts.load.load(makeModel(parseSignature('*642')));
    parts.sigField.refused(asked.slice(1));                                      // (an address of a surface that cannot be read says so)
  }

  // The comparison report embeds this same simulation and its real controls.
  // Only mount the compact layout for an explicit Jets link in a frame.
  const isJetLab = () => framed && print.kind === 'jets' && new URLSearchParams(search).get('jetlab') === '1';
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
    const refresh = () => { open.href = location.pathname + '?theme=dark#' + parts.url.fullAddress(); };
    controls.append(open);
    controls.addEventListener('input', refresh);
    controls.addEventListener('change', refresh);
    controls.addEventListener('click', refresh);
    open.addEventListener('focus', refresh);
    fluid.setMode('draw');
    refresh();
  }

  /**
   * The Surface is made ready while nothing moves under a hand: a little of it right after a picture (loop.js, afterPicture), one
   * whole picture between two of them, and none while anything else is being compiled. It was all made in one turn until Wed 23 Dec
   * 2026, and most openings lost pictures to it (gl3.js, "what the stage is made of, and when"). What can hold the card for longer than a
   * picture's time, the first draws on every card and the links on one that has them in its line (card-programs.js), waits until the page has
   * rested for half a second, so a hand that strokes again sooner meets none. Under the Clocks and the Jets, which never rest, that is until a
   * hand comes to the Surface's tab; but for what this card has made on an earlier visit, which takes next to nothing.
   */
  function warmStageLater() {
    let isAtKey = false, dwells = 0, timer = 0;
    /** Is a hand about to ask for it? */
    const isNear = () => isAtKey && !parts.layout.shown3();
    // (the pause between two strokes of a scroll is no rest)
    const handRests = () => !activeAllPtrs.size && performance.now() - page.hand.lastInputAt > 250 && !disc.holding() && !disc.moving() && !page.hand.glide && !stage.wheeling();
    const quiet = () => page.view.m && (isNear() || (handRests() && !parts.play.getPlay())) && !shaderCompile.getState().active;
    const isTorus = () => page.view.m?.st?.key === 'o';
    const soon = (ms) => { clearTimeout(timer); timer = setTimeout(() => loop.afterPicture('stage3.warm', step, 2), ms); };
    const step = () => {
      const torus = isTorus(), isFree = isNear() || restedFor() >= 500;
      if (loop.isPaused()) requestBeat(() => soon(200));                        // (asleep there are no frames: this waits for the first one after it, with no timer)
      else if (!quiet()) soon(isNear() ? 24 : 200);
      else if (stage.warm(torus, isFree)) soon(24);
      else if (stage.isHeld(torus)) soon(350);
      else if (stage.firstDraw(torus, isFree)) soon(24);
      else if (stage.hasFirstDraws()) soon(350);
    };
    soon(650);
    // (a mouse rests on the key a moment before it presses it, and one that only passes over it asks for nothing; a finger is down on it for
    //  some 80 ms. The scissors bring it too, where there is room for both pictures)
    const comes = () => { clearTimeout(dwells); isAtKey = true; if (isNear()) soon(0); };
    for (const [key, isIts] of [[$('tab-surface'), () => true], [$('dec'), () => parts.layout.roomy()]]) {
      key?.addEventListener('pointerenter', (ev) => { if (ev.pointerType !== 'touch' && isIts()) dwells = setTimeout(comes, 80); });
      key?.addEventListener('pointerleave', () => { clearTimeout(dwells); isAtKey = false; });
      key?.addEventListener('pointerdown', () => { if (!isIts()) return; comes(); if (isNear()) stage.near(isTorus()); });
    }
  }

  let pageBooted = false;
  const bootPageView = () => {
    if (pageBooted) return;
    pageBooted = true;
    openFirst();
    if (isJetLab()) mountJetLab();
    parts.meters.sizeLatencyCanvas(); parts.layout.fitMain(); parts.theme.theme();
    if (!stage.ok) { $('hint3').hidden = false; $('hint3').textContent = 'This browser has no WebGL2: the surface cannot be drawn here.'; }
    if (typeof window !== 'undefined' && stage.warm) warmStageLater();
  };

  /** At once; or, where a reload for full-rate frames may be on its way (`coiReady`: ios-120hz.js), once it is known that none comes. */
  function start(coiReady) {
    if (jetsLike(page.choice.printWant) && !disc.hasChainGL()) page.choice.printWant = 'chain';
    if (parts.coi.shouldDeferBoot()) coiReady.then((st) => { if (!st || !st.flipping) bootPageView(); }, () => bootPageView());
    else bootPageView();
  }

  return { start };
}

export function restOutOfSight({ page, parts }) {
  /** What was being timed on the card as the page went out of sight is not counted. */
  const restartGpuMonitors = () => { for (const drawn of [parts.disc, parts.fluid, parts.stage]) drawn.resetGpuMonitor(); };
  loop.bindVisibility(document, {
    onHide: () => { parts.coi.onVisibilityChange(true); parts.meters.endStreak(); restartGpuMonitors(); parts.meters.screenLink.pause(); },
    onShow: () => { parts.coi.onVisibilityChange(false); parts.meters.screenLink.resume(); restartGpuMonitors(); parts.meters.governor.resetWindow(); page.pane.dirty2 = page.pane.dirty3 = true; request(); parts.meters.paintAfterProbe(); },
  });
}

export function drawWhenBackInSight({ page, ask: { fluidy }, parts }) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (parts.layout.shown3()) { page.pane.dirty3 = true; parts.stage.request?.(); request('visibility'); }
    if (parts.layout.shown2()) { page.pane.dirty2 = true; if (fluidy()) parts.fluid.markDirty(); request('visibility'); }
  });
}
