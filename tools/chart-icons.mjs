#!/usr/bin/env node
// chart-icons.mjs — the chart key's icons for the flat charts and the band, drawn from the charts' own geometry.
//
//   node tools/chart-icons.mjs            prints each icon's svg body (what stands in src/page.template.html)
//   node tools/chart-icons.mjs --write    writes them into src/page.template.html, each into its own <svg class="ic-...">
//   import { chartIcons, ICON } from ...  the same, for test/chart-icons.test.js
//
// His ask of Sun 6 Dec 2026, 17:09: "Another session is adding views to Rosette, and Euclidean plane. ... Once those
// changes land, can you rework the icons to make it match the style of the view icons for the hyperbolic space? I
// mean, match the style."
//
// The style of the three hyperbolic icons: the chart's frame, and one triangle as that chart draws it (the Poincaré
// disc bends its sides inward, the Klein disc keeps them straight, the half-plane stands it on its floor), in a
// 20 by 20 box with the rim 7.6 about (10, 10), a 1.5 stroke, round caps, no fill. So here:
//
//   band       the hyperbolic plane on a strip (src/chart.js; his note of Sat 12 Dec 2026, 22:03): its two edges, and the
//              triangle with its three corners on them, as the disc's, the half-plane's and Klein's disc's icons have it.
//              Two corners stand on the lower edge and one on the upper; every side meets the edges upright.
//   geodesic   the geodesic strip (src/strip-chart.js; his comment of Mon 28 Dec 2026, 12:38): its own line level across the
//              middle, and a line of the plane on either side of it as that view draws one, bending away up and down the
//              strip without end. So the tube that it is made for is seen from the side: a waist, and two ends that flare.
//   plane      the triangle with straight sides and no rim: the flat plane has none.
//   proj       the rim, and the triangle as the projective disc draws it. (x, y) goes to (x, y) / sqrt(1 + x^2 + y^2),
//              so a line at the distance d from the middle is half of an ellipse about the middle, the rim's radius
//              long and d / sqrt(1 + d^2) of it across: the sides bulge outward. With the disc's inward sides and the
//              Klein disc's straight ones that makes three.
//   riemann    the sphere, and three lines through one point as it draws them: three great circles through a pole,
//              the pole tilted toward the eye as the page first shows it (32 degrees). Every line of the plane goes
//              through the opposite pole too, the point at infinity.
//   ring       a frieze's strip wrapped into its ring: two circles, and the eight cells' borders between them.
//   strip      the same cells in a row: a frieze's flat strip.
//
// And two maps of the ball, beside Peirce's square (his note of Sat 12 Dec 2026, 21:42):
//
//   lee        the triangle that holds the whole ball, and the four faces of the tetrahedron it is folded from.
//   mercator   the ball unrolled: a square of its net, a meridian in the middle, and the parallels of 0 and 49 degrees
//              between its edges at 79: the same step of the map is less and less of the ball toward the poles.

export const ICON = {
  box: 20, mid: 10, rim: 7.6,
  planeTop: 3.5, planeSide: 13.86,
  projRho: 1.5,                    // the triangle's circumradius, in the projective disc's own unit
  ballTilt: 32,                    // degrees: defaultRiemannView('wallpaper')
  ballTurn: 60,                    // degrees between the three lines through the point
  ringInner: 3.6, ringCells: 8,    // EUCLID_RING_COPIES
  stripTop: 7.6, stripBottom: 12.4, stripRungs: [5.2, 10, 14.8],
  bandTop: 3.2, bandFoot: 16.8, bandHalf: 1.4,   // the strip's edges, and half of how far its lower two corners are apart, in its own unit
  openUnit: 4.33, openNear: 0.62,                // the geodesic strip's unit, the band's; and how near its own line the others come
  leeTop: 3.2, leeSide: 15.2,
  mercHalf: 7.2, mercParallel: 3.02,
};

const f = (v) => String(+v.toFixed(2));
const circle = (r) => `<circle cx="10" cy="10" r="${f(r)}"/>`;
const path = (d) => `<path d="${d}"/>`;
const rad = (deg) => (deg * Math.PI) / 180;

/** The triangle with straight sides. */
export function planeTriangle() {
  const { planeTop: y0, planeSide: a } = ICON, h = (a * Math.sqrt(3)) / 2;
  return path(`M10 ${f(y0)} ${f(10 - a / 2)} ${f(y0 + h)}h${f(a)}z`);
}

/** The projective disc's triangle: corners at rim rho / sqrt(1 + rho^2), sides arcs of three ellipses about the middle. */
export function projTriangle(rho = ICON.projRho) {
  const R = ICON.rim, C = ICON.mid, v = (R * rho) / Math.hypot(1, rho), d = rho / 2, b = (R * d) / Math.hypot(1, d);
  const P = [90, 330, 210].map((a) => [C + v * Math.cos(rad(a)), C - v * Math.sin(rad(a))]);
  return { corners: P, across: b, d: `M${f(P[0][0])} ${f(P[0][1])}A${f(R)} ${f(b)} 60 0 1 ${f(P[1][0])} ${f(P[1][1])}A${f(R)} ${f(b)} 0 0 1 ${f(P[2][0])} ${f(P[2][1])}A${f(R)} ${f(b)} -60 0 1 ${f(P[0][0])} ${f(P[0][1])}z` };
}

/**
 * Three great circles through a pole that is tilted toward the eye by `tilt` degrees and stands above the middle.
 * The one in the plane of the eye is the upright diameter. Each of the other two, turned by `turn` degrees about the
 * pole's axis, is seen as half of an ellipse about the middle: the rim's radius along, rim sin(tilt) sin(turn) across.
 */
export function ball(tilt = ICON.ballTilt, turn = ICON.ballTurn) {
  const R = ICON.rim, C = ICON.mid, s = Math.sin(rad(tilt)), c = Math.cos(rad(tilt)), phi = rad(turn);
  const ax = c * Math.sin(phi), ay = Math.cos(phi), L = Math.hypot(ax, ay), dx = (ax / L) * R, dy = (ay / L) * R;
  const across = R * s * Math.sin(phi), rot = (Math.atan2(dy, dx) * 180) / Math.PI;
  let d = `M10 ${f(C - R)}v${f(2 * R)}`;
  const arcs = [];
  for (const m of [1, -1]) {
    const a = [C + m * dx, C + dy], b = [C - m * dx, C - dy];           // from the lower end, over the top, to the upper end
    arcs.push({ from: a, to: b, rot: m * rot, sweep: m === 1 ? 0 : 1 });
    d += `M${f(a[0])} ${f(a[1])}A${f(R)} ${f(across)} ${f(m * rot)} 0 ${m === 1 ? 0 : 1} ${f(b[0])} ${f(b[1])}`;
  }
  return { pole: [C, C - R * s], across, rot, arcs, d };
}

/** A frieze's cells between two circles. */
export function wheel(n = ICON.ringCells, r0 = ICON.ringInner, r1 = ICON.rim) {
  const C = ICON.mid, spokes = [];
  let d = '';
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n, x = Math.sin(a), y = -Math.cos(a);
    spokes.push([[C + r0 * x, C + r0 * y], [C + r1 * x, C + r1 * y]]);
    d += `M${f(C + r0 * x)} ${f(C + r0 * y)}L${f(C + r1 * x)} ${f(C + r1 * y)}`;
  }
  return { spokes, d };
}

/**
 * The band's triangle: corners at (-w, foot), (w, foot) and (0, top). The strip is pi units across. A side between two
 * corners of one edge is an arch as high as atan(sinh w); one from edge to edge crosses the middle line at the slope
 * 1 / sinh(w / 2). Each is one cubic with upright ends, fitted to that.
 */
export function bandTriangle(half = ICON.bandHalf) {
  const { bandTop: t, bandFoot: b, mid } = ICON, s = (b - t) / Math.PI, w = half * s;
  const arch = s * Math.atan(Math.sinh(half)), lift = arch / 0.75, pull = b - t - w / Math.sinh(half / 2);
  const side = (sg) => `M${f(mid + sg * w)} ${f(b)}C${f(mid + sg * w)} ${f(b - pull)} ${f(mid)} ${f(t + pull)} ${f(mid)} ${f(t)}`;
  return { scale: s, w, arch, pull, d: `M${f(mid - w)} ${f(b)}C${f(mid - w)} ${f(b - lift)} ${f(mid + w)} ${f(b - lift)} ${f(mid + w)} ${f(b)}${side(-1)}${side(1)}` };
}

/**
 * The geodesic strip's: a line of the plane that comes as near as `near` to the strip's own is tanh d = tanh(near) cosh s there, d off
 * that line and s along it, and goes up or down without end over the places a. One cubic from the edge of the box and back to it, which
 * leaves that edge as the line does.
 */
export function openLines(near = ICON.openNear) {
  const { mid, rim, openUnit: u } = ICON, D = rim / u, t = Math.tanh(near), a = Math.acosh(Math.tanh(D) / t);
  const lift = (D - near) / 0.75, lean = (1 - Math.tanh(D) ** 2) / (t * Math.sinh(a)), P = (s, d) => `${f(mid + u * s)} ${f(mid - u * d)}`;
  const side = (up) => `M${P(-a, up * D)}C${P(lean * lift - a, up * (D - lift))} ${P(a - lean * lift, up * (D - lift))} ${P(a, up * D)}`;
  return { D, a, d: side(1) + side(-1) };
}

/** The same cells in a row. */
export function strip() {
  const { stripTop: t, stripBottom: b, stripRungs } = ICON, lo = ICON.mid - ICON.rim, w = 2 * ICON.rim;
  return path(`M${f(lo)} ${f(t)}h${f(w)}M${f(lo)} ${f(b)}h${f(w)}${stripRungs.map((x) => `M${f(x)} ${f(t)}v${f(b - t)}`).join('')}`);
}

/** Lee's triangle with its four faces: the middles of its sides are the corners of the one in the middle. */
export function leeTriangle() {
  const { leeTop: y0, leeSide: a } = ICON, h = (a * Math.sqrt(3)) / 2;
  return path(`M10 ${f(y0)} ${f(10 + a / 2)} ${f(y0 + h)}h${f(-a)}zM${f(10 - a / 4)} ${f(y0 + h / 2)}h${f(a / 2)}L10 ${f(y0 + h)}z`);
}

/** Mercator's net: the square, the equator, a parallel on either side of it and the meridian in the middle. */
export function mercatorNet() {
  const { mercHalf: r, mercParallel: p } = ICON, lo = 10 - r, w = 2 * r;
  return path(`M${f(lo)} ${f(lo)}h${f(w)}v${f(w)}h${f(-w)}zM${[10 - p, 10, 10 + p].map((y) => `${f(lo)} ${f(y)}h${f(w)}`).join('M')}M10 ${f(lo)}v${f(w)}`);
}

/** Each icon's svg body, by the class it has in the page (`ic-plane`, ...). */
export function chartIcons() {
  const lo = ICON.mid - ICON.rim, wide = 2 * ICON.rim;
  return {
    band: path(`M${f(lo)} ${f(ICON.bandTop)}h${f(wide)}M${f(lo)} ${f(ICON.bandFoot)}h${f(wide)}${bandTriangle().d}`),
    geodesic: path(`M${f(lo)} ${f(ICON.mid)}h${f(wide)}${openLines().d}`),
    plane: planeTriangle(),
    strip: strip(),
    proj: circle(ICON.rim) + path(projTriangle().d),
    riemann: circle(ICON.rim) + path(ball().d),
    ring: circle(ICON.rim) + circle(ICON.ringInner) + path(wheel().d),
    lee: leeTriangle(),
    mercator: mercatorNet(),
  };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const icons = chartIcons();
  if (process.argv.includes('--write')) {
    const fs = await import('node:fs');
    const file = new URL('../src/page.template.html', import.meta.url);
    let html = fs.readFileSync(file, 'utf8');
    for (const [name, body] of Object.entries(icons)) {
      const re = new RegExp(`(<svg class="ic-chart ic-${name}"[^>]*>)(.*?)(</svg>)`);
      if (!re.test(html)) throw new Error(`the template has no <svg class="ic-chart ic-${name}">`);
      html = html.replace(re, (all, head, was, tail) => head + body + tail);
    }
    fs.writeFileSync(file, html);
    console.log('written into src/page.template.html');
  } else {
    for (const [name, body] of Object.entries(icons)) console.log(`${name}\n  ${body}`);
  }
}
