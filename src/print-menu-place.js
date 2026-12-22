// print-menu-place.js — how tall the open list of prints may be (page-print-menu.js), and when it stands in two columns.

/**
 * Compute responsive print-menu height clamp and 2-column compact fallback so bottom entries (the Ripples, the Clocks)
 * are never silently clipped off-screen or behind invisible iPadOS scrollbars.
 */
export function computePrintMenuLayout({
  top = 0,
  bottom = 0,
  height = 0,
  scrollHeight = 0,
  clientHeight = 0,
  viewHeight = 0,
  hostFoot = 0,
  opensDown = false,
  canCompact = false,
} = {}) {
  const viewBottom = Math.max(120, viewHeight - Math.max(0, hostFoot) - 6);
  if (height > 0 && top < 4) {
    return { compact: false, maxHeight: Math.max(120, Math.floor(height + top - 4)) };
  }
  if (opensDown && height > 0) {
    const availDown = Math.max(120, Math.floor(viewBottom - top));
    const overflowsVp = bottom > viewBottom;
    const clippedByScroll = scrollHeight > clientHeight + 2;
    if (canCompact && (overflowsVp || clippedByScroll || scrollHeight > availDown)) {
      return { compact: true, maxHeight: null };
    }
    if (overflowsVp) {
      return { compact: false, maxHeight: availDown };
    }
  }
  return { compact: false, maxHeight: null };
}

/** An open list that floats, `menu`, is held within the window. key: the key in the bar that opened it. */
export function fitPrintMenu(menu, key) {
  const cs = getComputedStyle(menu);
  const hostFoot = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--host-foot')) || 0;
  const box = menu.getBoundingClientRect(), keyBox = key.getBoundingClientRect();
  const opensDown = keyBox.height > 0 ? box.top >= keyBox.top - 4 : cs.bottom === 'auto' && cs.top !== 'auto';
  const layoutIn = (at, canCompact) => computePrintMenuLayout({
    top: at.top, bottom: at.bottom, height: at.height, scrollHeight: menu.scrollHeight, clientHeight: menu.clientHeight,
    viewHeight: window.innerHeight, hostFoot, opensDown, canCompact,
  });
  let layout = layoutIn(box, opensDown && ((menu.parentElement && menu.parentElement.clientWidth) || 0) >= 260);
  if (layout.compact) {
    menu.dataset.compact = '1';
    layout = layoutIn(menu.getBoundingClientRect(), false);
  }
  if (layout.maxHeight !== null) menu.style.maxHeight = `${layout.maxHeight}px`;
}
