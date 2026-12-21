// famous.js — Famous Orbifolds & Symmetry Groups selector sheet: two-tier bags/trays picker with glide/swipe physics.
//
// famousTree, peekOf, traysOf, trayLayout and layout measures are pure; createFamous mounts the interactive dialog sheet.

import { FAMOUS } from './famous-data.js';
import { attachPull } from './sheet-pull.js';
import { GLIDE, slidePlan, slideBlur, slideFollow, slideGoes, slideSpan, slidePace, glidePlan, glidePace, glideBlur, glideTop, glideThrift } from './slide.js';
import { createWheelTail } from './wheel-tail.js';
import { createWheelKind } from './wheel-kind.js';

/** The showcase: every entry has a card there, opened by #id=<its id>. */
export const SHOWCASE = 'https://yaroslavvb.github.io/animated-groups-fable/famous-orbifolds.html';
/** Two features, two handles: it draws the spheres, the flat ones and the friezes, still, at #k=<its key>. */
export const TWO_FEATURES = 'https://yaroslavvb.github.io/animated-groups-fable/two-features-two-handles.html';

/** Why this page does not draw an entry, by the code its data carries (tools/build-famous.mjs, whyOf). */
export const WHY = {
  sphere: 'It lives on the sphere. This page draws hyperbolic surfaces, and of the flat ones 2222.',
  frieze: 'It is flat: a frieze, a strip. This page draws hyperbolic surfaces, and of the flat ones 2222.',
  flat: 'It is flat. Of the flat ones this page draws 2222 only.',
  bad: 'A bad orbifold: no pattern has it for its symmetry, on the sphere, in the plane or in the hyperbolic plane.',
  big: 'It has an order of ten or more. The page reads one digit an order: 2 to 9, or ∞.',
  half: 'Its mirrors end at open funnels. The page has no such end.',
  cross: 'It has a crosscap. Crosscaps are not built here.',
  polygon: 'A mirror with corners, on a surface of fewer than three features: there is no neck to cut round.',
  cylinder: 'A cylinder round one closed geodesic: there is nothing to cut it into.',
  many: 'It has more than eight features (a handle counts two).',
};

const sentence = (t) => { const s = String(t || '').trim(); return s ? s[0].toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.') : ''; };

/**
 * The tree the sheet shows. `read(ascii)` is the page's reader: { text } (the signature as the page writes it) where
 * the page opens that surface, { error } where it does not. Every entry of the list is in the tree; each has
 *   live  the page opens it;   text  its signature as the page writes it (live ones);   why  a sentence (the others).
 * Returns { cats: [{ id, title, badge, n, live, subs: [{ id, title, about, n, live, entries }], entries }], entries,
 * n, live }: a kind's `subs` are the list's own families; its `entries` are all its groups, a family after another.
 */
export function famousTree(read, data = FAMOUS) {
  const entries = data.entries.map((e) => {
    const r = read(e.ascii), live = !!(r && r.text);
    return { ...e, live, text: live ? r.text : '', why: live ? '' : WHY[e.why] || sentence(r && r.error) || 'This page does not draw it.' };
  });
  const cats = data.categories.map((c) => {
    const subs = c.subs.map((s) => {
      const list = entries.filter((e) => e.cat === c.id && e.sub === s.id);
      return { ...s, entries: list, n: list.length, live: list.filter((e) => e.live).length };
    });
    return { id: c.id, title: c.title, badge: c.badge, subs, entries: subs.flatMap((s) => s.entries), n: subs.reduce((a, s) => a + s.n, 0), live: subs.reduce((a, s) => a + s.live, 0) };
  });
  return { cats, entries, n: entries.length, live: entries.filter((e) => e.live).length };
}

// ---------------------------------------------------------------------------------------------- the look of a kind
/**
 * A kind's own colour (a hue, in degrees) and its sign, the picture that stands for it where the first sheet had its
 * name. A tray of the kind is that hue turned a little further (TRAY_TURN in all, from the first tray to the last).
 */
export const LOOKS = {
  spherical: { hue: 212, sign: 'globe' },
  rosettes: { hue: 338, sign: 'rose' },
  friezes: { hue: 258, sign: 'strip' },
  wallpapers: { hue: 140, sign: 'bricks' },
  'hyperbolic-triangles': { hue: 22, sign: 'triangle' },
  'modular-cusped': { hue: 312, sign: 'modular' },
  'funnels-schottky': { hue: 44, sign: 'flare' },
  'surfaces-moduli': { hue: 182, sign: 'torus' },
};
/** A family of the list is its kind's hue turned by this much for each family before it (the symbols in a bag). */
export const FAMILY_TURN = 14;
/** The trays of an open bag go from the kind's hue to this much further, in even steps. */
export const TRAY_TURN = 42;
/** The look of a kind; one the table does not know (the list has grown) gets the page's own green and a plain sign. */
export const lookOf = (id) => LOOKS[id] || { hue: 174, sign: 'dots' };

/** How light a colour is to the eye, 0 to 1 (the relative luminance of hsl(hue, sat, light); sat and light 0 to 1). */
export function luminance(hue, sat, light) {
  const c = (1 - Math.abs(2 * light - 1)) * sat, hh = ((((hue % 360) + 360) % 360) / 60), x = c * (1 - Math.abs((hh % 2) - 1)), m0 = light - c / 2;
  const [r, g, b] = hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x];
  const lin = (v) => { const u = v + m0; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
/**
 * The lightness (a percentage, 0 to 100) at which a hue is filled where white stands on it: the filled key of the
 * group on the page, a sign's disc. A green or a yellow is far lighter to the eye than a blue of the same
 * lightness, so one number for all would leave white letters unread on some: each hue gets the lightness at which
 * its luminance is `lum` (white on it is then 4.7 to 1, or more where the hue is dark), and no more than 56, where
 * a colour goes pale. (page.css fills from 5 % above this lightness to 5 % below it, so the letters, in the middle,
 * stand on this one; sat is its --f-on-s.)
 */
export function deepOf(hue, sat = 0.74, lum = 0.17) {
  let lo = 0.1, hi = 0.56;
  for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (luminance(hue, sat, mid) < lum) lo = mid; else hi = mid; }
  return Math.round(lo * 1000) / 10;
}
/**
 * How a hue is filled, in the light theme: { light, ink }, both lightnesses in per cent. Most hues are filled as
 * deep as white letters need (deepOf; ink 100, white). A yellow that deep is mud, an olive or a brown: the yellows,
 * amber to lime (30 to 100 degrees), are filled bright instead, and their letters are dark (ink 12).
 */
const fillMemo = new Map();
export function fillOf(hue) {
  const h = ((hue % 360) + 360) % 360;
  const k = Math.round(h * 10);
  let f = fillMemo.get(k);
  if (!f) {
    f = h >= 30 && h <= 100 ? { light: 50, ink: 12 } : { light: deepOf(h), ink: 100 };
    fillMemo.set(k, f);
  }
  return f;
}

// ------------------------------------------------------------------------------------------------------- the signs
const r1 = (v) => Math.round(v * 10) / 10;
const pt = (p) => `${r1(p[0])} ${r1(p[1])}`;
/** n points on a circle of radius r about the middle of the square, the first at a0 degrees (-90: straight up). */
const ringOf = (n, r, a0 = -90) => Array.from({ length: n }, (_, i) => { const a = ((a0 + (360 * i) / n) * Math.PI) / 180; return [12 + r * Math.cos(a), 12 + r * Math.sin(a)]; });
const starOf = (n, rOut, rIn, a0 = -90) => Array.from({ length: 2 * n }, (_, i) => { const r = i % 2 === 0 ? rOut : rIn, a = ((a0 + (180 * i) / n) * Math.PI) / 180; return [12 + r * Math.cos(a), 12 + r * Math.sin(a)]; });
const closed = (pts) => 'M' + pts.map(pt).join('L') + 'Z';
const stroke = (a, b) => `M${pt(a)}L${pt(b)}`;
/**
 * The polygon of a tiling by regular n-gons, with a little of the tiling round it: where three meet at a corner
 * ({n,3}, the triangles 2 3 n) one more edge leaves each corner, straight out; where four meet ({n,4}, the
 * triangles 2 4 n) each side goes on through its two ends, as the sides of such a tiling do.
 */
function gonSign(n, four = false) {
  const many = n >= 13, r = many ? 7.5 : 6.9, out = many ? 2 : 2.6, v = ringOf(n, r);
  let more = '';
  v.forEach((p, i) => {
    if (!four) { const k = (r + out) / r; more += stroke(p, [12 + (p[0] - 12) * k, 12 + (p[1] - 12) * k]); return; }
    for (const q of [v[(i + n - 1) % n], v[(i + 1) % n]]) { const k = out / Math.hypot(p[0] - q[0], p[1] - q[1]); more += stroke(p, [p[0] + (p[0] - q[0]) * k, p[1] + (p[1] - q[1]) * k]); }
  });
  return [['path', { d: closed(v), 'stroke-width': many ? 1.5 : 1.8 }], ['path', { d: more, 'stroke-width': many ? 1.05 : 1.4 }]];
}
/**
 * An icosahedron seen along the axis through a face: twelve corners, of which the six round the outside make a
 * regular hexagon and the three of the near face stand inside it, 0.618 as far out (the golden section: the face's
 * own radius over that of the ring). Each near corner is joined to the two others and to the three corners of the
 * ring nearest to it.
 */
function icosaSign() {
  const hex = ringOf(6, 9.3), tri = ringOf(3, 9.3 * 0.618);
  let inner = closed(tri);
  tri.forEach((p, i) => { for (const j of [2 * i + 5, 2 * i, 2 * i + 1]) inner += stroke(p, hex[j % 6]); });
  return [['path', { d: closed(hex), 'stroke-width': 1.7 }], ['path', { d: inner, 'stroke-width': 1.15 }]];
}
/** A cube seen along its long diagonal: a hexagon, and the three edges that meet at the near corner. */
function cubeSign() {
  const hex = ringOf(6, 9.2), mid = [12, 12];
  return [['path', { d: closed(hex), 'stroke-width': 1.8 }], ['path', { d: stroke(mid, hex[1]) + stroke(mid, hex[3]) + stroke(mid, hex[5]), 'stroke-width': 1.6 }]];
}
/**
 * A flower of n petals about the middle of the square, the first straight up: each petal leaves the middle, swells
 * to `wide` degrees on either side of its own line and closes in a blunt tip, `r` from the middle.
 */
export function petalsPath(n, r = 9.2, wide = 150 / Math.max(3, n)) {
  const at = (rho, deg) => { const a = (deg * Math.PI) / 180; return [12 + rho * Math.cos(a), 12 + rho * Math.sin(a)]; };
  let d = '';
  for (let k = 0; k < n; k++) {
    const a = -90 + (360 * k) / n;
    d += `M12 12C${pt(at(0.52 * r, a - 1.25 * wide))} ${pt(at(1.02 * r, a - 0.62 * wide))} ${pt(at(r, a))}C${pt(at(1.02 * r, a + 0.62 * wide))} ${pt(at(0.52 * r, a + 1.25 * wide))} 12 12Z`;
  }
  return d;
}
/** A prism on a pentagon, seen from a little above: its top, the four upright edges in sight, the front of its foot. */
function prismSign() {
  const top = [-90, -18, 54, 126, 198].map((d) => { const a = (d * Math.PI) / 180; return [12 + 8.4 * Math.cos(a), 6.5 + 3.3 * Math.sin(a)]; });
  const foot = top.map(([x, y]) => [x, y + 11.2]);
  let d = closed(top);
  for (const i of [1, 2, 3, 4]) d += stroke(top[i], foot[i]);
  d += 'M' + [foot[4], foot[3], foot[2], foot[1]].map(pt).join('L');
  return [['path', { d, 'stroke-width': 1.6 }]];
}
/** An antiprism seen along its axis: outer hexagon, inscribed triangle, dashed inverted triangle. */
function antiprismSign() {
  const hex = ringOf(6, 8.8, -90);
  return [
    ['path', { d: closed(hex), 'stroke-width': 1.7 }],
    ['path', { d: closed([hex[0], hex[2], hex[4]]), 'stroke-width': 1.35 }],
    ['path', { d: closed([hex[1], hex[3], hex[5]]), 'stroke-width': 1.35, 'stroke-dasharray': '2.4 2.2' }],
  ];
}
/** A pentagonal prism seen along its axis: outer pentagon, inner pentagon, five radial spokes. */
function prism5Sign() {
  const out = ringOf(5, 9.0), inn = ringOf(5, 4.8);
  return [
    ['path', { d: closed(out), 'stroke-width': 1.7 }],
    ['path', { d: closed(inn) + out.map((p, i) => stroke(p, inn[i])).join(''), 'stroke-width': 1.35 }],
  ];
}
/** Six inward-curving hyperbolic hexagon sides. */
function poly6Sign() {
  const v = ringOf(6, 8.8, -90);
  let d = `M${pt(v[0])}`;
  for (let i = 0; i < 6; i++) {
    const p = v[i], q = v[(i + 1) % 6];
    const c = [12 + 0.72 * ((p[0] + q[0]) / 2 - 12), 12 + 0.72 * ((p[1] + q[1]) / 2 - 12)];
    d += `Q${pt(c)} ${pt(q)}`;
  }
  return [['path', { d: d + 'Z', 'stroke-width': 1.7 }]];
}

/**
 * The signs, drawn in a square of 24 with a round pen: each a list of shapes, [tag, attributes].
 * Of the kinds (a bag's middle, the head of an open bag):
 *   globe     a sphere, its equator and a meridian;
 *   rose      a flower of five petals: a rosette (five, the turn no wallpaper has);
 *   strip     a band with the same mark again and again;
 *   bricks    a wall, the rows set off by half a brick;
 *   triangle  the disc, and in it a triangle whose sides bend inwards;
 *   modular   the modular surface's piece of the half-plane: the unit circle on the line, and the two upright
 *             sides that rise from it;
 *   flare     a tube that flares open at both ends, the surface of two funnels;
 *   torus     a surface with a handle;
 *   dots      (a kind, or a tray, the tables do not know).
 * Of the trays of an open bag (BOARDS):
 *   icosa, cube, tetra, prism, ball   the solids: an icosahedron, a cube, a tetrahedron, a prism, a plain ball;
 *   turn6, turn4, turn3, turn2        the crystallographers' marks for a centre of rotation: a hexagon, a square, a
 *                                     triangle, a lens, filled;   turn1  a comma, which no turn but the full one
 *                                     brings back;   turn5  a pentagon, which the crystallographers have no need
 *                                     of and the rosettes have;
 *   gon7 ... gon30, gon5x, gon6x      the polygon of a tiling by regular polygons (gonSign);
 *   ideal     the disc with a triangle whose three corners are on its rim: cusps;
 *   horn      a surface with a handle, and a cusp that rises out of it;
 *   flarecusp, flarecone, flarehandle a funnel with a cusp at its other end; with two cone points on its cap; under
 *                                     a handle;
 *   torus2    a surface with two handles;   pillow  a pillow, its four corners cone points;
 *   toruscone a handle with two cone points;   crosscap  a crosscap, as the books draw it: a circle with a cross.
 */
export const SIGNS = {
  globe: [['circle', { cx: 12, cy: 12, r: 8.6 }], ['ellipse', { cx: 12, cy: 12, rx: 3.7, ry: 8.6 }], ['path', { d: 'M3.4 12h17.2' }]],
  rose: [['path', { d: petalsPath(5, 9.6), 'stroke-width': 1.6 }]],
  strip: [['path', { d: 'M2.6 6.6h18.8M2.6 17.4h18.8' }], ['path', { d: 'M4.9 9.6 7.7 12 4.9 14.4M10.6 9.6 13.4 12 10.6 14.4M16.3 9.6 19.1 12 16.3 14.4' }]],
  bricks: [['rect', { x: 3.4, y: 3.4, width: 17.2, height: 17.2, rx: 2.6 }], ['path', { d: 'M3.4 9.13h17.2M3.4 14.87h17.2M12 3.4v5.73M7.7 9.13v5.74M16.3 9.13v5.74M12 14.87v5.73' }]],
  triangle: [['circle', { cx: 12, cy: 12, r: 8.8 }], ['path', { d: 'M12 6.3Q11.3 11.5 7 15.3Q12 13.5 17 15.3Q12.7 11.5 12 6.3Z' }]],
  modular: [['path', { d: 'M2.6 19.4h18.8' }], ['path', { d: 'M4.2 19.4a7.8 7.8 0 0 1 15.6 0' }], ['path', { d: 'M8.1 12.6V3.4M15.9 12.6V3.4' }]],
  flare: [['ellipse', { cx: 12, cy: 4.6, rx: 6.6, ry: 1.9 }], ['path', { d: 'M5.4 4.6C9.4 9.4 9.4 14.6 5.4 19.4M18.6 4.6C14.6 9.4 14.6 14.6 18.6 19.4' }], ['path', { d: 'M5.4 19.4a6.6 1.9 0 0 0 13.2 0' }]],
  torus: [['ellipse', { cx: 12, cy: 12, rx: 9, ry: 5.9 }], ['path', { d: 'M7.3 11.1Q12 15.1 16.7 11.1' }], ['path', { d: 'M9.1 12.4Q12 9.9 14.9 12.4' }]],
  dots: [['path', { d: 'M6.5 6.5h.01M12 6.5h.01M17.5 6.5h.01M6.5 12h.01M12 12h.01M17.5 12h.01M6.5 17.5h.01M12 17.5h.01M17.5 17.5h.01' }]],
  // the solids
  icosa: icosaSign(),
  cube: cubeSign(),
  tetra: [['path', { d: 'M12 2.9 3.1 16.4 13.9 21.1 20.9 16.4ZM12 2.9l1.9 18.2', 'stroke-width': 1.7 }]],
  prism: prismSign(),
  antiprism: antiprismSign(),
  prism5: prism5Sign(),
  ball: [['circle', { cx: 12, cy: 12, r: 8.6 }], ['path', { d: 'M3.4 12a8.6 3.1 0 0 0 17.2 0', 'stroke-width': 1.5 }], ['path', { d: 'M7.1 8.3a6 6 0 0 1 3.3-2.5', 'stroke-width': 1.5 }]],
  // the centres of rotation
  turn8: [['path', { d: closed(starOf(8, 9.4, 5.4, -67.5)), fill: 'currentColor', 'stroke-width': 1.4 }]],
  turn7: [['path', { d: closed(starOf(7, 9.4, 5.0)), fill: 'currentColor', 'stroke-width': 1.4 }]],
  turn6: [['path', { d: closed(ringOf(6, 8.1, 0)), fill: 'currentColor', 'stroke-width': 1.6 }]],
  turn5: [['path', { d: closed(ringOf(5, 8.7).map(([x, y]) => [x, y + 0.8])), fill: 'currentColor', 'stroke-width': 1.6 }]],
  turn4: [['path', { d: closed(ringOf(4, 9, -45)), fill: 'currentColor', 'stroke-width': 1.6 }]],
  turn3: [['path', { d: closed(ringOf(3, 8.6).map(([x, y]) => [x, y + 1.9])), fill: 'currentColor', 'stroke-width': 1.6 }]],
  turn2: [['path', { d: 'M12 3.1Q19.6 12 12 20.9Q4.4 12 12 3.1Z', fill: 'currentColor', 'stroke-width': 1.6 }]],
  turn1: [['path', { d: 'M11.9 4.4a4.9 4.9 0 0 1 4.9 4.9c0 5.3-3.3 9.3-8.8 11.3 2.6-2.3 3.7-4.4 3.6-6.5a4.9 4.9 0 0 1 .3-9.7Z', fill: 'currentColor', 'stroke-width': 1.4 }]],
  // the polygons of the tilings
  gon7: gonSign(7), gon8: gonSign(8), gon9: gonSign(9), gon13: gonSign(13), gon30: gonSign(30),
  gon43: gonSign(4, false), gon5x: gonSign(5, true), gon6x: gonSign(6, true),
  // cusps
  ideal: [['circle', { cx: 12, cy: 12, r: 8.8, 'stroke-width': 1.5 }], ['path', { d: 'M12 3.2A15.24 15.24 0 0 0 19.62 16.4A15.24 15.24 0 0 0 4.38 16.4A15.24 15.24 0 0 0 12 3.2Z', 'stroke-width': 1.7 }]],
  horn: [['path', { d: 'M7.6 12.3C10.6 10.9 11.7 7.6 12 2.6C12.3 7.6 13.4 10.9 16.4 12.3' }], ['path', { d: 'M7.6 12.3C4.9 13.1 3.2 14.5 3.2 16.2 3.2 18.9 7.1 21 12 21c4.9 0 8.8-2.1 8.8-4.8 0-1.7-1.7-3.1-4.4-3.9' }], ['path', { d: 'M8.4 15.9Q12 18.9 15.6 15.9M9.9 16.9Q12 15.1 14.1 16.9', 'stroke-width': 1.6 }]],
  // funnels, and what else the surface has
  flarecusp: [['path', { d: 'M5.4 19.3C10.3 14.6 11.6 9.4 12 2.6C12.4 9.4 13.7 14.6 18.6 19.3' }], ['ellipse', { cx: 12, cy: 19.3, rx: 6.6, ry: 1.9 }]],
  flarecone: [['path', { d: 'M5.4 19.3C8.7 15.8 7.9 11.2 7.9 7.6a4.1 4.1 0 0 1 8.2 0C16.1 11.2 15.3 15.8 18.6 19.3' }], ['ellipse', { cx: 12, cy: 19.3, rx: 6.6, ry: 1.9 }], ['path', { d: 'M10.2 7.5h.01M13.8 7.5h.01', 'stroke-width': 2.5 }]],
  flarehandle: [['ellipse', { cx: 12, cy: 7.9, rx: 8.2, ry: 4.7 }], ['path', { d: 'M8.5 7.5Q12 10.5 15.5 7.5M9.9 8.5Q12 6.7 14.1 8.5', 'stroke-width': 1.6 }], ['path', { d: 'M9.5 12.4C9.6 15.5 8.5 17.6 5.6 19.9M14.5 12.4C14.4 15.5 15.5 17.6 18.4 19.9' }], ['path', { d: 'M5.6 19.9a6.4 1.6 0 0 0 12.8 0', 'stroke-width': 1.6 }]],
  // closed surfaces
  torus2: [['path', { d: 'M2.6 12c0-3.3 2.5-5.3 5.3-5.3 1.7 0 2.8 1 4.1 1 1.3 0 2.4-1 4.1-1 2.8 0 5.3 2 5.3 5.3 0 3.3-2.5 5.3-5.3 5.3-1.7 0-2.8-1-4.1-1-1.3 0-2.4 1-4.1 1-2.8 0-5.3-2-5.3-5.3Z' }], ['path', { d: 'M5.5 11.5Q7.7 13.9 9.9 11.5M6.4 12.3Q7.7 11 9 12.3M14.1 11.5Q16.3 13.9 18.5 11.5M15 12.3Q16.3 11 17.6 12.3', 'stroke-width': 1.5 }]],
  pillow: [['path', { d: 'M4.3 4.3Q12 7.5 19.7 4.3Q16.5 12 19.7 19.7Q12 16.5 4.3 19.7Q7.5 12 4.3 4.3Z' }]],
  quad: [['circle', { cx: 12, cy: 12, r: 8.8, 'stroke-width': 1.4 }], ['path', { d: 'M12 4.6Q10.6 10.6 4.6 12Q10.6 13.4 12 19.4Q13.4 13.4 19.4 12Q13.4 10.6 12 4.6Z', 'stroke-width': 1.7 }]],
  poly6: poly6Sign(),
  toruscone: [['ellipse', { cx: 12, cy: 13.4, rx: 9, ry: 5.8 }], ['path', { d: 'M7.3 12.5Q12 16.5 16.7 12.5M9.1 13.8Q12 11.3 14.9 13.8', 'stroke-width': 1.6 }], ['path', { d: 'M7.6 6.6h.01M16.4 6.6h.01', 'stroke-width': 3.1 }]],
  crosscap: [['circle', { cx: 12, cy: 12, r: 8.6 }], ['path', { d: 'M8.3 8.3l7.4 7.4M15.7 8.3l-7.4 7.4' }]],
};

// --------------------------------------------------------------------------------------------- measures of a symbol
/**
 * How wide a symbol is, in digits: ∞ and ○ are wide, a comma, a bar and a rosette's dot narrow. (A key is a square, and its symbol
 * is set as large as its width lets it be: widthClass says how.)
 */
export function sigWidth(sig) {
  let w = 0;
  for (const ch of String(sig)) w += ch === '∞' ? 1.55 : ch === '○' ? 1.4 : ch === ',' || ch === '|' ? 0.5 : ch === '•' ? 0.6 : ch === '∗' || ch === '*' ? 0.9 : ch === 'c' ? 0.85 : ch === 'f' ? 0.7 : 1;
  return Math.round(w * 100) / 100;
}
/** The class of a symbol's width, 3 (three digits or fewer: the largest letters) to 8 (the smallest). */
export const widthClass = (sig) => Math.max(3, Math.min(8, Math.ceil(sigWidth(sig) - 0.05)));

/** A bag shows a symbol no wider than this while it has narrower ones to show. */
export const PEEK_WIDE = 5.6;
/**
 * The few groups a bag shows of its kind (`cat`, a kind of the tree): at most `max`, as evenly from its families
 * as they come, each family's first ones, in the list's order; a wide symbol is left for the narrower ones. Each
 * is { entry, k }: k is its family's place among the kind's families.
 */
/**
 * A group that takes another's place among the few a bag shows, by their ids: the one left out, and the one shown
 * where it stood. His note of Sat 5 Dec 2026: "in the catalog, top-level selector, O ... should be one of the eight
 * groups that I can choose from ... the star six three two, replace that with O". The one left out is in the bag as
 * before: the bag's sign opens it.
 */
export const PEEK_SWAP = { 'wp-star-632': 'wp-o' };
/** What a bag shows by the rule alone, before any group takes another's place (peekOf). */
export function peekPlain(cat, max = 8) {
  const fams = cat.subs.map((s, k) => ({ k, fit: s.entries.filter((e) => sigWidth(e.sig) <= PEEK_WIDE), rest: s.entries.filter((e) => sigWidth(e.sig) > PEEK_WIDE), take: 0 }));
  const share = Math.ceil(max / Math.max(1, fams.length));
  let left = max;
  for (const f of fams) { f.take = Math.min(share, f.fit.length, left); left -= f.take; }
  // (a family that had fewer than its share leaves room: the others fill it, in order; then the wide ones)
  for (const f of fams) { const more = Math.min(left, f.fit.length - f.take); f.take += more; left -= more; }
  const out = fams.flatMap((f) => f.fit.slice(0, f.take).map((entry) => ({ entry, k: f.k })));
  for (const f of fams) { for (const entry of f.rest) { if (left <= 0) break; out.push({ entry, k: f.k }); left--; } }
  return out;
}
/** The few groups a bag shows: the rule's (peekPlain), with the groups of PEEK_SWAP in the places of those they stand for. */
export function peekOf(cat, max = 8) {
  const out = peekPlain(cat, max);
  for (const [gone, shown] of Object.entries(PEEK_SWAP)) {
    const at = out.findIndex((o) => o.entry.id === gone);
    if (at < 0 || out.some((o) => o.entry.id === shown)) continue;
    cat.subs.some((s, k) => { const entry = s.entries.find((e) => e.id === shown); if (entry) out[at] = { entry, k }; return !!entry; });
  }
  return out;
}
/** Whether a bag has more groups than it shows: only then does its sign open it. */
export const hasMore = (cat, max = 8) => cat.n > peekOf(cat, max).length;

/**
 * Where a bag's symbols stand: the bag is three by three, its sign in the middle (cell 4), and n symbols take these
 * of the eight cells round it, so that what is left empty is left evenly.
 */
export const CELLS = {
  0: [], 1: [1], 2: [3, 5], 3: [1, 6, 8], 4: [0, 2, 6, 8], 5: [0, 1, 2, 6, 8], 6: [0, 1, 2, 6, 7, 8], 7: [0, 1, 2, 3, 5, 6, 8], 8: [0, 1, 2, 3, 5, 6, 7, 8],
};

/** The gap between two bags, px (page.css has the same number). */
export const GAP = { bag: 12 };
/**
 * How n bags stand in rows of `cols` at most: as few rows as hold them, as even as they can be, a longer one first.
 * Eight in rows of four are 4 and 4 (the spheres and the three flat kinds over the four hyperbolic ones); seven
 * were 4 and 3, and in rows of two, 2, 2, 2 and 1.
 */
export function rowsOf(n, cols) {
  if (!(n > 0) || !(cols > 0)) return [];
  const rows = Math.ceil(n / cols), base = Math.floor(n / rows), extra = n % rows;
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0));
}
/**
 * The measures of the bags' board in a room of w by h px: { cols, rows, lines, bagW, bagH, mini }. Two bags a row on
 * a phone held upright, four where the room is wide, each row in the middle of the board (lines: how many bags a
 * row has); a bag is as tall as the room lets it be, between BAG_MIN and BAG_MAX px. A symbol in a bag is a key of
 * its own, a third of what the bag's edge and gaps leave: 30 px tall in the lowest bag, 47 in the tallest. (A room
 * too low for bags of BAG_MIN scrolls.)
 */
export const BAG_MIN = 118, BAG_MAX = 168;
export function bagLayout(w, h, n = 8) {
  const cols = w >= 540 ? 4 : 2;
  const lines = rowsOf(n, cols), rows = Math.max(1, lines.length);
  const bagW = Math.floor((w - GAP.bag * (cols - 1)) / cols);
  const bagH = Math.max(BAG_MIN, Math.min(BAG_MAX, Math.floor((h - GAP.bag * (rows - 1)) / rows)));
  return { cols, rows, lines, bagW, bagH, mini: Math.round(Math.max(10.5, Math.min(15, bagW * 0.078)) * 10) / 10 };
}

// ------------------------------------------------------------------------------------------- the trays of an open bag
/**
 * How an open bag sorts its groups: for a kind, its trays in order, each { id, sign, says, lines, at }.
 *   sign   the tray's own picture (SIGNS);   says  its name, for a screen reader only;
 *   lines  one line of keys or two, each a list of entry ids, null where a place is left empty so that a key
 *          stands over the one it belongs with. In a tray of two lines the upper one holds the groups with a
 *          mirror, the lower one those without, and a group stands over its own subgroup where the list has both
 *          (∗532 over 532; 3∗4 over 433; ∗|∗|∗ over fff, which is two of it);
 *   at     for a tray of one line: 'top' where its groups have mirrors, 'bottom' where they have none. Beside a
 *          tray of two lines it keeps its own height, and stands level with that one's upper line or its lower.
 *
 * The spheres are sorted by their solid: the icosahedron's, the cube's, the tetrahedron's three (3∗2, the
 * pyritohedral one, has the tetrahedron's rotations), the prisms' and antiprisms' (∗22N, 2∗N, 22N), and the three
 * that need no solid (one mirror, the antipodal map, nothing).
 * The rosettes by their turn, from none to a sixth: on each tray the one with mirrors over the one without.
 * The friezes by their turn as well: the four with none (∗∞∞ over ∞∞, ∞∗ over ∞×), the three with a half turn
 * (∗22∞ over 22∞, and 2∗∞), under the marks the rosettes and the wallpapers have for those turns, the comma and
 * the lens. Their bag shows all seven and opens all the same, since his note of Sun 6 Dec 2026, 06:56; until his
 * note of 22:03 that day ("the two groups, they have the same icon. Maybe create better icons") its two trays were
 * made up from the list's families by traysOf, and both stood under the plain sign of dots. (Tried and left: the
 * friezes' two rails with the mark between them. The mark is then seven tenths as large and the rails are ink that
 * both signs share: of the ink of the two signs 17 % was on one alone, where it is 30 % for the plain comma and
 * lens, and at a tray's size the two were slow to tell apart.)
 * The wallpapers by their highest turn, a sixth, a quarter, a third, a half, none: the crystallographers' marks.
 * The hyperbolic triangles by the tiling by regular polygons they belong to: ∗237 and its rotations ({7,3});
 * ∗238, with 3∗4 in it at index 2, and their rotations 238 and 433 ({8,3}); ∗239, 2 3 13, 2 3 30, each alone; ∗245
 * (written twice in the list), its rotations, and ∗552 in it at index 2 ({5,4}); ∗642 with 4∗3 and 2∗32 in it at
 * index 2 and ∗3333 at index 8 ({6,4}). (n∗m is in ∗n(2m)2 at index 2: the mirror through its cone point and its
 * corner halves it.)
 * The cusped ones: one cusp and two cone points (the Hecke groups 2 q ∞, with ∗23∞ over 23∞); more cusps (∗∞∞∞
 * over ∞∞∞); and the roomier ones, a pillow or a handle with a cusp, each under its own crown.
 * The funnels by what else the surface has: nothing (∗|∗|∗ over fff), cusps, cone points, handles.
 * The closed surfaces: handles alone; pillows (∗22222 over 22222); a handle with cone points; and those with a
 * mirror or a crosscap (333∗ over 333×).
 * A kind this table does not know, and any group it leaves out, is handled by traysOf.
 */
export const BOARDS = {
  spherical: [
    { id: 'icosahedron', sign: 'icosa', says: 'The icosahedron and the dodecahedron', lines: [['star-532'], ['532']] },
    { id: 'cube', sign: 'cube', says: 'The cube and the octahedron', lines: [['star-432'], ['432']] },
    { id: 'tetrahedron', sign: 'tetra', says: 'The tetrahedron', lines: [['star-332', '3-star-2'], ['332', null]] },
    { id: 'prisms', sign: 'prism', says: 'Prisms', lines: [['star-222', 'star-223', 'star-226'], ['222', '223', '226']] },
    { id: 'antiprisms', sign: 'antiprism', says: 'Antiprisms and rotoreflections', lines: [['2-star-2', '2-star-3'], ['2x', '3x']] },
    { id: 'pentagonal', sign: 'prism5', says: 'The pentagonal prism', lines: [['star-225'], ['225']] },
    { id: 'plain', sign: 'ball', says: 'Mirrors, pyramids and single axes', lines: [['star-hemi', '2-star', 'star-22', 'star-33'], ['cross-rp2', 'trivial-1', '22', '33']] },
  ],
  rosettes: [
    { id: 'one', sign: 'turn1', says: 'No turn', lines: [['rosette-star-1'], ['rosette-1']] },
    { id: 'half', sign: 'turn2', says: 'A half turn', lines: [['rosette-star-2'], ['rosette-2']] },
    { id: 'third', sign: 'turn3', says: 'A third of a turn', lines: [['rosette-star-3'], ['rosette-3']] },
    { id: 'quarter', sign: 'turn4', says: 'A quarter turn', lines: [['rosette-star-4'], ['rosette-4']] },
    { id: 'fifth', sign: 'turn5', says: 'A fifth of a turn', lines: [['rosette-star-5'], ['rosette-5']] },
    { id: 'sixth', sign: 'turn6', says: 'A sixth of a turn', lines: [['rosette-star-6'], ['rosette-6']] },
    { id: 'seventh', sign: 'turn7', says: 'A seventh of a turn', lines: [['rosette-star-7'], ['rosette-7']] },
    { id: 'eighth', sign: 'turn8', says: 'An eighth of a turn', lines: [['rosette-star-8'], ['rosette-8']] },
  ],
  friezes: [
    { id: 'none', sign: 'turn1', says: 'No turn', lines: [['frieze-star-ii', 'frieze-istar'], ['frieze-ii', 'frieze-ix']] },
    { id: 'half', sign: 'turn2', says: 'A half turn', lines: [['frieze-star-22i', 'frieze-2stari'], ['frieze-22i', null]] },
  ],
  wallpapers: [
    { id: 'sixth', sign: 'turn6', says: 'A sixth of a turn', lines: [['wp-star-632'], ['wp-632']] },
    { id: 'quarter', sign: 'turn4', says: 'A quarter turn', lines: [['wp-star-442', 'wp-4star2'], ['wp-442', null]] },
    { id: 'third', sign: 'turn3', says: 'A third of a turn', lines: [['wp-star-333', 'wp-3star3'], ['wp-333', null]] },
    { id: 'half', sign: 'turn2', says: 'A half turn', lines: [['wp-star-2222', 'wp-2star22', 'wp-22star'], ['wp-2222', 'wp-22x', null]] },
    { id: 'none', sign: 'turn1', says: 'No turn', lines: [['wp-star-star', 'wp-star-cross'], ['wp-o', 'wp-xx']] },
  ],
  'hyperbolic-triangles': [
    { id: 'hexagons', sign: 'gon6x', says: 'Hexagons, four at a corner', lines: [['star-642', '4-star-3', '2-star-32', 'star-3333'], ['642', null, null, null]] },
    { id: 'heptagons', sign: 'gon7', says: 'Heptagons, three at a corner', lines: [['star-237'], ['237']] },
    { id: 'octagons', sign: 'gon8', says: 'Octagons, three at a corner', lines: [['star-238', 'star-238c', 'star-248', 'star-288'], ['238', null, '248', '288']] },
    { id: 'thirty', sign: 'gon30', says: 'Polygons of 30 sides, three at a corner', lines: [['2-3-30']], at: 'bottom' },
    { id: 'pentagons', sign: 'gon5x', says: 'Pentagons, four at a corner', lines: [['star-245', 'star-335', 'star-552'], ['245', '335', '552']] },
    { id: 'quartets', sign: 'gon43', says: 'Quadrilaterals, three at a corner', lines: [['star-433', '3-star-4'], ['433', '337']] },
  ],
  'modular-cusped': [
    { id: 'hecke', sign: 'modular', says: 'Two cone points and a cusp', lines: [['star-23i', null, null, null], ['23i', '24i', '25i', '26i']] },
    { id: 'cusps', sign: 'ideal', says: 'Spheres with cusps only', lines: [['star-iii', null], ['iii', 'iiii']] },
    { id: 'congruence', sign: 'triangle', says: 'Modular subgroups with cone points', lines: [['33i', '2ii', '3ii']], at: 'bottom' },
    { id: 'roomy', sign: 'pillow', says: 'A pillow with cusps, or with a crown that reaches infinity', lines: [['22stari', '333stari'], ['222i', '22ii']] },
    { id: 'handles', sign: 'horn', says: 'A handle with cusps, or with a crown that reaches infinity', lines: [['ostari', null, null], ['oi', 'oii', 'oiii']] },
  ],
  'funnels-schottky': [
    { id: 'funnels', sign: 'flare', says: 'Funnels and nothing else', lines: [['star-star-star', 'star-bar-3', null], ['ff', 'fff', 'ffff']] },
    { id: 'cusps', sign: 'flarecusp', says: 'Funnels and cusps', lines: [['ffi', 'fii']], at: 'bottom' },
    { id: 'cones', sign: 'flarecone', says: 'Cone points and a funnel', lines: [['2fstar', null, null], ['22f', '23f', '222f']] },
    { id: 'handles', sign: 'flarehandle', says: 'Handles and a funnel', lines: [['of', 'off', 'oof']], at: 'bottom' },
  ],
  'surfaces-moduli': [
    { id: 'handles', sign: 'torus2', says: 'Handles and nothing else', lines: [['oo', 'ooo', 'oooo', 'ooooooo']], at: 'bottom' },
    { id: 'pillow3', sign: 'pillow', says: 'Four cones of order 3 on a sphere', lines: [['3333']], at: 'bottom' },
    { id: 'quads', sign: 'quad', says: 'Quadrilaterals and four-cone pillows', lines: [['star-2223', 'star-2225', 'star-2233'], ['2223', '2225', '2233']] },
    { id: 'polygons', sign: 'poly6', says: 'Polygons with five or six right angles', lines: [['star-22222', 'star-222222'], ['22222', '222222']] },
    { id: 'coned', sign: 'toruscone', says: 'A handle with mirrors or cone points', lines: [['o-star-star', null, null], ['o2', 'o22', 'o33']] },
    { id: 'crossed', sign: 'crosscap', says: 'Mirrors and crosscaps', lines: [['star-22-star', '23-star'], ['23x', 'xxx']] },
  ],
};
/** A line of keys in a tray that traysOf makes up by itself is no longer than this. */
export const TRAY_WIDE = 4;
/**
 * The trays of a kind of the tree: BOARDS', each with its keys as entries ({ ...tray, lines: [[entry|null]], cols,
 * n }), a place left empty where the list has no such group any more. Whatever the table leaves out (the list has
 * grown, or the kind is new) follows on trays of its own, a family of the list on each, under the plain sign.
 */
export function traysOf(cat) {
  const byId = new Map(cat.entries.map((e) => [e.id, e])), used = new Set();
  const made = (BOARDS[cat.id] || []).map((t) => {
    const lines = t.lines.map((l) => l.map((id) => { const e = id && !used.has(id) ? byId.get(id) || null : null; if (e) used.add(id); return e; })).filter((l) => l.some(Boolean));
    return { id: t.id, sign: t.sign, says: t.says, at: t.at || 'bottom', lines };
  }).filter((t) => t.lines.length);
  for (const s of cat.subs) {
    const rest = s.entries.filter((e) => !used.has(e.id));
    if (!rest.length) continue;
    const lines = [];
    for (let i = 0; i < rest.length; i += TRAY_WIDE) lines.push(rest.slice(i, i + TRAY_WIDE));
    made.push({ id: 'more-' + s.id, sign: 'dots', says: s.title, at: 'bottom', lines });
  }
  return made.map((t) => ({ ...t, cols: Math.max(...t.lines.map((l) => l.length)), n: t.lines.flat().filter(Boolean).length }));
}

/** The measures of a tray, px (page.css has the same numbers): the gap between two keys, the tray's own edge at
 * each side and at its foot, the room over its keys (its sign stands there, and `lift` of it above the tray), the
 * gap between two trays, and the smallest and the largest a key is. */
export const TRAY = { gap: 6, pad: 9, head: 28, lift: 18, foot: 9, between: 10, min: 44, max: 68 };
const TRAY_SIGNED = TRAY;
/** A tray of the short book has no sign of its own (his word, Mon 21 Dec 2026: "Just grouping into colored groups is
 *  enough, don't need an icon in the title for each subgroup"): nothing over its keys but its own edge. */
export const TRAY_PLAIN = { ...TRAY, head: TRAY.pad, lift: 0 };
/**
 * How the trays of an open bag are laid in a room of w by h px: { key, rows: [{ trays: [index], lines }], fits }.
 * The trays keep their order and are cut into rows; of all the ways to cut them, the one that lets a key be largest
 * (TRAY.max at most) is taken, of two as good the one whose rows are nearer one width, then the one of fewer rows.
 * A row is as many lines of keys tall as its tallest tray. Where no way lets a key be TRAY.min, the keys are that,
 * the rows are the fewest that the width takes at that size, and the board scrolls (fits: false).
 */
export function trayLayout(w, h, trays, TRAY = TRAY_SIGNED) {
  const n = trays.length;
  if (!n) return { key: TRAY.max, rows: [], fits: true };
  const wideOf = (row, key) => row.reduce((a, i) => a + trays[i].cols * key + (trays[i].cols - 1) * TRAY.gap + 2 * TRAY.pad, 0) + TRAY.between * (row.length - 1);
  let best = null;
  for (let cut = 0; cut < 1 << (n - 1); cut++) {
    const rows = [[0]];
    for (let i = 1; i < n; i++) { if (cut & (1 << (i - 1))) rows.push([i]); else rows[rows.length - 1].push(i); }
    const lines = rows.map((row) => Math.max(...row.map((i) => trays[i].lines.length)));
    const byW = Math.min(...rows.map((row) => (w - wideOf(row, 0)) / row.reduce((a, i) => a + trays[i].cols, 0)));
    const fixedH = rows.reduce((a, _, r) => a + TRAY.lift + TRAY.head + (lines[r] - 1) * TRAY.gap + TRAY.foot, 0) + TRAY.between * (rows.length - 1);
    const byH = (h - fixedH) / lines.reduce((a, l) => a + l, 0);
    const key = Math.floor(Math.min(byW, byH, TRAY.max));
    const widths = rows.map((row) => wideOf(row, Math.max(TRAY.min, key)));
    const cand = { key, wide: byW >= TRAY.min, rows: rows.map((row, r) => ({ trays: row, lines: lines[r] })), ragged: Math.max(...widths) - Math.min(...widths), n: rows.length };
    const better = (a, b) => (a.key !== b.key ? a.key > b.key : a.ragged !== b.ragged ? a.ragged < b.ragged : a.n < b.n);
    const betterW = (a, b) => (a.wide !== b.wide ? a.wide : a.n !== b.n ? a.n < b.n : a.ragged < b.ragged);
    if (!best) best = { fit: cand, wide: cand };
    else { if (better(cand, best.fit)) best.fit = cand; if (betterW(cand, best.wide)) best.wide = cand; }
  }
  if (best.fit.key >= TRAY.min) return { key: best.fit.key, rows: best.fit.rows, fits: true };
  return { key: TRAY.min, rows: best.wide.rows, fits: false };
}

// ------------------------------------------------------------------------------------------------------ the sheet
const SVG = 'http://www.w3.org/2000/svg';
const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
/** Tell a thing how its hue is filled (page.css: --on-l, --on-ink). */
const fillFor = (x, hue) => { const f = fillOf(hue); x.style.setProperty('--on-l', f.light + '%'); x.style.setProperty('--on-ink', f.ink + '%'); };
/** A sign, as a picture. */
function signSvg(name) {
  const s = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) s.setAttribute(k, v);
  for (const [tag, attrs] of SIGNS[name] || SIGNS.dots) {
    const p = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, String(v));
    s.append(p);
  }
  return s;
}

/**
 * The sheet. els: { dialog, back, close, body, list } (page.template.html, #famous; body is the room under the
 * sheet's head, list the board in it, back the key at the head that leads from an open bag to the bags);
 * opts: read (as for famousTree), current() (the signature on the page, as the page writes it), onChoose(entry)
 * (put it on the page), onOpen() (before the sheet comes up), from (what a closing sheet hands the focus back to).
 */
/** A finger's sweep across an open bag (createFamous): how far across at least, how steep at most, how long at most. */
export const SWIPE = { far: 56, slope: 0.85, ms: 700 };
/** Two-finger trackpad wheel swipe across an open bag: slop before engaging, gesture-end debounce (a stream that has
 *  stopped for so long is over), mid-flick commit fraction, and `again`: the least time after a swipe was taken
 *  before the next is (it waits for the push to be at rest as well: swipeWheel). Until Wed 9 Dec 2026 there were a
 *  `cooldown` of 380 ms and a `tailMs` of 120 here: the least time, and the silence, before another swipe would be
 *  heard at all, and a swipe begun sooner was lost with its own tail (his note of 10:56 that day). */
export const WHEEL = { slop: 8, endMs: 100, commit: 0.35, again: 160 };
/** A swipe up or down over the sheet (his notes of Fri 11 Dec 2026, 10:15 and 10:18: "the swipe down should go up a
 *  level of catalog and swipe up again should dismiss it"; "swiping up should bring me back to the original ... I was
 *  looking at"). Down, as a finger's pull down does: from an open bag up to the kinds, and from the kinds the sheet is
 *  put away. Up, from the kinds: back down into the bag one came up from, or the bag of the group on the page.
 *  `far`: how far two fingers on a trackpad go, or one on the glass, before it is a swipe; `steep`: at least this many
 *  px up or down for each px across; `quiet`: after a swipe that closed the sheet, its tail is kept from the page
 *  until the stream has stopped for so long (ms), `guard` at most. */
/**
 * The short book, what one press on the key opens (his words, Sun 20 Dec 2026, 11:43: "the single press should just
 * give me these three, three tabs"; and Mon 21 Dec: "do new one from scratch, the intention is to hide away rarely
 * used groups away on long-click, and just have the famous ones available on short click. Doesn't need to be
 * complete, just the famous wallpaper, spherical, hyperbolic (ok maybe complete for wallpaper). Hyperbolic should
 * include all escher stuff"). Three tabs, each a sign on a disc in its kind's hue and no word, and under each one
 * board of trays that fits the room: all seventeen wallpapers; the polyhedra and four classics of the sphere; and of
 * the hyperbolic plane Escher's Circle Limits, the regular tilings, the three extremal triangles, the modular
 * surface and the closed surfaces. A tray here is a coloured group and has no sign of its own. One with a `hue` has that hue; the others turn the tab's own, as a bag's do.
 * `cats`: the kinds of the long book a tab draws from. Everything else is behind the long press.
 */
export const CATALOG_TABS = Object.freeze([
  Object.freeze({ id: 'wallpapers', label: 'Wallpaper', says: 'Wallpaper groups: all seventeen', sign: 'bricks', hue: 140, cats: Object.freeze(['wallpapers']), trays: BOARDS.wallpapers }),
  Object.freeze({ id: 'spherical', label: 'Spherical', says: 'Spherical groups: the polyhedra and four classics', sign: 'globe', hue: 212, cats: Object.freeze(['spherical']), trays: [
    ...BOARDS.spherical.slice(0, 3),
    { id: 'classics', says: 'A brick, a tennis ball, the pillow and the projective plane', lines: [['star-222', '2-star-2'], ['222', 'cross-rp2']] },
  ] }),
  Object.freeze({ id: 'hyperbolic', label: 'Hyperbolic', says: 'Hyperbolic groups: Escher, the regular tilings and the classics', sign: 'triangle', hue: 22, cats: Object.freeze(['hyperbolic-triangles', 'modular-cusped', 'surfaces-moduli']), trays: [
    { id: 'escher', hue: 22, says: 'Escher’s Circle Limits, I to IV', lines: [['2-star-32', '3-star-4', 'star-433', '4-star-3'], [null, null, '433', 'star-3333']] },
    { id: 'regular', hue: 40, says: 'Regular tilings: hexagons, pentagons, octagons', lines: [['star-642', 'star-552', 'star-288'], ['642', '552', '288']] },
    { id: 'extremal', hue: 58, says: 'The triangles of Hurwitz, Bolza and Bring', lines: [['star-237', 'star-238', 'star-245'], ['237', '238', '245']] },
    { id: 'modular', hue: 312, says: 'The modular surface and the ideal triangle', lines: [['star-23i', 'star-iii'], ['23i', 'iii']] },
    { id: 'surfaces', hue: 182, says: 'Closed surfaces, a punctured torus and a pillow', lines: [['oo', 'ooo'], ['oi', '3333']] },
  ] }),
]);
/** The trays of a tab of the short book, as traysOf gives a kind's: a group the list no longer has leaves its place empty. */
export function quickTrays(tab, entries) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  return tab.trays.map((t) => {
    const lines = t.lines.map((l) => l.map((id) => (id ? byId.get(id) || null : null))).filter((l) => l.some(Boolean));
    return { id: t.id, says: t.says, at: t.at || 'bottom', hue: t.hue, plain: true, lines };
  }).filter((t) => t.lines.length).map((t) => ({ ...t, cols: Math.max(...t.lines.map((l) => l.length)), n: t.lines.flat().filter(Boolean).length }));
}
export const VSWIPE = { far: 44, steep: 1.2, quiet: 140, guard: 1500 };
export function createFamous(els, { read, current = () => '', onChoose, onOpen = null, onEvent = null, from = null } = {}) {
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const emitEvent = (ev) => {
    if (typeof onEvent === 'function') {
      try { onEvent(ev); } catch { /* ignore */ }
    }
  };
  let tree = null, open = false, at = null, focusOn = null, laid = null, keepOn = null;
  let mode = 'all', activeTab = 'wallpapers';
  let cameFrom = null;            // the bag the kinds were reached from by a step up, while the sheet stays open
  let lastRoom = null;
  let bagCache = null;            // { cols, rows, minis: [{ el, entry, hue }], bags: [{ el, cat }] }
  let warmState = null;           // Incremental slice state for warmStep()
  const trayCache = new Map();    // `${catId}|${cut}` -> { rows, tiles: [{ el, entry }] }
  const dlg = els.dialog, board = els.list;
  const catOf = () => (at ? tree.cats.find((c) => c.id === at) || null : null);
  /** What a hand can press on the board: a bag's symbols and its sign (where it opens), an open bag's keys. */
  const items = () => [...board.querySelectorAll('.famous-mini, .famous-sign:not(:disabled), .famous-tile')];
  /** The room the board has: the body's, less its own padding. Cached across opens at the same viewport size to avoid forced sync layout. */
  const room = (force = false) => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 0;
    if (!force && lastRoom && lastRoom.vw === vw && lastRoom.vh === vh && lastRoom.w > 0 && lastRoom.h > 0) {
      return lastRoom;
    }
    const cs = getComputedStyle(els.body), px = (v) => parseFloat(v) || 0;
    const w = els.body.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight);
    const h = els.body.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom);
    if (w > 0 && h > 0) lastRoom = { vw, vh, w, h };
    return { w, h };
  };
  const syncKeyHere = (b, e, now, miniHue = null) => {
    const here = e.live && e.text === now;
    const was = b.getAttribute('aria-current') === 'true';
    if (here === was) return;
    if (here) {
      b.setAttribute('aria-current', 'true');
      if (miniHue !== null) fillFor(b, miniHue);
    } else {
      b.removeAttribute('aria-current');
      if (miniHue !== null) {
        b.style.removeProperty('--on-l');
        b.style.removeProperty('--on-ink');
      }
    }
    b.setAttribute('aria-label', `${e.sig}, ${e.name}${here ? ': on the page now' : e.live ? '' : ': not drawn on this page. ' + e.why}`);
  };

  /** A group: its key, large on a tray (cls famous-tile) or small in a bag (famous-mini). One the page opens is a
   * button; one it does not is a link to where it is shown. */
  function key(e, cls, i, now) {
    const here = e.live && e.text === now, b = el(e.live ? 'button' : 'a', cls, e.sig);
    if (e.live) b.type = 'button';
    else { b.href = e.tf ? TWO_FEATURES + '#k=' + encodeURIComponent(e.tf) : SHOWCASE + '#id=' + encodeURIComponent(e.id); b.target = '_blank'; b.rel = 'noopener'; b.draggable = false; }
    b.dataset.id = e.id; b.dataset.live = e.live ? '1' : '0'; b.dataset.w = String(widthClass(e.sig));
    if (e.story) b.dataset.story = '1';
    b.style.setProperty('--i', String(i));
    if (here) b.setAttribute('aria-current', 'true');
    b.setAttribute('aria-label', `${e.sig}, ${e.name}${here ? ': on the page now' : e.live ? '' : ': not drawn on this page. ' + e.why}`);
    return b;
  }
  /** A kind: its bag. The symbols in it are keys; the sign in its middle opens it, where it has more to show. */
  function bag(c, i, now) {
    const look = lookOf(c.id), b = el('div', 'famous-bag');
    b.dataset.cat = c.id;
    b.setAttribute('role', 'group'); b.setAttribute('aria-label', `${c.title}: ${c.n} ${c.n === 1 ? 'group' : 'groups'}`);
    b.style.setProperty('--h0', String(look.hue)); b.style.setProperty('--i', String(i)); fillFor(b, look.hue);
    const peek = peekOf(c).slice(0, 8), cells = CELLS[peek.length], more = c.n > peek.length;
    peek.forEach(({ entry, k }, j) => {
      const s = key(entry, 'famous-mini', i * 3 + j, now);
      s.dataset.cell = String(cells[j]); s.dataset.k = String(Math.min(3, k));
      if (s.getAttribute('aria-current') === 'true') fillFor(s, look.hue + FAMILY_TURN * Math.min(3, k));
      b.append(s);
    });
    const sg = el('button', 'famous-sign'); sg.type = 'button';
    sg.dataset.cell = '4'; sg.dataset.sign = look.sign; sg.dataset.open = c.id; sg.dataset.more = more ? '1' : '0';
    // (every bag opens since Sun 6 Dec 2026, also one that shows all it has, the friezes': his note of 06:56 reads
    //  the kinds in a line, "when in frieze groups, I wanna go right to get the wallpaper groups")
    sg.disabled = !c.n;
    sg.setAttribute('aria-label', `${c.title}: all ${c.n} groups`);
    sg.append(signSvg(look.sign));
    b.append(sg);
    if (c.entries.some((e) => e.live && e.text === now)) b.dataset.here = '1';
    return b;
  }
  /** A tray of an open bag: its sign, and its keys where its lines put them. `turn` is its hue's own turn, `tall`
   * the lines of the row it stands in: a tray of fewer keeps its own height, at the row's head or at its foot. */
  function trayEl(t, turn, tall, hue, count, now) {
    const x = el('div', 'famous-tray');
    x.dataset.tray = t.id; if (t.sign) x.dataset.sign = t.sign;
    x.setAttribute('role', 'group'); x.setAttribute('aria-label', `${t.says}: ${t.n} ${t.n === 1 ? 'group' : 'groups'}`);
    x.style.setProperty('--turn', String(turn)); x.style.setProperty('--tc', String(t.cols)); x.style.setProperty('--tl', String(t.lines.length));
    const drop = t.at === 'top' ? 0 : tall - t.lines.length;             // (the lines of the row over this tray's own)
    x.dataset.at = drop ? 'bottom' : 'top';
    fillFor(x, hue + turn);
    if (t.plain) x.dataset.plain = '1';
    else { const mark = el('span', 'famous-mark'); mark.setAttribute('aria-hidden', 'true'); mark.append(signSvg(t.sign)); x.append(mark); }
    t.lines.forEach((line, li) => {
      line.forEach((e, ci) => {
        if (!e) return;
        const b = key(e, 'famous-tile', count.i++, now);
        b.style.gridColumn = String(ci + 1); b.style.gridRow = String(li + 1);
        b.dataset.line = String(li + 1 + drop); b.dataset.col = String(ci + 1);
        x.append(b);
      });
    });
    return x;
  }
  /** An open bag's trays as the room has them: the bag's look, the layout, and the rows, built once for a kind and a
   *  cut of its rows and kept. (They are built ahead for the kinds beside the open one: warmBeside.) */
  function traysFor(c, now, r, trays = traysOf(c), look = lookOf(c.id), measures = TRAY) {
    const L = trayLayout(r.w, r.h, trays, measures);
    const cut = L.rows.map((row) => row.trays.length).join();
    const cacheKey = `${c.id}|${cut}`;
    let cached = trayCache.get(cacheKey);
    if (!cached) {
      const rows = [], tiles = [];
      const count = { i: 0 }, step = trays.length > 1 ? TRAY_TURN / (trays.length - 1) : 0;
      for (const row of L.rows) {
        const line = el('div', 'famous-row'); line.dataset.lines = String(row.lines);
        for (const ti of row.trays) {
          const te = trayEl(trays[ti], typeof trays[ti].hue === 'number' ? trays[ti].hue - look.hue : Math.round(step * ti), row.lines, look.hue, count, now);
          const tileEls = te.querySelectorAll('.famous-tile');
          let idx = 0;
          trays[ti].lines.forEach((ln) => {
            ln.forEach((e) => {
              if (!e) return;
              if (tileEls[idx]) tiles.push({ el: tileEls[idx], entry: e });
              idx++;
            });
          });
          line.append(te);
        }
        rows.push(line);
      }
      cached = { rows, tiles };
      trayCache.set(cacheKey, cached);
    } else {
      for (let i = 0; i < cached.tiles.length; i++) {
        const t = cached.tiles[i];
        syncKeyHere(t.el, t.entry, now, null);
      }
    }
    return { look, L, cut, cached };
  }
  // (the kinds beside an open bag have their trays made while the hand rests: a finger that begins to take the board
  //  across, or a key, finds the next one made, and the first frame of a step has that much less to do)
  let warming = 0, warmFor = null;                                           // (warmFor: the open kind whose neighbours are made)
  function warmBeside() {
    if (warming || !at || typeof window === 'undefined' || typeof setTimeout !== 'function') return;
    warming = setTimeout(() => {
      warming = 0;
      if (!open || !at) return;
      if (sliding || pair || dragOn || wheelOn) { warmBeside(); return; }
      const r = room();
      if (!(r.w > 0 && r.h > 0)) return;
      for (const d of [1, -1]) { const c = beside(d); if (c) traysFor(c, current(), r); }
      warmFor = at;
    }, 260);
  }
  const appendBagTo = (ws, x, i, now) => {
    const b = bag(x, i, now);
    ws.bags.push({ el: b, cat: x });
    const look = lookOf(x.id), peek = peekOf(x).slice(0, 8), miniEls = b.querySelectorAll('.famous-mini');
    for (let j = 0; j < miniEls.length && j < peek.length; j++) {
      ws.minis.push({ el: miniEls[j], entry: peek[j].entry, hue: look.hue + FAMILY_TURN * Math.min(3, peek[j].k) });
    }
    return b;
  };
  /** The tabs of the short book: a sign on a disc each, in its own hue, made once. */
  let tabsMade = false;
  const makeTabs = () => {
    if (tabsMade || !els.tabs) return;
    tabsMade = true;
    els.tabs.replaceChildren(...CATALOG_TABS.map((t) => {
      const b = el('button', 'famous-tab');
      b.type = 'button'; b.dataset.tab = t.id; b.dataset.sign = t.sign;
      b.setAttribute('role', 'tab'); b.setAttribute('aria-label', t.says); b.title = t.label;
      b.style.setProperty('--h', String(t.hue)); fillFor(b, t.hue);
      b.append(signSvg(t.sign));
      return b;
    }));
  };
  const syncTabButtons = () => {
    if (!els.tabs) return;
    const isTabs = mode === 'tabs';
    els.tabs.hidden = !isTabs;
    if (!isTabs) return;
    makeTabs();
    for (const b of els.tabs.querySelectorAll('.famous-tab')) {
      const on = b.dataset.tab === activeTab;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    }
  };
  const tabDef = () => CATALOG_TABS.find((t) => t.id === activeTab) || CATALOG_TABS[0];
  const tabTrays = (def) => traysFor({ id: 'tab-' + def.id }, current(), room(), quickTrays(def, tree.entries), { hue: def.hue, sign: def.sign }, TRAY_PLAIN);
  function renderTabsView() {
    const def = tabDef();
    activeTab = def.id;
    dlg.dataset.mode = 'tabs';
    dlg.dataset.level = '0';
    syncTabButtons();                                                        // (the head first: the room under it is measured with the tabs in it)
    board.dataset.level = 'tabs';
    board.dataset.tab = activeTab;
    board.removeAttribute('data-cat');
    dlg.style.setProperty('--h0', String(def.hue));
    for (const k of ['--cols', '--bag-w', '--bag-h', '--mini']) board.style.removeProperty(k);
    const { L, cut, cached } = tabTrays(def);
    laid = { level: 0, mode: 'tabs', tab: activeTab, cols: 0, cut, key: L.key, fits: L.fits };
    board.style.setProperty('--h0', String(def.hue)); board.style.setProperty('--tile', L.key + 'px');
    board.setAttribute('role', 'tabpanel'); board.setAttribute('aria-label', def.says);
    board.replaceChildren(...cached.rows);
    els.body.scrollTop = 0;
    if (els.back) els.back.hidden = true;
    if (els.steps) els.steps.hidden = true;
    if (open) {
      if (keepOn && !keepOn.disabled && !keepOn.hidden) { try { keepOn.focus({ preventScroll: true }); } catch { /* no matter */ } keepOn = null; return; }
      keepOn = null;
      const cur = board.querySelector('.famous-tile[aria-current="true"]');
      const want = cur || (els.tabs && els.tabs.querySelector(`.famous-tab[data-tab="${activeTab}"]`)) || items()[0] || null;
      if (want) { try { want.focus({ preventScroll: true }); } catch { /* no matter */ } }
    }
  }
  function setTab(tabId, focusTab = false) {
    if (!CATALOG_TABS.some((t) => t.id === tabId)) return false;
    activeTab = tabId;
    if (!tree) tree = famousTree(read);
    if (open && mode === 'tabs') {
      if (focusTab && els.tabs) keepOn = els.tabs.querySelector(`.famous-tab[data-tab="${activeTab}"]`);
      renderTabsView();
      emitEvent({ kind: 'tab', cat: activeTab });
    }
    return true;
  }
  /** Re-render bags (level 0) or category trays (level 1), reusing cached DOM trees. */
  function render(ahead = null) {
    if (!ahead && mode === 'tabs') { renderTabsView(); return; }
    delete dlg.dataset.mode;
    board.removeAttribute('data-tab'); board.removeAttribute('role'); board.removeAttribute('aria-label');
    syncTabButtons();
    const c = ahead || catOf(), now = current(), r = room();
    dlg.dataset.level = c ? '1' : '0';
    board.dataset.level = c ? '1' : '0';
    if (!c) {
      const L = bagLayout(r.w, r.h, tree.cats.length);
      laid = { level: 0, cols: L.cols, cut: '' };
      board.removeAttribute('data-cat');
      board.style.setProperty('--cols', String(L.cols)); board.style.setProperty('--bag-w', L.bagW + 'px'); board.style.setProperty('--bag-h', L.bagH + 'px'); board.style.setProperty('--mini', L.mini + 'px');
      board.style.removeProperty('--h0'); dlg.style.removeProperty('--h0');
      if (!bagCache || bagCache.cols !== L.cols) {
        const ws = { cols: L.cols, rows: [], minis: [], bags: [] };
        let i = 0;
        for (const n of L.lines) {
          const row = el('div', 'famous-bag-row');
          for (const x of tree.cats.slice(i, i + n)) row.append(appendBagTo(ws, x, i++, now));
          ws.rows.push(row);
        }
        bagCache = ws;
      } else {
        for (const m of bagCache.minis) syncKeyHere(m.el, m.entry, now, m.hue);
        for (const bg of bagCache.bags) {
          if (bg.cat.entries.some((e) => e.live && e.text === now)) bg.el.dataset.here = '1';
          else delete bg.el.dataset.here;
        }
      }
      board.replaceChildren(...bagCache.rows);
    } else {
      const { look, L, cut, cached } = traysFor(c, now, r);
      laid = { level: 1, cols: 0, cut, key: L.key, fits: L.fits };
      board.dataset.cat = c.id;
      board.style.setProperty('--h0', String(look.hue)); board.style.setProperty('--tile', L.key + 'px');
      board.replaceChildren(...cached.rows);
    }
    els.body.scrollTop = 0;
    if (!ahead) head();
  }
  /** The sheet's head and the keyboard, for what is open: over an open bag the head glows in the bag's hue and the key
   *  back is filled in it, the two arrows say which kinds stand beside it, and the keyboard is on a key of the board. */
  function head() {
    const c = catOf();
    if (c) {
      const look = lookOf(c.id);
      dlg.style.setProperty('--h0', String(look.hue));                       // (the sheet's head glows in the bag's hue)
      fillFor(els.back, look.hue);                                           // (the key back is filled in that hue; the bag's sign is not shown again)
    }
    els.back.hidden = !c;
    syncSteps();
    warmBeside();
    // (the focus: the sign of the bag a step back came out of; or the group on the page, or its bag's sign; or the first)
    const all = items();
    const hereBag = board.querySelector('.famous-bag[data-here="1"]');
    const want = (focusOn && all.find((b) => b.dataset.open === focusOn)) || all.find((b) => b.getAttribute('aria-current') === 'true')
      || (hereBag && all.find((b) => hereBag.contains(b))) || all[0] || null;
    focusOn = null;
    if (open && keepOn && !keepOn.disabled && !keepOn.hidden) { try { keepOn.focus({ preventScroll: true }); } catch { /* no matter */ } keepOn = null; return; }
    keepOn = null;
    if (open && want) { try { want.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ } }
  }
  /** The window has another size: the bags and the trays are measured again, and laid again where their rows change. */
  function relay() {
    lastRoom = null; warmFor = null;
    if (!open || !tree) return;
    if (wheelOn || mouseDragOn || dragOn) { cancelWheel(false); cancelMouseDrag(false); dragOn = false; dragX = 0; }
    if (sliding || pair) endSlide();                                         // (nothing is measured half-way)
    const c = catOf(), r = room(true);
    if (mode === 'tabs') {
      const L = trayLayout(r.w, r.h, quickTrays(tabDef(), tree.entries), TRAY_PLAIN), cut = L.rows.map((row) => row.trays.length).join();
      if (!laid || laid.mode !== 'tabs' || laid.cut !== cut) { const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : null; renderTabsView(); const b = f && items().find((x) => x.dataset.id === f); if (b) b.focus({ preventScroll: true }); return; }
      laid.key = L.key; laid.fits = L.fits;
      board.style.setProperty('--tile', L.key + 'px');
    } else if (!c) {
      const L = bagLayout(r.w, r.h, tree.cats.length);
      if (!laid || laid.level !== 0 || laid.cols !== L.cols) { render(); return; }
      board.style.setProperty('--bag-w', L.bagW + 'px'); board.style.setProperty('--bag-h', L.bagH + 'px'); board.style.setProperty('--mini', L.mini + 'px');
    } else {
      const L = trayLayout(r.w, r.h, traysOf(c)), cut = L.rows.map((row) => row.trays.length).join();
      if (!laid || laid.level !== 1 || laid.cut !== cut) { const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : null; render(); const b = f && items().find((x) => x.dataset.id === f); if (b) b.focus({ preventScroll: true }); return; }
      laid.key = L.key; laid.fits = L.fits;
      board.style.setProperty('--tile', L.key + 'px');
    }
  }
  /** The kind before the open bag's and the next, in the list's order (null at an end, and with no bag open). */
  const beside = (dir) => { if (!at || !tree) return null; const i = tree.cats.findIndex((c) => c.id === at), c = i < 0 ? null : tree.cats[i + dir]; return c && c.n ? c : null; };
  function syncSteps() {
    if (!els.steps) return;
    els.steps.hidden = !at;
    for (const [b, dir, word] of [[els.prev, -1, 'The kind before'], [els.next, 1, 'The next kind']]) {
      if (!b) continue;
      const c = beside(dir);
      b.disabled = !c;
      b.setAttribute('aria-label', c ? `${word}: ${c.title}` : `${word}: none, this is the ${dir < 0 ? 'first' : 'last'}`);
    }
  }
  // Spring-driven board glides with motion blur (thrifty fallback disables mid-glide blur updates on frame drops).
  const noMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let sliding = null, slideN = 0, upN = 0, downN = 0, dragX = 0, pair = null, glideV = 0, glideMs = 0;
  // (a browser that was seen to lose a frame to a redraw of the blur: from then on the blur is put on once in a
  //  glide and taken off once. `thriftSet`: the checks set it one way or the other)
  let dear = false, thriftSet = null;
  const thrifty = () => (thriftSet === null ? dear : thriftSet);
  // (a push across blurs across, and the push up to the kinds blurs up and down: `up`)
  const blurEl = (up) => (typeof document !== 'undefined' ? document.getElementById(up ? 'orbiflow-slide-blur-vg' : 'orbiflow-slide-blur-g') : null);
  const axis = (x, up) => (up ? `translate3d(0, ${x.toFixed(2)}px, 0)` : `translate3d(${x.toFixed(2)}px, 0, 0)`);
  const blurOf = (sigma, up) => (sigma > 0 ? (up ? 'url(#orbiflow-slide-blur-v)' : 'url(#orbiflow-slide-blur)') : '');
  const putAt = (node, x, sigma, up = false) => {
    node.style.transform = x ? axis(x, up) : '';
    node.style.filter = blurOf(sigma, up);
  };
  const setBlur = (sigma, up = false) => { const g = blurEl(up); if (g) g.setAttribute('stdDeviation', up ? `0 ${sigma.toFixed(2)}` : `${sigma.toFixed(2)} 0`); };
  /** How far a thing stands from its place by what a finger has moved it: [x, y] px. */
  const movedBy = (node) => {
    if (typeof getComputedStyle !== 'function' || typeof DOMMatrixReadOnly !== 'function') return [0, 0];
    try { const m = new DOMMatrixReadOnly(getComputedStyle(node).transform); return [m.m41 || 0, m.m42 || 0]; } catch { return [0, 0]; }
  };
  function cloneBoardOverlay(deep) {
    if (typeof board.cloneNode !== 'function' || !els.body || typeof board.getBoundingClientRect !== 'function') return null;
    const g = board.cloneNode(deep), b = board.getBoundingClientRect(), o = els.body.getBoundingClientRect(), [mx, my] = movedBy(board);
    g.removeAttribute('id'); g.removeAttribute('data-from'); g.classList.add('famous-ghost');
    g.setAttribute('aria-hidden', 'true');
    g.style.transform = ''; g.style.transition = ''; g.style.filter = '';
    g.style.pointerEvents = 'auto';
    g.style.left = `${b.left - mx - o.left}px`; g.style.top = `${b.top - my - o.top}px`; g.style.width = `${b.width}px`;
    return g;
  }
  /** Inert copy of the board overlay for non-interactive exit glides. */
  function ghostOf() {
    const g = cloneBoardOverlay(true);
    if (!g) return null;
    g.inert = true;
    for (const x of g.querySelectorAll('[data-id], [data-tray], [id]')) { x.removeAttribute('data-id'); x.removeAttribute('data-tray'); x.removeAttribute('id'); if ('tabIndex' in x) x.tabIndex = -1; }
    return g;
  }
  /** Reparent current board children into an overlay frame so active touch targets stay mounted during drags. */
  function frameOf() {
    const g = cloneBoardOverlay(false);
    if (!g) return null;
    g.append(...board.childNodes);
    return g;
  }
  /** Whatever slides stands in its place at once; and a board that had the next kind's beside it is the open bag's again. */
  const endSlide = () => { if (sliding) { const s = sliding; sliding = null; s.cancel(); } if (pair) unpair(); };
  /**
   * Things glide to their places together (slide.js, the glide): each of `parts`, { node, from, to }, goes from
   * `from` to `to` px across (or down: `up`), all by the one spring, which begins at v0 px a second toward the end.
   * The browser plays it: the places are handed over as keyframes, so the glide keeps its pace where the page is
   * busy, and goes at the screen's own rate. The blur of its speed is put on from here, at a few strengths; a frame
   * after the glide has begun where it goes on from a finger (the frame fingers let go in has nothing to draw); and
   * at one strength where a redraw of the blur is seen to cost a frame (glideThrift). `done()` when it is over.
   * Returns { cancel(), running() }: cancelled, the things stand in their places at once.
   */
  function glide(parts, { v0 = 0, up = false, done = () => {} } = {}) {
    const dist = Math.abs(parts[0].to - parts[0].from), anims = [];
    let on = true, id = 0, timer = 0, was = 0, changed = 0, ticks = 0, filterAttached = false, half2Decayed = false;
    let planMs = 0, startedAt = 0, lastTickAt = 0, half1MaxDtMs = 0, half2MaxDtMs = 0, half2Frames = 0, blurChanges = 0, dearTripped = false, timedOut = false, animated = false;
    const end = (fromTimeout = false) => {
      if (!on) return;
      on = false;
      if (fromTimeout === true) timedOut = true;
      if (id && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
      clearTimeout(timer);
      for (const { node, to } of parts) {
        if (node.classList) node.classList.remove('famous-gliding');
        putAt(node, to, 0, up);
      }
      for (const a of anims) { try { a.cancel(); } catch { /* no matter */ } }
      setBlur(0, up);
      if (animated) {
        const actualMs = Math.max(0, Math.round((clock() - startedAt) * 10) / 10);
        emitEvent({
          kind: 'glide-done',
          cat: at || '',
          ms: Math.round(planMs),
          actualMs,
          frames: ticks,
          half1MaxDtMs: Math.round(half1MaxDtMs * 10) / 10,
          half2MaxDtMs: Math.round(half2MaxDtMs * 10) / 10,
          half2Frames,
          blurChanges,
          dearTripped,
          timedOut,
        });
      }
      done();
    };
    if (!(dist > GLIDE.eps) || noMotion() || typeof requestAnimationFrame !== 'function' || parts.some((p) => typeof p.node.animate !== 'function')) { end(false); return { cancel() {}, running: () => false }; }
    const plan = glidePlan(dist, v0), top = glideTop(plan, dist);
    planMs = plan.ms;
    startedAt = clock();
    animated = true;
    glideV = v0; glideMs = plan.ms;
    for (const { node, from, to } of parts) {
      if (node.classList) node.classList.add('famous-gliding');
      putAt(node, to, 0, up);                                                // (where it stands once the glide is over, or is cut short)
      const a = node.animate(plan.left.map((r) => ({ transform: axis(to + (from - to) * r, up) })), { duration: plan.ms, easing: 'linear', fill: 'both' });
      a.id = 'orbiflow-glide';
      // (a glide that goes on from a finger begins a frame in: the frame after the finger's last shows it a frame on)
      if (v0 > 0) { try { a.currentTime = Math.min(GLIDE.lead, plan.ms / 2); } catch { /* no matter */ } }
      anims.push(a);
    }
    anims[0].onfinish = () => end(false);
    timer = setTimeout(() => end(true), plan.ms + 400);                      // (a page out of sight is told of no frame)
    const tick = (now) => {
      if (!on) return;
      const tAnim = Number(anims[0].currentTime) || 0;
      const inHalf2 = planMs > 0 && tAnim >= planMs * 0.5;
      if (lastTickAt > 0 && Number.isFinite(now)) {
        const dtTick = Math.max(0, now - lastTickAt);
        if (inHalf2) { if (dtTick > half2MaxDtMs) half2MaxDtMs = dtTick; }
        else if (dtTick > half1MaxDtMs) half1MaxDtMs = dtTick;
      }
      if (Number.isFinite(now)) lastTickAt = now;
      if (inHalf2) half2Frames++;
      // (the frame that redrew the blur: did it take longer than a frame may?)
      if (changed && now - changed > GLIDE.dear) { dear = true; dearTripped = true; }
      changed = 0;
      // (the blur of the travel in the frame to come: the pace half a frame on. Not in the frame fingers let go in)
      const want = ++ticks === 1 && v0 > 0 ? 0 : glideBlur(slideBlur((Math.abs(glidePace(tAnim + GLIDE.grid, plan.nu)) * dist) / 60));
      let sigma = thrifty() ? glideThrift(want, top) : want;
      if (!thrifty() && inHalf2 && was > 0 && sigma > 0 && sigma < was) {
        if (half2Decayed) sigma = was;
        else half2Decayed = true;
      }
      if (sigma !== was) {
        was = sigma;
        blurChanges++;
        setBlur(sigma, up);
        if (sigma > 0 && !filterAttached) {
          filterAttached = true;
          const fStr = blurOf(sigma, up);
          for (const { node } of parts) node.style.filter = fStr;
        }
        changed = now;
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return { cancel: () => end(false), running: () => on };
  }
  /** Pre-mount neighbouring category board beside dragged board so touch release transitions seamlessly. */
  function pairUp(dir, c) {
    if (pair && pair.dir === dir) return true;
    if (noMotion()) return false;
    const was = pair, a = !was && typeof document !== 'undefined' ? document.activeElement : null;
    let ghost = was ? was.ghost : null;
    const scroll = was ? was.scroll : els.body.scrollTop || 0, focus = was ? was.focus : a && a.dataset && board.contains(a) ? a.dataset.id || null : null;
    if (!ghost) { ghost = frameOf(); if (!ghost) return false; els.body.appendChild(ghost); }
    pair = { dir, cat: c, ghost, scroll, focus };
    render(c);
    board.dataset.from = dir > 0 ? 'right' : 'left';
    return true;
  }
  /** The open bag's board again, where the next kind's stood beside it under a finger: its trays are its own again,
   *  it is scrolled as it was, the keyboard is where it was, and the frame is gone. */
  function unpair() {
    if (!pair) return;
    const p = pair;
    pair = null;
    render();
    board.dataset.from = p.dir > 0 ? 'left' : 'right';                       // (a board that comes back does not pop)
    if (p.scroll) els.body.scrollTop = p.scroll;
    const b = p.focus ? items().find((x) => x.dataset.id === p.focus) : null;
    if (b && open) { try { b.focus({ preventScroll: true }); } catch { /* no matter */ } }
    if (p.ghost.parentNode) p.ghost.remove();
    putAt(board, 0, 0);
  }
  /** Play the push from x0 (where the board stands under a finger, or 0) to the next kind's board, already rendered:
   *  it begins at v0 px a second, the pace the finger left it with. */
  function push(dir, ghost, x0, v0 = 0) {
    const width = els.body && els.body.clientWidth ? els.body.clientWidth : 0;
    if (!ghost || !width || noMotion()) { if (ghost && ghost.parentNode) ghost.remove(); putAt(board, 0, 0); return; }
    if (!ghost.parentNode) els.body.appendChild(ghost);
    slideN++;
    const a = slidePlan(x0, dir, width, 0), b = slidePlan(x0, dir, width, 1);
    let run = null;
    run = glide([{ node: ghost, from: a.out, to: b.out }, { node: board, from: a.in, to: b.in }], { v0, done: () => { if (ghost.parentNode) ghost.remove(); if (run && sliding === run) sliding = null; } });
    sliding = run.running() ? run : null;
  }
  /** A step along: from an open bag to the kind before it (-1) or the next (1). Its trays come in from that side.
   *  x0, v0: where a finger left the board, and at what pace toward the next (px a second). */
  function step(dir, by = null, x0 = 0, v0 = 0) {
    const c = open ? beside(dir) : null;
    if (!c) return false;
    const prevAt = at || '';
    let ghost = null;
    if (pair && pair.dir === dir && pair.cat === c && !noMotion()) {
      // (the two stand under the finger as a push has them: that kind is open from here, and the push goes on)
      ghost = pair.ghost; pair = null;
      ghost.inert = true;
      ghost.style.pointerEvents = '';
      if (sliding) { const s = sliding; sliding = null; s.cancel(); }
      at = c.id; keepOn = by;
      head();
    } else {
      endSlide();
      ghost = noMotion() ? null : ghostOf();
      at = c.id; keepOn = by;
      render();
    }
    board.removeAttribute('data-from');
    board.dataset.from = dir > 0 ? 'right' : 'left';
    push(dir, ghost, x0, v0);
    emitEvent({ kind: 'swipe', from: prevAt, cat: c.id, dir, v: Math.round(v0 || 0), ms: Math.round(glideMs || 0) });
    if (by && by.disabled) { const other = by === els.prev ? els.next : els.prev; if (other && !other.disabled) { try { other.focus({ preventScroll: true }); } catch { /* no matter */ } } }
    return true;
  }
  /** Play the push up to the kinds, already rendered: the bag's board (its copy) goes on down from y0 and out, and
   *  the kinds come in from above, the two a room's height apart all the way (slideSpan), blurred up and down. It
   *  begins at v0 px a second, the pace a finger that pulled the board down left it with. */
  function rise(ghost, y0, v0 = 0) {
    const room = els.body && els.body.clientHeight ? els.body.clientHeight : 0;
    putAt(board, 0, 0);
    if (!ghost || !room || noMotion()) { if (ghost && ghost.parentNode) ghost.remove(); return; }
    els.body.appendChild(ghost);
    const o = els.body.getBoundingClientRect(), span = slideSpan(room, ghost.getBoundingClientRect().top - o.top, board.getBoundingClientRect().bottom - o.top);
    els.body.dataset.rising = '1';                                           // (nothing of the two makes the room scroll on its way)
    slideN++; upN++;
    const a = slidePlan(y0, -1, span, 0), b = slidePlan(y0, -1, span, 1);
    let run = null;
    run = glide([{ node: ghost, from: a.out, to: b.out }, { node: board, from: a.in, to: b.in }], { v0, up: true, done: () => { if (ghost.parentNode) ghost.remove(); delete els.body.dataset.rising; if (run && sliding === run) sliding = null; } });
    sliding = run.running() ? run : null;
  }
  /** Play the push down into a bag, already rendered: the kinds (their copy) go up and out, and the bag's board
   *  comes in from below, the two a room's height apart all the way. The way back of `rise`. */
  function sink(ghost, v0 = 0) {
    const room = els.body && els.body.clientHeight ? els.body.clientHeight : 0;
    putAt(board, 0, 0);
    if (!ghost || !room || noMotion()) { if (ghost && ghost.parentNode) ghost.remove(); return; }
    els.body.appendChild(ghost);
    const o = els.body.getBoundingClientRect(), span = Math.max(room, ghost.getBoundingClientRect().bottom - o.top);
    els.body.dataset.rising = '1';                                           // (nothing of the two makes the room scroll on its way)
    slideN++; downN++;
    const a = slidePlan(0, 1, span, 0), b = slidePlan(0, 1, span, 1);
    let run = null;
    run = glide([{ node: ghost, from: a.out, to: b.out }, { node: board, from: a.in, to: b.in }], { v0, up: true, done: () => { if (ghost.parentNode) ghost.remove(); delete els.body.dataset.rising; if (run && sliding === run) sliding = null; } });
    sliding = run.running() ? run : null;
  }
  /** Where a step down from the kinds leads: the bag one came up from, or the bag of the group on the page. */
  function downTo() {
    if (!tree) return null;
    if (cameFrom && opens(cameFrom)) return cameFrom;
    const now = current(), c = tree.cats.find((x) => x.n > 0 && x.entries.some((e) => e.live && e.text === now));
    return c ? c.id : null;
  }
  /** Step down from the kinds into a bag by a push (a swipe up): the kinds go up and out, its board comes from below. */
  function dive(v0 = 0) {
    if (mode === 'tabs') return false;
    const cat = open && !at ? downTo() : null;
    if (!cat) return false;
    cancelWheel(false); cancelMouseDrag(false); dragOn = false; dragX = 0;
    endSlide();
    const ghost = noMotion() ? null : ghostOf();
    at = cat; cameFrom = null;
    board.removeAttribute('data-from');
    render();
    if (ghost) board.dataset.from = 'below';                                 // (a board that comes by a push does not pop)
    sink(ghost, typeof v0 === 'number' && v0 > 0 ? v0 : 0);
    emitEvent({ kind: 'down', from: '', cat, v: Math.round(typeof v0 === 'number' && v0 > 0 ? v0 : 0), ms: Math.round(glideMs || 0) });
    return true;
  }
  /** Step out from an open category up to the top-level bags grid (y0/v0 from vertical pull gesture). */
  function back(y0 = 0, v0 = 0) {
    if (!open || !at) return;
    cancelWheel(false); cancelMouseDrag(false); dragOn = false; dragX = 0;
    endSlide();
    const prevAt = at;
    cameFrom = at;
    const from = typeof y0 === 'number' && y0 > 0 ? y0 : 0;
    const ghost = noMotion() ? null : ghostOf();
    focusOn = at; at = null;
    board.removeAttribute('data-from');
    render();
    if (ghost) board.dataset.from = 'above';                                 // (a board that comes by a push does not pop)
    rise(ghost, from, typeof v0 === 'number' && v0 > 0 ? v0 : 0);
    emitEvent({ kind: 'up', from: prevAt, cat: '', v: Math.round(typeof v0 === 'number' && v0 > 0 ? v0 : 0), ms: Math.round(glideMs || 0) });
  }
  function close(silent = false) {
    if (!open) return;
    const prevAt = at || '';
    open = false; cameFrom = null;
    cancelWheel(false); cancelMouseDrag(false);
    wheelLocked = false; clearTimeout(wheelTakeTimer); wheelTakeTimer = 0; suppressClickUntil = 0;
    endSlide(); dragOn = false; dragX = 0;                                   // (nothing is left half-way on a sheet that is put away)
    if (typeof dlg.close === 'function' && dlg.open) dlg.close(); else dlg.removeAttribute('open');
    if (from && typeof from.focus === 'function') { try { from.focus({ preventScroll: true }); } catch { /* no matter */ } }
    if (!silent) emitEvent({ kind: 'close', cat: prevAt });
  }
  /** A bag that opens: one the list has, with more groups than the bag shows. */
  const opens = (cat) => { const c = cat && tree ? tree.cats.find((x) => x.id === cat) : null; return !!c && c.n > 0; };
  function show() {
    if (open && mode === 'all') return;
    if (!tree) tree = famousTree(read);
    mode = 'all';
    if (!open && onOpen) onOpen();
    // (where it was left; a bag the list no longer has, or one with nothing more to show, is forgotten)
    if (at && !opens(at)) at = null;
    open = true;
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    board.removeAttribute('data-from');                                      // (a board that is opened pops; one that came by a push does not)
    render();
    emitEvent({ kind: 'open', cat: at || '' });
  }
  function openTabs(tabId = 'wallpapers') {
    const want = CATALOG_TABS.some((t) => t.id === tabId) ? tabId : 'wallpapers';
    if (open && mode === 'tabs') { setTab(want); return; }
    if (!tree) tree = famousTree(read);
    mode = 'tabs'; activeTab = want; at = null; cameFrom = null;
    if (!open && onOpen) onOpen();
    open = true;
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
    board.removeAttribute('data-from');
    render();
    emitEvent({ kind: 'open', cat: activeTab });
  }
  // Live catalog walk list across all categories (`walked` disambiguates duplicate signatures).
  let walkList = null, walked = null;
  const walkAll = () => { if (!tree) tree = famousTree(read); if (!walkList) walkList = tree.cats.flatMap((c) => c.entries).filter((e) => e.live); return walkList; };
  /** Where the page's surface stands in that list; -1 where it is not one of the list's. */
  const walkAt = () => { const L = walkAll(), now = current(); if (walked && walked.text === now) { const i = L.indexOf(walked); if (i >= 0) return i; } return L.findIndex((e) => e.text === now); };
  /** The key `dir` (1 or -1) from the page's surface, or null at an end of the list. From a surface that is not the
   *  list's, going on is to the list's first key and there is nothing before. */
  const walkTo = (dir) => { const L = walkAll(), i = walkAt(), j = i < 0 ? (dir > 0 ? 0 : -1) : i + dir; return j >= 0 && j < L.length ? L[j] : null; };
  /** Go to it: the page shows that surface, as if its key had been pressed. The entry, or null at an end. */
  function walk(dir) {
    const e = walkTo(dir < 0 ? -1 : 1);
    if (!e) return null;
    walked = e;
    if (open) close(true);
    emitEvent({ kind: 'walk', cat: e.cat || '', label: e.sig || e.id || '', dir: dir < 0 ? -1 : 1 });
    if (onChoose) onChoose(e);
    return e;
  }
  /** Go into a bag (a kind's id), or to the bags. A bag that shows all it has stays shut. */
  function go(cat = null) {
    if (!tree) tree = famousTree(read);
    cancelWheel(false); cancelMouseDrag(false); dragOn = false; dragX = 0;
    endSlide();
    const prevAt = at || '';
    at = cat && opens(cat) ? cat : null;
    cameFrom = null;
    if (open) {
      if (cat) mode = 'all';
      board.removeAttribute('data-from');
      render();
      emitEvent({ kind: 'cat', from: prevAt, cat: at || '' });
    }
  }
  function press(b) {
    if (b.dataset.open) {
      if (!b.disabled && opens(b.dataset.open)) {
        const prevAt = at || '';
        endSlide();
        at = b.dataset.open; cameFrom = null;
        board.removeAttribute('data-from');
        render();
        emitEvent({ kind: 'cat', from: prevAt, cat: at });
      }
      return;
    }
    if (!b.dataset.id) return;
    const e = tree.entries.find((x) => x.id === b.dataset.id);
    if (!e || !e.live) return;                                               // (one the page does not draw is a link: the tap follows it)
    walked = e;                                                              // (the walk goes on from this key)
    emitEvent({ kind: 'pick', cat: at || e.cat || '', label: e.sig || e.id || '' });
    close(true);
    if (onChoose) onChoose(e);
  }
  // Apple Pencil on iPadOS emits high-rate sub-millimeter touchmove jitter while pressing a key, and
  // WebKit cancels synthesized clicks when touchmove calls preventDefault() or when :active shifts the key
  // beneath the nib. Allow small touch slop before blocking overscroll AND fire pen taps directly on pointerup
  // (deduplicating any synthesized click that follows).
  let lastPenPressAt = 0;
  let lastPenTarget = null;
  let activePen = null;
  let mouseDrag = null;
  let mouseDragOn = false;
  let mousePts = [];
  let suppressClickUntil = 0;
  const isClickSuppressed = () => suppressClickUntil > 0 && clock() < suppressClickUntil;
  const haltClick = (ev) => { if (ev && typeof ev.preventDefault === 'function') ev.preventDefault(); };
  const recentPenDup = (target) => {
    if (!lastPenPressAt || target !== lastPenTarget) return false;
    if (clock() - lastPenPressAt < 450) { lastPenPressAt = 0; lastPenTarget = null; return true; }
    return false;
  };
  const notePenPress = (target) => { lastPenPressAt = clock(); lastPenTarget = target; };
  const keyAt = (target) => (target instanceof Element ? target.closest('.famous-sign, .famous-mini, .famous-tile') : null);
  const onBtnClick = (el, fn) => { if (el) el.addEventListener('click', (ev) => { if (isClickSuppressed()) { haltClick(ev); return; } if (!recentPenDup(el)) fn(); }); };
  dlg.addEventListener('click', (ev) => {
    if (!isClickSuppressed()) return;
    if (ev.eventPhase === 1) {
      suppressClickUntil = 0;
      haltClick(ev);
      if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
    }
  }, true);
  board.addEventListener('click', (ev) => {
    if (isClickSuppressed()) { haltClick(ev); return; }
    const b = keyAt(ev.target);
    if (!b || recentPenDup(b)) return;
    press(b);
  });
  onBtnClick(els.back, () => back());
  onBtnClick(els.close, () => close());
  onBtnClick(els.down, () => close());
  onBtnClick(els.prev, () => step(-1, els.prev));
  onBtnClick(els.next, () => step(1, els.next));
  if (els.tabs) {
    els.tabs.addEventListener('click', (ev) => {
      if (isClickSuppressed()) { haltClick(ev); return; }
      const b = ev.target instanceof Element ? ev.target.closest('.famous-tab') : null;
      if (b && b.dataset.tab && !recentPenDup(b)) setTab(b.dataset.tab, true);
    });
    els.tabs.addEventListener('keydown', (ev) => {
      const idx = CATALOG_TABS.findIndex((t) => t.id === activeTab);
      if (ev.key === 'ArrowRight') { ev.preventDefault(); ev.stopPropagation(); setTab(CATALOG_TABS[(idx + 1) % CATALOG_TABS.length].id, true); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); ev.stopPropagation(); setTab(CATALOG_TABS[(idx - 1 + CATALOG_TABS.length) % CATALOG_TABS.length].id, true); }
      else if (ev.key === 'Home') { ev.preventDefault(); ev.stopPropagation(); setTab(CATALOG_TABS[0].id, true); }
      else if (ev.key === 'End') { ev.preventDefault(); ev.stopPropagation(); setTab(CATALOG_TABS[CATALOG_TABS.length - 1].id, true); }
      else if (ev.key === 'ArrowDown') { const first = items()[0]; if (first) { ev.preventDefault(); ev.stopPropagation(); first.focus(); } }
    });
  }
  // (a tap beside the sheet shuts it: the dialog itself is the ground round the sheet)
  dlg.addEventListener('click', (ev) => {
    if (isClickSuppressed()) { suppressClickUntil = 0; haltClick(ev); return; }
    if (ev.target === dlg && !recentPenDup(dlg)) close();
  });
  dlg.addEventListener('dragstart', (ev) => {
    if (at && (mouseDrag || mouseDragOn) && typeof ev.preventDefault === 'function') ev.preventDefault();
  });
  const elOf = (ev) => {
    const t = ev && ev.target;
    if (t instanceof Element) return t;
    return t && t.parentElement instanceof Element ? t.parentElement : null;
  };
  dlg.addEventListener('pointerdown', (ev) => {
    suppressClickUntil = 0;
    const tEl = elOf(ev);
    if (ev.pointerType === 'mouse' && ev.isPrimary !== false && ev.button === 0 && open && at && tEl && tEl.closest('.famous-sheet')) {
      cancelWheel(true);
      mouseDrag = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, t0: clock() };
      mouseDragOn = false;
      mousePts = [{ x: ev.clientX, t: stamp(ev) }];
      return;
    }
    if (ev.pointerType !== 'pen' || ev.isPrimary === false) return;
    const b = keyAt(tEl || ev.target);
    const hit = b || (tEl && tEl.closest('.famous-tab')) || (tEl && tEl.closest('.famous-back')) || (tEl && tEl.closest('.famous-shut')) || (tEl && tEl.closest('.famous-down')) || (tEl && tEl.closest('.famous-step')) || (ev.target === dlg ? dlg : null);
    if (!hit) return;
    activePen = { id: ev.pointerId, hit, x: ev.clientX, y: ev.clientY };
  });
  dlg.addEventListener('pointermove', (ev) => {
    if (!mouseDrag || ev.pointerId !== mouseDrag.id) return;
    if (!open || !at) { cancelMouseDrag(true); return; }
    const dx = ev.clientX - mouseDrag.x0, dy = ev.clientY - mouseDrag.y0;
    mousePts.push({ x: ev.clientX, t: stamp(ev) });
    if (mousePts.length > 24) mousePts.shift();
    if (!mouseDragOn) {
      if (Math.abs(dx) <= 8 || Math.abs(dy) > SWIPE.slope * Math.abs(dx)) return;
      mouseDragOn = true;
      dragOn = true;
      endSlide();
      try { if (typeof dlg.setPointerCapture === 'function') dlg.setPointerCapture(ev.pointerId); } catch { /* no matter */ }
    }
    followDrag(dx);
  });
  dlg.addEventListener('pointerup', (ev) => {
    if (mouseDrag && ev.pointerId === mouseDrag.id) {
      try { if (mouseDragOn && typeof dlg.releasePointerCapture === 'function') dlg.releasePointerCapture(ev.pointerId); } catch { /* no matter */ }
      if (!mouseDragOn) { mouseDrag = null; mousePts = []; return; }
      const dx = ev.clientX - mouseDrag.x0, dy = ev.clientY - mouseDrag.y0, t0 = mouseDrag.t0;
      const pts = mousePts;
      mouseDrag = null; mouseDragOn = false; mousePts = [];
      suppressClickUntil = clock() + 250;
      if (open && at) finishDrag(dx, dy, t0, pts, stamp(ev));
      else { dragOn = false; dragX = 0; if (pair) unpair(); }
      return;
    }
    if (!activePen || ev.pointerId !== activePen.id) return;
    const start = activePen;
    activePen = null;
    if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 14) return;
    const hit = start.hit;
    if (hit === els.back) { notePenPress(els.back); back(); return; }
    if (hit.dataset && hit.dataset.tab && hit.classList && hit.classList.contains('famous-tab')) { notePenPress(hit); setTab(hit.dataset.tab, true); return; }
    if (els.close && hit === els.close) { notePenPress(els.close); close(); return; }
    if (els.down && hit === els.down) { notePenPress(els.down); close(); return; }
    if (hit === els.prev || hit === els.next) { if (!hit.disabled) { notePenPress(hit); step(hit === els.prev ? -1 : 1, hit); } return; }
    if (hit === dlg) { if (ev.target === dlg) { notePenPress(dlg); close(); } return; }
    if (hit.isConnected !== false) { notePenPress(hit); press(hit); }
  });
  dlg.addEventListener('pointercancel', (ev) => {
    if (mouseDrag && ev.pointerId === mouseDrag.id) {
      try { if (mouseDragOn && typeof dlg.releasePointerCapture === 'function') dlg.releasePointerCapture(ev.pointerId); } catch { /* no matter */ }
      cancelMouseDrag(true);
      return;
    }
    if (activePen && ev.pointerId === activePen.id) activePen = null;
  });
  dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); close(); });
  // (the dialog says it has closed a moment after it does: by then the book may be open again, and that word is stale)
  dlg.addEventListener('close', () => {
    if (dlg.open) return;
    open = false; activePen = null;
    cancelMouseDrag(false); cancelWheel(false);
    wheelLocked = false; clearTimeout(wheelTakeTimer); wheelTakeTimer = 0; suppressClickUntil = 0;
  });
  /** What can be pressed, as it stands on the board: in lines from the top, each from the left. (Two things are in
   * one line where their middles are less than half the smaller one's height apart.) */
  function lines() {
    const box = items().map((b) => { const q = b.getBoundingClientRect(); return { b, x: (q.left + q.right) / 2, y: (q.top + q.bottom) / 2, h: q.height }; }).sort((a, c) => a.y - c.y || a.x - c.x);
    const out = [];
    for (const q of box) { const last = out[out.length - 1]; if (last && Math.abs(q.y - last.y) < Math.min(q.h, last.h) * 0.5) last.of.push(q); else out.push({ y: q.y, h: q.h, of: [q] }); }
    for (const l of out) l.of.sort((a, c) => a.x - c.x);
    return out;
  }
  // Arrow navigation: spatial grid on bags level; category step left/right + vertical grid on open bag level.
  dlg.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const to = (b) => { if (b) { b.focus(); if (b.scrollIntoView) b.scrollIntoView({ block: 'nearest' }); } ev.preventDefault(); };
    if (ev.key === 'Escape') { close(); ev.preventDefault(); return; }
    if (mode === 'tabs') {
      if (ev.key === 'Backspace') { close(); ev.preventDefault(); return; }
    } else {
      if (ev.key === 'Backspace') { if (at) back(); ev.preventDefault(); return; }
      // (Page Down and Page Up: the next kind and the one before, as the two arrows of the head)
      if (ev.key === 'PageDown' || ev.key === 'PageUp') { if (at) step(ev.key === 'PageDown' ? 1 : -1); ev.preventDefault(); return; }
      if (at && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) { step(ev.key === 'ArrowRight' ? 1 : -1); ev.preventDefault(); return; }
    }
    if (!['Home', 'End', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(ev.key)) return;
    const L = lines(), flat = L.flatMap((l) => l.of);
    if (!flat.length) return;
    const i = flat.findIndex((q) => q.b === document.activeElement);
    if (ev.key === 'Home') to(flat[0].b);
    else if (ev.key === 'End') to(flat[flat.length - 1].b);
    else if (ev.key === 'ArrowRight') to(flat[i < 0 ? 0 : Math.min(flat.length - 1, i + 1)].b);
    else if (ev.key === 'ArrowLeft') to(flat[i < 0 ? flat.length - 1 : Math.max(0, i - 1)].b);
    else {
      const down = ev.key === 'ArrowDown';
      if (i < 0) { to(flat[down ? 0 : flat.length - 1].b); return; }
      const me = flat[i], li = L.findIndex((l) => l.of.includes(me)), next = L[li + (down ? 1 : -1)];
      if (!next) {
        if (!down) {
          if (mode === 'tabs') {
            if (els.tabs) { const tb = els.tabs.querySelector(`.famous-tab[data-tab="${activeTab}"]`); if (tb) { tb.focus(); ev.preventDefault(); } }
          } else if (at) { back(); ev.preventDefault(); }
        }
        return;
      }
      // (of two as near, by half a pixel, the left one)
      to(next.of.reduce((a, q) => (Math.abs(q.x - me.x) < Math.abs(a.x - me.x) - 0.5 ? q : a), next.of[0]).b);
    }
  });
  // (the page under the sheet keeps still: a wheel or a finger moves the board alone, and only where it has more to show;
  //  preserve <= 8 px touch slop so Apple Pencil / finger taps never lose synthesized clicks to preventDefault)
  let touchX0 = 0;
  let touchY0 = 0;
  let touchT0 = 0;
  let touchIn = false;
  let hasTouch0 = false;
  let dragOn = false;
  let touchPts = [];
  const stamp = (ev) => (ev && typeof ev.timeStamp === 'number' && ev.timeStamp > 0 ? ev.timeStamp : clock());
  /** The board goes back to its place from x, at v0 px a second toward it (the pace the finger left it with); and
   *  with it the next kind's board, where that stood beside it: then the board is the open bag's again. */
  function settle(x, v0 = 0) {
    const p = pair, width = els.body && els.body.clientWidth ? els.body.clientWidth : 0;
    if (sliding) { const s = sliding; sliding = null; s.cancel(); }
    if (p && pair === p && width && !noMotion()) {
      let run = null;
      run = glide([{ node: p.ghost, from: x, to: 0 }, { node: board, from: x + p.dir * width, to: p.dir * width }], { v0, done: () => { if (pair === p) unpair(); if (run && sliding === run) sliding = null; } });
      sliding = run.running() ? run : null;
      return;
    }
    if (pair) unpair();
    if (noMotion()) { putAt(board, 0, 0); return; }
    let run = null;
    run = glide([{ node: board, from: x, to: 0 }], { v0, done: () => { if (run && sliding === run) sliding = null; } });
    sliding = run.running() ? run : null;
  }
  /** A board that a finger had goes back to its place: the finger is gone, or is one of two now. */
  const dropDrag = (v0 = 0) => { const x = dragX; dragOn = false; dragX = 0; if (x || pair) settle(x, v0); };
  /** Drag the open category board by `dx` px across, pairing the neighbouring category's board when present. */
  function followDrag(dx) {
    const dir = dx < 0 ? 1 : -1, c = beside(dir), width = els.body && els.body.clientWidth ? els.body.clientWidth : 0;
    dragX = slideFollow(dx, !!c);
    if (c && width && pairUp(dir, c)) { putAt(pair.ghost, dragX, 0); putAt(board, dragX + dir * width, 0); }
    else { if (pair) unpair(); putAt(board, dragX, 0); }
    return { dir, c, width };
  }
  /** Commit a finished horizontal swipe/drag to the next category, or settle back to rest. */
  function finishDrag(dx, dy, t0, pts, endT, now = clock(), sweptOverride = null) {
    const held = dragX, dir = dx < 0 ? 1 : -1, width = els.body && els.body.clientWidth ? els.body.clientWidth : 0;
    const vx = slidePace(pts, endT) * 1000, on = -dir * vx;                 // (px a second: to the right, and toward the next kind)
    const fastRelease = Math.abs(dx) >= SWIPE.far && Math.abs(dy) <= SWIPE.slope * Math.abs(dx) && on >= 240;
    const swept = sweptOverride !== null
      ? sweptOverride
      : (!(Math.abs(dx) < SWIPE.far || Math.abs(dy) > SWIPE.slope * Math.abs(dx) || now - t0 > SWIPE.ms) || fastRelease);
    dragOn = false; dragX = 0;
    // (a board that followed the finger goes on from where it stands, or back to its place)
    if (on > -GLIDE.turn && (swept || (held && slideGoes(held, width, false))) && step(dir, null, held, Math.max(0, on))) return true;
    if (held || pair) settle(held, held > 0 ? -vx : vx);
    return false;
  }
  let wheelOn = false, wheelDx = 0, wheelT0 = 0, wheelLastT = 0, wheelPts = [], wheelTimer = 0;
  let wheelRawDx = 0, wheelRawDy = 0, wheelRawT = 0, wheelPeakStep = 0;
  // Swipe tail detector (wheel-tail.js) distinguishes post-commit momentum from a fresh opposite/new swipe.
  const wheelTail = createWheelTail();
  let wheelLocked = false, wheelLockedAt = -1e9, wheelTakeTimer = 0, wheelWaited = false;
  const lockWheel = (dir, t, now = clock()) => {
    wheelLocked = true;
    wheelLockedAt = now;
    wheelWaited = false;
    wheelTail.begin(dir, t);
  };
  // A new swipe that shows while the last push is still on its way waits for it: the boards are not taken out of a
  // push half-way. One whose events still come when the push is at rest is taken by the next of them (swipeWheel);
  // one that was made and was over meanwhile, a quick stroke with no tail to it, is taken here, if it came a sweep's
  // length: or it would have done nothing.
  const takeWheelLater = () => {
    wheelWaited = true;
    clearTimeout(wheelTakeTimer);
    wheelTakeTimer = setTimeout(() => {
      wheelTakeTimer = 0;
      if (!wheelLocked || !wheelTail.fresh() || wheelOn || dragOn || mouseDragOn) return;
      const now = clock();
      if (sliding || now - wheelLockedAt < WHEEL.again) { takeWheelLater(); return; }
      const got = wheelTail.carried(), dir2 = got > 0 ? 1 : -1;
      if (Math.abs(got) < SWIPE.far) return;
      wheelLocked = false;
      if (step(dir2, null, 0, 0)) lockWheel(dir2, wheelTail.at(), now);
    }, 40);
  };
  const cancelMouseDrag = (drop = true) => {
    if (!mouseDrag && !mouseDragOn) return;
    const wasOn = mouseDragOn;
    mouseDrag = null; mouseDragOn = false; mousePts = [];
    if (wasOn && drop) dropDrag();
  };
  const cancelWheel = (drop = true) => {
    clearTimeout(wheelTimer); wheelTimer = 0;
    wheelRawDx = 0; wheelRawDy = 0; wheelRawT = 0; wheelPeakStep = 0;
    if (!wheelOn) return;
    wheelOn = false; wheelDx = 0; wheelPts = [];
    if (drop) dropDrag();
  };
  const wheelFinish = () => {
    wheelTimer = 0;
    if (!wheelOn) return;
    const dx = wheelDx, t0 = wheelT0, lastT = wheelLastT, pts = wheelPts, peak = wheelPeakStep;
    wheelOn = false; wheelDx = 0; wheelPts = [];
    wheelRawDx = 0; wheelRawDy = 0; wheelRawT = 0; wheelPeakStep = 0;
    if (!open || !at) { dragOn = false; dragX = 0; if (pair) unpair(); return; }
    // Fast flicks on macOS can carry an inertial tail past SWIPE.ms; peak step distinguishes flicks from slow crawls.
    const swept = Math.abs(dx) >= SWIPE.far && (lastT - t0 <= SWIPE.ms || peak >= 12);
    const endT = pts.length ? pts[pts.length - 1].t : lastT;
    if (finishDrag(dx, 0, t0, pts, endT, lastT, swept)) lockWheel(dx < 0 ? 1 : -1, endT, clock());
  };
  dlg.addEventListener('touchstart', (ev) => {
    if (ev.touches && ev.touches.length === 1) {
      cancelWheel(false); cancelMouseDrag(false);
      if (dragOn) dropDrag();
      touchX0 = ev.touches[0].clientX;
      touchY0 = ev.touches[0].clientY;
      touchT0 = clock();
      const tEl = elOf(ev);
      touchIn = !!(tEl && tEl.closest('.famous-sheet'));
      hasTouch0 = true;
      touchPts = [{ x: touchX0, t: stamp(ev) }];
    } else {
      hasTouch0 = false;
      dropDrag();
    }
  }, { passive: true });
  // Horizontal swipe gestures (touch and pull-down-to-dismiss / pull-down-to-back)
  dlg.addEventListener('touchend', (ev) => {
    const was = hasTouch0, wasDrag = dragOn;
    hasTouch0 = false;
    // (on the kinds, a finger's swipe up: back down into the bag one came up from. Not where the kinds themselves
    //  have more below to scroll to, and not a slow drag.)
    if (was && touchIn && !at && open && !wasDrag && ev.changedTouches && ev.changedTouches.length === 1 && !(ev.touches && ev.touches.length) && !(pull && pull.state().pulling)) {
      const dx = ev.changedTouches[0].clientX - touchX0, dy = ev.changedTouches[0].clientY - touchY0, ms = clock() - touchT0;
      const more = els.body.scrollHeight > els.body.clientHeight + 1 && els.body.scrollTop + els.body.clientHeight < els.body.scrollHeight - 1;
      if (-dy >= VSWIPE.far && -dy >= VSWIPE.steep * Math.abs(dx) && ms <= SWIPE.ms && !more && dive((-dy / Math.max(60, ms)) * 1000)) { suppressClickUntil = clock() + 250; return; }
    }
    if (!was || !touchIn || !at || !ev.changedTouches || ev.changedTouches.length !== 1 || (ev.touches && ev.touches.length)) { if (!(ev.touches && ev.touches.length)) dropDrag(); return; }
    if (wasDrag) suppressClickUntil = clock() + 250;
    const dx = ev.changedTouches[0].clientX - touchX0, dy = ev.changedTouches[0].clientY - touchY0;
    finishDrag(dx, dy, touchT0, touchPts, stamp(ev));
  }, { passive: true });
  dlg.addEventListener('touchcancel', () => { hasTouch0 = false; dropDrag(); }, { passive: true });
  dlg.addEventListener('touchmove', (ev) => {
    if (!hasTouch0 || !touchIn || !at || !ev.touches || ev.touches.length !== 1 || (pull && pull.state().pulling)) return;
    const dx = ev.touches[0].clientX - touchX0, dy = ev.touches[0].clientY - touchY0;
    touchPts.push({ x: ev.touches[0].clientX, t: stamp(ev) }); if (touchPts.length > 24) touchPts.shift();
    if (!dragOn) { if (Math.abs(dx) < 8 || Math.abs(dy) > SWIPE.slope * Math.abs(dx)) return; dragOn = true; endSlide(); }
    followDrag(dx);
  }, { passive: true });
  const sheetEl = typeof dlg.querySelector === 'function' ? dlg.querySelector('.famous-sheet') : null;
  const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pull = sheetEl && typeof sheetEl.getBoundingClientRect === 'function' ? attachPull(dlg, sheetEl, {
    free: (t) => !!t.closest('.famous-head') || (!!t.closest('.famous-sheet') && els.body.scrollTop <= 0),
    still: calm,
    el: () => (at ? board : sheetEl),
    begin: () => { if (at) endSlide(); },
    hand: (dy, el, v) => { if (!at) return false; back(dy, (v || 0) * 1000); return true; },
    go: () => { if (at) back(); else close(); },
  }) : null;
  const holdWheel = (ev) => {
    const tEl = elOf(ev);
    const inBody = tEl && tEl.closest('.famous-body');
    if (!inBody || els.body.scrollHeight <= els.body.clientHeight + 1) ev.preventDefault();
  };
  /** Drive horizontal category swipes from two-finger trackpad wheel events; returns true when handled. */
  function swipeWheel(ev) {
    const scale = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? (els.body && els.body.clientHeight ? els.body.clientHeight : 400) : 1;
    const dxDelta = (Number(ev.deltaX) || 0) * scale;
    const dyDelta = (Number(ev.deltaY) || 0) * scale;
    const absX = Math.abs(dxDelta), absY = Math.abs(dyDelta);
    const horiz = absX > absY && absX > 0;
    const now = clock();
    let unlockedCarry = null;

    if (wheelLocked) {
      if (!horiz) return false;
      if (ev.cancelable !== false && typeof ev.preventDefault === 'function') ev.preventDefault();
      const t = stamp(ev);
      wheelRawDx = 0; wheelRawDy = 0; wheelRawT = now;
      // (the tail of the swipe that was taken. Or a new swipe: one that shows in the tail, or the first event after
      //  the stream had stopped, by the events' own times)
      const anew = wheelTail.paused(dxDelta, t, WHEEL.endMs) ? wheelTail.anew(dxDelta, t) : wheelTail.told(dxDelta, t);
      if (!anew) return true;
      // (it waits for the last push to be at rest)
      if (sliding || now - wheelLockedAt < WHEEL.again) { takeWheelLater(); return true; }
      clearTimeout(wheelTakeTimer); wheelTakeTimer = 0;
      wheelLocked = false;
      const got = wheelTail.carried(), dir2 = got > 0 ? 1 : -1;
      // (a swipe that has come a sweep's length while it waited is a step at once, from rest, at its own pace: the
      //  rest of it is its tail. A shorter one, and one that did not have to wait, go on from here under the fingers.)
      if (wheelWaited && Math.abs(got) >= SWIPE.far && step(dir2, null, 0, wheelTail.pace() * 1000)) { lockWheel(dir2, t, now); return true; }
      unlockedCarry = got;
    }

    if (!wheelOn) {
      if (!horiz) { wheelRawDx = 0; wheelRawDy = 0; return false; }
      if (ev.cancelable !== false && typeof ev.preventDefault === 'function') ev.preventDefault();
      if (now - wheelRawT > 150) { wheelRawDx = 0; wheelRawDy = 0; }
      wheelRawT = now;
      wheelRawDx += unlockedCarry !== null ? -unlockedCarry : -dxDelta;
      wheelRawDy += -dyDelta;
      if (Math.abs(wheelRawDx) < WHEEL.slop || Math.abs(wheelRawDy) > SWIPE.slope * Math.abs(wheelRawDx)) return true;
      wheelOn = true;
      endSlide();
      wheelT0 = now;
      wheelLastT = now;
      wheelDx = wheelRawDx;
      wheelPeakStep = absX;
      const t = stamp(ev);
      wheelPts = [{ x: 0, t }, { x: wheelDx, t }];
    } else {
      if (ev.cancelable !== false && typeof ev.preventDefault === 'function') ev.preventDefault();
      if (absX === 0 && absY > 0) return true;
      const prevDir = wheelDx < 0 ? 1 : wheelDx > 0 ? -1 : 0;
      wheelDx += -dxDelta;
      wheelLastT = now;
      if (absX > wheelPeakStep) wheelPeakStep = absX;
      const curDir = wheelDx < 0 ? 1 : wheelDx > 0 ? -1 : 0;
      if (prevDir !== 0 && curDir !== 0 && curDir !== prevDir) {
        wheelPts = [{ x: wheelDx, t: stamp(ev) }];
      } else {
        wheelPts.push({ x: wheelDx, t: stamp(ev) });
        if (wheelPts.length > 24) wheelPts.shift();
      }
    }

    const width = els.body && els.body.clientWidth ? els.body.clientWidth : 0;
    if (width > 0) wheelDx = Math.max(-width, Math.min(width, wheelDx));
    const { dir, c } = followDrag(wheelDx);
    const commitAt = width > 0 ? Math.max(SWIPE.far, WHEEL.commit * width) : Infinity;
    const vx = slidePace(wheelPts, wheelPts[wheelPts.length - 1].t) * 1000, on = -dir * vx;
    if (c && Math.abs(wheelDx) >= commitAt && on > -GLIDE.turn) {
      clearTimeout(wheelTimer); wheelTimer = 0;
      const held = dragX;
      dragX = 0; wheelOn = false; wheelDx = 0; wheelPts = [];
      wheelRawDx = 0; wheelRawDy = 0; wheelRawT = 0; wheelPeakStep = 0;
      if (step(dir, null, held, Math.max(0, on))) { lockWheel(dir, stamp(ev), now); return true; }
    }
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(wheelFinish, WHEEL.endMs);
    return true;
  }
  // ---- a trackpad's swipe up or down (VSWIPE) ------------------------------------------------------------------------
  const vKind = createWheelKind(), vTail = createWheelTail();
  let vAcc = 0, vAccX = 0, vAt = -1e9, vLocked = false, vLockedAt = -1e9, vTaken = 0;
  /** The tail of a swipe that closed the sheet would go on to the page under it, and zoom or slide its picture: it is
   *  kept from the page until it has stopped. */
  function guardTail() {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const t0 = clock();
    let last = t0;
    const eat = (ev) => {
      const now = clock();
      if (now - last > VSWIPE.quiet || now - t0 > VSWIPE.guard) { window.removeEventListener('wheel', eat, true); return; }
      last = now;
      if (ev.cancelable !== false && typeof ev.preventDefault === 'function') ev.preventDefault();
      if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
    };
    window.addEventListener('wheel', eat, { capture: true, passive: false });
  }
  /** Two fingers up or down on a trackpad, over the sheet; true where the event was taken. A mouse's wheel is none. */
  function swipeWheelV(ev) {
    const scale = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? (els.body && els.body.clientHeight ? els.body.clientHeight : 400) : 1;
    const dx = (Number(ev.deltaX) || 0) * scale, dy = (Number(ev.deltaY) || 0) * scale, absX = Math.abs(dx), absY = Math.abs(dy);
    const t = stamp(ev);
    if (vKind.kind(ev, t) !== 'pad') return false;
    if (!(absY > absX) || !absY) return false;
    // (a board with more to show that way scrolls first: a swipe is made where it can go no further)
    const body = els.body;
    if (body.scrollHeight > body.clientHeight + 1 && (dy < 0 ? body.scrollTop > 0 : body.scrollTop + body.clientHeight < body.scrollHeight - 1)) { vAcc = 0; vAccX = 0; return false; }
    if (ev.cancelable !== false && typeof ev.preventDefault === 'function') ev.preventDefault();
    const now = clock();
    if (vLocked) {
      // (the tail of the swipe that was taken. Or a new swipe: one that shows in the tail, or the first event after
      //  the stream had stopped; and it waits for the last push to be at rest)
      const anew = vTail.paused(dy, t, WHEEL.endMs) ? vTail.anew(dy, t) : vTail.told(dy, t);
      if (!anew || sliding || now - vLockedAt < WHEEL.again) return true;
      vLocked = false;
      vAcc = -vTail.carried(); vAccX = 0;
    } else {
      if (now - vAt > 150) { vAcc = 0; vAccX = 0; }
      vAcc += -dy; vAccX += -dx;                                             // (as the fingers go: down is above zero)
    }
    vAt = now;
    if (Math.abs(vAcc) < VSWIPE.far || Math.abs(vAcc) < VSWIPE.steep * Math.abs(vAccX)) return true;
    const down = vAcc > 0, pace = Math.min(3000, vTail.pace() * 1000 || 0);
    vAcc = 0; vAccX = 0;
    let took = false;
    if (down) {
      if (at) { back(0, pace); took = true; }
      else { close(); guardTail(); return true; }
    } else if (!at) took = dive(pace);
    if (took) { vLocked = true; vLockedAt = now; vTaken++; vTail.begin(dy > 0 ? 1 : -1, t); }
    return true;
  }
  const onWheel = (ev) => {
    const tEl = elOf(ev);
    const inSheet = !!(tEl && tEl.closest('.famous-sheet'));
    if (open && inSheet && !ev.ctrlKey && !dragOn && !wheelOn && swipeWheelV(ev)) return;
    if (open && at && inSheet && !ev.ctrlKey && !dragOn && swipeWheel(ev)) return;
    if (wheelOn) { if (ev.cancelable !== false && typeof ev.preventDefault === 'function') ev.preventDefault(); return; }
    holdWheel(ev);
  };
  const holdTouch = (ev) => {
    // (a board that goes across under a finger has the finger to itself: nothing scrolls meanwhile)
    if (dragOn) { if (ev.cancelable) ev.preventDefault(); return; }
    if (hasTouch0 && ev.touches && ev.touches.length === 1) {
      const dx = ev.touches[0].clientX - touchX0;
      const dy = ev.touches[0].clientY - touchY0;
      if (Math.hypot(dx, dy) <= 8) return;
    }
    holdWheel(ev);
  };
  dlg.addEventListener('wheel', onWheel, { passive: false });
  dlg.addEventListener('touchmove', holdTouch, { passive: false });
  if (typeof window !== 'undefined') window.addEventListener('resize', relay, { passive: true });

  function warmStep() {
    if (!tree) {
      tree = famousTree(read);
      return typeof window === 'undefined' || typeof document === 'undefined';
    }
    if (bagCache || typeof window === 'undefined' || typeof document === 'undefined') {
      warmState = null;
      return true;
    }
    if (!warmState) {
      const vw = window.innerWidth || 1024, vh = window.innerHeight || 768;
      const estW = Math.min(vw >= 560 ? 700 : 540, vw) - 28;
      const estH = (vw >= 700 && vh >= 560 ? Math.min(452, vh - 64) : Math.min(760, vh - 28)) - 76;
      const L = bagLayout(Math.max(240, estW), Math.max(200, estH), tree.cats.length);
      if (!L.lines.length || !tree.cats.length) {
        bagCache = { cols: L.cols, rows: [], minis: [], bags: [] };
        return true;
      }
      warmState = {
        cols: L.cols,
        lines: L.lines,
        rows: [],
        minis: [],
        bags: [],
        idx: 0,
        rowIdx: 0,
        rowLeft: L.lines[0],
        rowEl: el('div', 'famous-bag-row'),
        now: current(),
      };
    }
    const ws = warmState;
    if (ws.idx < tree.cats.length) {
      const b = appendBagTo(ws, tree.cats[ws.idx], ws.idx, ws.now);
      ws.idx += 1;
      ws.rowEl.append(b);
      ws.rowLeft -= 1;
      if (ws.rowLeft <= 0) {
        ws.rows.push(ws.rowEl);
        ws.rowIdx += 1;
        if (ws.rowIdx < ws.lines.length) {
          ws.rowLeft = ws.lines[ws.rowIdx];
          ws.rowEl = el('div', 'famous-bag-row');
        }
      }
    }
    if (ws.idx >= tree.cats.length) {
      bagCache = { cols: ws.cols, rows: ws.rows, minis: ws.minis, bags: ws.bags };
      warmState = null;
      return true;
    }
    return false;
  }

  return {
    open: show, openTabs, setTab, close, back, go, relay, step: (dir) => step(dir < 0 ? -1 : 1),
    /** For the checks: the blur of a glide at one strength (true), at all of them (false), or as the browser is found to redraw it (null). */
    thrift: (v = null) => { thriftSet = v === null ? null : !!v; },
    warmStep,
    warm: () => {
      while (!warmStep()) {}
    },
    isOpen: () => open,
    /** From the kinds, back down into the bag one came up from (or the bag of the group on the page). */
    dive: () => dive(),
    summary: () => ({
      open,
      mode,
      tab: mode === 'tabs' ? activeTab : '',
      level: at ? 1 : 0,
      cat: at || '',
      slideN,
      upN,
      downN,
      glideV: Math.round(glideV || 0),
      glideMs: Math.round(glideMs || 0),
    }),
    walk,
    /** Where the page's surface stands in the list that is walked: its place (-1: not the list's), how many the list
     *  has, and the ids of the key before and the key after (null at an end). */
    where: () => { const L = walkAll(), a = walkTo(-1), b = walkTo(1); return { at: walkAt(), n: L.length, before: a ? a.id : null, after: b ? b.id : null }; },
    /** The list has been read (it is read when the page has a moment, or at the first use). */
    isWarm: () => !!tree,
    tree: () => { if (!tree) tree = famousTree(read); return tree; },
    /** For the checks: where the sheet stands and what it shows. */
    state: () => ({
      open, mode, tab: mode === 'tabs' ? activeTab : '', level: at ? 1 : 0, cat: at, pull: pull ? pull.state() : null,
      tabs: mode === 'tabs' && els.tabs ? [...els.tabs.querySelectorAll('.famous-tab')].map((b) => ({ id: b.dataset.tab, label: b.title, says: b.getAttribute('aria-label'), sign: b.dataset.sign, on: b.getAttribute('aria-selected') === 'true' })) : [],
      tabCats: mode === 'tabs' ? [...tabDef().cats] : [],
      before: beside(-1) ? beside(-1).id : null, after: beside(1) ? beside(1).id : null, from: board.dataset.from || '',
      cameFrom, downTo: open && !at ? downTo() : null, vSwipes: vTaken,
      slide: { on: !!sliding, n: slideN, up: upN, down: downN, drag: dragX, beside: pair ? pair.cat.id : null, v: glideV, ms: glideMs, thrift: thrifty(), dear, warm: !!at && warmFor === at, ghosts: els.body && els.body.querySelectorAll ? els.body.querySelectorAll('.famous-ghost').length : 0 },
      cols: laid ? laid.cols : 0,
      key: laid && (laid.level === 1 || laid.mode === 'tabs') ? laid.key : 0,
      fits: laid && (laid.level === 1 || laid.mode === 'tabs') ? laid.fits : true,
      bags: open && !at ? [...board.querySelectorAll('.famous-bag')].map((b) => { const sg = b.querySelector('.famous-sign'), minis = [...b.querySelectorAll('.famous-mini')]; return { cat: b.dataset.cat, here: b.dataset.here === '1', sign: sg.dataset.sign || '', more: sg.dataset.more === '1', peek: minis.map((s) => s.textContent), ids: minis.map((s) => s.dataset.id), cells: minis.map((s) => Number(s.dataset.cell)), stories: minis.map((s) => s.dataset.story === '1') }; }) : [],
      keys: open && (at || mode === 'tabs') ? [...board.querySelectorAll('.famous-tile')].map((b) => ({ id: b.dataset.id, live: b.dataset.live === '1', here: b.getAttribute('aria-current') === 'true', story: b.dataset.story === '1', text: b.textContent, tray: b.closest('.famous-tray').dataset.tray, line: Number(b.dataset.line), col: Number(b.dataset.col) })) : [],
      trays: open && at ? [...board.querySelectorAll('.famous-tray')].map((x) => ({ id: x.dataset.tray, sign: x.dataset.sign, n: x.querySelectorAll('.famous-tile').length })) : [],
      rows: open && at ? [...board.querySelectorAll('.famous-row')].map((l) => ({ lines: Number(l.dataset.lines), trays: [...l.querySelectorAll('.famous-tray')].map((x) => x.dataset.tray) })) : [],
    }),
  };
}
