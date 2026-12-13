import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EUCLID_WALLPAPERS, defaultEuclid, rangeEuclid, setLengthEuclid, setTwistEuclid,
  weaveEuclid, linesWeaveEuclid, encodeEuclid, decodeEuclid,
} from '../src/euclidean.js';
import { PARTS } from '../src/sphere.js';

test('a wallpaper band keeps its colour and crossing order through Length and Twist', () => {
  for (const sig of EUCLID_WALLPAPERS) {
    const st = defaultEuclid(sig);
    if (!st.dim) continue;
    const colours = new Map(), above = new Set();
    // The starting colours are the familiar order from shortest upwards.
    weaveEuclid(st).classes.forEach((c, i) => colours.set(c.key, PARTS[i]));
    const check = () => {
      const w = weaveEuclid(st);
      const order = [...new Set(linesWeaveEuclid(st, w).map(l => l.k))].map(k => w.classes[k]);
      const where = sig + ' at ' + st.len + ', ' + st.tw;
      assert.equal(order.length, w.classes.filter(c => c.len < w.cut * w.lmin).length, where);
      assert.equal(new Set(order.map(c => c.color)).size, order.length, where);
      assert.equal(w.classes[0].len, w.lmin, where);
      for (let i = 0; i < order.length; i++) {
        const { key, color } = order[i];
        if (!colours.has(key)) colours.set(key, color);
        assert.equal(color, colours.get(key), where + ' changed colour of ' + key);
        for (let j = 0; j < i; j++) {
          assert.ok(!above.has(key + '/' + order[j].key), where + ' changed the crossing order');
          above.add(order[j].key + '/' + key);
        }
      }
    };
    const { lo, hi } = rangeEuclid(st);
    for (let i = Math.round(lo * 100); i <= Math.round(hi * 100); i++) {
      setLengthEuclid(st, i / 100);
      check();
    }
    if (st.dim === 2) for (const l of [lo, Math.SQRT2, 2, 3.5, hi]) {
      setLengthEuclid(st, l);
      for (let i = -500; i <= 500; i++) {
        setTwistEuclid(st, i / 1000);
        check();
      }
    }
  }
});

test('both endpoints of the Twist slider reopen with their own winding frame', () => {
  for (const end of [-0.5, 0.5]) {
    const st = defaultEuclid('o');
    setLengthEuclid(st, 2);
    setTwistEuclid(st, end);
    assert.equal(st.tw, end);
    const reopened = decodeEuclid(defaultEuclid('o'), new URLSearchParams(encodeEuclid(st)));
    assert.equal(reopened.tw, end);
    const at = linesWeaveEuclid(st, weaveEuclid(st));
    assert.deepEqual(linesWeaveEuclid(reopened, weaveEuclid(reopened)), at);
    setTwistEuclid(st, end * 0.998);
    const next = weaveEuclid(st);
    for (const cls of weaveEuclid(reopened).classes) {
      const neighbour = next.classes.find(c => c.key === cls.key);
      if (neighbour) assert.ok(Math.abs(neighbour.v[0] - cls.v[0]) < 0.02);
    }
  }
});
