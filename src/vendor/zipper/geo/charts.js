// charts.js — the sheet about a handle's foot, and about a crosscap, each as one chart; and a round hole on it. What a zip
// leaves open is such a hole: it rides on the handle or the crosscap while that closes, and goes out over the ball after
// (../zipper/moves.js).
//
//   chart.at(q, psi) -> the point. q: the way along the sheet from the circle where the feature leaves the ball, out over
//                       the ball (q > 0) or up the feature (q < 0); psi: the angle round it
//   chart.rim           the radius of that circle, along the ball
//   chart.turn          where psi 0 is on the ball: the direction psi has the angle chart.turn + psi round the feature's site

import { TAU } from './vec.js';
import { tubeWall } from './scene.js';
import { handleLine } from './features.js';
import { putOnCap, CLOSED } from './crosscap.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The point r from the site, along the ball, in the direction th round it. */
const onBall = (site, r, th) => { const o = [0, 0, 0]; site.toWorld(r * Math.cos(th), r * Math.sin(th), 0, o, 0); return o; };

/**
 * The half of the handle between the sites `foot` and `other` that stands at `foot`. psi 0 looks to the other foot, pi away from it.
 * end(g): where that half ends when it has grown the part g of its length.
 */
export function handleChart(L, foot, other) {
  const { site, toward } = L.sites[foot], line = handleLine(L, foot, other), { curve, rt, f, meet } = line, wall = tubeWall({ ...line, from: 'A', site });
  const turn = (TAU * toward.get(other)) / L.n, rim = rt + f, bend = (f * Math.PI) / 2;
  // (up the wall: a quarter circle, the fillet, and then straight on beside the centre line)
  const lineAt = (up) => (up < bend ? f * (1 - Math.cos(up / f)) : f + up - bend), upTo = (s) => (s < f ? f * Math.acos(1 - s / f) : bend + s - f);
  const at = (q, psi) => { if (q >= 0) return onBall(site, rim + q, turn + psi); const o = [0, 0, 0]; wall.put(wall.ring(lineAt(-q)), Math.cos(psi), Math.sin(psi), o, 0); return o; };
  return { at, rim, turn, end: (g) => -upTo(g * meet) };
}

/** A crosscap (crosscap.js: cap) at a moment of its making. psi 0 looks to where a is 0. The rim that is zipped, and then its seam, is at q = chart.seam. */
export function crosscapChart(cap, moment = CLOSED) {
  // (q is the way down the cleft between the two lobes, which is nearly straight)
  const long = Math.hypot(cap.rc, cap.H - cap.k), turn = cap.axis - TAU / 4;
  const at = (q, psi) => { if (q >= 0) return onBall(cap.site, cap.rc + q, turn + psi); const o = [0, 0, 0]; putOnCap(cap, 1 + q / long, psi, moment, o, 0); return o; };
  return { at, rim: cap.rc, turn, seam: -long };
}

/** Where f, which grows from less than nothing at 0, is nothing: looked for from `near` on. */
function rootOf(f, near) {
  let a = 0, fa = f(0), b = near, fb = f(b);
  for (let k = 0; fb < 0 && k < 12; k++) { a = b; fa = fb; b *= 1.5; fb = f(b); }
  let x = b;
  for (let k = 0; k < 20; k++) {
    x = (a * fb - b * fa) / (fb - fa);
    const fx = f(x);
    if (Math.abs(fx) < 1e-7) break;
    if (fx < 0) { a = x; fa = fx; fb /= 2; } else { b = x; fb = fx; fa /= 2; }      // (the end that stays counts half: neither is kept for ever)
  }
  return x;
}

/** How far out from q, at psi, a hole of that size has its middle, when its rim is to touch what is at q. */
export const beside = (chart, q, psi, size) => { const p = chart.at(q, psi); return q + rootOf((x) => dist(chart.at(q + x, psi), p) - size, size); };

/** The points of a closed line again, as many of them, evenly by its length from the first on. */
function evenly(line) {
  const n = line.length, far = [0], out = [];
  for (let i = 0; i < n; i++) far.push(far[i] + dist(line[i], line[(i + 1) % n]));
  for (let j = 0, i = 0; j < n; j++) {
    const want = (j * far[n]) / n;
    while (i < n - 1 && far[i + 1] < want) i++;
    const w = (want - far[i]) / Math.max(1e-12, far[i + 1] - far[i]), a = line[i], b = line[(i + 1) % n];
    out.push([a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w]);
  }
  return out;
}

/** So many points round the rim of a hole on its way. */
export const RIM = 48;
/**
 * The round hole of that size about the chart's point (q, psi): { p, size, rim }. p is its middle; it is cut where the sheet is nearer to p
 * than size, through space (R.setCuts); rim: the points where it ends, evenly round it, counter-clockwise seen from outside, from the one
 * that is nearest to the feature on.
 */
export function holeOn(chart, q, psi, size) {
  const { at } = chart, p = at(q, psi), h = 1e-3;
  // (how far the sheet goes on for a step of q, and of psi; at the foot of a crosscap's seam a step of psi goes nowhere)
  const perQ = dist(at(q + h, psi), at(q - h, psi)) / (2 * h), perPsi = Math.max(0.1, dist(at(q, psi + h), at(q, psi - h)) / (2 * h));
  const rays = Array.from({ length: RIM }, (_, i) => {
    const g = (TAU * i) / RIM, u = -Math.cos(g) / perQ, v = -Math.sin(g) / perPsi;
    const x = rootOf((r) => dist(at(q + r * u, psi + r * v), p) - size, size);
    return at(q + x * u, psi + x * v);
  });
  return { p, size, rim: evenly(rays) };
}
/** The same on the ball alone: a hole of radius r, along the ball, about `site`, its rim from the site's first axis on. It says these two as well. */
export function holeAt(site, r) {
  const rim = Array.from({ length: RIM }, (_, i) => { const o = [0, 0, 0], g = (TAU * i) / RIM; site.toWorld(r * Math.cos(g), r * Math.sin(g), 0, o, 0); return o; });
  return { p: site.origin, size: 2 * site.R * Math.sin(r / (2 * site.R)), rim, site, r };
}
