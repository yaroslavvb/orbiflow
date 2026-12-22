// unfold-look.js — how a scene of Unfold is drawn: the page's look, the lines and the marks of its sheet, and its paper. Pure:
// no DOM, no WebGL.

import { CREASE } from './vendor/folding/folds/crosscap.js';
import { printUniforms } from './vendor/folding/pattern.js';
import { hexToRgb, CREASE_COLOR, PRINT_FRONT, PRINT_BACK, PRINT_OPACITY, SURFACE_FRONT, SURFACE_BACK, SURFACE_OPACITY } from './vendor/folding/palette.js';
import { clamp01, UNFOLD_WIDTHS, pushBaseEdges } from './unfold-scene.js';
import { smooth } from './vendor/zipper/geo/vec.js';
import { fadeCol } from './gl3-mesh.js';

/** When a tile's creases fade, by its fold: the cross-cap's from its flap half closed to the half pillow. */
const CREASE_FADE = { hinge: [0.45, 1], crosscap: [0.5 * CREASE.hingeEnd, CREASE.halfEnd] };
export const LABEL_FADE = Object.freeze([0.12, 0.4]);
export const PATTERN_LABELS = Object.freeze([1.5, 2.6]);
export const ZWSP = '​';
export const PATTERN_TAG = 24;
export const tagOf = (s) => { let n = 0; while (n < s.length && s.charCodeAt(s.length - 1 - n) === 0x200b) n++; return n; };

export const CREASE_RGB = hexToRgb(CREASE_COLOR), COPY_RGB = hexToRgb('#575766'), RIM_RGB = hexToRgb('#8a8a93');
const PRINT_FRONT_RGB = PRINT_FRONT.map(hexToRgb), PRINT_BACK_RGB = PRINT_BACK.map(hexToRgb);
export const DAY_LOOK = Object.freeze({ ink: Object.freeze(hexToRgb('#1a1a1f')) });

export const PAGE_MIRROR = Object.freeze([0.85, 0.23, 0.2]);
/**
 * The line a sheet passes through itself along. His note of Mon 14 Dec 2026, 10:14: "mark it with a red line so I can
 * see a red line indicating where the self-intersection is happening." The red is the one the page's figure draws a
 * cross-cap's seam in (PAGE_MIRROR, as gl3-mesh.js's emitCrosscap has it), the line plain and seen through the sheet
 * in front of it. It is wider than the tile's edge, because the edge lies along it wherever the edge is sewn there
 * (22×'s seam, ×'s on the figure): at 3 px on the edge's 4.5 it read as ink with a red core, purple from afar.
 * unfold-cross.js draws the same line where a fold does not know its own.
 */
export const CROSS_LINE = Object.freeze({ width: UNFOLD_WIDTHS.edge + 0.7, xray: 0.8 });
/** What a view shows of it, for the checks: of the lines handed to the renderer, the ones that are this line (they carry `cross`). */
export function crossShown(lines) {
  let n = 0, length = 0, alpha = 1;
  const at = [];
  for (const l of lines || []) {
    if (!l.cross) continue;
    const p = l.points, m = p.length / 3;
    n++;
    if ((l.alpha ?? 1) < alpha) alpha = l.alpha ?? 1;
    for (let i = 1; i < m; i++) length += Math.hypot(p[3 * i] - p[3 * i - 3], p[3 * i + 1] - p[3 * i - 2], p[3 * i + 2] - p[3 * i - 1]);
    // (its two ends and its middle)
    for (const i of [0, (m - 1) >> 1, m - 1]) at.push([p[3 * i], p[3 * i + 1], p[3 * i + 2]]);
  }
  return { lines: n, length, alpha: n ? alpha : 0, at };
}
export const PAGE_SEAMS = Object.freeze(['#CC79A7', '#332288', '#994F00', '#56B4E9', '#BB5566', '#5D3A9B', '#117733', '#6699CC'].map((h) => Object.freeze(hexToRgb(h))));
export const PRINT_TONE = 0.87;
const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export function pageLook(theme, dark = false) {
  const two = (c) => [[c[0], c[1], c[2]], [c[0] * PRINT_TONE, c[1] * PRINT_TONE, c[2] * PRINT_TONE]];
  const seams = dark ? PAGE_SEAMS.map((c) => mix3(c, [1, 1, 1], 0.22)) : PAGE_SEAMS;
  return {
    ink: theme.ink, copy: dark ? [0.32, 0.32, 0.38] : COPY_RGB, rim: dark ? [0.5, 0.5, 0.56] : RIM_RGB,
    mirror: PAGE_MIRROR, seams, outside: two(theme.front), inside: two(theme.back),
    // (what a rim that runs on pales into: the page's own figures' gray, gl3-mesh.js)
    fade: fadeCol(theme),
  };
}

/**
 * How far the fold's own line is, at t, a line the sheet passes through itself along: 1 it is, 0 it is not yet. The
 * cross-cap's is one whenever the fold gives it (folds/crosscap.js: it grows out of the tip as the sheets come to
 * meet). The bottle's are the tile's own lines, "the lines of the tile that become the curve" (folds/bottle.js): the
 * neck comes in through the wall only as its two ends are sewn, at the very end. Measured on ××, Mon 14 Dec 2026
 * (self-cross.js on the sheet): at t = 1 the neck's end crosses 359 triangles of the wall, at 0.99 it crosses 21, at
 * 0.97 none. Until then unfoldLines keeps those lines as they were, ink and dashed, and takes them to red over the
 * last hundredth, so that nothing jumps.
 */
const BOTTLE_SEWN = 0.01;
export const axisIsCrossing = (scene, t) => (scene && scene.group && scene.group.fold === 'klein' ? smooth((t - (1 - BOTTLE_SEWN)) / BOTTLE_SEWN) : 1);

/** How strong the creases are at t: 1 while the tile bends there, 0 when the fold is complete. */
export function creaseAlpha(scene, t) {
  if (typeof scene.fold.creaseAlpha === 'function') return scene.fold.creaseAlpha(t);
  const f = CREASE_FADE[scene.group.fold];
  return f ? 1 - smooth((t - f[0]) / (f[1] - f[0])) : 1;
}

/**
 * The lines of the mapped scene, bottom to top: the creases, the seams in their zippers' colours, the mirror edges in
 * ink, and last the double line of a shape that passes through itself. k scales the widths (lineScale).
 */
export function unfoldLines(scene, k = 1, look = DAY_LOOK) {
  const lines = [], thin = Math.max(k, 0.85), ink = look.ink;
  const ca = creaseAlpha(scene, scene.t);
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: UNFOLD_WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  pushBaseEdges(lines, scene, k, look);
  // The double line: red where the sheet passes through itself along it (CROSS_LINE), and the tile's own line, ink and
  // dashed as it always was, while it is not that yet (axisIsCrossing).
  const da = scene.axisSeen ?? 1, is = scene.axisIs ?? 1;
  if (da > 0.004) for (const p of scene.axis) {
    if (is < 0.996) lines.push({ points: p, color: ink, width: UNFOLD_WIDTHS.axis * thin, dashed: true, xray: 0.7, ...(da * (1 - is) < 1 ? { alpha: da * (1 - is) } : {}) });
    if (is > 0.004) lines.push({ points: p, color: look.mirror || PAGE_MIRROR, width: CROSS_LINE.width * thin, xray: CROSS_LINE.xray, cross: true, ...(da * is < 1 ? { alpha: da * is } : {}) });
  }
  return linesThrough(scene, lines);
}

export const labelFade = (d) => smooth((d - LABEL_FADE[0]) / (LABEL_FADE[1] - LABEL_FADE[0]));

function visibleCones(scene) {
  const eps = 2e-3 * scene.size, cones = scene.cones, out = [];
  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    let d = Infinity;
    for (let j = 0; j < i; j++) {
      const o = cones[j];
      if (o.cls === c.cls) d = Math.min(d, Math.hypot(o.p[0] - c.p[0], o.p[1] - c.p[1], o.p[2] - c.p[2]));
    }
    if (d >= eps) out.push({ c, d, i });
  }
  return out;
}

export function unfoldMarkers(scene, k = 1, look = DAY_LOOK) {
  const first = [], later = [], sz = Math.max(k, 0.8);
  for (const { c, d, i } of visibleCones(scene)) {
    const m = { p: [c.p[0], c.p[1], c.p[2]], color: look.ink, size: (c.onMirror ? 12 : 11) * sz, shape: c.onMirror ? 'ring' : 'dot', label: c.label };
    if (d === Infinity) { first.push(m); continue; }
    const a = labelFade(d / scene.size);
    m.labelAlpha = a;
    m.label = a < 0.02 ? '' : c.label + ZWSP.repeat(i + 1);
    later.push(m);
  }
  return first.concat(later);
}

export function unfoldPoints(scene) {
  // (a point at infinity has no mark, as on the page: marks.js, `marked`)
  return visibleCones(scene).filter(({ c }) => Number.isFinite(c.order)).map(({ c, d }) => ({
    p: [c.p[0], c.p[1], c.p[2]], order: c.order, onMirror: c.onMirror, cls: c.cls, alpha: d === Infinity ? 1 : labelFade(d / scene.size),
  }));
}

/**
 * A sheet is solid: nothing shows through it, and what lies behind it is not seen. His note of Fri 11 Dec 2026,
 * 22:06, on ∗532: "the ball has opacity I think that's unnecessary. Generally speaking, the unfolding shapes, I
 * don't need opacity unless it has internal surfaces like Klein bottle, but generally make it, solid, no
 * transparency." Not so a shape that passes through itself, The Folding's Klein bottle and its cross-cap: such a
 * sheet stays a little clear as it was, and its lines show through it, the double line among them.
 */
export const sheetIsSolid = (scene) => !!scene && !(scene.group && (scene.group.fold === 'klein' || scene.group.fold === 'crosscap' || scene.group.fold === 'projective' || scene.group.crosscap));
/** The lines as the sheet shows them: through a solid one, none. */
export function linesThrough(scene, lines) {
  if (sheetIsSolid(scene)) for (const l of lines) l.xray = 0;
  return lines;
}
/**
 * The renderer's style for the sheet (the same at every t). With a print: The Folding's paper, front teal and back sand in two tones
 * each; solid, or nearly opaque where the shape passes through itself (sheetIsSolid). Without a print (one that
 * could not be made): its plain sheet, solid or translucent likewise.
 */
export function paperOf(scene, t = 1, look = null, tone = 1) {
  const solid = sheetIsSolid(scene), PRINT_OP = solid ? 1 : PRINT_OPACITY, PLAIN_OP = solid ? 1 : SURFACE_OPACITY;
  if (look && look.outside && look.inside) {
    // The page's look. The Folding's rule is kept (a sheet with two sides, and a tile that ends turned over swaps
    // them), its colours are not: the side of the sheet that the closed surface shows the eye is the figure's
    // outside, teal, as every figure of the page is, and the other side its inside, sand. So a surface that closes
    // over the top of its tile (the pillows, the torus, the tube, the bottle) opens to show sand, and its flat tile
    // and its pattern are sand; a tile that does not fold (a kaleidoscope's), and the one-sided surfaces whose sheet
    // lies top side out (the Moebius band, the cross-cap), stay teal. tone: how much of the print's second tone
    // shows (0 none: one colour).
    const topOut = scene.seenTop > 0.5;
    // (a one-sided surface that the page draws all in one colour starts its first leg so, and its sheet takes on its
    // second side on the way: mapLead)
    const own = scene.twoTone ?? 1, inside = own < 1 ? look.inside.map((c, i) => mix3(look.outside[i], c, own)) : look.inside;
    const q = (pair) => [pair[0], mix3(pair[0], pair[1], clamp01(tone))];
    const top = q(topOut ? look.outside : inside), under = q(topOut ? inside : look.outside);
    const cols = { printFront: top, printBack: under };
    // (fade: the rim of a surface that runs on without end, toward which its sheet pales as the page's figure does:
    // unfold-open.js. It goes with the colours, so a surface that has none puts the last one's down.)
    const fade = scene.fade ? { ...scene.fade, c: look.fade || [1, 1, 1] } : null;
    const key = 'page|' + scene.id + '|' + clamp01(tone).toFixed(3) + '|' + [...top[0], ...under[0], ...(fade ? fade.c : [])].map((x) => x.toFixed(3)).join(',');
    if (scene.print) {
      if (!scene.printU) scene.printU = printUniforms(scene.print);
      return { key, printKey: 'print|' + scene.id, colours: { opacity: PRINT_OP, fade, ...cols }, style: { print: scene.printU, opacity: PRINT_OP, fade, ...cols } };
    }
    const plain = { opacity: PRINT_OP, fade, front: top[0], back: under[0] };
    return { key, printKey: 'plain|' + scene.id, colours: plain, style: { print: null, ...plain } };
  }
  if (scene.print) {
    return { key: 'print|' + scene.id, style: { print: scene.printU || printUniforms(scene.print), opacity: PRINT_OP, printFront: PRINT_FRONT_RGB, printBack: PRINT_BACK_RGB } };
  }
  return { key: 'plain|' + scene.id, style: { print: null, opacity: PLAIN_OP, front: SURFACE_FRONT, back: SURFACE_BACK } };
}

/** Widths follow the pane as The Folding's do: 1 at 520 px, down to 0.72 on a phone, up to 1.1. */
export function lineScale(cssW, cssH) {
  const m = Math.min(cssW || 520, cssH || 520);
  return Math.max(0.72, Math.min(1.1, m / 520));
}
