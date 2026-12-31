// _cut-page.js — a page as far as its scissors go, in Node: a surface on the shape that is cut, with the page's own cuts, body and address (cut-in-sight.test.js, cut-wound.test.js).
//
//   scissorsOn(words, eye)   the page that an address opens, with the scissors on. eye: where one looks from, a unit vector of the stage's world
//     front()                the Surface comes to the front, where the address had the Pattern there
//     choose(a, b)           two ends chosen, one after the other, each as an address names it: '0' the first cone point, 'a' the first of the cuts that are shown (model.js, chosenWords)
//     offered()              the loop that lies on the shape then, in the shape's own frame: { x, n } (body-cut.js, loopOn), or null
//     tap(end)               one more is chosen: → what takes that back
//     cut(), slide({ tw, len }, c), join(c)   the cut about them; one that is shown slid, or healed (c: the one made last)
//     words()                the page's address
//     lips()                 the points of the rims of the cuts that are shown, where the shape is closed: [[x, y, z], …]
//     prints(at)             the place of the picture's pattern that the shape shows at each of the points `at` of it: [[x, y, z], …]
//   seenOf(loop, S)          how much of a loop faces the eye: its length, each piece by how squarely it looks that way, as a share of it all
//   HOME, eyeOf(az, el)      the eye as the page opens, and any other
import { createPageBody } from '../src/page-body.js';
import { createPageCuts } from '../src/page-cuts.js';
import { createPageState } from '../src/page-state.js';
import { figureOf } from '../src/printed-shapes.js';
import { build } from '../src/figure-layout.js';
import { chosenOf, cutsOf, decode, piecesOf, setLen, setTw } from '../src/model.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { PRINTS } from '../src/print-kinds.js';
import { HOME_EYE } from '../src/round-plate.js';
import { standing } from '../src/gl3-printed.js';
import { axesOf, viewOf as turnOf } from '../src/turn.js';
import { apply, unitPt } from '../src/hyp.js';
import { loop } from '../src/loop.js';

const noop = () => {}, quiet = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : noop) });
// (no picture is ever drawn here. What the page makes in the time beside them: the shape that a surface would be cut on is there at once, and the next cut is made by the press)
globalThis.requestAnimationFrame ??= () => 0; loop.afterPicture = (key, work) => { if (key === 'figure ahead') while (work()); };
const EYE = { az: 0, el: 0, zoom: 1, roll: 0 }, OPTS = { prints: PRINTS, eye0: EYE, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
const at3 = (A, i) => [A[3 * i], A[3 * i + 1], A[3 * i + 2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const eyeOf = (az, el) => axesOf(turnOf(az, el)).e, HOME = eyeOf(HOME_EYE.az, HOME_EYE.el);

export function scissorsOn(words, eye = HOME) {
  const hash = '#' + words.replace(/^#/, ''), m = decode(hash), look = lookOf(hash, m, OPTS), page = createPageState(), viewOf = () => ({ orders: m.st.orders ?? [], pieces: piecesOf(m), cuts: cutsOf(m) });
  const parts = { stage: quiet({ eye: () => S.eye }), aim: { aim: {} }, meters: quiet({ getSkipLog: () => null, fidelity: quiet() }), charts: quiet({ placeInMiddle: () => [0, 0, 1] }), loop: quiet({ camAcc: quiet() }), layout: quiet({ both: () => false, shown2: () => true, shown3: () => true }) };
  for (const k of ['fluid', 'disc', 'pane', 'words', 'cards', 'url', 'print', 'timeColor', 'scene', 'surfaceViews']) parts[k] = quiet();
  page.view.m = m; page.layout.mainTab = look.tab; page.layout.decomposing = true; page.figure.L = build(viewOf());
  const body = (parts.body = createPageBody({ page, parts })), cuts = createPageCuts({ page, ask: { viewOf, isFeat: (e) => e.f !== undefined, fluidy: () => false, onBand: () => false }, parts });
  body.take(look);
  // (as page-load.js does)
  page.choice.sel = chosenOf(m, look.s); if (look.over) page.choice.over = look.over; cuts.refreshPreview();
  const S = {
    m, page, eye, get figure() { return figureOf(m); },
    /** The shape is drawn, as the stage draws it. */
    draw() { if (S.figure) body.pose({ model: S.figure.id, radius: 1 }); return S; },
    front() { page.layout.mainTab = 'surface'; body.take(); return S.draw(); },
    tap(end) { const back = cuts.choose(chosenOf(m, end)[0]); S.draw(); return back; },
    choose(...ends) { ends.forEach(S.tap); return S; },
    offered() { S.draw(); return S.figure.loopAbout(m, page.choice.sel, page.choice.over); },
    // (and the second goes by in which the pieces come apart, or together)
    cut() { cuts.cutNow(); cuts.finishMoves(); body.take(); return S.draw(); },
    slide({ tw, len }, c = page.choice.openCut) { cuts.slide((at) => { if (tw !== undefined) setTw(m, c, tw, true, at); if (len !== undefined) setLen(m, c, len, true, at); }, c); clearTimeout(page.hand.slideRestTimer); cuts.flushSlide(false); body.take(); return S.draw(); },
    join(c = page.choice.openCut) { cuts.joinNow(c); cuts.finishMoves(); body.take(); return S.draw(); },
    words: () => fullAddress({ m, viewOf, fresh: { key: '', v: '', g: '' }, L: page.figure.L, chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane', opensIn: () => 'plane', print: { kind: 'chain', theta: [] }, patZoom: 1, viewOffset: [0, 0], stageView: EYE, eye0: EYE, sel: page.choice.sel, over: page.choice.over, mainTab: 'surface', defaultTabOf: () => 'pattern', decomposing: true, playPath: null }),
    lips() { const { cut } = S.figure; return cut.sides.flatMap((q) => Array.from(q.rim, (i) => at3(cut.X, i))); },
    prints(at) {
      const shape = S.figure.record(m), { cut } = S.figure, uv = shape.mesh.at(1).uv;
      return at.map((x) => { let best = 0, least = Infinity; for (let i = 0; i < cut.n; i++) { const d = Math.hypot(cut.X[3 * i] - x[0], cut.X[3 * i + 1] - x[1], cut.X[3 * i + 2] - x[2]); if (d < least) { least = d; best = i; } } const u = uv[2 * best], v = uv[2 * best + 1]; return apply(shape.view, unitPt([2 * u, 2 * v, 1 + u * u + v * v])); });
    },
  };
  return S;
}
export function seenOf(loop, { figure, eye }) {
  if (!loop) return 0;
  const { r, u, e } = standing(figure.stance), to = [r, u, e].map((a) => dot(a, eye)), { x, n } = loop;
  let seen = 0, all = 0;
  for (let i = 0, many = x.length / 3; i < many; i++) { const j = (i + 1) % many, a = at3(x, i), b = at3(x, j), long = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); all += long; seen += long * Math.max(0, (dot(at3(n, i), to) + dot(at3(n, j), to)) / 2); }
  return all ? seen / all : 0;
}
