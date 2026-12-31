// _tc-page.js — a page with "Time + Color" on, in Node: its own state, the Jets' loop on a card that draws nothing, the Waves in their seat too, the card's part of the page and the cuts, for the tests that walk through what the page does with an assignment
// (tc-keeps-colours.test.js, jets-keep.test.js).
//
//   pageOf(t, sig, law)     the page, opened in the Jets, and with the Clocks taken after that; what can be done with it stands below
//   linkOf(it)              the words of its address that the colours go by, and openedAt(t, words): the page that they open, in the print that they name, said: all that they say
//   valuesAt(tc, T)         the value of the copy that each of a few places of the picture lies on
//   jetsNear(m, d)          the jets near the picture's middle, each by its place, its heading and its feature: its colour, its part of the period, the way its round runs
//   apart(was, now)         how many of those have another colour or another time now, and how far the farthest has gone; throughCut(jets): the same jets told by names that a cut leaves them
import assert from 'node:assert/strict';
import { createFluidLoop } from '../src/fluid-loop.js';
import { createPageCuts } from '../src/page-cuts.js';
import { createPageState } from '../src/page-state.js';
import { createPageTimeColor } from '../src/page-time-color.js';
import { pieceFrames } from '../src/print-canvas.js';
import { foldPoint, picToDomMatrix, picToPieceRaw, tangentBasis, tcAddressText, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { cutsOf, decode, encode, makeModel, piecesOf, refresh, rootAt, ROOT_NEAR, setLen, settle, shift, viewToken } from '../src/model.js';
import { buildJets } from '../src/jets.js';
import { build } from '../src/figure-layout.js';
import { tcCopyWord, tcEachAsked, tcLocate, tcStandOn, tcStanding } from '../src/tc-kernel.js';
import { tcEachWord } from '../src/jet-copies.js';
import { lookOf } from '../src/page-address.js';
import { tcClear, tcInfo, tcParse, tcSet, tcSetLiveTest, tcUid } from '../src/tc-store.js';
import { valKey } from '../src/tc-group.js';
import { apply, dist, inv, mul, rot, toDisc, tx } from '../src/hyp.js';
import { resetFlags } from '../src/flags.js';
import { enginePrint, isFlow, programmeOf, takesTc } from '../src/print-kinds.js';
import { sheetsOf } from '../src/tc-inks.js';
import { I3 } from '../src/gl-math.js';
import { createProxyMockGl } from './_gl-mock.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { permOfPlace } from './_tc-piece.js';
import { rng } from './support.js';

const noop = () => {}, quiet = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : noop) });
const onH = (x, y) => [x, y, Math.hypot(1, x, y)];
export const PLACES = [[0, 0], [0.4, 0.1], [-0.3, 0.5], [0.9, 0.7], [-1.1, 0.2], [-0.5, -1.4], [2, 1], [-2, 1.5]].map(([x, y]) => onH(x, y));
const ON = { E: ([x, y]) => [x, y, 1], H: (x) => x, S: (x) => x.map((v) => v / Math.hypot(...x)) };
export const valuesAt = (tc, T) => PLACES.map((x) => valKey(tc.vals[tcLocate(tc, apply(T, ON[tc.kind](x))).vi])).join(' ');

/** A page with the surface `sig` under the assignment `law`, opened in the Jets, and with the Clocks taken after that, as the page opens with them: the Jets' loop has its piece. (bare: opened in the Clocks, and it has none. each: what an address says of the jets) */
export function pageOf(t, sig, law, cut = false, bare = false, m = makeModel(sig), frame = null, each = '') {
  const card = createProxyMockGl(), canvas = fakeCanvas({ gl: card, getAttribute() {}, without: ['parentElement', 'remove'] }), globals = swapGlobals({ document: { createElement: () => canvas } });
  const end = () => { globals.restore(); tcClear(); resetFlags(); tcSetLiveTest(null); };
  t?.after(end);
  resetFlags(); tcSetRetryMs(0); tcClear();
  const page = createPageState(), { print } = page, viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  let stopped = false;
  page.view.m = m; print.kind = 'jets'; print.scrollFrame = frame;
  // (as page.js has it: under another print the assignment waits, and nobody has a plan)
  tcSetLiveTest(() => takesTc(print.kind));
  const fluid = createFluidLoop({
    canvas: fakeCanvas({ without: ['width', 'height', 'style', 'getContext', 'addEventListener', 'remove'] }), getModel: () => m, getPrintKind: () => enginePrint(print.kind), getProgramme: () => programmeOf(print.kind), getOwnPiece: () => parts.timeColor?.ownPiece() ?? null, getPlan: (model, base) => parts.timeColor.clocksPlan(model, base), getChartKind: () => 'disc', getUhpAngle: () => 0, isPrintPaused: () => stopped,
    isDark: () => true, isShown2: () => true, isDecomposing: () => false, request: noop, getDisc: () => quiet({ rect: () => ({ width: 800, height: 600 }), paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
  });
  const ask = { fluidy: () => isFlow(print.kind), viewOf, isFeat: (e) => e.f !== undefined, onBand: () => false }, parts = { fluid, stage: quiet({ eye: null }), disc: quiet(), pane: quiet(), aim: { aim: {} }, meters: { getSkipLog: () => null } };
  for (const k of ['body', 'printMenu', 'charts', 'url', 'popups', 'words', 'cards', 'layout', 'print', 'loop', 'scene']) parts[k] = quiet();
  // (the closed figure hears of a cut as page-body.js tells it: between the two times that the copies are counted on, page-cuts.js)
  parts.body = quiet({ changed: (before) => { it.figure?.after(before, m); it.figure?.stand(0, 0); } });
  parts.timeColor = createPageTimeColor({ page, ask, parts, dom: { $: () => null } });
  const cuts = createPageCuts({ page, ask, parts }), lot = rng(17);
  const it = {
    m, page, fluid, lot, end,
    /** The closed figure that the scissors cut (body-figure.js), where a test has one. */
    figure: null,
    cutRound(x, y) { page.figure.L = build(viewOf()); page.choice.sel = [x, y]; cuts.cutNow(); },
    join() { for (const { id } of cutsOf(m)) { page.figure.L = build(viewOf()); cuts.joinNow(id); } },
    /** The print is `kind` from here on, and one that flows has its piece as the surface is now. (The Waves come up by being put on, for the loop has a renderer of their own to take) */
    take(kind) { if (programmeOf(kind) !== 'jets' && print.kind !== kind) { it.wear(kind); return; } print.kind = kind; if (isFlow(kind)) fluid.ensureDomain(true, null, { force: true }); },
    /** Another print is put on as the page puts it on (print-apply.js): the Jets that go take their piece with them. */
    wear(kind) { const was = isFlow(print.kind); print.kind = kind; fluid.applyOnPrintChange(enginePrint(kind), was); it.look(); },
    /** The Jets are stopped, or run on;  card: what draws for them (a stand-in). */
    stop(on = true) { stopped = on; }, card,
    /** The value of the copy that each of a few places of the picture lies on, for the print that is up; null where there is no plan. */
    look() {
      if (print.kind === 'jets') { const d = fluid.getDomain(), P = picToDomMatrix(m, d), T = d.tc && (P.Vi ?? mul(d.midInv || I3, P.M)); return T && valuesAt(d.tc, T); }
      // (the Waves are on the surface's own piece, wherever the scrolls lie, and have the plan that the loop asked the page for)
      const waves = isFlow(print.kind), base = waves ? fluid.getDomain() : parts.timeColor.scrollBase(), tc = waves ? parts.timeColor.planNow() : parts.timeColor.clocksPlan(m, base)?.tc;
      return tc ? valuesAt(tc, pieceFrames({ rawToPiece: picToPieceRaw }, m, base, tc).toPieceM) : null;
    },
    go(d, a = m.st.elementary ? 0 : 6.28 * lot()) { for (let k = 0; k < 16; k++) { shift(m, mul(mul(rot(a), tx(d / 16)), rot(-a))); if (!m.st.elementary && !(rootAt(m)[2] < ROOT_NEAR)) settle(m); it.look(); } },
    slider(to, steps, each = it.look) { const [{ id, len }] = cutsOf(m); for (let k = 1; k <= steps; k++) { setLen(m, id, len + ((to - len) * k) / steps, true); refresh(m); each(k); } setLen(m, id, to); each(steps); },
    says: () => tcAddressText(m),
    /** The card's part of the page itself; the piece that the scrolls stand on, and the assignment's plan on a piece. */
    timeColor: parts.timeColor, piece: () => parts.timeColor.scrollBase(), planOn: (base) => parts.timeColor.clocksPlan(m, base), planNow: () => parts.timeColor.planNow(),
    /** Does the view stand on another copy than the first? */
    isAway: () => tcStanding(m.st).get(tcUid()).vi !== 0,
    /** The jets near the picture's middle, of the piece that the Jets have. */
    jets: (R) => jetsNear(m, fluid.getDomain(), R),
  };
  if (cut) { const { ends } = piecesOf(m).find((p) => p.ends.length > 3); it.cutRound(ends[0], ends[1]); }
  tcSet({ ...tcParse(law), sig: tcSigOf(m) });
  tcEachAsked(each);
  if (!bare) { it.take('jets'); it.look(); }
  it.take('clocks');
  assert.ok(it.look(), `${sig} takes ${law}: ${tcInfo().problem}`);
  return it;
}

/** The words of the page's address by which the colours and the times go (page-address.js): the surface, the assignment, what each jet has, the copy that the closed figure lies on, the view and the copy that it stands on, and the scrolls' place. */
export function linkOf({ m, page: { print }, says, planNow, figure }) {
  const plan = planNow(), words = [encode(m, true), `print=${print.kind}`, `tc=${says()}`, ['each', tcEachWord()], ['fig', figure?.copyWord()], `v=${viewToken(m)}`, ['copy', tcCopyWord(tcStanding(m.st), plan)], ['sf', print.scrollFrame?.join('_')]];
  return words.map((w) => (typeof w === 'string' ? w : w[1] ? w.join('=') : '')).filter(Boolean).join('&');
}
/** The page that such words open (page-load.js), in the print that they name. */
export function openedAt(t, words) {
  const m = decode(words), look = lookOf(`#${words}`, m, { prints: ['jets', 'fields', 'clocks', 'scrolls', 'draw'], eye0: {}, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' });
  tcStandOn(m.st, look.copy);
  const it = pageOf(t, words, look.tc, false, true, m, look.scrollFrame, look.each);
  it.take(look.print); it.look();
  it.said = look;
  return it;
}

/** The jets of the piece `d` that stand within R of the picture's middle: [{ key, id, p, a, c, t, b }]. key: which nozzle, by its feature or its number among those between the features, and id: such a one's own name (jet-between.js); p: its place in the picture, and a: a point a little ahead of it, the way it blows; c, t, b: its colour now, its part of the period, and does its round run backwards; n: the number that it has its beat by. */
export function jetsNear(m, d, R = 1.6) {
  const { jets } = buildJets(m, d), out = [], put = (j, p, a) => out.push({ key: `${j.kind}:${j.fi}:${j.part || 0}:${j.sub || 0}`, id: j.id, p, a, c: j.tccNow ?? -1, t: j.tph ?? 0, b: !!j.tback, n: j.beatBy ?? j.index });
  if (d.kind === 'E') {
    const V = m.st.view;
    for (const j of jets) for (const { M, t, A } of d.syms) for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) {
      const u = M[0] * j.uv[0] + M[1] * j.uv[1] + t[0] + x, v = M[2] * j.uv[0] + M[3] * j.uv[1] + t[1] + y, q = [u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1], 1], h = [A[0] * j.ahead[0] + A[1] * j.ahead[1], A[2] * j.ahead[0] + A[3] * j.ahead[1]], p = apply(V, q);
      if (Math.hypot(p[0], p[1]) <= R) put(j, p, apply(V, [q[0] + 0.2 * h[0], q[1] + 0.2 * h[1], 1]));
    }
    return out;
  }
  // (where the walls of the piece carry the colours over, tc-inks.js, a jet of it has the colour in the picture that the copy there gives its own)
  // (on sheets, src/fluid-sheets.js, the piece has the jets of every time, and a copy of it shows those of its own alone)
  const P = picToDomMatrix(m, d), copyAt = (p) => foldPoint(d, apply(P.M, p), 400, P.colorPerm).colorPerm, isOn = sheetsOf(d) ? (at) => { const s = copyAt(at)[2]; return (j) => j.inkAt[2] === s; } : () => () => true, shown = (j, p) => (d.times ? { ...j, tccNow: permOfPlace(d.tc.n, copyAt(p))[j.tccNow] } : j);
  const back = inv(P.M), far = jets.reduce((s, j) => Math.max(s, Math.acosh(j.q[2])), 0), most = Math.cosh(R + far + 0.1), seen = new Set(), todo = [I3];
  for (let k = 0; k < todo.length && todo.length < 6000; k++) {
    const g = todo[k], T = mul(back, g), at = apply(T, [0.013, 0.029, Math.hypot(1, 0.013, 0.029)]), key = `${at[0].toFixed(4)},${at[1].toFixed(4)}`;
    if (at[2] > most || seen.has(key)) continue;
    seen.add(key);
    for (const j of jets.filter(isOn(at))) {
      const p = apply(T, j.q);
      if (p[2] > Math.cosh(R)) continue;
      const { e1, e2 } = tangentBasis(toDisc(j.q)), way = [0, 1, 2].map((i) => j.ahead[0] * e1[i] + j.ahead[1] * e2[i]), h = apply(T, way);
      put(shown(j, p), p, p.map((x, i) => Math.cosh(0.2) * x + Math.sinh(0.2) * h[i]));
    }
    for (const w of d.walls) todo.push(mul(g, w.g));
  }
  return out;
}

const GAP = { E: (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), H: dist };
/** Those jets as they are to be told after a cut, which numbers the places between the features anew: each of these by its own name. */
export const throughCut = (jets) => jets.map((j) => ({ ...j, key: j.id ?? j.key }));
/**
 * Of the jets `was` how many have another colour, another time or another beat in `now`, by the nearest of the same nozzle there: { n, other, gone, far }. far: how far the farthest has gone, its heading counted in; gone: how many are not to be found within `near`.
 * (Where a cut has turned a jet about its point just as far from one of before as from the next, either may be the one.)
 */
export function apart(was, now, kind = 'H', near = 0.5) {
  let other = 0, gone = 0, far = 0;
  const like = (j, q) => q.c === j.c && Math.abs(q.t - j.t) < 1e-9 && q.b === j.b && q.n === j.n;
  for (const j of was) {
    const round = now.filter((q) => q.key === j.key).map((q) => ({ q, by: GAP[kind](j.p, q.p) + GAP[kind](j.a, q.a) })), least = Math.min(Infinity, ...round.map(({ by }) => by));
    if (!(least < near)) { gone++; continue; }
    far = Math.max(far, least);
    if (!round.some(({ q, by }) => by < least + 1e-3 && like(j, q))) other++;
  }
  return { n: was.length, other, gone, far: +far.toFixed(3) };
}
