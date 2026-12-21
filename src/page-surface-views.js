// page-surface-views.js: the key at the upper left of the Surface, and its board: other drawings of the same surface.
//
// His asks. Sat 12 Dec 2026, 19:22: "in the surface view, maybe I should have ... a choice where I click other
// visualizations, and it gives other visualizations of surfaces". 21:33: "a button in the surface view which ... if
// it's a famous surface ... tries to give me a choice among other known representations ... maybe a button on the upper
// left ... and when I click it, it pops up the catalog of other ways of visualizing that surface." Sun 13 Dec, 08:44:
// "the design request on the upper left is to have additional surface views and then keep filling them out."
//
// What is here: which drawing is in front (the page's own figure, or one of surface-views.js), the key, the board.
//   - The key is there only where the surface has another drawing. It shows the drawing in front, as the key of the
//     pattern's views shows the view in front.
//   - A press opens the board: a tile for the page's own figure and one for every other drawing, each a small picture
//     of it and its name. A tile puts its drawing in front at once, and the board stays, so that two can be compared;
//     the tile of the drawing in front, or a tap anywhere else, puts it away (a drag does not: it turns the drawing).
//   - A choice holds for its surface while the page is open, and the address says it (`sv`).
//   - The figure is what the scissors cut, what Unfold opens and what Zip it up makes: while any of them is up the
//     figure is in front, and the key stands aside (page.css). The drawing comes back after.
// The page asks drawing() as it draws the Surface (page-loop.js, draw3), and load() as it takes up a surface.

import { sigOf } from './model.js';
import { SHAPES } from './surface-shapes.js';
import { printedShape, movingShapes, drawMovingShape } from './printed-shapes.js';
import { drawingsOf, figureName, orbifoldKey, surfaceOf } from './surface-views.js';
import { seamsOf } from './surface-mesh.js';
import { modelPose } from './gl3-model.js';
import { thumbOf } from './surface-thumb.js';
import { mirrorCol } from './gl3-mesh.js';
import { dismissOutside } from './float-place.js';
import { focusQuiet, walkList } from './pop-card.js';
import { registerApi } from './api.js';

const KEY_PX = 26, TILE_PX = 64;

/** The page's own figure as a sign: its ball, and a mark for each handle, cross-cap and mirror on it, in the figure's inks. */
function drawFigure(g, px, surface, inks) {
  const c = px / 2, R = px * 0.3, cy = px * 0.58, hex = (v, k = 1) => `rgb(${v.map((x) => Math.round(255 * Math.max(0, Math.min(1, x * k)))).join(',')})`;
  const red = hex(inks.mirror), marks = [];
  for (let i = 0; i < surface.handles; i++) marks.push('o');
  for (let i = 0; i < surface.cross; i++) marks.push('x');
  for (let i = 0; i < surface.rims; i++) marks.push('*');
  const n = marks.length, spread = Math.min(1.15, 0.62 * (n - 1));
  const at = (i) => -Math.PI / 2 + (n > 1 ? -spread + (2 * spread * i) / (n - 1) : 0);
  g.clearRect(0, 0, px, px);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // (handles first: the ball covers their feet)
  marks.forEach((kind, i) => {
    if (kind !== 'o') return;
    const a = at(i), hx = c + Math.cos(a) * R * 1.02, hy = cy + Math.sin(a) * R * 1.02;
    g.save(); g.translate(hx, hy); g.rotate(a + Math.PI / 2);
    g.strokeStyle = hex(inks.front, 0.78); g.lineWidth = px * 0.105;
    g.beginPath(); g.ellipse(0, 0, R * 0.36, R * 0.5, 0, Math.PI, 2 * Math.PI); g.stroke();
    g.strokeStyle = hex(inks.front, 1.02); g.lineWidth = px * 0.062;
    g.beginPath(); g.ellipse(0, 0, R * 0.36, R * 0.5, 0, Math.PI, 2 * Math.PI); g.stroke();
    g.restore();
  });
  const ball = g.createRadialGradient(c - R * 0.36, cy - R * 0.4, R * 0.08, c, cy, R * 1.05);
  ball.addColorStop(0, hex(inks.front, 1.2)); ball.addColorStop(0.55, hex(inks.front, 1)); ball.addColorStop(1, hex(inks.front, 0.7));
  g.fillStyle = ball;
  g.beginPath(); g.arc(c, cy, R, 0, 2 * Math.PI); g.fill();
  marks.forEach((kind, i) => {
    const a = at(i), ux = Math.cos(a), uy = Math.sin(a);
    if (kind === 'x') {
      // (a cross-cap: the red seam the figure has, and its bead)
      g.strokeStyle = red; g.lineWidth = Math.max(1.4, px * 0.07);
      g.beginPath(); g.moveTo(c + ux * R * 0.62, cy + uy * R * 0.62); g.lineTo(c + ux * R * 1.12, cy + uy * R * 1.12); g.stroke();
      g.fillStyle = red;
      g.beginPath(); g.arc(c + ux * R * 1.16, cy + uy * R * 1.16, Math.max(1.3, px * 0.055), 0, 2 * Math.PI); g.fill();
    } else if (kind === '*') {
      // (a mirror: the red rim of the surface's edge, seen a little from the side)
      g.save(); g.translate(c + ux * R * 0.86, cy + uy * R * 0.86); g.rotate(a + Math.PI / 2);
      g.fillStyle = hex(inks.back, 0.9);
      g.beginPath(); g.ellipse(0, 0, R * 0.34, R * 0.16, 0, 0, 2 * Math.PI); g.fill();
      g.strokeStyle = red; g.lineWidth = Math.max(1.2, px * 0.05);
      g.beginPath(); g.ellipse(0, 0, R * 0.34, R * 0.16, 0, 0, 2 * Math.PI); g.stroke();
      g.restore();
    }
  });
}

export function createSurfaceViews(deps) {
  const { key, board, stage, getModel, figureOnly, isDark, redraw, changed, swapped = () => {}, record = () => {}, closeOthers = () => {} } = deps;
  const chosen = new Map();                 // the drawing chosen for each surface (its key: surface-views.js); none: the figure
  const poses = new Map(), pics = new Map();
  let open = false, shown = '', selected = '', keyFor = '', boardFor = '', work = 0;

  const sigNow = () => { const m = getModel(); return m ? sigOf(m) : null; };
  const list = () => {
    const id = printedShape(getModel());
    const extra = drawingsOf(sigNow());
    return movingShapes[id] ? [{ id, name: movingShapes[id] }, ...extra.filter((d) => d.id !== id)] : extra;
  };
  const surfaceKey = () => {
    const sig = sigNow(), s = surfaceOf(sig);
    if (!s) return '';
    return s.bare ? s.key : (orbifoldKey(sig) || s.key);
  };
  /** The drawing chosen for the surface on the page ('': its figure). */
  function now() {
    const id = chosen.get(surfaceKey()) ?? printedShape(getModel());
    return id && list().some((d) => d.id === id) ? id : '';
  }
  const poseOf = (id) => { if (!poses.has(id)) poses.set(id, modelPose(id)); return poses.get(id); };
  const inks = () => { const th = stage.theme || {}; return { front: th.front || [0.5, 0.79, 0.75], back: th.back || [0.93, 0.85, 0.63], mirror: mirrorCol(th) }; };
  const ratio = () => Math.max(1, Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));

  /**
   * A drawing's picture (or the figure's sign, id '') behind an element of `css` px: made once for each size and
   * theme. (A background and no canvas: every canvas that stands in a pane is held to fill it, viewport-fidelity.js;
   * and no image tag: the page is one file that loads nothing, and its build refuses the tag, tools/build.mjs.)
   */
  let scratch = null;
  function paint(el, id, css) {
    const px = Math.round(css * ratio()), tone = isDark() ? 'd' : 'l', at = `${id}|${px}|${tone}|${id ? '' : surfaceKey()}`;
    if (el.dataset.pic === at) return;
    let url = pics.get(at);
    if (!url) {
      if (!scratch) scratch = document.createElement('canvas');
      scratch.width = px; scratch.height = px;
      const g = scratch.getContext('2d');
      if (!g) return;
      if (!id) { const s = surfaceOf(sigNow()); if (s) drawFigure(g, px, s, inks()); }
      else if (movingShapes[id]) drawMovingShape(g, id, px, inks().front);
      else { const shape = SHAPES[id]; if (!shape) return; g.putImageData(new ImageData(thumbOf(shape, px, inks()), px, px), 0, 0); }
      url = scratch.toDataURL('image/png');
      pics.set(at, url);
    }
    el.style.backgroundImage = `url("${url}")`;
    el.dataset.pic = at;
  }
  /** What is still to be drawn or worked out is done a piece at a time, after the press has been answered. */
  function later(jobs) {
    const mine = ++work;
    const step = () => { if (mine !== work) return; const job = jobs.shift(); if (!job) return; try { job(); } catch { /* a picture less */ } setTimeout(step, 0); };
    setTimeout(step, 0);
  }

  function syncKey() {
    if (!key) return;
    const all = list();
    if (!all.length) { keyFor = ''; key.hidden = true; close(false); return; }
    const id = now(), want = `${surfaceKey()}|${id}|${isDark() ? 'd' : 'l'}`;
    key.hidden = false;
    if (want === keyFor) return;
    keyFor = want;
    const name = id ? all.find((d) => d.id === id).name : figureName(sigNow());
    key.title = name;
    key.setAttribute('aria-label', `Drawings of this surface. In front: ${name}`);
    const pic = key.querySelector('.sv-face');
    if (pic) paint(pic, id, KEY_PX);
  }

  function syncBoard() {
    if (!board || !open) return;
    const all = list(), id = now(), want = `${surfaceKey()}|${isDark() ? 'd' : 'l'}|${all.map((d) => d.id).join()}`;
    if (want !== boardFor) {
      boardFor = want;
      const had = board.contains(document.activeElement);
      board.textContent = '';
      const jobs = [];
      for (const d of [{ id: '', name: figureName(sigNow()) }, ...all]) {
        const b = document.createElement('button'), c = document.createElement('span'), t = document.createElement('span');
        b.type = 'button'; b.className = 'sv-tile'; b.dataset.sv = d.id; b.setAttribute('role', 'radio'); b.title = d.name;
        c.className = 'sv-pic'; c.setAttribute('aria-hidden', 'true');
        t.className = 'sv-name'; t.textContent = d.name;
        // Scale down labels containing long single words (e.g. Dodecahedron, Pseudosphere) so they do not break mid-word inside 88 px tiles.
        if (d.name.split(/\s+/).some((w) => w.length >= 11)) t.style.fontSize = '10.8px';
        b.append(c, t);
        board.append(b);
        if (d.id) jobs.push(() => paint(c, d.id, TILE_PX)); else paint(c, '', TILE_PX);
      }
      // (and where each closed drawing passes through itself, so that the press that asks for it is answered at once)
      for (const d of all) jobs.push(() => { if (SHAPES[d.id]) seamsOf(SHAPES[d.id]); });
      later(jobs);
      if (had) focusQuiet(board.querySelector('[aria-checked="true"]') || board.firstElementChild);
    }
    for (const b of board.children) { const on = b.dataset.sv === id; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
  }

  function openBoard() {
    if (!key || !board || open || key.hidden) return;
    closeOthers();
    open = true; boardFor = '';
    board.hidden = false;
    key.setAttribute('aria-expanded', 'true');
    syncBoard();
    focusQuiet(board.querySelector('[aria-checked="true"]') || board.firstElementChild);
    record('surface-views', { to: 'open' });
  }
  function close(restoreFocus = false) {
    if (!open) return;
    open = false; work++;
    if (board) board.hidden = true;
    if (key) key.setAttribute('aria-expanded', 'false');
    if (restoreFocus) focusQuiet(key);
    record('surface-views', { to: 'close' });
  }

  /** Put a drawing in front ('' or 'figure': the page's own figure). false: the surface has no such drawing. */
  function set(id, quiet = false) {
    id = id === 'figure' || !id ? '' : String(id);
    if (id && !list().some((d) => d.id === id)) return false;
    const k = surfaceKey();
    if (now() === id) return true;
    chosen.set(k, id);
    selected = id;
    syncKey(); syncBoard();
    redraw();
    // Seal the old drawing and update the address before recording the
    // gesture that introduces the new one.
    if (!quiet) { changed(); record('surface-view', { to: id || 'figure' }); }
    return true;
  }

  /** The page takes up a surface. sv: what its address says of the drawing ('' the figure); null where no address speaks, and the choice made for this surface before holds. */
  function load(sv = null) {
    if (sv !== null && sv !== undefined) {
      const k = surfaceKey();
      if (sv === 'figure') chosen.set(k, '');
      else if (sv && list().some((d) => d.id === sv)) chosen.set(k, sv);
      else chosen.delete(k);
    }
    selected = now();
    keyFor = '';
    syncKey();
    if (open && !list().length) close(false); else syncBoard();
  }

  /**
   * What the Surface draws now: { pose, anew } (asked once for each picture of it). pose: the drawing's (gl3-model.js), or null for the page's own figure.
   * anew: it is another than at the last picture, and is framed at once, not eased to: it is another thing, not the
   * same thing grown.
   */
  function drawing() {
    const only = figureOnly(), id = only ? '' : now(), anew = id !== shown;
    // (the key stands aside while the figure is worked on, and takes its board with it: it does not come back open)
    if (only && open) close(false);
    // (another thing in front than at the last picture, whoever asked: a tile, the scissors, Zip it up closing. The
    // page is told before it is drawn, so that its meter of pops does not take the change for a fault)
    if (anew) swapped();
    shown = id;
    syncKey();
    if (open) syncBoard();
    return { pose: id ? poseOf(id) : null, anew };
  }

  if (key && board) {
    key.addEventListener('click', (ev) => { ev.stopPropagation(); if (open) close(false); else openBoard(); });
    board.addEventListener('click', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('.sv-tile') : null;
      if (!b) return;
      // (the tile of the drawing in front has nothing to put there: the choice is made, and the board goes. No press
      // does nothing. detail 0: the press was a key's, and the keyboard goes back to the key)
      if ((b.dataset.sv || '') === now()) close(ev.detail === 0); else set(b.dataset.sv || '');
    });
    board.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(true); return; }
      walkList(ev, [...board.children], (b) => { b.focus(); set(b.dataset.sv || ''); });
    });
    dismissOutside((ev) => (open && ev.target instanceof Element && !ev.target.closest('#sv-board') && !ev.target.closest('#sv-key') ? {} : null), () => close(false));
  }

  registerApi({
    surfaceViews: {
      list: () => list().map((d) => d.id),
      now,
      set: (id) => set(id),
      open: openBoard,
      close: () => close(false),
      state: () => ({
        // (key: the key is on the page to be pressed, not only wanted: page.css puts it away while the figure is worked on)
        key: !!key && !key.hidden && key.getClientRects().length > 0,
        offered: list().length > 0,
        open,
        now: now(),
        // (front: what the next picture of the Surface shows, '' the figure; shown: what its last picture did)
        front: figureOnly() ? '' : now(),
        shown,
        list: list().map((d) => ({ id: d.id, name: d.name })),
        figure: figureName(sigNow()),
        tiles: board ? [...board.children].map((b) => ({ id: b.dataset.sv, name: (b.querySelector('.sv-name') || {}).textContent || '', on: b.getAttribute('aria-checked') === 'true', pic: !!(b.querySelector('.sv-pic') || { dataset: {} }).dataset.pic })) : [],
      }),
    },
  });

  // Only set and load change the selection. Avoid reading the signature
  // on every telemetry sample. Cut and the guests keep the choice in sv=.
  const front = () => (figureOnly() ? '' : selected) || 'figure';
  function addressId(tab) {
    const id = now(), printedId = printedShape(getModel());
    if (!printedId) return id;
    // The default printed shape need not lengthen a Pattern link. Other choices (including figure) stay explicit.
    if (id !== printedId) return id || 'figure';
    return tab === 'surface' ? id : '';
  }
  return { now, front, addressId, set, load, drawing, close, isOpen: () => open, sync: () => { keyFor = ''; boardFor = ''; syncKey(); syncBoard(); } };
}
