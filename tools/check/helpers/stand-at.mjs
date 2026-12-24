

// (a view's address, and its picture at rest at a zoom, with a feature chosen or none, on a page that is up)
export const standAt = (page, hash, { zoom = 1, pick = null } = {}) => page.evaluate(async ({ hash, zoom, pick }) => {
  const S = window.__step, fn = window.orbiflow;
  location.hash = hash; await S.breathe(); await S.frames(60); await S.breathe(); await S.made(); fn.choose(null);
  if (fn.state().zoom !== zoom) { fn.setZoom(zoom, true); await S.frames(50); }
  if (pick !== null) { const k = fn.state().feats[pick]; fn.choose(k[0] === 'f' ? { f: Number(k.slice(1)) } : { c: Number(k.slice(1, -1)), s: k.endsWith('-') ? 0 : 1 }); await S.frames(50); }
  return [fn.state().sig, fn.state().print, fn.state().chart].join(' ');
}, { hash, zoom, pick });
