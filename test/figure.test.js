import test from 'node:test';
import assert from 'node:assert/strict';
import { build, retarget, mix } from '../src/figure-layout.js';
import { planCut, planJoin } from '../src/figure-cut.js';
import { pose } from '../src/figure.js';
import { lensAt } from '../src/figure-tube.js';
import { bodyR, GAP, Q2 } from '../src/figure-sizes.js';
import { V } from '../src/figure-homes.js';
import { makeModel, cutsOf, piecesOf, doCut, doJoin, setTw, setLen } from '../src/model.js';
import { rng } from './support.js';

const viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
const keyOf = (e) => (e.f !== undefined ? 'f' + e.f : 'c' + e.c);
/** Where every spike's tip and every rim is, by key (a rim: of each side). */
function marks(P) { const out = {}; for (const p of P.pieces) for (const e of p.ends) { if (e.kind === 'spike') out[e.key] = e.tip; else out[e.key + '@' + p.id] = e.rimC; } return out; }
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the two balls of a pinch are one ball at the start and two open necks at the end', () => {
  for (const [RX, alpha, Rc, Ro] of [[1.14, 0.9, 0.94, 0.94], [1.34, 0.85, 0.94, 1.24], [1.04, 1.4, 0.94, 0.94]]) {
    const a = lensAt(0, { RX, alpha }, Rc, Ro, 0.3), b = lensAt(1, { RX, alpha }, Rc, Ro, 0.3);
    assert.ok(Math.abs(a.rc - RX) < 1e-12 && Math.abs(a.ro - RX) < 1e-12 && Math.abs(a.ycap + a.xoth) < 1e-12 && a.gap === 0);
    assert.ok(Math.abs(a.rim - RX * Math.sin(alpha)) < 1e-9);
    assert.ok(Math.abs(b.rc - Rc) < 1e-12 && Math.abs(b.ro - Ro) < 1e-12 && Math.abs(b.rim - 0.3) < 1e-9 && Math.abs(b.gap - GAP) < 1e-12);
    assert.ok(Math.abs(b.ycap - Math.sqrt(Rc * Rc + Q2)) < 1e-12 && Math.abs(b.xoth - Math.sqrt(Ro * Ro + Q2)) < 1e-12);
    let prev = -1;
    for (let s = 0; s <= 1.0001; s += 0.02) { const l = lensAt(s, { RX, alpha }, Rc, Ro, 0.3), D = l.ycap + l.xoth; assert.ok(D >= prev - 1e-9, 'the two move apart, never back'); prev = D; assert.ok(l.rc > 0.5 && l.ro > 0.5 && Number.isFinite(l.rim)); }
  }
});

test('a figure is built for any state, flat when every twist is 0', () => {
  for (const sig of [[3, 3, 3, 3], [2, 2, 2, 2], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6, 7, 8, 9]]) {
    const m = makeModel(sig), L = build(viewOf(m)), P = pose(L, viewOf(m));
    assert.equal(P.pieces.length, 1);
    assert.equal(P.pieces[0].ends.length, sig.length);
    for (const e of P.pieces[0].ends) assert.ok(Math.abs(e.dir[1]) < 1e-12, 'in the plane of the ring');
    // no two feet overlap
    const es = P.pieces[0].ends;
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) assert.ok(Math.acos(Math.max(-1, Math.min(1, V.dot(es[i].dir, es[j].dir)))) > es[i].th0 + es[j].th0 - 1e-9);
  }
});

test('a cut starts as the same picture and ends at rest; so does a join', () => {
  const R = rng(9);
  for (const sig of [[3, 3, 3, 3], [2, 2, 2, 2], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6]]) {
    const m = makeModel(sig);
    let L = build(viewOf(m));
    for (let step = 0; step < 6; step++) {
      const big = piecesOf(m).filter((p) => p.ends.length >= 4);
      if (!big.length) break;
      const piece = big[Math.floor(R() * big.length)], x = piece.ends[Math.floor(R() * piece.ends.length)];
      let y = piece.ends[Math.floor(R() * piece.ends.length)];
      while (y === x) y = piece.ends[Math.floor(R() * piece.ends.length)];
      const before = viewOf(m), P0 = pose(L, before);
      const r = doCut(m, x, y);
      if (step === 1) setTw(m, r.id, 0.17);
      const view = viewOf(m), phases = planCut(L, view, { x: keyOf(x), y: keyOf(y), id: r.id });
      // every phase starts where the one before ended (as a picture), and the first starts at the picture before
      let last = marks(P0);
      for (const ph of phases) {
        const a = marks(pose(mix(ph.from, ph.to, 0), view));
        for (const k of Object.keys(last)) {
          const kk = a[k] ? k : Object.keys(a).find((q) => q.split('@')[0] === k.split('@')[0] && far(a[q], last[k]) < 1e-6);
          if (k.startsWith('f')) assert.ok(far(a[k], last[k]) < 1e-6, `${sig.join('')} step ${step}: spike ${k} jumps by ${far(a[k], last[k]).toFixed(4)} at a phase's start`);
          else assert.ok(kk, `${sig.join('')} step ${step}: rim ${k} jumps at a phase's start`);
        }
        for (let t = 0; t <= 1; t += 0.1) { const P = pose(mix(ph.from, ph.to, t), view); for (const p of P.pieces) { assert.ok(Number.isFinite(p.R + p.c[0] + p.c[1] + p.c[2]) && p.R > 0.4); for (const e of p.ends) assert.ok(Number.isFinite(e.dir[0]) && (e.kind === 'spike' || Number.isFinite(e.rimH + e.rimR + e.thB))); } }
        last = marks(pose(mix(ph.from, ph.to, 1), view));
      }
      L = phases[phases.length - 1].to;
      const fresh = pose(build(view), view), rest = pose(retarget(L, view), view);
      assert.equal(rest.pieces.length, fresh.pieces.length);
      assert.equal(rest.pieces.length, view.pieces.length);
      for (const p of rest.pieces) assert.ok(Math.abs(p.R - bodyR(p.ends.length)) < 1e-9, 'every piece has come to its size');
    }
    // join everything back, newest first
    for (const c of cutsOf(m).slice().reverse()) {
      const before = viewOf(m), P0 = marks(pose(L, before));
      doJoin(m, c.id);
      const view = viewOf(m), phases = planJoin(L, before, c.id);
      const a = marks(pose(mix(phases[0].from, phases[0].to, 0), before));
      for (const k of Object.keys(P0)) if (k.startsWith('f')) assert.ok(far(a[k], P0[k]) < 1e-6);
      const mid0 = marks(pose(mix(phases[0].from, phases[0].to, 1), before)), mid1 = marks(pose(mix(phases[1].from, phases[1].to, 0), view));
      for (const k of Object.keys(mid1)) if (k.startsWith('f')) assert.ok(far(mid0[k], mid1[k]) < 1e-6, `${sig.join('')}: joining ${c.id}: spike ${k} jumps by ${far(mid0[k], mid1[k]).toFixed(4)} as the two become one`);
      L = phases[1].to;
      assert.equal(Object.keys(L.pieces).length, view.pieces.length);
    }
    assert.equal(Object.keys(L.pieces).length, 1);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// His ask, Sun 29 Nov 2026: "There are a bit of excessive rotations there when I select the cut. Can you find a way to
// rotate the corners less?"

const deg = (a, b) => (Math.atan2(Math.hypot(...V.cross(a, b)), V.dot(a, b)) * 180) / Math.PI;
/** Where every cone point of the figure points, by key. */
const spikes = (P) => { const out = {}; for (const p of P.pieces) for (const e of p.ends) if (e.kind === 'spike') out[e.key] = e.dir; return out; };
/** How far each cone point's direction travels through the phases (degrees), and the most it is ever off where it began. */
function travel(phases, view, start) {
  const path = {}, off = {};
  let last = start;
  for (const k of Object.keys(start)) { path[k] = 0; off[k] = 0; }
  for (const ph of phases) for (let i = 0; i <= 20; i++) { const d = spikes(pose(mix(ph.from, ph.to, i / 20), view)); for (const k of Object.keys(d)) { path[k] += deg(last[k], d[k]); off[k] = Math.max(off[k], deg(start[k], d[k])); } last = d; }
  return { path, off, most: Math.max(...Object.values(path)) };
}

test('a Cut of two ends that stand side by side turns no cone point: the ball parts where they stand', () => {
  for (const sig of [[3, 3, 3, 3], [2, 2, 2, 2], [2, 3, 4, 5], [3, 3, 3, 3, 3], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6, 7, 8, 9]]) {
    for (let i = 0; i < sig.length; i++) {
      const m = makeModel(sig), L = build(viewOf(m)), start = spikes(pose(L, viewOf(m)));
      const x = { f: i }, y = { f: (i + 1) % sig.length }, r = doCut(m, x, y), view = viewOf(m);
      const phases = planCut(L, view, { x: keyOf(x), y: keyOf(y), id: r.id });
      assert.equal(phases.length, 1, `${sig.join('')} ${i}: nothing has to make room first`);
      const t = travel(phases, view, start);
      assert.ok(t.most < 1e-6, `${sig.join('')}: cutting ${i} and ${i + 1} turns a cone point by ${t.most.toFixed(3)} degrees`);
      // and the pieces it leaves are the model's
      const end = pose(retarget(phases[0].to, view), view);
      assert.equal(end.pieces.length, 2);
      for (const k of Object.keys(start)) assert.ok(deg(spikes(end)[k], start[k]) < 1e-6);
    }
  }
});

test('two ends that stand opposite lean a little, the others lean away, and nothing whirls round', () => {
  for (const [sig, x, y] of [[[3, 3, 3, 3], 0, 2], [[2, 2, 2, 2], 1, 3], [[2, 3, 4, 5], 0, 2], [[2, 2, 2, 2, 2, 2], 0, 3], [[3, 3, 3, 3, 3], 0, 2]]) {
    // seen from the side the loop does not face the eye, and nothing but the leaning happens
    for (const toward of [[1, 0, 0], [0, 1, 0], [0.31, 0.93, 0.2]]) {
      const m = makeModel(sig), L = build(viewOf(m)), start = spikes(pose(L, viewOf(m)));
      const r = doCut(m, { f: x }, { f: y }), view = viewOf(m), phases = planCut(L, view, { x: 'f' + x, y: 'f' + y, id: r.id, toward });
      assert.equal(phases.length, 2, 'they lean, then the ball parts');
      const lean = travel(phases.slice(0, 1), view, start), all = travel(phases, view, start);
      assert.ok(lean.most > 5 && lean.most < 33, `${sig.join('')}: the lean is small (${lean.most.toFixed(1)} degrees at most)`);
      // the two chosen lean towards each other, never apart
      const a0 = deg(start['f' + x], start['f' + y]), mid = spikes(pose(mix(phases[0].from, phases[0].to, 1), view));
      assert.ok(deg(mid['f' + x], mid['f' + y]) < a0 + 1e-6);
      assert.ok(all.most < (toward[0] === 1 ? 33 : 75), `${sig.join('')} seen from ${toward}: a cone point travels ${all.most.toFixed(1)} degrees in all`);
    }
  }
});

test('a Cut turns no piece, whatever twist the cut is born with; the Twist slider turns the far piece, a full turn for 1', () => {
  const m = makeModel([3, 3, 3, 3]);
  let L = build(viewOf(m));
  const r = doCut(m, { f: 0 }, { f: 2 }), tw0 = cutsOf(m)[0].tw;
  assert.ok(Math.abs(Math.abs(tw0) - 0.25) < 1e-9, 'the cut round two opposite corners of the default 3333 is born with a quarter twist');
  const view = viewOf(m), phases = planCut(L, view, { x: 'f0', y: 'f2', id: r.id, toward: [1, 0, 0] });
  L = retarget(phases[phases.length - 1].to, view);
  assert.equal(L.cuts[r.id].roll, 0, 'the far piece is not turned to show it');
  // the beads show it: across the cut they stand apart by the twist
  const beads = (P) => { const [a, b] = P.pieces.map((p) => p.ends.find((e) => e.kind === 'neck')); return deg(V.sub(a.mark, a.rimC), V.sub(b.mark, b.rimC)); };
  const P0 = pose(L, view);
  assert.ok(Math.abs(beads(P0) - 90) < 1e-6, `the beads stand a quarter turn apart (${beads(P0).toFixed(2)})`);
  const far = (P) => P.pieces.find((p) => p.id === L.cuts[r.id].b).F;
  setTw(m, r.id, tw0 + 0.2);
  const P1 = pose(retarget(L, viewOf(m)), viewOf(m));
  assert.ok(Math.abs(deg(far(P0)[1], far(P1)[1]) - 72) < 1e-6, 'a fifth of a twist turns the far piece a fifth of a turn');
  assert.ok(deg(far(P0)[2], far(P1)[2]) < 1e-9, 'about its neck');
  setTw(m, r.id, 0);
  const P2 = pose(retarget(L, viewOf(m)), viewOf(m));
  assert.ok(beads(P2) < 1e-6, 'at twist 0 the two beads face each other');
  setTw(m, r.id, tw0);
  const P3 = pose(retarget(L, viewOf(m)), viewOf(m));
  for (const k of Object.keys(spikes(P0))) assert.ok(deg(spikes(P0)[k], spikes(P3)[k]) < 1e-9, 'the slider put back, everything is where it was');
});

test('a Join after a Cut is the Cut run backwards: no cone point turns that did not have to', () => {
  for (const [sig, x, y] of [[[3, 3, 3, 3], 0, 1], [[3, 3, 3, 3], 0, 2], [[2, 2, 2, 2, 2, 2], 2, 3], [[2, 3, 4, 5, 6], 1, 3]]) {
    const m = makeModel(sig);
    let L = build(viewOf(m));
    const r = doCut(m, { f: x }, { f: y }), view = viewOf(m), cut = planCut(L, view, { x: 'f' + x, y: 'f' + y, id: r.id, toward: [1, 0, 0] });
    L = retarget(cut[cut.length - 1].to, view);
    const start = spikes(pose(L, view));
    doJoin(m, r.id);
    const join = planJoin(L, viewOf(m), r.id), t = travel(join.slice(0, 1), view, start), end = spikes(pose(retarget(join[1].to, viewOf(m)), viewOf(m)));
    assert.ok(t.most < 1e-6, `${sig.join('')}: joining back turns a cone point by ${t.most.toFixed(3)} degrees`);
    for (const k of Object.keys(start)) assert.ok(deg(end[k], start[k]) < 1e-6);
    assert.equal(join[1].seconds, 0, 'and nothing is spread out again afterwards');
  }
});

test('whatever is cut, joined and slid: no two feet overlap at rest, and a slider put back puts every end back', () => {
  const R = rng(4), foot = (e) => ((e.kind === 'spike' ? e.th0 : e.thB) * 180) / Math.PI;
  let pushed = 0;
  for (const sig of [[3, 3, 3, 3], [2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6, 7], [2, 2, 2, 2, 2, 2, 2, 2]]) {
    for (let run = 0; run < 4; run++) {
      const m = makeModel(sig);
      let L = build(viewOf(m));
      for (let step = 0; step < 10; step++) {
        const cuts = cutsOf(m), dice = R();
        if (cuts.length && dice < 0.3) {
          // a Length to its longest and back
          const c = cuts[Math.floor(R() * cuts.length)], before = spikes(pose(L, viewOf(m))), len = c.len;
          try { setLen(m, c.id, 7); } catch { continue; }
          const wide = spikes(pose(retarget(L, viewOf(m)), viewOf(m)));
          if (Object.keys(before).some((k) => deg(before[k], wide[k]) > 0.01)) pushed++;
          setLen(m, c.id, len);
          L = retarget(L, viewOf(m));
          const back = spikes(pose(L, viewOf(m)));
          for (const k of Object.keys(before)) assert.ok(deg(before[k], back[k]) < 1e-6, `${sig.join('')}: ${k} is ${deg(before[k], back[k]).toFixed(3)} degrees off after a Length went out and back`);
        } else if (cuts.length && dice < 0.45) {
          const c = cuts[Math.floor(R() * cuts.length)];
          doJoin(m, c.id);
          const ph = planJoin(L, viewOf(m), c.id);
          L = retarget(ph[ph.length - 1].to, viewOf(m));
        } else {
          const big = piecesOf(m).filter((p) => p.ends.length >= 4);
          if (!big.length) continue;
          const piece = big[Math.floor(R() * big.length)], x = piece.ends[Math.floor(R() * piece.ends.length)];
          let y = piece.ends[Math.floor(R() * piece.ends.length)];
          while (y === x) y = piece.ends[Math.floor(R() * piece.ends.length)];
          let r;
          try { r = doCut(m, x, y); } catch { continue; }
          const ph = planCut(L, viewOf(m), { x: keyOf(x), y: keyOf(y), id: r.id, toward: [[0, 1, 0], [0.31, 0.93, 0.2], [0.8, 0.5, 0.33]][Math.floor(R() * 3)] });
          L = retarget(ph[ph.length - 1].to, viewOf(m));
        }
        const P = pose(L, viewOf(m));
        assert.equal(P.pieces.length, viewOf(m).pieces.length);
        for (const p of P.pieces) for (let i = 0; i < p.ends.length; i++) for (let j = i + 1; j < p.ends.length; j++) assert.ok(deg(p.ends[i].dir, p.ends[j].dir) - foot(p.ends[i]) - foot(p.ends[j]) > 4.9, `${sig.join('')}: ${p.ends[i].key} and ${p.ends[j].key} stand too near`);
      }
    }
  }
  void pushed;   // (in these runs a neck always has room to widen; the next test stands an end in its way)
});

test('a neck that widens pushes what stands too near out of its way, and it comes back when the neck narrows', () => {
  const m = makeModel([3, 3, 3, 3]);
  let L = build(viewOf(m));
  const r = doCut(m, { f: 0 }, { f: 1 }), ph = planCut(L, viewOf(m), { x: 'f0', y: 'f1', id: r.id });
  L = retarget(ph[ph.length - 1].to, viewOf(m));
  // stand the cone point R at 62 degrees from the neck, on the piece that has both
  const near = Object.values(L.pieces).find((p) => p.ends.some((e) => e.key === 'f2')), neck = near.ends.find((e) => e.c === r.id), e = near.ends.find((q) => q.key === 'f2');
  const k = V.norm(V.cross(neck.d, e.d)), home = V.turn(neck.d, k, (62 * Math.PI) / 180);
  e.h = home; e.d = home;
  L = retarget(L, viewOf(m));
  const at = (LL) => { const P = pose(LL, viewOf(m)), p = P.pieces.find((q) => q.ends.some((x) => x.key === 'f2')); return deg(p.ends.find((x) => x.key === 'f2').dir, p.ends.find((x) => x.kind === 'neck').dir); };
  assert.ok(Math.abs(at(L) - 62) < 1e-6, 'it has room there while the cut is 2.63 long');
  const len = cutsOf(m)[0].len;
  setLen(m, r.id, 7);
  const wide = retarget(L, viewOf(m)), P = pose(wide, viewOf(m)), p = P.pieces.find((q) => q.ends.some((x) => x.key === 'f2'));
  const neckFoot = (p.ends.find((x) => x.kind === 'neck').thB * 180) / Math.PI, foot = (p.ends.find((x) => x.key === 'f2').th0 * 180) / Math.PI;
  assert.ok(at(wide) > 70 && Math.abs(at(wide) - neckFoot - foot - 5) < 1e-6, `the longest cut pushes it to ${at(wide).toFixed(1)} degrees: its foot 5 degrees clear of the neck's`);
  setLen(m, r.id, len);
  assert.ok(Math.abs(at(retarget(wide, viewOf(m))) - 62) < 1e-6, 'and it is back where it stood');
});

// his ask, Sun 29 Nov 2026: "make sure that the URL encoded whatever I'm doing on the screen"
test('a figure at rest is written down and stands again as it stood: every tip and every rim in its place', async () => {
  const { layoutToken, layoutFrom } = await import('../src/figure-layout.js');
  const { endTokens, featuresOf, parseSignature, encode, decode } = await import('../src/model.js');
  const R = rng(77);
  let turned = 0;
  for (const text of ['33333', '222222', 'o33', 'oooo', '333*', '333*4', 'o*22', '2222']) {
    const m = makeModel(parseSignature(text));
    let L = build(viewOf(m));
    const fresh = layoutToken(L, endTokens(m).of);
    // cut what can be cut, with the eye somewhere, and slide in between: the figure is no longer the one built anew
    for (let n = 0; n < 4; n++) {
      const open = piecesOf(m).find((p) => p.ends.length >= 4);
      if (!open) break;
      const i = Math.floor(R() * open.ends.length), j = (i + 1 + Math.floor(R() * (open.ends.length - 1))) % open.ends.length;
      let r;
      try { r = doCut(m, open.ends[i], open.ends[j]); } catch { continue; }
      const k = (e) => (e.f !== undefined ? 'f' + e.f : 'c' + e.c + (e.s === 0 ? '-' : e.s === 1 ? '+' : ''));
      const ph = planCut(L, viewOf(m), { x: k(open.ends[i]), y: k(open.ends[j]), id: r.id, toward: V.norm([R() - 0.5, R() - 0.5, R() - 0.5]) });
      L = retarget(ph[ph.length - 1].to, viewOf(m));
      const c = cutsOf(m)[Math.floor(R() * cutsOf(m).length)];
      if (c.mir === undefined) { setTw(m, c.id, R() - 0.5); L = retarget(L, viewOf(m)); }
    }
    const tok = endTokens(m), text1 = layoutToken(L, tok.of);
    assert.match(text1, /^[A-Za-z0-9_.-]+$/, text);
    if (text1 !== fresh) turned++;
    // read back on the model the address gives (its cuts are numbered anew, by their letters)
    const back = decode(encode(m)), tb = endTokens(back), L2 = layoutFrom(viewOf(back), text1, tb.end);
    assert.ok(L2, text + ': the figure is read back');
    assert.equal(layoutToken(L2, tb.of), text1, text + ': and written the same again');
    const A = pose(L, viewOf(m)), B = pose(L2, viewOf(back));
    assert.equal(A.pieces.length, B.pieces.length);
    assert.ok(Math.abs(A.radius - B.radius) < 2e-3 && far(A.centre, B.centre) < 2e-3, text);
    // (pieces are matched by what they carry; a tip or a rim by its feature's name in the address)
    const sigOf = (p, t) => p.ends.map((e) => t.of(e.f !== undefined ? { f: e.f } : e.s !== undefined ? { c: e.c, s: e.s } : { c: e.c })).sort().join('');
    for (const pa of A.pieces) {
      const pb = B.pieces.find((q) => sigOf(q, tb) === sigOf(pa, tok));
      assert.ok(pb, text);
      assert.ok(far(pa.c, pb.c) < 2e-3, `${text}: a piece stands ${far(pa.c, pb.c)} from where it stood`);
      pa.ends.forEach((ea) => {
        const name = tok.of(ea.f !== undefined ? { f: ea.f } : ea.s !== undefined ? { c: ea.c, s: ea.s } : { c: ea.c });
        const eb = pb.ends.find((q) => tb.of(q.f !== undefined ? { f: q.f } : q.s !== undefined ? { c: q.c, s: q.s } : { c: q.c }) === name);
        assert.ok(eb && eb.kind === ea.kind, text);
        const pa3 = ea.kind === 'spike' ? ea.tip : ea.rimC, pb3 = eb.kind === 'spike' ? eb.tip : eb.rimC;
        if (pa3 && pb3) assert.ok(far(pa3, pb3) < 3e-3, `${text} ${name}: ${far(pa3, pb3)} from its place`);
      });
    }
    // what is not this surface's is refused (the page then builds the figure anew)
    assert.equal(layoutFrom(viewOf(makeModel([2, 3, 4, 5, 6])), text1, endTokens(makeModel([2, 3, 4, 5, 6])).end), null);
    assert.equal(layoutFrom(viewOf(back), text1.slice(0, 9), tb.end), null);
    assert.equal(layoutFrom(viewOf(back), '', tb.end), null);
  }
  assert.ok(turned >= 5, 'the figures tried had been cut and turned');
});

test('multi-handle spheres (ooo, oooo, ooooo) place all handles symmetrically with non-overlapping collars', async () => {
  const { parseSignature } = await import('../src/model.js');
  for (const sig of ['ooo', 'oooo', 'ooooo']) {
    const m = makeModel(parseSignature(sig));
    const view = viewOf(m), P = pose(build(view), view), p = P.pieces[0], k = p.ends.length;
    assert.equal(P.tubes.length, k / 2);
    // Adjacent ports along the ring have equal angular spacing 360/k and clear feet (>= 5 deg gap)
    const expStep = 360 / k;
    for (let i = 0; i < k; i++) {
      const a = p.ends[i], b = p.ends[(i + 1) % k], sep = deg(a.dir, b.dir);
      assert.ok(Math.abs(sep - expStep) < 1e-5, `${sig} pair ${i}: sep=${sep.toFixed(4)} vs ${expStep}`);
      assert.ok(sep - ((a.thB + b.thB) * 180) / Math.PI > 4.9, `${sig} pair ${i}: collar overlap`);
    }
    // Every handle arch has identical chord length and apex radius
    const chords = P.tubes.map((t) => far(t.a.rimC, t.b.rimC));
    const midRs = P.tubes.map((t) => Math.hypot(...t.path[Math.floor(t.path.length / 2)]));
    for (let i = 1; i < P.tubes.length; i++) {
      assert.ok(Math.abs(chords[i] - chords[0]) < 1e-6, `${sig}: handle ${i} chord ${chords[i]} vs ${chords[0]}`);
      assert.ok(Math.abs(midRs[i] - midRs[0]) < 1e-6, `${sig}: handle ${i} midR ${midRs[i]} vs ${midRs[0]}`);
    }
  }
});

test('C3: oooo keeps non-overlapping neck collars even when sliders are stretched to high length', async () => {
  const { parseSignature, setLen } = await import('../src/model.js');
  const m = makeModel(parseSignature('oooo'));
  for (const c of cutsOf(m)) setLen(m, c.id, 6.0);
  const view = viewOf(m), P = pose(build(view), view), p = P.pieces[0], k = p.ends.length;
  for (let i = 0; i < k; i++) {
    const a = p.ends[i], b = p.ends[(i + 1) % k], sep = deg(a.dir, b.dir);
    assert.ok(sep - ((a.thB + b.thB) * 180) / Math.PI > 1.0, `high-len oooo pair ${i}: collar overlap sep=${sep.toFixed(2)}`);
  }
});
