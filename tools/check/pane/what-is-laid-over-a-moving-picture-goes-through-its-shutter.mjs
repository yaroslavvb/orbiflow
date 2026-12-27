import { section, errors, ok } from '../harness.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- his note of Sat 26 Dec 2026, 13:41: "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?" Over a print that its painter had exposed the pane laid its names, what is
// chosen, the cut to come, the ticks of a waist, the numbers of high orders and the rim as they stand (request r6 of Sun 13 Dec asked for it by the list). They go through the shutter of what is lit over the
// pattern now (src/pane-shutter.js). In every chart, without a page: test/pane-shutter.test.js.
/** In the page: a hand's way, and at its end what lies over the picture beside the mean, as light, of the pictures that the same hand has when it holds still at places along the last of that way. */
function handOver() {
  const S = window.__step, O = window.orbiflow, D = O.disc, c2 = document.getElementById('c2'), K = window.__ink, k = Math.round(window.devicePixelRatio), st = () => O.model().st;
  // (while it holds still no name is picked anew)
  const paneDraw = D.draw; let hold = false;
  D.draw = (o) => { if (hold) o.rest = false; return paneDraw.call(D, o); };
  const pose = () => [...st().view, 3 * Math.log(D.zoom), ...D.viewOffset().map((v) => 3 * v), ...(st().peircePan || [0, 0]), ...D.riemannView], gap = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  /** The 2D canvas's own pixels. */
  const over = () => { const c = document.createElement('canvas'); c.width = c2.width; c.height = c2.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(c2, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
  window.__laidOver = async ({ by = [8, 5], zoom = 0, n = 6, N = 12 }) => {
    const r = c2.getBoundingClientRect(), at = { x: r.left + 0.42 * r.width, y: r.top + 0.58 * r.height }, X = at.x, Y = at.y;
    const hand = (type, down) => c2.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: at.x, clientY: at.y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
    const wheel = () => c2.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, deltaY: zoom, deltaMode: 0, ctrlKey: true }));
    const settle = async () => { let a = pose(); for (let i = 0; i < 60; i++) { await S.frames(2); const b = pose(); if (gap(a, b) < 1e-7) return; a = b; } };
    /** The hand at the place u of its way, in pictures from its beginning; or, for a wheel, the zoom that the picture had there. */
    const zooms = [D.zoom], to = async (u) => {
      if (zoom) { const i = Math.max(0, Math.min(n - 1, Math.floor(u))); O.setZoom(zooms[i] * (zooms[i + 1] / zooms[i]) ** (u - i), true); } else { at.x = X + u * by[0]; at.y = Y + u * by[1]; await S.frame(() => hand('pointermove', 1)); }
      await settle();
    };
    hold = false; O.motion.set({ shutter: 2 }); await S.frames(4); if (!zoom) await S.frame(() => hand('pointerdown', 1));
    const way = [];
    for (let i = 1; i <= n; i++) { await S.frame(() => { if (zoom) wheel(); else { at.x = X + i * by[0]; at.y = Y + i * by[1]; hand('pointermove', 1); } }); way.push(pose()); zooms.push(D.zoom); }
    const info = O.motion.blurInfo() || {}, shown = K.grab(k), steps = Math.max(1, info.blurSteps || 1), soft = steps - 1, last = way.length - 1;
    // (the picture follows the hand by a little: which places of the hand the last pictures were at)
    hold = true; O.motion.set({ shutter: 0 }); await settle();
    const grid = []; if (!zoom) for (let i = 0; i <= 12; i++) { const u = n - (i / 12) * Math.min(n, 4 + steps); await to(u); grid.push([u, pose()]); }
    const placeOf = (Q) => { let best = Infinity, u = 0; for (let i = 0; i + 1 < grid.length; i++) { const [u0, A] = grid[i], [u1, B] = grid[i + 1], d = A.map((v, q) => B[q] - v), t = Math.max(-0.05, Math.min(1.05, Q.reduce((s, v, q) => s + (v - A[q]) * d[q], 0) / (d.reduce((s, v) => s + v * v, 0) || 1))), off = gap(Q, A.map((v, q) => v + t * d[q])); if (off < best) { best = off; u = u0 + t * (u1 - u0); } } return u; };
    const us = way.map((Q, i) => (zoom ? i + 1 : i >= last - Math.ceil(steps) ? placeOf(Q) : 0)), ease = (x) => { const e = Math.min(1, soft); return !(x > 0) ? 0 : x >= 1 + e ? 1 : x < e ? (x * x) / (2 * e) : x <= 1 ? x - 0.5 * e : 1 - (1 + e - x) ** 2 / (2 * e); };
    const mean = new Float32Array(shown.o.length), laid = new Uint8Array(shown.w * shown.h);
    let sharp = null, stands = null;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * steps, b = ((i + 1) / N) * steps, s = i === N ? 0 : (a + b) / 2, w = i === N ? 0 : ease(b) - ease(a), j = Math.min(last - 1, Math.floor(s));
      await to(us[last - j] + (s - j) * (us[last - j - 1] - us[last - j]));
      const G = K.grab(k), C = over(); for (let p = 0; p < laid.length; p++) if (C[4 * p + 3] > 10) laid[p] = 1;
      if (i === N) { sharp = G; stands = C; } else for (let q = 0; q < mean.length; q++) mean[q] += w * G.o[q];
    }
    // (and the page as it is again, at the place where the last picture was: the picture that a hand leaves when it holds still has nothing of the motion on it)
    O.motion.set({ shutter: 2 }); if (!zoom) { await to(us[last] - 1); await to(us[last]); }
    const rest = over(); let left = 0; for (let p = 0; p < rest.length; p += 4) if (Math.abs(rest[p] - stands[p]) + Math.abs(rest[p + 1] - stands[p + 1]) + Math.abs(rest[p + 2] - stands[p + 2]) + Math.abs(rest[p + 3] - stands[p + 3])) left++;
    if (!zoom) await S.frame(() => hand('pointerup', 0)); hold = false; await S.frames(30);
    const off = (P) => { let e = 0, m = 0, l = 0, l0 = 0; for (let p = 0; p < laid.length; p++) if (laid[p]) for (let q = 3 * p; q < 3 * p + 3; q++) { e += (P.o[q] - mean[q]) ** 2; l += P.o[q]; l0 += mean[q]; m++; } return [100 * Math.sqrt(e / (m || 1)), 100 * (l / (l0 || 1) - 1), m / 3]; }, [is, light, px] = off(shown);
    return { blur: !!info.blurActive, is, light, px, sharp: off(sharp)[0], left };
  };
}

section('what the pane lays over a moving picture goes through that picture\'s shutter: the names, what is chosen, the cut to come, a waist\'s ticks, a ring\'s number, in the plane, on the round charts and on a ball, under a drag and a zoom ("I thought there was a shared way of doing motion blur, or why do I keep finding new cases?")', async () => {
  const err0 = errors.length, far = [], dirty = [], seen = [], n1 = (v) => v.toFixed(1);
  const { ctx, page } = await stepped('k=3333&print=pebbles&dec=1&marks=1&theme=dark', 'ipad-chrome');
  await page.evaluate(handOver);
  for (const [what, hash, picks = [], how = {}] of [
    ['names', 'k=3333&chart=disc&print=pebbles'], ['two chosen and the cut to come', 'k=3333&chart=disc&print=pebbles', [0, 1]], ['two chosen, slowly', 'k=3333&chart=disc&print=quotient', [0, 1], { by: [4, 2] }], ['two chosen, by day', 'k=2222&chart=plane&print=pebbles&theme=light', [0, 1]],
    ['two chosen', 'k=2222&chart=proj&print=pebbles', [0, 1]], ['two chosen', 'k=2222&chart=riemann&print=pebbles', [0, 1]], ['an end of the handle chosen', 'k=o2&chart=disc&print=pebbles', [1]], ['two chosen', 'k=3333&chart=klein&print=pebbles', [0, 1]], ['a waist\'s ticks', 'k=ff&chart=disc&print=chain'], ['a ring\'s number', 'k=2,3,13&chart=disc&print=pebbles', [2]],
    ['names', 'k=532&chart=globe&print=pebbles'], ['names', 'k=532&chart=peirce&print=quotient'], ['names, a zoom', 'k=3333&chart=disc&print=pebbles', [], { zoom: -10 }], ['two chosen, a zoom', 'k=2222&chart=riemann&print=pebbles', [0, 1], { zoom: -10 }],
  ]) {
    await standAt(page, `${hash}&dec=1&marks=1${/theme=/.test(hash) ? '' : '&theme=dark'}`);
    await page.evaluate(async (picks) => { const S = window.__step, O = window.orbiflow; for (const i of picks) { const f = O.state().feats[i]; O.choose(f[0] === 'f' ? { f: Number(f.slice(1)) } : { c: Number(f.slice(1, -1)), s: f.endsWith('-') ? 0 : 1 }); await S.frames(20); } await S.frames(40); await S.breathe(); }, picks);
    const r = await page.evaluate((how) => window.__laidOver(how), how), line = `${hash.replace(/k=|&?(chart|print|theme)=/g, ' ').trim()}, ${what}: ${n1(r.is)} of ${n1(r.sharp)}, light ${n1(r.light)} %`;
    seen.push(line);
    if (!(r.blur && r.px > 1500 && r.sharp > 4 && r.is < 0.45 * r.sharp && Math.abs(r.light) < 20)) far.push(`${line}${r.blur ? '' : ', no blur'}, ${Math.round(r.px)} px of it`);
    if (r.left) dirty.push(`${line}: ${r.left} px`);
  }
  await ctx.close();
  ok(!far.length, 'over what is laid there a picture in the midst of its motion is less than half as far from the mean of the sharp ones along the way as a sharp one is, and has its light (% of white, root mean square)', `(${(far.length ? far : seen).join('; ')})`);
  ok(!dirty.length, 'and when the hand holds still it is what a page without a shutter lays, to the pixel', dirty.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 45);
