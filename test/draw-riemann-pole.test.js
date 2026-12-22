// Tests for the Draw print's Riemann sphere pole continuum (draw-tile.js, draw-tile-gl.js, draw-view.js; n-1213-094926).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { lay, rnd } from './_draw-helpers.js';
import { decode } from '../src/model.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { tcGroup } from '../src/tc-kernel.js';
import { buildClocks } from '../src/clocks.js';
import { poleCell, poleCopies } from '../src/draw-tile.js';
import { createTileGl } from '../src/draw-tile-gl.js';
import { createDrawView } from '../src/draw-view.js';
import { EUCLID_WALLPAPERS, EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { apply3 } from '../src/tc-group.js';
import { tcLocate } from '../src/tc-kernel.js';

const layReal = (hash) => {
  if (!hash.includes('&')) return lay(hash);
  const m = decode(`k=${hash}`);
  const base = baseFluidDomain(m), grp = tcGroup(base);
  const flat = base.kind === 'E' && !base.rosette ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0 } : null;
  return { m, base, set: buildClocks(grp, null, flat, !!(base.rosette || base.hasFunnel)) };
};

const ALL_WALLPAPERS = ['2222', ...EUCLID_WALLPAPERS];
const EXPECTED_INDEX = {
  o: 1, 2222: 2, '**': 2, '*x': 2, xx: 2,
  333: 3, '22*': 4, '22x': 4, '*2222': 4, '2*22': 4, 442: 4,
  632: 6, '*333': 6, '3*3': 6, '*442': 8, '4*2': 8, '*632': 12,
};

test('poleCell builds a periodic cell for all 17 wallpaper orbifolds and deformed sliders', () => {
  const r = rnd(42);
  for (const sig of [...ALL_WALLPAPERS, 'o&e=1.41421_0', '2222&e=01.5_1']) {
    const { set } = layReal(sig);
    const cell = poleCell(set);
    assert.ok(cell, `${sig}: expected non-null poleCell`);
    const { o, a, b, Li, la, lb, det, reps } = cell;
    assert.ok(det > 1e-6 && la > 0 && lb > 0, `${sig}: valid lattice (${det})`);

    // Li must be the exact inverse of [a, b]
    assert.ok(Math.abs(Li[0] * a[0] + Li[1] * a[1] - 1) < 1e-9);
    assert.ok(Math.abs(Li[0] * b[0] + Li[1] * b[1]) < 1e-9);
    assert.ok(Math.abs(Li[2] * a[0] + Li[3] * a[1]) < 1e-9);
    assert.ok(Math.abs(Li[2] * b[0] + Li[3] * b[1] - 1) < 1e-9);

    const baseSig = sig.split('&')[0];
    assert.equal(reps.length, EXPECTED_INDEX[baseSig], `${sig}: expected ${EXPECTED_INDEX[baseSig]} reps, got ${reps.length}`);

    for (const rep of reps) {
      assert.ok(rep.u0 > -1e-4 && rep.u0 < 1 + 1e-4, `${sig}: rep u0=${rep.u0}`);
      assert.ok(rep.v0 > -1e-4 && rep.v0 < 1 + 1e-4, `${sig}: rep v0=${rep.v0}`);
    }

    // poleCopies must cover every point inside [0, 1)^2 within reach
    const reach = Math.max(set.span || 0, set.room || 0, 0.8), scale = 128;
    const copies = poleCopies(cell, reach, scale);
    assert.ok(copies.length >= reps.length, `${sig}: at least ${reps.length} copies`);
    for (const c of copies) {
      assert.equal(c.k, scale);
      assert.equal(c.px, 1e9);
      assert.equal(c.off, false);
    }

    // Random points in [0, 1)^2 must have their nearest fundamental-domain copy present in poleCopies
    for (let i = 0; i < 20; i++) {
      const u = r(), v = r();
      const x = [o[0] + u * a[0] + v * b[0], o[1] + u * a[1] + v * b[1], 1];
      const loc = tcLocate(set.tc, x);
      const qLoc = apply3(loc.g, set.q);
      const found = copies.some((c) => {
        const qc = apply3(c.PM, set.q);
        return Math.hypot(qc[0] - qLoc[0], qc[1] - qLoc[1]) < 1e-5;
      });
      assert.ok(found, `${sig}: nearest copy for (${u.toFixed(2)}, ${v.toFixed(2)}) missing from poleCopies`);
    }
  }
});

test('poleCell preserves Time+Color lattice periodicity and all value classes', () => {
  for (const [sig, tcText] of [['o', 'c3.1.0'], ['2222', 'c2.1.0'], ['333', 'c3.1.0'], ['*632', 'c2.0.1']]) {
    const { set } = lay(sig, tcText);
    const cell = poleCell(set);
    assert.ok(cell, `${sig} ${tcText}: expected poleCell`);
    const counts = new Array(set.N).fill(0);
    for (const rep of cell.reps) counts[rep.vi]++;
    assert.ok(counts.every((c) => c === counts[0] && c > 0), `${sig} ${tcText}: uniform Time+Color distribution ${counts}`);

    // Shifting by lattice vectors a or b must preserve vi
    const p = [cell.o[0] + 0.37 * cell.a[0] + 0.61 * cell.b[0], cell.o[1] + 0.37 * cell.a[1] + 0.61 * cell.b[1], 1];
    const v0 = tcLocate(set.tc, p).vi;
    const va = tcLocate(set.tc, [p[0] + cell.a[0], p[1] + cell.a[1], 1]).vi;
    const vb = tcLocate(set.tc, [p[0] + cell.b[0], p[1] + cell.b[1], 1]).vi;
    assert.equal(va, v0, `${sig} ${tcText}: shift by a changed vi`);
    assert.equal(vb, v0, `${sig} ${tcText}: shift by b changed vi`);
  }
});

test('poleCell returns null for friezes, rosettes, spherical, and hyperbolic surfaces', () => {
  for (const sig of [...EUCLID_FRIEZES, '1.', '4.', '*3.', '*5.', '*532', '532', '*237', '3333', '23∞']) {
    const m = decode(`k=${sig}`), base = baseFluidDomain(m), grp = tcGroup(base);
    const flat = base.kind === 'E' && !base.rosette ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0 } : null;
    const set = buildClocks(grp, null, flat, !!(base.rosette || base.hasFunnel));
    assert.equal(poleCell(set), null, `${sig}: expected null poleCell`);
  }
});

test('createTileGl and createDrawView expose pole APIs safely without DOM/WebGL', () => {
  const gl = createTileGl(null);
  assert.equal(gl.ok(), false);
  assert.equal(gl.setPole(null), false);
  assert.equal(gl.drawPole({ W: 100, H: 100, pxW: 100, pxH: 100 }), null);
  assert.equal(gl.layPoleOnto({ W: 100, H: 100, pxW: 100, pxH: 100 }, null), false);

  const dv = createDrawView({ canvas: null });
  assert.equal(dv.isOn(), false);
});
