// open-hand.mjs — a hand on what Unfold has laid open, for the sections that ask what it does there: the hands themselves, frame by frame, where the picture stands then, and how much of it is in the pane.
import { PLANES, mul } from '../../../src/three-planes.js';

/** What the check has of its own on the page: the frame that the stage was last told, the addresses that were written too soon, the hands, and what is seen round a place. */
export const prepare = (page) => page.evaluate(() => {
  const O = window.orbiflow, S = O.stage, D = window.__step, H = (window.__hand = { told: null, down: false, soon: 0 }), tell = S.setTorusUnfold, write = history.replaceState;
  S.setTorusUnfold = (f) => { H.told = f; return tell(f); };
  history.replaceState = function (...a) { if (H.down || O.disc.moving()) H.soon++; return write.apply(this, a); };
  const box = () => S.canvas.getBoundingClientRect();
  // (where the picture has its middle with no hand in it. On the plane a hand takes that along)
  H.middle = () => { const b = box(), o = S.spot([0, 0]); if (o && !H.told?.hand) H.mid = [b.left + o.x, b.top + o.y]; return H.mid; };
  // (spots: where the stage has three places of the flat picture, px of the window. by: what the hand has done with the Pattern, as the stage was told it; eye: where the eye's own way has the tile by now, and goes: where the Pattern had it)
  H.stands = () => {
    const b = box(), f = H.told, kind = O.model().kind, spots = [[0, 0], [1, 0], [0, 1]].map((p) => S.spot(p)).map((s) => s && [b.left + s.x, b.top + s.y]);
    return { kappa: { H: 1, E: 0, S: -1 }[kind], pole: f?.shape?.pole ?? 1, by: Array.from(f?.hand?.by ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]), eye: kind === 'H' && f?.shape?.goes ? [f.shape.camera(f.tile), f.shape.goes].map((M) => Array.from(M)) : null, spots, zoom: O.state().zoom, level: O.disc.euclidSubtype === 'frieze', point: !!O.model().st.rosette && O.model().st.rosette !== '.', none: !f?.hand, moving: O.disc.moving(), view: Array.from(O.model().st.view) };
  };
  const send = (el, type, [x, y], more) => { H.down = type !== 'pointerup'; el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, ...more })); };
  /** One pointer along `way`, a place in each frame; then held for so many. */
  H.stroke = async (way, { mouse = false, hold = 0, up = true } = {}) => {
    const el = document.elementFromPoint(...way[0]), more = mouse ? { pointerType: 'mouse', pointerId: 1 } : {};
    await D.frame(() => send(el, 'pointerdown', way[0], more));
    for (const at of way.slice(1)) await D.frame(() => send(el, 'pointermove', at, more));
    if (hold) await D.frames(hold);
    H.lift = () => send(el, 'pointerup', way.at(-1), more);
    if (up) await D.frame(H.lift);
  };
  /** Two fingers, which part (or, from `wide` to `to` px off, come together), turn and go on together; then held. */
  H.two = async ([x, y], [dx, dy], { n = 14, hold = 30, wide = 46, to = 68, turn = 0.35 } = {}) => {
    const el = document.elementFromPoint(x, y), of = (s) => { const a = 0.4 + turn * s, r = wide + (to - wide) * s, c = [x + dx * s, y + dy * s]; return [1, -1].map((k) => [c[0] + k * r * Math.cos(a), c[1] + k * r * Math.sin(a)]); }, ids = [{ pointerId: 7 }, { pointerId: 8, isPrimary: false }];
    await D.frame(() => of(0).forEach((at, i) => send(el, 'pointerdown', at, ids[i])));
    for (let i = 1; i <= n; i++) await D.frame(() => of(i / n).forEach((at, k) => send(el, 'pointermove', at, ids[k])));
    await D.frames(hold);
    H.lift = () => of(1).forEach((at, i) => send(el, 'pointerup', at, ids[i]));
  };
  H.wheel = async ([x, y], [dx, dy], n) => { const el = document.elementFromPoint(x, y); for (let i = 0; i < n; i++) await D.frame(() => el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, deltaX: dx, deltaY: dy, ...(dx ? {} : { wheelDeltaY: -120 * Math.sign(dy) }) }))); };

  // ---- the picture itself, read in the task that draws it
  const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true }), ground = getComputedStyle(document.documentElement).getPropertyValue('--ground').trim();
  function light(x, y, r) {
    S.dropLast?.(); S.render(performance.now());
    const b = box(), k = S.canvas.width / b.width, n = 2 * r;
    cv.width = cv.height = n; g.fillStyle = ground; g.fillRect(0, 0, n, n); g.drawImage(S.canvas, (x - b.left - r) * k, (y - b.top - r) * k, n * k, n * k, 0, 0, n, n);
    const { data: d } = g.getImageData(0, 0, n, n), out = new Float32Array(n * n);
    for (let i = 0; i < out.length; i++) out[i] = d[4 * i] + d[4 * i + 1] + d[4 * i + 2];
    return { n, at: (i, j) => out[j * n + i] };
  }
  /** Of the places about one, that round which the picture says the most of where it is: where it changes both ways. */
  H.telling = ([x, y], far, r = 9) => {
    const L = light(x, y, far + r + 1), c = far + r + 1;
    let best = -1, at = [x, y];
    for (let v = -far; v <= far; v += 4) for (let u = -far; u <= far; u += 4) {
      let xx = 0, yy = 0, xy = 0;
      for (let j = -r; j < r; j += 2) for (let i = -r; i < r; i += 2) { const p = c + u + i, q = c + v + j, a = L.at(p + 1, q) - L.at(p - 1, q), b = L.at(p, q + 1) - L.at(p, q - 1); xx += a * a; yy += b * b; xy += a * b; }
      const least = (xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy);
      if (least > best) { best = least; at = [Math.round(x + u), Math.round(y + v)]; }
    }
    H.kept = { L: light(...at, r), r };
    return at;
  };
  /** How much of the picture round a place is another than what was kept, of all that it had to say (0: none): it may lie a px beside it. */
  H.other = ([x, y]) => {
    const { L: A, r } = H.kept, B = light(x, y, r + 1), n = 2 * r;
    let mean = 0, all = 0, least = Infinity;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) mean += A.at(i, j) / (n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) all += (A.at(i, j) - mean) ** 2;
    for (let v = 0; v <= 2; v++) for (let u = 0; u <= 2; u++) { let e = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) e += (A.at(i, j) - B.at(i + u, j + v)) ** 2; least = Math.min(least, e); }
    return least / Math.max(1, all);
  };
  /** How much there is of it in the pane, px² of the window: what the stage has something on, but for what the panel and the strip of keys lie over. less: and but for so much along each edge, of half the pane's shorter side */
  H.clear = () => { const b = box(), app = document.querySelector('main.app')?.getBoundingClientRect(), right = document.documentElement.classList.contains('bleed') && app?.left > b.left + 1 ? Math.min(b.right, app.left) : b.right; return { left: b.left, top: b.top, right, bottom: b.bottom - 0.08 * b.height }; };
  H.inSight = (less = 0) => { let { left, top, right, bottom } = H.clear(); const by = (less * Math.min(right - left, bottom - top)) / 2, b = box(); left += by; top += by; right -= by; bottom -= by; const k = S.canvas.width / b.width, w = Math.round((right - left) / 6), h = Math.round((bottom - top) / 6); S.dropLast?.(); S.render(performance.now()); cv.width = w; cv.height = h; g.clearRect(0, 0, w, h); g.drawImage(S.canvas, (left - b.left) * k, (top - b.top) * k, (right - left) * k, (bottom - top) * k, 0, 0, w, h); const { data: d } = g.getImageData(0, 0, w, h); let on = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) on++; return 36 * on; };
});
export const frames = (page, n) => page.evaluate((n) => window.__step.frames(n).then(() => 0), n);
export const hand = (page, what, ...a) => page.evaluate(([what, a]) => window.__hand[what](...a), [what, a]);
/** (by, from here on: what has become of the picture as it is seen. In the hyperbolic plane that is the Pattern through the rest of the eye's own way: printed-unfold.js, eyeLeft) */
export const stands = async (page) => { const s = await hand(page, 'stands'); return s.eye ? { ...s, by: mul(mul(s.eye[0], PLANES[1].inv(s.eye[1])), s.by) } : s; };
/** The way of Unfold at that place, all of its opening made, and the picture at rest there. */
export async function lies(page, j) {
  await page.evaluate((j) => { const U = window.orbiflow.unfold; if (U.state().open) U.to(j); else U.open(j); }, j);
  for (let k = 0; k < 40; k++) { await frames(page, 10); if (await page.evaluate((j) => { const u = window.orbiflow.unfold.state(), f = window.__hand.told; return u.open && u.drawn && !u.playing && Math.abs(u.j - j) < 1e-9 && (j < 0.5 || f?.t === 0); }, j)) break; }
  await frames(page, 45);
}
