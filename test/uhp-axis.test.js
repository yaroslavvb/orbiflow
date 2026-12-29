import test from 'node:test';
import assert from 'node:assert/strict';
import { BY_LINK, precoded } from '../tools/jets-list.mjs';
import { catalogAxis } from '../src/uhp-axis.js';
import { uhpBorelMotion, defaultUhpAngle } from '../src/chart.js';
import { decode, makeModel, viewToken, encode, shift, settle, placed,
  funnelDepth, FUNNEL_DEPTH_MAX, cuspDepth, CUSP_DEPTH_MAX_UHP } from '../src/model.js';

test('every hyperbolic catalog and preset opening, and what a link alone opens, travels several periods each way and reopens on its line', t => {
  let count = 0, steps = 0;
  // (∗238c too: with its place in the catalogue it lost its line, until the same evening, and a link to its half-plane was zoomed to an end)
  for (const sig of [...precoded(), ...BY_LINK]) {
    const fresh = makeModel(sig);
    if (fresh.kind !== 'H') {
      assert.equal(catalogAxis(fresh, 0), null);
      continue;
    }
    count++;
    for (const m of [fresh, decode(encode(fresh))]) {
      const A = defaultUhpAngle(m), axis = catalogAxis(m, A);
      assert.ok(axis, sig);
      const reopen = () => {
        const link = decode(encode(m) + '&chart=uhp&v=' + viewToken(m));
        assert.ok(catalogAxis(link, A, true), sig + ' reload');
      };
      reopen();
      let n = 0;
      for (const dir of [1, -1, -1, 1]) {
        const S = uhpBorelMotion(A, [0, 1], [0, Math.exp(.314 * dir)]).S;
        for (let i = 0; i <= 2 * axis.line.len / .314 + 1; i++) {
          shift(m, S);
          settle(m);
          assert.ok(placed(m) && funnelDepth(m) <= FUNNEL_DEPTH_MAX && cuspDepth(m) <= CUSP_DEPTH_MAX_UHP, sig);
          assert.ok(axis.advance(S), sig + ' failed to close');
          if (++n === 9) reopen();
          steps++;
        }
      }
      assert.equal(axis.advance(uhpBorelMotion(A, [0, 1], [.1, 1]).S), false);
    }
  }
  t.diagnostic(count + ' half-plane surfaces, ' + steps + ' steps');
  assert.ok(count >= 86);
});

test('a deliberate trip up a cusp keeps its explicit saved direction', () => {
  const m = decode('k=*iii&p=k0-k1-k2&c=&chart=uhp&v=0_-1.6072524974_3.2640773756_0.0013939535');
  const was = viewToken(m);
  assert.equal(catalogAxis(m, defaultUhpAngle(m), true), null);
  assert.equal(viewToken(m), was);
});
