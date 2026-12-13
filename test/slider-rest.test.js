import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, setLen, setTw } from '../src/model.js';
import { rims } from '../src/collars-h.js';
import { buildDomainBakeKey } from '../src/domain-gl.js';
import { euclidBakeZoomOf } from '../src/chain-gl-geom.js';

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
    const baked = 457;
    const cap = 11 * euclidBakeZoomOf(1, baked, true, true, base);
    for (const zoom of [1, 1.5, 4]) {
      const scale = base * zoom;
      assert.ok(Math.abs(cap * scale / baked - zoom * 11) < 1e-10);
      assert.equal(key(scale, zoom, 'plane'), key(base, 1, 'disc'));
    }
    assert.notEqual(key(base, 1, 'disc'), key(base + 1, 1, 'disc'));
  }
});
