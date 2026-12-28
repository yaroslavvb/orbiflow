// "Time + Color" with the colours carried over the walls of the fluid's piece (src/tc-inks.js). His note of Sun 27 Dec 2026, 15:01, on oo in the Jets: "I just tried
// to make a colored version of the OO, and it said, No solution found. The piece of the surface that two copies make is too large for the fluid. Maybe try to
// solve it. I want to be able to see what it looks like."
//
// The class: a colouring, by an offset of one generator or of all, on every closed hyperbolic surface of the catalogue, as it opens and with a Length at either end; and
// with a cusp or a funnel, where the piece of the copies was too large.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, setLen, setTw, rangeOf, shift, settle } from '../src/model.js';
import { buildFluidDomain, tcSigOf, tcSetRetryMs, foldPoint, picToDomMatrix, picToPieceRaw, tangentBasis } from '../src/fluid-domain.js';
import { inkedDomainH, sheetedDomainH } from '../src/fluid-domain-kernel.js';
import { tcSet, tcClear, tcInfo, tcParse } from '../src/tc-store.js';
import { tcGens, tcRows, tcLocate, tcPlan, tcViewInto } from '../src/tc-kernel.js';
import { offsetsOpen, offsetsWith, offsetsFit } from '../src/tc-group.js';
import { buildJets, tcInk } from '../src/jets.js';
import { mul, apply, inv, rot, toDisc, tx } from '../src/hyp.js';
import { wheelOf, wheelCode, inkHome, crossInk, inkCode, inkCodes, inkOfCode, turnInk, turnInkBack, SYM_INKS, inkBasis } from '../src/color-sym.js';
import { copiesOn, sheetsOf, inkBetween } from '../src/tc-inks.js';
import { GLSL_HDR, COLOR_TWIST_GLSL, FOLD_DYE_GLSL } from '../src/fluid-shaders-common.js';
import { shader } from './_glsl-card.js';
import { dice, permOfPlace, checkPiece, checkLaw, checkSheets, checkSheetLaw, fitting } from './_tc-piece.js';
import { precoded } from '../tools/jets-list.mjs';

tcSetRetryMs(0);
const COUNTS = [2, 3, 4, 5, 6, 7, 8];
const far = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
/** How far apart two colours are to the eye (OKLab; the lightness counted at a fifth, as the wheels were fitted). */
function apartToTheEye(p, q) {
  const [a, b] = [p, q].map((c) => {
    const [r, g, u] = c.map((v) => Math.sign(v) * (Math.abs(v) <= 0.04045 ? Math.abs(v) / 12.92 : ((Math.abs(v) + 0.055) / 1.055) ** 2.4));
    const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * u, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * u, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * u].map(Math.cbrt);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  });
  return Math.sqrt(0.2 * (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

test('the inks of a colouring stand round a wheel: each of its turns and flips is a linear map of colours that takes every ink to another, both tones, and leaves white and black', () => {
  for (const n of COUNTS) {
    const sym = wheelOf(n), { inks } = sym;
    // (as near to the page's own inks as a wheel comes: two of them are those but for a hair in the second tones, and three in the first)
    const most = n === 2 ? { a: 1e-9, b: 0.02 } : n === 3 ? { a: 0.03, b: 0.085 } : { a: 0.15, b: 0.13 };
    inks.forEach((ink, c) => {
      const page = tcInk(n, c);
      assert.equal(ink.name, page.name);
      for (const tone of ['a', 'b']) {
        assert.ok(ink[tone].every((x) => x > -0.03 && x < 1.05), `${n} colours, ink ${c}: a colour (${ink[tone]})`);
        assert.ok(apartToTheEye(ink[tone], page[tone]) <= most[tone], `${n} colours, ink ${c}, tone ${tone}: ${apartToTheEye(ink[tone], page[tone]).toFixed(3)} from the page's`);
      }
    });
    if (n === 2) inks.forEach((ink, c) => assert.ok(far(ink.a, tcInk(2, c).a) < 1e-12 && far(ink.b, tcInk(2, c).b) < 0.04));
    for (let code = 0; code < inkCodes(sym); code++) {
      const place = inkOfCode(sym, code), perm = permOfPlace(n, place), told = wheelCode(perm);
      assert.equal(inkCode(sym, place), code);
      assert.deepEqual(permOfPlace(n, inkOfCode(sym, told)), perm, `${n} colours, map ${code}: known by its permutation`);
      if (n === 2 && told !== code) continue;                                   // (of two the turn and the flip are one permutation, and the wheel has it as the flip)
      for (const tone of ['a', 'b']) inks.forEach((ink, c) => assert.ok(far(turnInk(sym, ink[tone], place), inks[perm[c]][tone]) < 1e-9, `${n} colours, map ${code}: ink ${c} goes to ${perm[c]}`));
      assert.ok(far(turnInk(sym, [1, 1, 1], place), [1, 1, 1]) < 1e-9 && far(turnInk(sym, [0, 0, 0], place), [0, 0, 0]) < 1e-12, 'white and black stay');
      const mixed = [0.31, 0.52, 0.2];
      assert.ok(far(turnInkBack(sym, turnInk(sym, mixed, place), place), mixed) < 1e-9, 'and it goes back');
      for (let by = 0; by < inkCodes(sym); by++) {
        const next = crossInk(sym, place, by), two = permOfPlace(n, inkOfCode(sym, by)).map((c) => perm[c]);
        assert.deepEqual(permOfPlace(n, next), two, `${n} colours: over a wall ${by} from the copy ${code}`);
        assert.ok(far(turnInk(sym, turnInk(sym, mixed, inkOfCode(sym, by)), place), turnInk(sym, mixed, next)) < 1e-9, 'one after another is one');
      }
    }
  }
  assert.equal(wheelCode([1, 0, 2, 3]), -1, 'two of four that change places are no turn of a wheel');
  assert.equal(wheelCode([0, 3, 2, 1]), 4);
});

test('the shaders do with a wheel what the page does, and with the three slots of ∗238c what they did', () => {
  const sh = shader(`${GLSL_HDR}${COLOR_TWIST_GLSL}\nout vec4 o;\nvoid main() { o = vec4(0.0); }`), cols = (m) => [0, 1, 2].map((c) => m.slice(3 * c, 3 * c + 3));
  for (const sym of [...COUNTS.map(wheelOf), { mode: 1, inks: SYM_INKS, basis: inkBasis(SYM_INKS) }]) {
    sh.set({ uColorSym: sym.mode, uInk: cols(sym.basis.M), uInkInv: cols(sym.basis.Minv) });
    assert.deepEqual(sh.call('inkHome'), inkHome(sym));
    for (let code = 0; code < inkCodes(sym); code++) {
      const place = inkOfCode(sym, code);
      assert.deepEqual(sh.call('inkOfCode', code), place);
      assert.equal(sh.call('inkCode', place), code);
      for (let by = 0; by < (sym.mode > 1 ? inkCodes(sym) : 3); by++) assert.deepEqual(sh.call('crossInk', place, by), crossInk(sym, place, by), `mode ${sym.mode}: over ${by} from ${code}`);
      for (const rgb of [[0.2, 0.7, 0.9], [1, 1, 1], [0.9, 0.1, 0.05]]) assert.ok(far(sh.call('inkTwist', rgb, code), turnInk(sym, rgb, place)) < 2e-6, `mode ${sym.mode}, map ${code}`);
    }
    // (what is seen where many copies fall on a pixel is the same in every copy)
    const seen = sh.call('inkFar', [0.2, 0.7, 0.9]);
    for (let code = 0; code < inkCodes(sym); code++) if (sym.mode > 2 || (sym.mode === 2 && (code === 0 || code === 3))) assert.ok(far(sh.call('inkFar', sh.call('inkTwist', [0.2, 0.7, 0.9], code)), seen) < 3e-6, `mode ${sym.mode}, map ${code}: far off all copies are alike`);
  }
  // a table of two numbers has the copy's with the first of them, and one of four has it by itself: read back they are alike, for every number and a place anywhere about the piece's box
  const table = shader(`${GLSL_HDR}${COLOR_TWIST_GLSL}${FOLD_DYE_GLSL}\nout vec4 o;\nvoid main() { o = vec4(0.0); }`);
  for (let code = 0; code < 2 * 8; code++) for (const x of [-0.4, 0, 0.001, 0.37, 0.9995, 1, 1.4]) {
    const [two, four] = [[Math.fround(x + 4 * code), 0.6, 0, 1], [x, 0.6, 0, code / 64]].map((f) => table.call('foldDye', f));
    assert.ok(far(two, [x, 0.6, 0, code / 64]) < 5e-6 && far(four, two) < 5e-6, `the number ${code} beside ${x}: ${two}`);
    for (const f of [two, four]) assert.equal(table.call('foldCode', f), code);
  }
  assert.equal(table.call('foldDye', [-1000, 0, 0, 1])[2], 1, 'and one at home is told as such');
});

/** The closed hyperbolic surfaces of the catalogue, each as it opens and with each of its Lengths at either end: { sig, shape, m, base }. */
function* closedOnes(ends = true) {
  for (const sig of precoded()) {
    const m0 = makeModel(sig);
    if (!m0 || m0.kind !== 'H' || m0.st.elementary || m0.st.colorSym) continue;   // (∗238c has a colouring of its own)
    tcClear();
    const b0 = buildFluidDomain(m0);
    if (!b0 || b0.hasFunnel || b0.allCusps?.length) continue;
    yield { sig, shape: 'as it opens', m: m0, base: b0 };
    if (!ends) continue;
    const { lo, hi } = rangeOf(m0);
    for (const id of Object.keys(m0.st.cuts)) for (const v of [lo, hi]) {
      const m = makeModel(sig); setLen(m, Number(id), v); tcClear();
      const base = buildFluidDomain(m);
      if (base) yield { sig, shape: `Length ${id} at ${v}`, m, base };
    }
  }
}
/** The offsets of the card in n: the least of each generator by itself, and of all that can have one. */
function offsetsOf(base, n) {
  const rows = tcRows(base, 0), k = tcGens(base, 0).length, open = Array.from({ length: k }, (_, i) => offsetsOpen(rows, k, n, i)), out = [];
  open.forEach((o, i) => { const d = o.length > 1 && offsetsWith(rows, new Array(k).fill(0), n, i, o[1]); if (d) out.push(d); });
  const all = open.map((o) => (o.length > 1 ? o[1] : 0));
  if (all.some(Boolean) && offsetsFit(rows, all, n)) out.push(all);
  return [...new Map(out.map((d) => [d.join('.'), d])).values()];
}
const colour = (m, n, col) => { tcClear(); tcSet({ sig: tcSigOf(m), set: 0, n, generic: false, col, perms: [], m: 1, time: [] }); };
const onH = (r, a) => [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)];

/** Everything that the piece `d` must be whose walls carry the colours of its assignment, on the surface `m` with its own piece `base`. */
function checkInked(m, base, d, label, rnd) {
  const { tc, colorSym: sym } = d, n = tc.n, P = picToDomMatrix(m, d), raw = tcViewInto(tc, picToPieceRaw(m, base), m.st);
  assert.equal(sym.mode, n);
  assert.ok(d.cusps.length === 0 && copiesOn(d) === new Set(tc.vals.map((v) => v.t)).size, `${label}: a copy for each time (${copiesOn(d)})`);
  // the jets are those of the surface without the colours, a stand-in for one that is lost by the rim too
  const of = (domain) => buildJets(m, domain).jets.map((j) => `${j.kind}:${j.fi}:${j.sub}${j.moved ? ' moved' : ''}`).sort();
  // (of seven handles, a Length at its end, one hard by the rim may be lost in the one count and not in the other: another stands in for it, and there are as many)
  if (/as it opens/.test(label)) assert.deepEqual(of(d), of(base), `${label}: the surface's own jets`); else assert.equal(of(d).length, of(base).length, `${label}: as many jets as the surface has`);
  // each wall's number is what its symmetry does to the colours, and a wall and its partner undo one another
  for (const w of d.walls) assert.ok(w.colorSwap >= 0 && w.colorSwap < 2 * n, `${label}: a wall's number`);
  // the picture: a place of it shows an ink of the piece in the colour that the assignment gives to the copy which it lies in
  for (let i = 0; i < 12; i++) {
    const x = onH(2.6 * rnd(), 2 * Math.PI * rnd()), f = foldPoint(d, apply(P.M, x), 400, P.colorPerm), there = tcLocate(tc, apply(raw, x)), home = tcLocate(tc, d.midInv ? apply(d.midInv, f.q) : f.q);
    const shown = permOfPlace(n, f.colorPerm), law = tc.vals[tc.mul[there.vi * tc.N + tc.inv[home.vi]]];
    assert.equal(law.t, 0, `${label}: what brings it home costs no time`);
    assert.deepEqual(shown, law.p, `${label}: the colours of the copy ${i}`);
  }
}

test('every closed surface takes every colouring by offsets, as it opens and with a Length at either end; and a place of the picture shows the colour that the assignment gives it', () => {
  const rnd = dice(27), had = { all: 0, inked: 0 }, before = [];
  for (const { sig, shape, m, base } of closedOnes()) {
    // (two colours as it opens on each generator; of more, and at a Length's end, on the first and on all)
    for (const n of shape === 'as it opens' ? COUNTS : [2]) for (const col of shape === 'as it opens' && n === 2 ? offsetsOf(base, n) : [...new Set([offsetsOf(base, n)[0], offsetsOf(base, n).at(-1)])].filter(Boolean)) {
      colour(m, n, col);
      const d = buildFluidDomain(m), label = `${sig}, ${shape}, c${n}.${col.join('.')}`;
      assert.ok(d.tc && !tcInfo().problem, `${label}: ${tcInfo().problem}`);
      had.all++;
      if (d.times) { had.inked++; checkInked(m, base, d, label, rnd); before.push(sig); }
    }
  }
  tcClear();
  assert.ok(had.all > 600 && had.inked > 300 && new Set(before).size >= 15, `the class is swept: ${had.all} colourings, ${had.inked} of them carried over the walls, on ${new Set(before).size} surfaces`);
});

test('where the grid holds the copies too, the piece whose walls carry the colours has the same jets at the same places of the picture, each in the same colour', () => {
  let pieces = 0, jets = 0;
  for (const { sig, m, base } of closedOnes(false)) for (const n of [2, 3, 4]) for (const col of offsetsOf(base, n)) {
    colour(m, n, col);
    const many = buildFluidDomain(m);
    if (!many.tc || many.times) continue;
    const one = inkedDomainH(base, tcPlan(base, tcSigOf(m), null).tc), label = `${sig} c${n}.${col.join('.')}`;
    const A = buildJets(m, many), B = buildJets(m, one), toOne = many.midInv || [1, 0, 0, 0, 1, 0, 0, 0, 1];
    assert.equal(A.jets.length, many.tc.N * B.jets.length, `${label}: one of each`);
    for (const j of A.jets) {
      const f = foldPoint(one, apply(toOne, j.q), 400), hit = B.jets.find((o) => o.src === j.src && Math.hypot(o.q[0] - f.q[0], o.q[1] - f.q[1]) < 1e-4 * (1 + f.q[2]));
      if (!hit) continue;                                                       // (one that stands on the piece's edge may be had on the other side of it)
      assert.equal(permOfPlace(n, f.colorPerm)[hit.tccNow], j.tccNow, `${label}: the jet ${j.name} in its colour`);
      jets++;
    }
    pieces++;
  }
  tcClear();
  assert.ok(pieces > 150 && jets > 1500, `${pieces} pieces, ${jets} jets`);
});

test('a closed surface under parts of the period, alone or with colours: copies side by side, round a middle of its own or with the colours over the walls, where the grid holds them, and else a sheet for each time; and all that is laid on it by the law', () => {
  const rnd = dice(31), had = { mid: 0, times: 0, sheets: 0 }, on = new Set();
  let laid = 0;
  for (const { sig, m, base } of closedOnes(false)) {
    const gens = tcGens(base, 0), rows = tcRows(base, 0), k = gens.length;
    // (seven handles and four have sixteen generators and more)
    for (const [n, q] of k > 8 ? [[1, 2], [2, 3]] : [[1, 2], [1, 3], [2, 2], [3, 2], [2, 3], [1, 5]]) {
      const time = fitting(rows, k, q, 1).pop(), col = n > 1 ? fitting(rows, k, n, 3).pop() : [];
      if (!time || !col) continue;
      tcClear(); tcSet({ sig: tcSigOf(m), set: 0, n, generic: false, col, perms: [], m: q, time });
      const d = buildFluidDomain(m), label = `${sig} c${n}.${col.join('.')} t${q}.${time.join('.')}`;
      assert.ok(d.tc && !tcInfo().problem, `${label}: ${tcInfo().problem}`);
      if (!d.mid && !d.times) continue;
      on.add(sig);
      checkPiece(base, d, label, rnd);
      if (sheetsOf(d)) {
        had.sheets++;
        checkSheets(base, d, label, rnd);
        laid += checkSheetLaw({ m, base, d, gens, label });
        continue;
      }
      if (d.mid) had.mid++; if (d.times) had.times++;
      laid += checkLaw({ m, base, d, gens, n, q, label, rnd });
    }
  }
  tcClear();
  assert.ok(had.mid >= 25 && had.times >= 25 && had.sheets >= 28 && on.size >= 18 && laid > 350, `${JSON.stringify(had)}, on ${on.size} surfaces; ${laid} copies of splats`);
});

test('every offset in time that the card has on a closed surface has a fluid: 2, 3, 4, 5, 6 and 8 parts, of one generator or of all, and with a Length at either end', () => {
  // (until Mon 28 Dec 2026 329 of 883 were refused as they open, all of ooo's, of oooo's and of seven handles', and 24 of the 30 on oo: "The piece of the surface that two copies make is too large for the fluid")
  const rnd = dice(3), had = { all: 0, sheets: 0 }, on = new Set();
  let most = 0;
  for (const { sig, shape, m, base } of closedOnes()) for (const q of shape === 'as it opens' ? [2, 3, 4, 5, 6, 8] : [2]) for (const time of shape === 'as it opens' ? offsetsOf(base, q) : offsetsOf(base, q).slice(-1)) {
    tcClear(); tcSet({ sig: tcSigOf(m), set: 0, n: 1, generic: false, col: [], perms: [], m: q, time });
    const d = buildFluidDomain(m), label = `${sig}, ${shape}, t${q}.${time.join('.')}`;
    assert.ok(d.tc && !tcInfo().problem, `${label}: ${tcInfo().problem}`);
    had.all++;
    if (!sheetsOf(d)) continue;
    had.sheets++; on.add(sig); most = Math.max(most, sheetsOf(d));
    checkSheets(base, d, label, rnd, 3);
  }
  // more kinds of copy than a fluid has room for, 64 and 32: they share the sheets of eight times on oo, and on ∞∞∞ the four copies for the times fit side by side
  for (const [sig, law, copies, sheets] of [['oo', 'c8.1.0.0.0_t8.0.1.0.0', 8, 8], ['iii', 'c8.1.0_t4.0.1', 4, 0]]) {
    const m = makeModel(sig); tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    const d = buildFluidDomain(m);
    assert.ok(d.tc && d.tc.N > 24 && copiesOn(d) === copies && sheetsOf(d) === sheets && !tcInfo().problem, `${sig} ${law}: ${d.tc?.N} kinds, ${copiesOn(d)} copies, ${sheetsOf(d)} sheets, "${tcInfo().problem}"`);
  }
  tcClear();
  assert.ok(had.all > 1000 && had.sheets > 380 && on.size >= 17 && most === 8, `${had.all} settings, ${had.sheets} of them on sheets, on ${on.size} surfaces, ${most} at the most`);
});

test('where the grid holds the copies too, the film on sheets has the same jets at the same places of the picture, each at the same time and in the same colour', () => {
  let pieces = 0, jets = 0;
  for (const { sig, m, base } of closedOnes(false)) for (const [n, q] of [[1, 2], [1, 3], [2, 2]]) for (const time of offsetsOf(base, q)) {
    const col = n > 1 ? offsetsOf(base, n)[0] : [];
    if (!col) continue;
    tcClear(); tcSet({ sig: tcSigOf(m), set: 0, n, generic: false, col, perms: [], m: q, time });
    const many = buildFluidDomain(m), label = `${sig} c${n}.${col.join('.')} t${q}.${time.join('.')}`;
    if (!many.tc || many.times) continue;
    const one = sheetedDomainH(base, tcPlan(base, tcSigOf(m), null).tc), A = buildJets(m, many), B = buildJets(m, one), toOne = many.midInv || [1, 0, 0, 0, 1, 0, 0, 0, 1], perCopy = many.tc.N / copiesOn(one);
    assert.equal(A.jets.length, perCopy * B.jets.length, `${label}: as many`);
    for (const j of A.jets) {
      const f = foldPoint(one, apply(toOne, j.q), 400), hit = B.jets.find((o) => o.src === j.src && o.inkAt[2] === f.colorPerm[2] && Math.hypot(o.q[0] - f.q[0], o.q[1] - f.q[1]) < 1e-4 * (1 + f.q[2]));
      if (!hit) continue;                                                       // (one that stands on the piece's edge may be had on the other side of it)
      assert.ok(Math.abs(((j.tph - hit.tph + 1.5) % 1) - 0.5) < 1e-9, `${label}: the jet ${j.name} at its time`);
      if (n > 1) assert.equal(permOfPlace(n, f.colorPerm)[hit.tccNow], j.tccNow, `${label}: and in its colour`);
      jets++;
    }
    pieces++;
  }
  tcClear();
  assert.ok(pieces > 60 && jets > 800, `${pieces} pieces, ${jets} jets`);
});

test('where the surface\'s own piece is too large in colours the page says that, and not that so many copies are', () => {
  // (short waists between cusps: without colours each cusp has a picture of its own beside the piece's, and in colours the piece itself must hold them)
  const m = makeModel('iiii'), id = Object.keys(m.st.cuts)[0];
  let said = 0;
  for (const len of [0.6, 0.7, 0.8]) {
    setLen(m, id, len); tcClear();
    const base = buildFluidDomain(m), col = offsetsOf(base, 2)[0];
    tcSet({ sig: tcSigOf(m), set: 0, n: 2, generic: false, col, perms: [], m: 1, time: [] });
    if (buildFluidDomain(m).tc) continue;
    assert.match(tcInfo().problem, /^In colors the surface's own piece (is too large for the fluid|did not close|has more than \d+ walls)\.$/, `${len}`);
    said++;
  }
  tcClear();
  assert.ok(said >= 1, 'one of them is refused');
});

/** Each jet of a piece: its source, its place and a point a little ahead of it, its colour on the piece and its time; and how much of a nozzle it is where it is one between the features (jet-between.js), which come and go by degrees. */
const standing = (d, m) => buildJets(m, d).jets.map((j, _, [first]) => {
  const { e1, e2 } = tangentBasis(toDisc(j.q)), on = [0, 1].map((i) => Math.cosh(0.25) * j.q[i] + Math.sinh(0.25) * (j.ahead[0] * e1[i] + j.ahead[1] * e2[i]));
  return { src: j.src, o: j.q, a: [...on, Math.hypot(1, ...on)], c: j.tccNow, t: j.tph || 0, on: sheetsOf(d) && j.inkAt[2], share: ['cut', 'middle', 'flare'].includes(j.kind) ? j.base / first.base : 1 };
});
/** How near a jet of `old`, on the piece d, stands to the pair x and x2 of its frame, which lie in the copy `perm`: with that colour in the picture and that time, and with another. (Where the piece has sheets the place is on one of them.) */
function nearest(d, old, x, x2, perm, jet, n) {
  const f = foldPoint(d, x, 400, perm), gap = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1])), out = { same: Infinity, other: Infinity };
  for (const { M, at } of [{ M: f.M, at: f.colorPerm }, ...d.walls.map((w) => ({ M: mul(w.gInv, f.M), at: d.colorSym && crossInk(d.colorSym, f.colorPerm, w.colorSwap) }))]) {
    const y = apply(M, x), y2 = apply(M, x2);
    for (const o of old) if (o.src === jet.src && (!sheetsOf(d) || o.on === at[2])) {
      const what = (at && n > 1 ? permOfPlace(n, at)[o.c] : o.c) === jet.c && Math.abs(o.t - jet.t) < 1e-9 ? 'same' : 'other';
      out[what] = Math.min(out[what], gap(y, o.o) + gap(y2, o.a));
    }
  }
  return out;
}

test('under a slider no jet changes its colour or its time in the picture: not where the copies grow too large and the walls take the colours, nor where the piece takes another middle, nor where each time gets a sheet of its own', () => {
  // (each with the least offsets that fit, in n colours and q parts of the period; and what the piece is, from the one end of the slider to the other)
  for (const [sig, n, q, from, to, twist, steps, ...kinds] of [
    ['2223', 2, 1, 1.1, 4.5, 0.9, 160, 'copies', 'inked'], ['oo', 2, 1, 1.2, 2.8, 0, 90, 'copies', 'inked'], ['oo', 1, 2, 1.6, 4, 0, 70, 'copies', 'sheets'], ['o33', 3, 2, 1.4, 2.6, 0, 60, 'inked'], ['o33', 1, 3, 1.6, 2.6, 0, 40, 'copies'],
    ['oo', 1, 3, 1.2, 2.8, 0.7, 40, 'sheets'], ['ooo', 2, 2, 1.4, 2.4, 0, 16, 'sheets'],
  ]) {
    const m = makeModel(sig), id = Object.keys(m.st.cuts)[0], had = new Set(), middles = new Set(), at = (s) => { setLen(m, id, from + ((to - from) * s) / steps); if (twist) setTw(m, id, (twist * s) / steps); };
    at(0); tcClear();
    const base = buildFluidDomain(m), col = n > 1 ? offsetsOf(base, n)[0] : [], time = q > 1 ? offsetsOf(base, q)[0] : [], law = `c${n}.${col.join('.')} t${q}.${time.join('.')}`, put = () => { tcClear(); tcSet({ sig: tcSigOf(m), set: 0, n, generic: false, col, perms: [], m: q, time }); };
    const kindOf = (d) => (sheetsOf(d) ? 'sheets' : d.times ? 'inked' : 'copies');
    put();
    let d0 = buildFluidDomain(m), old = standing(d0, m);
    for (let s = 1; s <= steps; s++) {
      at(s);
      const P0 = picToDomMatrix(m, d0), d = buildFluidDomain(m), P = picToDomMatrix(m, d), here = standing(d, m), back = mul(P0.M, inv(P.M));
      assert.ok(d.tc, `${sig} ${law}, step ${s}: ${tcInfo().problem}`);
      for (const jet of here) {
        if (!old.some((o) => o.src === jet.src)) { assert.ok(jet.share < 0.5, `${sig} ${law}, step ${s}: the jet ${jet.src} is there from one step to the next, ${jet.share.toFixed(2)} of a nozzle`); continue; }
        if (sheetsOf(d) && jet.on !== P.colorPerm[2]) continue;                  // (the picture stands on one of the sheets, and has the jets of the others in other copies)
        const got = nearest(d0, old, apply(back, jet.o), apply(back, jet.a), P0.colorPerm, { ...jet, c: P.colorPerm && n > 1 ? permOfPlace(n, P.colorPerm)[jet.c] : jet.c }, n);
        assert.ok(got.same < 1.2 && got.same < got.other, `${sig} ${law}, step ${s}: a jet of the feature ${jet.src} (${got.same.toFixed(3)} from one with its colour and time, ${got.other.toFixed(3)} from another)`);
      }
      had.add(kindOf(d)); if (d.mid) middles.add(d.mid.map((x) => x.toFixed(3)).join());
      d0 = d; old = here;
    }
    assert.deepEqual([...had], kinds, `${sig} ${law}: ${kinds.join(', and then ')}`);
    if (kinds.length > 1) {
      // (and there it stays as the slider comes back: the two are not alike in their fineness. Put on anew it is what it was)
      at(0); assert.equal(kindOf(buildFluidDomain(m)), kinds[1], `${sig} ${law}: back again it is the same still`);
      put(); assert.equal(kindOf(buildFluidDomain(m)), kinds[0], `${sig} ${law}: put on anew`);
    }
    if (q > 1 && kinds[0] === 'copies') assert.ok(middles.size >= 1, `${sig} ${law}: a middle of its own (${middles.size} of them)`);
  }
  tcClear();
});

test('ink that goes over from one piece to another keeps its colour at each place of the picture: from the copies to the walls and back, and from one colouring to the next', () => {
  const rnd = dice(5), ink = [0.31, 0.62, 0.17];
  let looked = 0;
  for (const { sig, m, base } of closedOnes(false)) {
    if (tcGens(base, 0).length > 8) continue;
    const pieces = [base];
    for (const n of [2, 3]) for (const col of offsetsOf(base, n).slice(0, 2)) { colour(m, n, col); pieces.push(buildFluidDomain(m)); const { tc } = tcPlan(base, tcSigOf(m), null); pieces.push(inkedDomainH(base, tc)); }
    // (what the pass does, fluid-shaders-fold.js, REMAP_FS: a place of the new piece is looked up in the old one, whose ink there is shown in the colours of the copy that it was found in)
    for (let i = 1; i < pieces.length; i++) for (const [a, b] of [[pieces[i - 1], pieces[i]], [pieces[i], pieces[i - 1]]]) {
      // (from another copy each time: the picture has been slid)
      const way = 6.28 * rnd(); shift(m, mul(rot(way), mul(tx(1.8 * rnd()), rot(-way)))); settle(m);
      const pa = picToDomMatrix(m, a), pb = picToDomMatrix(m, b), over = mul(pa.M, inv(pb.M)), M = inkBetween(a, pa, b, pb), after = (rgb) => (M ? [0, 1, 2].map((r) => M[r] * rgb[0] + M[3 + r] * rgb[1] + M[6 + r] * rgb[2]) : rgb);
      const seen = (d, rgb, perm) => (d.colorSym ? turnInk(d.colorSym, rgb, perm) : rgb);
      for (let j = 0; j < 4; j++) {
        // (a place of the picture that the new piece itself shows, not a copy of it)
        const y = foldPoint(b, apply(pb.M, onH(1.5 * rnd(), 6.28 * rnd())), 400).q, f = foldPoint(a, apply(over, y), 400), laid = after(seen(a, ink, f.colorPerm));
        const x = apply(inv(pb.M), y), was = seen(a, ink, foldPoint(a, apply(pa.M, x), 400, pa.colorPerm).colorPerm), is = seen(b, laid, pb.colorPerm);
        assert.ok(far(was, is) < 1e-9, `${sig}, ${i}: ${was} and ${is}`);
        looked++;
      }
    }
  }
  tcClear();
  assert.ok(looked > 800, `${looked} places`);
});
