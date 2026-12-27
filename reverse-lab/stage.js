// stage.js — the picture: the same jets at the same moment, solved in one way left of a line and in another way right of it. He drags the line, slides the sheet and zooms into it, and this file keeps the clock.
//
// The picture is Peirce's square, laid out for ever. A place of it is told in the sheet's own units (`place`), a point of the page in px from the stage's left and top. How the hand slides, throws and zooms is
// Orbiflow's own rule (src/release.js, src/wheel-kind.js), and so is which of the browser's frames get a picture: sixty a second.

import { el } from '../mini/ui/elements.js';
import { createGestureTracker } from '../src/release.js';
import { PEIRCE_K, s2ToPeirce, wrapPeircePan } from '../src/sphere-chart.js';
import { createWheelKind, wheelUnit, wheelZoom } from '../src/wheel-kind.js';
import { createBeat } from '../tenet/stage/beat.js';
import { createGlide } from '../tenet/stage/glide.js';
import { hisView } from './scene.js';
import { CENTRE } from './words.js';

const HIS_SHAPE = 1230 / 908;          // his picture, in points of his screen
const FAR = 1 / 12, NEAR = 40;         // the least and the most that the sheet is zoomed, of his view
const SCALES = [1, 0.85, 0.7, 0.55];   // the picture's fineness, of the screen's own dots, in steps
const LINE_AT = [0.145, 0.035], LINE = 0.18; // where the line of the strips lies at the start, so far from the 4-fold centre, and how long it is, in the sheet's units of his view: a backward arm goes across it there, and forward ink beside it
const MOST_DOTS = 6e6;                 // a picture has no more dots than this: a window that fills a 6K screen would have twenty millions
const LATE = 24;                       // ms: a picture that comes so long after the last one has missed its turn
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * el: where the stage goes. data: the scene (bake/scene.json). state: { left, right, playing, back, speed, show, view, split, line } (main.js). get(id): what draws a way, or null.
 * change(patch, how): what the hand changes. ask: { rows(gl, late), make(late), shown(t), placed(x), fine(scale), touched(), failed(id, why), lost(gone) }: what else is to be done around a picture.
 */
export function createStage({ el: root, data, state, change, get, ask }) {
  const canvas = el('canvas', { ariaLabel: 'The jets, solved in two ways. Drag to slide the picture, use a wheel or two fingers to zoom.' });
  const cut = el('div.cut', { role: 'slider', tabIndex: 0, ariaLabel: 'Divider between the two ways', ariaValueMin: '0', ariaValueMax: '100' }, el('i'), el('span.grip'));
  const line = el('div.line', { role: 'slider', tabIndex: 0, ariaLabel: 'The line that is drawn through time. Arrow keys move it.' }, el('i'));
  const ring = el('div.ring', { hidden: true }, el('span', CENTRE));
  const size = [1, 1]; let gl = null, scale = 0, late = 0, wait = 0, paces = [], raf = 0, dirty = true, grows = false, now = 0, ringed = 0, alive = false;
  root.append(canvas, ring, line, cut);

  // ---- the sheet and the page

  const own = () => hisView(data, size[0], size[1]);
  const view = () => state.view ?? home();
  const unit = () => own().px * view().zoom; // px of the page to a unit of the sheet
  const toPage = ([u, v], at = view()) => { const s = own().px * at.zoom; return [size[0] / 2 + (u + at.pan[0]) * s, size[1] / 2 - (v + at.pan[1]) * s]; };
  const toPlace = (x, y) => { const s = unit(), { pan } = view(); return [(x - size[0] / 2) / s - pan[0], (size[1] / 2 - y) / s - pan[1]]; };

  /** The 4-fold centres: the six ends of the cube's axes, each standing on the sheet over and over. */
  const T = own().toBall, centres = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((d) => s2ToPeirce([0, 1, 2].map((j) => T[3 * j] * d[0] + T[3 * j + 1] * d[1] + T[3 * j + 2] * d[2])));
  /** The one that is nearest to a place. */
  function centreNear([u, v]) {
    let best = null, least = Infinity;
    for (const [x, y] of centres) {
      const m0 = Math.round(u / (2 * PEIRCE_K)), n0 = Math.round(v / (2 * PEIRCE_K));
      for (let m = m0 - 2; m <= m0 + 2; m++) for (let n = n0 - 2; n <= n0 + 2; n++) { const s = (m + n) % 2 ? -1 : 1, p = [2 * m * PEIRCE_K + s * x, 2 * n * PEIRCE_K + s * y], d = Math.hypot(p[0] - u, p[1] - v); if (d < least) { least = d; best = p; } }
    }
    return best;
  }
  const { pan: hisPan } = data.view, his = centreNear([-0.21 , 0.1]); // the one that he spoke of

  /** His view. Where the window is narrower than his, it shows that part of it which has the 4-fold centre nearest to the middle. */
  function home() {
    const s = own().px, m = Math.min(...size), spare = Math.max(0, (HIS_SHAPE * m - size[0]) / 2), off = -(his[0] + hisPan[0]) * s;
    return { pan: [hisPan[0] + clamp(off, -spare, spare) / s, hisPan[1]], zoom: 1 };
  }
  /** Where the divider stands, in px: through the 4-fold centre, as long as he has moved neither it nor the picture. */
  const cutAt = () => clamp(state.split === null ? toPage(his, home())[0] : state.split * size[0], 0, size[0]);
  /** The line of the strips: its middle, on the sheet, and its length there. */
  const lineNow = () => state.line ?? { at: [his[0] + LINE_AT[0], his[1] + LINE_AT[1]], len: LINE };

  function place() {
    const x = Math.round(cutAt()), { at, len } = lineNow(), [lx, ly] = toPage(at), w = len * unit();
    cut.style.transform = `translateX(${x}px)`; cut.ariaValueNow = String(Math.round((100 * x) / size[0])); cut.ariaValueText = `${cut.ariaValueNow} %`;
    line.style.transform = `translate(${(lx - w / 2).toFixed(1)}px, ${ly.toFixed(1)}px)`; line.style.width = `${w.toFixed(1)}px`; line.ariaValueNow = '0'; line.ariaValueText = `${Math.round(lx)} px from the left, ${Math.round(ly)} from the top`;
    if (!ring.hidden) { const [cx, cy] = toPage(ringAt()); ring.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`; ring.style.setProperty('--r', `${clamp(0.085 * unit(), 30, 90).toFixed(0)}px`); }
    ask.placed?.(x);
  }
  const ringAt = () => centreNear(toPlace(size[0] / 2, size[1] / 2));
  /** The ring shows a 4-fold centre for some seconds: the one that is nearest to the middle of the stage. */
  function point(ms = 5000) { ring.hidden = false; ringed = ms; place(); wake(); }
  function unring() { if (ring.hidden) return; ring.hidden = true; }

  // ---- the hand: on the divider or on the line it drags that; elsewhere it slides the sheet and throws it; two fingers zoom, wherever they come down, and so does a wheel, about the place under it

  const glide = createGlide(), fingers = new Map(), wheels = createWheelKind(), pinches = createGestureTracker(); let held = null, about = [0, 0];
  const local = (e) => { const b = root.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const reach = () => Math.hypot(...size) / 2;
  function look(next) {
    if (state.split === null) change({ split: cutAt() / size[0] }, { quietly: true }); // the divider stays where it stands on the page
    change({ view: next }, { quietly: true });
  }
  function slide(x, y) { if (!x && !y) return; const { pan, zoom } = view(), s = unit(); look({ pan: [pan[0] + x / s, pan[1] - y / s], zoom }); }
  function zoomAt([x, y], by) {
    const { pan, zoom } = view(), next = clamp(zoom * by, FAR, NEAR), k = next / zoom, s = unit(); if (k === 1) return;
    look({ pan: [pan[0] + ((x - size[0] / 2) / s) * (1 / k - 1), pan[1] + ((size[1] / 2 - y) / s) * (1 / k - 1)], zoom: next });
  }
  /** What a finger, a mouse or the arrow keys move: where it stands, in px, and how it is put elsewhere. */
  const things = new Map([
    [cut, { at: () => [cutAt(), 0], put: ([x]) => change({ split: clamp(x, 0, size[0]) / size[0] }, { quietly: true }), by: ([x, y]) => [x || -y, 0] }],
    [line, { at: () => toPage(lineNow().at), put: ([x, y]) => change({ line: { at: toPlace(clamp(x, 8, size[0] - 8), clamp(y, 8, size[1] - 8)), len: lineNow().len } }, { quietly: true }), by: (d) => d }],
  ]);
  const two = () => [...fingers.values()].slice(0, 2), spread = () => { const [a, b] = two(); return { gap: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; };
  function letGo() { for (const node of [canvas, cut, line]) node.classList.remove('held'); }
  function down(e) {
    if (e.button > 0 || e.ctrlKey || e.target.closest('.names')) return; // on a Mac Control makes it the other button, and the menu that opens swallows the release
    const p = local(e), node = [cut, line].find((n) => n.contains(e.target)); fingers.set(e.pointerId, p); glide.stop(); unring(); ask.touched();
    try { root.setPointerCapture(e.pointerId); } catch { /* the contact has ended already */ }
    if (fingers.size === 2) { if (held?.node && Math.hypot(held.went[0], held.went[1]) < 24) things.get(held.node).put(held.was); letGo(); held = { pair: spread() }; glide.pair(...two(), e.timeStamp); return; }
    if (fingers.size > 2) return;
    if (node) { e.preventDefault(); node.focus({ preventScroll: true, focusVisible: false }); node.classList.add('held'); held = { node, at: p, was: things.get(node).at(), went: [0, 0] }; } else held = { at: p, moved: false };
  }
  function move(e) {
    if (!fingers.has(e.pointerId)) return;
    const p = local(e); fingers.set(e.pointerId, p); if (!held) return;
    if (held.node) { held.went = [p[0] - held.at[0], p[1] - held.at[1]]; things.get(held.node).put([held.was[0] + held.went[0], held.was[1] + held.went[1]]); return; }
    if (held.pair) {
      if (fingers.size < 2) return;
      glide.pair(...two(), e.timeStamp, e.pointerId);
      const s = spread(), was = held.pair; held.pair = s; slide(s.mid[0] - was.mid[0], s.mid[1] - was.mid[1]); if (was.gap > 20 && s.gap > 20) zoomAt(s.mid, s.gap / was.gap);
      return;
    }
    if (!held.moved && Math.hypot(p[0] - held.at[0], p[1] - held.at[1]) < 4) return;
    held.moved = true; canvas.classList.add('held'); glide.hand(...p, e.timeStamp); slide(p[0] - held.at[0], p[1] - held.at[1]); held.at = p;
  }
  function up(e) {
    if (!fingers.delete(e.pointerId) || !held) return;
    const was = held, [other] = fingers.values(); held = null; letGo();
    if (was.node) { change({}); return; }
    if (was.pair && fingers.size > 1) { glide.stop(); held = { pair: spread() }; glide.pair(...two(), e.timeStamp); return; } // of three fingers one leaves: the others hold it on
    if (was.pair && other) { about = glide.part(e.timeStamp, reach())?.map((v, i) => clamp(v, 0, size[i])) ?? about; held = { at: other, moved: true }; return; } // the finger that stays goes on with the picture
    if (e.type === 'pointercancel' || calm.matches) glide.stop(); else if (was.moved) glide.letGo(e.timeStamp);
    wake(); if (!glide.on) rest();
  }
  function wheel(e) {
    if (e.target.closest('.names')) return;
    e.preventDefault(); unring(); ask.touched();
    const pinched = e.ctrlKey && Math.abs(e.deltaY) < 40; // a trackpad's pinch comes so, in small steps
    if (!pinched && (e.ctrlKey || wheels.kind(e) === 'mouse')) { about = local(e); if (calm.matches) zoomAt(about, Math.exp(wheelZoom(e))); else glide.zoom(wheelZoom(e)); } else {
      glide.stop(); if (pinched) zoomAt(local(e), Math.exp(-0.01 * e.deltaY)); else slide(-e.deltaX * wheelUnit(e), -e.deltaY * wheelUnit(e));
    }
    wake(); clearTimeout(wheel.ends); wheel.ends = setTimeout(rest, 250);
  }
  /** Safari on a Mac tells of a pinch in events of its own. On a touch screen the two fingers have told it already. */
  function pinch(e) {
    e.preventDefault();
    if (e.type === 'gesturestart') { if (!fingers.size) glide.stop(); pinches.start(); } else if (e.type === 'gestureend') {
      pinches.end(); const v = !pinches.runs && !calm.matches && pinches.release(e.timeStamp, { allowSpin: false }); if (v) glide.pinched(v.z, reach()); wake(); if (!glide.on) rest();
    } else if (pinches.read(e) && pinches.dZm && !fingers.size) { about = local(e); pinches.zoomed(pinches.dZm, e.timeStamp, e.timeStamp); zoomAt(about, Math.exp(pinches.dZm)); }
  }
  root.addEventListener('pointerdown', down); root.addEventListener('pointermove', move); for (const type of ['pointerup', 'pointercancel']) root.addEventListener(type, up);
  root.addEventListener('wheel', wheel, { passive: false }); for (const type of ['gesturestart', 'gesturechange', 'gestureend']) root.addEventListener(type, pinch);
  // (without a click of its own a finger presses nothing that comes to lie under it)
  for (const node of [canvas, cut, line]) for (const type of ['contextmenu', 'selectstart', 'touchstart']) node.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  for (const [node, thing] of things) node.addEventListener('keydown', (e) => {
    const far = e.shiftKey ? 1 : 12, by = { ArrowLeft: [-far, 0], ArrowRight: [far, 0], ArrowUp: [0, -far], ArrowDown: [0, far] }[e.key]; if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
    const at = thing.at(), d = thing.by(by); e.preventDefault(); e.stopPropagation(); unring(); thing.put([at[0] + d[0], at[1] + d[1]]);
  });

  /** The picture stands again. The line stays in it, and as long as it was: a zoom may have made it a dot, and a slide may have left it behind. */
  function rest() {
    if (!state.view && !state.line) return;
    const { at, len } = lineNow(), [x, y] = toPage(at), w = len * unit(), length = LINE * own().px, out = x < 24 || x > size[0] - 24 || y < 70 || y > size[1] - 24, fits = w > 0.5 * length && w < 2.2 * length;
    if (!out && fits) return;
    const long = fits ? w : length, [cx, cy] = out ? [clamp(x, long / 2 + 16, size[0] - long / 2 - 16), clamp(y, 110, size[1] - 130)] : [x, y];
    change({ line: { at: toPlace(cx, cy), len: long / unit() } });
  }

  // ---- the clock and the pictures

  const beat = createBeat(), P = data.period;
  const wake = () => { dirty = true; if (!raf && alive && !document.hidden) { beat.rest(); raf = requestAnimationFrame(tick); } };
  const moves = () => state.playing || glide.on || fingers.size > 0;
  function tick(t) {
    raf = 0;
    const ms = beat.next(t);
    if (!ms) { raf = requestAnimationFrame(tick); return; } // on a faster screen the beat between two pictures
    if (glide.on) { const { zoom, x, y } = glide.step(ms); if (zoom) zoomAt(about, Math.exp(zoom)); if (x || y) slide(x, y); if (!glide.on) rest(); }
    const far = Math.min(ms, 100) / 1000;
    if (state.playing) { now = (((now + (state.back ? -1 : 1) * state.speed * far) % P) + P) % P; dirty = true; }
    if (!ring.hidden && (ringed -= Math.min(ms, 50)) < 0) unring(); // (counted in pictures, for the first ones may take long)
    // (the strips are drawn in a corner of the canvas, so the picture is drawn anew after them)
    const more = ask.rows(gl, ms > LATE);
    if (dirty || more || grows) { dirty = false; grows = paint(); }
    ask.shown(now);
    const making = ask.make(ms > LATE);
    judge(ms, making || more);
    if (state.playing || glide.on || making || more || dirty || grows || !ring.hidden) raf = requestAnimationFrame(tick);
  }
  /**
   * Pictures that come late make the next ones coarser, a step at a time. (A little is let pass, and more of it while something is made ready beside them.) They do not grow fine again by themselves, for a
   * picture that changes its size in motion shows it: only when something else is to be shown. Where the coarsest pictures come no faster it is not the card that is slow but the browser that gives no more, as a
   * phone does that saves its battery, and then they are as fine as they were.
   */
  function judge(ms, besides) {
    if (!moves() || wait > 0) { wait--; return; }
    late = Math.max(0, late + (ms > LATE ? 1 : -0.05)); const own = paces[scale] ??= { sum: 0, n: 0 }; own.sum += Math.min(ms, 100); own.n++;
    if (late < (besides ? 30 : 8)) return;
    const mean = ({ sum, n }) => sum / n;
    if (scale < SCALES.length - 1) { if (scale >= 0) { scale += 1; fit(); } } else if (paces[0]?.n && mean(own) > 0.8 * mean(paces[0])) { scale = 0; fit(); wait = Infinity; }
  }
  /**
   * The two ways, each on its side of the line. One that is not ready yet leaves its side to the other. A picture that stands may grow finer from frame to frame (`still`, painter.js): the answer is whether it
   * wants to be drawn again.
   */
  function paint() {
    if (!gl || gl.isContextLost()) return false;
    const { width: w, height: h } = canvas, dots = w / size[0], at = view(), V = { ...hisView(data, w, h, dots), pan: wrapPeircePan(...at.pan) }; V.px *= at.zoom;
    const x = Math.round(cutAt() * dots), L = get(state.left), R = get(state.right), all = { t: now, view: V, w, h, kinds: state.show, still: !state.playing && !glide.on && !fingers.size }; let more = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
    if (!L && !R) { gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return false; }
    const side = (id, f, clip) => { if (clip[1] <= clip[0]) return; try { more = f({ ...all, clip }) === true || more; } catch (e) { ask.failed(id, e.message || String(e)); } };
    if (L && R && state.left !== state.right) { side(state.left, L, [0, x]); side(state.right, R, [x, w]); } else side(L ? state.left : state.right, L ?? R, [0, w]);
    return more;
  }
  /** The canvas takes the size of the stage, in the screen's own dots or in fewer. */
  function fit() {
    const box = root.getBoundingClientRect(); if (box.width < 2 || box.height < 2) return;
    if (box.width !== size[0] || box.height !== size[1]) { size[0] = box.width; size[1] = box.height; scale = 0; paces = []; }
    const dpr = Math.min(3, devicePixelRatio || 1), most = Math.sqrt(MOST_DOTS / (box.width * box.height)), q = Math.min(dpr, Math.max(1, most)) * SCALES[scale], w = Math.round(box.width * q), h = Math.round(box.height * q);
    late = 0; wait = 30;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    place(); ask.fine(SCALES[scale]); dirty = true; wake();
    if (alive) grows = paint(); // at once: a canvas is emptied by its new size, and the browser is about to show it
  }
  new ResizeObserver(fit).observe(root);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); alive = false; ask.lost(true); });
  canvas.addEventListener('webglcontextrestored', () => ask.lost(false));

  return {
    canvas, wake, place, point, fit,
    /** The card, or null where there is none. */
    open() { gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); return gl; },
    /** What is needed to draw is there. */
    begin() { alive = true; fit(); wake(); },
    /** Something other than the clock has changed: draw it, and as finely as can be. */
    sync({ afresh = false } = {}) { if (afresh) { scale = 0; paces = []; fit(); } place(); wake(); },
    get now() { return now; },
    seek(t) { now = ((t % P) + P) % P; wake(); },
    /** So many sixtieths of a second on. */
    step(n) { now = (((Math.round(now * 60) + n) / 60) % P + P) % P; wake(); },
    get size() { return size; }, get view() { return view(); }, get split() { return cutAt() / size[0]; },
    /** The place of the sheet under a point of the stage; and a picture at once (both for the check). */
    placeAt: (x, y) => toPlace(x, y), draw: paint, get grows() { return grows; },
    /** The line of the strips on the sheet, { at, len }. */
    get line() { return lineNow(); },
    /** A picture of that line alone, w dots wide and one high. */
    rowView(w) { const { at, len } = lineNow(); return { chart: 0, middle: [w / 2, 0.5], px: w / len, pan: wrapPeircePan(-at[0], -at[1]), toBall: T }; },
  };
}
