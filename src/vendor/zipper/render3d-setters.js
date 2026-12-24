// render3d-setters.js — what a caller hands the 3D pane (its words: the top of render3d.js), looked over and copied: a
// surface, its points anew, lines, markers, a style.

import { hexToRgb } from '../folding/palette.js';
import { packLines, packMarkers, INK_RGB } from './render3d-lines.js';
import { makeSortScratch, makeProbeScratch } from './render3d-mesh.js';
import { warnOnce } from './render3d-messages.js';
import { ensureLabelStyle } from './render3d-labels.js';

const MARKER_XRAY = 0.45;

/**
 * setStyle's check of a shape print: the print as the renderer keeps it — { I, O, tex: { size, data } }, the small arrays
 * copied, the texture's data array NOT (see the top of render3d.js), O[2] = the range — or a string that says what is wrong
 * with it.
 */
function shapePrint(P) {
  const fine = (a, k) => !!a && a.length >= k && Array.prototype.every.call(a, Number.isFinite);
  if (!fine(P.A, 4) || !fine(P.I, 4) || !fine(P.O, 3)) return 'A (4 numbers), I (4) and O (3) must be finite';
  const T = P.tex;
  if (!T || typeof T !== 'object') return 'no tex';
  const size = T.size, data = T.data;
  if (!Number.isInteger(size) || size < 1) return 'tex.size must be a whole number of texels, at least 1';
  if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray)) return 'tex.data must be a Uint8Array';
  if (data.length < size * size) return `tex.data holds ${data.length} texels; a tex.size of ${size} needs ${size * size}`;
  const range = Number.isFinite(T.range) && T.range > 0 ? +T.range : +P.O[2];
  if (!(range > 0)) return 'the range (tex.range, or O[2]) must be a positive length';
  return { I: Float32Array.from(P.I), O: Float32Array.of(P.O[0], P.O[1], range), tex: { size, data } };
}

/** A colour as three numbers in 0 .. 1, from '#rrggbb' or from them; `fallback` for anything else. */
function toRgb(c, fallback) {
  if (typeof c === 'string') { try { const v = hexToRgb(c); if (v.every(Number.isFinite)) return v; } catch { /* fall through */ } return fallback; }
  if (c && c.length >= 3 && Number.isFinite(c[0] + c[1] + c[2])) return [+c[0], +c[1], +c[2]];
  return fallback;
}

/** The setters of one pane (createRenderer's record). */
export function createSetters(pane, { invalidate }) {
  const { labelLayer, style, surf, lineState, markState, cam } = pane;

  function setSurface(s) {
    const positions = s && s.positions, indices = s && s.indices;
    const n = positions ? (positions.length / 3) | 0 : 0, m = indices ? (indices.length / 3) | 0 : 0;
    pane.content++; pane.swaps++;
    if (!n || !m) { surf.n = surf.m = 0; surf.tint = null; surf.uv = null; surf.fade = null; surf.round = null; invalidate(); return; }
    if (surf.pos.length !== 3 * n) { surf.pos = new Float32Array(3 * n); surf.nrm = new Float32Array(3 * n); }
    surf.pos.set(positions.length === 3 * n ? positions : positions.subarray(0, 3 * n));
    if (surf.tri.length !== 3 * m) { surf.tri = new Uint32Array(3 * m); surf.sorted = new Uint32Array(3 * m); }
    let bad = false;
    for (let i = 0; i < 3 * m; i++) { const v = indices[i]; if (!(v < n)) bad = true; surf.tri[i] = v < n ? v : 0; }
    if (bad) console.warn('render3d.setSurface: an index is out of range');
    if (!surf.scratch || surf.scratch.vdep.length !== n || surf.scratch.tdep.length !== m) surf.scratch = makeSortScratch(n, m);
    if (!surf.probe || surf.probe.gx.length !== n) surf.probe = makeProbeScratch(n);
    surf.tint = s.tint && s.tint.length >= n ? Uint8Array.from(s.tint.length === n ? s.tint : s.tint.subarray(0, n)) : null;
    // how far each vertex has paled toward a rim that runs on (0 .. 1), for a style whose fade is of mode 3
    surf.fade = null;
    if (s.fade && s.fade.length >= n) { const f = new Uint8Array(n); for (let i = 0; i < n; i++) { const v = s.fade[i]; f[i] = v > 0 ? (v < 1 ? Math.round(255 * v) : 255) : 0; } surf.fade = f; }
    surf.round = s.round && s.round.c && s.round.of && s.round.of.length >= n ? s.round : null;
    // the paper coordinates of the vertices (the print is evaluated there); non-finite ones would poison a triangle
    surf.uv = null;
    if (s.uv && s.uv.length >= 2 * n) {
      const uv = Float32Array.from(s.uv.length === 2 * n ? s.uv : s.uv.subarray(0, 2 * n));
      let ok = true;
      for (let i = 0; i < 2 * n; i++) if (!Number.isFinite(uv[i])) { ok = false; break; }
      if (ok) surf.uv = uv;
    }
    surf.n = n; surf.m = m;
    surf.topoDirty = surf.posDirty = surf.sortDirty = true; surf.order = '';
    invalidate();
  }
  function updatePositions(positions) {
    if (!surf.n) return;
    if (!positions || positions.length < 3 * surf.n) { console.warn('render3d.updatePositions: expected ' + 3 * surf.n + ' numbers'); return; }
    surf.pos.set(positions.length === 3 * surf.n ? positions : positions.subarray(0, 3 * surf.n));
    surf.posDirty = true; pane.content++;
    invalidate();
  }
  /** The round holes cut into the sheet, [{ p: the middle, size }] (withCuts, render3d-shaders.js): a step of the same surface, as its points are. */
  function setCuts(holes) {
    if (!pane.cuts) return;
    const now = new Float32Array(pane.cuts.length);
    holes.slice(0, now.length / 4).forEach((h, i) => now.set([h.p[0], h.p[1], h.p[2], h.size], 4 * i));
    if (now.every((v, i) => v === pane.cuts[i])) return;
    pane.cuts.set(now); pane.content++;
    invalidate();
  }
  function setLines(lines) {
    const ref = pane.dashUnit || cam.tRadius || 1;
    const minDim = Math.min(pane.cssW, pane.cssH) || 500;
    lineState.count = packLines(lines || [], ref, ref / (0.45 * minDim), lineState);
    lineState.dirty = true; pane.content++;
    invalidate();
  }
  function setMarkers(markers) {
    const list = [];
    for (const mk of markers || []) {
      if (!mk || !mk.p || !Number.isFinite(mk.p[0] + mk.p[1] + mk.p[2])) continue;
      list.push({ p: [+mk.p[0], +mk.p[1], +mk.p[2]], color: toRgb(mk.color, INK_RGB), size: mk.size > 0 ? +mk.size : 10,
        shape: mk.shape === 'ring' ? 1 : mk.shape === 'square' ? 2 : 0, label: mk.label,
        alpha: mk.alpha == null ? 1 : +mk.alpha, xray: mk.xray == null ? MARKER_XRAY : +mk.xray });
    }
    packMarkers(list, markState);
    markState.list = list; markState.count = list.length; markState.dirty = true; pane.content++; pane.swaps++;
    if (labelLayer && list.some((mk) => mk.label != null && mk.label !== '')) ensureLabelStyle();
    invalidate();
  }
  function setStyle(s) {
    if (!s) return;
    if (s.front !== undefined) style.front = toRgb(s.front, style.front);
    if (s.back !== undefined) style.back = toRgb(s.back, style.back);
    if (s.opacity !== undefined && Number.isFinite(+s.opacity)) style.opacity = Math.min(1, Math.max(0, +s.opacity));
    if (s.print !== undefined) {
      // pattern.js printUniforms(print): a shape print, { mode: 3, A(4), I(4), O(3), tex } (see the top of render3d.js
      // and shapePrint); anything else (null, mode 0, a malformed print) is no print
      // (or a picture of the paper, { mode: 4, tex: a texture of this pane's own context, box: (x, y, 1 / width, 1 / height) on the paper, sides: 2 where the other side's stands beside it }: skin-bake.js)
      const P = s.print;
      if (P && P.mode === 4 && P.tex && P.box) style.print = { picture: P.tex, I: P.box, sides: P.sides || 1 };
      else if (P && P.mode === 3) {
        const sp = shapePrint(P);
        if (typeof sp === 'string') warnOnce('render3d.setStyle: a shape print (mode 3) is left out: ' + sp);
        style.print = typeof sp === 'string' ? null : sp;
      } else style.print = null;
      pane.swaps++;
    }
    for (const key of ['printFront', 'printBack']) {
      const v = s[key];
      if (Array.isArray(v) && v.length >= 2) style[key] = [toRgb(v[0], style[key][0]), toRgb(v[1], style[key][1])];
    }
    if (s.fade !== undefined) {
      // { mode: 1 | 2, p: (lx, ly, offset), q: (lx, ly, offset), k: (begin, end, strength), c: a colour }: the
      // sheet pales into the colour c, by `strength` at most, where the measure of its paper point goes from `begin`
      // to `end`. mode 1: the measure is the length of the two forms p and q (a disc: its radius; a band: the
      // distance from its middle line, with p all zero); mode 2: the form q alone where it is positive (one end of
      // a strip); mode 3: what each vertex of the surface says (setSurface's fade: a collar that bends, which no
      // form of the paper follows; p and q are not read). Anything else: no fade.
      const F = s.fade, fine3 = (a) => a && a.length >= 3 && Number.isFinite(a[0] + a[1] + a[2]);
      const fp = F && (F.mode === 3 ? F.p || [0, 0, 0] : F.p), fq = F && (F.mode === 3 ? F.q || [0, 0, 0] : F.q);
      style.fade = F && (F.mode === 1 || F.mode === 2 || F.mode === 3) && fine3(fp) && fine3(fq) && fine3(F.k)
        ? { mode: F.mode, p: Float32Array.from(fp).subarray(0, 3), q: Float32Array.from(fq).subarray(0, 3), k: Float32Array.from(F.k).subarray(0, 3), c: Float32Array.from(toRgb(F.c, [1, 1, 1])) } : null;
    }
    if (Array.isArray(s.palette)) {
      // up to 16 entries { front: [r,g,b], back: [r,g,b] } (or one colour for both sides), for the tints 4, 5, ...
      for (let i = 0; i < 16 && i < s.palette.length; i++) {
        const e = s.palette[i] || {}, f = toRgb(e.front || e, [0.8, 0.8, 0.8]), b = toRgb(e.back || e.front || e, f);
        style.palF.set(f, 3 * i); style.palB.set(b, 3 * i);
      }
    }
    if (s.background !== undefined) style.background = s.background === null || s.background === 'transparent' ? null : toRgb(s.background, style.background);
    pane.content++;
    invalidate();
  }

  return { setSurface, updatePositions, setCuts, setLines, setMarkers, setStyle };
}
