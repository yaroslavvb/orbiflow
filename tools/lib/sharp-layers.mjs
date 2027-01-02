// sharp-layers.mjs: what tools/sharp-layers.mjs works out apart from the browser, and what it puts into the page.
//
// A picture of a pane that moves is held against its truth: the mean, as light, of sharp pictures at even places of the
// way that it came. A layer that goes through the exposure is as soft there as the truth is. One that rides sharp keeps
// fine structure that the truth has not, and is found by that, whatever draws it: a canvas, a line, a name plate.
// Pure functions on arrays, tried in test/sharp-layers.test.js; then the script for the page (netPage), what drives it (takeView), and the grid.
import { decodePng, encodeRgbaPng } from './png.mjs';
import { lightness } from './retina.mjs';
import { steppedInit } from './stepped-page.mjs';

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
// (lightness by a table: a cube root a pixel, nine pictures a cell, was half of a cell's arithmetic)
const STEPS = 4096, LIGHTNESS = Float32Array.from({ length: STEPS + 2 }, (_, i) => lightness((i / STEPS) ** 2));

/**
 * The light of a picture (RGBA bytes, `dpr` pixels to one of CSS): three numbers for each CSS pixel, the mean of the screen's own pixels in it. `into` gets it, so many times as strong as `much` says, on top of what it
 * holds: a list of both, for a picture has a part in several means.
 */
export function lightOf(rgba, W, H, dpr = 1, into = null, much = [1]) {
  const k = Math.max(1, Math.round(dpr)), w = Math.floor(W / k), h = Math.floor(H / k), outs = into || [new Float32Array(3 * w * h)], part = 1 / (k * k), [A, B = null, C = null] = outs, [a, b = 0, c = 0] = much.map((m) => m * part);
  for (let y = 0; y < h * k; y++) for (let x = 0, p = 4 * y * W, row = 3 * ((y / k) | 0) * w; x < w; x++) for (let i = 0; i < k; i++, p += 4) for (let q = row + 3 * x, o = 0; o < 3; o++, q++) {
    const v = LIN[rgba[p + o]];
    A[q] += a * v; if (B) { B[q] += b * v; C[q] += c * v; }
  }
  return { w, h, light: A };
}

/**
 * The exposures that a moving picture may have had, by how far back in the way each sharp picture stands (`at`, in steps of a frame: 0 where
 * the moving picture is, 1 where the one before it was): the even step, the page's own soft end (a tent of two steps, src/exposure.js) and
 * an even exposure of two. → { step, soft, long }, the weight of each picture in each, summing to 1. A picture stands for the part of the
 * way that is nearest to it, so uneven places do no harm.
 */
export function weightsOf(at) {
  const order = at.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), out = {};
  const upTo = {                                             // (how much of each exposure falls between 0 and x)
    step: (x) => Math.min(1, Math.max(0, x)),
    soft: (x) => (x <= 0 ? 0 : x < 1 ? (x * x) / 2 : x < 2 ? 1 - ((2 - x) * (2 - x)) / 2 : 1),
    long: (x) => Math.min(1, Math.max(0, x / 2)),
  };
  for (const [name, F] of Object.entries(upTo)) {
    const w = new Float64Array(at.length);
    order.forEach(([x, i], k) => { w[i] = F(k + 1 < order.length ? (x + order[k + 1][0]) / 2 : 2) - F(k ? (x + order[k - 1][0]) / 2 : 0); });
    out[name] = w;
  }
  return out;
}

/**
 * Which way the picture goes at each place, from the first few of its sharp pictures (nearest first; `at`: how far back on the way each stands, in steps): for every tile of WAY px the direction in which one picture
 * best goes over into the next, by the light's own slopes there and round it (Lucas and Kanade), at half the size. A tile that shows nothing takes its neighbours'. → { cols, x, y: a unit vector for each tile, px: and how far it goes
 * along that in a step, back }.
 */
const WAY = 24;
export function wayOf(pictures, at = pictures.map((_, i) => i)) {
  const { w, h } = pictures[0], hw = w >> 1, hh = h >> 1, side = WAY / 2, cols = Math.ceil(hw / side), rows = Math.ceil(hh / side), sums = new Float64Array(5 * cols * rows);
  const small = pictures.map(({ light }) => {
    const a = new Float32Array(hw * hh), b = new Float32Array(hw * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) { const i = 3 * (2 * y * w + 2 * x), j = i + 3 * w; let s = 0; for (const o of [i, i + 3, j, j + 3]) s += 0.2126 * light[o] + 0.7152 * light[o + 1] + 0.0722 * light[o + 2]; a[y * hw + x] = Math.sqrt(s / 4); }
    // (smoothed, so that a thin line is wide enough to be followed from one picture to the next)
    for (let k = 0; k < 2; k++) for (const [from, to, step, n, m, over] of [[a, b, 1, hw, hh, hw], [b, a, hw, hh, hw, 1]]) for (let v = 0; v < m; v++) { let t = 0; const at = (u) => v * over + Math.min(n - 1, Math.max(0, u)) * step; for (let u = -2; u <= 2; u++) t += from[at(u)]; for (let u = 0; u < n; u++) { to[at(u)] = t / 5; t += from[at(u + 3)] - from[at(u - 2)]; } }
    return a;
  });
  for (let k = 0; k + 1 < small.length; k++) for (let y = 1; y < hh - 1; y++) for (let x = 1; x < hw - 1; x++) {
    const i = y * hw + x, A = small[k], B = small[k + 1], gx = A[i + 1] - A[i - 1] + B[i + 1] - B[i - 1], gy = A[i + hw] - A[i - hw] + B[i + hw] - B[i - hw], d = 4 * (A[i] - B[i]), q = 5 * (((y / side) | 0) * cols + ((x / side) | 0));
    sums[q] += gx * gx; sums[q + 1] += gx * gy; sums[q + 2] += gy * gy; sums[q + 3] += gx * d; sums[q + 4] += gy * d;
  }
  const n = cols * rows, X = new Float32Array(n), Y = new Float32Array(n), px = new Float32Array(n), sure = new Float32Array(n), apart = (at.at(-1) - at[0]) / Math.max(1, at.length - 1), near = new Float64Array(5);
  for (let q = 0; q < n; q++) {
    // (with the tiles round it: one straight side alone tells how far it goes across itself, and not which way)
    const c = q % cols, r = (q / cols) | 0; near.fill(0);
    for (let j = Math.max(0, r - 1); j <= Math.min(rows - 1, r + 1); j++) for (let k = Math.max(0, c - 1); k <= Math.min(cols - 1, c + 1); k++) for (let i = 0; i < 5; i++) near[i] += (2 - Math.abs(j - r)) * (2 - Math.abs(k - c)) * 0.25 * sums[5 * (j * cols + k) + i];
    const [xx, xy, yy, bx, by] = near, e = 1e-3 * (xx + yy) + 1e-6, det = (xx + e) * (yy + e) - xy * xy, vx = ((yy + e) * bx - xy * by) / det, vy = ((xx + e) * by - xy * bx) / det, l = Math.hypot(vx, vy);
    if (xx + yy > 0.02 && l > 0.05) { X[q] = vx / l; Y[q] = vy / l; px[q] = (2 * l) / apart; sure[q] = 1; }
  }
  for (let left = sure.indexOf(0) >= 0 ? cols + rows : 0; left > 0; left--) {
    const was = sure.slice(); let any = false;
    for (let q = 0; q < n; q++) {
      if (was[q]) continue;
      const c = q % cols, r = (q / cols) | 0; let vx = 0, vy = 0, far = 0, of = 0;
      for (const [j, k] of [[r, c - 1], [r, c + 1], [r - 1, c], [r + 1, c]]) if (k >= 0 && k < cols && j >= 0 && j < rows && was[j * cols + k]) { const t = j * cols + k; vx += X[t]; vy += Y[t]; far += px[t]; of++; }
      const l = Math.hypot(vx, vy); if (l > 1e-3) { X[q] = vx / l; Y[q] = vy / l; px[q] = far / of; sure[q] = 1; any = true; }
    }
    if (!any) break;
  }
  return { cols, x: X, y: Y, px };
}

/**
 * The fine structure of a picture along its way: how far each pixel stands out from the mean of the two that lie `r` px before and behind it, in lightness, the most of its three colours. An even smear has next to
 * none, however strong its sides are, for they run along the way.
 */
export function fineOf({ light, w, h }, way, r) {
  const n = w * h, out = new Float32Array(n), L = new Float32Array(n);
  for (let c = 0; c < 3; c++) {
    for (let i = 0, p = c; i < n; i++, p += 3) L[i] = LIGHTNESS[(Math.sqrt(Math.min(1, light[p])) * STEPS + 0.5) | 0];
    for (let y0 = 0, q = 0; y0 < h; y0 += WAY) for (let x0 = 0; x0 < w; x0 += WAY, q++) {
      const t = Math.min(way.x.length - 1, ((y0 / WAY) | 0) * way.cols + Math.min(way.cols - 1, (x0 / WAY) | 0)), dx = r * way.x[t], dy = r * way.y[t], ix = Math.floor(dx), iy = Math.floor(dy), fx = dx - ix, fy = dy - iy;
      const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), d = (1 - fx) * fy, e = fx * fy;
      for (let y = Math.max(y0, r + 1); y < Math.min(h - r - 1, y0 + WAY); y++) for (let x = Math.max(x0, r + 1), i = y * w + x; x < Math.min(w - r - 1, x0 + WAY); x++, i++) {
        const f = i + iy * w + ix, g = i - iy * w - ix, v = Math.abs(L[i] - 0.5 * (a * (L[f] + L[g]) + b * (L[f + 1] + L[g - 1]) + d * (L[f + w] + L[g - w]) + e * (L[f + w + 1] + L[g - w - 1])));
        if (v > out[i]) out[i] = v;
      }
    }
  }
  return out;
}

/** The most that `a` has within `r` pixels of each place. */
export function mostNear(a, w, h, r) {
  const row = new Float32Array(a.length), out = new Float32Array(a.length);
  for (let y = 0; y < h; y++) for (let x = 0, o = y * w; x < w; x++) { let m = 0; for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) if (a[o + i] > m) m = a[o + i]; row[o + x] = m; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) if (row[j * w + x] > m) m = row[j * w + x]; out[y * w + x] = m; }
  return out;
}

/** What a reading goes by. CSS px and steps of lightness. */
export const READ = Object.freeze({
  FINE: 3,        // what is finer than so many px along the way is fine
  NEAR: 3,        // what the truth has within so many px of a place explains what the moving picture has there
  MORE: 1.3,      // … up to so many times as strong
  FLOOR: 5,       // and by less than this nobody is told anything: a comb of an exposure's moments, a picture's grain
  TILE: 12,       // places are gathered on tiles of so many px
  INK: 4,         // a tile counts from so many px² of it
  KEPT: 0.3,      // … that have so much of what a sharp picture has there
  SEEN: 6,        // and a place from so strong (a white line at a third of its strength over a bright print has 10)
  EDGE: 2.4,      // where the way of so many steps begins outside of the window, the picture there is told apart: what comes in is in no picture that an exposure could be made of (QUEUE.md, 17)
});

/** What the truths explain: the finest that any of them has near each place, up to so many times as strong and by so much more (READ). */
export function toldBy(truths, way, read = READ) {
  const { w, h } = truths[0], had = new Float32Array(w * h);
  for (const t of truths) { const f = fineOf(t, way, read.FINE); for (let i = 0; i < f.length; i++) if (f[i] > had[i]) had[i] = f[i]; }
  const told = mostNear(had, w, h, read.NEAR);
  for (let i = 0; i < told.length; i++) told[i] = read.MORE * told[i] + read.FLOOR;
  return told;
}
/** What of a picture's fine structure is beyond that, place by place, in lightness. */
export function sharpOver(picture, way, told, read = READ) {
  const f = fineOf(picture, way, read.FINE);
  for (let i = 0; i < f.length; i++) f[i] = Math.max(0, f[i] - told[i]);
  return f;
}

/**
 * Where a moving picture keeps fine structure that its truth has not.
 *   moving      the picture, { w, h, light } (lightOf)
 *   sharp       the same picture with no exposure, at the same place
 *   way, told   which way it goes (wayOf), and what the truths explain (toldBy)
 * → { places: [{ x, y, w, h, ink, strong, kept, score, edge }], score, map }: a place's box (edge: it lies where the window's edge is to blame, and is not in the score); how many px² ride sharp in it; how far they stand out
 * (L*, the root of the mean square); how much that is of what a picture with no exposure has there (1: all of it; far more: no layer that rides sharp, but something that the exposure itself makes, a comb or a hard end); and the whole of it,
 * sqrt(px²) × L*, by which places and cells are set in order. `map` has it pixel by pixel.
 */
export function readSharp({ moving, sharp, way, told, read = READ }) {
  const { w, h } = moving, map = sharpOver(moving, way, told, read), full = sharpOver(sharp, way, told, read), T = read.TILE, cols = Math.ceil(w / T), rows = Math.ceil(h / T), of = () => new Float64Array(cols * rows), ink = of(), is = of(), all = of(), out = of();
  const outside = (x, y) => { const q = ((y / WAY) | 0) * way.cols + ((x / WAY) | 0), far = read.EDGE * way.px[Math.min(q, way.px.length - 1)], u = x - far * way.x[Math.min(q, way.x.length - 1)], v = y - far * way.y[Math.min(q, way.y.length - 1)]; return u < 0 || v < 0 || u > w || v > h; };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const t = ((y / T) | 0) * cols + ((x / T) | 0); if (map[i] > 0) { const e = map[i] * map[i]; ink[t]++; is[t] += e; if (outside(x, y)) out[t] += e; } all[t] += full[i] * full[i]; }
  // (tiles that touch are one place)
  const rides = (t) => ink[t] >= read.INK && is[t] >= read.KEPT ** 2 * all[t], seen = new Uint8Array(cols * rows), places = [];
  for (let t0 = 0; t0 < seen.length; t0++) {
    if (seen[t0] || !rides(t0)) continue;
    const todo = [t0], box = [cols, rows, -1, -1]; let px = 0, e = 0, f = 0, g = 0; seen[t0] = 1;
    while (todo.length) {
      const t = todo.pop(), c = t % cols, r = (t / cols) | 0;
      px += ink[t]; e += is[t]; f += all[t]; g += out[t];
      box[0] = Math.min(box[0], c); box[1] = Math.min(box[1], r); box[2] = Math.max(box[2], c); box[3] = Math.max(box[3], r);
      for (let j = Math.max(0, r - 1); j <= Math.min(rows - 1, r + 1); j++) for (let k = Math.max(0, c - 1); k <= Math.min(cols - 1, c + 1); k++) { const u = j * cols + k; if (!seen[u] && rides(u)) { seen[u] = 1; todo.push(u); } }
    }
    places.push({ x: box[0] * T, y: box[1] * T, w: Math.min(w, (box[2] + 1) * T) - box[0] * T, h: Math.min(h, (box[3] + 1) * T) - box[1] * T, ink: px, strong: Math.sqrt(e / px), kept: Math.min(9.99, Math.sqrt(e / Math.max(1e-9, f))), score: Math.sqrt(e), ...(g > 0.5 * e ? { edge: true } : {}) });
  }
  const seenOnes = places.filter((p) => p.strong >= read.SEEN).sort((a, b) => b.score - a.score);
  return { places: seenOnes, score: Math.sqrt(seenOnes.reduce((s, p) => s + (p.edge ? 0 : p.score ** 2), 0)), map };
}

/** How far back a pose stands on the way of the moving picture, in steps: 0 at `now`, 1 at `was`, 2 at `before` (each a list of numbers), and how far beside that way, in steps too. */
export function placeOnWay(pose, now, was, before) {
  const along = (a, b) => { let d = 0, l = 0; for (let i = 0; i < a.length; i++) { d += (pose[i] - a[i]) * (b[i] - a[i]); l += (b[i] - a[i]) ** 2; } return { u: l > 0 ? d / l : 0, l }; };
  const off = (a, b, u, l) => { let s = 0; for (let i = 0; i < a.length; i++) s += (pose[i] - a[i] - u * (b[i] - a[i])) ** 2; return Math.sqrt(s / Math.max(1e-300, l)); };
  const one = along(now, was);
  if (one.u <= 1) return { at: one.u, off: off(now, was, one.u, one.l) };
  const two = along(was, before);
  return { at: 1 + two.u, off: off(was, before, two.u, two.l) };
}

/** Put into the page beside the stepped clock: the hands, how the pane stands, and what lies in it. `px`: how far a frame's step is meant to be. */
export function netPage({ px = 40 } = {}) {
  const S = window.__step, N = (window.__net = {}), page = () => window.orbiflow, pane = () => document.getElementById('slot-main');
  const seen = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.display !== 'none' && +c.opacity > 0.01; };
  /** The page round the pane goes out of sight and keeps its place, for the top line counts on from one picture to the next; and so do the pane's own keys, which stand where they are and may beat. → the pane's box. */
  N.bare = () => {
    const away = (e) => e.style.setProperty('visibility', 'hidden', 'important');
    for (let e = pane(); e && e !== document.body; e = e.parentElement) for (const k of e.parentElement.children) if (k !== e) away(k);
    // (and the plate that the page's frame lays under its column, over the picture)
    const style = document.head.appendChild(document.createElement('style')); style.textContent = '*:has(#slot-main)::before, *:has(#slot-main)::after { visibility: hidden !important; }';
    pane().querySelectorAll('button, input, .jbar, [role="status"]').forEach(away);
    const r = pane().getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  };
  /** The hand is over the middle of the picture: from elsewhere on a disc one long step and many short ones do not go quite the same way, and the sharp pictures stood up to five px beside it by the rim. */
  const mid = () => {
    const r = pane().getBoundingClientRect(), at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, side: Math.min(r.width, r.height) };
    if (page().state().main === 'surface' && !page().unfold.state().open) return at;
    // (the half-plane has its middle one unit over its rim, and a frieze's ring has a hole in the middle: there the hand is on the band)
    const v = page().paintView(), c = document.getElementById('c2').getBoundingClientRect(), g = v.geom, x = g && v.chart === 'uhp' ? g.cx : v.cx, y = g && v.chart === 'uhp' ? g.y0 - g.S : v.chart === 'ring' ? v.cy - (v.euclidGeom ? v.euclidGeom.ringMid : g.S / g.rn) : v.cy;
    return x > 0.1 * v.W && x < 0.9 * v.W && y > 0.1 * v.H && y < 0.9 * v.H && c.width > 0.8 * r.width ? { ...at, clientX: c.left + x, clientY: c.top + y } : at;
  };
  const send = (ev, at) => { (document.elementFromPoint(at.clientX, at.clientY) || document.body).dispatchEvent(ev); };
  const wheel = (o) => { const at = mid(); send(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaMode: 0, clientX: at.clientX, clientY: at.clientY, ...o }), at); };
  /** The hand that takes the whole picture along in its pane (src/place-hand.js): a mouse with Alt, down from its first step until N.lift. */
  let held = null;
  const alt = (type, button, buttons) => held.on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, altKey: true, button, buttons, clientX: held.x, clientY: held.y }));
  N.lift = async () => { if (!held) return; await S.frame(() => { alt('pointerup', 0, 0); held = null; }); };
  let turned = 0;
  const twist = (type, deg) => { const at = mid(), ev = new Event(type, { bubbles: true, cancelable: true, composed: true }); Object.assign(ev, { rotation: deg, scale: 1, clientX: at.clientX, clientY: at.clientY }); send(ev, at); };
  /** So much of a frame's step, by the hand of that name. (A slide goes a little aslant: under one that goes straight across a level line is as sharp as it is at rest.) */
  const hands = {
    scroll: (part) => wheel({ deltaX: part * px * 0.92, deltaY: part * px * 0.39 }),
    place: (part) => {
      if (!held) { const { clientX: x, clientY: y } = mid(); held = { x, y, on: document.elementFromPoint(x, y) || document.body }; alt('pointerdown', 0, 1); }
      held.x += part * px * 0.92; held.y += part * px * 0.39; alt('pointermove', -1, 1);
    },
    zoom: (part) => { const by = -(part * px * 100) / (0.4 * mid().side); wheel({ deltaY: by, ...(page().zip.state().open ? { altKey: true } : { ctrlKey: true }) }); },
    turn: (part) => { if (!turned) twist('gesturestart', 0); turned += (part * px * 180) / Math.PI / (0.35 * mid().side); twist('gesturechange', turned); },
  };
  /** How the pane stands, as numbers that go evenly with an even hand: the pattern's way since the page opened, its zoom and its middle, on a tile that lies open too; the figure's eye and its place; the patch's. */
  let panWas = null, panOff = [0, 0];
  /** The slide of a ball's sheet, on and on: the page takes whole turns of it away. */
  const slid = (pan) => { if (panWas) pan.forEach((v, i) => { const d = v - panWas[i]; if (Math.abs(d) > 2) panOff[i] -= d; }); panWas = pan.slice(); return pan.map((v, i) => v + panOff[i]); };
  const pose = () => {
    const o = page(), m = o.model(), st = m.st, d = o.disc, z = o.zip.state(), flat = (v) => (typeof v === 'number' ? [v] : Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v).flatMap(flat) : v && typeof v === 'object' ? Object.values(v).flatMap(flat) : []);
    return flat([m.kind === 'H' ? o.gone() : st.view || [], st.peircePan ? slid([...st.peircePan]) : [], m.kind === 'E' ? d.riemannView : [], Math.log(o.state().zoom), d.placed().off, o.stage.view, z.open ? [z.q, Math.log(z.zoom || 1)] : []]);
  };
  /** One frame with a hand's part in it, and how the pane stands after it. */
  N.go = async (hand, part = 0) => { await S.frame(hands[hand] && part ? () => hands[hand](part) : null); return pose(); };
  /** What a cell asks for beside its address, one thing after another: features chosen by their place in the row (`choose:0,1`), a generator lit from Play's list (`lit:orbit`). */
  N.act = async (what) => {
    for (const one of (what || '').split('+').filter(Boolean)) {
      const [name, arg = ''] = one.split(':');
      if (name === 'choose') for (const k of arg.split(',')) { const key = page().state().feats[+k]; page().choose(key[0] === 'f' ? { f: Number(key.slice(1)) } : { c: Number(key.slice(1, -1)), s: key.endsWith('-') ? 0 : 1 }); await S.frames(20); }
      if (name === 'lit') {
        page().path.open(); await S.frames(4);
        const ways = [...document.querySelectorAll('#path-ways .path-way')], row = ways.find((b) => b.dataset.way.startsWith(arg)) || ways[0], r = row.getBoundingClientRect(), at = { bubbles: true, cancelable: true, composed: true, pointerId: 9, pointerType: 'pen', isPrimary: true, clientX: r.left + 8, clientY: r.top + 8 };
        for (const type of ['pointerover', 'pointerenter', 'pointermove']) row.dispatchEvent(new PointerEvent(type, at));
        await S.frames(8);
      }
      if (name === 'draw') {                                  // (Draw is empty until something is drawn: three strokes, one over the other, aslant)
        const r = pane().getBoundingClientRect(), hand = (type, x, y) => { const at = { clientX: r.left + r.width * x, clientY: r.top + r.height * y }; send(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 5, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pressure: 0.5, ...at }), at); };
        for (const y of [0.38, 0.5, 0.62]) { await S.frame(() => hand('pointerdown', 0.36, y)); for (let i = 1; i <= 14; i++) await S.frame(() => hand('pointermove', 0.36 + 0.02 * i, y + 0.05 * Math.sin(i / 2))); await S.frame(() => hand('pointerup', 0.64, y)); await S.frames(3); }
        page().drawDo('tool', 'hand'); await S.frames(20);
      }
      if (name === 'plant') {                                 // (a layer of the tool's own that goes with the picture and says nothing of its exposure, for the tool to be tried on)
        const c = document.createElement('canvas'), r = pane().getBoundingClientRect(); c.id = 'planted'; c.width = r.width; c.height = r.height; c.style.cssText = 'position:absolute;inset:0;z-index:3;pointer-events:none'; pane().querySelector('.stage').append(c);
        const x = c.getContext('2d'), P0 = page().model().st.view.slice();
        N.planted = () => { const V = page().model().st.view, s = page().disc.scaleE; x.clearRect(0, 0, c.width, c.height); x.strokeStyle = '#ffffff'; x.lineWidth = 1.5; x.globalAlpha = +arg || 1; x.beginPath(); x.arc(r.width / 2 + (V[2] - P0[2]) * s, r.height / 2 - (V[5] - P0[5]) * s, 60, 0, 7); x.stroke(); };
        const frame = S.frame; S.frame = async (f) => { const got = await frame(f); N.planted(); return got; };
      }
    }
  };
  /** The page up at its address, what is asked for done, a print that goes on by itself held: then the picture is a function of how the pane stands and of nothing else. */
  N.ready = async ({ act = '', shutter = true } = {}) => {
    for (let i = 0; i < 600 && !page()?.state?.().sig; i++) await S.frame();
    await S.frames(90); for (let i = 0; i < 300 && page().shaders().active; i++) await S.frame();
    await N.act(act);
    page().setPrintPaused(true); if (!shutter) page().motion.set({ shutter: 0 });
    await S.frames(24);
    const s = page().state(); return { box: N.bare(), kind: s.kind, says: [s.sig, s.chart, s.print, s.main].join(' '), build: String(window.__ORBIFLOW_BUILD__ || '') };
  };
  N.play = (rate) => { page().path.set({ rate }); page().goOn(true); };
  /** The layers in sight that a painter may have left sharp, each by its name: the canvases, and the labels that stand over them. */
  let layers = [], hid = null;
  N.layers = () => { layers = [...pane().querySelectorAll('canvas, .labels')].filter((e) => seen(e) && (e.tagName === 'CANVAS' || e.childElementCount)); return layers.map((e) => (e.id ? '#' + e.id : '.' + [...e.classList].pop())); };
  /** One of them is taken out of sight, or (-1) the last one is back. */
  N.hide = (i) => { if (hid) { hid.style.removeProperty('opacity'); if (hid.was) hid.style.opacity = hid.was; hid = null; } if (i >= 0) { hid = layers[i]; hid.was = hid.style.opacity; hid.style.setProperty('opacity', '0', 'important'); } };
}

/** The frame of a motion whose picture is read: a hand's filter goes evenly by then, and Play has its pace. */
export const RUN = 10;

/**
 * A view taken in each of its motions: for each, a picture in the middle of the motion, and the sharp ones at even places of the way that this one came.
 *   browser, url   an open Chromium, and where the built page is served
 *   view           { hash, motions: some of 'scroll', 'turn', 'zoom', 'place' (Alt and a drag, which takes the whole picture along), 'play', act }
 *   context        what a Playwright context is given;  px  the step of a frame, CSS px;  sharp  how many sharp pictures to a step, and for how many `steps` back
 *   each(motion, got)    called with each as it is there: { says, kind, build, dpr, moving: a PNG, taken: [{ at, png }], hidden: [{ name, png }] (the moving picture without each of its layers), off, errors },
 *                  or { says, …, note }: why there is nothing to read (stands: the view takes no such motion, as a frieze takes no turn)
 * The hand of any other than Play goes back over its own way for the sharp ones, a small part of its step at a time, with the shutter shut, and then home, where the next motion begins. Play cannot, and a second
 * page goes the same way from the start at a slow pace. (One that went as fast at first and slowed down took another line, on a ball)
 */
export async function takeView(browser, url, view, { context, px = 40, sharp = 20, steps = 2, each }) {
  const errors = [], open = [];
  const pageAt = async (shutter) => {
    const ctx = await browser.newContext(context); open.push(ctx);
    await ctx.addInitScript(steppedInit, { alike: true });
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
    page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
    await page.goto(`${url}#${view.hash}`);
    await page.evaluate(netPage, { px });
    const up = await page.evaluate((o) => window.__net.ready(o), { act: view.act, shutter });
    let gone = 0;                                            // (how far the hand has gone since the page came up, in its own steps)
    return {
      ...up, ask: (f, arg) => page.evaluate(f, arg),
      go: (motion, part = 0) => { gone += part; return page.evaluate(([h, p]) => window.__net.go(h, p), [motion, part]); },
      home: async (motion) => { while (Math.abs(gone) > 1e-6) { const part = Math.max(-1, Math.min(1, -gone)); gone += part; await page.evaluate(([h, p]) => window.__net.go(h, p), [motion, part]); } gone = 0; await page.evaluate(async () => { await window.__net.lift(); await window.__step.frames(20); }); },
      still: async () => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { ...up.box, scale: 1 }, captureBeyondViewport: false })).data, 'base64'),
    };
  };
  const one = async (A, motion) => {
    const says = { says: A.says, kind: A.kind, build: A.build, errors }, poses = [], played = motion === 'play';
    if (played) await A.ask(() => window.__net.play(16));
    // (a slide sets out from half its length on the other side, and so does the hand that takes all of it along: a tile that lies open comes to its wall after a pane's width, and is brought back. A zoom sets out from far out, and is read near the size that the view
    // opens at: ten steps in from there are nearly four times, and the names and the marks had gone out of the window)
    const back = { scroll: RUN / 2, place: RUN / 2, zoom: RUN - 2 }[motion] || 0;
    for (let i = 0; i < back; i++) await A.go(motion, -1);
    for (let i = 0; back && i < 12; i++) await A.go(motion, 1e-3);
    for (let i = 0; i < RUN; i++) poses.push(await A.go(motion, played ? 0 : 1));
    const [before, was, now] = poses.slice(-3), place = (pose) => placeOnWay(pose, now, was, before);
    if (!(Math.hypot(...now.map((v, i) => v - was[i])) > 1e-6)) { await A.home(motion); return { ...says, stands: true, note: 'takes no such motion' }; }
    // (two stills, and the second is kept: the browser shows a canvas when it is asked for a picture)
    await A.still(); const moving = await A.still(), hidden = [], names = await A.ask(() => window.__net.layers());
    for (const [i, name] of names.entries()) { await A.ask((i) => window.__net.hide(i), i); hidden.push({ name, png: await A.still() }); }
    await A.ask(() => window.__net.hide(-1));
    const taken = [], take = async (P, pose) => { const at = place(pose); if (at.at > -1.5 / sharp && at.at < steps + 1.5 / sharp) taken.push({ ...at, png: await P.still() }); return at.at; };
    if (played) {
      const B = await pageAt(false);
      // (Play gathers its pace over the first third of a second, so that its last steps before the picture are short ones)
      await B.ask((rate) => window.__net.play(rate), 16 / (1.6 * sharp));
      for (let i = 0, at = 3; i < 2 * RUN * sharp && at > 0; i++) at = await take(B, await B.go(motion));
    } else {
      const shutter = await A.ask(() => { const was = window.orbiflow.motion.get().shutter; window.orbiflow.motion.set({ shutter: 0 }); return was; });
      // (what is left in the hand's filter runs out first, under a hand that hardly moves: one at rest has the names taken away. Then back to a little ahead of the picture)
      let pose = null; for (let i = 0; i < 10; i++) pose = await A.go(motion, 1e-3);
      for (let i = 0; i < 20 && place(pose).at < -1.4; i++) pose = await A.go(motion, -0.5);
      for (let i = 0, at = place(pose).at; i < (steps + 4) * sharp && at < steps; i++) at = await take(A, await A.go(motion, -1 / sharp));
      await A.home(motion); await A.ask((shutter) => { window.orbiflow.motion.set({ shutter }); }, shutter);
    }
    const off = Math.max(0, ...taken.map((s) => s.off));
    if (taken.length < 0.6 * sharp || off > 0.3) return { ...says, note: taken.length < 0.6 * sharp ? `only ${taken.length} sharp pictures on its way` : `the way back is another: ${off.toFixed(2)} of a step beside it` };
    return { ...says, dpr: context.deviceScaleFactor || 1, moving, hidden, taken, off };
  };
  try {
    const A = await pageAt(true);
    // (Play last, and on a page that no hand has been on: from a zoom that came to its end a page does not come home to the pixel, and Play's other page is a fresh one)
    for (const [i, motion] of [...view.motions].sort((a, b) => (a === 'play') - (b === 'play')).entries()) { let got; try { got = await one(motion === 'play' && i ? await pageAt(true) : A, motion); } catch (e) { got = { errors, says: A.says, note: `could not be taken: ${String(e.message).slice(0, 160)}` }; } await each(motion, got); }
  } finally { for (const ctx of open) await ctx.close(); }
}

/** A taken cell read (readSharp), and for each place the layer that is to blame: the one without which there is less than half of it. `picture`: the moving picture with the places marked, the truth beside it, as a PNG. */
export function readTaken({ moving, taken, hidden, dpr }, { picture = false } = {}) {
  const lit = (png, into, much) => { const p = decodePng(png); return lightOf(p.rgba, p.width, p.height, dpr, into, much); }, M = lit(moving), { w, h } = M, order = taken.slice().sort((a, b) => a.at - b.at), W = weightsOf(order.map((s) => s.at)), names = Object.keys(W);
  const truths = names.map(() => ({ w, h, light: new Float32Array(3 * w * h) })), means = truths.map((t) => t.light), first = order.slice(0, 5).map((s) => lit(s.png)), firstAt = order.slice(0, 5).map((s) => s.at);
  order.forEach((s, k) => { const much = names.map((name) => W[name][k]); if (much.some((m) => m > 0)) lit(s.png, means, much); });
  const near = order.reduce((best, s) => (Math.abs(s.at) < Math.abs(best.at) ? s : best)), S = { P: lit(near.png) };
  const way = wayOf(first, firstAt), told = toldBy(truths, way), read = readSharp({ moving: M, sharp: S.P, way, told }), sum = (map, p) => { let s = 0; for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) s += map[y * w + x] ** 2; return s; };
  if (read.places.length) {
    const without = hidden.map((o) => ({ name: o.name, map: sharpOver(lit(o.png), way, told) }));
    for (const p of read.places) { const all = sum(read.map, p), left = without.map((o) => [sum(o.map, p) / all, o.name]).sort((a, b) => a[0] - b[0]); p.by = left.length && left[0][0] < 0.5 ? left[0][1] : ''; }
  }
  // (a phone has 2.44 of its own pixels to one of CSS, and is read by twos: its places are told in CSS px all the same)
  const css = Math.max(1, Math.round(dpr)) / dpr, inCss = (p) => ({ ...p, ...Object.fromEntries(['x', 'y', 'w', 'h'].map((k) => [k, Math.round(css * p[k])])) });
  return { places: read.places.map(inCss), score: read.score, ...(picture ? { picture: encodeRgbaPng(marked(M, truths[names.indexOf('soft')], read.places), 2 * w + 8, h) } : {}) };
}

/** Two pictures side by side as RGBA, with a frame round each place in the first. */
function marked(M, T, places) {
  const { w, h } = M, side = 2 * w + 8, out = new Uint8Array(4 * side * h).fill(255), enc = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  for (const [P, at] of [[M, 0], [T, w + 8]]) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) out[4 * (y * side + at + x) + c] = Math.round(enc(Math.min(1, P.light[3 * (y * w + x) + c])));
  const dot = (x, y) => { if (x >= 0 && y >= 0 && x < w && y < h) out.set([255, 60, 60, 255], 4 * (y * side + x)); };
  for (const p of places) for (let d = 1; d <= 2; d++) { for (let x = p.x - d; x < p.x + p.w + d; x++) { dot(x, p.y - d); dot(x, p.y + p.h + d - 1); } for (let y = p.y - d; y < p.y + p.h + d; y++) { dot(p.x - d, y); dot(p.x + p.w + d - 1, y); } }
  return out;
}

// ---------------------------------------------------------------------------------------------- the grid

/** One surface of each kind, by the charts it has. What a print, a chart and a kind are called is asked of the page's own lists (gridOf). */
const KINDS = [
  { sig: '3333', kind: 'H' }, { sig: '632', kind: 'wallpaper' }, { sig: '*532', kind: 'centro' }, { sig: '532', kind: 'noncentro', few: true }, { sig: '22i', kind: 'frieze' }, { sig: '5.', kind: 'rosette' }, { sig: 'ff', kind: 'tube' },
];
/** The surfaces whose figure is looked at: cone points, a handle and a cross-cap (his), mirrors, a cusp, funnels, a handle alone, a flat pillow, a torus, a ball, a frieze, a rosette. */
const SHAPES = ['3333', 'o3x', '*642', '23i', 'fff', 'oo', '2222', 'o', '*532', '22i', '5.'];
/** The places on Unfold's way: the figure opening, the flat tile, among the copies, the end. */
const STOPS = [['opens', 0.3], ['tile', 0.5], ['copies', 0.75], ['end', 1]];
/** The Surface's stages, by what their address says. */
const STAGES = [['surface', 'dec=0'], ['surface-scissors', 'dec=1'], ['zip', 'dec=0&zip=1.5'], ...STOPS.map(([place, unf]) => [`unfold-${place}`, `dec=0&unf=${unf}`])];
const HANDS = ['scroll', 'turn', 'zoom', 'place'];
/** The charts that came once the views had their budgets (data/budgets.json): each stands at a turn of its own, for one more in the round would put every view after it in another print, whose budget nobody has. */
const LATER = { inverted: 0, geodesic: 4, 'tube ring': 5 };
/**
 * And the prints that did: the Waves (Wed 30 Dec 2026) and the Pinwheels and the Checkerboard (Fri 1 Jan 2027). In the Pattern a print's motion goes by its place among the others, and the stages of the Surface go through the prints by turns, so a line that is new in the middle of the list
 * would put every view after it in another motion or another print. So these stand at a turn of their own as well, and have views of their own on the Surface: each shape in one stage, the stages one after another. All of them come
 * behind the others', for a night takes the list in parts, by the places in it.
 */
export const LATER_PRINTS = { fields: 1, wheels: 2, checker: 3, triskele: 4 };

/**
 * The views of the net, each { name, hash, motions, act }: name is <stage>/<surface>/<chart>/<print>, or <stage>/<surface>/<print> for the Surface; a cell is a view and one of its motions.
 *   the Pattern   every print of the list in every chart of every kind, each in one motion in its turn, and the Pebbles in all five; and over every chart what the page lays on the picture: the names and what is
 *                 chosen, with the scissors on, and a generator that is lit, over four painters in turn
 *   the Surface   closed, with and without the scissors; at four places of Unfold's way; and Zip it up; under the four motions of a hand, each surface and stage in another print
 * `lists`: { prints, chartsOf(kind) }, from the page's own sources, so that a print or a chart that comes to them is a cell the same day. (One that comes to stay goes into LATER or LATER_PRINTS, before its budgets are set)
 */
export function gridOf({ prints, chartsOf }) {
  const views = [], late = [], add = (name, hash, motions, act = '') => (name.split('/').pop() in LATER_PRINTS ? late : views).push({ name, hash, motions, act }), all = [...HANDS, 'play'], over = ['pebbles', 'jets', 'weave', 'clocks'];
  const known = prints.filter((p) => !(p in LATER_PRINTS)), turnOf = (p) => LATER_PRINTS[p] ?? known.indexOf(p);
  let turn = 0;
  for (const { sig, kind, few } of KINDS) for (const chart of few ? chartsOf(kind).filter((c) => !chartsOf('centro').includes(c)) : chartsOf(kind)) {
    const at = `k=${sig}&chart=${chart}`, nth = LATER[`${kind} ${chart}`] ?? LATER[chart] ?? turn++, print = over[nth % over.length];
    for (const p of prints) add(`pattern/${sig}/${chart}/${p}`, `${at}&print=${p}&dec=0`, p === 'pebbles' ? all : [all[(nth + turnOf(p)) % all.length]], p === 'draw' ? 'draw' : '');
    add(`scissors/${sig}/${chart}/${print}`, `${at}&print=${print}&dec=1`, HANDS, nth % 3 ? 'choose:0,1' : '');
    add(`lit/${sig}/${chart}/${print}`, `${at}&print=${print}&dec=0`, [all[nth % all.length]], 'lit:');
  }
  const shown = known.filter((p) => p !== 'draw'), onSurface = (sig, print, [stage, words]) => add(`${stage}/${sig}/${print}`, `k=${sig}&print=${print}&tab=surface&${words}`, stage === 'zip' ? HANDS.filter((h) => h !== 'turn') : HANDS);   // (Zip it up takes no twist)
  for (const sig of SHAPES) for (const stage of STAGES) onSurface(sig, shown[turn++ % shown.length], stage);
  for (const p of prints.filter((p) => p in LATER_PRINTS)) SHAPES.forEach((sig, i) => onSurface(sig, p, STAGES[(i + LATER_PRINTS[p]) % STAGES.length]));
  return [...views, ...late];
}
/** Part k of n of a list, `3/12`: every n-th of it, so that each part is of every kind. */
export function partOf(views, words) {
  const [k, n] = String(words || '1/1').split('/').map(Number);
  if (!(n >= 1 && k >= 1 && k <= n)) throw new Error(`no such part: ${words} (as 3/12)`);
  return views.filter((_, i) => i % n === k - 1);
}
