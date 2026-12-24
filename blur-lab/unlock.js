// 120 pictures a second in Chrome on an iPad. A new page gets every refresh of the screen there until its tab was left
// once or a transition ran, and 60 a second from then on. Another load over the border of cross-origin isolation makes
// it new again. So the page crosses that border once when it opens, and again at each return to its tab.
import { createIos120HzController, isIosThirdPartyWebKit } from '../src/vendor/motion/ios-120hz.js';

const name = 'motion-blur-lab';

export const framed = (() => {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
})();

/** Start the page with `boot`, after another load where it takes one. `wanted`: whether a side asks for 120. */
export function unlock({ boot, wanted = () => true, keep = () => {} }) {
  if (isIosThirdPartyWebKit()) document.documentElement.classList.add('ios-wk-120');
  const again = createIos120HzController({
    inCrossOriginFrame: framed,
    swUrl: '../orbiflow-coi-sw.js',
    restoreKey: name + '_coi_restore',
    metaKey: name + '_coi_meta',
    autoRelockKey: name + '_auto_relock',
    scopeHint: name, // the worker of Orbiflow itself stays
    beforeNavigate: keep,
    canAutoRelockNow: () => ({ tab: 'play', editingCustomInput: false }),
    allowAutoRelock: wanted,
  });
  const ready = again.init();
  if (again.shouldDeferBoot()) ready.then((state) => state?.flipping || boot(), boot);
  else boot();
  document.addEventListener('visibilitychange', () => again.onVisibilityChange(document.hidden));
  return again; // again.flip('manual') is for a button
}
