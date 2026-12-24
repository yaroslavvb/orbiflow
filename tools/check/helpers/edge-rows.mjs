import { themeOf } from '../../../src/marks.js';

/** What the picture stands on by night and by day, for edgeRows. */
export const GROUNDS = [true, false].map((dark) => [1, 3, 5].map((i) => parseInt(themeOf(dark).ground.slice(i, i + 2), 16)));
/**
 * Given to a page whose clock the check turns (helpers/stepped.mjs), with GROUNDS: the outermost rows of the half-plane's picture and of the band's,
 * where their pieces grow small without end. They are read at the screen's own pixels, one row at a time from the edge inwards, as an
 * eye takes them (CIELAB, of the mean light of a row): what such a picture loses or gains there as a hand comes down is a strip a few
 * pixels high, and in a ring of helpers/ring-light.mjs, twenty of them to a picture, it is lost.
 *
 *   __edge.read()        { rows, bare, corner }: the colour of each of the first 24 rows, of the band's two edges the one below (upright:
 *                        the one on the right), and how much of the outer 8 px is the picture's bare ground, all along and in the last 60 px at either end
 *   __edge.way(paces)    a finger's stroke across the strip, `paces` px a frame, that stops, stays and lets go: { begins, ends, usual,
 *                        bare, corner, rest, off }: how much a row changed in the frame in which the exposure begins and in the one in which it
 *                        ends, and in the worst frame of the motion; the most ground in any frame; the rows at rest before, and how far those of
 *                        the still picture after it are from what the last moving one had
 */
export function edgeRows(grounds) {
  const S = window.__step, O = window.orbiflow, E = (window.__edge = {}), ROWS = 24;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const lab = (r, g, b) => { const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
  const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  let cv = null, cx = null;
  /** The `rows` outermost rows of the picture, the edge's own first, as the pane shows them: { d, long }, four bytes a pixel, a row after the other. */
  E.strip = (rows = ROWS) => {
    const st = document.getElementById('stage2'), box = st.getBoundingClientRect(), k = window.devicePixelRatio || 1, w = Math.round(box.width * k), h = Math.round(box.height * k), G = O.paintView().geom, upright = !!G.upright;
    const edge = Math.min(upright ? w : h, Math.round((G.chart === 'uhp' ? G.y0 : (upright ? G.cx : G.cy) + (G.S * Math.PI) / 2) * k)), long = upright ? h : w;
    if (!cv || cv.width !== long || cv.height !== rows) { cv = document.createElement('canvas'); cv.width = long; cv.height = rows; cx = cv.getContext('2d', { willReadFrequently: true }); }
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.fillStyle = getComputedStyle(document.body).backgroundColor; cx.fillRect(0, 0, long, rows);
    // (the edge comes to lie at the top, and the picture under it)
    if (upright) cx.setTransform(0, -1, 1, 0, 0, edge); else cx.setTransform(1, 0, 0, -1, 0, edge);
    for (const c of st.querySelectorAll('canvas')) {
      const cs = getComputedStyle(c), r = c.getBoundingClientRect(); if (cs.visibility === 'hidden' || cs.display === 'none' || !c.width || !c.height || r.width < 40) continue;
      cx.globalAlpha = Number(cs.opacity) || 0; cx.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k);
    }
    return { d: cx.getImageData(0, 0, long, rows).data, long, k };
  };
  E.read = () => {
    const { d, long, k } = E.strip(), rows = [], out = [0, 0, 0, 0], ends = 60 * k;
    for (let r = 0; r < ROWS; r++) {
      const s = [0, 0, 0];
      for (let q = 0; q < long; q++) {
        const i = 4 * (r * long + q); for (let c = 0; c < 3; c++) s[c] += LIN[d[i + c]];
        // (the last pixels are the line that the pane draws along its rim)
        if (r < 2 || r >= 8 * k) continue;
        const corner = q < ends || q >= long - ends, bare = grounds.some((g) => Math.abs(d[i] - g[0]) + Math.abs(d[i + 1] - g[1]) + Math.abs(d[i + 2] - g[2]) < 9);
        out[0]++; if (corner) out[2]++; if (bare) { out[1]++; if (corner) out[3]++; }
      }
      rows.push(lab(s[0] / long, s[1] / long, s[2] / long));
    }
    return { rows, bare: out[1] / out[0], corner: out[3] / out[2] };
  };
  const pane = () => document.getElementById(document.getElementById('stage2').dataset.pane === '1' ? 'p2' : 'c2');
  const hand = (type, x, y, down) => pane().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: down, pressure: down ? 0.5 : 0 }));
  E.way = async (paces) => {
    const box = pane().getBoundingClientRect(), upright = !!O.paintView().geom.upright, F = [], see = () => F.push({ ...E.read(), blur: !!(O.disc.blurInfo() || {}).blurActive, path: O.disc.renderPath() });
    let x = box.left + (upright ? 0.4 : 0.5) * box.width, y = box.top + 0.4 * box.height;
    see();
    await S.frame(() => hand('pointerdown', x, y, 1)); see();
    for (const p of paces) { if (upright) x += p; else y += p; await S.frame(() => hand('pointermove', x, y, 1)); see(); }
    for (let i = 0; i < 24; i++) { await S.frame(() => hand('pointermove', x, y, 1)); see(); }
    await S.frame(() => hand('pointerup', x, y, 0)); see();
    for (let i = 0; i < 24; i++) { await S.frame(); see(); }
    const worst = (a, b) => { let most = 0, row = 0; for (let r = 1; r < ROWS; r++) { const d = apart(a.rows[r], b.rows[r]); if (d > most) { most = d; row = r; } } return { most, row }; };
    const out = { begins: { most: 0 }, ends: { most: 0 }, usual: 0, bare: 0, corner: 0, blurred: F.filter((q) => q.blur).length, paths: [...new Set(F.map((q) => q.path))], rest: F[0].rows.map((c) => c[0]) };
    for (let i = 1; i < F.length; i++) {
      const d = worst(F[i - 1], F[i]), was = F[i - 1].blur, is = F[i].blur;
      if (was !== is) { const kind = is ? 'begins' : 'ends'; if (d.most > out[kind].most) out[kind] = d; } else if (is) out.usual = Math.max(out.usual, d.most); else out.still = Math.max(out.still || 0, d.most);
    }
    for (const q of F) { out.bare = Math.max(out.bare, q.bare); out.corner = Math.max(out.corner, q.corner); }
    out.rows = { first: F[0].rows.map((c) => c[0]), last: F[F.length - 1].rows.map((c) => c[0]) };
    return out;
  };
}
