// render3d-labels.js — the markers' labels over the 3D pane (render3d.js): the elements of the page, put each at the spot
// that render3d-label-spots.js chose for it.

import { smooth } from './geo/vec.js';
import { DEG, qAngle } from './render3d-camera.js';
import { projectSegments } from './render3d-lines.js';
import { signLook } from '../../signs-gl.js';
import { LABEL_MARGIN, labelBox, makeLabelScratch, chooseLabelSpots } from './render3d-label-spots.js';

const LABEL_GLIDE = 0.16;          // s: a label that changes its spot glides there round its marker

const LABEL_STYLE_ID = 'r3d-label-style';
// The white halo (text-shadow) is what keeps a label legible where it lies over the comma's dark teal fill or across
// its thin outline: 8.6:1 against 3.2:1 without it, for the worst label of the app (2222 at az 120, el 20; measured in
// Chrome, dev/fill-fix/label-contrast.mjs, 10 Nov 2026). test/render3d.test.js keeps it.
const LABEL_STYLE = ':where(.r3d-label){font:600 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;' +
  'color:#1a1a1f;text-shadow:0 0 2px #fff,0 0 2px #fff,0 0 3px #fff,0 0 5px #fff;letter-spacing:0}';

/** The labels' looks, once in a page. */
export function ensureLabelStyle() {
  if (typeof document === 'undefined' || document.getElementById(LABEL_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = LABEL_STYLE_ID; st.textContent = LABEL_STYLE;
  (document.head || document.documentElement).appendChild(st);
}

/** The labels of one pane (createRenderer's record). */
export function createLabels(pane, { schedule, project, inPicture }) {
  const { labelLayer, canvas, lineState, markState, M, cam } = pane;
  const labelEls = [];
  let layerDX = 0, layerDY = 0;            // from the layer's corner to the canvas's, css px
  // Every label element remembers: _text, its measured size _w x _h (0: measure again) and the size last used
  // _lw x _lh, its spot _cand (-1: none, choose afresh), the angle it is drawn at (_ang; while it glides to another
  // spot: from _g0 to _g1, started at _gt, else _gt = -1), its marker on the screen (_mx, _my, radius _r) and since when
  // it has wanted another spot (_wish, ms; -1: it does not).
  const lab = { scratch: makeLabelScratch(), marks: new Float32Array(0), items: [], lastTime: -1e9, lastQ: [0, 0, 0, 1], gliding: false };
  function labelEl(i) {
    let el = labelEls[i];
    if (!el) {
      el = document.createElement('span');
      el.className = 'r3d-label';
      el.style.cssText = 'position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;user-select:none;-webkit-user-select:none;will-change:transform';
      Object.assign(el, { _text: null, _tf: '', _shown: true, _w: 0, _h: 0, _lw: 0, _lh: 0, _cand: -1, _ang: 0, _g0: 0, _g1: 0, _gt: -1, _mx: 0, _my: 0, _r: 0, _wish: -1 });
      labelLayer.appendChild(el);
      labelEls[i] = el;
    }
    return el;
  }
  function hideLabel(el) {
    if (el._shown) { el.style.display = 'none'; el._shown = false; }
    el._cand = -1; el._gt = -1;                      // when it comes back, its spot is chosen afresh
  }
  function shownAngle(el, now) {
    if (el._gt < 0) return el._ang;
    const u = (now - el._gt) / (1000 * LABEL_GLIDE);
    if (u >= 1) { el._gt = -1; el._ang = el._g1; return el._ang; }
    return el._g0 + (el._g1 - el._g0) * smooth(u);
  }
  /**
   * The labels of the markers in view, into lab.items, and where every marker stands on the screen, into lab.marks; the
   * other labels are hidden. -> how many are shown.
   */
  function gatherLabels() {
    const list = markState.list, nm = list.length, items = lab.items;
    if (lab.marks.length < 3 * nm) lab.marks = new Float32Array(3 * nm + 12);
    const marks = lab.marks;
    let used = 0, n = 0;
    for (let i = 0; i < nm; i++) {
      const mk = list[i], pr = project(mk.p);
      marks[3 * i] = pr[0]; marks[3 * i + 1] = pr[1]; marks[3 * i + 2] = pr[2] ? 0.5 * mk.size : 0;
      if (mk.label == null || mk.label === '') continue;
      const el = labelEl(used++);
      const text = String(mk.label);
      if (el._text !== text) { el.textContent = text; el._text = text; el._w = 0; el._cand = -1; el._gt = -1; }
      if (!pr[2]) { hideLabel(el); continue; }
      if (!el._shown) { el.style.display = ''; el._shown = true; el._cand = -1; el._gt = -1; }
      const it = items[n] || (items[n] = { box: [0, 0, 0, 0] });
      it.el = el; it.x = pr[0]; it.y = pr[1]; it.r = 0.5 * mk.size; it.mark = i;
      n++;
    }
    for (let i = used; i < labelEls.length; i++) hideLabel(labelEls[i]);
    return n;
  }
  /**
   * The size of a label is measured once per text (one layout for all the new ones); until the layer is laid out it is
   * estimated from the default font.
   */
  function measureLabels(n) {
    for (let i = 0; i < n; i++) {
      const it = lab.items[i], el = it.el;
      if (!(el._w > 0)) { const w = el.offsetWidth, h = el.offsetHeight; if (w > 0 && h > 0) { el._w = w; el._h = h; } }
      it.w = el._w > 0 ? el._w : 8.5 * el._text.length + 1; it.h = el._h > 0 ? el._h : 13;
    }
  }
  /** Choose the spots of the labels for the frame just drawn (see chooseLabelSpots); one with a new spot sets out for it. */
  function chooseSpots(n, t0) {
    const { items, marks } = lab;
    const nSegs = projectSegments(lineState.data, lineState.count, M.pv, pane.cssW, pane.cssH, lab.scratch);
    const c = project(cam.center), q = cam.q, p = lab.lastQ;
    const afresh = t0 - lab.lastTime > 250 || qAngle(q, p) > 20 * DEG, jump = 0.12 * Math.min(pane.cssW, pane.cssH);
    for (let i = 0; i < n; i++) {
      const it = items[i], el = it.el;
      it.prev = el._cand; it.wish = el._wish;
      it.fresh = afresh || el._cand < 0 || Math.hypot(it.x - el._mx, it.y - el._my) > jump;
    }
    const fitW = pane.openW > 0 ? pane.openW : pane.cssW;
    chooseLabelSpots(items, n, lab.scratch.segs, nSegs, marks, markState.list.length, fitW, pane.cssH, c[0], c[1], lab.scratch, t0);
    for (let i = 0; i < n; i++) {
      const it = items[i], el = it.el;
      el._mx = it.x; el._my = it.y; el._r = it.r; el._lw = it.w; el._lh = it.h; el._wish = it.wish;
      if (it.cand === el._cand) continue;
      const target = it.cand * Math.PI / 4;
      if (it.fresh || pane.still) { el._ang = target; el._gt = -1; } else {   // glide round the marker, the shorter way
        const a = shownAngle(el, t0);
        let turn = target - a;
        turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
        el._g0 = a; el._g1 = a + turn; el._gt = t0;
      }
      el._cand = it.cand;
    }
    lab.lastTime = t0;
    p[0] = q[0]; p[1] = q[1]; p[2] = q[2]; p[3] = q[3];
  }
  /**
   * A label as the shutter draws it. Its marker may go on by itself, as the pieces of a patch come in: the letters stand where that is as they are drawn, and not where it was in the frame before. (Another marker may have its number
   * by then: one with another label is none of theirs)
   */
  function letterOf({ _text }, mark) {
    const { p } = markState.list[mark];
    return { get p() { const now = markState.list[mark]; return now && String(now.label) === _text ? now.p : p; }, dx: 0, dy: 0, left: 1, look: signLook({ text: _text, font: '600 13px', ink: '#1a1a1f', glow: '#fff', blurs: [5, 3, 2, 2] }) };
  }
  /** The labels of the frame just drawn, each at its spot. In one that was exposed they are in the picture itself, and the elements are put away. */
  function placeLabels() {
    if (!labelLayer) return;
    const t0 = performance.now(), n = gatherLabels(), away = inPicture() ? 'hidden' : '';
    if (n) { measureLabels(n); chooseSpots(n, t0); }
    pane.letters = lab.items.slice(0, n).map(({ el, mark }) => (el._sign = letterOf(el, mark)));
    positionLabels(t0);
    if ((n || labelLayer.style.visibility) && labelLayer.style.visibility !== away) labelLayer.style.visibility = away;
  }
  /** Where the canvas's corner lies on the layer of the labels. */
  function placeLayer() {
    if (!labelLayer) return;
    const a = canvas.getBoundingClientRect(), b = labelLayer.getBoundingClientRect();
    layerDX = a.left - b.left - labelLayer.clientLeft; layerDY = a.top - b.top - labelLayer.clientTop;
  }
  /** The labels are measured again at the next frame (the page's CSS may size them by the window). */
  function measureAgain() { for (const el of labelEls) el._w = 0; }
  /** Is a label on its way to another spot? */
  function labelsGlide() { return lab.gliding; }
  /** A label on its way to another spot is put there. */
  function settleLabels() { for (const el of labelEls) if (el._gt >= 0) { el._gt = -1; el._ang = el._g1; } }
  function hideLabels() { for (const el of labelEls) hideLabel(el); lab.gliding = false; }
  /** Put every shown label at its spot (or on its way there), inside the canvas. */
  function positionLabels(now) {
    let gliding = false;
    const box = lab.scratch.box;
    for (let i = 0; i < labelEls.length; i++) {
      const el = labelEls[i];
      if (!el._shown || el._cand < 0) continue;
      const ang = shownAngle(el, now);
      if (el._gt >= 0) gliding = true;
      labelBox(el._mx, el._my, el._r, el._lw, el._lh, ang, box);
      const x = Math.max(LABEL_MARGIN, Math.min(pane.cssW - LABEL_MARGIN - el._lw, box[0]));
      const y = Math.max(LABEL_MARGIN, Math.min(pane.cssH - LABEL_MARGIN - el._lh, box[1]));
      const tf = `translate(${(x + layerDX).toFixed(1)}px,${(y + layerDY).toFixed(1)}px)`;
      if (el._tf !== tf) { el.style.transform = tf; el._tf = tf; }
      if (el._sign) { el._sign.dx = x + el._lw / 2 - el._mx; el._sign.dy = y + el._lh / 2 - el._my; }
    }
    lab.gliding = gliding;
    if (gliding) schedule();
  }

  return { placeLabels, placeLayer, measureAgain, labelsGlide, settleLabels, hideLabels, positionLabels };
}
