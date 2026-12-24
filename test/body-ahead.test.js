import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSignature } from '../src/signature.js';
import { doCut, endTokens, makeModel, pan, setLen } from '../src/model.js';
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
