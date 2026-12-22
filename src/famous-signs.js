// famous-signs.js — the look of a kind of group in the catalogue: its colours, and the sign drawn for it.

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
