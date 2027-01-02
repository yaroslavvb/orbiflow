// One name for each generator of a surface, wherever one is chosen or shown (gen-names.js), and the one chip that
// draws it (gen-chip.js).
//
// His words, typed Thu 17 Dec 2026: "I kind of like the generators chosen in the Fenchel–Nielsen. When I'm selecting
// where to center or what to orbit around, I should use the same names everywhere, similar names and similar styles
// when showing." And spoken that morning, 11:05: "the generator terminology is not consistent ... so I have mirror P,
// rotation Q, etc., so maybe reuse those terms."
//
// The class is every surface the page can show and every set of its generators, so the table below goes over the
// three geometries and every kind of feature: cone points, mirrors' corners (finite and at infinity), cusps, handles,
// funnels, mirrors with and without corners, crosscaps, friezes and rosettes.

import test from 'node:test';
import assert from 'node:assert/strict';

import { cutsOf, decode, encode, makeModel, pan, parseSignature, refresh, setLen, setTw, settle } from '../src/model.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { seenIso } from '../src/play-iso.js';
import { tcGroup, tcGenSets } from '../src/tc-kernel.js';
import { createGenNamer, namedPlaces, namesOf, tellApart, wordName, placeIcon, handleName, KIND_WORDS, TITLES } from '../src/gen-names.js';
import { genChipHtml, genIconHtml, genChipEl } from '../src/gen-chip.js';
import { FAMOUS } from '../src/famous-data.js';
import { createTcLook } from '../src/tc-look.js';
import { panelHtml } from '../src/tc-panel.js';
import { genLabel } from '../src/tc-marks.js';
import { elsewhere } from './_tc-lists.js';
import { rng } from './support.js';
import { tcClear, tcFresh, tcSet } from '../src/tc-store.js';
import { catalog } from '../mini/catalog.js';
import { motionName, motionTitle } from '../mini/names.js';
import { surface } from '../mini/surface.js';

/** The surface's places, and the names of every set of its generators, with the view as `move` leaves it. */
function namesAt(sig, move = null) {
  const m = makeModel(sig);
  if (move) move(m);
  return namesIn(m);
}
function namesIn(m) {
  const d = baseFluidDomain(m), grp = tcGroup(d), sets = tcGenSets(d);
  const namer = createGenNamer(m, d, grp.p0);
  const named = (sets && sets.length ? sets : [grp.std]).map((set) => namesOf(namer, set));
  return { m, grp, sets, namer, named, places: namedPlaces(m), labels: named.map((set) => set.map((n) => n.label)) };
}

// [signature, the places of Reload's list, the names of each set of generators (the standard one first)]
const TABLE = [
  // the hyperbolic plane
  ['*642', ['∗6', '∗4', '∗2'], [['∗6–∗4', '∗6–∗2', '∗4–∗2']]],
  ['*2223', ['∗2₁', '∗2₂', '∗2₃', '∗3'], [['∗2₁–∗3', '∗2₁–∗2₂', '∗2₃–∗3', '∗2₂–∗2₃'], ['∗2₁–∗2₂', '∗2₃–∗3', 'Translation']]],
  ['23*', ['P2', 'Q3', '∗'], [['∗', 'Q3', 'P2'], ['Glide reflection 1', 'Glide reflection 2']]],
  ['3333', ['P3', 'Q3', 'R3', 'S3'], [['P3', 'Q3', 'S3']]],
  ['237', ['P2', 'Q3', 'R7'], [['R7', 'Q3']]],
  ['2223', ['P2', 'Q2', 'R2', 'S3'], [['S3', 'P2', 'Q2'], ['Translation 1', 'Translation 2']]],
  ['23i', ['P2', 'Q3', 'R∞'], [['Q3', 'P2']]],
  ['*238', ['∗2', '∗3', '∗8'], [['∗2–∗8', '∗3–∗8', '∗2–∗3'], ['∗2–∗3', '∗8']]],
  ['*23i', ['∗2', '∗3', '∗∞'], [['∗2–∗∞', '∗3–∗∞', '∗2–∗3'], ['∗2–∗3', '∗∞']]],
  ['*33i', ['∗3₁', '∗3₂', '∗∞'], [['∗3₁–∗∞', '∗3₂–∗∞', '∗3₁–∗3₂']]],
  ['o22', ['P2', 'Q2', 'o⁻', 'o⁺'], [['Q2', 'o', 'Translation']]],
  ['o33', ['P3', 'Q3', 'o⁻', 'o⁺'], [['Q3', 'o', 'Translation']]],
  ['oo', ['o₁⁻', 'o₁⁺', 'o₂⁻', 'o₂⁺'], [['o₁', 'o₂', 'Translation 1', 'Translation 2']]],
  ['of', ['o⁻', 'o⁺', 'f'], [['Translation', 'o']]],
  ['off', ['o⁻', 'o⁺', 'f₁', 'f₂'], [['o', 'Translation', 'f₂']]],
  ['222f', ['P2', 'Q2', 'R2', 'f'], [['P2', 'Q2', 'R2']]],
  ['ff', ['f₁', 'f₂'], [['f₁']]],
  ['23x', ['P2', 'Q3', '×'], [['Q3', 'Glide reflection']]],
  ['o*', ['o⁻', 'o⁺', '∗'], [['∗', 'Translation', 'o']]],
  ['2*23', ['P2', '∗2', '∗3'], [['∗2–∗3', '∗2–∗3′', 'P2'], ['∗2–∗3', 'Glide reflection']]],
  ['2*34', ['P2', '∗3', '∗4'], [['∗3–∗4', '∗3–∗4′', 'P2']]],
  ['*2*3', ['∗2', '∗3'], [['∗', '∗′', 'Translation']]],
  ['2f*', ['P2', 'f', '∗'], [['∗', 'P2', 'f']]],
  ['ii*', ['P∞', 'Q∞', '∗'], [['∗', 'P∞', 'Q∞']]],
  ['**x', ['∗₁', '∗₂', '×'], [['∗₁', '∗₂', '×', 'Translation']]],
  ['o*23', ['o⁻', 'o⁺', '∗2', '∗3'], [['∗2–∗3', '∗2–∗3′', '∗2–∗3″', 'Translation', 'o']]],
  // the plane: wallpapers
  ['2222', ['P2', 'Q2', 'R2', 'S2'], [['Q2', 'P2', 'R2']]],
  ['442', ['P4', 'Q4', 'R2'], [['Q4', 'P4']]],
  ['632', ['P6', 'Q3', 'R2'], [['P6', 'Q3']]],
  ['333', ['P3', 'Q3', 'R3'], [['Q3', 'P3']]],
  ['*632', ['∗6', '∗3', '∗2'], [['∗6–∗3', '∗6–∗2', '∗3–∗2'], ['∗3–∗2', '∗6']]],
  ['*442', ['∗4₁', '∗4₂', '∗2'], [['∗4₁–∗4₂', '∗4₂–∗2', '∗4₁–∗2']]],
  ['*333', ['∗3₁', '∗3₂', '∗3₃'], [['∗3₁–∗3₂', '∗3₂–∗3₃', '∗3₁–∗3₃']]],
  ['*2222', ['∗2₁', '∗2₂', '∗2₃', '∗2₄'], [['∗2₁–∗2₂', '∗2₂–∗2₃', '∗2₁–∗2₄', '∗2₃–∗2₄']]],
  ['2*22', ['P2', '∗2₁', '∗2₂'], [['∗2₁–∗2₂', '∗2₁–∗2₂′', 'P2']]],
  ['4*2', ['P4', '∗2'], [['∗', 'P4']]],
  ['22*', ['P2', 'Q2', '∗'], [['∗', 'Q2', 'P2']]],
  ['**', ['∗₁', '∗₂'], [['∗₂', '∗₁', 'Translation']]],
  ['*x', ['∗', '×'], [['∗', '×']]],
  ['22x', ['P2', 'Q2', '×'], [['Q2', '×']]],
  ['xx', ['×₁', '×₂'], [['×₂', '×₁']]],
  ['o', ['o⁻', 'o⁺'], [['o', 'Translation']]],
  // the plane: friezes and rosettes
  ['ii', [], [['Translation']]],
  ['22i', ['P2', 'Q2'], [['Q2', 'P2']]],
  ['2*i', ['P2', '∗'], [['∗', 'P2']]],
  ['*22i', ['∗2₁', '∗2₂'], [['∗', '∗′', '∗2₁–∗2₂']]],
  ['*ii', ['∗'], [['∗', '∗′']]],
  ['ix', ['×'], [['×']]],
  ['5.', ['P5'], [['P5']]],
  ['*3.', ['∗3'], [['∗', '∗′']]],
  // the sphere
  ['532', ['P5', 'Q3', 'R2'], [['P5', 'Q3']]],
  ['432', ['P4', 'Q3', 'R2'], [['P4', 'Q3']]],
  ['332', ['P3', 'Q3', 'R2'], [['P3', 'Q3']]],
  ['33', ['P3', 'Q3'], [['P3']]],
  ['222', ['P2', 'Q2', 'R2'], [['P2', 'Q2']]],
  ['*532', ['∗5', '∗3', '∗2'], [['∗3–∗2', '∗5–∗2', '∗5–∗3'], ['∗3–∗2', '∗5']]],
  ['*432', ['∗4', '∗3', '∗2'], [['∗3–∗2', '∗4–∗3', '∗4–∗2'], ['∗3–∗2', '∗4']]],
  ['*332', ['∗3₁', '∗3₂', '∗2'], [['∗3₁–∗2', '∗3₁–∗3₂', '∗3₂–∗2'], ['∗3₁–∗2', '∗3₁']]],
  ['*22', ['∗2₁', '∗2₂'], [['∗2₁–∗2₂', '∗2₁–∗2₂′']]],
  ['*33', ['∗3₁', '∗3₂'], [['∗3₁–∗3₂', '∗3₁–∗3₂′']]],
  ['3*2', ['P3', '∗2'], [['∗', 'P3']]],
  ['2*3', ['P2', '∗3'], [['∗', 'P2']]],
  ['3*', ['P3', '∗'], [['∗', 'P3'], ['Rotoreflection']]],
  ['*', ['∗'], [['∗']]],
  ['x', ['×'], [['×']]],
  ['3x', ['P3', '×'], [['×']]],
];

test('every generator has the name of the feature it belongs to, as the cut cards name the feature (64 surfaces, every set of generators)', () => {
  for (const [sig, places, sets] of TABLE) {
    const got = namesAt(sig);
    assert.deepEqual(got.places.map((p) => p.label), places, `${sig}: the places Reload lists`);
    assert.deepEqual(got.labels, sets, `${sig}: the names of its generators`);
  }
});

test('a name is the surface\'s and not the view\'s: it is the same wherever the picture has been moved to', () => {
  const sh = (d) => [Math.sinh(d), Math.cosh(d)];
  const moves = {
    H: [
      (m) => pan(m, [sh(0.7)[0], 0, sh(0.7)[1]], [0, 0, 1]),
      (m) => pan(m, [sh(2.3)[0] * 0.6, sh(2.3)[0] * 0.8, sh(2.3)[1]], [0, 0, 1]),
      (m) => { for (let i = 0; i < 6; i++) pan(m, [sh(1.1)[0] * Math.cos(i), sh(1.1)[0] * Math.sin(i), sh(1.1)[1]], [0, 0, 1]); },
    ],
    E: [(m) => pan(m, [0.37, -0.21], [0, 0]), (m) => pan(m, [5.3, 7.9], [0, 0]), (m) => pan(m, [-31.7, 12.2], [0, 0])],
    // (a frieze's picture is kept on its strip by the page: it goes along it only)
    F: [(m) => pan(m, [0.37, 0], [0, 0]), (m) => pan(m, [5.3, 0], [0, 0]), (m) => pan(m, [-31.7, 0], [0, 0])],
    S: [(m) => pan(m, [Math.sin(0.5), 0, Math.cos(0.5)], [0, 0, 1]), (m) => pan(m, [0.6, 0.64, 0.48], [0, 0, 1]), (m) => pan(m, [0, -0.8, -0.6], [0, 0, 1])],
  };
  for (const [sig, , sets] of TABLE) {
    const m0 = makeModel(sig), list = m0.kind === 'E' && m0.st.frieze ? moves.F : moves[m0.kind];
    list.forEach((move, i) => assert.deepEqual(namesAt(sig, move).labels, sets, `${sig}: after move ${i + 1}`));
  }
});

// [a surface that one may type, the names of its usual set]: its far mirrors stand five to fourteen units off, and a side of one may be eleven units long
const TYPED = [
  ['(12)*498', '∗4–∗8 ∗9–∗8 ∗4–∗9 P(12)'],
  ['774*94', '∗9–∗4 ∗9–∗4′ ∗9–∗4″ Q7 P7 R4'],
  ['*7*3722x', '∗ ∗3–∗2₂ ∗3–∗2₂′ ∗2₁–∗2₂ ∗7₂–∗2₁ ∗3–∗7₂ × Translation'],
  ['*(12)449*23', '∗(12)–∗4₁ ∗(12)–∗9 ∗4₁–∗4₂ ∗4₂–∗9 ∗2–∗3 ∗2–∗3′ Translation ∗2–∗3″'],
  ['o4*23*47xx', '∗2–∗3 ∗4–∗7 ∗2–∗3′ ∗4–∗7′ P4 ×₁ ×₂ o Translation 1 Translation 2 Translation 3 Translation 4'],
  ['*4243*8348', '∗4₁–∗2 ∗4₁–∗3₁ ∗2–∗4₂ ∗4₂–∗3₁ ∗8₁–∗8₂ Translation ∗4₃–∗8₂ ∗4₃–∗8₂′ ∗3₂–∗4₃ ∗8₁–∗3₂'],
  ['2iff*97', '∗9–∗7 ∗9–∗7′ P2 Q∞ Translation f₂'],
  ['*68*ii3', '∗6–∗8 ∗6–∗8′ ∗∞₁–∗3 Translation ∗∞₂–∗3 ∗∞₁–∗∞₂'],
];
test('far generators have the names of their features too, wherever a hand has carried the picture, in every browser, and while a slider is ahead of the piece', () => {
  // (until Wed 30 Dec 2026 the marks that tell a name were looked for as far as six units from the middle of the picture. Of 400 closed surfaces by names that one may type 150 had other names after a hand, so the page that a link opens called
  //  the generators otherwise than the page that made it, and ∗ was said of a mirror with several corners of which one was seen. And in the picture ten mirrors in a thousand were taken for glides: Play took the next one then)
  const wrong = [], lot = rng(12), namesOn = (m, d) => { const grp = tcGroup(d); return namesOf(createGenNamer(m, d, grp.p0), grp.std).map((n) => n.label).join(' '); };
  const kindOf = ({ type, order, length }) => [type, order || '', length ? length.toFixed(4) : ''].join(' ');
  for (const [sig, names] of TYPED) {
    const m = makeModel(parseSignature(sig)), d = baseFluidDomain(m), P = () => picToDomMatrix(m, d), own = tcGroup(d).std.map((g) => kindOf(g.what)).join();
    const look = (when, got) => { if (got !== names) wrong.push(`${sig} ${when}: ${got}`); };
    look('as it opens', namesOn(m, d));
    for (const seed of [1, 2, 3]) look('elsewhere', elsewhere(seed, () => { const there = makeModel(parseSignature(sig)); return namesOn(there, baseFluidDomain(there)); }, 2));
    for (let i = 0; i < 6; i++) {
      const r = 0.8 * lot(), a = 6.3 * lot();
      pan(m, [r * Math.cos(a), r * Math.sin(a)], [0, 0]); settle(m);
      look(`after ${i + 1} hands`, namesOn(m, d));
      const seen = tcGroup(d).std.map((g) => kindOf(seenIso(m, P(), g.M))).join();
      if (seen !== own) wrong.push(`${sig}, in the picture: ${seen}; and they are ${own}`);
    }
    const [{ id, len }] = cutsOf(m); setLen(m, id, 1.02 * len, true); refresh(m);
    look('as the slider is ahead', namesOn(m, d));
  }
  assert.deepEqual(wrong, []);
});

// (a long torus with a twist has two slides that are shorter than its waist, and then neither row is o)
test('and in the page that the surface\'s own address opens; and on a torus the slide round its waist is o, whatever its sides, where it is one of the two', () => {
  for (const [sig, , sets] of TABLE) assert.deepEqual(namesIn(decode(encode(makeModel(sig)))).labels, sets, sig);
  for (const [len, tw] of [[1.5, 0], [1.3, 0], [1.41421, 0.1], [1.2, 0.5], [1.9, 0], [0.9, 0.25]]) {
    const { labels: [names], grp } = namesAt('o', (m) => { const [{ id }] = cutsOf(m); setLen(m, id, len, true); setTw(m, id, tw, true); refresh(m); });
    assert.deepEqual([...names].sort(), ['Translation', 'o'], `sides ${len}, twist ${tw}`);
    const goes = grp.std[names.indexOf('o')].what.length;
    assert.ok(Math.abs(goes - len) < 1e-9, `sides ${len}, twist ${tw}: o goes ${goes}`);
  }
});

test('a name says which places it is of, and its mark is the feature\'s: a point\'s mark of its order, a bar between two corners in their two colours', () => {
  const idsOf = (got) => new Set(got.places.map((p) => p.id));
  for (const [sig] of TABLE) {
    const got = namesAt(sig), ids = idsOf(got);
    for (const set of got.named) {
      for (const n of set) {
        assert.ok(n.label && Array.isArray(n.parts) && n.parts.map((q) => q.text).join('') === n.label, `${sig} ${n.label}: its parts spell its label`);
        assert.ok(n.icon && typeof n.icon.shape === 'string', `${sig} ${n.label}: it has a mark`);
        for (const e of n.ends) assert.ok(ids.has(e), `${sig} ${n.label}: ${e} is a place of the surface`);
        if (!n.ends.length) assert.match(n.label, /^(Mirror|Rotation|Rotoreflection|Translation|Glide reflection|Rotation about a cusp)( \d+)?$/, `${sig} ${n.label}: a generator of no feature is called what it is`);
      }
    }
  }
  const star = namesAt('*642').named[0][0];
  assert.deepEqual([star.kind, star.icon.shape, star.icon.colors.length, star.ends], ['mirror', 'mirror', 2, ['k0', 'k1']], '∗6–∗4 is the mirror between the corners ∗6 and ∗4');
  assert.notEqual(star.icon.colors[0], star.icon.colors[1], 'and its bar has the two corners\' colours');
  assert.deepEqual(star.parts.map((q) => q.text), ['∗6', '–', '∗4']);
  assert.equal(star.parts[0].color, star.icon.colors[0]);
  const turn = namesAt('3333').named[0][1];
  assert.deepEqual([turn.kind, turn.label, turn.icon.shape, turn.icon.order], ['turn', 'Q3', 'mark', 3], 'Q3 is the turn about the cone point Q3, drawn as a triangle');
  const cusp = namesAt('*23i').named[1][1];
  assert.deepEqual([cusp.kind, cusp.label, cusp.icon.shape], ['limit', '∗∞', 'ideal'], 'the turn about a corner at infinity has the corner\'s name');
  const waist = namesAt('o22').named[0][1];
  assert.deepEqual([waist.kind, waist.label, waist.icon.shape, waist.ends.length], ['slide', 'o', 'slide', 2], 'the slide round a handle\'s waist is the handle\'s, o: its two sides are o⁻ and o⁺');
  const cap = namesAt('22x').named[0][1];
  assert.deepEqual([cap.kind, cap.label, cap.icon.shape], ['glide', '×', 'glide'], 'the glide along a crosscap is the crosscap\'s');
});

test('names that are one another\'s are told apart by a mark, and a word is numbered where there are several', () => {
  const list = tellApart([{ label: 'A', parts: [{ text: 'A', color: null }] }, { label: 'B' }, { label: 'A', parts: [{ text: 'A', color: null }] }, { label: 'A' }]);
  assert.deepEqual(list.map((x) => x.label), ['A', 'B', 'A′', 'A″']);
  assert.deepEqual(list[2].parts.map((q) => q.text), ['A', '′']);
  assert.deepEqual([wordName('slide').label, wordName('slide', 2).label, wordName('glide', 1).label, wordName('roto').label, wordName('limit').label], ['Translation', 'Translation 2', 'Glide reflection 1', 'Rotoreflection', 'Rotation about a cusp']);
  assert.deepEqual([wordName('slide').n, wordName('slide', 2).n], [0, 2], 'the number is told by itself too');
  assert.deepEqual(wordName('turn', 0, 5).icon, { shape: 'mark', order: 5, colors: [] }, 'a turn of no feature still has its order\'s mark');
  assert.equal(wordName('mirror').ends.length, 0);
  assert.equal(handleName('o₁⁻'), 'o₁');
  assert.equal(handleName('o⁺'), 'o');
});

test('a place of Reload\'s list has the mark of the generator that is named after it', () => {
  const by = (sig) => Object.fromEntries(namedPlaces(makeModel(sig)).map((p) => [p.label, placeIcon(p).shape + (placeIcon(p).order || '')]));
  assert.deepEqual(by('*642'), { '∗6': 'mark6', '∗4': 'mark4', '∗2': 'mark2' });
  assert.deepEqual(by('23i'), { P2: 'mark2', Q3: 'mark3', 'R∞': 'ideal' });
  assert.deepEqual(by('o*'), { 'o⁻': 'slide', 'o⁺': 'slide', '∗': 'mirror' });
  assert.deepEqual(by('22x'), { P2: 'mark2', Q2: 'mark2', '×': 'glide' });
  assert.deepEqual(namedPlaces(makeModel('ii')), [], 'a strip with no feature has no place');
  assert.ok(!namedPlaces(makeModel('3333')).some((p) => p.kind === 'origin' || p.label === 'Origin'), 'and "Origin" is no place (his note of Thu 17 Dec 2026, 11:53)');
});

test('a place of Reload\'s list is called by the one name of its kind, on every surface of the book', () => {
  // (a corner at infinity was an "Ideal corner" on a triangle of mirrors and an "Ideal mirror corner" on a crown, until Sat 2 Jan 2027)
  for (const { ascii } of FAMOUS.entries) for (const p of namedPlaces(makeModel(ascii))) assert.equal(p.title, `${TITLES[p.kind]} ${p.label}`, `${ascii}: ${p.label}`);
});

test('the chip: the mark in the feature\'s colour and the name in it, as markup and as elements alike', () => {
  const star = namesAt('*642').named[0][0], html = genChipHtml(star);
  assert.match(html, /^<span class="gen-chip"><svg class="gen-ico" viewBox="-8 -8 16 16"/);
  assert.equal((html.match(/<path d="M0 -6\.2V0"|<path d="M0 0V6\.2"/g) || []).length, 2, 'a side\'s bar is two halves');
  assert.ok(html.includes(`<span style="color:${star.parts[0].color}">∗6</span>–<span style="color:${star.parts[2].color}">∗4</span>`), 'each corner is said in its own colour');
  assert.doesNotMatch(genIconHtml({ shape: 'mirror', colors: [] }), /M4\.6|M15\.4/, 'the mirror\'s mark is the bar alone (his note of Wed 16 Dec 2026, 13:59)');
  assert.match(genIconHtml({ shape: 'mark', order: 3, colors: ['#D55E00'] }), /style="color:#D55E00"[^>]*><path d="M/);
  assert.match(genIconHtml({ shape: 'mark', order: 12, colors: [] }), /fill-rule="evenodd"/);
  for (const shape of ['ideal', 'glide', 'slide', 'cut', 'turn', 'spot']) assert.match(genIconHtml({ shape, colors: [] }), /^<svg class="gen-ico"[\s\S]*<\/svg>$/, shape);
  // a colour or a name that is not one writes no markup of its own
  const bad = genChipHtml({ label: '<b>x</b>', parts: [{ text: '<b>x</b>', color: 'red" onload="x' }], icon: { shape: 'spot', colors: ['url(javascript:1)'] } });
  assert.ok(!/<b>|onload|javascript/.test(bad) && bad.includes('&lt;b&gt;x&lt;/b&gt;'), bad);
  assert.equal(genChipHtml(null), '');
  // the same chip as elements (Play's list and Reload's make it so)
  const made = [];
  const el = (tag) => { const e = { tag, children: [], attrs: {}, style: {}, className: '', textContent: '', setAttribute(k, v) { this.attrs[k] = String(v); }, appendChild(c) { this.children.push(c); return c; } }; made.push(e); return e; };
  const doc = { createElement: el, createElementNS: (ns, tag) => el(tag), createTextNode: (text) => ({ text }) };
  const chip = genChipEl(doc, star);
  assert.equal(chip.className, 'gen-chip');
  assert.equal(chip.children[0].tag, 'svg');
  assert.equal(chip.children[0].children.length, 2, 'two halves of the bar');
  const nameEl = chip.children[1];
  assert.equal(nameEl.className, 'gen-name');
  assert.deepEqual(nameEl.children.map((c) => c.textContent || c.text), ['∗6', '–', '∗4']);
  assert.equal(nameEl.children[0].style.color, star.parts[0].color);
});

// His note of Wed 23 Dec 2026, 11:01, at o∗∞∞ with the card open: "I have slide and I have translation, but I think they're
// both translations" (n-1223-110112). Two of its rows read "Slide translation" and "o translation". The class is the word
// for each kind of generator, on every surface and in every set.
test('n-1223-110112: a row of Time + Color says what its generator is once, by one word a kind, on every surface and in every set of generators', () => {
  const TYPED = ['o*ii', 'o3', 'o23', 'o*2', 'oo2', 'oo*', '22**', '3**', 'ff*', '3*', '5*', '7*', '4x2'];
  const plain = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ''), seen = new Map(), rowsOf = new Map();
  for (const sig of new Set([...FAMOUS.entries.map((e) => e.ascii), ...TYPED])) {
    const m = makeModel(sig);
    if (m.kind === 'B') continue;
    const base = baseFluidDomain(m), { look, countsOf } = createTcLook({ page: { view: { m } }, getBase: () => base });
    tcClear();
    const first = look();
    for (let set = 0; set < first.sets.length; set++) {
      tcSet({ ...tcFresh(), sig: first.sig, set });
      const v = look(), ctx = { dis: false, ...countsOf(v, false), plainTime: true, plainColor: true, draft: null, pinned: -1, noTime: false, whyNot: '', problem: '' };
      for (const tab of ['color', 'time']) {
        const rows = [...panelHtml(v, tab, ctx).html.matchAll(/<span class="tc-name" title="([^"]*)">([\s\S]*?)<\/span><span class="tc-what">([^<]*)<\/span>/g)].map(([, title, chip, what]) => ({ title, chip, name: plain(chip), what }));
        if (!rows.length) continue;   // (nothing to set in this half: the card has no rows)
        assert.equal(rows.length, v.gens.length, `${sig}, set ${set}, ${tab}: a row to a generator`);
        assert.equal(new Set(rows.map((r) => r.name + '|' + r.what)).size, rows.length, `${sig}, set ${set}, ${tab}: no two rows read alike: ${rows.map((r) => r.name + ' ' + r.what).join('; ')}`);
        rowsOf.set(`${sig} ${set}`, rows.map((r) => `${r.name} ${r.what}`.trim()));
        rows.forEach((r, i) => {
          const { what } = v.gens[i], nm = v.names[i], says = `${sig}, set ${set}, ${tab}: "${r.name}" "${r.what}", told as "${r.title}"`;
          const word = r.what.replace(/^\d+-fold /, '').replace(/ \d+$/, '');
          assert.equal(word, what.antipodal ? 'point reflection' : KIND_WORDS[what.type], says);
          assert.ok(r.chip.includes(genIconHtml(nm.icon)), `${says}: with its mark`);
          // (a generator of a feature has the feature's name; the others the mark alone, and their number after the word)
          if (nm.ends.length) assert.ok(r.name === nm.label && !/ \d+$/.test(r.what) && r.title === `${nm.label}: ${r.what} · right-click to center`, says);
          else assert.ok(r.name === '' && (nm.n ? r.what.endsWith(' ' + nm.n) : !/ \d+$/.test(r.what)) && r.title.toLowerCase() === `${r.what} · right-click to center`, says);
          seen.set(what.antipodal ? 'antipodal' : what.type, (seen.get(what.antipodal ? 'antipodal' : what.type) || 0) + 1);
        });
      }
    }
  }
  tcClear();
  assert.deepEqual(rowsOf.get('o*ii 0'), ['∗∞₁–∗∞₂ mirror', '∗∞₁–∗∞₂′ mirror', '∗∞₁–∗∞₂″ mirror', 'translation', 'o translation'], 'his own');
  assert.deepEqual(rowsOf.get('oo 0'), ['o₁ translation', 'o₂ translation', 'translation 1', 'translation 2']);
  assert.deepEqual(rowsOf.get('23* 1'), ['glide reflection 1', 'glide reflection 2']);
  assert.deepEqual([...seen.keys()].sort(), ['antipodal', 'glide', 'limit', 'mirror', 'roto', 'slide', 'turn'], `every kind was read: ${[...seen].map((x) => x.join(' ')).join(', ')}`);
});

test('n-1223-110112: Orbiflow Mini has the same word for each kind, on every surface of its catalog', () => {
  for (const type of Object.keys(KIND_WORDS)) assert.equal(motionName(type).label, wordName(type).label);
  const seen = new Set();
  for (const sig of catalog) for (const { what } of surface(sig).generators) {
    const { type, order } = what;
    assert.equal(motionTitle(what), genLabel({ type, order, antipodal: type === 'roto' && order === 2 }), sig);
    seen.add(type);
  }
  assert.deepEqual([...seen].sort(), Object.keys(KIND_WORDS).sort());
});
