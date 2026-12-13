import test from 'node:test';
import assert from 'node:assert/strict';
import { precoded } from '../tools/jets-list.mjs';
import { makeModel, doCut, encode, viewToken, decode, setLen, setTw, rangeOf } from '../src/model.js';
import { EUCLID_WALLPAPERS, modelOfEuclid } from '../src/euclidean.js';
import { AREA, modelOf } from '../src/flat.js';
import { readScrollFrame, scrollFrameAfter } from '../src/scroll-frame.js';
import { baseFluidDomain, scrollLayoutDomain, ROSETTE_SYMS } from '../src/fluid-domain.js';
import { tcGroup } from '../src/tc-kernel.js';
import { apply3, dirichletCell } from '../src/tc-group.js';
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

// n-1205-222544. A change of shortest lattice vectors or of the sample
// point used by the fluid is not a change of the scroll's home copy.
test('Scrolls and Clocks keep the same point of each wallpaper through Length and Twist', () => {
  for (const sig of [...EUCLID_WALLPAPERS, '2222']) {
    const m = makeModel(sig);
    if (m.euclid && !m.st.dim) continue;
    const [u, v] = baseFluidDomain(m).uv0, { lo, hi } = rangeOf(m);
    const check = () => {
      const { v1, v2 } = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st);
      const base = scrollLayoutDomain(m), [x, y] = tcGroup(base).p0;
      const error = Math.hypot(x - u*v1[0] - v*v2[0], y - u*v1[1] - v*v2[1]);
      assert.ok(error < 1e-9, sig + ' at ' + m.st.len + ', ' + m.st.tw + ' shifted ' + error);
    };
    for (let i = 0; i <= 420; i++) {
      setLen(m, 1, lo + (hi - lo) * i / 420);
      check();
    }
    if (!m.euclid || m.st.dim === 2) for (const length of [lo, 2, hi]) {
      setLen(m, 1, length);
      for (let i = -249; i <= 249; i++) {
        setTw(m, 1, i / 500);
        check();
      }
    }
  }
});

test('crossing a lattice tie keeps the centre, scale and tip of the 2222 scroll', () => {
  const m = decode('k=2222&e=01.32_2_0_1');
  for (const length of [1, 2, Math.sqrt(8), 4.5]) for (const twist of [-0.25, 0, 0.25]) {
    setLen(m, 1, length);
    setTw(m, 1, twist);
    const { set: before } = layout('2222', m);
    for (const sign of [-1, 1]) {
      setLen(m, 1, length + sign * 1e-7);
      setTw(m, 1, twist + sign * 1e-7);
      const { set: after } = layout('2222', m);
      assert.ok(Math.abs(after.r - before.r) < 1e-5, 'radius at ' + [length, twist]);
      assert.ok(clockDist('E', after.q, before.q) < 1e-5);
      assert.ok(clockDist('E', after.bodies[0][0], before.bodies[0][0]) < 1e-5);
    }
  }
});

test('a 2222 Cut keeps its whole piece even when its home point leaves the reduced cell', () => {
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const m = makeModel('2222'), before = { ...m }, base = scrollLayoutDomain(m);
    doCut(m, { f: i }, { f: j });
    const frame = scrollFrameAfter(before, base, m, scrollLayoutDomain(m));
    setLen(m, 1, rangeOf(m).hi);
    for (const twist of [-0.45, -0.08, 0.08, 0.45]) {
      setTw(m, 1, twist);
      const { p0, els } = tcGroup(scrollLayoutDomain(m, frame));
      const { poly } = dirichletCell('E', p0, els);
      const area = 0.5 * Math.abs(poly.reduce((sum, p, k) => {
        const q = poly[(k + 1) % poly.length];
        return sum + p[0]*q[1] - p[1]*q[0];
      }, 0));
      assert.ok(Math.abs(area - AREA) < 1e-7, 'Cut ' + [i, j] + ' Twist ' + twist + ' area ' + area);
    }
  }
});
