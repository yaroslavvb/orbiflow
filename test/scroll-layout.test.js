import test from 'node:test';
import assert from 'node:assert/strict';
import { precoded } from '../tools/jets-list.mjs';
import { makeModel, doCut, encode, viewToken, decode } from '../src/model.js';
import { readScrollFrame, scrollFrameAfter } from '../src/scroll-frame.js';
import { baseFluidDomain, scrollLayoutDomain, ROSETTE_SYMS } from '../src/fluid-domain.js';
import { tcGroup } from '../src/tc-kernel.js';
import { apply3 } from '../src/tc-group.js';
import { buildClocks, clockCopies, clockDist, roomAt, SCROLLS } from '../src/clocks.js';

// Every preset and catalog surface, plus the entire input range of cyclic and
// mirrored rosettes. Scrolls must still work beyond the fluid shader's limit.
function layout(sig, m) {
  const base = scrollLayoutDomain(m);
  assert.equal(base?.kind, m.kind, sig);
  const flat = base.kind === 'E' && !base.rosette ? base : null;
  const set = buildClocks(tcGroup(base), null, flat, !!(base.rosette || base.hasFunnel));
  assert.ok(set && Number.isFinite(set.r) && set.r > 0, `${sig} has a visible scroll`);
  const edge = base.frieze ? p => base.stripHalf - Math.abs(p[1]) : null;
  for (const [i, outline] of set.bodies.entries()) {
    assert.equal(outline.length, SCROLLS[i].poly.length, sig);
    assert.ok(outline.every(p => p.every(Number.isFinite) && roomAt(set.kind, set.p0, set.walls, p, edge) > 0),
      `${sig} outline ${i} fits inside the piece`);
  }
  const reach = Math.max(...set.bodies[0].map(p => clockDist(set.kind, set.q, p)));
  assert.ok(Math.abs(reach / set.r - 1) < 1e-7, `${sig} outline reaches its intended size`);
  return { base, set };
}

test('Scrolls fits its piece at every detail level on every available precoded surface', () => {
  for (const sig of precoded()) {
    const m = makeModel(sig);
    if (m.kind === 'B') continue;
    const { base, set } = layout(sig, m);
    if (m.kind === 'S') assert.equal(clockCopies(set, () => true).length, base.group.length, sig);
  }
});

test('Scrolls places one copy in each wedge of all 198 rosettes without lifting the fluid limit', () => {
  for (let n = 1; n <= 99; n++) for (const mirror of [false, true]) {
    const sig = `${mirror ? '*' : ''}(${n}).`, m = makeModel(sig), count = mirror ? 2 * n : n;
    const { base, set } = layout(sig, m);
    assert.equal(base.rosette?.n, n, sig);
    assert.equal(base.rosette.mirror, mirror, sig);
    assert.equal(!!baseFluidDomain(m), count <= ROSETTE_SYMS, sig);
    const copies = clockCopies(set, () => true, null, count + 1);
    assert.equal(copies.length, count, sig);
    const angles = copies.map(({ p }) => {
      const [x, y] = apply3(m.st.view, p);
      return Math.atan2(y, x);
    }).sort((a, b) => a - b);
    for (let i = 1; i < count; i++) {
      assert.ok(Math.abs(angles[i] - angles[i - 1] - 2 * Math.PI / count) < 1e-8, `${sig} equal wedge spacing`);
    }
  }
});

test('the address reopens every 2222 Cut with the same scroll position and orientation', () => {
  // A diagonal Cut rounds 2√2 to 2.82843 in the link. That can exchange
  // the shortest lattice vectors even though the picture barely changes.
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const m = makeModel('2222'), before = { ...m }, base = scrollLayoutDomain(m);
    doCut(m, { f: i }, { f: j });
    const frame = scrollFrameAfter(before, base, m, scrollLayoutDomain(m));
    const address = encode(m) + '&v=' + viewToken(m) + '&sf=' + frame.map(x => +x.toFixed(10)).join('_');
    const reopened = decode(address), saved = readScrollFrame(new URLSearchParams(address).get('sf'));
    const a = scrollLayoutDomain(m, frame), b = scrollLayoutDomain(reopened, saved);
    const first = buildClocks(tcGroup(a), null, a), next = buildClocks(tcGroup(b), null, b);
    // The home scroll may move by a whole lattice translation when a
    // different cell represents it. Compare the entire outline modulo it.
    const [u, v, w, z] = b.inv;
    for (const [k, p] of first.bodies[0].entries()) {
      const q = next.bodies[0][k], x = p[0] - q[0], y = p[1] - q[1];
      for (const t of [u*x + v*y, w*x + z*y]) {
        assert.ok(Math.abs(t - Math.round(t)) < 1e-5, `Cut ${i},${j} changes the saved outline at point ${k}`);
      }
    }
  }
});
