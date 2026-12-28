

/**
 * The light of the ball over its ground, in the page: `all`, the mean over the ball; `rings`, the means over rings round the
 * far point, up to 0.03, 0.06, 0.12, 0.25 and 0.45 of the ball's radius from it, null where the picture has under 60 points
 * of one or less than half of it. The scrolls there are small, so each ring holds many, and the same pattern is as strong in each.
 * `ground`: [r, g, b], where the print paints one of its own; else the page's shows between its figures.
 */
export const ballLight = (page, k = 0.5, ground = null) => page.evaluate(([k, own]) => {
  const g = window.__ink.grab(k), p = window.orbiflow.paintView(), R = p.euclidGeom.riemannView, box = document.getElementById('stage2').getBoundingClientRect(), cv = document.getElementById('c2').getBoundingClientRect();
  const cx = k * (p.cx + cv.left - box.left), cy = k * (p.cy + cv.top - box.top), rad = k * p.Rpx, fx = cx - rad * R[2], fy = cy + rad * R[5], to = [0.03, 0.06, 0.12, 0.25, 0.45];
  const lin = (c) => (c <= 10.31 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4), bg = own || (getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [19, 19, 23]).map(Number), ground = 0.2126 * lin(bg[0]) + 0.7152 * lin(bg[1]) + 0.0722 * lin(bg[2]);
  const n = to.map(() => 0), s = to.map(() => 0); let N = 0, T = 0;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > (0.97 * rad) ** 2) continue;
    const j = 3 * (y * g.w + x), v = 0.2126 * g.o[j] + 0.7152 * g.o[j + 1] + 0.0722 * g.o[j + 2] - ground, d = Math.hypot(x + 0.5 - fx, y + 0.5 - fy) / rad; N++; T += v;
    if (R[8] < 0) for (let t = 0; t < to.length; t++) if (d < to[t]) { n[t]++; s[t] += v; break; }
  }
  return { zoom: window.orbiflow.state().zoom, all: N ? T / N : 0, rings: to.map((d, t) => (n[t] < Math.max(60, 0.5 * Math.PI * rad * rad * (d * d - (t ? to[t - 1] : 0) ** 2)) ? null : s[t] / n[t])), far: [fx / k, fy / k] };
}, [k, ground]);

/**
 * How even that light is: `even`, the light of rings round the far point, up to 0.03, 0.06, 0.12, 0.25, 0.45 and 0.8 of the ball's
 * radius from it, each beside the whole ball's, with the ball's own shade taken out (gl-utils.js, GLOBE_SHADE_GLSL): 1 where a
 * print is as strong as everywhere. null where the picture has under 60 points of a ring. `rim` (the projective disc, where
 * infinity is the whole circle): the same of the rings from 0.75, 0.85 and 0.92 of the radius to 0.85, 0.92 and 0.97.
 * `keep`: this picture is kept, and `over`: what is asked is the light that has come over the one kept, as it is: the marks'.
 */
export const ballEven = (page, { k = 0.5, keep = false, over = false } = {}) => page.evaluate(({ k, keep, over }) => {
  const g = window.__ink.grab(k), p = window.orbiflow.paintView(), R = p.euclidGeom.riemannView, box = document.getElementById('stage2').getBoundingClientRect(), cv = document.getElementById('c2').getBoundingClientRect(), was = over ? window.__ballWas : null, round = p.chart === 'riemann';
  if (keep) window.__ballWas = g;
  const cx = k * (p.cx + cv.left - box.left), cy = k * (p.cy + cv.top - box.top), rad = k * p.Rpx, fx = cx - rad * R[2], fy = cy + rad * R[5], to = round ? [0, 0.03, 0.06, 0.12, 0.25, 0.45, 0.8] : [0.75, 0.85, 0.92, 0.97];
  const n = to.map(() => 0), s = to.map(() => 0), sh = to.map(() => 0); let N = 0, T = 0, TS = 0;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const ux = (x + 0.5 - cx) / rad, uy = (cy - y - 0.5) / rad, r2 = ux * ux + uy * uy; if (r2 > 0.94) continue;
    const j = 3 * (y * g.w + x), v = 0.2126 * (g.o[j] - (was ? was.o[j] : 0)) + 0.7152 * (g.o[j + 1] - (was ? was.o[j + 1] : 0)) + 0.0722 * (g.o[j + 2] - (was ? was.o[j + 2] : 0));
    const shade = round && !was ? (0.8 + 0.24 * Math.min(1, Math.max(0, 0.32 + 0.62 * Math.sqrt(1 - r2) + 0.14 * (uy - ux)))) ** 2.2 : 1, d = round ? Math.hypot(x + 0.5 - fx, y + 0.5 - fy) / rad : Math.sqrt(r2);
    N++; T += v; TS += shade;
    if (round && R[8] >= 0) continue;
    for (let t = 1; t < to.length; t++) if (d >= to[t - 1] && d < to[t]) { n[t]++; s[t] += v; sh[t] += shade; break; }
  }
  return { zoom: window.orbiflow.state().zoom, path: window.orbiflow.disc.renderPath(), light: N ? T / N : 0, even: to.slice(1).map((_, i) => (n[i + 1] < 60 ? null : s[i + 1] / sh[i + 1] / (T / TS))) };
}, { k, keep, over });
