// comes-and-goes.test.js — one pointer more comes to a hand that moves the picture, or one goes from it (src/pattern-gestures.js). A finger's way comes through two filters, some two steps behind it, and a mouse's through one. As a second pointer came all that was left of it was made at a stroke:
// 48 px in a picture where the finger went 16, and 110 out on a disc; and the one that two leave behind had its filters filled anew, so that the picture went at half its pace for two pictures. Found in a pass over the page, Wed 30 Dec 2026 (Hub #664 and #673).
// The page's own camera, charts and hand, by a clock turned by hand (_pattern-hand.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, inv, mul } from '../src/hyp.js';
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

test('and the place that each finger has in the end comes to it within some pictures: on the plane, the disc, the ball and the half-plane, and on the plane laid on a ball', () => {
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
      // (two steps, as far as a finger's own filters hold the picture back, and never more; and under fingers of which one stands it is all but there after eight pictures)
      if (act.lifts || act.third || S.hand[1].type === S.hand[2]?.type || act.joins === 'pen') ok(Math.max(...l.slice(came)) < 2.6 * by[0], `${said}: finger ${id} has its place up to ${Math.max(...l.slice(came)).toFixed(1)} px beside it`);
      if (act.parts) ok(l[came + 9] < 2, `${said}: finger ${id}, nine pictures later: ${l[came + 9].toFixed(1)} px`);
    }
  }
  none(bad);
});

/** A finger goes 9 pictures by `v` px, a second one joins, and the two do what `two` says for some pictures: slide by (dx, dy), grow, turn; and then one lifts, or both, or a third comes. `rests`: the second comes only once the picture has come to the first. → where some places of the pattern stand in the end */
const TWO = { stand: [0, 0, 0, 0, 1], part: [0, 0, 0.05, 0, 9], turn: [0, 0, 0, 0.05, 9], slide: [4, -3, 0, 0, 9], 'lift at once': [0, 0, 0, 0, 1, 'both'], 'stay, and the first lifts': [0, 0, 0, 0, 2, 1], 'stay, and the second lifts': [0, 0, 0, 0, 2, 2], 'stay, and a third comes': [0, 0, 0, 0, 2, 3] };
function standsAfter(k, chart, v, what, rests) {
  const [dx, dy, grows, a, n, then] = TWO[what], S = pictureOf(k, chart, PHONE), { hand: H, tells, up } = S, places = [[0, 0], [70, 0], [-70, 0], [0, 70], [0, -70]].map(([x, y]) => S.own([221 + x, 385 - up + y]));
  const goes = (id, at, type = 'pointermove') => { H[id] = { type: 'touch', at }; tells(type, id); }, c = (1 + grows) * Math.cos(a), s = (1 + grows) * Math.sin(a);
  goes(1, [191 - 9 * v, 350 - up], 'pointerdown'); S.frames(); for (let i = 0; i < 9; i++) { goes(1, [H[1].at[0] + v, H[1].at[1]]); S.frames(); }
  if (rests) S.frames(40); goes(2, [H[1].at[0] + 60, H[1].at[1] + 90], 'pointerdown'); S.frames();
  for (let i = 0; i < n; i++) { const m = [0, 1].map((j) => (H[1].at[j] + H[2].at[j]) / 2); for (const id of [1, 2]) { const [x, y] = [H[id].at[0] - m[0], H[id].at[1] - m[1]]; if (n > 2) goes(id, [m[0] + c * x - s * y + dx, m[1] + s * x + c * y + dy]); } S.frames(); }
  if (then === 3) goes(3, [H[1].at[0] - 40, H[1].at[1] + 120], 'pointerdown'); else for (const id of then === 'both' ? [2, 1] : then ? [then] : []) tells('pointerup', id);
  S.frames(90); return places.map((o) => S.seen(o));
}
test('none of the first finger\'s way is lost, and nothing comes to it, whatever the two do as it comes and however soon they lift: the picture stands in the end where it does when the slide has come to its end before the second finger comes', () => {
  // (to the last digit where a slide, a turn and a zoom are those of the screen; and by a px or two where the ground is bent, for a slide of it before a turn is not that slide after it. A rosette that is kept by its point goes round that, by where the finger is whose way it is)
  const bad = [];
  for (const [k, chart, most, but = []] of [['632', 'plane', 0.05], ['632', 'inverted', 0.05], ['22i', 'plane', 0.05], ['ff', 'geodesic', 0.05], ['5.', 'plane', 0.1, ['turn', 'slide', 'stay, and the first lifts']], ['532', 'globe', 2.5], ['632', 'riemann', 2.5], ['632', 'proj', 1], ['oo', 'disc', 2.5], ['oo', 'klein', 2.5], ['3333', 'band', 1], ['3333', 'uhp', 1],
    ['22i', 'ring', 0.1, ['stay, and the first lifts']]]) for (const v of [8, 14]) for (const what of Object.keys(TWO)) {
    if (but.includes(what)) continue;
    const now = standsAfter(k, chart, v, what, false), due = standsAfter(k, chart, v, what, true), far = Math.max(...now.map((p, i) => (p && due[i] ? Math.hypot(p[0] - due[i][0], p[1] - due[i][1]) : 0)));
    if (!(far < most)) bad.push(`${k} on ${chart}, ${v} px a picture, a second finger comes and the two ${what}: ${far.toFixed(1)} px aside`);
  }
  none(bad);
});

test('one of two that slide lifts, and the other stands a while before it goes on: within a tenth of a second it goes on as closely as before, and evenly; after that it sets off as a new press does', () => {
  // (its rest was taken for how far apart its moves come, and each of them was parted among two and three pictures: 5 15 12 12 17 14 px where it went 14 in each)
  const bad = [];
  for (const [k, chart] of [['632', 'plane'], ['oo', 'disc'], ['532', 'globe']]) for (const rest of [0, 1, 2, 4, 5, 9, 14]) {
    const S = pictureOf(k, chart, PHONE), { hand: H, step, tells, steps } = S, goes = (ids) => { for (const id of ids) { H[id].at = [H[id].at[0] + 14, H[id].at[1]]; tells('pointermove', id); } };
    H[1] = { type: 'touch', at: [100, 330] }; H[2] = { type: 'touch', at: [170, 430] }; step(() => { tells('pointerdown', 1); tells('pointerdown', 2); }); for (let i = 0; i < 8; i++) step(() => goes([1, 2]));
    step(() => { goes([1, 2]); tells('pointerup', 2); }); for (let i = 0; i < rest; i++) step(); const n = steps.length; for (let i = 0; i < 7; i++) step(() => goes([1]));
    const l = steps.slice(n), least = Math.min(...l), most = Math.max(...l), said = `${k} on ${chart}, it stands for ${rest} pictures: ${l.map((q) => q.toFixed(1)).join(' ')} px`;
    if (rest < 7 ? !(least > 0.7 * most) : !(l[0] < 0.65 * most && l.every((q, i) => !i || q > 0.95 * l[i - 1]))) bad.push(said);
  }
  // (and where the moves of the two came in every second picture, so do those of the one that is left, and each is parted among two: 28 0 28 px otherwise)
  for (const [k, chart] of [['632', 'plane'], ['532', 'globe']]) {
    const S = pictureOf(k, chart, PHONE), { hand: H, step, tells, steps } = S; H[1] = { type: 'touch', at: [100, 330] }; H[2] = { type: 'touch', at: [170, 430] }; step(() => { tells('pointerdown', 1); tells('pointerdown', 2); });
    for (let i = 0; i < 17; i++) { if (i === 10) tells('pointerup', 2); step(() => { if (i % 2) return; for (const id of i < 10 ? [1, 2] : [1]) { H[id].at = [H[id].at[0] + 28 / 2, H[id].at[1]]; tells('pointermove', id); } }); }
    const l = steps.slice(11, 17); if (!(Math.min(...l) > 0.5 * Math.max(...l))) bad.push(`${k} on ${chart}, a move in every second picture: ${steps.slice(7, 11).map((q) => q.toFixed(1)).join(' ')} [one lifts] ${l.map((q) => q.toFixed(1)).join(' ')} px`);
  }
  // (a third finger's hand parts no moves: with such as these it sets off as from a stand, and goes evenly. 23 0 24 3 px otherwise)
  for (const [k, chart] of [['632', 'plane'], ['532', 'globe']]) {
    const S = pictureOf(k, chart, PHONE), { hand: H, step, tells, steps } = S; for (const id of [1, 2]) H[id] = { type: 'touch', at: [70 * id, 230 + 100 * id] }; step(() => { tells('pointerdown', 1); tells('pointerdown', 2); });
    for (let i = 0; i < 22; i++) { if (i === 10) { H[3] = { type: 'touch', at: [200, 520] }; tells('pointerdown', 3); } step(() => { if (i % 2) return; for (const id of i < 10 ? [1, 2] : [1, 2, 3]) { H[id].at = [H[id].at[0] + 28, H[id].at[1]]; tells('pointermove', id); } }); }
    const l = steps.slice(12, 23), falls = l.slice(1).map((q, i) => l[i] - q); if (!(Math.max(...falls) < 4 && l.at(-1) > 10)) bad.push(`${k} on ${chart}, a third finger, and a move in every second picture: ${l.map((q) => q.toFixed(1)).join(' ')} px`);
  }
  none(bad);
});

// (By the first form of this change what was left of the first one's way was held back whole in any picture in which the two alone went farther than the picture before, and came in the next one: 19 12 21 22 14 16 11 13 10 px, for as long as it lasted. Second reader, Wed 30 Dec 2026)
test('the first finger turns back, or aside, as the second one comes, as where a slide ends in a pinch: the picture goes on evenly, and not farther and less far by turns', () => {
  const bad = [];
  for (const [k, chart] of [['632', 'plane'], ['532', 'globe'], ['oo', 'disc'], ['3333', 'uhp'], ['632', 'riemann']]) for (const v of [12, 20]) for (const [ax, ay] of [[-0.5, 0], [-1, 0], [0, -0.6]]) for (const b of [-1, 0, 1]) {
    const S = pictureOf(k, chart, PHONE), { hand: H, step, tells, steps } = S, goes = (id, dx, dy) => { H[id].at = [H[id].at[0] + dx, H[id].at[1] + dy]; tells('pointermove', id); };
    H[1] = { type: 'touch', at: [221 - 7 * v, 347] }; step(() => tells('pointerdown', 1)); for (let i = 0; i < 8; i++) step(() => goes(1, v, 0));
    step(() => { goes(1, ax * v, ay * v); H[2] = { type: 'touch', at: [H[1].at[0] + 90, H[1].at[1] + 60] }; tells('pointerdown', 2); }); const n = steps.length;
    for (let i = 0; i < 9; i++) step(() => { goes(1, ax * v, ay * v); if (b) goes(2, b * v, 0); });
    const more = steps.slice(1).map((q, i) => q - steps[i]), byTurns = more.slice(n).map((q, i) => (q * more[n + i - 1] < 0 ? Math.min(Math.abs(q), Math.abs(more[n + i - 1])) : 0)), twice = byTurns.filter((q) => q > 1.5).length;
    if (twice > 2) bad.push(`${k} on ${chart}, ${v} px a picture, the first then by ${ax}, ${ay} of that and the second by ${b}: ${told(steps, n - 1)}`);
  }
  none(bad);
});

// (That too was the second reader's find: 144 px in one picture on oo's disc and 198 on Klein's, where the two went 9)
test('a finger that has slid off the picture as the second one comes holds nothing of it: the two that take the picture back under it make it hop nowhere', () => {
  const bad = [];
  for (const [k, chart] of [['oo', 'disc'], ['oo', 'klein'], ['*642', 'disc']]) for (const y of [174, 176, 177, 178]) for (const v of [12, 15, 18]) for (const by of [[-4, 7], [-2, 9], [2, 6]]) {
    const S = pictureOf(k, chart, PHONE), { hand: H, step, tells, steps } = S;
    H[1] = { type: 'touch', at: [226, y] }; step(() => tells('pointerdown', 1)); for (let i = 0; i < 4; i++) step(() => { H[1].at = [H[1].at[0] + v, y]; tells('pointermove', 1); });
    H[2] = { type: 'touch', at: [317, 305] }; step(() => tells('pointerdown', 2)); const n = steps.length;
    for (let i = 0; i < 12; i++) step(() => { for (const id of [1, 2]) { H[id].at = H[id].at.map((q, j) => q + by[j]); tells('pointermove', id); } });
    const most = Math.max(...steps.slice(n)); if (!(most < 3 * hypot(by))) bad.push(`${k} on ${chart}, a finger ${y} px down, ${v} px a picture, the two by ${by}: ${told(steps, n)}`);
  }
  none(bad);
});

test('by the rim of a disc, where a px is many units, the two have the picture where they would have it had the slide come to its end before the second one came', () => {
  // (as far as 2.2 units aside, some 200 px of the middle, where what was left of the slide was carried along by the screen alone)
  const bad = [], goes = (chart, far, deg, v, [dx, dy, grows, a], rests) => {
    const S = patternUnder('oo', { chart, size: PHONE }), c = [221.5, 385.5], u = [Math.cos(deg), Math.sin(deg)], tell = (type, id, at) => S.say(type, id, at), s = (1 + grows) * Math.sin(a), k = (1 + grows) * Math.cos(a); S.frames(3);
    let P = c.map((q, i) => q + (far * S.disc.Rpx() - 9 * v) * u[i]); tell('pointerdown', 1, P); S.frames(); for (let i = 0; i < 9; i++) { P = P.map((q, j) => q + v * u[j]); tell('pointermove', 1, P); S.frames(); }
    if (rests) S.frames(30); let Q = [P[0] - 110 * u[0] + 60 * u[1], P[1] - 110 * u[1] - 60 * u[0]]; tell('pointerdown', 2, Q); S.frames();
    for (let i = 0; i < 12; i++) { const m = P.map((q, j) => (q + Q[j]) / 2), go = ([x, y]) => [m[0] + k * (x - m[0]) - s * (y - m[1]) + dx, m[1] + s * (x - m[0]) + k * (y - m[1]) + dy]; [P, Q] = [go(P), go(Q)]; tell('pointermove', 1, P); tell('pointermove', 2, Q); S.frames(); }
    S.frames(40); return S.gone();
  };
  for (const chart of ['disc', 'klein']) for (const far of [0.85, 0.92]) for (const deg of [0.35, 4.36]) for (const v of [12, 18]) for (const two of [[0, 0, 0, 0.06], [0, 0, 0, -0.06], [0, 0, 0.04, 0], [0, 0, -0.04, 0], [4, 4, 0, 0], [-4, -4, 0, 0], [3, -3, 0.03, 0.05], [-3, 3, -0.03, -0.05]]) {
    const apart = Math.acosh(Math.max(1, mul(goes(chart, far, deg, v, two, false), inv(goes(chart, far, deg, v, two, true)))[8]));
    if (!(apart < 0.5)) bad.push(`oo on ${chart}, to ${far} of its radius, ${v} px a picture, the two by ${two}: ${apart.toFixed(2)} units aside`);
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
