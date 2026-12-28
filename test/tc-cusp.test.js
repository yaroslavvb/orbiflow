// "Time + Color" in the Jets on a surface with a cusp or a funnel (his note of Fri 11 Dec 2026, 22:46: "I'm trying to do
// the time plus color modifications for the two three infinity, and it says not yet implemented. implement this
// functionality"). The fluid then runs on the piece of the symmetries that cost nothing, which has cusps and funnels of
// its own. Swept over the class: every surface of the catalogue with a cusp or a funnel, and typed ones, each under parts
// of the period and cycles of colours.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { MAX_FLUID_WALLS, buildFluidDomain, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcInfo } from '../src/tc-store.js';
import { tcGens, tcRows } from '../src/tc-kernel.js';
import { offsetsFit } from '../src/tc-group.js';
import { dice, checkPiece, fitting, checkLaw } from './_tc-piece.js';
import { precoded } from '../tools/jets-list.mjs';

tcSetRetryMs(0);
const TYPED = ['iix', '2ix', '3*i', 'i*2', '2i*', '*2ii', '*2i3i', '*24i', '*iiii', '34i', '44i', '223i', '2222i', '4ii', '7ii', '23ii', '2*ii', 'i*i', 'xxi', '*222i', 'o2i', 'ix*',
  '24f', '26f', '33f', '34f', '2if', '2fi', '23if', '3f*', '4f*', '2ff', 'fx', 'ffx', 'fi*', 'f*', 'f**', '2fx', '223f', '3fi', 'f2*', '*|*i', '*|*2', '*i|*', '*2|*3', '*2|*i', '*2|*|*', '*i|*i', '*|*|*|*'];

test('every surface with a cusp or a funnel, under parts of the period and cycles of colours: the piece, its cusps and cuffs, its veil', () => {
  const rnd = dice(23), seen = new Map();
  for (const sig of [...precoded(), ...TYPED]) {
    const m = makeModel(sig);
    if (!m || m.kind !== 'H') continue;
    tcClear();
    const base = buildFluidDomain(m);
    if (!base || !(base.hasFunnel || (base.allCusps && base.allCusps.length))) continue;
    const gens = tcGens(base, 0), rows = tcRows(base, 0), k = gens.length, had = { built: 0, large: 0 };
    for (const [kind, q] of [['t', 2], ['t', 3], ['t', 4], ['t', 6], ['c', 2], ['c', 3], ['c', 4]]) {
      // (the first that fits, and the one half-way through the list)
      const list = [];
      for (let x = 1; x < q ** k; x++) {
        const off = Array.from({ length: k }, (_, i) => Math.floor(x / q ** i) % q);
        if (offsetsFit(rows, off, q)) list.push(off);
      }
      for (const off of new Set([list[0], list[list.length >> 1]])) {
        if (!off) continue;
        tcClear();
        tcSet({ sig: tcSigOf(m), set: 0, n: kind === 'c' ? q : 1, generic: false, col: kind === 'c' ? off : [], perms: [], m: kind === 't' ? q : 1, time: kind === 't' ? off : [] });
        const d = buildFluidDomain(m), label = `${sig} ${kind}${q}.${off.join('.')}`;
        if (d.tc) { had.built++; checkPiece(base, d, label, rnd); } else {
          had.large++;
          assert.notEqual(kind, 'c', `${label}: a colouring is never refused, for the walls can carry it`);
          assert.match(tcInfo().problem, new RegExp(`^The piece of surface that \\d+ copies make (is too large for the fluid|has more than ${MAX_FLUID_WALLS} walls)\\.$`), `${label}: a piece that is not made says why, for that assignment alone`);
        }
      }
    }
    seen.set(sig, had);
  }
  tcClear();
  assert.ok(seen.size >= 70, `the class is swept (${seen.size} surfaces)`);
  // (what he asked for and its neighbours have all that the card offers)
  for (const sig of ['23i', '*23i', '24i', '25i', '26i', '33i', '2ii', '3ii', '222i', '22*i', '*iii', '23f', '22f', '222f', '*|*|*']) assert.ok(seen.get(sig).built > 0 && seen.get(sig).large === 0, `${sig}: every one of them (${JSON.stringify(seen.get(sig))})`);
  const none = [...seen].filter(([, h]) => h.built === 0).map(([sig]) => sig);
  assert.deepEqual(none, [], 'no surface is left with none');
});

test('a count of parts that is too many for the fluid is refused in a moment, also in eighths and twelfths on a surface with a handle', () => {
  // (processor time, which a busy machine lengthens little: on o∞ and o with a funnel a press on twelfths took 340 to 540
  // ms of it to say "too large", and a slider asks again every third of a second. LESSONS.md, section 5: a third of a
  // second is too long)
  const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
  for (const [sig, q] of [['oi', 8], ['oi', 12], ['of', 12], ['oii', 12]]) {
    const m = makeModel(sig); tcClear();
    const k = tcGens(buildFluidDomain(m), 0).length, took = [];
    for (let i = 0; i < 4; i++) {
      tcSet({ sig: tcSigOf(m), set: 0, n: 1, generic: false, col: [], perms: [], m: q, time: Array.from({ length: k }, (_, g) => (g ? 0 : 1)) });
      const t0 = cpu(), d = buildFluidDomain(m);
      took.push(cpu() - t0);
      assert.ok(!d.tc && /too large for the fluid/.test(tcInfo().problem), `${sig} in ${q} parts is refused (${tcInfo().problem})`);
    }
    const least = Math.min(...took);
    assert.ok(least < 200, `${sig} in ${q} parts: refused in ${least.toFixed(0)} ms of processor time`);
  }
  tcClear();
});

/** The surfaces of the class, each with its model and its own piece. */
function* theClass() {
  for (const sig of [...precoded(), ...TYPED]) {
    const m = makeModel(sig);
    if (!m || m.kind !== 'H') continue;
    tcClear();
    const base = buildFluidDomain(m);
    if (base && (base.hasFunnel || (base.allCusps && base.allCusps.length))) yield { sig, m, base };
  }
}

test('on every such surface the jets, the law the hand holds the fluid to, the pencil\'s copies and the picture go by the assignment, whatever middle the piece has', () => {
  const rnd = dice(7);
  let pieces = 0, moved = 0, laid = 0, inked = 0;
  for (const { sig, m, base } of theClass()) {
    const gens = tcGens(base, 0), rows = tcRows(base, 0), k = gens.length;
    for (const [n, q] of [[1, 2], [1, 3], [2, 2], [3, 1]]) {
      const time = q > 1 ? fitting(rows, k, q, 4).pop() : [], col = n > 1 ? fitting(rows, k, n, 2).pop() : [];
      if (!time || !col) continue;
      tcClear();
      tcSet({ sig: tcSigOf(m), set: 0, n, generic: false, col, perms: [], m: q, time });
      const d = buildFluidDomain(m), label = `${sig} c${n}.${col.join('.')} t${q}.${time.join('.')}`;
      if (!d.tc || d.lacks) continue;                       // (colours without their times: tc-inks.test.js)
      pieces++; if (d.mid) moved++;
      if (d.times) inked++;
      laid += checkLaw({ m, base, d, gens, n, q, label, rnd });
    }
  }
  tcClear();
  assert.ok(pieces >= 150 && moved >= 15 && laid > 500 && inked >= 3, `the class is swept (${pieces} pieces, ${moved} with a middle of their own, ${inked} whose walls carry the colours, ${laid} copies of splats)`);
});
