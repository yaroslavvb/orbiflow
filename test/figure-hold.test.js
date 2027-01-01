// figure-hold.test.js — a hand that brings a figure in space nearer, or turns it in its picture, has hold of the place that is under it (src/figure-hold.js): on the Surface (gl3.js) and on the patch of Zip it up (vendor/zipper/render3d-motion.js),
// under every hand that they have on the page. Where a place stands is looked up here by another way than theirs. (Until Thu 31 Dec 2026 two taps alone held one: two-taps-figure.test.js)
import test from 'node:test';
import assert from 'node:assert/strict';

import { NOT_ASIDE, asZoomed, asideAt, createFigureHold, createPair, heldAt, offMiddle, placeOfPinch, takesHold } from '../src/figure-hold.js';
import { EYE0 } from '../src/gl3.js';
import { makeModel } from '../src/model.js';
import { fullAddress, lookOf, patchToken } from '../src/page-address.js';
import { cameraBetween } from '../src/vendor/zipper/render3d-shutter.js';
import { viewOf as viewAt } from '../src/turn.js';
import { ALONG, NEARER, TURNED, apart, fingers, patch, placesOn, rests, surface, two } from './_held-figure.js';
import { turned } from './_figure-hand.js';
import { openSheet } from './_open-hand-helpers.js';
import { clock as sheetClock } from './_pattern-hand.js';
import { rng } from './support.js';

const far = (v) => Math.hypot(...v), plus = (a, b) => a.map((v, i) => v + b[i]);
/** A closed figure of each kind: a ball with cone points, mirrors, funnels, handles, crosscaps, cusps, a pillow, a plate. */
const FIGURES = ['332', '*532', '2222', 'ooo', '3*3', '22x', 'xx', '23i', 'ff', '3333', '*642', '22*'], PANES = { 'an iPad': [1376, 894], 'a laptop': [1728, 960], 'a phone': [443, 771] };
const withA = (make, args, act) => { const F = make(...args); try { return act(F); } finally { F.end(); } };
/** On the patch a twist is taken out again, and a mouse's wheel turns it: turning.js. */
const onPatch = (hands) => Object.entries(hands).filter(([name]) => !/^(?:a twist of|a flick of a twist|Safari's twist|a mouse's wheel)/.test(name));

// ---- the law
/** A place of a figure as an eye sees it: some way right and up of the middle, and near to the eye or far from it. */
const some = (r) => ({ right: 1.6 * r() - 0.8, up: 1.6 * r() - 0.8, near: 2 * r() - 1 }), EYE = { far: 8.2, wide: 4.2, high: 4.2 }, seen = (p) => offMiddle({ ...p, ...EYE });

test('a place that a hand holds stays where it is to the last digit, however near the figure comes, however its picture is turned meanwhile, and wherever the hand goes', () => {
  const r = rng(11);
  for (let k = 0; k < 400; k++) {
    const p = some(r), z0 = 0.5 + r(), aside = k % 3 ? NOT_ASIDE : { stood: z0 / (1.2 + r()), lean: [r() - 0.5, r() - 0.5], carried: [r() - 0.5, r() - 0.5] }, hold = takesHold(aside, z0, seen(p)), at = plus(asideAt(aside, z0), seen(p)(z0));
    assert.ok(far(plus(asideAt(heldAt(hold, z0, seen(p)), z0), asideAt(aside, z0).map((v) => -v))) < 1e-12, 'nothing moves as it is taken');
    for (let i = 0; i < 6; i++) {
      const a = 3 * r(), z = z0 * (1 + 2 * r()), went = [r() - 0.5, r() - 0.5], now = seen({ ...p, right: p.right * Math.cos(a) - p.up * Math.sin(a), up: p.right * Math.sin(a) + p.up * Math.cos(a) });
      const is = plus(asideAt(heldAt(hold, z, now, went), z), now(z)); assert.ok(far(plus(is, plus(at, went).map((v) => -v))) < 1e-12, `${is} for ${plus(at, went)}`);
    }
  }
});

test('made smaller again the figure is where it stood: by the same place without a slip, and by another one that place gives way, at first hardly at all, evenly, and there is no leap', () => {
  const r = rng(5), slips = { 0.25: [], 0.5: [], 0.75: [] };
  for (let k = 0; k < 300; k++) {
    const stood = 0.5 + r(), top = stood * (1.4 + 1.2 * r()), A = seen(some(r)), B = seen(some(r)), aside = heldAt(takesHold(NOT_ASIDE, stood, A), top, A);
    for (const off of [A, B]) {
      const hold = takesHold(aside, top, off), at = plus(aside.lean, off(top)); let was = 0, most = 0; const gone = off(top).map((v, i) => aside.lean[i] + v - off(stood)[i]);
      for (let i = 1; i <= 100; i++) { const z = top + ((stood - top) * i) / 100, slip = far(plus(plus(asideAt(heldAt(hold, z, off), z), off(z)), at.map((v) => -v))); most = Math.max(most, slip - was); was = slip; if (off === B && i % 25 === 0 && i < 100) slips[i / 100].push(slip / far(gone)); }
      if (off === A) assert.ok(was < 1e-12, `the place that was held on the way in slips by ${was}`); else assert.ok(most < 0.0201 * far(gone) + 1e-12, `${most} at once, of ${far(gone)}`);
      for (const z of [stood, 0.9 * stood, 0.5]) if (z <= stood) assert.deepEqual(asideAt(heldAt(hold, z, off), z).map((v) => v + 0), [0, 0]);
    }
  }
  // (a twentieth over the first quarter of the way back, three quarters over the first three)
  for (const [part, much] of [[0.25, 0.0508], [0.5, 0.3125], [0.75, 0.7383]]) assert.ok(slips[part].length === 300 && slips[part].every((v) => Math.abs(v - much) < 1e-4), `${part} of the way back: ${slips[part].slice(0, 3)}`);
});

test('what two fingers have carried it along by goes with the way back as far as that has room, and no figure flies; the rest stays, and is gone where it is half as large', () => {
  const p = seen({ right: 0.7, up: 0, near: 0.4 }), quarter = seen({ right: 0, up: 0.7, near: 0.4 });
  // (a quarter of a turn at the size that it stood in: there is no way back for it by the zoom)
  const turnedThere = heldAt(takesHold(NOT_ASIDE, 1, p), 1, quarter); assert.deepEqual(turnedThere.lean.map((v) => v + 0), [0, 0]); assert.ok(far(turnedThere.carried) > 0.4);
  for (const [z, part] of [[1, 1], [2, 1], [0.75, 0.5], [0.5, 0], [0.45, 0]]) assert.ok(Math.abs(far(asideAt(turnedThere, z)) - part * far(turnedThere.carried)) < 1e-12, `at ${z}`);
  assert.equal(asZoomed(turnedThere, 1, 2), turnedThere, 'a key makes it larger where it stands');
  // (and with a pinch to twice as large there is)
  const both = heldAt(takesHold(NOT_ASIDE, 1, p), 2, quarter); assert.ok(far(both.carried) < 1e-12 && far(asZoomed(both, 2, 1).lean) === 0, 'it comes home whole');
  // (a hair of a pinch, and the two fingers slide by a radius)
  const slid = heldAt(takesHold(NOT_ASIDE, 1, p), 1.03, p, [1, 0]); assert.ok(Math.abs(far(slid.carried) - 0.97) < 1e-9 && far(slid.lean) < 0.08, `${slid.lean}, ${slid.carried}`);
});

test('two fingers of which one rests have hold of what was between them as they came down, and so have two that slip a little; two that have slid farther hold what is between them now; and two that only slide hold nothing', () => {
  const was = { x: 100, y: 200, d: 80 }, at = (x, y, d, turn) => placeOfPinch(was, { x: 100 + x, y: 200 + y, d }, turn);
  assert.deepEqual(at(2, 0, 84), [100, 200]); assert.deepEqual(at(9, -12, 84), [100, 200]); assert.deepEqual(at(40, 0, 80, 1.1), [100, 200], 'one goes round the other'); assert.ok(Math.abs(apart(at(120, 50, 120), [220, 250]) - 20) < 1e-9);
  assert.equal(at(0, 0, 83), null, 'not parted as yet, nor turned'); assert.equal(at(0, 0, 80, 0.1), null); assert.equal(at(120, 50, 84), null, 'parted by a little as they slid'); assert.equal(at(-60, 90, 80, 0.2), null, 'and turned by a little');
  // (a browser tells of one and then of the other: the first of the two words finds them farther apart than they ever were)
  const tells = (steps, turns) => {
    let A = [60, 200], B = [140, 200]; const said = [], pair = createPair({ ...was, a: 0 }, { holds: (...at) => said.push(`holds ${at.map(Math.round)}`), comes: (...by) => said.push(`comes ${by.map(Math.round)}`), letsGo: () => said.push('lets go') });
    for (const [da, db] of steps) for (const [id, by] of [[1, da], [2, db]]) { if (!by || pair.goes()) continue; if (id === 1) A = plus(A, by); else B = plus(B, by); const [x, y] = [0, 1].map((i) => (A[i] + B[i]) / 2); pair.moves(id, { x, y, d: apart(A, B), a: Math.atan2(B[1] - A[1], B[0] - A[0]) }, { turns }); } return said.join('; ');
  }, times = (n, step) => Array(n).fill(step);
  assert.equal(tells(times(12, [[20, 0], [20, 0]])), 'holds 100,200; lets go', 'an even slide'); assert.equal(tells(times(12, [[0, 20], [0, 20]]), true), 'holds 100,200; lets go'); assert.equal(tells(times(2, [[5, 0], [5, 0]])), 'holds 100,200');
  assert.equal(tells([[[-3, 0], [3, 0]]]), 'holds 100,200; comes 0,0'); assert.equal(tells([[null, [6, 0]], [null, [6, 0]]]), 'holds 100,200; comes 6,0', 'one rests');
  // (a pinch at the end of a long slide: what is between them as they stop)
  assert.equal(tells([...times(15, [[20, 0], [20, 0]]), ...times(3, [[-3, 0], [3, 0]])]), 'holds 100,200; lets go; holds 400,200; comes 0,0'); assert.match(tells([...times(14, [[20, 0], [20, 0]]), ...times(3, [[-3, 0], [3, 0]])]), /^holds 100,200; lets go; holds 37\d,200; comes [3-9],0$/);
});

test('the hold itself: a wheel that goes on from one place looks for it once, and after a rest too; it goes no farther than the pane; and after a finger\'s two taps a cursor that has not moved is at no place', () => {
  let looked = 0, work = false, stands = { zoom: 1, aside: NOT_ASIDE, kind: '', by: [0] }; const p = { right: 0.5, up: 0.2, near: 0.3 }, H = createFigureHold({ placeOn: (x) => { looked++; return x > 700 ? null : p; }, off: seen, pane: () => [800, 600, 280], stands: () => stands, isAtWork: () => work });
  const nearer = (zoom, goesOn = true) => { stands = { ...stands, zoom }; work = goesOn; if (H.isOn()) H.keep((aside) => { stands = { ...stands, aside }; }); };
  for (let i = 1; i < 9; i++) { H.grip(300, 200); nearer(1 + i / 8, i < 8); } assert.ok(looked === 1 && !H.isOn() && far(stands.aside.lean) > 0.2); const there = asideAt(stands.aside, 2);
  H.grip(300, 200); assert.ok(looked === 1 && H.isOn()); nearer(2.6); nearer(2, false); assert.ok(far(plus(asideAt(stands.aside, 2), there.map((v) => -v))) < 1e-12, 'in and out again is the very view');
  stands = { ...stands, by: [1] }; H.grip(300, 200); assert.equal(looked, 2, 'something else has moved it'); H.grip(310, 200); assert.equal(looked, 3); H.grip(750, 200); assert.ok(looked === 4 && !H.isOn(), 'beside it there is nothing to hold'); H.grip(undefined, undefined); assert.equal(looked, 4);
  work = true; H.grip(750, 200); assert.equal(looked, 4, 'nor as it grows under a wheel that is under way'); H.drop(); H.grip(750, 200); assert.equal(looked, 5, 'but once another hand has had it'); work = false;
  // (made smaller than it stood it has taken the place from under the cursor: what is there now is held. And fingers that had come to rest have let go as they lift, though no picture comes any more)
  stands = { ...stands, zoom: 1, aside: NOT_ASIDE }; H.drop(); looked = 0; H.grip(300, 200); nearer(1.5); nearer(0.7, false); H.grip(300, 200); assert.ok(looked === 2 && H.isOn()); nearer(1.2); H.lifts(); assert.ok(H.isOn()); work = false; H.lifts(); assert.ok(!H.isOn()); H.grip(300, 200); assert.equal(looked, 2, 'and that is there yet'); stands = { ...stands, zoom: 2, aside: NOT_ASIDE };
  // (two fingers: it is looked for as they come down, and not in the first picture of their pinch; anew where something has moved it since)
  H.drop(); looked = 0; H.looks(400, 100); assert.ok(looked === 1 && !H.isOn()); assert.ok(H.take(400, 100) && looked === 1); H.drop(); H.looks(400, 100); stands = { ...stands, by: [2] }; assert.ok(H.take(400, 100) && looked === 3 && H.take(401, 100) && looked === 4); H.drop();
  // (fingers may go on beside the pane)
  H.take(300, 200); const at = asideAt(stands.aside, 2); H.goes(9000, -50); nearer(2); assert.ok(far(plus(asideAt(stands.aside, 2), plus(at, [500 / 280, -50 / 280]).map((v) => -v))) < 1e-9);
  H.take(300, 200, { always: true, tapped: true }); nearer(2.2, false); looked = 0; H.grip(500, 100); assert.ok(looked === 0 && !H.isOn()); H.points(); H.grip(500, 100); assert.ok(looked === 1 && H.isOn(), 'and once it has moved it is');
});

// ---- the figures
test('the place of the closed figure that is under a hand stays there in every picture, from 1 to 3 times and back, whichever hand brings it nearer; and there it stands where it stood', () => {
  const said = [], hidden = []; let n = 0;
  for (const [pane, size] of Object.entries(PANES)) for (const [f, sig] of FIGURES.entries()) for (const [h, [name, hand]] of Object.entries(NEARER).entries()) {
    // (each hand on each figure, in one of the panes)
    if ((f + h) % 3 !== Object.keys(PANES).indexOf(pane)) continue;
    const at = withA(surface, [sig, { size }], (F) => placesOn(F, 3).on)[(f + 2 * h) % 3];
    withA(surface, [sig, { size }], (F) => {
      const p = F.under(at), s = `${sig} on ${pane}, ${name} at ${at.map(Math.round)}`; let most = 0, top = 1, other = false; n++;
      const each = (where) => { top = Math.max(top, F.zoom()); if (where && F.zoom() >= 1) most = Math.max(most, apart(F.shows(p), where)); }; each.sets = () => { other ||= far(plus(F.under(at), p.map((v) => -v))) > 0.01; };
      hand(F, at, each);
      // (from nearer another part of it may have come before the place, and that is what a second stroke holds)
      if (other) { hidden.push(`${s}: ${most.toFixed(1)} px`); if (!(most < 60)) said.push(hidden.at(-1)); most = 0; }
      if (!(top > 2.7)) said.push(`${s}: ${top.toFixed(2)} times`); if (!(most < 0.2)) said.push(`${s}: ${most.toFixed(1)} px from the hand`);
      if (!(Math.abs(F.zoom() - 1) < 0.01 && far(F.aside()) < 1e-3 && apart(F.shows(p), at) < 1)) said.push(`${s}: at ${F.zoom().toFixed(3)} times it stands ${F.aside()} aside`);
    });
  }
  assert.ok(n === 96 && hidden.length <= 6, `${hidden.length} of ${n} had another part before them: ${hidden}`); assert.deepEqual(said.slice(0, 20), [], `${said.length} of ${n}`);
});

test('and as its picture is turned about a place, and where two fingers go along as they pinch it, or one of them rests: the place is between them at the end', () => {
  const said = []; let n = 0;
  for (const [f, sig] of FIGURES.entries()) for (const [h, [name, hand]] of Object.entries({ ...TURNED, ...ALONG }).entries()) {
    const [pane, size] = Object.entries(PANES)[(f + h) % 3], at = withA(surface, [sig, { size }], (F) => placesOn(F, 5).on)[1 + ((f + h) % 3)];
    withA(surface, [sig, { size }], (F) => {
      const p = F.under(at), q = F.S.camera().q.slice(); let most = 0; const to = hand(F, at, (where) => { if (where) most = Math.max(most, apart(F.shows(p), where)); }) || at, s = `${sig} on ${pane}, ${name} at ${at.map(Math.round)}`; n++;
      if (!(most < 0.1 && apart(F.shows(p), to) < 0.1)) said.push(`${s}: ${most.toFixed(1)} px from the hand, ${apart(F.shows(p), to).toFixed(1)} at the end`);
      if (/twist/.test(name) && !(turned(q, F.S.camera().q) > 40)) said.push(`${s}: turned by ${turned(q, F.S.camera().q)}`);
    });
  }
  assert.equal(n, 84); assert.deepEqual(said.slice(0, 20), [], `${said.length} of ${n}`);
});

test('and another drawing of a surface, which stands there in its place, is held as its own figure is', () => {
  for (const [sig, model] of [['ooo', 'pretzel'], ['x', 'boy'], ['o', 'clifford'], ['**', 'catenoid']]) for (const [name, hand] of [['two fingers', NEARER['two fingers']], ['a twist of two fingers', TURNED['a twist of two fingers']]]) {
    const at = withA(surface, [sig, { model }], (F) => placesOn(F, 5).on)[1];
    withA(surface, [sig, { model }], (F) => { const p = F.under(at); let most = 0, top = 1; hand(F, at, (where) => { top = Math.max(top, F.zoom()); if (where && F.zoom() >= 1) most = Math.max(most, apart(F.shows(p), where)); }); assert.ok(most < 0.2 && apart(F.shows(p), at) < 0.2 && (name !== 'two fingers' || top > 2.7), `${model}, ${name}: ${most.toFixed(1)} px, ${top.toFixed(2)} times`); });
  }
});

test('the patch of Zip it up has the same, under every hand that brings it nearer there', () => {
  const said = [];
  for (const [pane, size] of Object.entries(PANES)) for (const [name, hand] of [...onPatch(NEARER), ...onPatch(ALONG)]) for (const at of withA(patch, [{ size }], (F) => placesOn(F, 4).on)) withA(patch, [{ size }], (F) => {
    const p = F.under(at); let most = 0, top = 1; const to = hand(F, at, (where) => { top = Math.max(top, F.zoom()); if (where && F.zoom() >= 1) most = Math.max(most, apart(F.shows(p), where)); }), s = `${pane}, ${name} at ${at.map(Math.round)}`;
    if (!(top > 1.9)) said.push(`${s}: ${top.toFixed(2)} times`); if (!(most < 0.2 && apart(F.shows(p), to || at) < 0.2)) said.push(`${s}: ${most.toFixed(1)} px from the hand, ${apart(F.shows(p), to || at).toFixed(1)} at the end`);
    if (!to && !(Math.abs(F.zoom() - 1) < 0.01 && far(F.aside()) < 1e-3)) said.push(`${s}: at ${F.zoom().toFixed(3)} times it stands ${F.aside()} aside`);
    if (far(F.own())) said.push(`${s}: the figure is told of ${F.own()}`);
  });
  assert.deepEqual(said.slice(0, 20), [], `${said.length} of them`);
});

test('about its middle, as before: by the keys, from beside the round frame that it is fitted into, and made smaller than it stood; and two fingers that slide together, or lie still, move nothing', () => {
  const mid = [430, 350];
  for (const make of [(o) => surface('332', o), patch]) {
    const name = make === patch ? 'the patch' : 'the figure', keys = (F, key, n) => { for (let i = 0; i < n; i++) { if (F.S) F.S.zoomBy(key === '+' ? 1.2 : 1 / 1.2); else F.say('keydown', 0, mid, { key }); for (let k = 0; k < 20; k++) F.frame(); } };
    withA(make, [{}], (F) => { keys(F, '+', 4); assert.ok(F.zoom() > 1.9 && far(F.aside()) === 0, `${name}, +: ${F.zoom()}, ${F.aside()}`); keys(F, '-', 6); assert.ok(F.zoom() < 0.8 && far(F.aside()) === 0); });
    withA(make, [{}], (F) => { const at = [50, 70]; assert.equal(F.under(at), null); for (let i = 0; i < 20; i++) { F.say('wheel', 0, at, { deltaX: 0, deltaY: -3, deltaMode: 0, ctrlKey: true }); F.frame(); } rests(F); assert.ok(F.zoom() > 1.7 && far(F.aside()) === 0, `${name}, beside it: ${F.zoom()}, ${F.aside()}`); });
    withA(make, [{}], (F) => { const at = [mid[0] - 90, mid[1] + 20]; fingers(F, (k) => two(at, 120 * 0.55 ** k), 40, () => { if (F.zoom() < 0.995) assert.ok(far(F.aside()) < 0.01, `${name}, at ${F.zoom()} times: ${F.aside()}`); }); rests(F); assert.ok(F.zoom() < 0.6 && far(F.aside()) === 0, `${name}, smaller: ${F.zoom()}, ${F.aside()}`); });
    withA(make, [{}], (F) => { const at = [mid[0] - 60, mid[1]], e = 80; fingers(F, (k) => two([at[0] + 160 * k, at[1] - 60 * k], e + (Math.round(40 * k) % 2)), 40); rests(F); assert.ok(Math.abs(F.zoom() - 1) < 0.03 && far(F.aside()) < 0.02, `${name}, a slide of two: ${F.zoom()}, ${F.aside()}`); });
  }
});

test('two fingers that have slid a long way, and stop and pinch there, hold what is between them there', () => {
  for (const make of [(o) => surface('ooo', o), patch]) withA(make, [{ size: PANES['an iPad'] }], (F) => {
    const at = placesOn(F, 7).on[1], from = [at[0] + 320, at[1] + 60], p = F.under(at); fingers(F, (k) => { const s = Math.min(1, 1.5 * k), u = Math.max(0, 3 * k - 2); return two([from[0] + (at[0] - from[0]) * s, from[1] + (at[1] - from[1]) * s], 75 * 1.8 ** u); }, 45); stops(F);
    assert.ok(F.zoom() > 1.7 && apart(F.shows(p), at) < 20, `${make === patch ? 'the patch' : 'ooo'}: ${apart(F.shows(p), at).toFixed(1)} px from the hand at ${F.zoom().toFixed(2)} times`);
  });
});

test('two fingers that have slid over the edge of the pane, and pinch there, take hold without a leap', () => {
  // (the place that they took hold of beside the pane leapt to its edge, by 56 px in a picture)
  for (const make of [(o) => surface('ooo', o), patch]) withA(make, [{ size: PANES['a phone'] }], (F) => {
    for (let i = 0; i < 5; i++) { if (F.S) F.S.zoomBy(1.2); else F.say('keydown', 0, [250, 400], { key: '+' }); stops(F); }
    const from = [F.corner[0] + F.size[0] - 60, F.corner[1] + F.size[1] / 2]; let was = F.aside(), most = 0; const each = () => { const now = F.aside(); most = Math.max(most, F.unit * apart(now, was)); was = now; };
    fingers(F, (k) => two([from[0] + 120 * Math.min(1, 2 * k), from[1]], 50 * 1.6 ** Math.max(0, 2 * k - 1), Math.PI / 2), 30, each); rests(F, each); assert.ok(F.zoom() > 3 && far(F.aside()) > 0.1 && most < 20, `${make === patch ? 'the patch' : 'ooo'}: ${most.toFixed(1)} px in a picture`);
  });
});

/** Two fingers that slide by `far` px along the direction a, `d` px apart along b, in pictures of `step` px each: as a browser tells of them, one after the other. sways: and part by so much and turn by so many radians meanwhile, now this way and now that. */
const slides = (F, at, { far = 240, step, d, a, b = 0, sways = 0 }) => fingers(F, (k) => two([at[0] + far * k * Math.cos(a), at[1] + far * k * Math.sin(a)], (d / 2) * (1 + sways * Math.sin(3 * k)), b + sways * Math.sin(4 * k)), Math.round(far / step), () => {}, { rest: 2 });
test('two fingers that slide together take nothing along, however fast, and not by the little either that a hand parts them and turns them meanwhile; and a key after them is about the middle', () => {
  // (a browser tells of one finger and then of the other, and between the two of a slide of 6 px in a picture they stand farther apart by more than a pinch begins with: the figure went along with the whole of it, 240 px, till a second reader tried it)
  for (const make of [(o) => surface('ooo', o), patch]) for (const step of [3, 6, 16, 40]) for (const d of [110, 220]) for (const a of [0, 0.8, Math.PI / 2]) for (const sways of step === 16 ? [0, 0.05] : [0]) withA(make, [{ size: PANES['an iPad'] }], (F) => {
    const s = `${make === patch ? 'the patch' : 'ooo'}, ${step} px in a picture, ${d} px apart, along ${a}, swaying by ${sways}`; slides(F, [500, 420], { step, d, a, sways }); rests(F); F.wait(400);
    assert.ok(far(F.aside()) * F.unit < (sways ? 14 : 0.01) && Math.abs(F.zoom() - 1) < (sways || 1e-4), `${s}: ${far(F.aside()) * F.unit} px, ${F.zoom()} times`); if (sways) return;
    for (let i = 0; i < 2; i++) { if (F.S) F.S.zoomBy(1.2); else F.say('keydown', 0, [500, 420], { key: '+' }); rests(F); } assert.ok(F.zoom() > 1.4 && far(F.aside()) === 0, `${s}, and then a key: ${F.aside()} at ${F.zoom()} times`);
  });
  // (and where a hand has brought it nearer and taken it along they leave it so: the patch zooms at each word that a browser tells, out and in again)
  for (const make of [(o) => surface('ooo', o), patch]) withA(make, [{ size: PANES['an iPad'] }], (F) => {
    const at = placesOn(F, 7).on[3]; fingers(F, (k) => two([at[0] + 90 * k, at[1]], 70 * 1.5 ** k), 24); stops(F); const was = F.aside(), z = F.zoom(); for (let i = 0; i < 3; i++) { slides(F, [500, 420], { step: 14, d: 120, a: 0.4 }); stops(F); }
    assert.ok(far(was) > 0.1 && far(plus(F.aside(), was.map((v) => -v))) * F.unit < 0.3 && Math.abs(F.zoom() - z) < 1e-3, `${make === patch ? 'the patch' : 'ooo'}: ${was} to ${F.aside()} at ${F.zoom()} times`);
  });
  // (and after two that have been in and out again)
  for (const make of [(o) => surface('ooo', o), patch]) withA(make, [{}], (F) => { const at = placesOn(F, 5).on[1]; NEARER['two fingers'](F, at, () => {}); for (let i = 0; i < 2; i++) { if (F.S) F.S.zoomBy(1.2); else F.say('keydown', 0, at, { key: '+' }); rests(F); } assert.ok(F.zoom() > 1.3 && far(F.aside()) < 1e-3, `${F.aside()} at ${F.zoom()} times`); });
});

test('the key + after a pinch goes on about the place that was held, as after two taps, and does not take the way of the hand itself again', () => {
  // (a pinch to 1.15 times that had gone along by 60 px, and four presses: the figure stood 760 px aside for 210, and nearly out of the pane)
  for (const make of [(o) => surface('ooo', o), patch]) for (const [go, turn] of [[[60, 0], 0], [[-40, 50], 0], [[0, 0], 0.44]]) { if (make === patch && turn) continue;
    const [alone, gone] = [[[0, 0], 0], [go, turn]].map(([[x, y], a]) => withA(make, [{ size: PANES['an iPad'] }], (F) => {
      const at = placesOn(F, 7).on[1]; fingers(F, (k) => two([at[0] + x * k, at[1] + y * k], 80 * 1.15 ** k, a * k), 24); stops(F); const is = [F.aside().map((v) => v * F.unit)]; for (let i = 0; i < 4; i++) { if (F.S) F.S.zoomBy(1.2); else F.say('keydown', 0, at, { key: '+' }); stops(F); } assert.ok(F.zoom() > 2.3); return [...is, F.aside().map((v) => v * F.unit)];
    })), less = (a, b) => plus(a, b.map((v) => -v)), more = far(less(less(gone[1], alone[1]), less(gone[0], alone[0])));
    assert.ok(turn ? far(gone[1]) < far(alone[1]) + far(gone[0]) : more < 4, `${make === patch ? 'the patch' : 'ooo'}, along by ${go}, turned by ${turn}: ${gone[1].map(Math.round)} px aside for ${alone[1].map(Math.round)}, and ${gone[0].map(Math.round)} for ${alone[0].map(Math.round)} before the key`);
  }
});

test('a flick whose fingers lift one after the other: the last one is down for a moment longer, and goes on, and what the two had between them is held through the run all the same', () => {
  // (the hold went with the first px of the last finger: a twist ran on about the figure's middle, 270 px from the hand, and one that pinched as well threw the figure 1,000 px away)
  const FLICKS = { 'a pinch': (at, k) => two(at, 60 * 1.5 ** k), 'a twist': (at, k) => two(at, 80, 0.8 * k), 'both': (at, k) => two(at, 60 * 1.45 ** k, 0.7 * k) };
  for (const [sig, pane] of [['ooo', 'an iPad'], ['532', 'a phone']]) for (const [name, put] of Object.entries(FLICKS)) for (const late of [1, 2, 3]) withA(surface, [sig, { size: PANES[pane] }], (F) => {
    const at = placesOn(F, 5).on[1], p = F.under(at), q = F.S.camera().q; let was = F.aside(), wentBy = 0, most = 0, brakes = 0; const next = () => { F.frame(); const now = F.aside(), by = F.unit * apart(now, was); brakes = Math.max(brakes, wentBy - by); most = Math.max(most, by); wentBy = by; was = now; };
    put(at, 0).forEach((xy, i) => F.say('pointerdown', i + 1, xy)); next(); for (let i = 1; i <= 9; i++) { put(at, i / 9).forEach((xy, n) => F.say('pointermove', n + 1, xy)); next(); }
    F.wait(3); F.say('pointerup', 2, put(at, 1)[1]); for (let i = 1; i <= late; i++) { F.say('pointermove', 1, put(at, 1 + (0.6 * i) / 9)[0]); next(); } F.wait(2); F.say('pointerup', 1, put(at, 1 + (0.6 * late) / 9)[0]); const z = F.zoom(); let n = 0; while (F.moves() && n++ < 240) next();
    const s = `${sig}, ${name}, the last one ${late} pictures later`; assert.ok(name === 'a twist' ? turned(q, F.S.camera().q) > 60 : F.zoom() > 1.4 * z, `${s}: it runs on`);
    assert.ok(apart(F.shows(p), at) < 0.5 && brakes < 0.35 * most, `${s}: ${apart(F.shows(p), at).toFixed(1)} px from the hand, and slower by ${brakes.toFixed(1)} px from one picture to the next, of ${most.toFixed(1)}`);
  });
});

test('and so has the patch, which the last finger turns by its few px and does not throw', () => {
  // (two pictures of its way threw the patch round by 60 degrees, before the holds too)
  for (const late of [0, 1, 2, 3]) withA(patch, [{ size: PANES['an iPad'] }], (F) => {
    const at = placesOn(F, 5).on[1], p = F.under(at), put = (k) => two(at, 70 * 1.6 ** k), { q } = F.R.getView(); put(0).forEach((xy, i) => F.say('pointerdown', i + 1, xy)); F.frame(); for (let i = 1; i <= 9; i++) { put(i / 9).forEach((xy, n) => F.say('pointermove', n + 1, xy)); F.frame(); }
    F.wait(3); F.say('pointerup', 2, put(1)[1]); for (let i = 1; i <= late; i++) { F.say('pointermove', 1, put(1 + (0.7 * i) / 9)[0]); F.frame(); } F.wait(2); F.say('pointerup', 1, put(1 + (0.7 * late) / 9)[0]); for (let i = 0; i < 90; i++) F.frame();
    const by = turned(q, F.R.getView().q); assert.ok(F.zoom() > 1.7 && by < 8 && (late < 2 || by > 2) && apart(F.shows(p), at) < 0.5, `the last one ${late} pictures later: turned by ${by.toFixed(1)} degrees, ${apart(F.shows(p), at).toFixed(1)} px from the hand at ${F.zoom().toFixed(2)} times`);
  });
});

test('while a finger, or a button, turns the figure a wheel, a trackpad and Safari\'s pinch bring it nearer about its middle, as before; but beside a finger Safari\'s word is of that one and of another that rests on a key, and nothing comes of it', () => {
  // (held at the cursor it swung about that as it was turned, and stood 225 to 477 px aside for good.  Until later on Thu 31 Dec 2026 the figure was larger by as much as the two went apart)
  const asks = { 'a wheel': (F, P, i) => { if (i % 5 === 0) F.say('wheel', 0, P, { deltaX: 0, deltaY: -120, deltaMode: 0, wheelDeltaY: 120 }); }, 'a trackpad': (F, P) => F.say('wheel', 0, P, { deltaX: 0, deltaY: -3, deltaMode: 0, ctrlKey: true }), 'Cmd and a wheel': (F, P) => F.say('wheel', 0, P, { deltaX: 0, deltaY: -12, deltaMode: 0, metaKey: true }), 'Safari': (F, P, i) => { if (!i) F.say('gesturestart', 0, P, { scale: 1, rotation: 0 }); F.say('gesturechange', 0, P, { scale: 1.02 + i / 20, rotation: 0 }); } };
  for (const make of [(o) => surface('ooo', o), patch]) for (const pointerType of ['mouse', 'touch']) for (const [name, ask] of Object.entries(asks)) withA(make, [{}], (F) => {
    const P = placesOn(F, 5).on[1].slice(); F.say('pointerdown', 1, P, { pointerType }); for (let i = 0; i < 26; i++) { P[0] += 5; F.say('pointermove', 1, P, { pointerType }); if (i > 5) ask(F, P, i - 6); F.frame(); } F.wait(300); F.say('pointerup', 1, P, { pointerType }); stops(F);
    const s = `${make === patch ? 'the patch' : 'ooo'}, ${pointerType}, ${name}`, isGlass = pointerType === 'touch' && name === 'Safari'; assert.ok((make === patch && name === 'a wheel') || (isGlass ? F.zoom() === 1 : F.zoom() > 1.3), `${s}: ${F.zoom()} times`); assert.equal(far(F.aside()), 0, `${s}: ${F.aside().map((v) => v * F.unit)} px`);
  });
});

test('from another place the way back is home all the same, without a leap: by a pinch, a wheel, a cursor that goes on as its wheel turns, and by the keys', () => {
  const back = {
    'a pinch': (F, B, each) => { fingers(F, (k) => two(B, 150 * 3.4 ** -k), 60, each); rests(F, each); },
    'a wheel': (F, B, each) => { for (let i = 0; i < 60; i++) { F.say('wheel', 0, B, { deltaX: 0, deltaY: 2, deltaMode: 0, ctrlKey: true }); F.frame(); each(); } rests(F, each); },
    'a cursor that goes on': (F, B, each) => { for (let i = 0; i < 60; i++) { F.say('wheel', 0, [B[0] - 3 * i, B[1] + i], { deltaX: 0, deltaY: 2, deltaMode: 0, ctrlKey: true }); F.frame(); each(); } rests(F, each); },
    'the keys': (F, B, each) => { for (let i = 0; i < 8; i++) { if (F.S) F.S.zoomBy(1 / 1.2); else F.say('keydown', 0, B, { key: '-' }); for (let k = 0; k < 18; k++) { F.frame(); each(); } } },
  };
  for (const make of [(o) => surface('ooo', o), patch]) for (const [name, hand] of Object.entries(back)) withA(make, [{}], (F) => {
    const { on } = placesOn(F, 5), A = on[0], B = on[4]; fingers(F, (k) => two(A, 50 * 3 ** k), 40); rests(F); F.wait(400); const s = `${make === patch ? 'the patch' : 'ooo'}, ${name}`; assert.ok(F.zoom() > 2.8 && far(F.aside()) > 0.3, `${s}: ${F.zoom()} times, ${F.aside()}`);
    let was = [F.zoom(), F.aside()], most = 0; hand(F, B, () => { const now = [F.zoom(), F.aside()]; most = Math.max(most, far(plus(now[1], was[1].map((v) => -v))) / Math.max(0.004, Math.abs(Math.log(now[0] / was[0])))); was = now; });
    // (its middle goes home by no more than some radii for a step that would make it e times as small)
    assert.ok(F.zoom() < 1 && far(F.aside()) === 0 && most < 6, `${s}: at ${F.zoom().toFixed(3)} times ${F.aside()} aside; ${most.toFixed(1)} radii at once`);
  });
});

test('nothing leaps as a place is taken hold of, nor as the hand lets go: the figure\'s middle sets out and comes to rest softly', () => {
  // (a mouse's wheel comes by notches, and so does its zoom; and a finger beside a pencil goes at once, as that does)
  for (const [name, hand] of [...Object.entries(NEARER), ...Object.entries(TURNED)].filter(([name]) => !/pencil|strokes|mouse/.test(name))) withA(surface, ['ooo'], (F) => {
    const at = placesOn(F, 5).on[0], steps = []; let was = F.aside(); hand(F, at, () => { const now = F.aside(); steps.push(F.unit * far(plus(now, was.map((v) => -v)))); was = now; });
    const most = Math.max(...steps), turns = Math.max(...steps.map((v, i) => Math.abs(v - (steps[i - 1] ?? 0)))), begins = steps.findIndex((v) => v > 0.01);
    assert.ok(most > 2 && turns < 0.45 * most + 0.5 && steps[begins] < 0.3 * most + 0.5 && steps.at(-1) < 0.06 * most + 0.2, `${name}: ${most.toFixed(1)} px in a picture at the most, first ${steps[begins].toFixed(1)}, last ${steps.at(-1).toFixed(2)}, and another by ${turns.toFixed(1)} from one to the next`);
  });
});

test('a finger that turns the figure lets go of the place, and so do Alt, a third finger and another surface; the rest of a pinch goes on with it', () => {
  const pinched = (F, act) => { const at = placesOn(F, 5).on[1]; fingers(F, (k) => two(at, 50 * 2 ** k), 24, () => {}, { rest: 4, lift: false }); return act(at, two(at, 100)); };
  // (one lifts, the other turns it on: it turns about its middle, and stands there)
  withA(surface, ['ooo'], (F) => pinched(F, (at, [, b]) => { F.say('pointerup', 1, two(at, 100)[0]); for (let i = 0; i < 30; i++) F.frame(); const before = F.aside(), q = F.S.camera().q; for (let i = 1; i < 12; i++) { F.say('pointermove', 2, [b[0] + 8 * i, b[1]]); F.frame(); } for (let i = 0; i < 30; i++) F.frame(); assert.ok(turned(q, F.S.camera().q) > 20 && apart(before, F.aside()) < 1e-12, `it turns by ${turned(q, F.S.camera().q)}, and goes ${apart(before, F.aside())}`); F.say('pointerup', 2, [b[0] + 88, b[1]]); }));
  withA(patch, [{}], (F) => pinched(F, (at, [, b]) => { F.say('pointerup', 1, two(at, 100)[0]); rests(F); const before = F.aside(), { q } = F.R.getView(); for (let i = 1; i < 12; i++) { F.say('pointermove', 2, [b[0] + 8 * i, b[1]]); F.frame(); } assert.ok(turned(q, F.R.getView().q) > 20 && apart(before, F.aside()) < 1e-12); F.say('pointerup', 2, [b[0] + 88, b[1]]); }));
  // (a third finger takes the whole of it along, px for px, and what the two had still to go of their pinch it goes)
  withA(surface, ['ooo'], (F) => pinched(F, (at, [a, b]) => {
    const p = F.under(at), c = [at[0], at[1] + 90]; F.say('pointerdown', 3, c); for (let i = 1; i <= 15; i++) { F.say('pointermove', 1, [a[0] + 4 * i, a[1]]); F.say('pointermove', 2, [b[0] + 4 * i, b[1]]); F.say('pointermove', 3, [c[0] + 4 * i, c[1]]); F.frame(); } for (let i = 0; i < 40; i++) F.frame();
    assert.ok(Math.abs(F.own()[0] * F.unit - 60) < 0.1 && Math.abs(F.zoom() - 2) < 0.05 && apart(F.shows(p), [at[0] + 60, at[1]]) < 0.5, `three fingers: ${F.own().map((v) => v * F.unit)}, ${F.zoom()} times, the place at ${F.shows(p)} for ${[at[0] + 60, at[1]]}`);
  }));
  withA(surface, ['ooo'], (F) => { const at = placesOn(F, 5).on[1]; NEARER['a flick of a pinch'](F, at, () => {}); fingers(F, (k) => two(at, 50 * 2 ** k), 24); rests(F); const put = F.aside(), alt = { pointerType: 'mouse', altKey: true }; F.say('pointerdown', 1, at, alt); for (let i = 1; i < 9; i++) { F.say('pointermove', 1, [at[0] + 5 * i, at[1]], alt); F.frame(); } rests(F); F.say('pointerup', 1, [at[0] + 40, at[1]], alt); rests(F); assert.ok(Math.abs(F.own()[0] * F.unit - 40) < 1e-6 && apart(put, F.aside()) < 1e-12, `Alt and a drag: ${F.own()[0] * F.unit} px`); });
  for (const name of ['two fingers', 'a twist of two fingers']) withA(surface, ['ooo'], (F) => { const at = placesOn(F, 5).on[1]; if (name === 'two fingers') fingers(F, (k) => two(at, 50 * 2 ** k), 24); else TURNED[name](F, at, () => {}); rests(F); assert.ok(far(F.aside()) > 0.1); F.S.another(); F.frame(); assert.deepEqual([F.S.view.x, F.S.view.y, F.S.aside()], [0, 0, null], `another surface after ${name}`); });
});

/** Two taps of a finger, or of a mouse's button; two fingers that make it `by` times as large there; two on a trackpad, whose cursor has come there. Each until nothing moves. */
const stops = (F) => { rests(F); F.wait(400); };
const taps = (F, at, kind = 'touch') => { for (const gap of [110, 0]) { F.say('pointerdown', 1, at, { pointerType: kind }); F.wait(45); F.say('pointerup', 1, at, { pointerType: kind }); F.wait(gap); } F.frame(); stops(F); };
const pinches = (F, at, by, turn = 0) => { fingers(F, (k) => two(at, 80 * by ** k, turn * k), 16, () => {}, { rest: 20 }); stops(F); };
const pads = (F, at, by) => { F.say('pointermove', 9, at, { pointerType: 'mouse' }); for (let i = 0; i < 14; i++) { F.say('wheel', 0, at, { deltaX: 0, deltaY: -Math.log(by) / 14 / 0.012, deltaMode: 0, ctrlKey: true }); F.frame(); } stops(F); };

test('one hand after another: each has hold of what is under it as it comes, whatever the one before it had hold of', () => {
  // (as this was built a walk of hands by lot found two that had not: two fingers on the patch after a finger's two taps, and whoever came where the figure had been made smaller, under whose hand the place from before came back)
  const first = {
    "a finger's two taps elsewhere": (F, at, other) => taps(F, other), 'a trackpad that made it smaller there': (F, at) => pads(F, at, 0.7), 'two fingers that made it smaller there, and rested': (F, at) => pinches(F, at, 0.7),
    'two fingers that brought it nearer elsewhere, and a trackpad that let it go back there': (F, at, other) => { pinches(F, other, 2); pads(F, at, 0.75); }, 'the same, by two fingers': (F, at, other) => { pinches(F, other, 2); pinches(F, at, 0.75); },
  };
  for (const make of [(o) => surface('ooo', o), patch]) for (const [name, before] of Object.entries(first)) for (const [then, hand] of Object.entries({ 'two fingers': pinches, 'a trackpad': pads })) withA(make, [{}], (F) => {
    const { on } = placesOn(F, 7), at = on[3]; before(F, at, on[5]); const p = F.under(at), z = F.zoom(); assert.ok(p, name); hand(F, at, 1.6);
    assert.ok(F.zoom() > 1.4 * z && apart(F.shows(p), at) < 0.5, `${make === patch ? 'the patch' : 'ooo'}, ${name}, then ${then}: ${apart(F.shows(p), at).toFixed(1)} px, from ${z.toFixed(2)} to ${F.zoom().toFixed(2)} times`);
  });
});

test('and a walk of hands by lot: each that brings it nearer, or turns its picture, holds its place; one finger takes it no farther aside; and it finds home', () => {
  const said = [], r = rng(31); let held = 0;
  for (let w = 0; w < 14; w++) withA(w % 3 ? (o) => surface(FIGURES[(5 * w) % FIGURES.length], o) : patch, [{ size: Object.values(PANES)[w % 3] }], (F) => {
    let story = '', at = null;
    for (let n = 0; n < 8; n++) {
      // (two of three come where the last one was)
      const { on } = placesOn(F); if (!on.length) break; if (!at || r() < 0.33 || !F.under(at)) at = on[Math.floor(on.length * r())];
      const lot = Math.floor(8 * r()), k = lot === 6 && !F.S ? 7 : lot, by = 1.2 + 0.5 * r(), p = F.under(at), z = F.zoom(), was = F.aside();
      if (k < 2) pinches(F, at, by); else if (k === 2) pinches(F, at, 1 / by); else if (k === 3) pads(F, at, by); else if (k === 4) pads(F, at, 1 / by); else if (k === 5) taps(F, at, n % 2 ? 'mouse' : 'touch'); else if (k === 6) pinches(F, at, 1, 0.9);
      else { F.say('pointerdown', 1, at); for (let i = 1; i < 10; i++) { F.say('pointermove', 1, [at[0] + 8 * i, at[1] + 3 * i]); F.frame(); } F.wait(80); F.say('pointerup', 1, [at[0] + 72, at[1] + 27]); stops(F); if (apart(was, F.aside()) > 1e-9) said.push(`${story}, a turn: ${was} to ${F.aside()}`); }
      story += ` ${['in', 'in', 'out', 'pad in', 'pad out', 'taps', 'twist', 'turn'][k]} ${F.zoom().toFixed(2)}`;
      if (F.zoom() > 1.001 * z || k === 6) { held++; if (!(apart(F.shows(p), at) < 0.5)) said.push(`${w}:${story}: ${apart(F.shows(p), at).toFixed(1)} px`); }
    }
    if (F.S) F.S.resetView(); else F.say('keydown', 0, [0, 0], { key: '0' }); F.frame(); stops(F); if (F.zoom() !== 1 || far(F.aside())) said.push(`${w}:${story}: not home, ${F.zoom()} times, ${F.aside()}`);
  });
  assert.ok(held > 30, `${held} held`); assert.deepEqual(said.slice(0, 12), []);
});

test('while the eye goes home by itself, round to the side that another print has its ink on, a wheel brings the figure nearer about its middle, as before; and has hold of a place once it is there', () => {
  withA(surface, ['ooo'], (F) => {
    const at = placesOn(F, 5).on[1], wheel = () => { F.say('wheel', 0, at, { deltaX: 0, deltaY: -1, deltaMode: 0, ctrlKey: true }); F.frame(); }; F.S.homeAt({ az: -2.4, el: -0.4 }, true); for (let i = 0; i < 6; i++) F.frame();
    for (let i = 0; i < 30; i++) { wheel(); assert.equal(far(F.aside()), 0); } for (let i = 0; i < 30; i++) wheel(); const p = F.under(at), z = F.zoom(); for (let i = 0; i < 25; i++) wheel(); rests(F);
    assert.ok(turned(F.S.camera().q, viewAt(-2.4, -0.4)) < 0.2 && F.zoom() > 1.2 * z && far(F.aside()) > 0.05 && apart(F.shows(p), at) < 0.5, `${F.S.view.az}, ${z.toFixed(2)} to ${F.zoom().toFixed(2)} times, ${apart(F.shows(p), at).toFixed(2)} px`);
  });
});

test('a figure that is framed anew under a hand, for a step of Zip it up, or for another drawing that has been made meanwhile, keeps the place there, and finds home all the same', () => {
  // (until the evening that this was built the frame was taken for a way that the hand had gone with it: Boy's surface, made as he pinched, stood 74 px aside for good)
  const framed = (atOnce) => (F) => { const { target: [x, y, z], radius } = F.S.camera(); F.S.frame([x + 0.25 * radius, y, z + 0.2 * radius], 1.3 * radius, atOnce); };
  const anew = { 'by and by': [surface, framed(false)], 'at once': [surface, framed(true)], 'another drawing': [surface, (F) => F.stands('pretzel', false), true], 'a step of Zip it up': [(sig, o) => patch(o), (F) => F.R.setFrame({ center: [0.2, 0.15, 0.1], radius: 1.7 })] };
  // (a place where the other drawing has something, too)
  const there = withA(surface, ['ooo', { model: 'pretzel' }], (F) => placesOn(F).on);
  for (const [name, [make, act, isOther]] of Object.entries(anew)) for (const hand of ['two fingers', 'two that turn it too', 'a trackpad']) withA(make, ['ooo', {}], (F) => {
    const at = isOther ? placesOn(F).on.filter((xy) => there.some((q) => apart(q, xy) < 1))[4] : placesOn(F, 5).on[1]; let n = 0, p = null, most = 0;
    // (of another drawing the place is that which is under the hand as it stands there: a picture or two later)
    const each = () => { n++; if (n === 8) { if (!isOther) p = F.under(at); act(F); } if (isOther && n === 11) p = F.under(at); if (p) most = Math.max(most, apart(F.shows(p), at)); };
    if (hand === 'a trackpad') for (let i = 0; i < 40; i++) { F.say('wheel', 0, at, { deltaX: 0, deltaY: -Math.log(2.2) / 40 / 0.012, deltaMode: 0, ctrlKey: true }); F.frame(); each(); } else fingers(F, (k) => two(at, 70 * 2.2 ** k, hand === 'two fingers' ? 0 : 0.8 * k), 40, each);
    stops(F); const s = `${name}, ${hand}`, turns = hand === 'two that turn it too' && F.S; assert.ok(p && F.zoom() > 1.9 && most < (turns && isOther ? 2 : 0.5), `${s}: ${most.toFixed(2)} px at ${F.zoom().toFixed(2)} times`);
    // (what a twist has carried it along by is gone at half the size, and nothing else is left)
    pads(F, at, turns ? 0.17 : 0.35); assert.ok(F.zoom() < 1 && far(F.aside()) * F.unit < 0.5, `${s}: made smaller, ${F.zoom().toFixed(2)} times, it stands ${(far(F.aside()) * F.unit).toFixed(1)} px aside`);
  });
});

test('a finger that turns the figure, and a second that comes to pinch it, or a trackpad that slides and pinches at once: the rest of the turn goes about its middle, as it began, what is under the hand by then stays there, and as small again it stands where it stood', () => {
  // (the place that was under the hand as it took hold was held through the rest of the turn, and took the figure aside for good: by 39 px after a slide on a trackpad, and by 118 after a swift one)
  const PINCHED = {
    'two fingers': (F, at) => {
      const P = [at[0] - 60 - 10 * 9, at[1]], b = [at[0] + 60, at[1]]; F.say('pointerdown', 1, P); F.frame(); for (let i = 0; i < 10; i++) { P[0] += 9; F.say('pointermove', 1, P); F.frame(); } F.say('pointerdown', 2, b); F.frame();
      return (way) => { b[0] += 4 * way; P[0] -= 4 * way; F.say('pointermove', 1, P); F.say('pointermove', 2, b); };
    },
    'a trackpad': (F, at) => {
      F.say('pointermove', 9, at, { pointerType: 'mouse' }); for (let i = 0; i < 14; i++) { F.say('wheel', 0, at, { deltaX: 20, deltaY: 6, deltaMode: 0 }); F.frame(); }
      return (way) => F.say('wheel', 0, at, { deltaX: 0, deltaY: (-way * Math.log(2.6)) / 24 / 0.012, deltaMode: 0, ctrlKey: true });
    },
  };
  // (a place well inside what is seen of it once the turn is through: the rim of a handle comes before what is seen beside it, from nearer)
  const isInside = (F, at) => { const p = F.under(at); return [[-20, 0], [20, 0], [0, -20], [0, 20]].every((by) => { const q = F.under(plus(at, by)); return q && far(plus(p, q.map((v) => -v))) < 0.2; }); };
  for (const sig of ['ooo', '2222']) for (const [name, turnedBy] of Object.entries(PINCHED)) {
    const pane = [sig, { size: PANES['an iPad'] }], at = withA(surface, pane, (F) => { turnedBy(F, [700, 480]); rests(F); return placesOn(F, 7).on.find((xy) => isInside(F, xy)); });
    withA(surface, pane, (F) => {
      // (it is held from the picture on in which the turn is through, some ten after the pinch began: one of those that were under the hand by then)
      const pinch = turnedBy(F, at), { q } = F.S.camera(), were = []; for (let i = 1; i <= 24; i++) { pinch(1); F.frame(); if (i > 6 && i < 16) were.push(F.under(at)); }
      for (let i = 0; i < 30; i++) F.frame(); const on = turned(q, F.S.camera().q), larger = F.zoom(), off = Math.min(...were.map((p) => (p ? apart(F.shows(p), at) : Infinity))); for (let i = 0; i < 24; i++) { pinch(-1); F.frame(); } for (let i = 0; i < 40; i++) F.frame();
      assert.ok(on > 5 && larger > 2.4 && off < 1.5 && Math.abs(F.zoom() - 1) < 0.02 && F.unit * far(F.aside()) < 2, `${sig}, ${name} at ${at}: turned on by ${on.toFixed(1)} degrees, ${larger.toFixed(2)} times, the place ${off.toFixed(2)} px from the hand, and at ${F.zoom().toFixed(2)} times ${(F.unit * far(F.aside())).toFixed(1)} px aside`);
    });
  }
});

/** What an address says of this view, and what a page opened from it takes for the eye. */
function throughAddress(stageView) {
  const m = makeModel('2222'), defaultTabOf = () => 'pattern', state = { m, viewOf: () => ({ orders: m.st.orders, pieces: [], cuts: [] }), L: null, fresh: { key: '', v: '', g: '' }, chartKind: 'plane', activeEuclidChart: 'plane', opensIn: () => 'plane', print: { kind: 'jets', theta: [] }, sel: [], mainTab: 'surface', defaultTabOf, decomposing: false, eye0: EYE0, patZoom: 1, viewOffset: [0, 0] };
  const words = fullAddress({ ...state, stageView }); return { words, eye: lookOf('#' + words, m, { prints: ['jets'], eye0: EYE0, flatChartOf: () => 'plane', defaultTabOf }).eye };
}

test('a link that is copied in the middle of a pinch opens the same view, wherever the fingers have taken it by then; and made smaller there the figure comes home', () => {
  for (const [sig, pictures] of [['ooo', 12], ['ooo', 40], ['332', 23]]) for (const [name, put] of Object.entries({ 'a pinch': (at, k) => two(at, 50 * 2.4 ** k), 'one that turns and goes along': (at, k) => two([at[0] + 70 * k, at[1] - 40 * k], 60 * 2 ** k, 0.9 * k), 'a twist': (at, k) => two(at, 80, 1.2 * k) })) withA(surface, [sig], (F) => {
    const at = placesOn(F, 5).on[1]; fingers(F, (k) => put(at, k), pictures, () => {}, { rest: 0, lift: false }); const places = placesOn(F, 6).on.map((xy) => [F.under(xy), xy]).filter(([p]) => p), { words, eye } = throughAddress(F.S.view);
    assert.match(words, /&put=/); assert.doesNotMatch(words, /hold|lean/);
    withA(surface, [sig], (G) => {
      G.S.view = eye; G.S.request(); G.frame(); G.frame(); const most = Math.max(...places.map(([p, xy]) => apart(G.shows(p), xy))); assert.ok(places.length > 3 && most < 0.9, `${sig}, ${name}, ${pictures} pictures in: ${most.toFixed(2)} px apart, by ${words}`);
      if (name === 'a pinch') { for (let i = 0; i < 12; i++) { G.S.zoomBy(1 / 1.12); for (let k = 0; k < 12; k++) G.frame(); } assert.ok(G.zoom() < 1 && far(G.aside()) === 0 && far(G.own()) < 2e-3, `${G.zoom()} times at ${G.own()}, ${G.aside()}`); }
    });
  });
  // (there and back, with a hair of it left, it says nothing: until this test a pinch in and out left "put=0_0_0_0_1")
  withA(surface, ['ooo'], (F) => { NEARER['two fingers'](F, placesOn(F, 5).on[1], () => {}); assert.doesNotMatch(throughAddress(F.S.view).words, /put=/); assert.doesNotMatch(throughAddress({ ...EYE0, x: 0, y: 0, lean: [2e-5, 1e-6, 1] }).words, /put=/); assert.equal(patchToken({ q: [0, 0, 0, 1], zoom: 1.4, lean: [2e-5, 0, 1] }).split('_').length, 5); });
  // (and the patch's own word)
  withA(patch, [{}], (F) => {
    const at = placesOn(F, 5).on[1]; fingers(F, (k) => two([at[0] + 40 * k, at[1]], 50 * 2.4 ** k), 22, () => {}, { rest: 0, lift: false }); const word = patchToken(F.R.getView()), p = F.under(at), is = F.shows(p); assert.equal(word.split('_').length, 8, word);
    const { patch: view } = lookOf(`#k=532&tab=surface&zip=0&patch=${word}`, makeModel('532'), { prints: ['jets'], eye0: EYE0, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' });
    withA(patch, [{ view }], (G) => assert.ok(apart(G.shows(p), is) < 0.9, `${apart(G.shows(p), is).toFixed(2)} px apart, by ${word}`));
  });
});

test('a figure that Unfold holds half open goes by its share, as two taps have it: shut again it stands as the closed one would, in sight; and as it opens under the hand nothing leaps', () => {
  for (const sig of ['3333', '532']) for (const t of [0.7, 0.35, 0.16]) for (const by of [[110, -90], [-60, 120]]) {
    const S = openSheet(sig, { t }), { stage } = S.parts, all = () => { S.wake(); S.frames(); stage.render(sheetClock.now, { draw: true, stepSec: 1 / 60 }); }; stage.veil(true); all(); all();
    const at = [640 + by[0], 460 + by[1]], unit = 0.47 * 800, name = `${sig}, ${t} open, by ${by}`, put = (k) => two(at, 50 * 2 ** k); put(0).forEach((p, i) => S.say('pointerdown', i + 1, p)); all();
    let was = stage.aside()?.at ?? [0, 0], most = 0; for (let i = 1; i <= 70; i++) { if (i <= 30) put(i / 30).forEach((p, k) => S.say('pointermove', k + 1, p)); all(); const now = stage.aside()?.at ?? [0, 0]; most = Math.max(most, apart(now, was)); was = now; }
    const { zoom, x, y } = stage.view; assert.ok(Math.abs(zoom - 2) < 1e-3 && Math.abs(x * unit + by[0]) < 0.35 * 110 && Math.abs(y * unit + by[1]) < 0.35 * 120 && most < 12, `${name}: ${zoom} times, ${Math.round(x * unit)}, ${Math.round(y * unit)} px aside, ${most.toFixed(1)} px in a picture`);
  }
});

test('two that have pinched it and go on together take it along softly, and what is seen by its eye is told where it stands: Unfold\'s sheet, the shutter of the patch, the address of one whose picture is upright again', () => {
  // (each of these was taken out of the source by a second reader, and no test said so)
  withA(surface, ['ooo', { size: PANES['an iPad'] }], (F) => {
    const at = placesOn(F, 5).on[1], steps = []; fingers(F, (k) => two(at, 60 * 1.6 ** k), 20, () => {}, { lift: false }); let was = F.aside(); for (let i = 1; i <= 24; i++) { two([at[0] + 9 * Math.min(i, 12), at[1]], 96).forEach((xy, n) => F.say('pointermove', n + 1, xy)); F.frame(); const now = F.aside(); steps.push(F.unit * (now[0] - was[0])); was = now; }
    const turns = Math.max(...steps.map((v, i) => Math.abs(v - (steps[i - 1] ?? 0)))); assert.ok(Math.abs(steps.reduce((a, b) => a + b, 0) - 108) < 1 && steps[0] < 3 && turns < 4, `it goes ${steps.map((v) => v.toFixed(1))}`);
    const { target, place } = F.S.camera(), mid = F.shows(target); assert.ok(far(place) > 0.2 && apart(mid, [F.corner[0] + F.size[0] / 2 + place[0] * F.unit, F.corner[1] + F.size[1] / 2 + place[1] * F.unit]) < 0.01, `the eye that it lends has it at ${place}`);
  });
  // (round by two fingers at one place, and back at another)
  withA(surface, ['ooo'], (F) => { const { on } = placesOn(F, 7); assert.ok(F.S.isHome()); pinches(F, on[1], 1, 0.8); pinches(F, on[5], 1, -0.8); const { zoom, roll } = F.S.view; assert.ok(zoom === 1 && Math.abs(roll) < 1e-3 && far(F.aside()) > 0.1 && !F.S.isHome(), `turned by ${roll} at ${zoom} times, ${F.aside()} aside, at home: ${F.S.isHome()}`); });
  const cam = (lean, zl) => ({ q: [0, 0, 0, 1], zl, center: [0, 0, 0], radius: 1, put: [0, 0], lean }), out = cam([0, 0], 0); cameraBetween(cam([0.1, 0], 0), cam([0.5, -0.4], 0.4), 0.5, out); assert.ok(apart(out.lean, [0.3, -0.2]) < 1e-9, `half way it stands ${out.lean} aside`);
});

test('what two fingers have slipped by before they are known to pinch comes between them softly, and the page is told of each picture in which the patch goes along under them', () => {
  // (they go along by 4 px a picture as they part by 2, and have slipped by 20 as that is known. Of the patch no test had said either)
  for (const [make, args] of [[surface, ['ooo', { size: PANES['an iPad'] }]], [patch, [{ size: PANES['an iPad'] }]]]) withA(make, args, (F) => {
    const at = placesOn(F, 5).on[1], p = F.under(at), put = (i, type) => two([at[0] + 4 * i, at[1]], 100 + i).forEach((xy, n) => F.say(type, n + 1, xy)), steps = []; let was = F.shows(p);
    put(0, 'pointerdown'); F.frame(); for (let i = 1; i <= 40; i++) { put(Math.min(i, 12), 'pointermove'); F.frame(); const now = F.shows(p); steps.push(apart(now, was)); was = now; }
    assert.ok(Math.max(...steps) < 12 && Math.abs(was[0] - at[0] - 48) < 0.5 && Math.abs(was[1] - at[1]) < 0.5, `${make === surface ? 'the Surface' : 'the patch'}: it goes ${steps.slice(0, 24).map((v) => v.toFixed(1))}, and stands ${was.slice(0, 2).map((v, i) => (v - at[i]).toFixed(1))} px on`);
  });
  withA(patch, [{ size: PANES['an iPad'] }], (F) => {
    const at = placesOn(F, 5).on[1]; fingers(F, (k) => two(at, 80 * 1.5 ** k), 12, () => {}, { rest: 6, lift: false }); const before = F.told(), z = F.zoom();
    for (let i = 1; i <= 10; i++) { two([at[0] + 3 * i, at[1]], 120).forEach((xy, n) => F.say('pointermove', n + 1, xy)); F.frame(); } assert.ok(Math.abs(F.zoom() - z) < 1e-9 && F.told() - before >= 9, `it is told of ${F.told() - before} pictures of 10, ${z} to ${F.zoom()} times`);
  });
});

test('a trackpad that pinches it, and goes on at once to turn it, turns it about its middle: what was held is let go of', () => {
  withA(surface, ['ooo', { size: PANES['an iPad'] }], (F) => {
    const at = placesOn(F, 5).on[1]; F.say('pointermove', 9, at, { pointerType: 'mouse' }); for (let i = 0; i < 12; i++) { F.say('wheel', 0, at, { deltaX: 0, deltaY: -5, deltaMode: 0, ctrlKey: true }); F.frame(); } const was = F.aside(), { q } = F.S.camera(), z = F.zoom();
    for (let i = 0; i < 20; i++) { F.say('wheel', 0, at, { deltaX: 6.5, deltaY: 2.5, deltaMode: 0 }); F.frame(); } rests(F); const is = F.aside(), beside = (F.unit * Math.abs(was[0] * is[1] - was[1] * is[0])) / far(was);
    // (the rest of the zoom takes it farther aside on its own way, and the turn does not take it off that)
    assert.ok(turned(q, F.S.camera().q) > 20 && F.zoom() > 1.1 * z && far(was) > 0.1 && beside < 0.5, `it goes ${beside.toFixed(1)} px off its way`);
  });
});

test('a view that is set while the zoom of a hand still runs, by the target, a key or a link, stands as it was set: what was held is let go of', () => {
  // (with the hold going on the target would leave the figure 44 px aside, for good, and no test said so)
  const HANDS = {
    'a wheel': (F, at) => { F.say('pointermove', 9, at, { pointerType: 'mouse' }); for (let i = 0; i < 3; i++) F.say('wheel', 0, at, { deltaX: 0, deltaY: F.S ? -120 : -20, deltaMode: 0, wheelDeltaY: 120, ctrlKey: !F.S }); F.frame(); F.frame(); },
    'a flick of a pinch': (F, at) => fingers(F, (k) => two(at, 50 * 2 ** k), 7, () => {}, { rest: 0 }),
    'two taps': (F, at) => { for (const gap of [110, 0]) { F.say('pointerdown', 1, at); F.wait(45); F.say('pointerup', 1, at); F.wait(gap); } F.frame(); F.frame(); },
  }, LINK = { zoom: 1.7, lean: [0.2, 0.1, 1] }, SET = {
    'the target': [(F) => { F.S.view = EYE0; }, 1, [0, 0]], 'a key': [(F) => F.say('keydown', 0, [0, 0], { key: '0' }), 1, [0, 0]],
    'a link': [(F) => { if (F.S) F.S.view = { ...EYE0, x: 0.2, y: 0.1, ...LINK }; else F.R.setView({ ...F.R.getView(), ...LINK }); }, 1.7, [0.2, 0.1]],
  };
  for (const [make, args] of [[surface, ['ooo', { size: PANES['an iPad'] }]], [patch, [{}]]]) for (const [name, hand] of Object.entries(HANDS)) for (const [by, [set, zoom, aside]] of Object.entries(SET)) if (make === surface || by !== 'the target') withA(make, args, (F) => {
    hand(F, placesOn(F, 5).on[1]); const was = F.zoom(); F.frame(); assert.ok(F.moves() && F.zoom() > was && far(F.aside()) > 1e-3, `${name} still runs`);
    set(F); for (let i = 0; i < 60; i++) F.frame(); assert.ok(Math.abs(F.zoom() - zoom) < 1e-9 && apart(F.aside(), aside) < 1e-9 && far(F.own()) < 1e-9, `${make === surface ? 'the Surface' : 'the patch'}, ${name}, then ${by}: ${F.zoom()} times, ${F.aside()} aside, ${F.own()}`);
  });
});

test('where little motion is asked for it holds as well, and at rest no picture is asked for', () => {
  withA(surface, ['ooo', { calm: true }], (F) => { const at = placesOn(F, 5).on[1], p = F.under(at); NEARER["a trackpad's pinch"](F, at, (where) => assert.ok(apart(F.shows(p), where) < 0.1)); });
  withA(patch, [{ calm: true }], (F) => { const at = placesOn(F, 5).on[1], p = F.under(at); let top = 1; for (let i = 0; i < 20; i++) { F.say('wheel', 0, at, { deltaX: 0, deltaY: -4, deltaMode: 0, ctrlKey: true }); F.frame(); top = F.zoom(); assert.ok(apart(F.shows(p), at) < 0.1); } assert.ok(top > 2); });
  for (const F of [surface('ooo'), patch()]) try { const at = placesOn(F, 5).on[1]; fingers(F, (k) => two(at, 50 * 2 ** k), 24); assert.ok(rests(F) < 60); for (let i = 0; i < 5; i++) { F.frame(); assert.ok(!F.moves()); } } finally { F.end(); }
});
