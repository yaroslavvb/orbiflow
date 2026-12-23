/**
 * In the page: `__scrollsSeen()` gives the scrolls of the Clocks as they stand, alone on nothing, whichever canvas has them: #clocks, or, of a
 * hyperbolic surface, the one over it that is worked out at every pixel (src/clocks-fold-gl.js). The bytes, as getImageData has them, at #clocks's size.
 */
export function scrollsSeen() {
  window.__scrollsSeen = () => {
    const cv = document.getElementById('clocks'), fold = document.querySelector('canvas.clocks-fold:not([hidden])');
    if (!fold) return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const copy = Object.assign(document.createElement('canvas'), { width: cv.width, height: cv.height }), g = copy.getContext('2d', { willReadFrequently: true });
    g.drawImage(fold, 0, 0, copy.width, copy.height);
    return g.getImageData(0, 0, copy.width, copy.height).data;
  };
}

/**
 * Until a hyperbolic surface's scrolls are drawn at every pixel: its program is made behind the page's back, and the older painter draws meanwhile,
 * which rounds a dot by the rim differently. Where a card cannot make it (or on another surface) there is nothing to wait for.
 */
export const scrollsSettled = async (page) => {
  await page.waitForFunction(() => window.orbiflow.state().kind !== 'H' || window.orbiflow.clocks().fold, null, { timeout: 8000 }).catch(() => null);
  await page.evaluate(() => window.orbiflow.waitShaders());
};
