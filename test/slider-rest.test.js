import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, setLen, setTw } from '../src/model.js';
import { rims } from '../src/collars-h.js';
import { buildDomainBakeKey, resolveEuclidTargetScale } from '../src/domain-bake.js';

// The slider and the worker must describe the same outline. Looking at
// unrounded Voronoi rays alone misses corners which change as they soften.
test('moving and resting collars agree for cone rings, cusps, mirrors, bands and funnels', () => {
  for (const sig of ['3333', '333(30)', '4333', '4444', '33333', '33ii', '*3333', '33x', 'oo', '333f', 'ff', 'f*', 'fx']) {
    const m = makeModel(parseSignature(sig));
    const id = Object.keys(m.st.cuts)[0];
    for (const len of [m.st.cuts[id].len, 0.6, 7]) {
      setLen(m, id, len);
      for (const twist of [0, 0.25]) {
        if (!m.st.elementary) setTw(m, id, twist);
        const rest = rims(m), moving = rims(m, { fast: true, slider: true });
        const label = sig + ' at ' + len + ', ' + twist;
        assert.ok(Object.keys(rest).length, label);
        assert.deepEqual(Object.keys(moving), Object.keys(rest), label);
        for (const [key, cell] of Object.entries(rest)) {
          const a = cell.pts, b = moving[key].pts;
          assert.equal(a.length, b.length, label + ' ' + key);
          for (let i = 0; i < a.length; i++) {
            const d = Math.max(...a[i].map((x, j) => Math.abs(x - b[i][j])));
            assert.ok(d < 1e-8 * Math.max(1, a[i][2]), label + ' ' + key + ' point ' + i + ' moved ' + d);
          }
        }
      }
    }
  }
});

test('flat Voronoi ribbon widths agree at drag and rest, reusing the bake through zoom', () => {
  const key = (scaleE, zoom, chart) => buildDomainBakeKey(
    { kind: 'E', printKind: 'chain', chart, scaleE, zoom }, { kind: 'E', key: '22*' }, 2048);
  for (const base of [75, 112.852, 159.6, 216]) {
    // (the atlas has the plane at its own scale, `baked` of its pixels to a unit, and as many of them to a CSS pixel as
    // make the unit what it is on the screen at zoom 1: a band of 11 px there has 11 px on the screen, times the zoom)
    const baked = 457;
    for (const zoom of [1, 1.5, 4]) {
      const scale = base * zoom, cap = 11 * (baked / resolveEuclidTargetScale({ scaleE: scale, zoom }));
      assert.ok(Math.abs(cap * scale / baked - zoom * 11) < 0.05 * zoom, `${base} at ${zoom}: ${cap * scale / baked}`);
      assert.equal(key(scale, zoom, 'plane'), key(base, 1, 'disc'));
    }
    assert.notEqual(key(base, 1, 'disc'), key(base + 1, 1, 'disc'));
  }
});
