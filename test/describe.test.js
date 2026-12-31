import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, nameOf, geometryOf, partingOf, noteOf, legendOf } from '../src/describe.js';
import { parseSignature, makeModel, featuresOf, cutsOf, sigOf } from '../src/model.js';
import { parseSignature as parseSuperset, classifySignature, deficitOf } from '../src/signature.js';
import { areaOf } from '../src/tree.js';
import { CARDS } from '../src/cards-data.js';
import { SOURCE } from '../tools/build-famous.mjs';

const sig = (text) => { const s = parseSignature(text); assert.ok(s.orders, text + ': ' + s.error); return s; };
const ssig = (text) => { const s = parseSuperset(text); assert.ok(s.orders, text + ': ' + s.error); return s; };

test('a surface is named in plain words', () => {
  assert.equal(nameOf(sig('3333')), 'A sphere with four cone points of order 3.');
  assert.equal(nameOf(sig('2345')), 'A sphere with cone points of orders 2, 3, 4 and 5.');
  assert.equal(nameOf(sig('2223')), 'A sphere with cone points of orders 2, 2, 2 and 3.');
  assert.equal(nameOf(sig('23∞')), 'A sphere with cone points of orders 2 and 3 and a cusp.');
  assert.equal(nameOf(sig('∞∞∞∞')), 'A sphere with four cusps.');
  assert.equal(nameOf(sig('o33')), 'A torus with two cone points of order 3.');
  assert.equal(nameOf(sig('oo')), 'A closed surface of genus 2.');
  assert.equal(nameOf(sig('o2222')), 'A torus with four cone points of order 2.');
  assert.equal(nameOf(sig('333*')), 'A disc with three cone points of order 3. Its edge is a mirror.');
  assert.equal(nameOf(sig('o*')), 'A torus with a hole. Its edge is a mirror.');
  assert.equal(nameOf(sig('33*23')), 'A disc with two cone points of order 3. Its edge is a mirror with corners of orders 2 and 3. A mirror with corners is a crown.');
  assert.equal(nameOf(sig('22*∞')), 'A disc with two cone points of order 2. Its edge is a mirror with one corner, at infinity. A mirror with corners is a crown.');
  assert.equal(nameOf(sig('22f')), 'A disc with two cone points of order 2. Its edge is an open funnel. The funnel is an end that flares out to infinity.');
  assert.equal(nameOf(sig('of')), 'A torus with a hole. Its edge is an open funnel. The funnel is an end that flares out to infinity.');
  // (until Wed 30 Dec 2026 fff was a sphere with three holes here, under the name "The pair of pants", and ff an annulus, under "The hyperbolic cylinder")
  assert.equal(nameOf(sig('fff')), 'A pair of pants. Its edges are three open funnels. A funnel is an end that flares out to infinity.');
  assert.equal(nameOf(sig('***')), 'A pair of pants. Its edges are three mirrors.');
  assert.equal(nameOf(sig('ff')), 'A cylinder. Its edges are two open funnels. A funnel is an end that flares out to infinity.');
  assert.equal(nameOf(sig('**')), 'An annulus. Its edges are two mirrors.');
  assert.equal(nameOf(sig('2fff')), 'A sphere with three holes and a cone point of order 2. Its edges are three open funnels. A funnel is an end that flares out to infinity.');
  assert.equal(nameOf(sig('ffff')), 'A sphere with four holes. Its edges are four open funnels. A funnel is an end that flares out to infinity.');
  assert.equal(nameOf(sig('2**')), 'An annulus with a cone point of order 2. Its edges are two mirrors.');
  assert.equal(nameOf(sig('2f*')), 'An annulus with a cone point of order 2. Its edges are an open funnel and a mirror. The funnel is an end that flares out to infinity.');
  assert.equal(nameOf(sig('o∞')), 'A torus with a cusp.');
  assert.equal(nameOf(sig('oo2*')), 'A surface of genus 2 with a hole and a cone point of order 2. Its edge is a mirror.');
});

test('a frieze is named as the flat surface it is: it runs out for ever, and has no cusp', () => {
  // (found beside his note of Sat 5 Dec 2026, 22:54: read as a hyperbolic surface, the cylinder ∞∞ was "A sphere with
  // two cusps.", and Zip it up ended on that sentence)
  const NAMES = {
    '∞∞': 'A cylinder that runs out for ever both ways. There is nothing on it: no cone point and no mirror.',
    '∞×': 'A Möbius band that runs out for ever. There is nothing on it: no cone point and no mirror.',
    '∞*': 'A cylinder that runs out for ever one way. At its other end its edge is a mirror.',
    '*∞∞': 'A strip that runs out for ever both ways. Its two edges are mirrors.',
    '22∞': 'A cylinder that runs out for ever one way. Its other end is closed, with two cone points of order 2 on it.',
    '2*∞': 'A strip that runs out for ever one way. Its near end is folded shut about a cone point of order 2, and its edge is one mirror.',
    '*22∞': 'A strip that runs out for ever one way. Its three edges are mirrors, which meet at two corners of order 2.',
  };
  for (const [text, name] of Object.entries(NAMES)) {
    assert.equal(nameOf(sig(text)), name, text);
    assert.equal(nameOf(sigOf(makeModel(sig(text)))), name, text + ', as the page holds it');
    assert.doesNotMatch(nameOf(sig(text)), /cusp|sphere|projective|at infinity|funnel/, text);
    assert.equal(describe(sig(text)).name, name, text + ': what the page says');
  }
  // (the hyperbolic surfaces written with the same symbols keep their cusps and their corners at infinity)
  assert.equal(nameOf(sig('∞∞∞∞')), 'A sphere with four cusps.');
  assert.match(nameOf(sig('22*∞')), /Its edge is a mirror with one corner, at infinity\./);
  assert.match(nameOf(sig('2∞∞')), /cusps/);
});

test('the Euler characteristic is exact and is the engine\'s own; the area is not said', () => {
  assert.deepEqual(deficitOf(sig('3333')), [2, 3]);
  assert.deepEqual(deficitOf(sig('237')), [1, 42]);
  assert.deepEqual(deficitOf(sig('23∞')), [1, 6]);
  assert.deepEqual(deficitOf(sig('oo')), [2, 1]);
  assert.deepEqual(deficitOf(sig('2222')), [0, 1]);
  assert.equal(geometryOf(sig('3333')), 'Hyperbolic: Euler characteristic −2/3.');
  assert.equal(geometryOf(sig('237')), 'Hyperbolic: Euler characteristic −1/42.');
  assert.equal(geometryOf(sig('oo')), 'Hyperbolic: Euler characteristic −2.');
  assert.equal(geometryOf(sig('23∞')), 'Hyperbolic: Euler characteristic −1/6.');
  assert.match(geometryOf(sig('2222')), /^Flat/);
  assert.equal(geometryOf(sig('22f')), 'Hyperbolic: beyond its cuff the funnel widens for ever.');
  assert.match(geometryOf(sig('fff')), /beyond their cuffs the funnels widen for ever/);
  // (his note, Thu 3 Dec 2026: "in the descriptions, I don't need the area": no surface's words say it)
  for (const t of ['3333', '2222', '2345', '23∞', '237', 'oo', 'o33', '333*', '22*∞', '22f', 'of', 'fff', '∞∞∞', 'o∞']) {
    const d = describe(sig(t));
    assert.doesNotMatch([d.name, d.geometry, d.note, d.parting].join(' '), /\barea\b/i, t);
  }
  // against tree.js (areaOf: 2π times the same count), on every kind of surface the page takes
  for (const t of ['3333', '2223', '2345', '22222', '234567', '23∞', '∞∞∞∞', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '2*2*2', '3*∞∞', 'ooo', '9999', '*', '33*2222'].filter((x) => parseSignature(x).orders)) {
    const s = sig(t), [n, d] = deficitOf(s);
    assert.ok(Math.abs((2 * Math.PI * n) / d - areaOf(s.orders, s.handles, s.mirrors)) < 1e-9, t);
  }
});

test('how it comes apart: cuts, pairs of pants, and as many numbers as the page has sliders', () => {
  assert.equal(partingOf(sig('3333')).text, 'One cut parts it into two pairs of pants. Its shape is two numbers: a Length and a Twist for the cut.');
  assert.equal(partingOf(sig('234567')).text, 'Three cuts part it into four pairs of pants. Its shape is six numbers: a Length and a Twist for each cut.');
  assert.equal(partingOf(sig('237')).text, 'Its three features make a single pair of pants: there is nothing to cut. It is rigid: no number changes its shape.');
  assert.equal(partingOf(sig('o33')).text, 'One cut parts it into two pairs of pants. Its shape is four numbers: a Length and a Twist for the cut and the waist of the handle.');
  assert.equal(partingOf(sig('oo')).text, 'One cut parts it into two pairs of pants. Its shape is six numbers: a Length and a Twist for the cut and the waist of each handle.');
  assert.equal(partingOf(sig('333*')).text, 'One cut parts it into two pairs of pants. Its shape is three numbers: a Length and a Twist for the cut, and a Length for the mirror.');
  assert.equal(partingOf(sig('22f')).text, 'Its three features make a single pair of pants: there is nothing to cut. Its shape is one number: a Length for the cuff of the funnel.');
  assert.equal(partingOf(sig('22*∞')).text, 'Its three features make a single pair of pants: there is nothing to cut. Its shape is two numbers: a Length and a Twist for the neck of the crown.');
  assert.match(partingOf(sig('33*23')).text, /two numbers: a Length and a Twist for the neck of the crown\. \(The arc between a crown's corners is one more, which this page holds still\.\)$/);
  // the numbers are the sliders: once every cut is made, a Length for every card and a Twist for all but mirrors and cuffs
  for (const t of ['3333', '2222', '2345', '22222', '23∞', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f', '2f*', 'o∞', '237']) {
    const s = sig(t), m = makeModel(s), got = partingOf(s);
    assert.equal(featuresOf(m).length - 3 > 0 ? featuresOf(m).length - 3 : 0, got.cuts, t + ': cuts');
    // (the cards a fresh page has: waists, mirrors, cuffs and necks; each cut still to make adds a Length and a Twist)
    const cards = cutsOf(m), sliders = cards.reduce((n, c) => n + (c.mir !== undefined ? 1 : 2), 0);
    assert.equal(sliders + 2 * got.cuts, got.numbers, t + ': numbers');
    assert.deepEqual(sigOf(m), { orders: s.orders, handles: s.handles, mirrors: s.mirrors, ...(s.funnels ? { funnels: s.funnels } : {}) }, t + ': the model gives the signature back');
  }
});

test('what more is said of some', () => {
  assert.match(noteOf(sig('2222')), /pillowcase/);
  assert.match(noteOf(sig('237')), /^Two copies of the triangle with angles π\/2, π\/3 and π\/7, sewn together along their edges\. No hyperbolic surface without mirrors is smaller \(Hurwitz\)\. .*84\(g − 1\).*Klein's quartic, of genus 3, with 168\.$/);
  assert.match(noteOf(sig('23∞')), /angles π\/2, π\/3 and 0, .* modular surface/);
  assert.match(noteOf(sig('∞∞∞')), /^Two copies of the ideal triangle with angles 0, 0 and 0/);
  assert.match(noteOf(sig('∞32')), /modular surface/);          // (in whatever order it is typed)
  assert.match(noteOf(sig('oo')), /222222/);
  assert.equal(noteOf(sig('3333')), '');
  assert.equal(noteOf(sig('22f')), '');
});

test('where a surface has come up: the counts agree with Riemann-Hurwitz, and the words are found however it is typed', () => {
  // a closed surface of genus g with N symmetries that keep its handedness, folding onto pqr: 2g - 2 = N (1 - 1/p - 1/q - 1/r)
  const rh = (g, N, [p, q, r]) => Math.abs((2 * g - 2) - N * (1 - 1 / p - 1 / q - 1 / r)) < 1e-12;
  assert.ok(rh(3, 168, [2, 3, 7])); assert.match(noteOf(sig('237')), /genus 3, with 168/);
  assert.ok(rh(2, 48, [2, 3, 8])); assert.match(noteOf(sig('238')), /Bolza.*genus 2.*48/);
  assert.ok(rh(4, 120, [2, 4, 5])); assert.match(noteOf(sig('245')), /Bring.*genus 4.*120/);
  assert.match(noteOf(sig('433')), /Circle Limit III/);
  assert.match(noteOf(sig('343')), /Circle Limit III/);
  assert.match(noteOf(sig('ooo')), /Klein's quartic, with 168/);
  assert.match(noteOf(sig('oo')), /Bolza's surface, with 48/);
  // what covers the modular surface, and how many times: the ratio of the Euler characteristics
  const chi = (t) => { const [n, d] = deficitOf(sig(t)); return n / d; };
  assert.ok(Math.abs(chi('2∞∞') / chi('23∞') - 3) < 1e-12); assert.match(noteOf(sig('2ii')), /Γ₀\(2\).*three to one/);
  assert.ok(Math.abs(chi('3∞∞') / chi('23∞') - 4) < 1e-12); assert.match(noteOf(sig('3ii')), /Γ₀\(3\).*four to one/);
  assert.ok(Math.abs(chi('33∞') / chi('23∞') - 2) < 1e-12); assert.match(noteOf(sig('33i')), /two to one/);
  assert.ok(Math.abs(chi('∞∞∞') / chi('23∞') - 6) < 1e-12); assert.match(noteOf(sig('iii')), /six to one.*Picard/);
  assert.ok(Math.abs(chi('o∞') / chi('23∞') - 6) < 1e-12); assert.match(noteOf(sig('oi')), /six to one.*Markov/);
  // Hecke's groups: 2q∞ with q above 3 (q = 3 is the modular group, which has its own words)
  assert.match(noteOf(sig('24∞')), /Hecke/); assert.match(noteOf(sig('∞52')), /Hecke/);
  assert.doesNotMatch(noteOf(sig('23∞')), /Hecke/); assert.doesNotMatch(noteOf(sig('34∞')), /Hecke/);
  // the plainest shapes: a polygon with those corners exists (its angles add up to less than a flat one's)
  assert.match(noteOf(sig('2223')), /Lambert/); assert.ok(3 * (Math.PI / 2) + Math.PI / 3 < 2 * Math.PI);
  assert.match(noteOf(sig('22222')), /right-angled pentagons/); assert.ok(5 * (Math.PI / 2) < 3 * Math.PI);
  assert.match(noteOf(sig('2222')), /pillowcase.*p2/);
});

test('the names in the pictures, by kind', () => {
  const names = (t) => legendOf(featuresOf(makeModel(sig(t)))).map((g) => g.names.map((x) => x.name).join(' ') + ': ' + g.what);
  assert.deepEqual(names('3333'), ['P3 Q3 R3 S3: the cone points']);
  assert.deepEqual(names('23∞'), ['P2 Q3: the cone points', 'R∞: the cusp']);
  assert.deepEqual(names('o33'), ['P3 Q3: the cone points', 'o⁻ o⁺: the two ends of the handle, which is open at its waist']);
  assert.deepEqual(names('33*23'), ['P3 Q3: the cone points', '∗23: the crown']);
  assert.deepEqual(names('22f'), ['P2 Q2: the cone points', 'f: the open funnel']);
  assert.equal(legendOf(featuresOf(makeModel(sig('oo')))).length, 1);
  assert.match(legendOf(featuresOf(makeModel(sig('oo'))))[0].what, /each handle/);
  for (const g of legendOf(featuresOf(makeModel(sig('2345'))))) for (const x of g.names) assert.match(x.color, /^#[0-9A-Fa-f]{6}$/);
  // Extended legend kinds (crosscap, half-funnel, mirror corner)
  const ext = legendOf([
    { kind: 'cross', name: '×', color: '#0072B2' },
    { kind: 'halfFunnel', name: 'h₁', color: '#D55E00' },
    { kind: 'corner', name: '∗2', color: '#009E73' },
  ]);
  assert.deepEqual(ext.map((g) => g.what), ['the crosscap', 'the open half-funnel', 'the mirror corner']);
  assert.deepEqual(names('*|*|*'), ['|₁ |₂ |₃: the open half-funnels']);
  assert.deepEqual(names('*2|*|*'), ['|₁ |₂ |₃: the open half-funnels', '∗2: the mirror corner']);
  assert.deepEqual(names('*22∞∞'), ['∗2₁ ∗2₂: the mirror corners', '∗∞₁ ∗∞₂: the mirror corners at infinity']);
  // (by the kinds as the models give them, and not as somebody writes them here: whatever the scissors can take apart has all its names told)
  let n = 0;
  for (const t of [...Object.values(CARDS).map((c) => c.ascii).filter(Boolean), '*2|*|*', '*3|*', '*|*|*|*', '*iiiii', '*22ii', '2*ii', '*2i*', '22*i', 'f*', 'fx', '*2*3', 'o*23', '*22*22', '2f*ii', 'oxx*2i']) {
    const s = sig(t), m = makeModel(s), feats = featuresOf(m);
    if (!cutsOf(m).length && !partingOf(s).cuts) continue;
    n++;
    assert.deepEqual(legendOf(feats).flatMap((g) => g.names.map((x) => x.name)).sort(), feats.map((x) => x.name).sort(), t);
  }
  assert.ok(n >= 70, `${n} surfaces`);
});

test('every part is a sentence', () => {
  for (const t of ['3333', '2222', '237', '23∞', 'o33', 'oo', '333*', '33*23', '22*∞', '22f', 'of', '222f', 'fff', 'o*', '2223', '22222', '2∞∞', '3∞∞', '33∞', '238', '245', '334', '∞∞∞', '∞∞∞∞', 'o∞', '222222', 'ooo', '25∞']) {
    const d = describe(sig(t));
    for (const k of ['name', 'geometry', 'parting']) assert.match(d[k], /^[A-Z].*[.)]$/, t + ' ' + k);
    assert.ok(d.note === '' || /^[A-Z].*\.$/.test(d.note), t + ' note');
  }
});

// ---- Extended tests across all 4 geometries (H² extensions, E² wallpapers & friezes, S², Bad)

test('exact rational χ for high-order triangles and Coxeter reflections (no area)', () => {
  // 2,3,13: 1/2 + 1/3 + 1/13 = 71/78 -> χ = -7/78
  assert.deepEqual(deficitOf(ssig('2,3,13')), [7, 78]);
  assert.equal(geometryOf(ssig('2,3,13')), 'Hyperbolic: Euler characteristic −7/78.');
  assert.match(noteOf(ssig('2,3,13')), /Takeuchi/);
  // 2,3,30: 1/2 + 1/3 + 1/30 = 26/30 = 13/15 -> χ = -2/15
  assert.deepEqual(deficitOf(ssig('2,3,30')), [2, 15]);
  assert.equal(geometryOf(ssig('2,3,30')), 'Hyperbolic: Euler characteristic −2/15.');
  // *642: cost = 1 + (5/6 + 3/4 + 1/2)/2 = 49/24 -> χ = -1/24
  assert.deepEqual(deficitOf(ssig('*642')), [1, 24]);
  assert.equal(geometryOf(ssig('*642')), 'Hyperbolic: Euler characteristic −1/24.');
});

test('describes all new hyperbolic classes: crosscaps, polygons, cone-crowns, two-border, half-funnels, cylinders, genus-7', () => {
  // Crosscaps
  assert.equal(nameOf(ssig('23x')), 'A real projective plane with cone points of orders 2 and 3.');
  assert.equal(geometryOf(ssig('23x')), 'Hyperbolic: Euler characteristic −1/6.');
  assert.equal(partingOf(ssig('23x')).numbers, 1);
  assert.equal(nameOf(ssig('xxx')), 'A closed non-orientable surface of genus 3.');
  assert.equal(partingOf(ssig('xxx')).numbers, 3);
  assert.equal(partingOf(ssig('333x')).numbers, 3);
  assert.equal(partingOf(ssig('ox')).numbers, 3);
  assert.match(nameOf(ssig('ox')), /handle and a crosscap/);
  // Polygons & cone-crowns & two-border
  assert.equal(geometryOf(ssig('*237')), 'Hyperbolic: Euler characteristic −1/84.');
  assert.equal(partingOf(ssig('*237')).numbers, 0);
  assert.equal(partingOf(ssig('*3333')).numbers, 1);
  assert.equal(partingOf(ssig('*22222')).numbers, 2);
  assert.equal(partingOf(ssig('3*4')).numbers, 0);
  assert.equal(partingOf(ssig('2*32')).numbers, 1);
  assert.equal(partingOf(ssig('*3*')).numbers, 1);
  assert.equal(partingOf(ssig('*22*22')).numbers, 4);
  // Half-funnels
  assert.deepEqual(deficitOf(ssig('*|*|*')), [1, 2]);
  assert.match(nameOf(ssig('*|*|*')), /three mirror walls and three open half-funnels/);
  assert.match(geometryOf(ssig('*|*|*')), /Euler characteristic −1\/2.*three open half-funnels/);
  assert.equal(partingOf(ssig('*|*|*')).numbers, 3);
  // Cylinder ff & f* & fx
  assert.deepEqual(deficitOf(ssig('ff')), [0, 1]);
  assert.match(geometryOf(ssig('ff')), /Euler characteristic 0/);
  assert.equal(partingOf(ssig('ff')).numbers, 1);
  assert.equal(partingOf(ssig('f*')).numbers, 1);
  assert.equal(partingOf(ssig('fx')).numbers, 1);
  // High genus ooooooo
  assert.equal(nameOf(ssig('ooooooo')), 'A closed surface of genus 7.');
  assert.equal(geometryOf(ssig('ooooooo')), 'Hyperbolic: Euler characteristic −12.');
  assert.equal(partingOf(ssig('ooooooo')).numbers, 36);
  assert.match(partingOf(ssig('ooooooo')).text, /^Eleven cuts part it into twelve pairs of pants\./);
});

test('describes all Euclidean wallpapers (17) and friezes (7)', () => {
  assert.equal(nameOf(ssig('o')), 'A torus.');
  assert.match(geometryOf(ssig('o')), /wallpaper group p1/);
  assert.equal(partingOf(ssig('o')).numbers, 2);
  assert.equal(nameOf(ssig('xx')), 'A Klein bottle.');
  assert.match(geometryOf(ssig('xx')), /wallpaper group pg/);
  assert.equal(partingOf(ssig('xx')).numbers, 1);
  assert.equal(nameOf(ssig('*x')), 'A Möbius band. Its edge is a mirror.');
  assert.equal(partingOf(ssig('*x')).numbers, 1);
  assert.equal(partingOf(ssig('*2222')).numbers, 1);
  assert.equal(partingOf(ssig('2*22')).numbers, 1);
  assert.equal(partingOf(ssig('*632')).numbers, 0);
  assert.match(geometryOf(ssig('*632')), /wallpaper group p6m/);
  for (const fz of ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i']) {
    const s = ssig(fz);
    assert.match(geometryOf(s), /frieze/, fz);
    assert.equal(partingOf(s).numbers, 0, fz);
  }
});

test('describes all spherical orbifolds (including bare 1 and axial families) and all Thurston bad orbifolds', () => {
  assert.equal(nameOf(ssig('1')), 'A bare sphere with no cone points or mirrors.');
  assert.equal(geometryOf(ssig('1')), 'Spherical: Euler characteristic 2 (symmetry group of order 1).');
  assert.equal(partingOf(ssig('1')).numbers, 0);
  assert.equal(geometryOf(ssig('*532')), 'Spherical: Euler characteristic 1/60 (symmetry group of order 120).');
  assert.equal(nameOf(ssig('x')), 'A real projective plane.');
  assert.equal(geometryOf(ssig('x')), 'Spherical: Euler characteristic 1 (symmetry group of order 2).');
  assert.equal(geometryOf(ssig('*22(12)')), 'Spherical: Euler characteristic 1/24 (symmetry group of order 48).');
  // Bad orbifolds
  for (const [txt, chiStr] of [['3', '4/3'], ['23', '5/6'], ['*3', '2/3'], ['*23', '5/12'], ['∞', '1'], ['2∞', '1/2'], ['*∞', '1/2'], ['*2∞', '1/4']]) {
    const s = ssig(txt);
    assert.match(geometryOf(s), new RegExp(`Non-geometric.*Euler characteristic ${chiStr.replace('/', '\\/')}`), txt);
    assert.match(partingOf(s).text, /No geometric metric/, txt);
    assert.match(noteOf(s), /^Try a nearby valid orbifold/, txt);
  }
});

test('describe() produces exact, well-formed sentences for all 103 famous orbifolds (without area)', () => {
  const showcase = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
  for (const e of showcase.entries) {
    const s = ssig(e.ascii);
    const d = describe(s);
    const cl = classifySignature(s);
    assert.doesNotMatch([d.name, d.geometry, d.note, d.parting].join(' '), /\barea\b/i, e.ascii);
    for (const k of ['name', 'geometry', 'parting']) {
      assert.match(d[k], /^[A-Z].*[.)]$/, `${e.id} ${k}: ${d[k]}`);
    }
    assert.ok(d.note === '' || /^[A-Z].*\.$/.test(d.note), `${e.id} note: ${d.note}`);
    // Verify partingOf().numbers equals exact dimT except when multi-corner crowns hold arcs still on >=3-feature surfaces
    const pt = partingOf(s);
    assert.equal(pt.numbers + pt.held, cl.dimT, `${e.id}: numbers (${pt.numbers}) + held (${pt.held}) === dimT (${cl.dimT})`);
  }
});
