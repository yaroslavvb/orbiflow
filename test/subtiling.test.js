// subtiling.test.js — unit sweep for the "Quotient" layer (src/subtiling.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, refresh } from '../src/model.js';
import { setLength, setTwist } from '../src/tree.js';
import { printOf, CELL_PRINTS } from '../src/prints.js';
import { subtilingOf, subtilingInfo, QUOTIENT_PALETTE } from '../src/subtiling.js';
import { FAMOUS } from '../src/famous-data.js';
import { parseSignature, classifySignature, WALLPAPERS, FRIEZES } from '../src/signature.js';

function assertValidStrands(entry, label) {
  assert.ok(entry && entry.strands === true, `${label}: entry.strands must be true`);
  assert.ok(Number.isFinite(entry.reach) && entry.reach >= 0, `${label}: finite reach`);
  for (let i = 0; i < entry.length; i++) {
    const poly = entry[i];
    assert.ok(Array.isArray(poly) && poly.length >= (poly.open ? 2 : 3), `${label}[${i}]: valid poly length`);
    for (const pt of poly) {
      assert.ok(Array.isArray(pt) && pt.length === 3, `${label}[${i}]: 3D point`);
      assert.ok(Number.isFinite(pt[0]) && Number.isFinite(pt[1]) && Number.isFinite(pt[2]), `${label}[${i}]: finite coords`);
    }
    if (poly.color) assert.match(poly.color, /^#[0-9a-fA-F]{6}$/, `${label}[${i}]: hex color`);
    if (poly.flipColor) assert.match(poly.flipColor, /^#[0-9a-fA-F]{6}$/, `${label}[${i}]: hex flipColor`);
  }
}

test('CELL_PRINTS remains strictly feature-keyed (does not include quotient)', () => {
  assert.deepEqual(CELL_PRINTS, ['pebbles', 'rings', 'ripples']);
  assert.ok(QUOTIENT_PALETTE.length >= 6);
});

test('all 81 hyperbolic catalog orbifolds produce valid quotient sub-tilings', () => {
  const hyp = FAMOUS.entries.filter((e) => classifySignature(parseSignature(e.ascii)).kind === 'H');
  assert.ok(hyp.length >= 81, `expected >=81 hyperbolic catalog entries, got ${hyp.length}`);
  for (const e of hyp) {
    const m = makeModel(e.ascii);
    const out = printOf(m, {}, 'quotient');
    const info = subtilingInfo(m);
    assert.ok(info && typeof info.label === 'string' && info.tilesPerDomain > 0, `${e.sig}: subtilingInfo`);
    if (m.st.elementary || e.ascii === '22f') {
      assert.ok(!out.byTile, `${e.sig}: elementary/degenerate-waist uses feature-keyed map`);
      const vals = Object.values(out);
      assert.ok(vals.length > 0, `${e.sig}: non-empty elementary map`);
      vals.forEach((v, i) => assertValidStrands(v, `${e.sig}[${i}]`));
    } else {
      assert.equal(out.byTile, true, `${e.sig}: hyperbolic byTile flag`);
      assert.equal(out.length, m.st.pants.length, `${e.sig}: matches pants length`);
      const nonEmpty = out.filter((x) => x.length > 0);
      assert.ok(nonEmpty.length > 0, `${e.sig}: at least one non-empty tile`);
      nonEmpty.forEach((v, i) => assertValidStrands(v, `${e.sig}[${i}]`));
      const fills = out.reduce((s, tile) => s + tile.filter((p) => p.look === 'fill').length, 0);
      assert.ok(fills > 0, `${e.sig}: produces filled sub-triangles`);
    }
  }
});

test('exact sub-tile counts on iconic high-area and symmetric-quotient hyperbolic orbifolds', () => {
  const cases = [
    ['oo', 48, false],
    ['ooo', 96, false],
    ['oooo', 144, false],
    ['ooooooo', 288, false],
    ['iii', 24, false],
    ['22222', 0, false],
    ['222222', 0, false],
    ['*22222', 0, false],
    ['*222222', 0, false],
    ['3333', 0, false],
    ['*3333', 0, false],
  ];
  for (const [sig, minTiles, wantExact] of cases) {
    const m = makeModel(sig);
    const info = subtilingInfo(m);
    assert.ok(info, `${sig}: info`);
    const out = subtilingOf(m);
    assert.equal(out.byTile, true);
    const fills = out.reduce((s, t) => s + t.filter((p) => p.look === 'fill').length, 0);
    assert.equal(info.tilesPerDomain, fills * 2, `${sig}: info.tilesPerDomain matches 2 * emitted fill triangles`);
    if (wantExact) {
      assert.equal(info.tilesPerDomain, minTiles, `${sig}: exact tilesPerDomain`);
      assert.equal(info.exact, true, `${sig}: exact flag`);
    } else if (minTiles === 0) {
      assert.ok(fills > 0, `${sig}: emits non-empty fill triangles`);
      assert.equal(info.exact, false, `${sig}: per-pants exact=false`);
    } else {
      assert.ok(info.tilesPerDomain >= minTiles, `${sig}: tilesPerDomain ${info.tilesPerDomain} >= ${minTiles}`);
      assert.ok(fills >= minTiles / 2, `${sig}: fill triangles (${fills}) >= ${minTiles / 2}`);
    }
  }
});

test('smooth Fenchel-Nielsen Length & Twist deformation on oo, 22222, and fff', () => {
  for (const sig of ['oo', '22222', 'fff']) {
    const m = makeModel(sig);
    const cutId = Object.keys(m.st.cuts)[0];
    assert.ok(cutId, `${sig}: has cut`);
    setLength(m.st, cutId, m.st.cuts[cutId].len * 1.25);
    setTwist(m.st, cutId, 0.35);
    refresh(m);
    const out = subtilingOf(m);
    assert.equal(out.byTile, true, `${sig}: stays byTile after deformation`);
    assert.ok(out.every((t) => t.length > 0), `${sig}: all deformed pants have strands (falls back smoothly when twisted)`);
    out.forEach((v, i) => assertValidStrands(v, `${sig}:deformed[${i}]`));
  }
});

test('all 17 wallpapers, all 7 friezes, and spherical orbifolds incl. bare sphere 1', () => {
  for (const wp of WALLPAPERS) {
    const m = makeModel(wp);
    const out = subtilingOf(m);
    assert.ok(Array.isArray(out) && out.length > 0, `wallpaper ${wp}`);
    out.filter(Boolean).forEach((v, i) => assertValidStrands(v, `wp:${wp}[${i}]`));
    assert.ok(subtilingInfo(m), `wallpaper ${wp} info`);
  }
  for (const fr of Object.keys(FRIEZES)) {
    const m = makeModel(fr);
    const out = subtilingOf(m);
    assert.ok(Array.isArray(out) && out.length > 0, `frieze ${fr}`);
    out.filter(Boolean).forEach((v, i) => assertValidStrands(v, `fr:${fr}[${i}]`));
  }
  for (const sp of ['532', '*532', '432', '222', '1']) {
    const m = makeModel(sp);
    const out = subtilingOf(m);
    assert.ok(Array.isArray(out) && out.length > 0, `sphere ${sp}`);
    out.filter(Boolean).forEach((v, i) => assertValidStrands(v, `sp:${sp}[${i}]`));
    const info = subtilingInfo(m);
    assert.ok(info, `sphere ${sp} info`);
    if (sp === '1') {
      assert.equal(info.tilesPerDomain, 48, 'bare sphere 1 octahedral 48 sub-tiles');
      assert.equal(info.exact, true, 'bare sphere 1 exact');
      assert.equal(info.quotient, '∗432', 'bare sphere 1 quotient');
      assert.equal(out[0].filter((p) => p.look === 'fill').length, 48, 'bare sphere 1 fill count');
    }
  }
});

test('rosettes and bad orbifolds return empty subtiling and null info', () => {
  for (const r of ['5.', '*5.']) {
    const m = makeModel(r);
    assert.deepEqual(subtilingOf(m), []);
    assert.equal(subtilingInfo(m), null);
  }
  const bad = makeModel('23');
  assert.deepEqual(subtilingOf(bad), []);
  assert.equal(subtilingInfo(bad), null);
});
