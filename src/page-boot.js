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
import { isBackAtHand } from './programs-ahead.js';
import { nearKey } from './float-place.js';
import { restingBox } from './open-space.js';
import { theLine } from './card-line.js';
import { begunLate } from './rhythm.js';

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
    let isAtKey = false, timer = 0;
    /** Is a hand about to ask for it? */
    const isNear = () => isAtKey && !parts.layout.shown3();
    // (the pause between two strokes of a scroll is no rest)
    const handRests = () => !activeAllPtrs.size && performance.now() - page.hand.lastInputAt > 250 && !disc.holding() && !disc.moving() && !page.hand.glide && !stage.wheeling();
    // (nobody waits for the link of what the system has kept. In these same seconds page-copies.js makes what a press of a print may ask for, and the figure's programs came 0.1 to 0.3 s later for it than they had)
    const quiet = () => page.view.m && (isNear() || (handRests() && !parts.play.getPlay())) && (!shaderCompile.getState().active || isBackAtHand());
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
    stage.whenAnew(() => soon(650));                                            // (its context was taken away, and holds nothing now: until Mon 28 Dec 2026 nothing was made ahead in it any more)
    /** The figure is about to stand where the Pattern stands now, and has the size of that pane by then (gl3.js, sizeAhead). */
    const sizeAhead = () => { if (isNear()) stage.sizeAhead(restingBox($('c2'))); };
    /**
     * What a press of the tab would ask the card is had before it, as the next picture begins. The size as something comes down on the key, for the press follows in a moment: under a mouse that rests there it would be a stand in the middle of what he looks at, for a press that may not come, and all that the
     * stage draws ahead there (firstDraw) would go through a canvas as large as the window. (In WebKit another size is no question, and had ahead it is work for the card and nothing else: 12 ms and more before the press, in the mini's)
     */
    const askAhead = (isDown) => { if (!isNear()) return; parts.loop.torusPrint.near(); if (isDown && !begunLate()) theLine.early(sizeAhead); };
    // (the scissors bring it too, where there is room for both pictures)
    const hand = { comes(isDown) { isAtKey = true; if (!isNear()) return; soon(0); if (isDown) stage.near(isTorus()); }, leaves() { isAtKey = false; } };
    nearKey($('tab-surface'), { ...hand, comes(isDown) { hand.comes(isDown); askAhead(isDown); } });
    nearKey($('dec'), { ...hand, can: () => parts.layout.roomy() });
  }

  let pageBooted = false;
  const bootPageView = () => {
    if (pageBooted) return;
    pageBooted = true;
    const { hash } = location;                                                  // (the surface that opens writes an address of its own)
    // (the whole window first, where the address asks for it: the strip of Mercator tells its zoom by the shape of the pane. For some hours of Wed 30 Dec 2026 the page read the address before, and on an iPad held upright the strip came a quarter nearer at every reload)
    parts.chrome.fullAsAsked(hash, search);
    openFirst();
    if (isJetLab()) mountJetLab();
    parts.meters.sizeLatencyCanvas(); parts.layout.fitMain(); parts.theme.theme();
    if (!stage.ok) { $('hint3').hidden = false; $('hint3').textContent = 'This browser has no WebGL2: the surface cannot be drawn here.'; }
    if (parts.layout.shown3()) stage.askAhead?.();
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
