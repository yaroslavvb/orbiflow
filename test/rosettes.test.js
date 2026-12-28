// rosettes.test.js — the rosettes: the groups of the plane that keep one point (his ask, Sat 5 Dec 2026: "add the
// rosette groups (https://en.wikipedia.org/wiki/List_of_planar_symmetry_groups) support. Maybe it could just use the
// dot "." notation and also add the section in the catalog. For the visualizations, feel free to omit the ones that
// don't make sense, but . (infinite eucledian) and the jets pattern is the most important visualizations").
//
// Conway writes them n• (n turns about the point) and ∗n• (the same with n mirrors through it); • alone is the plane
// with no symmetry, ∗• the plane with one mirror. Here they are typed with a dot at the very end: 5. *5. . *. (12).
//
// What is held here: the grammar of the dot (what is a rosette and what is not; how it is written and put in an
// address); that a rosette is flat, rigid and a finite group of the right order; its model (one square, the kept
// point in its middle, n turns and n mirrors); the picture's fence; the fluid's symmetries (a group that keeps the
// middle of the square, of twelve elements at most) and where the fluid is not offered; the Jets (the point's stream
// out, the dot's in, turned the other way); the 3D figure (a cone, a wedge, the plane, a half-plane); the words; and
// the catalog's figures, each with its rosette's symmetries. The catalog's section itself is in famous.test.js, the
// cards in cards.test.js, the page in tools/check.mjs ("the rosettes").
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSignature, classifySignature, rosetteOf, rosetteSig, sigTextOf, sigTokenOf, MAX_ORDER } from '../src/signature.js';
import { ROSETTE_CELL, ROSETTE_VIEW, ROSETTE_WHOLE, flatFit, rosetteWhole, ROSETTE_REACH, ROSETTE_ZOOM_MIN, rosetteHold, rosetteLocked, ROSETTE_FLUID_MAX, rosetteOfKey, rosetteStreams, EUCLID_FRIEZES, EUCLID_WALLPAPERS, rosetteTurn, rosetteShare } from '../src/euclid-rosette.js';
import { euclidKey, modelOfEuclid } from '../src/euclid-model.js';
import { sceneEuclid } from '../src/euclid-scene.js';
import { commasEuclid } from '../src/euclid-prints.js';
import { fenceEuclid, recentreEuclid, cutsEuclid, rangeEuclid, piecesEuclid } from '../src/euclidean.js';
import { makeModel, featuresOf, cutsOf, piecesOf, rangeOf, sigText, sigToken, encode, decode, fence } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, domainShapeKey, strokeSplats, starterSplats, ROSETTE_RIM, ROSETTE_FADE, ROSETTE_SYMS, MAX_SPLAT_COPIES } from '../src/fluid-domain.js';
import { buildJets, jetPackets, jetRadius, ROSETTE_NOZZLE, ROSETTE_RING, MAX_JETS, JET_INKS } from '../src/jets.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { describe, keyOfSig, nameOf, geometryOf, partingOf, noteOf } from '../src/describe.js';
import { kindOf, KIND_IDS } from '../src/kinds.js';
import { badSpec } from '../src/bad.js';
import { petalsPath, SIGNS, LOOKS } from '../src/famous-signs.js';
import { roseOf, signSvg } from '../src/emblem.js';

const sig = (t) => { const r = parseSignature(t); assert.ok(r && !r.error, `${t} is read`); return r; };
const model = (t) => makeModel(sig(t));
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
/** The rosettes the fluid runs on: n• up to 12• and ∗n• up to ∗6•, as they are typed. */
const typed = (n, mirror) => (mirror ? '*' : '') + (n < 2 ? '' : n >= 10 ? `(${n})` : String(n)) + '.';
const FLOWING = [...Array.from({ length: 12 }, (_, k) => typed(k + 1, false)), ...Array.from({ length: 6 }, (_, k) => typed(k + 1, true))];

// ------------------------------------------------------------------------------------------------ the dot's grammar
test('a signature that ends in a dot is a rosette: how it is typed, written and put in an address', () => {
  // [typed, n, mirror, written, in an address]
  const rows = [
    ['5.', 5, false, '5•', '5.'], ['5•', 5, false, '5•', '5.'], ['*5.', 5, true, '*5•', '*5.'], ['∗5•', 5, true, '*5•', '*5.'], ['s5.', 5, true, '*5•', '*5.'],
    ['.', 1, false, '•', '.'], ['•', 1, false, '•', '.'], ['*.', 1, true, '*•', '*.'], ['∗•', 1, true, '*•', '*.'],
    ['1.', 1, false, '•', '.'], ['*1.', 1, true, '*•', '*.'], ['(1).', 1, false, '•', '.'],
    ['(12).', 12, false, '(12)•', '.12.'], ['.12.', 12, false, '(12)•', '.12.'], ['*(12).', 12, true, '*(12)•', '*.12.'], ['*.12.', 12, true, '*(12)•', '*.12.'],
    ['(99).', 99, false, '(99)•', '.99.'], [' 5 . ', 5, false, '5•', '5.'], ['5·', 5, false, '5•', '5.'], ['5●', 5, false, '5•', '5.'],
  ];
  for (const [text, n, mirror, written, token] of rows) {
    const r = sig(text), ro = rosetteOf(r);
    assert.ok(r.rosette === true && r.kind === 'E', `${text}: a rosette, and flat`);
    assert.deepEqual({ n: ro.n, mirror: ro.mirror }, { n, mirror }, text);
    assert.equal(sigTextOf(r), written, `${text} is written ${written}`);
    assert.equal(sigTokenOf(r), token, `${text} in an address`);
    // (what stands at the point is held in the usual fields: a cone point among the orders, a corner on a mirror)
    assert.deepEqual(r.orders, mirror || n < 2 ? [] : [n], text);
    assert.deepEqual(r.mirrors, mirror ? [n < 2 ? [] : [n]] : [], text);
    assert.equal(r.handles, 0);
    assert.deepEqual(r, rosetteSig(n, mirror), text);
    // (and back: the written form and the address both read as the same rosette)
    assert.deepEqual(parseSignature(written), r, `${written} reads back`);
    assert.deepEqual(parseSignature(token), r, `${token} reads back`);
  }
  // (the key of a rosette, by which the flat engine knows it: plain digits and a dot)
  assert.deepEqual(['.', '*.', '5.', '*5.', '(12).', '*(12).'].map((t) => rosetteOf(sig(t)).key), ['.', '*.', '5.', '*5.', '12.', '*12.']);
  assert.deepEqual(['.', '*.', '5.', '*5.', '(12).'].map((t) => euclidKey(sig(t))), ['.', '*.', '5.', '*5.', '12.']);
  for (const k of ['.', '*.', '5.', '*5.', '12.', '*12.', '99.']) { const ro = rosetteOfKey(k); assert.ok(ro && ro.n >= 1, k); }
  for (const k of [...EUCLID_FRIEZES, ...EUCLID_WALLPAPERS, 'x', '', '5', '*5', '0.', '100.']) assert.equal(rosetteOfKey(k), null, `${k} is no rosette's key`);
  assert.equal(rosetteOf(sig('55')), null);
  assert.equal(rosetteOf(sig('*')), null);
  assert.equal(rosetteOf(null), null);
});

test('what a dot does not make a rosette of', () => {
  // (an order of two digits wants its parentheses, as everywhere; and the page's orders end at 99)
  assert.match(parseSignature('12.').error, /parentheses or commas/);
  assert.match(parseSignature('(100).').error, /up to 99/);
  assert.equal(MAX_ORDER, 99);
  assert.ok(parseSignature('0.').error);
  assert.ok(parseSignature('..').error);
  // (two cone points and a dot are no rosette: 23 stays the bad orbifold it is. A rosette keeps ONE point.)
  assert.equal(parseSignature('23.').kind, 'B');
  assert.ok(!parseSignature('23.').rosette);
  // (a dot between two symbols is the address's separator, not a rosette's dot: 5.5 is the sphere 55)
  assert.deepEqual(parseSignature('5.5').orders, [5, 5]);
  assert.equal(parseSignature('5.5').kind, 'S');
  assert.ok(!parseSignature('5.5').rosette);
  // (and what was there before is as it was: the lone star is the sphere's one mirror, 1 the bare sphere)
  assert.equal(parseSignature('*').kind, 'S');
  assert.equal(parseSignature('1').kind, 'S');
  assert.ok(!parseSignature('*').rosette && !parseSignature('1').rosette);
});

test('a lone cone point or a lone corner is still a bad orbifold, and its rosette is the first thing offered', () => {
  for (const [text, first] of [['5', '5•'], ['3', '3•'], ['(12)', '(12)•'], ['*5', '*5•'], ['*3', '*3•']]) {
    const r = sig(text), cl = classifySignature(r);
    assert.equal(cl.kind, 'B', `${text} has no geometry`);
    assert.equal(cl.tries[0], first, `${text}: ${first} is offered first`);
    assert.equal(badSpec(r).tries[0], first, `${text}: and on the page (bad.js)`);
    // (what is offered is a rosette, and the same point on it)
    const ro = rosetteOf(sig(first));
    assert.ok(ro && ro.n === rosetteOf(sig(text + '.')).n && ro.mirror === text.startsWith('*'), first);
    assert.equal(kindOf(r), 'kind-bad');
  }
  // (two cone points have no rosette to offer)
  assert.ok(!classifySignature(sig('23')).tries.some((t) => /•/.test(t)));
});

// ---------------------------------------------------------------------------------- flat, rigid, and a finite group
test('a rosette is flat and rigid, and a finite group: n turns, or n turns and n mirrors', () => {
  for (let n = 1; n <= 99; n += n < 13 ? 1 : 43) for (const mirror of [false, true]) {
    const r = rosetteSig(n, mirror), cl = classifySignature(r);
    const what = sigTextOf(r);
    assert.equal(cl.kind, 'E', what);
    assert.equal(cl.subtype, 'rosette', what);
    assert.equal(cl.dimT, 0, `${what}: rigid`);
    assert.equal(cl.n, n);
    assert.equal(cl.mirror, mirror);
    assert.equal(cl.groupOrder, mirror ? 2 * n : n, `${what}: its symmetries`);
    assert.equal(cl.schoenflies, (mirror ? 'D_' : 'C_') + n);
    assert.equal(cl.key, rosetteOf(r).key);
    assert.equal(kindOf(r), 'kind-rosette');
    // (its features: what stands at the point, and the dot; the plain plane has the dot alone)
    assert.equal(cl.feats, !mirror && n < 2 ? 1 : 2, what);
  }
  assert.ok(KIND_IDS.includes('kind-rosette'));
  // (a rosette is no wallpaper and no frieze, and they are no rosettes)
  for (const t of ['2222', '*632', 'o', 'ii', '*22i']) assert.notEqual(classifySignature(sig(t)).subtype, 'rosette', t);
  for (const t of ['2222', '*632', 'o']) assert.equal(kindOf(sig(t)), 'kind-wallpaper');
});

test('the model: one square, the kept point in its middle, and the group about it', () => {
  for (const [text, n, mirror] of [['.', 1, false], ['*.', 1, true], ['2.', 2, false], ['5.', 5, false], ['(12).', 12, false], ['*2.', 2, true], ['*5.', 5, true], ['*7.', 7, true], ['(40).', 40, false]]) {
    const m = model(text), st = m.st, em = modelOfEuclid(st), c = 0.5 * ROSETTE_CELL;
    assert.equal(m.kind, 'E');
    assert.equal(st.rosette, rosetteOf(sig(text)).key, `${text}: the state names its rosette`);
    assert.equal(st.frieze, null);
    assert.equal(st.dim, 0);
    assert.deepEqual(em.rosette, { n, mirror, cell: ROSETTE_CELL });
    assert.deepEqual(em.center, [c, c], `${text}: the point is the middle of the square`);
    assert.deepEqual([em.v1, em.v2], [[ROSETTE_CELL, 0], [0, ROSETTE_CELL]], `${text}: one square`);
    assert.equal(em.pgOrder, mirror ? 2 * n : n, `${text}: its symmetries`);
    assert.equal(em.area, 0, `${text}: it has no size (it runs out for ever)`);
    // (the mirrors: n lines through the point, the first upright, a turn / 2n apart)
    assert.equal(em.mirrorLines.length, mirror ? n : 0, text);
    em.mirrorLines.forEach((l, k) => {
      assert.ok(near(l.x, c) && near(l.y, c), `${text}: mirror ${k} goes through the point`);
      const a = (Math.PI * k) / n;
      assert.ok(near(l.tx, -Math.sin(a), 1e-9) && near(l.ty, Math.cos(a), 1e-9), `${text}: mirror ${k} stands ${(180 * k) / n} degrees from upright`);
    });
    // (the point itself: a cone point, a corner, or for the plain plane a mark of where the picture's middle is)
    if (mirror && n < 2) assert.deepEqual(em.pointSites, []);
    else {
      assert.equal(em.pointSites.length, 1);
      const p = em.pointSites[0];
      assert.ok(near(p.x, c) && near(p.y, c));
      assert.equal(p.corner, mirror);
      assert.equal(p.order, n >= 2 ? n : 0);
    }
    // (rigid: nothing to cut, one piece, one length; a model made again is the same)
    assert.deepEqual(cutsOf(m), []);
    assert.deepEqual(cutsEuclid(st), []);
    assert.equal(piecesOf(m).length, 1);
    assert.deepEqual(rangeOf(m), { lo: ROSETTE_CELL, hi: ROSETTE_CELL });
    assert.deepEqual(rangeEuclid(st), { lo: ROSETTE_CELL, hi: ROSETTE_CELL });
    assert.equal(sigText(m), sigTextOf(sig(text)));
    assert.equal(sigToken(m), sigTokenOf(sig(text)));
  }
});

test('the features: what stands at the point, and then the dot, each with a colour of its own', () => {
  const told = (text) => featuresOf(model(text)).map((x) => `${x.kind} ${x.name} ${x.key}`);
  assert.deepEqual(told('5.'), ['cone P5 f0', 'end • e0']);
  assert.deepEqual(told('(12).'), ['cone P(12) f0', 'end • e0']);
  assert.deepEqual(told('*5.'), ['corner ∗5 k0', 'end • e0']);
  assert.deepEqual(told('*.'), ['mirror ∗ c1', 'end • e0']);
  assert.deepEqual(told('.'), ['end • e0']);
  for (const t of ['5.', '*5.', '*.', '.', '2.', '*2.']) {
    const f = featuresOf(model(t));
    f.forEach((x, i) => assert.equal(x.i, i, `${t}: numbered in order`));
    assert.equal(new Set(f.map((x) => x.color)).size, f.length, `${t}: no two alike`);
    const dot = f[f.length - 1];
    assert.equal(dot.order, Infinity, `${t}: the dot is at infinity`);
    assert.equal(dot.siteKind, 'none', `${t}: and stands nowhere in the plane`);
  }
});

test('the address of a rosette, and back', () => {
  for (const [text, address] of [['.', 'k=.'], ['*.', 'k=*.'], ['5.', 'k=5.'], ['*5.', 'k=*5.'], ['(12).', 'k=.12.'], ['*(12).', 'k=*.12.']]) {
    const m = model(text);
    assert.equal(encode(m), address, text);
    const back = decode(address);
    assert.ok(back && back.kind === 'E', `${address} opens`);
    assert.equal(back.st.rosette, m.st.rosette, address);
    assert.equal(sigText(back), sigText(m), address);
    assert.deepEqual(back.st.view, m.st.view, `${address}: at home`);
  }
  // (a lone 5 in an address is the bad orbifold still: only the dot makes the rosette)
  assert.equal(decode('k=5').kind, 'B');
  assert.equal(decode('k=5.').kind, 'E');
});

// ------------------------------------------------------------------------------------- the picture: scene and fence
test('the picture: the point at its middle, its mirrors through it; a rosette is kept by its point in the middle of the picture, and the plain plane is tied to it by a leash, the same at every zoom', () => {
  for (const [text, n, mirror] of [['.', 1, false], ['*.', 1, true], ['5.', 5, false], ['*5.', 5, true], ['*2.', 2, true], ['2.', 2, false]]) {
    const m = model(text), st = m.st, sc = sceneEuclid(st, 4);
    // (his note of Sun 6 Dec 2026, 16:00: "I still want to keep the center in the center ... still have a rigid
    // locking in the center, but we can rotate around that point still". Every rosette but the plain plane has a
    // point or a mirror to be kept by; the plain plane has nothing in it to keep, and keeps the leash)
    const locked = rosetteLocked(st.rosette);
    assert.equal(locked, text !== '.', `${text}: kept by its point`);
    assert.equal(sc.kind, 'E');
    assert.deepEqual({ n: sc.rosette.n, mirror: sc.rosette.mirror }, { n, mirror }, text);
    assert.ok(near(sc.rosette.at[0], 0) && near(sc.rosette.at[1], 0), `${text}: at home the point is the middle of the picture`);
    assert.equal(sc.lines.length, mirror ? n : 0, `${text}: its mirror lines`);
    assert.equal(sc.cones.length, mirror && n < 2 ? 0 : 1, `${text}: its point`);
    if (sc.cones.length) { assert.ok(near(sc.cones[0].p[0], 0) && near(sc.cones[0].p[1], 0)); assert.equal(!!sc.cones[0].corner, mirror); }
    // (at home nothing is to be mended; Centre brings a picture that was moved back to where it was)
    assert.equal(fenceEuclid(st), null, `${text}: at home`);
    assert.equal(fence(m), null);
    assert.deepEqual(recentreEuclid(st).view, st.view);
    // (his note of Sun 6 Dec 2026, 12:46: "still I can't zoom out and I can't drag it around". The plain plane's
    // middle is tied to the middle of the picture by a leash, ROSETTE_REACH, and by nothing else: the picture's
    // half-width and half-height, which say how far it is zoomed and what shape it has, are not asked. From his
    // note of 22:39 the day before until then the picture was held with all of it inside the pool, which left no
    // room at zoom 1. From 12:46 to 16:00 that day every rosette had the leash.)
    // (moved far off: the fence brings the plain plane back to the end of the leash, on the line to where the hand
    // put it, which is the nearest place, and a rosette to the middle of the picture; it turns nothing; and the
    // same in a picture zoomed in, at zoom 1, zoomed out, and wide)
    for (const [dx, dy] of [[9, -7], [-30, 0.4], [0.3, 55], [-4, -4], [2.4, 0], [0, -2.31], [1.7, 1.6]]) {
      const ends = [];
      for (const [hw, hh] of [[0.5, 0.5], [ROSETTE_VIEW / Math.SQRT2, ROSETTE_VIEW / Math.SQRT2], [2.4, 1.6], [4.07, 4.07], [undefined, undefined]]) {
        const far = { ...st, view: st.view.slice() };
        far.view[2] += dx; far.view[5] += dy;
        const V = fenceEuclid(far, hw, hh);
        assert.ok(V, `${text}: moved by ${dx}, ${dy}, it is brought back`);
        assert.deepEqual([V[0], V[1], V[3], V[4]], [st.view[0], st.view[1], st.view[3], st.view[4]], 'nothing is turned');
        const at = sceneEuclid({ ...far, view: V }, 4).rosette.at;
        if (locked) assert.ok(near(Math.hypot(at[0], at[1]), 0, 1e-9), `${text}: back in the middle of the picture (${Math.hypot(at[0], at[1])})`);
        else {
          assert.ok(near(Math.hypot(at[0], at[1]), ROSETTE_REACH, 1e-9), `${text}: at the end of the leash (${Math.hypot(at[0], at[1])})`);
          assert.ok(near(at[0] * dy - at[1] * dx, 0, 1e-8) && at[0] * dx + at[1] * dy > 0, `${text}: on the line from the middle to where the hand put it (${at})`);
        }
        assert.equal(fenceEuclid({ ...far, view: V }, hw, hh), null, 'and then it is at rest');
        const home = recentreEuclid({ ...far, view: V });
        assert.ok(home.view.every((v, i) => near(v, st.view[i], 1e-9)), `${text}: Centre brings it home`);
        ends.push(at);
      }
      assert.ok(ends.every((at) => near(at[0], ends[0][0], 1e-12) && near(at[1], ends[0][1], 1e-12)), `${text}: the same place whatever the picture's zoom and shape`);
    }
    // (inside the leash the plain plane is left where the hand put it: at zoom 1, zoomed in, and zoomed out. A
    // rosette has no room: the least slide is undone, and a picture that was turned keeps its turn as it comes back)
    for (const [dx, dy] of [[1.1, -0.9], [0.07, -0.02], [-2.2, 0.3], [0, ROSETTE_REACH - 1e-6], [-1.6, -1.6]]) {
      for (const [hw, hh] of [[0.68, 0.68], [ROSETTE_VIEW / Math.SQRT2, ROSETTE_VIEW / Math.SQRT2], [2.4, 1.6], [4.07, 4.07]]) {
        const slid = { ...st, view: st.view.slice() };
        slid.view[2] += dx; slid.view[5] += dy;
        if (!locked) { assert.equal(fenceEuclid(slid, hw, hh), null, `${text}: a slide of ${dx} and ${dy} is left as it is, in a picture ${hw.toFixed(2)} by ${hh.toFixed(2)}`); continue; }
        const V = fenceEuclid(slid, hw, hh);
        assert.ok(V, `${text}: a slide of ${dx} and ${dy} is undone`);
        const at = sceneEuclid({ ...slid, view: V }, 4).rosette.at;
        assert.ok(near(Math.hypot(at[0], at[1]), 0, 1e-9), `${text}: the point is back in the middle (${at})`);
        assert.ok(V.every((v, i) => near(v, st.view[i], 1e-9)), `${text}: where it was`);
        // (turned by 0.7 about some place off the point, which carries the point away: the turn is kept)
        const c = Math.cos(0.7), sn = Math.sin(0.7), v = st.view;
        const turned = { ...st, view: [c * v[0] - sn * v[3], c * v[1] - sn * v[4], c * v[2] - sn * v[5] + dx, sn * v[0] + c * v[3], sn * v[1] + c * v[4], sn * v[2] + c * v[5] + dy, 0, 0, 1] };
        const W = fenceEuclid(turned, hw, hh);
        assert.ok(W, `${text}: turned and slid, it is brought back`);
        assert.deepEqual([W[0], W[1], W[3], W[4]], [turned.view[0], turned.view[1], turned.view[3], turned.view[4]], `${text}: the turn is kept`);
        const back = sceneEuclid({ ...turned, view: W }, 4).rosette.at;
        assert.ok(near(Math.hypot(back[0], back[1]), 0, 1e-9), `${text}: turned, the point is in the middle (${back})`);
        assert.equal(fenceEuclid({ ...turned, view: W }, hw, hh), null, 'and then it is at rest');
      }
    }
    // (a rosette that was only turned about its point is at rest: the turn is its own)
    if (locked) {
      const c = Math.cos(1.9), sn = Math.sin(1.9), v = st.view, at0 = sceneEuclid(st, 4).rosette.at;
      const spun = { ...st, view: [c * v[0] - sn * v[3], c * v[1] - sn * v[4], c * v[2] - sn * v[5], sn * v[0] + c * v[3], sn * v[1] + c * v[4], sn * v[2] + c * v[5], 0, 0, 1] };
      assert.ok(near(at0[0], 0) && near(at0[1], 0));
      assert.equal(fenceEuclid(spun), null, `${text}: turned about its point, it is left as it is`);
    }
  }
  // (the rule itself: alike on the four sides; nothing done inside; beyond, the end of the leash on the same line)
  for (const [x, y] of [[0.5, 0.2], [2, 0.1], [0.05, 3], [1.5, 1.5], [0.4, 0.3], [-7, 2], [0, -9], [2.304, 0.0001]]) {
    const q = rosetteHold(x, y), r = Math.hypot(x, y);
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const t = rosetteHold(sx * x, sy * y);
      assert.ok(near(t[0], sx * q[0], 1e-12) && near(t[1], sy * q[1], 1e-12), 'alike on the four sides');
    }
    if (r <= ROSETTE_REACH) assert.deepEqual(q, [x, y], `inside: left alone (${x}, ${y})`);
    else {
      assert.ok(near(Math.hypot(q[0], q[1]), ROSETTE_REACH, 1e-12), `beyond: at the end (${x}, ${y})`);
      assert.ok(near(q[0] * y - q[1] * x, 0, 1e-12) && q[0] * x + q[1] * y > 0, 'on the same line from the middle');
    }
    assert.deepEqual(rosetteHold(q[0], q[1]), q, 'at rest where it was put');
  }
  assert.deepEqual(rosetteHold(0, 0), [0, 0]);
  assert.deepEqual(rosetteHold(3, 4, 2.5), [1.5, 2]);
  // (the leash ends short of where the ink thins, so the middle of the picture is never off the pool; and it is long
  // enough for the point to reach the side of a square picture at zoom 1, whose sides are ROSETTE_VIEW / √2 away)
  assert.ok(ROSETTE_REACH < ROSETTE_VIEW && ROSETTE_REACH > ROSETTE_VIEW / Math.SQRT2, `the leash: ${ROSETTE_REACH}`);
  assert.ok(ROSETTE_VIEW > 2 && ROSETTE_VIEW < 0.5 * ROSETTE_CELL, 'the plane a rosette opens on lies inside the square of the fluid');
  // (zoomed out as far as it goes, a square picture has all of the pool in it, and room round it)
  assert.ok(ROSETTE_ZOOM_MIN < 1 && ROSETTE_ZOOM_MIN >= 0.35, `the least zoom: ${ROSETTE_ZOOM_MIN}`);
  assert.ok(ROSETTE_VIEW / Math.SQRT2 / ROSETTE_ZOOM_MIN > 1.2 * ROSETTE_RIM * 0.5 * ROSETTE_CELL, 'at the least zoom the pool is whole in a square picture');
});

test('his note of Mon 7 Dec 2026, 21:30: a rosette kept by its point opens whole ("It should really show the whole rosette by default")', () => {
  // (which open whole: one kept by its point that has a fluid; the plain plane has no point, and one beyond the
  // fluid has no pool)
  for (const [key, whole] of [['*6.', true], ['6.', true], ['*.', true], ['2.', true], ['12.', true], ['*5.', true], ['.', false], ['*7.', false], ['13.', false], ['*12.', false]]) {
    assert.equal(rosetteWhole(key), whole, `${key} opens ${whole ? 'whole' : 'as a plane to its corners'}`);
    assert.equal(rosetteWhole(key), rosetteLocked(key) && rosetteStreams(key), `${key}: kept by its point, and a fluid`);
  }
  assert.equal(rosetteWhole('2222'), false);
  const pool = ROSETTE_RIM * 0.5 * ROSETTE_CELL;
  assert.equal(ROSETTE_WHOLE, 0.5 * ROSETTE_CELL, 'the nearer side stands the half side of the fluid\'s square from the point');
  assert.ok(ROSETTE_WHOLE > pool && ROSETTE_WHOLE < 1.1 * pool, `the pool (${pool}) lies inside ${ROSETTE_WHOLE} with a little room, and no more`);
  // (his screen's picture that evening, a phone's, a square, the whole of a wide screen and of a tall one)
  for (const [W, H] of [[798, 752], [390, 520], [600, 600], [1728, 929], [390, 844]]) {
    const whole = flatFit(W, H, { whole: ROSETTE_WHOLE }), hw = W / (2 * whole), hh = H / (2 * whole);
    assert.ok(near(Math.min(hw, hh), ROSETTE_WHOLE, 1e-12), `${W} by ${H}: the nearer side is ${ROSETTE_WHOLE} from the point (${hw}, ${hh})`);
    assert.ok(hw > pool && hh > pool, `${W} by ${H}: all of the pool is in the picture`);
    // (as it opened until then, by its corners, the pool was cut on every side of every picture: what he saw)
    const was = flatFit(W, H, { cover: ROSETTE_VIEW }), wasW = W / (2 * was), wasH = H / (2 * was);
    assert.ok(near(Math.hypot(wasW, wasH), ROSETTE_VIEW, 1e-12), `${W} by ${H}: by its corners, they stand ${ROSETTE_VIEW} out`);
    assert.ok(wasW < pool && wasH < pool, `${W} by ${H}: by its corners the pool's end was out of the picture on every side`);
    assert.ok(whole < was, `${W} by ${H}: it opens further out than it did`);
    // (the fit by the nearer side goes before the fit by the corners; with neither, every other flat pattern's)
    assert.equal(flatFit(W, H, { whole: ROSETTE_WHOLE, cover: ROSETTE_VIEW }), whole);
    const flat = flatFit(W, H), cell = flatFit(W, H, { cellScale: 0.5 });
    assert.ok(near(Math.min(W, H) / (2 * flat), 2.5, 1e-12), `${W} by ${H}: another flat pattern has 2.5 to its nearer side`);
    assert.ok(near(cell, 0.5 * flat, 1e-12), 'and a wide torus is drawn smaller by its cellScale');
    assert.equal(flatFit(W, H, { disc: 100 }), 100 / 2.35, 'by the disc\'s radius the caller holds');
  }
  // (the picture he had: 798 by 752 px. He had zoomed it out to 0.65 of the fit by its corners; it opens at 0.62 of it)
  const ratio = flatFit(798, 752, { whole: ROSETTE_WHOLE }) / flatFit(798, 752, { cover: ROSETTE_VIEW });
  assert.ok(ratio > 0.58 && ratio < 0.66, `on his screen it opens at ${ratio.toFixed(3)} of what it did: he had chosen 0.65`);
  // (zoomed out as far as it goes it is half as large, and whole a fortiori)
  assert.ok(ROSETTE_WHOLE / ROSETTE_ZOOM_MIN > 2 * pool);
});

test('the commas: one figure about the point, and for the plain plane one comma alone', () => {
  const lone = commasEuclid(model('.').st);
  assert.equal(lone.lone, true);
  assert.equal(lone.frames.length, 1);
  for (const t of ['*.', '2.', '5.', '*5.', '(12).', '*7.', '(40).']) {
    const cm = commasEuclid(model(t).st);
    assert.ok(!cm.lone, t);
    assert.ok(cm.frames.length >= 1 && cm.polys.length === cm.frames.length, t);
    assert.ok(cm.size.every(Number.isFinite), t);
  }
});

// ---------------------------------------------------------------------------------------------------------- the fluid
test('the fluid of a rosette: the group on one square, twelve symmetries at most', () => {
  assert.equal(ROSETTE_SYMS, ROSETTE_FLUID_MAX);
  assert.equal(ROSETTE_FLUID_MAX, 12);
  assert.ok(ROSETTE_SYMS <= MAX_SPLAT_COPIES, 'a stroke has a copy for every symmetry');
  assert.equal(FLOWING.length, 18);
  for (const text of FLOWING) {
    const m = model(text), ro = rosetteOf(sig(text)), d = buildFluidDomain(m), order = ro.mirror ? 2 * ro.n : ro.n;
    assert.ok(d, `${text}: a fluid`);
    assert.equal(d.kind, 'E');
    assert.ok(rosetteStreams(ro.key), `${text}: the page offers it`);
    assert.deepEqual(d.rosette, { n: ro.n, mirror: ro.mirror, cell: ROSETTE_CELL, rim: ROSETTE_RIM, fade: ROSETTE_FADE });
    assert.deepEqual([d.e1, d.e2], [[ROSETTE_CELL, 0], [0, ROSETTE_CELL]], `${text}: its square`);
    assert.ok(!d.frieze);
    // (the symmetries, in the square's own measure, where the kept point is (1/2, 1/2): every element of the group
    // once, each a turn or a mirror about that point)
    assert.equal(d.syms.length, order, `${text}: ${order} symmetries`);
    const on = (s, p) => [s.M[0] * p[0] + s.M[1] * p[1] + s.t[0], s.M[2] * p[0] + s.M[3] * p[1] + s.t[1]];
    const same = (a, b) => near(a[0], b[0], 1e-9) && near(a[1], b[1], 1e-9);
    const probe = [0.83, 0.61], images = d.syms.map((s) => on(s, probe));
    for (const s of d.syms) {
      assert.ok(same(on(s, [0.5, 0.5]), [0.5, 0.5]), `${text}: the point is kept`);
      assert.ok(near(s.M[0] * s.M[0] + s.M[2] * s.M[2], 1, 1e-12) && near(s.M[1] * s.M[1] + s.M[3] * s.M[3], 1, 1e-12) && near(s.M[0] * s.M[1] + s.M[2] * s.M[3], 0, 1e-12), `${text}: a rigid motion`);
      assert.ok(near(s.M[0] * s.M[3] - s.M[1] * s.M[2], s.det, 1e-12) && Math.abs(s.det) === 1, text);
    }
    assert.ok(same(images[0], probe), `${text}: the first is the identity`);
    images.forEach((p, i) => images.forEach((q, k) => { if (i < k) assert.ok(!same(p, q), `${text}: no element twice`); }));
    assert.equal(d.syms.filter((s) => s.det === 1).length, ro.n, `${text}: ${ro.n} turns`);
    assert.equal(d.syms.filter((s) => s.det === -1).length, ro.mirror ? ro.n : 0, `${text}: its mirrors`);
    // (a group: one after another is one of them again)
    for (const a of d.syms) for (const b of d.syms) assert.ok(images.some((q) => same(q, on(a, on(b, probe)))), `${text}: closed`);
    // (the turns are by whole parts of a turn; with mirrors, the upright one is among them)
    const turns = d.syms.filter((s) => s.det === 1).map((s) => ((Math.atan2(s.M[2], s.M[0]) / (2 * Math.PI)) * ro.n + 2 * ro.n) % ro.n);
    for (const t of turns) assert.ok(near(t, Math.round(t), 1e-9), `${text}: a turn by ${t}/${ro.n}`);
    assert.equal(new Set(turns.map((t) => Math.round(t) % ro.n)).size, ro.n);
    if (ro.mirror) assert.ok(d.syms.some((s) => same(on(s, probe), [1 - probe[0], probe[1]])), `${text}: the upright mirror`);
    // (the picture's middle is the kept point at home; the fluid ends inside its square, and its ink thins before)
    const P = picToDomMatrix(m, d);
    assert.equal(P.kind, 'E');
    assert.ok(near(P.Vi[2], 0.5 * ROSETTE_CELL) && near(P.Vi[5], 0.5 * ROSETTE_CELL));
    assert.match(domainShapeKey(m), new RegExp('^E\\|' + ro.key.replace(/[*.]/g, '\\$&') + '\\|'));
    // (what starts it, and a stroke on it)
    const burst = starterSplats(d, 4, { scale: 200 });
    assert.ok(burst.length >= 1 && burst.every((p) => p.kind === 'E' && p.uv.every(Number.isFinite) && Math.hypot(p.uv[0] - 0.5, p.uv[1] - 0.5) < 0.5 * ROSETTE_RIM), `${text}: it starts inside the rim`);
    const stroke = strokeSplats(m, d, { p: [0.3, 0.2, 1] }, { p: [0.42, 0.26, 1] }, [0.2, 0.7, 0.9], { scale: 200 });
    assert.ok(Array.isArray(stroke) && stroke.length >= 1 && stroke.every((p) => p.kind === 'E'), `${text}: a stroke paints`);
    // (beyond its one square there is no fluid: a stroke there paints nothing)
    const off = strokeSplats(m, d, { p: [9, 9, 1] }, { p: [9.2, 9.1, 1] }, [0.2, 0.7, 0.9], { scale: 200 });
    assert.deepEqual(off, [], `${text}: nothing beyond the square`);
  }
  assert.ok(ROSETTE_FADE < ROSETTE_RIM && ROSETTE_RIM < 1, 'the ink thins, and the fluid ends, inside the square');
  // (the ink thins from where the plane held for a rosette ends: the picture, kept inside that, shows none of it)
  assert.ok(near(ROSETTE_FADE * 0.5 * ROSETTE_CELL, ROSETTE_VIEW, 1e-12), 'the ink thins beyond what the picture shows as it opens');
});

test('beyond twelve symmetries a rosette has no fluid: its commas only', () => {
  for (const text of ['(13).', '(24).', '(99).', '*7.', '*8.', '*(12).', '*(99).']) {
    const m = model(text), ro = rosetteOf(sig(text));
    assert.equal(buildFluidDomain(m), null, `${text}: no fluid`);
    assert.equal(rosetteStreams(ro.key), false, `${text}: and the page does not offer one`);
    assert.equal(buildJets(m, null).jets.length, 0, `${text}: no jets`);
    assert.ok(commasEuclid(m.st).frames.length >= 1, `${text}: its commas`);
  }
  // (the line is drawn exactly at twelve: 12• and ∗6• flow, 13• and ∗7• do not)
  assert.deepEqual(['12.', '13.', '*6.', '*7.', '.', '*.'].map(rosetteStreams), [true, false, true, false, true, true]);
  // (and the keys of other things are no rosettes to stream on)
  for (const k of ['ii', '2222', 'x', '', '5']) assert.equal(rosetteStreams(k), false, k);
});

// ---------------------------------------------------------------------------------------------------------- the Jets
test('the Jets of a rosette: the point\'s stream out, the dot\'s in, turned the other way', () => {
  const of = (text) => { const m = model(text), d = buildFluidDomain(m); return { m, d, set: buildJets(m, d) }; };
  // (and where there is room round it more of them, that go round it: jet-between.js, test/jets-between.test.js)
  const atPoint = (text) => of(text).set.jets.filter((q) => q.kind !== 'middle'), kinds = (text) => atPoint(text).map((q) => q.kind + (Number.isFinite(q.order) && q.order > 1 ? q.order : '')).join(' ');
  const rules = {
    '5.': 'cone5 dot',            // a cone point: its pinwheel; the dot: one jet (the turns make it n)
    '2.': 'cone2 dot dot',        // a half turn: its two arms are far apart, and the dot has two
    '(12).': 'cone12 dot',
    '*5.': 'corner5 dot',         // a corner: one jet in its wedge; the dot's in the same wedge
    '*2.': 'corner2 dot',
    '*.': 'mirror dot dot',       // one mirror: its jet, and the dot's from above and from below
    '.': 'dot dot dot',           // nothing but the plane: three, each in its own colour
  };
  for (const [text, want] of Object.entries(rules)) assert.equal(kinds(text), want, text);
  assert.deepEqual(atPoint('.').map((q) => q.ink), [0, 1, 2], 'the plain plane: three colours');
  assert.deepEqual(atPoint('*.').map((q) => q.ink), [0, 1, 1], 'the dot\'s two jets are one colour');
  assert.deepEqual(atPoint('2.').map((q) => q.ink), [0, 1, 1]);
  assert.deepEqual(atPoint('5.').map((q) => q.ink), [0, 1], 'the point\'s colour and the dot\'s');
  const C = [0.5, 0.5], from = (q) => [q.uv[0] - C[0], q.uv[1] - C[1]], out = (q) => from(q)[0] * q.ahead[0] + from(q)[1] * q.ahead[1], round = (q) => from(q)[0] * q.ahead[1] - from(q)[1] * q.ahead[0];
  for (const text of FLOWING) {
    const { m, d, set } = of(text), ro = rosetteOf(sig(text)), feats = featuresOf(m);
    assert.equal(set.kind, 'E');
    assert.ok(set.jets.length >= 2 && set.jets.length <= MAX_JETS, `${text}: ${set.jets.length} jets`);
    assert.equal(jetRadius(d), ROSETTE_NOZZLE, `${text}: a rosette's nozzle`);
    // (every feature blows, in its own colour; the plain plane's one feature has three jets in three colours)
    if (ro.n > 1 || ro.mirror) for (const x of feats) assert.ok(set.jets.some((q) => q.fi === x.i && q.ink === x.i % JET_INKS.length), `${text}: ${x.name} has a jet in its colour`);
    const dots = set.jets.filter((q) => q.kind === 'dot'), own = set.jets.filter((q) => q.kind !== 'dot' && q.kind !== 'middle');
    assert.ok(dots.length >= 1, `${text}: the dot blows`);
    assert.equal(own.length, ro.n > 1 || ro.mirror ? 1 : 0, `${text}: what stands at the point has one jet`);
    for (const q of set.jets) {
      assert.ok(q.uv.every(Number.isFinite) && q.ahead.every(Number.isFinite) && near(Math.hypot(...q.ahead), 1, 1e-9), `${text}: ${q.name}`);
      // (inside the fluid: nearer the point than where the fluid ends)
      assert.ok(Math.hypot(...from(q)) * ROSETTE_CELL < ROSETTE_RIM * 0.5 * ROSETTE_CELL, `${text}: ${q.name} stands in the fluid`);
    }
    // (the dot's jets stand out by the ring, and blow IN: toward the point more than away from it)
    for (const q of dots) {
      const rho = Math.hypot(...from(q)) * ROSETTE_CELL, plain = ro.n < 2 && !ro.mirror;
      // (the plain plane's three stand about the ring, a little within it and a little beyond: their ink goes across the picture)
      assert.ok(plain ? rho >= 0.9 * ROSETTE_RING - 1e-6 && rho <= 1.1 * ROSETTE_RING + 1e-6 : rho >= 0.55 * ROSETTE_RING && rho <= ROSETTE_RING + 1e-6, `${text}: ${q.name} at ${rho.toFixed(3)} from the point`);
      // (and in sight: nearer the point than the side of a square picture, whose corners are ROSETTE_VIEW from it)
      assert.ok(rho < ROSETTE_VIEW / Math.SQRT2, `${text}: ${q.name} is in the picture`);
      assert.ok(out(q) < 0, `${text}: ${q.name} blows in`);
    }
    assert.ok(dots.some((q) => near(Math.hypot(...from(q)) * ROSETTE_CELL, ROSETTE_RING, 1e-6) || (ro.n < 2 && !ro.mirror)), `${text}: a jet on the ring`);
    // (what stands at the point blows out, from near it)
    for (const q of own) {
      assert.ok(Math.hypot(...from(q)) * ROSETTE_CELL < 0.5 * ROSETTE_RING, `${text}: ${q.name} stands by the point`);
      if (q.kind !== 'mirror') assert.ok(out(q) > 0, `${text}: ${q.name} blows out`);
    }
    // (turns only: the point's pinwheel goes round one way and the dot's jets come in turned the other way, so that
    // the two colours meet and roll up between them)
    if (!ro.mirror && ro.n >= 2) for (const q of dots) assert.ok(round(own[0]) * round(q) < 0, `${text}: ${q.name} is turned against the pinwheel`);
    // (with mirrors: the corner's stream and the dot's are in ONE wedge between two neighbouring mirrors, the upright
    // one and the next, either side of its middle: one goes out beside one mirror, the other comes in beside the other)
    if (ro.mirror && ro.n >= 2) {
      const w = Math.PI / ro.n, ang = (q) => Math.atan2(-from(q)[0], from(q)[1]);
      const a = ang(own[0]), b = ang(dots[0]);
      assert.ok(a > 0 && a < w && b > 0 && b < w, `${text}: both in the wedge (${a.toFixed(3)}, ${b.toFixed(3)} of ${w.toFixed(3)})`);
      assert.ok((a - w / 2) * (b - w / 2) < 0, `${text}: either side of its middle`);
    }
    // (a well at the point where there is a turn or a corner: ink there, and no push; none where the point is bare)
    assert.equal((set.wells || []).length, ro.n >= 2 ? 1 : 0, `${text}: wells`);
    for (const wl of set.wells || []) assert.ok(near(wl.uv[0], 0.5) && near(wl.uv[1], 0.5) && wl.ink === 0, `${text}: the well is at the point, in its colour`);
    // (what the fluid is sent: finite, in the square, and in more than one colour)
    const packets = jetPackets(set, 1, 1 / 60);
    assert.ok(packets.length >= set.jets.length, text);
    for (const p of packets) assert.ok(p.kind === 'E' && p.uv.every(Number.isFinite) && p.v.every(Number.isFinite) && p.color.every(Number.isFinite) && p.radius > 0, text);
    assert.ok(new Set(packets.filter((p) => !p.inkOnly).map((p) => p.color.map((v) => v.toFixed(2)).join())).size >= 2, `${text}: two colours at least`);
  }
  // (a jet of the plain plane blows past the middle, not at it: each of the three misses the point by a good way)
  for (const q of atPoint('.')) {
    const miss = Math.abs(round(q)) * ROSETTE_CELL;
    assert.ok(miss > 0.3, `${q.name} passes the middle at ${miss.toFixed(2)}`);
  }
});

// ----------------------------------------------------------------------------------------------------- the 3D figure
test('the 3D figure: a cone, a wedge, the plane, a half-plane', () => {
  const figure = (text) => { const m = model(text), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }; return pose(build(view), view); };
  const styles = { '.': 'plane', '*.': 'half', '2.': 'cone', '5.': 'cone', '(12).': 'cone', '*2.': 'wedge', '*5.': 'wedge', '*(12).': 'wedge' };
  for (const [text, style] of Object.entries(styles)) {
    const ro = rosetteOf(sig(text)), pieces = piecesEuclid(model(text).st);
    assert.equal(pieces.length, 1);
    assert.deepEqual(pieces[0].tube, { variant: 'rosette', sub: ro.key, n: ro.n, mirror: ro.mirror, len: ROSETTE_CELL, open: 1 }, text);
    const P = figure(text), t = P.pieces[0].tube;
    assert.equal(P.pieces.length, 1, `${text}: one piece`);
    assert.equal(t.variant, 'rosette');
    assert.equal(t.style, style, `${text} is ${style === 'half' ? 'a half-plane' : 'a ' + style}`);
    assert.ok(Number.isFinite(P.radius) && P.radius > 0.2 && P.radius < 30 && P.centre.every(Number.isFinite), text);
    assert.ok(Number.isFinite(t.boundR) && t.boundR > 0 && t.apex.every(Number.isFinite), text);
    assert.deepEqual(t.openEnds, [true, true], `${text}: it runs out, and is not closed off`);
    if (style === 'cone') {
      // (the plane rolled up about a point of order n: once round the cone is 1/n of once round the plane, so the
      // cone's half-angle a has sin a = 1/n. A half turn: 30 degrees. A twelfth: under 5, a needle.)
      assert.ok(near(t.sinA, 1 / ro.n, 1e-12) && near(t.sinA * t.sinA + t.cosA * t.cosA, 1, 1e-12), `${text}: sin a = 1/${ro.n}`);
      assert.equal(t.cones.length, 1, `${text}: its point, in the feature's colour`);
      assert.deepEqual([t.cones[0].order, t.cones[0].key], [ro.n, 'f0']);
      assert.ok(t.cones[0].tip.every((v, i) => near(v, t.apex[i], 1e-12)), `${text}: the point is the cone's apex`);
      assert.ok(near(t.cones[0].r0 / t.cones[0].h, t.sinA / t.cosA, 1e-9), `${text}: the tip is of the cone's own angle`);
    } else {
      assert.deepEqual(t.cones, [], `${text}: no cone point`);
      assert.deepEqual(t.mirrors, [ro.mirror, ro.mirror]);
    }
  }
  assert.ok(near(figure('2.').pieces[0].tube.sinA, 0.5), 'a half turn: a cone of 30 degrees');
});

// ---------------------------------------------------------------------------------------------------------- the words
test('the words: what a rosette is called, and what is said of it', () => {
  assert.equal(nameOf(sig('5.')), 'A cone that runs out for ever. It is the plane rolled up about a cone point of order 5.');
  assert.equal(nameOf(sig('*5.')), 'A wedge that runs out for ever. Its two edges are mirrors, which meet at a corner of order 5.');
  assert.equal(nameOf(sig('*.')), 'A half-plane. Its edge is a mirror.');
  assert.equal(nameOf(sig('.')), 'The whole plane. There is nothing on it: no cone point and no mirror.');
  assert.match(geometryOf(sig('5.')), /^Flat, and open: it runs out to infinity, and nothing in it repeats\. Its pattern is a rosette: a figure that a fifth of a turn about one point brings back \(the cyclic group of order 5\)\.$/);
  assert.match(geometryOf(sig('*5.')), /a figure with five mirrors through one point \(the dihedral group of order 10\)\.$/);
  assert.match(geometryOf(sig('.')), /the whole Euclidean plane\. Its pattern is a picture with no symmetry at all\.$/);
  assert.match(geometryOf(sig('*.')), /one mirror line and no other symmetry\.$/);
  assert.deepEqual(partingOf(sig('5.')), { cuts: 0, pants: 0, numbers: 0, held: 0, text: 'It is rigid: no number changes its shape or its size.' });
  // (the key by which a card and the catalog's key know it: with the bullet, a star as it is typed)
  assert.deepEqual(['.', '*.', '5.', '*5.', '(12).', '*(12).'].map((t) => keyOfSig(sig(t))), ['•', '*•', '5•', '*5•', '(12)•', '*(12)•']);
  assert.notEqual(keyOfSig(sig('5.')), keyOfSig(sig('5')), 'the rosette and the bad orbifold are not one thing');
  assert.notEqual(keyOfSig(sig('*.')), keyOfSig(sig('*')));
  assert.notEqual(keyOfSig(sig('.')), keyOfSig(sig('1')));
  // (the notes: what has this symmetry)
  assert.match(noteOf(sig('.')), /the letter F, a hand/);
  assert.match(noteOf(sig('*.')), /^Bilateral symmetry/);
  assert.match(noteOf(sig('2.')), /a pinwheel of two blades, and of the letters N, S and Z/);
  assert.match(noteOf(sig('5.')), /^The symmetry of a pinwheel of five blades\. The rosettes are all the finite groups of motions of the plane/);
  assert.match(noteOf(sig('*4.')), /^The symmetry of a square: what two mirrors show that meet at 45°, as in a kaleidoscope\./);
  assert.match(noteOf(sig('*3.')), /an equilateral triangle: what two mirrors show that meet at 60°/);
  assert.match(noteOf(sig('*2.')), /a rectangle: what two mirrors show that meet at 90°/);
  assert.match(noteOf(sig('*7.')), /a regular polygon of seven sides: what two mirrors show that meet at about 25\.7°/);
  // (every rosette there is: its words are whole sentences, and the page's status line has room for them)
  for (let n = 1; n <= 99; n++) for (const mirror of [false, true]) {
    const r = rosetteSig(n, mirror), d = describe(r), what = sigTextOf(r);
    for (const s of [d.name, d.geometry, d.parting, d.note]) { assert.ok(typeof s === 'string' && s.length > 20 && /[.)]$/.test(s), `${what}: ${s}`); assert.doesNotMatch(s, /undefined|NaN|\bnull\b| {2}/, what); }
    const status = `${d.name.replace(/\.+$/, '')}. ${d.parting}`;
    assert.ok(status.length <= 155, `${what}: the status line is ${status.length} characters`);
    assert.doesNotMatch(d.name + d.geometry + d.note, /\barea\b/i, `${what}: nothing of the area`);
  }
});

// ----------------------------------------------------------------------------------------------- the catalog's figures
test('the catalog\'s figure of a rosette has that rosette\'s symmetries', () => {
  const nums = (d) => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  // With mirrors: a flower of n petals. Its path is absolute moves and curves, so its numbers are points; the set of
  // them must come back under a turn / n about the middle (12, 12) and under the upright mirror, and under no finer turn.
  const pointsOf = (d) => { const v = nums(d), out = []; for (let i = 0; i + 1 < v.length; i += 2) out.push([v[i], v[i + 1]]); return out; };
  // (a sign's numbers are written to one decimal: a point and its image may each be 0.07 off)
  const keeps = (pts, g, eps = 0.16) => pts.every((p) => { const q = g(p); return pts.some((r) => Math.hypot(r[0] - q[0], r[1] - q[1]) < eps); });
  const turn = (a) => ([x, y]) => [12 + (x - 12) * Math.cos(a) - (y - 12) * Math.sin(a), 12 + (x - 12) * Math.sin(a) + (y - 12) * Math.cos(a)];
  const flip = ([x, y]) => [24 - x, y];
  for (const n of [2, 3, 4, 5, 6, 8, 12]) {
    const shapes = roseOf(`*${n >= 10 ? `(${n})` : n}.`);
    assert.equal(shapes.length, 1, `∗${n}•: one flower`);
    assert.equal(shapes[0][1].fill, 'currentColor');
    const d = shapes[0][1].d, pts = pointsOf(d);
    assert.equal((d.match(/M/g) || []).length, n, `∗${n}•: ${n} petals`);
    assert.doesNotMatch(d, /[a-z]/, 'absolute commands only (the numbers are points)');
    assert.ok(keeps(pts, turn((2 * Math.PI) / n)), `∗${n}•: a turn / ${n} brings it back`);
    assert.ok(keeps(pts, flip), `∗${n}•: the upright mirror keeps it`);
    assert.ok(!keeps(pts, turn(Math.PI / n)), `∗${n}•: half of that turn does not`);
    for (const [x, y] of pts) assert.ok(x >= 1.5 && x <= 22.5 && y >= 1.5 && y <= 22.5, `∗${n}•: inside its square (${x}, ${y})`);
  }
  // With turns only: n commas, each the last one turned by a turn / n about the middle, and nothing else changed. The
  // comma is the book's mark of no turn, a figure no mirror keeps.
  const comma = SIGNS.turn1[0][1].d;
  for (const n of [2, 3, 4, 5, 6, 7, 12]) {
    const shapes = roseOf(`${n >= 10 ? `(${n})` : n}.`);
    assert.equal(shapes.length, n, `${n}•: ${n} commas`);
    const rest = new Set();
    shapes.forEach(([tag, a], k) => {
      assert.equal(tag, 'path');
      assert.equal(a.d, comma, `${n}•: every one is the comma`);
      const mt = /^rotate\((-?[\d.]+) 12 12\) (.*)$/.exec(a.transform);
      assert.ok(mt, a.transform);
      assert.ok(Math.abs(Number(mt[1]) - (360 * k) / n) < 0.006, `${n}•: comma ${k} is turned by ${k}/${n} of a turn`);
      rest.add(mt[2]);
    });
    assert.equal(rest.size, 1, `${n}•: they differ by their turn alone`);
  }
  // The two with no turn: one comma for the plain plane, a heart for the one mirror.
  assert.deepEqual(roseOf('.'), SIGNS.turn1);
  assert.equal(roseOf('*.').length, 1);
  assert.match(roseOf('*.')[0][1].d, /^M12 /);
  // The signs by name, as the cards and the catalog ask for them.
  for (const t of ['.', '*.', '2.', '5.', '*5.', '(12).']) assert.match(signSvg('rose:' + t), /^<svg[^>]*aria-hidden="true"/, t);
  assert.notEqual(signSvg('rose:5.'), signSvg('rose:*5.'));
  assert.notEqual(signSvg('rose:5.'), signSvg('rose:6.'));
  // The kind's own sign is a flower of five petals (five: the turn no wallpaper has), and its tray's a pentagon.
  assert.equal(LOOKS.rosettes.sign, 'rose');
  assert.equal(SIGNS.rose[0][1].d, petalsPath(5, 9.6));
  assert.equal((SIGNS.rose[0][1].d.match(/M/g) || []).length, 5);
  assert.ok(keeps(pointsOf(SIGNS.rose[0][1].d), turn((2 * Math.PI) / 5)) && keeps(pointsOf(SIGNS.rose[0][1].d), flip));
  const pent = pointsOf(SIGNS.turn5[0][1].d);
  assert.equal(pent.length, 5, 'a pentagon');
});

// --------------------------------------------------------- a rosette kept by its point: the hand's turn, and the fence
// (rosette-lock.test.js until Sun 13 Dec 2026. Its helpers stay with its tests in this block: its `near` asserts,
// where this file's `near` above only says yes or no.)
// His note of Sun 6 Dec 2026, 16:00: "The rosette, uh, navigation improved, but I still want to keep the center in the
// center. So navigation gestures should work, but, uh, still have a rigid locking in the center, but we can rotate
// around that point still". A rosette is kept by its point: the point stands in the middle of the picture, and what
// the hand does is made into a turn about it and a zoom about it. These are the rules of that, apart from the page.
{
  const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} for ${b}`);
  /** Where a view puts a rosette's point. */
  const pointOf = (V) => { const c = 0.5 * ROSETTE_CELL; return [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5]]; };
  const modelOf = (text) => { const r = parseSignature(text); assert.ok(r && !r.error, `${text} is read`); return makeModel(r); };

  test('every rosette is kept by its point, but the plain plane', () => {
    for (const key of ['2.', '3.', '5.', '12.', '*.', '*2.', '*3.', '*6.']) assert.equal(rosetteLocked(key), true, key);
    assert.equal(rosetteLocked('.'), false, 'the plain plane has no point of its own');
    for (const key of ['', '2222', '*632', 'ii', null, undefined, '5', '*']) assert.equal(rosetteLocked(key), false, String(key));
  });

  test('one finger: the picture turns by the angle the finger goes round the point, to the hair', () => {
    // (a finger that goes round the point at any distance, in steps of any size up to a quarter turn: the turns add
    // up to the angle it went round)
    for (const R of [0.3, 1, 2.7]) for (const step of [0.01, 0.2, 0.9, Math.PI / 2]) for (const sign of [1, -1]) {
      let a = 0.4, turned = 0;
      for (let k = 0; k < 7; k++) {
        const b = a + sign * step, hx = R * Math.cos(b), hy = R * Math.sin(b);
        turned += rosetteTurn(hx, hy, hx - R * Math.cos(a), hy - R * Math.sin(a));
        a = b;
      }
      near(turned, sign * 7 * step, 1e-12, `R ${R}, steps of ${step}`);
    }
    // (and a finger that goes any way at all, out and in as it goes round, in steps of any size: the turns add up to
    // the angle it is seen to have gone round, from the point; back where it began, to nothing)
    {
      const at = (k) => { const a = 0.3 + 0.37 * k, R = 1 + 0.6 * Math.sin(1.7 * k); return [R * Math.cos(a), R * Math.sin(a)]; };
      let turned = 0, was = at(0);
      for (let k = 1; k <= 9; k++) { const p = at(k); turned += rosetteTurn(p[0], p[1], p[0] - was[0], p[1] - was[1]); was = p; }
      near(turned, 0.37 * 9, 1e-12, 'out and in as it goes round');
      // (a loop that does not go round the point: out, across, in and back)
      const loop = [[1, 0], [2.2, 0.3], [1.9, 1.4], [0.8, 1.1], [1.3, 0.5], [1, 0]];
      let sum = 0;
      for (let k = 1; k < loop.length; k++) sum += rosetteTurn(loop[k][0], loop[k][1], loop[k][0] - loop[k - 1][0], loop[k][1] - loop[k - 1][1]);
      near(sum, 0, 1e-12, 'a loop beside the point');
    }
    // (counter-clockwise where y is up: a hand on the right going up, one on the top going left)
    assert.ok(rosetteTurn(1, 0.05, 0, 0.1) > 0, 'right side, going up');
    assert.ok(rosetteTurn(-0.05, 1, -0.1, 0) > 0, 'top, going left');
    assert.ok(rosetteTurn(1, -0.05, 0, -0.1) < 0, 'right side, going down');
  });

  test('a finger that goes straight out from the point, in towards it, or through it, turns nothing', () => {
    near(rosetteTurn(2, 0, 1, 0), 0, 1e-15, 'out along a ray');
    near(rosetteTurn(0.6, 0.8, -0.3, -0.4), 0, 1e-15, 'in along a ray');
    // (through the point, in steps: in on one side and out on the other)
    let turned = 0;
    for (let x = -0.9; x < 1; x += 0.1) turned += rosetteTurn(x + 0.1, 0, 0.1, 0, 0, 0.2);
    near(turned, 0, 1e-12, 'through the point');
    // (and a straight line that passes the point at a distance turns the picture by the angle it is seen under from
    // the point: here from 45 degrees before to 45 degrees after)
    let seen = 0;
    for (let k = 0; k < 200; k++) { const x = -1 + (k + 1) / 100; seen += rosetteTurn(x, -1, 0.01, 0); }
    near(seen, Math.PI / 2, 1e-12, 'a line passing at a distance');
    // (the same line in four strokes)
    near(rosetteTurn(-0.5, -1, 0.5, 0) + rosetteTurn(0, -1, 0.5, 0) + rosetteTurn(0.5, -1, 0.5, 0) + rosetteTurn(1, -1, 0.5, 0), Math.PI / 2, 1e-12, 'the line in four strokes');
  });

  test('the grip: nearer the point than a fingertip the hand turns the picture as if it were that far out', () => {
    // (out of the grip it changes nothing)
    assert.equal(rosetteTurn(1, 0.02, 0, 0.04, 0, 0.3), rosetteTurn(1, 0.02, 0, 0.04, 0, 0));
    // (inside: a move of 0.01 across, a hair from the point, turns by about 0.01 over the grip squared times the arm,
    // and never spins the picture; with no grip it would be a quarter turn and more)
    const held = rosetteTurn(0.005, 0.005, 0, 0.01, 0, 0.3), bare = rosetteTurn(0.005, 0.005, 0, 0.01, 0, 0);
    assert.ok(Math.abs(held) < 0.001 && Math.abs(bare) > 1.5, `${held} held, ${bare} bare`);
    // (how much it takes off: at half the grip's width from the point the picture turns a quarter as far as the hand
    // goes round the point, and at a quarter of it a sixteenth: the hand's arm is counted as the grip's)
    near(rosetteTurn(0.1, 0, 0, 0.01, 0, 0.2), 0.1 * 0.25, 1e-4, 'at half the grip');
    near(rosetteTurn(0, -0.05, 0.004, 0, 0, 0.2), 0.08 / 16, 1e-4, 'at a quarter of the grip');
    // (and at the grip's edge the two rules meet: nothing jumps as the hand comes in)
    near(rosetteTurn(0.2 - 1e-9, 0, 0, 0.01, 0, 0.2), rosetteTurn(0.2 + 1e-9, 0, 0, 0.01, 0, 0.2), 1e-7, 'at the edge of the grip');
    // (the hand on the point itself, with no grip: no turn, and no number that is not one)
    assert.equal(rosetteTurn(0, 0, 0, 0), 0);
    assert.equal(rosetteTurn(NaN, 0, 1, 0), 0);
    // (no move of the hand, however wild, turns the picture half-way round at one stroke)
    for (const [hx, hy, dx, dy] of [[1e-9, 0, 0, 5], [0.001, 0.001, -3, 3], [5, 5, -10, -10.001]]) assert.ok(Math.abs(rosetteTurn(hx, hy, dx, dy)) < Math.PI, 'bounded');
  });

  test('two fingers: the slide of the place between them and their turn about each other make up the best turn about the point', () => {
    // The fit, done here the long way: the turn about the point that is nearest (least squares) to what the two
    // fingers did, each finger's move taken across its own arm.
    const fit = (f1, f2, d1, d2) => (f1[0] * d1[1] - f1[1] * d1[0] + f2[0] * d2[1] - f2[1] * d2[0]) / (f1[0] ** 2 + f1[1] ** 2 + f2[0] ** 2 + f2[1] ** 2);
    const cases = [
      // [the place between the fingers, half of the line between them (a vector), the slide of that place, the turn of the line]
      [[1.2, 0.3], [0.25, 0.1], [0.004, -0.007], 0.006],
      [[0, 0], [0.4, 0], [0, 0], 0.01],                  // (about the point: a pure turn)
      [[2, 0], [0.3, 0], [0, 0.01], 0],                  // (side by side: a pure slide)
      [[0.5, 0.5], [0.5, 0.5], [-0.002, 0.002], 0.004],  // (one finger on the point, the other going round it)
      [[-0.7, 1.1], [0.1, -0.3], [0.003, 0.003], -0.008],
    ];
    for (const [mid, u, dm, da] of cases) {
      const r = Math.hypot(u[0], u[1]);
      // (the fingers before and after: the line between them turned by da about its middle, which slid by dm)
      const c = Math.cos(da), s = Math.sin(da), v = [c * u[0] - s * u[1], s * u[0] + c * u[1]];
      const before = [[mid[0] - dm[0] + u[0], mid[1] - dm[1] + u[1]], [mid[0] - dm[0] - u[0], mid[1] - dm[1] - u[1]]];
      const after = [[mid[0] + v[0], mid[1] + v[1]], [mid[0] - v[0], mid[1] - v[1]]];
      const half = (i) => [(before[i][0] + after[i][0]) / 2, (before[i][1] + after[i][1]) / 2], gone = (i) => [after[i][0] - before[i][0], after[i][1] - before[i][1]];
      const want = fit(half(0), half(1), gone(0), gone(1));
      const got = rosetteTurn(mid[0], mid[1], dm[0], dm[1], r) + da * rosetteShare(mid[0] - dm[0] / 2, mid[1] - dm[1] / 2, r);
      near(got, want, 2e-5, `between ${mid}, apart ${2 * r}`);
    }
  });

  test('the share of two fingers\' turn about each other', () => {
    assert.equal(rosetteShare(0, 0, 0.3), 1, 'about the point: all of it');
    assert.equal(rosetteShare(0.7, -0.2, 0), 1, 'one finger, a trackpad\'s twist, a key: all of it');
    near(rosetteShare(0.3, 0, 0.3), 0.5, 1e-15, 'one finger on the point: the place between them is as far from it as either finger from that place');
    near(rosetteShare(1.5, 0, 0.5), 0.1, 1e-15, 'far off the point: a tenth');
    assert.ok(rosetteShare(3, 4, 0.1) < 0.001, 'very far: next to none');
    assert.equal(rosetteShare(NaN, 0, 0.3), 1);
  });

  test('the fence holds a kept rosette\'s point in the middle of the picture, and the plain plane on its leash', () => {
    const view = (a, x, y) => { const c = Math.cos(a), s = Math.sin(a), h = 0.5 * ROSETTE_CELL; return [c, -s, x - (c * h - s * h), s, c, y - (s * h + c * h), 0, 0, 1]; };
    for (const sig of ['5.', '*3.', '2.', '*.']) {
      const m = modelOf(sig);
      assert.ok(m && m.st.rosette, sig);
      // (as it opens, the point is in the middle, and the fence has nothing to do)
      const p0 = pointOf(m.st.view);
      assert.ok(Math.hypot(p0[0], p0[1]) < 1e-12, `${sig} opens with its point in the middle`);
      assert.equal(fenceEuclid(m.st), null, `${sig}: nothing to hold`);
      // (wherever a view would put the point, a hair off or far, it is brought to the middle; the turn is kept)
      for (const [a, x, y] of [[0.3, 0.001, 0], [1.1, 0.4, -0.7], [-2, 5, 9], [0, ROSETTE_REACH * 0.5, 0]]) {
        m.st.view = view(a, x, y);
        const held = fenceEuclid(m.st);
        assert.ok(held, `${sig}: held from ${x}, ${y}`);
        const p = pointOf(m.st.view);
        assert.ok(Math.hypot(p[0], p[1]) < 1e-12, `${sig}: the point is in the middle, ${p}`);
        near(Math.atan2(m.st.view[3], m.st.view[0]), Math.atan2(Math.sin(a), Math.cos(a)), 1e-12, `${sig}: the turn stays`);
      }
    }
    // (the plain plane: free inside its leash, held at its end)
    const m = modelOf('.');
    m.st.view = view(0.2, 0.5 * ROSETTE_REACH, 0);
    assert.equal(fenceEuclid(m.st), null, 'the plain plane inside its leash is left where it is');
    m.st.view = view(0.2, 3 * ROSETTE_REACH, 4 * ROSETTE_REACH);
    assert.ok(fenceEuclid(m.st));
    const p = pointOf(m.st.view);
    near(Math.hypot(p[0], p[1]), ROSETTE_REACH, 1e-9, 'the plain plane at the end of its leash');
    near(p[1] / p[0], 4 / 3, 1e-9, 'on the line it was pulled along');
    // (rosetteHold itself, with no leash at all: the middle)
    assert.deepEqual(rosetteHold(0.4, -0.2, 0).map((v) => Math.abs(v)), [0, 0]);
  });
}
