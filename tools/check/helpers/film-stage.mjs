// film-stage.mjs — the Surface, picture by picture, from a press of the scissors on.
//
//   filmStage(page, 'on' | 'off') -> { cuffs, other, pops }   what the stage drew in the 1.2 s after they were pressed, or put away
//        cuffs   how far its cuffs were out in each picture (0 to 1)
//        other   what share of the figure's pixels was another color in each than in the one before it, the first beside what stood there before the press
//        pops    how many pops the page counted meanwhile
// The pictures are taken as the stage has drawn them, and the last of each frame of the browser's is the one that is seen. The pane has another width with the panel beside it: they are laid on each other by the middle of
// the figure's world, and as high as the pane.

export const filmStage = (page, how) => page.evaluate(async (how) => {
  const o = window.orbiflow, S = o.stage, W = 420, own = {}, seen = [], frame = () => new Promise((r) => requestAnimationFrame(r));
  let n = 0;
  const still = () => {
    const c = S.canvas, k = document.createElement('canvas'), r = c.getBoundingClientRect(), q = S.project([0, 0, 0]) || { x: r.width / 2, y: r.height / 2 }, d = c.height / r.height, h = c.height;
    k.width = k.height = W; k.getContext('2d').drawImage(c, q.x * d - h / 2, q.y * d - h / 2, h, h, 0, 0, W, W);
    return k;
  };
  const read = (k) => k.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, W).data, pops = o.fidelity.get().pops;
  S.expose({ ...S.view });
  let was = read(still());
  // (a turn of the loop that draws nothing leaves the canvas bare, and is no picture)
  for (const name of ['tick', 'render']) { own[name] = S[name]; S[name] = (...a) => { const v = own[name].apply(S, a), pic = still(); seen.push({ n, pic, at: S.cuff().at }); return v; }; }
  o.setDecompose(how === 'on');
  for (const t0 = performance.now(); performance.now() - t0 < 1200;) { await frame(); n++; }
  Object.assign(S, own);
  const out = { cuffs: [], other: [], pops: o.fidelity.get().pops - pops };
  for (const [i, x] of seen.entries()) {
    if (seen[i + 1]?.n === x.n) continue;
    const now = read(x.pic);
    let on = 0, off = 0, any = false;
    for (let q = 0; q < now.length; q += 4) { if (now[q + 3]) any = true; if (now[q + 3] < 128 && was[q + 3] < 128) continue; on++; if (Math.abs(now[q] - was[q]) + Math.abs(now[q + 1] - was[q + 1]) + Math.abs(now[q + 2] - was[q + 2]) + Math.abs(now[q + 3] - was[q + 3]) > 48) off++; }
    if (!any) continue;
    out.cuffs.push(x.at); out.other.push(on ? off / on : 0); was = now;
  }
  return out;
}, how);
