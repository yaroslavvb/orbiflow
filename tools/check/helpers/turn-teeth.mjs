import { euclidChartGeom, euclidSubtype, defaultRiemannView, unprojectEuclid } from '../../../src/euclid-chart.js';
import { buildFluidDomain, picToDomMatrix, tcSigOf } from '../../../src/fluid-domain.js';
import { makeModel } from '../../../src/model.js';
import { tcClear, tcParse, tcSet } from '../../../src/tc-store.js';

// ---- Whether the edges of the Jets' film are straight whichever way of the piece they cross ("Time + Color" with a time reversal), read off the Jets' own picture.
//
// "Time + Color" makes a piece many times as long as it is wide, six in sixths of a period. Until Thu 31 Dec 2026 the picture of its film was a square on every chart that bends the plane, so it had as many times the texels to a unit one way as the other, and every edge that ran across the long way had
// teeth like a comb's. How wide the edges are says nothing of that. So each edge is followed here, and what is left of its line by a smooth one is told: that of the edges which cross the long way, and that of the edges which run along it.

/** So many px an edge is followed to either side, and so far beside it there is another colour. (A tooth is up to twenty px long: over sixteen to either side many looked like a bend) */
const REACH = 30, BESIDE = 6;

/** What is left of the numbers v, evenly spaced, by the line of the third degree that fits them best: the root of the mean square. */
function leftOf(v) {
  const n = v.length, lines = []; let rest = v;
  for (let d = 0; d < 4; d++) {
    let line = v.map((_, i) => ((2 * i) / (n - 1) - 1) ** d);
    for (const q of lines) { const s = q.reduce((a, y, i) => a + y * line[i], 0); line = line.map((y, i) => y - s * q[i]); }
    const l = Math.hypot(...line); lines.push(line.map((y) => y / l));
    const s = lines[d].reduce((a, y, i) => a + y * rest[i], 0); rest = rest.map((y, i) => y - s * lines[d][i]);
  }
  return Math.sqrt(rest.reduce((a, y) => a + y * y, 0) / n);
}

/** The edges of a picture of w by h px, the light of each 0 to 255, by their places: [x, y, how far they are off a smooth line, the way across them]. */
export function edgesFollowed(light, w, h, stride = 4) {
  const far = REACH + BESIDE + 4, out = [];
  const at = (x, y) => { const a = Math.floor(x), b = Math.floor(y); if (a < 0 || b < 0 || a >= w - 1 || b >= h - 1) return NaN; const u = x - a, v = y - b, i = b * w + a; return (light[i] * (1 - u) + light[i + 1] * u) * (1 - v) + (light[i + w] * (1 - u) + light[i + w + 1] * u) * v; };
  /** Where the edge that is crossed at (x, y) along (ux, uy) lies at each step to either side, in px along that: its place is looked for about where the last two put it, half a px at a time. null: it is lost on the way. */
  const follow = (x, y, ux, uy, mid, step) => {
    const line = [];
    for (const way of [-1, 1]) for (let s = way < 0 ? 1 : 0, was = 0, slope = 0; s <= REACH; s++) {
      const bx = x - way * s * uy, by = y + way * s * ux, near = was + slope, of = (k) => at(bx + k * ux, by + k * uy); let place = NaN;
      for (let d = 0; d <= 3.5 && Number.isNaN(place); d += 0.5) for (const k of d ? [near - d, near + d - 0.5] : [near - 0.5, near]) { const a = of(k) - mid, b = of(k + 0.5) - mid; if (a <= 0 && b > 0) { place = k + (0.5 * a) / (a - b); break; } }
      if (!(Math.abs(place) < 0.9 * REACH) || !(of(place + BESIDE) - of(place - BESIDE) > 0.6 * step)) return null;
      if (s > 0) slope = 0.5 * slope + 0.5 * (place - was);
      was = place; if (way < 0) line.unshift(place); else line.push(place);
    }
    return line;
  };
  for (let y = far; y < h - far; y += stride) for (let x = far; x < w - far; x += stride) {
    const i = y * w + x, gx = (light[i + 1] - light[i - 1]) / 2, gy = (light[i + w] - light[i - w]) / 2, g = Math.hypot(gx, gy); if (g < 10) continue;
    const ux = gx / g, uy = gy / g, dark = at(x - BESIDE * ux, y - BESIDE * uy), bright = at(x + BESIDE * ux, y + BESIDE * uy), mid = 0.5 * (dark + bright), step = bright - dark;
    if (!(step > 40) || Math.abs(light[i] - mid) > 0.35 * step) continue;
    const line = follow(x, y, ux, uy, mid, step); if (line) out.push([x, y, leftOf(line), ux, uy]);
  }
  return out;
}

/** Of a flat surface `sig` under the assignment `tc`: which way the longer side of its piece lies on the plane of a chart that stands as it opens, [x, y] of length 1; and what the chart is made of (euclid-chart.js). */
export function longWayOf(sig, tc) {
  const m = makeModel(sig); tcClear(); tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
  const d = buildFluidDomain(m), { Vi } = picToDomMatrix(m, d), a = Math.hypot(...d.e1) > Math.hypot(...d.e2) ? d.e1 : d.e2, l = Math.hypot(...a), det = Vi[0] * Vi[4] - Vi[1] * Vi[3]; tcClear();
  // (Vi takes the picture's plane to the piece's own)
  return { way: [(Vi[4] * a[0] - Vi[1] * a[1]) / det / l, (Vi[0] * a[1] - Vi[3] * a[0]) / det / l], subtype: euclidSubtype(m), cellScale: m.cellScale || 1 };
}

/**
 * The stopped Jets on a page that has opened such a view as its chart opens it: the edges of its picture that cross the long way of the piece, `across`, and those that run along it, each { n, left }: at how many places, and how far they are off a smooth line in the half of these, in px of the picture.
 */
export async function teethOn(page, { sig, tc, chart }) {
  const { w, h, W, H, light } = await page.evaluate(() => {
    const { w, data } = window.orbiflow.shot(), h = data.length / 4 / w, { width: W, height: H } = document.getElementById('stage2').getBoundingClientRect(), light = new Uint8Array(w * h);
    for (let i = 0; i < light.length; i++) light[i] = Math.max(data[4 * i], data[4 * i + 1], data[4 * i + 2]);
    let text = ''; for (let i = 0; i < light.length; i += 8192) text += String.fromCharCode(...light.subarray(i, i + 8192));
    return { w, h, W, H, light: btoa(text) };
  });
  const { way, subtype, cellScale } = longWayOf(sig, tc), G = euclidChartGeom(chart, W, H, { subtype, zoom: 1, cellScale, riemannView: subtype === 'wallpaper' ? defaultRiemannView(subtype, chart) : undefined }), k = W / w, plane = (x, y) => unprojectEuclid(G, x * k, y * k)?.p;
  const of = { across: [], along: [] };
  for (const [x, y, left, ux, uy] of edgesFollowed(new Uint8Array(Buffer.from(light, 'base64')), w, h)) {
    const a = plane(x - ux, y - uy), b = plane(x + ux, y + uy); if (!a || !b) continue;
    // (how much of a step across the edge goes the long way. An edge that lies just along the texels has no teeth, whatever these are)
    const part = Math.abs((b[0] - a[0]) * way[0] + (b[1] - a[1]) * way[1]) / Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (part < 0.4) of.along.push(left); else if (part > 0.7 && part < 0.98) of.across.push(left);
  }
  const [across, along] = [of.across, of.along].map((v) => ({ n: v.length, left: v.sort((a, b) => a - b)[v.length >> 1] ?? NaN }));
  return { across, along };
}
