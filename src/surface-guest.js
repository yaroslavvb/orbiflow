// surface-guest.js — whose picture the Surface's pane shows: the figure's own (#c3), or a guest's, Unfold (#unfc) or Zip
// it up (#zipc). The meters ask before they look at #c3, which a guest covers.
//   createSurfaceGuests({ … })    the page's own, asked now: active(), canvas(), view(guest)
//   isSurfaceGuestActive(signs), resolveActiveSurfaceCanvas(signs)    the same two of any signs

const shownIn = (host, sel) => { const el = host.querySelector(sel); return !!(el && !el.hidden); };

/**
 * Which overlay 3D guest view owns `#stage3`: 'unf' (Unfold, `#unfc`), 'zip' (Zip, `#zipc`) or null. Each is told by
 * its UI flag, its view's isOpen(), the root's class, the host's data-guest, or its element shown in the host; Unfold's
 * signs are asked first.
 */
function openSurfaceGuest({ rootEl = null, c3El = null, uiFlags = null, unfView = null, zipView = null } = {}) {
  const host = c3El?.parentElement || null;
  // On the printed donut Unfold owns only the transport. The Surface
  // still draws the mesh and measures the exposure with its own shutter.
  if (unfView?.onTorus?.()) return null;
  const guestAttr = host?.dataset?.guest || '';
  if (uiFlags?.unfoldOpen
    || (unfView && typeof unfView.isOpen === 'function' && unfView.isOpen())
    || rootEl?.classList?.contains('unf-open')
    || guestAttr === 'unf'
    || (host?.querySelector && shownIn(host, '#unfview'))) return 'unf';
  if (uiFlags?.zipOpen
    || (zipView && typeof zipView.isOpen === 'function' && zipView.isOpen())
    || rootEl?.classList?.contains('zip-open')
    || guestAttr === 'zip'
    || (host?.querySelector && shownIn(host, '#zipview'))) return 'zip';
  return null;
}

/**
 * True when an overlay 3D guest view (Unfold `#unfc` or Zip `#zipc`) owns `#stage3`, or `#c3` is covered: a guest is
 * opaque over it (`isGuestOpaque3`) or the stage's veil is on (its `veiled`), with no guest named.
 * Prevents probing the cleared/veiled `#c3` WebGL backbuffer and emitting false `content-vanished` anomalies.
 */
export function isSurfaceGuestActive(opts = {}) {
  if (openSurfaceGuest(opts)) return true;
  const { stage = null, isGuestOpaque3 = null } = opts;
  if (typeof isGuestOpaque3 === 'function' && isGuestOpaque3()) return true;
  return !!(stage && typeof stage.veiled === 'function' && stage.veiled()?.on);
}

/** The canvas the Surface's pane shows: the open guest's (`#unfc` or `#zipc`), else `#c3`; and which guest it is. */
export function resolveActiveSurfaceCanvas(opts = {}) {
  const guest = openSurfaceGuest(opts);
  const c3El = opts.c3El || null, host = c3El?.parentElement || null;
  if (guest === 'unf') return { canvas: (host?.querySelector && host.querySelector('#unfc, #unf')) || null, guest };
  if (guest === 'zip') return { canvas: (host?.querySelector && host.querySelector('#zipc')) || null, guest };
  return { canvas: c3El, guest: null };
}

/**
 * The page's own guests, asked now: `active()` is one over #c3; `canvas()` the canvas that shows and whose it is; `view(guest)`
 * the view of 'unf' or 'zip' (null while it was never opened, or where the page has none).
 */
export function createSurfaceGuests({ rootEl, c3El, page, getStage, getUiFlags, getUnfView, getZipView }) {
  const view = (guest) => {
    const get = guest === 'unf' ? getUnfView : guest === 'zip' ? getZipView : null;
    return typeof get === 'function' ? get() : null;
  };
  const isGuestOpaque3 = () => page.figure.guestOpaque3;
  const signs = () => ({
    rootEl, c3El, uiFlags: getUiFlags(), stage: getStage(), isGuestOpaque3, unfView: view('unf'), zipView: view('zip'),
  });
  return { active: () => isSurfaceGuestActive(signs()), canvas: () => resolveActiveSurfaceCanvas(signs()), view };
}
