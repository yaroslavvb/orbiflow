// fluid-ui.js — the bar of the Fluid, the Jets and the Clocks (draw, or pan), and what the pattern's canvas says of itself.

import { PLACE_SAYS } from './place-hand.js';
import { TWICE_SAYS } from './two-taps.js';

// What the canvas is, in words, for the print that is on it.
function patternLabel({ printKind, isFluid, isClocks, isJets, isWaves, isFields }, loop) {
  if (isJets && isFields) return 'The pattern, waves: a differential equation runs on the surface, and its waves keep to the colors and the times of the symmetries. Drag to slide it. With the scissors on, tap a feature to choose it.';
  if (isJets && isWaves) return 'The pattern, ripples: a pebble falls on each special place of the surface in turn, and its rings spread over the water at one speed, in the colour of that kind of place. Drag to slide it. With the scissors on, tap a feature to choose it.';
  if (isClocks) {
    return loop.clocksMode === 'draw'
      ? 'The pattern, swirls: each of them fills and empties in its own time, and you can paint in its colour on top. Drag to paint in the turbulence layer. With the scissors on, tap a feature to choose it.'
      : 'The pattern, swirls. Drag to slide it. With the scissors on, tap a feature to choose it.';
  }
  if (isJets) {
    return loop.jetsMode === 'draw'
      ? 'The pattern, jets: every feature of the surface streams ink into a fluid simulation. Drag to paint more of it. With the scissors on, tap a feature to choose it.'
      : 'The pattern, jets: every feature of the surface streams ink into a fluid simulation. Drag to slide it. With the scissors on, tap a feature to choose it.';
  }
  if (isFluid) {
    return loop.fluidMode === 'draw'
      ? 'The pattern, fluid simulation. Drag to paint symmetric fluid on the surface. With the scissors on, tap a feature to choose it.'
      : 'The pattern, fluid simulation. Drag to slide it. With the scissors on, tap a feature to choose it.';
  }
  if (printKind === 'draw') return 'The pattern, your drawing: what is drawn in one copy of the surface stands in every copy. With a tool of the Draw bar, drag to draw, to rub out, or to stand a wheel, a cannon or a pulse; with its hand, drag to slide the picture. Two fingers always slide it.';
  return 'The pattern. Drag to slide it. With the scissors on, tap a collar or a belt to choose that feature.';
}

/** The bar and the words of one loop. `loop` is the loop's record (fluid-loop-state.js), `ask` its questions. */
export function createFluidUi({ deps, loop, ask }) {
  const { inkMode, isWaves, isFields, standsIn, pencilHere, isFluidPrint, isClocksOverlay, usesFluidLayer } = ask;
  const { stage2, fluidBarEl, canvas } = deps, fluidBtns = deps.fluidBtns || [];
  // (what the page last heard: which print, whether it has a fluid, and what a drag does)
  const uiKey = () => `${deps.getPrintKind()}|${usesFluidLayer() && !!loop.fluidDomain ? 1 : 0}|${inkMode()}`;
  let lastUiKey = '';

  function sync() {
    const printKind = deps.getPrintKind();
    const isFluid = isFluidPrint() && !!loop.fluidDomain;
    const isClocks = isClocksOverlay() && !!loop.fluidDomain;
    const isJets = isFluid && printKind === 'jets';
    const curMode = inkMode();
    lastUiKey = uiKey();
    // (the canvases go by these words, page.css: they stay another print's while it stands for one that has no picture yet)
    if (stage2 && !loop.awaited) {
      stage2.dataset.print = printKind;
      stage2.dataset.fluidMode = curMode;
      // (which of the two canvases shows: page.css)
      stage2.dataset.programme = isJets && typeof deps.getProgramme === 'function' ? deps.getProgramme() : '';
    }
    if (stage2) stage2.dataset.held = loop.awaited ? '1' : '0';
    if (fluidBarEl) fluidBarEl.hidden = !(isFluid || isClocks) || !pencilHere();          // (the Jets and Clocks have the pencil too, not pressed until it is; the Waves and the Ripples have none)
    for (const b of fluidBtns) {
      b.setAttribute('aria-pressed', String(b.dataset.fluidMode === curMode));
      if (b.dataset.fluidToggle === undefined) continue;
      const says = curMode === 'draw' ? 'Drawing: a drag paints.' : 'Draw: a drag slides the picture now.';
      b.title = `${says} Tap to ${curMode === 'draw' ? 'slide the picture instead' : 'paint with it instead'}.`;
      b.setAttribute('aria-label', `${says} Press to ${curMode === 'draw' ? 'slide the picture instead' : 'paint with it instead'}.`);
    }
    // (where a drag draws two taps are two dabs. The Fluid's own way, to draw, stands under every print that has no fluid)
    const draws = printKind === 'draw' || ((isFluid || isClocks) && !standsIn() && curMode === 'draw');
    if (canvas) canvas.setAttribute('aria-label', `${patternLabel({ printKind, isFluid, isClocks, isJets, isWaves: isWaves(), isFields: isFields() }, loop)} ${PLACE_SAYS}${draws ? '' : ` ${TWICE_SAYS}`}`);
    deps.onUiSync?.();
  }

  return { sync, isStale: () => uiKey() !== lastUiKey };
}
