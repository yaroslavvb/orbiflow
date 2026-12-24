import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSignature } from '../src/signature.js';
import { doCut, doJoin, endTokens, makeModel, pan, preview, setLen } from '../src/model.js';
import { likeCut } from '../src/body-chain.js';
import { createBodyFigure, figureAhead } from '../src/body-figure.js';
import { whole } from '../src/in-steps.js';

const model = (s) => makeModel(parseSignature(s)), ends = (m, two) => [...two].map((t) => endTokens(m).end(t));
/** What the printed pass is given: where the points stand, their places in the picture, and the triangles. */
const shown = (f, m) => { f.stand(1, 0); f.stand(1, 5000); const { pos, uv, tri } = f.record(m).mesh.at(1); return { pos: Array.from(pos), uv: Array.from(uv), tri: Array.from(tri), open: f.cuts.slice() }; };
const alike = (a, b, why) => {
  assert.deepEqual([a.tri, a.open, a.pos.length], [b.tri, b.open, b.pos.length], why);
  for (const k of ['pos', 'uv']) assert.ok(a[k].every((v, i) => Math.abs(v - b[k][i]) < 1e-5), `${why}: ${k}`);
};

test('a figure that was made ahead is the one that the scissors would have made, also where the pattern was dragged meanwhile', () => {
  for (const s of ['oo', '3333', 'o33']) {
    const m = model(s), steps = figureAhead(m);
    steps.next();
    pan(m, [0, 0, 1], [Math.sinh(0.3), 0, Math.cosh(0.3)]);
    const made = whole(steps), now = createBodyFigure(m);
    for (const f of [made, now]) f.cutAs(m);
    alike(shown(made, m), shown(now, m), s);
  }
});

test('a cut that was foreseen leaves the body as one that was not, and one for other ends, or for other Lengths, is not taken for it', () => {
  for (const [s, two, others] of [['oo', 'Ab', 'ab'], ['3333', '01', '12'], ['o33', 'a0', '01']]) {
    const run = (prepare) => {
      const m = model(s), f = createBodyFigure(m);
      f.cutAs(m); f.stand(1, 0);
      const made = prepare(m, f), before = { ...m }, { cut } = f;
      doCut(m, ...ends(m, two));
      assert.ok(f.after(before, m) && f.cut !== cut, s);
      // (what was made for this cut is what stands there now)
      if (made) assert.equal(f.cut, made, s);
      return shown(f, m);
    };
    const plain = run(() => {});
    alike(run((m, f) => whole(f.foresee(m, ends(m, two)))), plain, `${s}, foreseen`);
    alike(run((m, f) => { const steps = f.foresee(m, ends(m, two)); steps.next(); steps.next(); return null; }), plain, `${s}, begun`);
    alike(run((m, f) => { assert.ok(whole(f.foresee(m, ends(m, others)))); return null; }), plain, `${s}, other ends`);
    alike(run((m, f) => { const c = Object.keys(m.st.cuts)[0], { len } = m.st.cuts[c]; setLen(m, c, len + 0.4); assert.ok(whole(f.foresee(m, ends(m, two)))); setLen(m, c, len); return null; }), plain, `${s}, other Lengths`);
  }
});

test('a cut or a Join that comes while the pieces are still on their way from the last one takes them from where they stand', () => {
  // (the second of two within the second began from where the first would have ended: the pieces leapt by up to 7 % of the size)
  for (const [s, two, next] of [['oo', 'Ab', 'Aa'], ['3333', '01', '02'], ['22222', '01', '34']]) {
    const m = model(s), f = createBodyFigure(m), told = (go) => { const before = { ...m }; go(); assert.ok(f.after(before, m), s); };
    f.cutAs(m); f.stand(1, 0); f.record(m);
    let was = null, most = 0, t = 0, id = null;
    const see = (until) => { for (; t < until; t += 16.7) { f.stand(1, t); const { pos } = f.record(m).mesh.at(1); if (was?.length === pos.length) for (let i = 0; i < pos.length; i++) most = Math.max(most, Math.abs(pos[i] - was[i])); was = Float32Array.from(pos); } };
    told(() => { ({ id } = doCut(m, ...ends(m, two))); }); see(400);
    told(() => doJoin(m, id)); see(700);
    told(() => doCut(m, ...ends(m, next))); see(2200);
    assert.ok(most < 0.006 * f.size, `${s}: from one picture to the next a point goes ${(100 * most / f.size).toFixed(2)} % of the size`);
    assert.ok(!f.moving);
  }
});

test('a sphere with many cone points has its body, with every name at its own point, in short steps', () => {
  // (looked for among 60 ways to cut it like itself, all in one step: 17 points of order 2 held the page for two seconds and had no body, and nine sixes had the print and the names three points on)
  for (const s of ['666666666', '22222222222222222', 'ooo', '3333']) {
    const m = model(s), like = likeCut(model(s), m);
    assert.ok(like && [...like.ends].every(([a, b]) => a === b), `${s}: ${like && [...like.ends].join(' ')}`);
  }
  const m = model('22222222222222222'), steps = figureAhead(m);
  let n = 0, r = steps.next();
  for (; !r.done; n++) r = steps.next();
  assert.ok(r.value, 'no body');
  assert.ok(n > 30, `made in ${n} steps`);
  r.value.cutAs(m); r.value.stand(1, 0); r.value.record(m);
  assert.equal(r.value.marks([0, 0, 1]).filter((x) => x.f !== undefined).length, 17);
});

test('the loop is there for every two ends that the page can cut about', () => {
  // (the search for the hexagon that a point of it lies in went from neighbour to nearer neighbour, and stuck where none of them is nearer: four to eleven pairs of these had no loop)
  for (const s of ['77777777', '88888888']) {
    const m = model(s), f = createBodyFigure(m), all = m.st.pants.flat().filter((e) => e.f !== undefined).map((e) => ({ f: e.f }));
    f.cutAs(m); f.stand(1, 0); f.record(m);
    let asked = 0;
    all.forEach((a, i) => all.slice(i + 1, i + 4).forEach((b) => { if (!preview(m, a, b).ok) return; asked++; f.loopAbout(m, [a, b]); assert.ok(f.dashes().length > 3, `${s}: no loop about ${a.f} and ${b.f}`); }));
    assert.ok(asked > 12, `${s}: ${asked} pairs`);
  }
});
