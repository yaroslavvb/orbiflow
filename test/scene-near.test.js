// The list of copies that a small picture is painted from. A finer part of what lies open (torus-print.js, paintParts) shows a unit of the plane or less, and its list ends half a unit past its corners (disc.js, radius): a figure
// comes into it from a copy whose own place is out there, and ∗333 and 632 lost a band or a stone so, cut off where the next part began (found Fri 25 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixedEuclidFigures } from '../src/commas.js';
import { EUCLID_FRIEZES, EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { featureScene } from '../src/feature-scene.js';
import { makeModel, parseSignature } from '../src/model.js';
import { collars } from '../src/pattern.js';
import { printOf } from '../src/prints.js';

const SLIDERS = new Set(['2222', 'o', '**', '*x', 'xx', '22*', '22x', '*2222', '2*22']), TWISTS = new Set(['2222', 'o', '**', 'xx']);
const FLAT = ['2222', ...EUCLID_WALLPAPERS, ...EUCLID_FRIEZES, '.', '*.', '2.', '3.', '*3.', '5.', '*8.'];
/** A surface as it opens, and with its sliders at their ends and between. */
function shapesOf(key) {
  const m = makeModel(/\.$/.test(key) ? parseSignature(key) : key), at = (len, tw) => ({ ...m, st: { ...m.st, len, ...(TWISTS.has(key) ? { tw } : null) } });
  return SLIDERS.has(key) ? [m, at(0.8, 0), at(1.1, 0.31), at(3.3, -0.4), at(5, 0.5)] : [m];
}
const at = (T, [x, y]) => [T[0] * x + T[1] * y + T[2], T[3] * x + T[4] * y + T[5]];
/** The outlines of a print's figures, by the place in the list of features; with the frame that a figure of its own stands in. */
function outlinesOf(m, print) {
  if (print === 'commas') return m.euclid ? (({ polys, frames }) => polys.map((list, f) => (list || []).map((p) => (p.pts || p).map((q) => at(frames[f], q)))))(fixedEuclidFigures(m.st, print)) : [];
  const got = print === 'chain' ? collars(m, undefined, null) : printOf(m, null, print, { cut: 'own' });
  return got.map((g) => (!g ? [] : g.strands ? [...g] : [g]).filter((p) => p?.length > 1));
}
const farOf = (outline) => Math.max(...outline.map(([x, y]) => Math.hypot(x, y)));
/** How far an outline lies from the picture's middle: 0 where it goes round it. */
function away(outline, T) {
  const P = outline.map((q) => at(T, q)), open = !!outline.open; let least = Infinity, round = 0;
  P.forEach(([ax, ay], i) => {
    if (open && i === P.length - 1) return;
    const [bx, by] = P[(i + 1) % P.length], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    least = Math.min(least, Math.hypot(ax + t * dx, ay + t * dy));
    round += Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  });
  return !open && Math.abs(round) > 3 ? 0 : least;
}
const nameOf = (c) => [c.f, ...c.T.slice(0, 6).map((v) => Math.round(v * 1e4) / 1e4 + 0)].join();

test('the list of a small picture has every copy whose figure comes into it: on every flat surface, strip and rosette, in every print, however near', () => {
  let seed = 7, asked = 0;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, lost = [];
  for (const key of FLAT) for (const m of shapesOf(key)) {
    const prints = ['chain', 'rings', 'pebbles', 'ripples', 'quotient', 'pants', 'commas'].map((print) => [print, outlinesOf(m, print).map((list) => list.map((outline) => ({ outline, far: farOf(outline) })))]);
    // (from the middle of the picture to its corners: what the open tile's picture shows from a part at sixteen times nearer to one at one and a half)
    for (const corner of [0.15, 0.15, 0.4, 0.4, 1, 1, 2.2, 2.2]) {
      const a = 2 * Math.PI * random(), c = Math.cos(a), s = Math.sin(a), x = 7 * (random() - 0.5), y = (m.st.frieze ? 1.6 : 7) * (random() - 0.5), st = { ...m.st, view: [c, -s, s * y - c * x, s, c, -s * x - c * y, 0, 0, 1] };
      const copies = (R) => { const { cones, rims = [] } = featureScene({ ...m, st }, R); return [...cones, ...rims]; }, listed = new Set(copies(corner + 0.5).map(nameOf));
      for (const e of copies(corner + 8)) for (const [print, outlines] of prints) {
        // (half a band lies to either side of its middle line)
        if (!outlines[e.f]?.some(({ outline, far }) => Math.hypot(e.T[2], e.T[5]) < far + corner + 0.07 && away(outline, e.T) < corner + 0.07)) continue;
        asked++;
        if (!listed.has(nameOf(e))) lost.push(`${key} len ${m.st.len} tw ${m.st.tw || 0}, ${print}, ${corner} to the corners`);
      }
    }
  }
  assert.ok(asked > 20000, `${asked} figures`);
  assert.deepEqual([lost.length, ...new Set(lost)], [0]);
});
