// comes-and-goes.test.js — one pointer more comes to a hand that moves the picture, or one goes from it (src/pattern-gestures.js). A finger's way comes through two filters, some two steps behind it, and a mouse's through one. As a second pointer came all that was left of it was made at a stroke:
// 48 px in a picture where the finger went 16, and 110 out on a disc; and the one that two leave behind had its filters filled anew, so that the picture went at half its pace for two pictures. Found in a pass over the page, Wed 30 Dec 2026 (Hub #664 and #673).
// The page's own camera, charts and hand, by a clock turned by hand (_pattern-hand.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../src/hyp.js';
import { patternUnder, undoing } from './_pattern-hand.js';

const VIEWS = [['632', 'plane'], ['632', 'riemann'], ['632', 'proj'], ['632', 'inverted'], ['532', 'globe'], ['532', 'stereo'], ['532', 'mercator'], ['532', 'peirce'], ['532', 'lee'], ['532', 'lambert'], ['oo', 'disc'], ['oo', 'klein'], ['oo', 'log'], ['oo', 'equi'], ['3333', 'band'],
  ['3333', 'uhp'], ['22i', 'plane'], ['22i', 'ring'], ['ff', 'ring'], ['ff', 'geodesic'], ['5.', 'plane'], ['5.', 'riemann']];
const PHONE = [443, 771], IPAD = [1032, 1210], hypot = ([x, y]) => Math.hypot(x, y), median = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1];

/** The Pattern, and how far it goes in each picture: the median of some places about the pane's middle, where the hands are, px. */
function pictureOf(k, chart, size) {
  const S = patternUnder(k, { chart, size }), [w, h] = S.size, { disc, m } = S, up = chart === 'ring' ? 0.6 * disc.Rpx() : 0, around = [[0, 0], [66, 0], [-66, 0], [0, 66], [0, -66], [80, 80], [-80, -80]].map(([u, v]) => [w / 2 + u, h / 2 - up + v]);
  const view = () => (m.kind === 'E' ? m.st.view : S.gone()), own = ([x, y]) => { const at = disc.toPoint(x, y); return at && apply(undoing[m.kind](view()), at.p); };
  const seen = (o, near) => disc.toScreen(apply(view(), o), near), steps = [];
  S.frames(3); S.hold([w / 2, h / 2 - up + 1]);
  const step = (acts = () => {}) => {
    const was = around.map((p) => [p, own(p)]).filter(([, o]) => o); acts(); S.frames();
    steps.push(median(was.map(([p, o]) => { const s = seen(o, p); return s ? Math.hypot(s[0] - p[0], s[1] - p[1]) : 0; })));
  };
  return Object.assign(S, { steps, step, own, seen, up, hand: {}, tells: (type, id) => S.say(type, id, S.hand[id].at, { pointerType: S.hand[id].type }) });
}
/** A hand goes `by` in each of nine pictures, and in the tenth another comes to it (`joins`: what it is, and what the two do then), or one of two goes (`stands`: it has not moved in that picture), or a third comes: ten pictures of that, and all stand. */
function comesOrGoes(S, by, { hand = 'touch', joins, two, lifts, stands, third, both, stays = true, parts }) {
  const { steps, step, hand: H, tells } = S, [w, h] = S.size, start = [w / 2 - 10 * by[0] - (two ? 40 : 0), (S.up ? h / 2 - S.up : 0.45 * h) - 10 * by[1]];
  const down = (id, type, at) => { H[id] = { type, at }; tells('pointerdown', id); }, goes = (id, share = 1) => { const q = H[id]; q.at = q.at.map((v, i) => v + share * by[i]); tells('pointermove', id); }, up = (id) => { tells('pointerup', id); delete H[id]; };
  const beside = (dx, dy) => H[1].at.map((v, i) => v + [dx, dy][i]), all = (but) => { for (const id of Object.keys(H)) if (+id !== but) goes(+id); };
  step(() => { down(1, hand, start); if (two) down(2, hand, beside(80, 60)); });
  for (let i = 0; i < 9; i++) step(() => all());
  const from = steps.length;
  step(() => { all(stands && lifts); if (joins) down(2, joins, beside(-70, 110)); if (lifts) up(lifts); if (third) down(3, hand, beside(20, 160)); });
  for (let i = 1; i <= 10; i++) step(() => { if (both === i) { up(1); up(2); } if (parts) { goes(1, 0.5); goes(2, -0.5); } else if (joins && stays) { if (H[1]) goes(1); } else all(); });
  for (let i = 0; i < 24; i++) step();
  return from;
}
/** What the picture did about the moment `from`, in words. */
const told = (steps, from) => `${steps.slice(from - 2, from).map((v) => v.toFixed(1)).join(' ')} [${steps[from].toFixed(1)}] ${steps.slice(from + 1, from + 9).map((v) => v.toFixed(1)).join(' ')} px`;
const PAIRS = [['touch', 'touch'], ['touch', 'pen'], ['pen', 'touch'], ['touch', 'mouse'], ['mouse', 'touch']];

const none = (bad) => assert.ok(!bad.length, `${bad.length}: ${bad.slice(0, 6).join('\n')}`);

test('a second pointer comes to one that moves the picture, a finger, a pencil or a mouse to any of them, on every chart: no picture hops, and it goes on from the pace that it had', () => {
  const bad = [];
  for (const size of [PHONE, IPAD]) for (const [k, chart] of VIEWS) for (const [hand, joins] of PAIRS) for (const more of [{}, { stays: false }, { parts: true }, { both: 3 }]) for (const by of [[12, 0], [0, -9]]) {
    if (size === IPAD && (by[1] || more.parts || more.both)) continue;
    const S = pictureOf(k, chart, size), from = comesOrGoes(S, by, { hand, joins, ...more }), { steps } = S, said = `${k} on ${chart}, ${size[0]} wide, a ${joins} to a ${hand}${JSON.stringify(more)}, by ${by}: ${told(steps, from)}`;
    // (where a hand goes beside the middle of a picture that turns about it, the picture sets off as that comes on: 9 px of the hand's own step are no hop)
    const most = Math.max(...steps.slice(from, from + 11).map((v, i) => v / Math.max(9, steps[from + i - 1], steps[from + i - 2])));
    if (!(most <= 1.8)) bad.push(`${most.toFixed(2)} ${said}`);
  }
  none(bad);
});

test('one of two that slide the picture lifts, whichever, or a third comes to them: it goes on at the pace that it had, and does not set off anew', () => {
  const bad = [];
  for (const size of [PHONE, IPAD]) for (const [k, chart] of VIEWS) for (const hand of ['touch', 'pen']) for (const act of [{ lifts: 1 }, { lifts: 2 }, { lifts: 2, stands: true }, { third: true }]) for (const by of [[12, 0], [0, -9]]) {
    if (hand === 'pen' && act.third) continue;                                 // (a third pencil is no hand of this kind)
    const S = pictureOf(k, chart, size), from = comesOrGoes(S, by, { hand, two: true, ...act }), { steps } = S, pace = steps[from - 1], said = `${k} on ${chart}, ${size[0]} wide, two of ${hand}, ${JSON.stringify(act)}, by ${by}: ${told(steps, from)}`;
    const most = Math.max(...steps.slice(from, from + 11).map((v, i) => v / Math.max(9, steps[from + i - 1], steps[from + i - 2])));
    if (!(most <= 1.8)) bad.push(`${most.toFixed(2)} ${said}`);
    // (a ring and a rosette go round their middle, by the hand's place beside it, and under a third finger they go along with it; and a strip goes along its line alone)
    const round = chart === 'ring' || k === '5.' && chart === 'plane', along = !round && !(by[0] === 0 && k === '22i');
    const least = Math.min(...steps.slice(from + 1, from + 6)) / Math.min(pace, hypot(by));
    if (along && pace > 6 && !(least > 0.7)) bad.push(`${least.toFixed(2)} of its pace, ${said}`);
  }
  none(bad);
});

test('and the place under each finger is under it again within some pictures, and to the px in the end: on the plane, the disc, the ball and the half-plane, and on the plane laid on a ball', () => {
  const bad = [], ok = (is, what) => { if (!is) bad.push(what); };
  for (const [k, chart] of [['632', 'plane'], ['oo', 'disc'], ['532', 'globe'], ['3333', 'uhp'], ['632', 'riemann']]) for (const act of [{ joins: 'touch' }, { joins: 'pen' }, { joins: 'touch', parts: true }, { joins: 'mouse' }, { two: true, lifts: 2 }, { two: true, third: true }]) {
    const by = [12, 0], S = pictureOf(k, chart, PHONE); comesOrGoes(S, by, act);
    const ends = Object.keys(S.hand).map((id) => [id, S.hand[id].at, S.own(S.hand[id].at)]).filter(([, , own]) => own), said = `${k} on ${chart}, ${JSON.stringify(act)}`;
    // (what is under each finger in the end is followed through the same once more: where was it as the finger came down, and ever after?)
    const R = pictureOf(k, chart, PHONE), off = {}, { step } = R;
    R.step = (acts) => { step(acts); for (const [id, , own] of ends) if (R.hand[id]) { const s = R.seen(own, R.hand[id].at); (off[id] ??= []).push(s ? hypot([s[0] - R.hand[id].at[0], s[1] - R.hand[id].at[1]]) : NaN); } };
    const from = comesOrGoes(R, by, act), first = R.steps.length - from;
    for (const [id] of ends) {
      const l = off[id], came = Math.max(0, l.length - first);
      ok(l.at(-1) < 0.05, `${said}: finger ${id} has its place ${l.at(-1).toFixed(2)} px beside it in the end`);
      // (two steps, as far as a finger's own filters hold the picture back, and never more; and under fingers of which one stands it is all but there after eight pictures)
      if (act.lifts || act.third || S.hand[1].type === S.hand[2]?.type || act.joins === 'pen') ok(Math.max(...l.slice(came)) < 2.6 * by[0], `${said}: finger ${id} has its place up to ${Math.max(...l.slice(came)).toFixed(1)} px beside it`);
      if (act.parts) ok(l[came + 9] < 2, `${said}: finger ${id}, nine pictures later: ${l[came + 9].toFixed(1)} px`);
    }
  }
  none(bad);
});

// (The one that is left goes on as closely as the two had it only where the picture had slid its way. By the first form of this change it did so after a pinch too, and the last px of a finger that lifts a moment after the other dragged the picture 6 px aside where it had been 3: node tools/mini-feel.mjs)
test('a finger that lifts a moment after the other, as a pinch or a turn ends, slides the picture hardly at all; and one that stays on slides it as a new one does', () => {
  for (const [k, chart] of [['632', 'plane'], ['oo', 'disc'], ['532', 'globe']]) for (const turns of [false, true]) for (const more of [1, 2, 9]) {
    const S = pictureOf(k, chart, IPAD), [w, h] = S.size, at = (a, r) => [w / 2 + r * Math.cos(a), h / 2 + r * Math.sin(a)]; let a = 0.4, r = 70;
    const put = (type, ids = [1, 2]) => { for (const id of ids) { S.hand[id] = { type: 'touch', at: at(a + (id - 1) * Math.PI, r) }; S.tells(type, id); } }, goes = (ids) => { if (turns) a += 0.06; else r += 5; put('pointermove', ids); };
    S.step(() => put('pointerdown')); for (let i = 0; i < 14; i++) S.step(() => goes());
    // (what is under the middle between the two goes nowhere, but with the one that is left)
    const mid = S.own([w / 2, h / 2]), own = turns ? 0.06 * r : 5; S.step(() => { goes(); S.tells('pointerup', 2); }); for (let i = 1; i < more; i++) S.step(() => goes([1])); S.tells('pointerup', 1); for (let i = 0; i < 2; i++) S.step();
    const [x, y] = S.seen(mid, [w / 2, h / 2]), far = Math.hypot(x - w / 2, y - h / 2), said = `${k} on ${chart}, two that ${turns ? 'turn' : 'part'}, and one goes on for ${more - 1} pictures of ${own.toFixed(1)} px: the middle has gone ${far.toFixed(2)} px`;
    if (more <= 2) assert.ok(far < 0.6 * own, said); else assert.ok(far > 0.45 * (more - 1) * own && far < 1.3 * more * own, said);
  }
});
