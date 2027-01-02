// For the bench (bench.mjs): one still at a time in a browser without a window, and the numbers behind the page's table.
import { I3, ORIGIN, apply, mul, placeOf } from '../mini/math.js';
import { catalog } from '../mini/catalog.js';
import { surface } from '../mini/surface.js';
import { CUSP, standing } from './sites.js';
import { groundOf, live, patterns, seedOf, tileFor, usual } from './patterns.js';
import { easel } from './stand.js';

const canvas = document.querySelector('canvas');
const one = easel(canvas);
window.lab = {
  catalog, patterns: patterns.map(({ id, name }) => ({ id, name })),
  show({ width = 300, height = 300, knobs = {}, ...what }) {
    Object.assign(canvas.style, { width: width + 'px', height: height + 'px' });
    live.knobs = { ...usual(), ...knobs };
    live.version++;
    one.show(what);
    return canvas.toDataURL('image/png');
  },
  /** The view from each place at which a mirror image of the pattern could come to lie on the pattern. */
  places(sig, knobs = {}) {
    live.knobs = { ...usual(), ...knobs };
    const { scene } = one.state, { G } = scene, { sites } = groundOf(scene), tile = tileFor(scene, live.knobs);
    const at = [
      ...sites.kinds.filter((s) => s.kind < CUSP).map((s) => placeOf(standing(s))),
      ...sites.kinds.filter((s) => s.kind >= CUSP).map((s) => placeOf(mul(standing(s), I3))),
      seedOf(scene, live.knobs), scene.center,
      ...tile.sides.filter((s) => s.shown).slice(0, 6).map((s) => placeOf(s.frame)),
    ];
    return at.map((p) => G.lift(p));
  },
  round: (sig) => surface(sig).kind === 'S',
  flat: (sig) => surface(sig).kind === 'E',
  area: () => (one.state.scene.kind === 'E' ? 2 : one.state.scene.area),
  reach: () => one.state.scene.reach,
  hand: (m) => one.state.scene.G.hand(m),
  /** The pixels of a view that stands in a frame, as large as `across` units from the middle to the side. */
  look(frame, px, across) {
    const { scene, chart } = one.state;
    Object.assign(canvas.style, { width: px + 'px', height: px + 'px' });
    one.eye.resize(0);
    one.eye.reset({ matrix: frame, copy: [0, 0, 1, scene.G.hand(frame)], zoom: chart.fits || chart.id === 'stereo' ? 1.04 / Math.hypot(...chart.fromModel(scene.G.polar(across, 0), [0, 0]).slice(0, 2)) : 1 });
    one.draw();
    const gl = canvas.getContext('webgl2'), out = new Uint8Array(4 * canvas.width * canvas.height);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
    const v = one.eye.view(), toModel = one.state.chart.toModel;
    // Rings about the middle, by true distance, so that a turn or a mirror only moves the numbers along a ring.
    const rings = 22, spokes = 180, polar = new Float32Array(rings * spokes * 3);
    for (let i = 0; i < rings; i++) {
      const d = (across * (i + 1)) / rings;
      const p = scene.G.polar(d, 0), r = Math.hypot(...one.state.chart.fromModel(p, [0, 0]).slice(0, 2));
      for (let j = 0; j < spokes; j++) {
        const a = (2 * Math.PI * j) / spokes, k = canvas.width / px;
        const x = Math.round((v.center[0] + v.radius * r * Math.cos(a)) * k), y = Math.round(canvas.height - (v.center[1] - v.radius * r * Math.sin(a)) * k);
        const held = (n, most) => Math.min(most - 1, Math.max(0, n));
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
          const at = 4 * (held(y + dy, canvas.height) * canvas.width + held(x + dx, canvas.width));
          for (let c = 0; c < 3; c++) polar[3 * (i * spokes + j) + c] += out[at + c] / 255 / 25;
        }
      }
    }
    return Array.from(polar);
  },
  check: (p) => apply(I3, p ?? ORIGIN),
};
window.ready = true;
