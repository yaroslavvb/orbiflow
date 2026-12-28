// surface-view-pics.js — the small pictures on the key and the board of the Surface's drawings (page-surface-views.js):
// each drawing from its own mesh, and the page's own figure from the one that stands on the stage; until that is made, a sign.

import { SHAPES } from './surface-shapes.js';
import { movingShapes, drawMovingShape } from './printed-shapes.js';
import { surfaceOf } from './surface-views.js';
import { figureThumb, thumbOf } from './surface-thumb.js';
import { mirrorCol } from './gl3-mesh.js';
import { cordCol } from './gl3-model.js';
import { clamp, clamp01 } from './gl-math.js';

const hex = (v, k = 1) => `rgb(${v.map((x) => Math.round(255 * clamp01(x * k))).join(',')})`;

/** A handle on the ball `b`, at the angle `a` round it: a tube bent over, its light laid along the middle. */
function drawHandle(g, px, b, a, ink) {
  const hx = b.x + Math.cos(a) * b.R * 1.02, hy = b.y + Math.sin(a) * b.R * 1.02;
  g.save(); g.translate(hx, hy); g.rotate(a + Math.PI / 2);
  g.strokeStyle = hex(ink, 0.78); g.lineWidth = px * 0.105;
  g.beginPath(); g.ellipse(0, 0, b.R * 0.36, b.R * 0.5, 0, Math.PI, 2 * Math.PI); g.stroke();
  g.strokeStyle = hex(ink, 1.02); g.lineWidth = px * 0.062;
  g.beginPath(); g.ellipse(0, 0, b.R * 0.36, b.R * 0.5, 0, Math.PI, 2 * Math.PI); g.stroke();
  g.restore();
}
function drawBall(g, b, ink) {
  const light = g.createRadialGradient(b.x - b.R * 0.36, b.y - b.R * 0.4, b.R * 0.08, b.x, b.y, b.R * 1.05);
  light.addColorStop(0, hex(ink, 1.2)); light.addColorStop(0.55, hex(ink, 1)); light.addColorStop(1, hex(ink, 0.7));
  g.fillStyle = light;
  g.beginPath(); g.arc(b.x, b.y, b.R, 0, 2 * Math.PI); g.fill();
}
/** A cross-cap: the red seam the figure has, and its bead. */
function drawCrosscap(g, px, b, a, red) {
  const ux = Math.cos(a), uy = Math.sin(a);
  g.strokeStyle = red; g.lineWidth = Math.max(1.4, px * 0.07);
  g.beginPath(); g.moveTo(b.x + ux * b.R * 0.62, b.y + uy * b.R * 0.62); g.lineTo(b.x + ux * b.R * 1.12, b.y + uy * b.R * 1.12); g.stroke();
  g.fillStyle = red;
  g.beginPath(); g.arc(b.x + ux * b.R * 1.16, b.y + uy * b.R * 1.16, Math.max(1.3, px * 0.055), 0, 2 * Math.PI); g.fill();
}
/** A mirror: the red rim of the surface's edge, seen a little from the side. */
function drawMirror(g, px, b, a, red, inside) {
  const ux = Math.cos(a), uy = Math.sin(a);
  g.save(); g.translate(b.x + ux * b.R * 0.86, b.y + uy * b.R * 0.86); g.rotate(a + Math.PI / 2);
  g.fillStyle = hex(inside, 0.9);
  g.beginPath(); g.ellipse(0, 0, b.R * 0.34, b.R * 0.16, 0, 0, 2 * Math.PI); g.fill();
  g.strokeStyle = red; g.lineWidth = Math.max(1.2, px * 0.05);
  g.beginPath(); g.ellipse(0, 0, b.R * 0.34, b.R * 0.16, 0, 0, 2 * Math.PI); g.stroke();
  g.restore();
}

/** The page's own figure as a sign: its ball, and a mark for each handle, cross-cap and mirror on it, in the figure's inks. */
function drawFigure(g, px, surface, inks) {
  const ball = { x: px / 2, y: px * 0.58, R: px * 0.3 }, red = hex(inks.mirror);
  const marks = 'o'.repeat(surface.handles) + 'x'.repeat(surface.cross) + '*'.repeat(surface.rims);
  const n = marks.length, spread = Math.min(1.15, 0.62 * (n - 1));
  const at = (i) => -Math.PI / 2 + (n > 1 ? -spread + (2 * spread * i) / (n - 1) : 0);
  g.clearRect(0, 0, px, px);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // (handles first: the ball covers their feet)
  for (let i = 0; i < surface.handles; i++) drawHandle(g, px, ball, at(i), inks.front);
  drawBall(g, ball, inks.front);
  for (let i = surface.handles; i < n; i++) {
    if (marks[i] === 'x') drawCrosscap(g, px, ball, at(i), red);
    else drawMirror(g, px, ball, at(i), red, inks.back);
  }
}

/** stage: its theme's inks are the pictures'; sigNow(): the signature on the page; surfaceKey(): its surface's key; recordOf(id): the page's own shape as the stage has it, '' its figure, where it is made (figureThumb), or null. */
export function createSurfacePics({ stage, isDark, sigNow, surfaceKey, recordOf = () => null }) {
  const pics = new Map();
  let scratch = null;
  const inks = () => { const th = stage.theme || {}; return { front: th.front || [0.5, 0.79, 0.75], back: th.back || [0.93, 0.85, 0.63], mirror: mirrorCol(th), cord: cordCol(th) }; };
  const ratio = () => clamp((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 1, 3);

  /** The picture of a drawing (`id` '': of the figure), px pixels across, as an address; null where there is none. */
  function draw(id, px, record) {
    if (!scratch) scratch = document.createElement('canvas');
    scratch.width = px; scratch.height = px;
    // (in the page's own memory: read back from the card, it waits there for whatever the card has still to draw, in the task of the letter that opened the surface)
    const g = scratch.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    const put = (pic) => g.putImageData(new ImageData(pic, px, px), 0, 0);
    if (record) put(figureThumb(record, { oneSided: (surfaceOf(sigNow())?.cross || 0) > 0 }, px, inks()));
    else if (!id) { const s = surfaceOf(sigNow()); if (s) drawFigure(g, px, s, inks()); }
    else if (movingShapes[id]) drawMovingShape(g, id, px, inks().front);
    else { const shape = SHAPES[id]; if (!shape) return null; put(thumbOf(shape, px, inks())); }
    return scratch.toDataURL('image/png');
  }
  /**
   * A drawing's picture (or the figure's sign, id '') behind an element of `css` px: made once for each size and
   * theme. (A background and no canvas: every canvas that stands in a pane is held to fill it, viewport-fidelity.js;
   * and no image tag: the page is one file that loads nothing, and its build refuses the tag, tools/build.mjs.)
   */
  function paint(el, id, css) {
    const own = !id || !!movingShapes[id], record = own ? recordOf(id) : null, px = Math.round(css * ratio()), at = `${id}|${px}|${isDark() ? 'd' : 'l'}|${own ? surfaceKey() + (record ? '|made' : '') : ''}`;
    if (el.dataset.pic === at) return;
    if (!pics.has(at)) { const url = draw(id, px, record); if (!url) return; pics.set(at, url); }
    el.style.backgroundImage = `url("${pics.get(at)}")`;
    el.dataset.pic = at;
  }
  return { paint };
}
