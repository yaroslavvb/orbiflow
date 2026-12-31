// _pixel-pane.js — the shutter of the prints that are worked out at every pixel (src/pixel-print.js), run whole in plain Node: the renderer itself over a card that works out each pass of its blur by the shaders' own words (_glsl-card.js), and a
// sharp picture that a formula tells. So a picture in the midst of a motion is held against the mean of that picture along the way that it came (pixel-soft-end.test.js).
//
//   pixelPane({ W, H, light, … })                          the renderer: draw(args), light(x, y), passes
//   hypMotion(chart, X), flatMotion(chart, …), ballMotion(chart, …)   an even motion of a chart: the n-th picture of it as the renderer is told of it, and where what stood at a pixel so many steps ago stands now, by the page's own maps
//   takeSteps(pane, motions, …)                            some pictures of motions, one after another
import { createPixelPrint } from '../src/pixel-print.js';
import { momentsOf } from '../src/pixel-shutter.js';
import { apply3, lightIn, lightOut, mul3, rodrigues } from '../src/gl-math.js';
import { chartGeom, project, unproject } from '../src/chart.js';
import { apply, inv, mul } from '../src/hyp.js';
import { enterDeepFromChart, stepDeepZoom } from '../src/hyp-deep-zoom.js';
import { setRingRound } from '../src/ring-chart.js';
import { defaultRiemannView, euclidChartGeom, projectEuclid, unprojectEuclid } from '../src/euclid-chart.js';
import { isSheetChart, projectSphere, sheetScreen, sphereChartGeom, unprojectSphere } from '../src/sphere-chart.js';
import { psuToSO21Mat } from '../src/fidelity-math.js';
import { genExp } from '../src/vendor/motion/motion-60hz.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { createMockGl } from './_gl-mock.js';
import { shader } from './_glsl-card.js';

const isBlur = (text) => text.includes('uniform sampler2D uShutTex;'), byColumns = (v) => [0, 3, 6].map((c) => Array.from(v.slice(c, c + 3))), byFours = (v) => Array.from({ length: v.length / 4 }, (_, i) => Array.from(v.slice(4 * i, 4 * i + 4)));
/** What one pass of the blur is told of so many equal moments of a whole step, beside a zoom by `grown`: for a test that runs its shader by itself. */
export const evenTaps = (taps, grown = 0) => ({ uTaps: taps, uTap: byFours(momentsOf({ open: 1, taps }, grown)) });

/**
 * `light(x, y)`: how light the sharp picture is at a place of the window, css px; that is light, 0 to 1, and not the number that is stored. `texels`: its pictures have the canvas's own texels, of eight bits, and are read softly between them, as
 * a card's are; else each is as fine as one asks.
 *   draw(args)     a frame, 60 to a second -> what the renderer says of it
 *   light(x, y)    what stands on the canvas then
 *   passes         that frame's draws of the blur: { u: what each was told, reads: how many looks one pixel of it takes }
 */
export function pixelPane({ W, H, dpr = 1, light, texels = false }) {
  const realNow = Object.getOwnPropertyDescriptor(performance, 'now'), passes = [], bound = [];
  let prog = null, unit = 0, into = null, size = [1, 1], shown = null, clock = 5000;
  const keep = (n) => (loc, ...v) => { if (loc) (loc.p.told ||= {})[loc.name] = n === 1 ? v[0] : v; };
  /** A picture of w by h, of a function of the place (u, v from 0 to 1, v up). */
  const picture = (at, [w, h]) => {
    if (!texels) return at;
    const has = new Map(), texel = (i, j) => { const x = Math.min(w - 1, Math.max(0, i)), y = Math.min(h - 1, Math.max(0, j)), key = y * w + x; let t = has.get(key); if (!t) has.set(key, t = at([(x + 0.5) / w, (y + 0.5) / h]).map((c) => Math.round(255 * c) / 255)); return t; };
    return ([u, v]) => { const x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, [a, b, c, d] = [texel(i, j), texel(i + 1, j), texel(i, j + 1), texel(i + 1, j + 1)]; return a.map((_, k) => (1 - g) * ((1 - f) * a[k] + f * b[k]) + g * ((1 - f) * c[k] + f * d[k])); };
  };
  const { gl } = createMockGl({
    shaders: null, ext: 'parallel', own: ({ shaderSource, attachShader, ...base }) => ({
      shaderSource: (s, text) => { s.text = text; shaderSource(s, text); }, attachShader: (p, s) => { (p.texts ||= []).push(s.text); attachShader(p, s); }, useProgram: (p) => { prog = p; },
      activeTexture: (n) => { unit = n - base.TEXTURE0; }, bindTexture: (_, tex) => { bound[unit] = tex; }, bindFramebuffer: (_, f) => { into = f; }, framebufferTexture2D: (_, at, kind, tex) => { if (into) into.tex = tex; }, viewport: (x, y, w, h) => { size = [w, h]; },
      uniform1i: keep(1), uniform1f: keep(1), uniform2f: keep(2), uniform3f: keep(3), uniform4f: keep(4), uniform4fv: (loc, v) => keep(1)(loc, byFours(v)), uniformMatrix3fv: (loc, _, v) => keep(1)(loc, byColumns(v)),
      drawArrays() {
        const text = prog.texts.find((t) => isBlur(t)), [w, h] = size;
        let made;
        if (text) {
          const told = { ...prog.told, uShutTex: bound[prog.told.uShutTex || 0].at }, pass = { u: told, onto: into ? 'a picture' : 'the canvas', size, reads: 0 };
          passes.push(pass);
          let sh = null;
          made = ([u, v]) => { if (!sh) { sh = shader(text); let n = 0; sh.set({ ...told, uShutTex: (uv) => { n++; pass.reads = n; return told.uShutTex(uv); } }); sh.fresh = () => { n = 0; }; } sh.fresh(); return sh.run({ gl_FragCoord: [u * w, v * h, 0, 1] })?.o || [0, 0, 0, 0]; };
        } else made = ([u, v]) => { const c = lightOut(light(u * W, (1 - v) * H)); return [c, c, c, 1]; };
        const at = picture(made, size);
        if (into) into.tex.at = at; else shown = at;
      },
    }),
  });
  const canvases = [], page = swapGlobals({ document: { createElement: () => { const c = fakeCanvas({ gl, className: '' }); canvases.push(c); return c; } } });
  performance.now = () => clock;
  const print = createPixelPrint({ parentElement: { insertBefore() {} } }, {}, { context: 'fields', css: 'x', label: 'x', word: 'x', title: 'x', sources: { H: 'the picture', E: 'the picture', S: 'the picture' }, takes: () => true, part: () => ({ rows: [], bind() {}, tell: () => ({}) }) });
  print.setVisible(true);
  return {
    print, passes, wait: (ms) => { clock += ms; }, light: (x, y) => lightIn(shown([x / W, 1 - y / H])[0]),
    draw(args) { clock += 1000 / 60; passes.length = 0; if (!print.render({ W, H, dpr, dark: true, set: {}, tier: 0, ...args })) throw new Error('it was not drawn'); return print.stats(); },
    restore() { if (realNow) Object.defineProperty(performance, 'now', realNow); else delete performance.now; page.restore(); },
  };
}

// ---- motions of a chart. Each: { W, H, domain, view(n), pose(n): where the picture n stands, before(n): where it stood a step before, as fluid-shutter.js tells it, went(x, y, u, n): where what stood at the pixel u steps before is now, or null }

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], listed = (make, all) => (n) => { while (all.length <= n) all.push(make(all.at(-1))); return all[n]; };
/** A chart of the hyperbolic plane under the even motion X (a generator, for a step). `zoom`: so many times in, `aside` of the middle (in the rim's radii); `deep`: the same past 16 times. */
export function hypMotion(chart, X, { W = 900, H = 640, zoom = 1, deep = 0, aside = [0, 0] } = {}) {
  if (chart === 'ring') setRingRound(2.4, 3);
  let G = chartGeom(chart, W, H, 0, deep ? 16 : zoom, W, ...aside.map((v) => -(deep ? 16 : zoom) * 0.47 * Math.min(W, H) * v));
  if (deep) { let d = enterDeepFromChart(G, W, H, Math.log(16)).deep; while (d.logZ < Math.log(deep) - 1e-9) d = stepDeepZoom(d, W, H, Math.min(0.4, Math.log(deep) - d.logZ), W / 2, H / 2, G.RpxBase, G.SBase).deep; G = { ...G, deep: d }; }
  const by = (u) => psuToSO21Mat(genExp(X, u)), at = listed((M) => mul(M, inv(by(1))), [I3]);
  return { chart, W, H, G, domain: { kind: 'H', walls: [] }, view: () => ({ chart, geom: G }), pose: (n) => ({ kind: 'H', M: at(n) }), before: (n) => ({ M: at(n - 1) }), went(x, y, u) { const p = unproject(G, x, y)?.p, q = p && project(G, apply(by(u), p)); return q && Number.isFinite(q[0] + q[1]) ? q : null; } };
}
const affine = (a, [cx, cy], [tx, ty]) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, cx - c * cx + s * cy + tx, s, c, cy - s * cx - c * cy + ty]; };
const after = ([a, b, x, c, d, y], [p, q, r, s, t, w]) => [a * p + b * s, a * q + b * t, a * r + b * w + x, c * p + d * s, c * q + d * t, c * r + d * w + y], undo = ([a, b, x, c, d, y]) => { const l = a * d - b * c; return [d / l, -b / l, (b * y - d * x) / l, -c / l, a / l, (c * x - a * y) / l]; };
/** A flat chart: its plane turned by `turn` about the place `about` a step, or slid by `slide` (the plane's own units); or Riemann's sphere turned by the vector `ball` (radians, as it is seen). */
export function flatMotion(chart, { turn = 0, about = [0, 0], slide = [0, 0], ball = null }, { W = 900, H = 640, zoom = 1, scaleE = 100 } = {}) {
  const subtype = chart === 'ring' ? 'frieze' : 'wallpaper', isBall = chart === 'riemann' || chart === 'inverted', part = (u) => affine(turn * u, about, slide.map((v) => v * u));
  const at = listed((V) => after(V, undo(part(1))), [affine(0, [0, 0], [0, 0])]), views = listed((R) => (ball ? mul3(rodrigues(...ball), R) : R), [isBall ? defaultRiemannView(subtype, chart) : null]), geom = (n) => euclidChartGeom(chart, W, H, { subtype, zoom, scaleE, riemannView: views(n) });
  return {
    chart, W, H, G: geom(0), domain: { kind: 'E', walls: [], inv: [1, 0, 0, 1], e1: [1, 0], e2: [0, 1], frieze: subtype === 'frieze', stripHalf: 1.5 }, view: (n) => { const Ge = geom(n); return { chart, euclidGeom: Ge, cx: Ge.cx, cy: Ge.cy, Rpx: Ge.Rpx, scaleE: Ge.scaleE || scaleE }; },
    pose: (n) => ({ kind: 'E', Vi: at(n) }), before: (n) => ({ kind: 'E', Vi: at(n - 1), riemannView: views(n - 1) }),
    went(x, y, u, n) {
      const G = geom(n), onScreen = (q) => (q && Number.isFinite(q[0] + q[1]) ? q : null);
      if (ball) { const p = [(x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx], r2 = p[0] ** 2 + p[1] ** 2, q = r2 < 0.995 && apply3(rodrigues(...ball.map((v) => v * u)), [...p, Math.sqrt(1 - r2)]); return q && q[2] > 0.05 ? [G.cx + q[0] * G.Rpx, G.cy - q[1] * G.Rpx] : null; }
      const p = unprojectEuclid(G, x, y), w = p && (p.p || p), [a, b, tx, c, d, ty] = part(u); return w && onScreen(projectEuclid(G, [a * w[0] + b * w[1] + tx, c * w[0] + d * w[1] + ty, 1]));
    },
  };
}
/** A chart of the ball, turned by the vector `ball` a step (radians, as it is seen); or a sheet, slid by `slide` (its own unit). */
export function ballMotion(chart, { ball = [0, 0, 0], slide = [0, 0] }, { W = 900, H = 640, zoom = 1 } = {}) {
  const at = listed((V) => mul3(rodrigues(...ball), V), [rodrigues(0.3, -0.4, 0.2)]), pan = (n) => slide.map((v) => 0.1 + v * n), geom = (n) => sphereChartGeom(chart, W, H, pan(n), zoom), turns = Math.hypot(...ball) > 0;
  return {
    chart, W, H, G: geom(0), domain: { kind: 'S', walls: [] }, view: (n) => ({ chart, sphereGeom: geom(n) }), pose: (n) => ({ kind: 'S', view: at(n) }), before: (n) => ({ view: at(n - 1), peircePan: pan(n - 1) }),
    went(x, y, u, n) {
      const G = geom(n), p = turns && unprojectSphere(G, x, y), on = (k) => apply3(rodrigues(...ball.map((v) => v * k)), p.p || p);
      if (!turns) return [x + u * slide[0] * G.S, y - u * slide[1] * G.S];
      if (!p) return null;
      if (!isSheetChart(chart)) { const q = projectSphere(G, on(u)); return q && Number.isFinite(q[0] + q[1]) && !(chart === 'globe' && on(u)[2] < 0.05) ? q : null; }
      // (a sheet shows the ball again and again: from place to place by small parts of the way, each the nearest one)
      let near = [x, y]; for (let k = 1; k <= 24 && near; k++) near = sheetScreen(G, on((u * k) / 24), near); return near;
    },
  };
}

/** The pictures of a motion from `from` on, `many` of them, as the page's loop hands them to the renderer: a shutter of two frames, all of the step exposed. -> what the renderer says of the last. `zoom(n)`: a zoom beside it, as fluid-shutter.js tells it. */
export function takeSteps(pane, motion, { from = 1, many = 4, tier = 0, zoom = null, shut = {} } = {}) {
  let said = null;
  for (let n = from; n < from + many; n++) said = pane.draw({ domain: motion.domain, view: motion.view(n), picToDom: motion.pose(n), tier, shut: { open: 2, exposed: 1, taps: 8, shutter: 2, before: { ...motion.before(n), ...zoom?.(n) }, ...shut } });
  return said;
}
