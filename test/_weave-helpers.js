import assert from 'node:assert/strict';
import { weave, linesOf, bandOf, W0 } from '../src/weave.js';
import { makeModel, parseSignature, decode, cutsOf, piecesOf, doCut, setTw, setLen, rangeOf, refresh } from '../src/model.js';
import { tilesNear } from '../src/tile-walk.js';
import { modelOf } from '../src/flat.js';

export const FIRST = 'k=oo33&p=bBc.0ad.cde.e1A&c=2_0.264_1_o0/2_0_2_o1/3.6_0.13428_0/2.17_-0.218_3/7.10763_-0.22626_0&a=1.703_-1.8401_-0.1832_0.5611_0_0&v=2_2.9458910147_1.0816600607_3.0690270852';
export const SECOND = 'k=oo33&p=0ac.B1d.dce.beA&c=2_-0.09159_1_o0/2_0.307_2_o1/7.38466_0.5_3/7.38466_-0.054_4/7.1315_-0.402_5&a=1.703_-2.4858_-0.1832_0_0_-0.1832&v=2_0_0_-0.3288656644';

export const model = (sig) => (/=/.test(sig) ? decode(sig) : makeModel(parseSignature(sig)));
export const copy = (m) => refresh({ kind: m.kind, st: structuredClone(m.st) });
export const nameOf = (sig) => (sig === FIRST ? 'oo33 (his first state)' : sig === SECOND ? 'oo33 (his second state)' : sig);

export function withCuts(m, n = 1) {
  for (let k = 0; k < n; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
  return m;
}

export function shaken(m, R, amount = 1) {
  const c = copy(m);
  if (c.kind === 'E') { setLen(c, 1, 1.2 + 1.6 * R(), true); setTw(c, 1, (R() - 0.5) * 0.9, true); return refresh(c); }
  for (const [id, cut] of Object.entries(c.st.cuts)) {
    if (cut.arc !== undefined) continue;
    setLen(c, id, Math.min(4.2, Math.max(1, cut.len * (1 + amount * (R() - 0.5) * 0.7))), true);
    if (cut.mir === undefined) setTw(c, id, amount * (R() - 0.5) * 0.9, true);
  }
  return refresh(c);
}

export function picture(m, W, R, tiles = null) {
  if (m.kind === 'E') return linesOf(m, W, null, R).map((l) => { const a = -l.t[1], b = l.t[0]; return { n: [a, b, -(a * l.p[0] + b * l.p[1])], len: W.classes[l.k].len, k: l.k }; });
  return linesOf(m, W, tiles || tilesNear(m.geo, R), R).map((l) => ({ n: l.n, len: W.classes[l.k].len, k: l.k }));
}

export const reachOf = (m, l) => (m.kind === 'E' ? Math.abs(l.n[2]) : Math.asinh(Math.abs(l.n[2])));
export const sameLine = (a, b, tol) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1, w = tol * (1 + Math.abs(a[2])); return Math.abs(a[0] - s * b[0]) < w && Math.abs(a[1] - s * b[1]) < w && Math.abs(a[2] - s * b[2]) < w; };

export function lacking(m, A, B, r, tol = 1e-7) {
  let lost = 0;
  for (const a of A) if (reachOf(m, a) <= r && !B.some((b) => Math.abs(b.len - a.len) < 1e-6 && sameLine(a.n, b.n, tol))) lost++;
  return lost;
}

export function twice(A, tol = 1e-6) {
  let n = 0;
  for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) if (A[i].k === A[j].k && sameLine(A[i].n, A[j].n, tol)) n++;
  return n;
}

export function census(W) {
  const most = (W.cut + W.MARGIN) * W.lmin * (1 - 1e-6), simple = [], other = [];
  for (const c of W.classes) if (c.len <= most) (c.simple ? simple : other).push(c.len);
  return { simple: simple.sort((a, b) => a - b), other: other.sort((a, b) => a - b) };
}

export const sameLengths = (a, b, tol = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < tol);
export const lengths = (W) => W.classes.map((c) => c.len.toFixed(3)).join(' ');
export const inSight = (W) => W.classes.map((c, k) => ({ c, half: bandOf(W, k).half })).filter((x) => x.half > 0);

const BEND = 20;
const line = (name, tag, o) => `${name} ${tag}: ${o.walks} searches, kept <= ${o.kept}, lmin ${o.lmin[0].toFixed(3)}..${o.lmin[1].toFixed(3)}; per unit of the slider: length ${o.len.toFixed(2)}, line ${o.line.toFixed(2)}, bend ${o.bend.toFixed(1)} and ${o.bendLine.toFixed(1)}; a band by <= ${o.half.toFixed(3)} W0 a step; born ${o.born}; stale <= ${o.stale.toFixed(2)}; ${o.compared} held against a new search`;

export function sweep(m, id, what, { steps = 200, every = 10, th = 1 } = {}) {
  const r = rangeOf(m), a = what === 'tw' ? -0.5 : r.lo, b = what === 'tw' ? 0.5 : r.hi, tag = `cut ${id} ${what}`;
  const set = (v) => (what === 'tw' ? setTw(m, id, v) : setLen(m, id, v));
  const lenOf = () => (m.kind === 'E' ? m.st.len : m.st.cuts[id].len);
  const out = { walks: 0, len: 0, line: 0, half: 0, bend: 0, bendLine: 0, born: 0, kept: 0, lmin: [Infinity, 0], stale: 0, compared: 0, capped: 0 };
  set(a);
  const table = (V) => new Map(V.classes.map((c, k) => [c.key, { c, half: bandOf(V, k).half, x: c.len / V.lmin }]));
  let W = weave(m), was = table(W), v0 = a, cutWas = W.cut, unitWas = 0;
  for (let i = 1; i <= steps; i++) {
    const v1 = a + ((b - a) * i) / steps;
    set(v1);
    const unit = what === 'tw' ? Math.abs(v1 - v0) * lenOf() : Math.abs(v1 - v0), keys = W.classes.map((c) => c.key);
    W = weave(m, W);
    if (m.kind === 'H') assert.deepEqual(W.classes.map((c) => c.key), keys, `${tag}, step ${i}: a refresh keeps the classes and their order`);
    assert.equal(W.fresh, m.kind === 'E');
    out.stale = Math.max(out.stale, W.stale);
    if (W.stale >= th) { W = weave(m, null, { was: W }); out.walks++; assert.equal(W.stale, 0); }
    if (W.capped) out.capped++;
    const now = table(W);
    out.kept = Math.max(out.kept, W.classes.length); out.lmin = [Math.min(out.lmin[0], W.lmin), Math.max(out.lmin[1], W.lmin)];
    for (const [key, q] of now) {
      const p = was.get(key);
      if (!p) {
        assert.ok(q.half <= 0.3 * W0, `${tag}, step ${i} (${v1.toFixed(4)}): the class ${key}, ${q.c.len.toFixed(4)} long, comes into the weave ${(q.half / W0).toFixed(2)} W0 wide`);
        if (q.c.born) out.born++;
        continue;
      }
      assert.ok(!q.c.lost, `${tag}, step ${i}: the class ${key} is lost`);
      const dl = q.c.len - p.c.len;
      // (2222 keeps the way across its cut at every Length: 4 / L long, which goes 6.25 times as fast as the slider at its short end)
      assert.ok(Math.abs(dl) <= (m.kind === 'E' ? 6.3 : 4) * unit + 1e-9, `${tag}, step ${i} (${v1.toFixed(4)}): the class ${key} is ${p.c.len.toFixed(5)} then ${q.c.len.toFixed(5)} long, for a step of ${unit.toFixed(5)}`);
      out.len = Math.max(out.len, Math.abs(dl) / unit);
      const sameWord = m.kind === 'H' && p.c.base.y === q.c.base.y && p.c.base.par === q.c.base.par && p.c.word.length === q.c.word.length && p.c.word.every((s, j) => s === q.c.word[j]);
      let dn = null;
      if (sameWord) {
        dn = [q.c.n[0] - p.c.n[0], q.c.n[1] - p.c.n[1], q.c.n[2] - p.c.n[2]];
        const d = Math.hypot(dn[0], dn[1], dn[2]) / (1 + Math.abs(q.c.n[2]));
        assert.ok(d <= 6 * unit + 1e-9, `${tag}, step ${i} (${v1.toFixed(4)}): the line of ${key} moves by ${d.toFixed(5)}, for a step of ${unit.toFixed(5)}`);
        out.line = Math.max(out.line, d / unit);
      }
      if (p.dl !== undefined && Math.abs(unit - unitWas) < 1e-9 + 1e-6 * unit) {
        const bend = Math.abs(dl - p.dl);
        assert.ok(bend <= BEND * unit * unit + 1e-9, `${tag}, step ${i} (${v1.toFixed(4)}): the length of ${key} moved by ${p.dl.toExponential(3)}, then by ${dl.toExponential(3)}: a jump`);
        out.bend = Math.max(out.bend, bend / (unit * unit));
        if (dn && p.dn) {
          const bn = Math.hypot(dn[0] - p.dn[0], dn[1] - p.dn[1], dn[2] - p.dn[2]) / (1 + Math.abs(q.c.n[2]));
          assert.ok(bn <= BEND * unit * unit + 1e-9, `${tag}, step ${i} (${v1.toFixed(4)}): the line of ${key} moved by fits and starts (${bn.toExponential(3)} for a step of ${unit.toFixed(5)})`);
          out.bendLine = Math.max(out.bendLine, bn / (unit * unit));
        }
      }
      q.dl = dl; q.dn = dn;
      const dh = Math.abs(q.half - p.half);
      if (Math.abs(W.cut - cutWas) < 1e-12) assert.ok(dh <= (1.5 * W0 / (W.cut - W.fade0)) * Math.abs(q.x - p.x) * 1.001 + 1e-12, `${tag}, step ${i}: the band of ${key} moves by ${(dh / W0).toFixed(4)} W0 while its length over lmin moves by ${Math.abs(q.x - p.x).toFixed(5)}`);
      out.half = Math.max(out.half, dh / W0);
    }
    for (const [key, p] of was) if (!now.has(key)) assert.ok(p.half <= 0.02 * W0, `${tag}, step ${i} (${v1.toFixed(4)}): the class ${key}, ${(p.half / W0).toFixed(2)} W0 wide, is gone from the weave`);
    if (i % every === 0) {
      const F = weave(m), x = inSight(W).map((q) => q.c.len).sort((p, q) => p - q), y = inSight(F).map((q) => q.c.len).sort((p, q) => p - q);
      assert.ok(Math.abs(W.lmin - F.lmin) < 1e-9, `${tag}, step ${i}: lmin ${W.lmin} kept, ${F.lmin} anew`);
      assert.ok(sameLengths(x, y, 1e-9), `${tag}, step ${i} (${v1.toFixed(4)}): in sight, kept ${x.map((v) => v.toFixed(4)).join(' ')}; anew ${y.map((v) => v.toFixed(4)).join(' ')}`);
      assert.equal(W.cut, F.cut);
      out.compared++;
    }
    was = now; v0 = v1; cutWas = W.cut; unitWas = unit;
  }
  return out;
}

export function sweepAll(t, sig, cuts = 0, opts = {}) {
  const m0 = withCuts(model(sig), cuts), shown = cutsOf(m0);
  assert.ok(shown.length > 0, nameOf(sig) + ' has a slider');
  let n = 0;
  for (const cut of shown) for (const what of ['tw', 'len']) {
    if (what === 'tw' && cut.mir !== undefined) continue;
    const o = sweep(copy(m0), cut.id, what, opts);
    t.diagnostic(line(nameOf(sig), `cut ${cut.id} ${what}`, o));
    n++;
  }
  return n;
}

export function setAll(m0, ids, lens, tws) {
  const m = copy(m0);
  ids.forEach((id, j) => { setLen(m, id, lens[j], true); if (m.st.cuts[id].mir === undefined) setTw(m, id, tws[j], true); });
  return refresh(m);
}
export const numbersOf = (m) => Object.keys(m.st.cuts).filter((id) => m.st.cuts[id].arc === undefined);
