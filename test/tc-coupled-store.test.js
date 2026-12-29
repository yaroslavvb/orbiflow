// The step of "Time + Color" (tc-store.js, `step`): time by itself moves every color on, so many with each beat, and the period is as many beats as it takes until
// all of them are back. When it holds, what an address says of it, and what an older page and Orbiflow Mini make of such an address.
//
// His ask, spoken Mon 28 Dec 2026, 18:27: "I want to have the third tab, which allows me to do [coupled] specifications. For instance, an example could be:
// advancing by half a period, also rotates the colors. Restrict attention to cyclic color permutations only". (n-1228-182757)
import test from 'node:test';
import assert from 'node:assert/strict';

import { stepHolds, tcBeats, tcClear, tcEffective, tcFresh, tcGet, tcIsPlain, tcParse, tcSet, tcStep, tcText } from '../src/tc-store.js';
import { gcd, mod, permIsId } from '../src/tc-group.js';
import { decode as miniReads } from '../mini/time-color/token.js';

const COUNTS = [2, 3, 4, 5, 6, 7, 8];
/** Every step in every count of colors, beside: no generator, or three; with colors, offsets in time and a time reversal on them or not; said in the standard generators or a smaller set. */
function* assignments() {
  for (const n of COUNTS) for (let step = 0; step < n; step++) for (const set of [0, 1]) for (const col of [[], [0, 0, 0], [1, 0, 1]]) for (const time of [[], [0, 0, 0], [1, 0, 0]]) for (const rev of [[], [0, 0, 1]]) {
    yield { ...tcFresh(), sig: 'E|*642', set, n, step, col, m: time.length || rev.length ? 2 : 1, time, rev };
  }
}

test('n-1228-182757: every step of every count of colors, alone and beside what the generators do, is said in the address and read back as it was', () => {
  let said = 0, held = 0;
  for (const a of assignments()) {
    tcClear(); tcSet(a);
    const now = tcGet(), text = tcText(), step = tcStep(), what = JSON.stringify(a), turned = a.rev.some(Boolean);
    // (a generator that turns time round makes time move the colors back: only a step that is its own way back holds there)
    assert.equal(step, !turned || (2 * a.step) % a.n === 0 ? a.step : 0, what);
    assert.equal(stepHolds(a.n, a.step, turned), step === a.step, what);
    assert.equal(tcBeats(), step ? a.n / gcd(a.n, step) : 1, `${what}: the beats until every color is back`);
    if (!step && a.step) held++;
    if (!text) { assert.ok(tcIsPlain() && !step, what); continue; }
    const back = tcParse(text);
    assert.match(text, /^[a-z0-9._]+$/, 'letters, digits, dots and underscores alone');
    assert.deepEqual([tcText(back), tcStep(back), back.n, back.set], [text, step, step || a.col.some(Boolean) ? a.n : 1, a.set], text);
    // (what the pictures take keeps the step, and with it the count of colors, whether a generator has a color or not)
    const taken = tcEffective(now);
    assert.deepEqual([tcText(taken), tcStep(taken), tcEffective(taken) === taken], [text, step, true], text);
    if (step) { said++; assert.ok(!tcIsPlain() && taken.n === a.n && text.startsWith(`g${a.set}.${step}_c${a.n}`), text); }
  }
  tcClear();
  assert.ok(said > 500 && held > 400, `${said} with a step, ${held} whose step does not hold`);
});

test('a step rests under permutations of the colors, and an address that asks for one there, or under a reversal that it does not go with, is read without', () => {
  tcSet({ ...tcFresh(), sig: 'x', n: 3, generic: true, perms: [[1, 0, 2]], step: 1 });
  assert.deepEqual([tcStep(), tcText()], [0, 'p3.102']);
  tcClear();
  for (const [asked, read] of [['g0.1_c3_t2.0.0.r0', 't2.0.0.r0'], ['g0.1_p3.120.012', 'p3.120.012'], ['g0.2_c2', ''], ['g0.1', ''], ['g0.x_c2.1', 'c2.1'], ['g0.7_c3', 'g0.1_c3']]) assert.equal(tcText(tcParse(asked)), read, asked);
});

/** The addresses that the specification names, word for word. */
const SAID = [
  ['g0.1_c2', { n: 2, step: 1 }], ['g0.1_c2.0.0.1_t2.0.0.1', { n: 2, step: 1, col: [0, 0, 1], m: 2, time: [0, 0, 1] }], ['g0.1_c3_t3.1.1.1', { n: 3, step: 1, m: 3, time: [1, 1, 1] }],
  ['g0.2_c4.1.1', { n: 4, step: 2, col: [1, 1] }], ['g1.1_c2.0.1', { set: 1, n: 2, step: 1, col: [0, 1] }],
];
/** tcParse as it was until Mon 28 Dec 2026 (bd071fbfa): what a page that was opened before then makes of an address. */
function readBefore(text) {
  const out = { set: 0, n: 1, generic: false, col: [], perms: [], m: 1, time: [], rev: [] };
  for (const part of text.split('_')) {
    const kind = part[0], rest = part.slice(1).split('.');
    if (kind === 'g') { out.set = Math.max(0, Math.min(3, parseInt(rest[0], 10) || 0)); continue; }
    const size = parseInt(rest[0], 10);
    if (!(size >= 2 && size <= 12)) return null;
    const vals = rest.slice(1);
    if (kind === 'c') { if (size > 8) return null; out.n = size; out.generic = false; out.col = vals.map((v) => mod(parseInt(v, 10) || 0, size)); }
    else if (kind === 'p') {
      if (size > 8) return null;
      out.n = size; out.generic = true;
      out.perms = vals.map((v) => v.split('').map((ch) => parseInt(ch, 10)));
      if (!out.perms.every((p) => p.length === size && permIsId(p.slice().sort((x, y) => x - y)))) return null;
    } else if (kind === 't') {
      out.m = size;
      out.rev = vals.map((v) => (v[0] === 'r' ? 1 : 0));
      out.time = vals.map((v) => mod(parseInt(v[0] === 'r' ? v.slice(1) : v, 10) || 0, size));
      if (!out.rev.some(Boolean)) out.rev = [];
    } else return null;
  }
  return out;
}

test('the addresses of a step say what they were agreed to say; an older page shows the colors and the times without it, and Orbiflow Mini says that they are the full page\'s', () => {
  for (const [text, says] of SAID) {
    const a = { ...tcFresh(), sig: 'x', ...says }, read = tcParse(text), { step, ...rest } = read;
    assert.equal(tcText(a), text);
    assert.deepEqual([read.set, read.n, step, read.m], [a.set, a.n, a.step, a.m], text);
    assert.deepEqual(readBefore(text), rest, `${text}: all but the step`);
    assert.equal(tcText({ ...tcFresh(), ...readBefore(text) }), tcText({ ...a, step: 0 }), `${text}: the offsets as they are without it, and nothing on for a step alone`);
    assert.throws(() => miniReads(text), /^Error: The colors and times of this link are only in the full Orbiflow\.$/);
  }
});
