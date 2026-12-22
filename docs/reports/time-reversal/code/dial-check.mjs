#!/usr/bin/env node
// dial-check.mjs — checks the dial's core (code/figs/dial-core.js) against the facts the page quotes and against the
// app's own functions, read from the worktree's src/tc-group.js:
//
//   1. the ∗642 values at tc=t4.r1.0.r2: a·c = 3 (¾ of the period, 4.5 s) and c·a = 1 (¼, 1.5 s), each of order 4;
//   2. for every m the dial offers (2, 3, 4, 6), every pair of the 2m values and 48 moments of the circle: the motion of
//      A·B (law.js valMul) is the motion of B followed by that of A, and law.js valMul is the app's valMul;
//   3. a mirror leaves exactly two moments where they are, t/2m and t/2m + ½ (0.75 s and 3.75 s for r1 at m = 4); a
//      turn by t/m moves every moment by t/m; the law's valTime undoes the dial's motion;
//   4. the values a and c make: 8, in the order imageOf finds them (0, r1, r2, 3, 1, r0, r3, 2), the app's imageOf
//      the same; 4 keep time and 4 turn it round;
//   5. how many ordered pairs (A, B) have A·B = B·A at each m (2m values, so (2m)² pairs);
//   6. the presets' ∗642 as the app opens it (makeModel, tcGens, tcRelations, tcParse, tcImages): three mirrors a, b, c
//      with a = r1, b = 0, c = r2 at m = 4, a and c meeting at the corner (c a)⁴, and the same 8 values.
//
//   node docs/reports/time-reversal/code/dial-check.mjs     (under a second; exit 1 on any failure)
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as D from './figs/dial-core.js';
import { valMul, valKey, valTime } from './law.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');
const G = await import(pathToFileURL(path.join(ROOT, 'src', 'tc-group.js')).href);

let bad = 0;
const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) bad++; };
const gap = (a, b) => Math.abs(((a - b) % 1 + 1.5) % 1 - 0.5);       // the short way round the circle
const sec = (x) => +(x * D.T).toFixed(4);
/** Whether the presets that name ∗642's a, b, c set them to the app's values at m = 4. */
const PRESET_OK = (im) => D.PRESETS.every((p) => [p.A, p.B].every(([t, r, name]) => !name || (p.m === 4
  && valKey(D.value(t, r, 4)) === valKey(im['abc'.indexOf(name)]))));

// 1. ∗642's a and c
const a = D.value(1, 1, 4), b = D.value(0, 0, 4), c = D.value(2, 1, 4);
const ac = D.times(a, c, 4), ca = D.times(c, a, 4);
ok(D.nameOf(ac) === '3' && D.nameOf(ca) === '1', `a·c = ${D.nameOf(ac)}, c·a = ${D.nameOf(ca)} (a = r1, c = r2, m = 4)`);
const mac = D.motionOf(ac, 4), mca = D.motionOf(ca, 4);
ok(mac.kind === 'turn' && mac.by === 0.75 && mca.kind === 'turn' && mca.by === 0.25,
  `a·c turns the circle by ${mac.by} (${sec(mac.by)} s), c·a by ${mca.by} (${sec(mca.by)} s)`);
ok(D.orderOf(ac, 4) === 4 && D.orderOf(ca, 4) === 4, `a·c and c·a each come back after ${D.orderOf(ac, 4)} turns: (ac)⁴ = 0`);
ok(D.nameOf(D.times(a, b, 4)) === 'r1' && D.nameOf(D.times(b, a, 4)) === 'r1', 'a·b = b·a = r1: b moves nothing');
const r0 = D.value(0, 1, 4), r2 = D.value(2, 1, 4);
ok(D.nameOf(D.times(r0, r2, 4)) === '2' && D.nameOf(D.times(r2, r0, 4)) === '2', 'r0·r2 = r2·r0 = 2: mirrors at right angles make the half turn either way');
const x0 = 0.5 / D.T;                                                  // the dial's first moment, 0.5 s
ok([D.moveOf(a, 4, x0), D.moveOf(c, 4, x0), D.moveOf(ac, 4, x0), D.moveOf(ca, 4, x0)].map(sec).join(' ') === '1 2.5 5 2',
  'at x = 0.5 s: a(x) = 1 s, c(x) = 2.5 s, a·c(x) = a(c(x)) = 5 s, c·a(x) = c(a(x)) = 2 s');

// 2. products are motions done one after the other; law.js valMul is the app's
let worstMul = 0, pairs = 0, appSame = 0, appPairs = 0;
for (const m of D.MS) {
  const all = D.allValues(m);
  for (const A of all) for (const B of all) {
    const AB = D.times(A, B, m);
    pairs++;
    for (let k = 0; k < 48; k++) {
      const x = k / 48 + 0.0137;
      worstMul = Math.max(worstMul, gap(D.moveOf(AB, m, x), D.moveOf(A, m, D.moveOf(B, m, x))));
    }
    appPairs++;
    if (valKey(G.valMul(A, B, m)) === valKey(AB)) appSame++;
  }
}
ok(worstMul < 1e-12, `(A·B)(x) = A(B(x)) for ${pairs} pairs at m = ${D.MS.join(', ')} and 48 moments each: worst ${worstMul.toExponential(1)}`);
ok(appSame === appPairs, `law.js valMul against the app's (src/tc-group.js): ${appSame} of ${appPairs} the same`);

// 3. mirrors, turns, and the law's own reading
let mirrorsOk = true, turnsOk = true, lawWorst = 0, mirrors = 0, turns = 0;
for (const m of D.MS) {
  for (const v of D.allValues(m)) {
    const mo = D.motionOf(v, m);
    const fixedAt = [];
    for (let k = 0; k < 4 * m; k++) { const x = k / (4 * m); if (gap(D.moveOf(v, m, x), x) < 1e-12) fixedAt.push(x); }
    if (mo.kind === 'mirror') {
      mirrors++;
      const want = [v.t / (2 * m), v.t / (2 * m) + 0.5];
      if (fixedAt.length !== 2 || gap(fixedAt[0], want[0]) > 1e-12 || gap(fixedAt[1], want[1]) > 1e-12) mirrorsOk = false;
      if (gap(mo.fixed[0], want[0]) > 1e-12 || gap(mo.fixed[1], want[1]) > 1e-12) mirrorsOk = false;
      for (let k = 0; k < 97; k++) {               // and nowhere else: x and its image are 2|x − f| apart
        const x = k / 97 + 0.003;
        const d = Math.min(gap(x, want[0]), gap(x, want[1]));
        if (d > 1e-6 && gap(D.moveOf(v, m, x), x) < 1e-9) mirrorsOk = false;
      }
    } else {
      turns++;
      for (let k = 0; k < 24; k++) { const x = k / 24 + 0.01; if (gap(D.moveOf(v, m, x) - x, v.t / m) > 1e-12) turnsOk = false; }
      if (v.t === 0 ? fixedAt.length !== 4 * m : fixedAt.length !== 0) turnsOk = false;
    }
    for (let k = 0; k < 24; k++) { const x = k / 24 + 0.02; lawWorst = Math.max(lawWorst, gap(valTime(v, m, D.moveOf(v, m, x)), x)); }
  }
}
ok(mirrorsOk, `each of the ${mirrors} mirrors leaves exactly two moments where they are, t/2m and t/2m + ½`);
const fa = D.motionOf(a, 4).fixed.map(sec), fc = D.motionOf(c, 4).fixed.map(sec);
ok(fa.join(' ') === '0.75 3.75' && fc.join(' ') === '1.5 4.5', `a's mirror leaves ${fa.join(' s and ')} s, c's ${fc.join(' s and ')} s`);
ok(turnsOk, `each of the ${turns} values that keep time moves every moment by t/m (and 0 moves nothing)`);
ok(lawWorst < 1e-12, `the law's valTime undoes the dial's motion, valTime(v, m, v(x)) = x: worst ${lawWorst.toExponential(1)}`);

// 4. what a and c make
const gen = D.generated([a, c], 4), names = gen.map(D.nameOf);
ok(names.join(' ') === '0 r1 r2 3 1 r0 r3 2', `a and c make ${gen.length} values: ${names.join(', ')}`);
const app = G.imageOf([a, c], 4).list.map(D.nameOf);
ok(app.join(' ') === names.join(' '), `the app's imageOf of a and c: ${app.join(', ')}`);
const app3 = G.imageOf([a, b, c], 4).list.map(D.nameOf);
ok(app3.join(' ') === names.join(' '), `with b too (imageOf of a, b, c): the same ${app3.length}`);
ok(gen.filter((v) => v.r).length === 4, `${gen.filter((v) => !v.r).length} of them keep time, ${gen.filter((v) => v.r).length} turn it round`);

// 5. how often the order does not matter
const want = { 2: [16, 16], 3: [18, 36], 4: [40, 64], 6: [72, 144] };
for (const m of D.MS) {
  const { pairs: n, of } = D.commuting(m);
  ok(n === want[m][0] && of === want[m][1], `m = ${m}: of the ${of} ordered pairs (A, B), ${n} have A·B = B·A`);
}

// 6. ∗642 at the address, as the app reads it
{
  const src = (f) => import(pathToFileURL(path.join(ROOT, 'src', f)).href);
  const { makeModel } = await src('model.js');
  const { baseFluidDomain } = await src('fluid-domain.js');
  const { tcClear, tcParse, tcImages } = await src('tc-store.js');
  const { tcGens, tcRelations } = await src('tc-kernel.js');
  tcClear();
  const base = baseFluidDomain(makeModel('*642'));
  const gens = tcGens(base, 0), rels = tcRelations(base).words.map((w) => G.wordText(G.reduceWord(w)));
  const parsed = tcParse('t4.r1.0.r2'), im = tcImages(parsed, gens.length);
  ok(gens.map((g) => g.name + ':' + g.what.type).join(' ') === 'a:mirror b:mirror c:mirror', `∗642's generators: ${gens.map((g) => g.name + ' (' + g.what.type + ')').join(', ')}`);
  ok(rels.includes('(c a)⁴'), `∗642's relations: ${rels.join(', ')}; a and c meet at a corner of order 4`);
  ok(parsed.m === 4 && im.map(D.nameOf).join(' ') === 'r1 0 r2', `at t4.r1.0.r2 the app reads m = ${parsed.m}, a = ${D.nameOf(im[0])}, b = ${D.nameOf(im[1])}, c = ${D.nameOf(im[2])}`);
  ok(PRESET_OK(im), 'the presets set those values');
  const all = G.imageOf(im, parsed.m).list.map(D.nameOf).join(' ');
  ok(all === names.join(' '), `∗642's copies at the address have the values ${all.split(' ').join(', ')}`);
}

console.log(bad ? `\n${bad} check(s) FAILED` : '\nall checks pass');
process.exit(bad ? 1 : 0);
