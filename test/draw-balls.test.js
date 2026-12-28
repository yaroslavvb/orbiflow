// A cannon's balls at the edge of the picture (src/draw-view.js, measure and walk). They fly all over the piece, and a copy was said to reach no farther than its cannon stands: so a ball went out, or came, some px inside the picture while
// its cannon stood outside. Seen on Thu 24 Dec 2026 in a zoom on Riemann's sphere, where a ball is 20 px large, and so in every chart (QUEUE.md, item 29). DESIGN_PRINCIPLES.md, 7: nothing comes or goes in one frame. The print's time stands
// here, the pattern is slid a few px a picture, and every ball of one picture that is well inside is looked for in the next one, where the slide has carried it, on the pane as the page has it (src/disc.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { patternOf } from './_open-hand-helpers.js';
import { swapGlobals } from './_dom.js';
import { createDrawView } from '../src/draw-view.js';
import { foldedItems, makeElement } from '../src/draw-model.js';
import { fixPoint, someDir, step, turned } from '../src/draw-geom.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { decode, makeModel, parseSignature, refreshView } from '../src/model.js';
import { apply, mulAll, rot, tx } from '../src/hyp.js';
import { startRadialParams } from '../src/radial-chart.js';
import { areaOfState } from '../src/tree.js';

/** What a path was told, of which the rounds are kept, [x, y, r]. */
class Path { rounds = []; moveTo() {} lineTo() {} closePath() {} arc(x, y, r) { this.rounds.push([x, y, r]); } }
/** A canvas's pen: `rounds`, all that were filled, [x, y, r, how strong]. */
function pen() {
  const own = { rounds: [], globalAlpha: 1, measureText: () => ({ width: 14 }), fill(path) { for (const at of path?.rounds || []) own.rounds.push([...at, own.globalAlpha]); } };
  return new Proxy(own, { get: (o, name) => o[name] ?? (() => ({ addColorStop() {} })) });
}
swapGlobals({ Path2D: Path, getComputedStyle: () => ({ backgroundColor: 'rgb(20, 20, 24)' }) });

const SIZE = [852, 541];
/** The picture of a drawing of three cannons in the corners of the piece, whose balls fly far. `rounds()`: the balls of it as it is now; `shape(address)`: a slider gives the surface another shape; `slide(px, a)`: the pattern goes so many px the way a, → what that does to a point of the picture. */
function pictureOf(sig, chart, zoom) {
  let m = makeModel(parseSignature(sig)), base = baseFluidDomain(m);
  const { kind } = m;
  if (kind === 'H') startRadialParams(areaOfState(m.st), true);
  const disc = patternOf(m, { size: SIZE, chart, zoom }), ctx = pen(), M = () => picToDomMatrix(m, base).M;
  let drawn = null;
  const view = createDrawView({
    canvas: { hidden: true, width: 0, height: 0, style: {}, getContext: (what) => (what === '2d' ? ctx : null), parentElement: null }, getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => disc, dark: () => true, foldedToPiece: M, rawToPiece: M, getPicked: () => null, onSet() {},
    getItems: ({ set, locate }) => {
      // (as far from the piece's own place as it goes, near one of its walls, and the balls straight over it)
      drawn ??= [0.3, 2.4, 4.5].map((a, i) => { const far = 0.92 * (set.room || 0.5), at = fixPoint(kind, step(kind, set.q, turned(kind, set.q, someDir(kind, set.q), a), far)); return { ...makeElement(kind, 'cannon', at, turned(kind, at, someDir(kind, at), a + 2.6), { r: 0.05 * far, n: 8, speed: 7 * far, life: 1 }), id: i }; });
      return { rev: 1, items: foldedItems({ rev: 1, items: drawn }, set, locate) };
    },
  });
  view.pause(true, 0.7);
  return {
    disc, shape(address) { m = decode(address); base = baseFluidDomain(m); },
    rounds() { ctx.rounds.length = 0; view.setOn(true); view.sync({ kind, rest: true }); return ctx.rounds.slice(); },
    slide(px, a) {
      const d = px * disc.unitAt([0, 0, 1]), c = Math.cos(d), s = Math.sin(d), along = (way) => mulAll(rot(a), kind === 'H' ? tx(way * d) : kind === 'E' ? [1, 0, way * d, 0, 1, 0, 0, 0, 1] : [c, 0, way * s, 0, 1, 0, -way * s, 0, c], rot(-a)), go = along(1);
      m.st.view = mulAll(go, m.st.view); refreshView(m);
      return { go, back: along(-1) };
    },
  };
}
/** The strength a barrel is laid at (nine tenths, in sixteenths): its ends and its bends are rounds too, and are not looked at. */
const BARREL = 14 / 16;
/** The balls of `a` that can be seen well inside the picture, here and where `go` carries them, and are not there in `b`. (One that goes behind the edge of a globe in this step is to be small by then.) */
function lostIn(disc, a, b, go) {
  const cell = (x, y) => 4096 * Math.floor(x) + Math.floor(y), there = new Set(b.map(([x, y]) => cell(x, y)));
  const inside = (x, y, r) => x > r + 2 && x < SIZE[0] - r - 2 && y > r + 2 && y < SIZE[1] - r - 2;
  return a.filter(([x, y, r, strong]) => {
    const p = r > 1.2 && strong > 0.25 && strong !== BARREL && inside(x, y, r) ? disc.toPoint(x, y)?.p : null, to = p && disc.toScreen(apply(go, p));
    if (p && !to) return r > 2.5;
    if (!p || !inside(...to, r)) return false;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (there.has(cell(to[0] + i, to[1] + j))) return false;
    return true;
  });
}

test('no ball comes or goes inside the picture, wherever its cannon stands: on a plane, on the hyperbolic plane and over the edge of a globe, near and far', () => {
  let seen = 0;
  /** How many come or go in 40 pictures of P. */
  const count = (P, px) => {
    let was = P.rounds(), lost = 0;
    seen += was.length;
    for (let i = 0; i < 40; i++) {
      const { go, back } = P.slide(px, 0.7 + 0.004 * px * i), now = P.rounds();
      lost += lostIn(P.disc, was, now, go).length + lostIn(P.disc, now, was, back).length;
      was = now;
    }
    return lost;
  };
  // (the px the pattern goes a picture, the views, and how near)
  const all = [[5, '*442 plane 1 4', '2222 plane 1 6', '632 plane 3', 'o plane 5', 'ii plane 4', '632 proj 1', '*442 proj 3', '632 riemann 3', '*237 disc 1 5', '*642 disc 3', '3333 disc 1', 'oo disc 2', '3333 klein 3', '*237 band 4', '3333 uhp 2', '3333 log 1', '*237 soft 3'], [1, '632 riemann 1', '532 globe 1 3', '23x projdisc 1', '332 stereo 1', '332 lambert 1']];
  for (const [px, ...views] of all) for (const view of views) for (const zoom of view.split(' ').slice(2)) {
    const [sig, chart] = view.split(' '), lost = count(pictureOf(sig, chart, +zoom), px);
    assert.equal(lost, 0, `${sig} in ${chart} at ${zoom} times: ${lost} balls came or went inside the picture in 40 pictures`);
  }
  // (a piece that a slider has drawn out: the balls fly farther in it, and it is the same drawing by its name)
  const P = pictureOf('*2222', 'plane', 1); P.rounds();
  for (const e of [3, 0.4]) { P.shape(`k=*2222&e=${e}`); const lost = count(P, 5); assert.equal(lost, 0, `∗2222 drawn out to ${e}: ${lost} balls`); }
  assert.ok(seen > 1000, `${seen} balls`);
});
