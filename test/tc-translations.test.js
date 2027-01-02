// The surface's own translations among the generators of Time + Color: two rows on a wallpaper and one on a strip, under the generators (tc-kernel.js, withSlides; tc-look.js; tc-edit.js).
//
// His note of Thu 31 Dec 2026, 21:00, at 4∗2 (n-1231-210050): "I'm looking at four star two, and I'm realizing one of the generators is translation. Actually, this is the case for all wallpapers. So in my color and time symmetries,
// also add the translation generators."
//
// The class is the 17 wallpapers and the 7 strips, each set of their generators, 2 to 8 colors, every period, every way that time can be turned, Advance, any permutation. Mostly the turns and the mirrors settle what a translation has,
// so what a row says, what it offers and what a press on it moves are held to all that there is, by trying all.
import test from 'node:test';
import assert from 'node:assert/strict';

import { precoded } from '../tools/jets-list.mjs';
import { createPlayRig } from './support/play-rig.js';
import { cutsOf, makeModel, rangeOf, setLen } from '../src/model.js';
import { FLAT_LEN_MAX, FLAT_LEN_MIN, setLengthFlat, setTwistFlat } from '../src/flat.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { shortSlides, tcCheck, tcChecker, tcGens, tcGenSets, tcGroup, tcListValues, tcLocate, tcRows, tcTurnings, tcValidPerms, withSlides } from '../src/tc-kernel.js';
import { apply3, describeIso, offsetsFit, offsetsOpen, offsetsWith, permCycleGroups, permId, valKey, valMul } from '../src/tc-group.js';
import { tcClear, tcEffective, tcFresh, tcGet, tcImages, tcParse, tcSet, tcText } from '../src/tc-store.js';
import { createTcLook, pairOf, permAt } from '../src/tc-look.js';
import { createTcEdit } from '../src/tc-edit.js';
import { panelHtml } from '../src/tc-panel.js';
import { TIME_PARTS, cutFor } from '../src/tc-open.js';

const WALLPAPERS = ['o', '2222', '442', '333', '632', '**', '*x', 'xx', '*2222', '22*', '22x', '2*22', '*442', '4*2', '*333', '3*3', '*632'], STRIPS = ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'], FLAT = [...WALLPAPERS, ...STRIPS];
/** A lot that is the same one in every run. */
const lots = (s) => (n) => { s = (s * 48271) % 2147483647; return s % n; };
/** The card of a surface as its hand has it: look() is what it shows, edit.* are the presses, `said` what its line says. */
function cardOf(m, base = baseFluidDomain(m)) {
  const said = [], { look, countsOf } = createTcLook({ page: { view: { m } }, getBase: () => base, couples: () => true });
  const edit = createTcEdit({ page: { view: { m } }, view: look, say: (s) => said.push(s), render() {}, dropRow() {}, tellNoop() {} });
  const put = (a) => { const { sets } = look(), none = (sets[a.set || 0] || []).map(() => 0); tcSet({ ...tcFresh(), sig: tcSigOf(m), col: none.slice(), time: none.slice(), ...a }); };
  return { m, base, look, countsOf, edit, said, put };
}
/** Every list of k offsets in n parts that the relations take. */
function allFits(rows, k, n) {
  const out = [], d = new Array(k).fill(0), go = (i) => { if (i === k) { if (offsetsFit(rows, d, n)) out.push(d.slice()); return; } for (let x = 0; x < n; x++) { d[i] = x; go(i + 1); } d[i] = 0; };
  go(0);
  return out;
}
const isSlide = (g) => g.what.type === 'slide';

test('n-1231-210050: a wallpaper\'s card has two translations and a strip\'s one, under the generators and in every tab, in each set of them, and no other surface has a row more', () => {
  const names = {}, seen = { flat: 0, others: 0 };
  for (const sig of precoded()) {
    const m = makeModel(sig), { look, countsOf, put } = cardOf(m);
    if (m.kind === 'B') continue;
    tcClear();
    const sets = look().sets.length, most = WALLPAPERS.includes(sig) ? 2 : STRIPS.includes(sig) ? 1 : 0;
    for (let set = 0; set < sets; set++) {
      put({ set });
      const v = look(), { own } = v;
      if (!most) { assert.deepEqual([v.k, v.gens, v.rows], [own.k, own.gens, own.rows], sig); seen.others++; continue; }
      assert.equal(v.gens.filter(isSlide).length, most, `${sig}, set ${set}`);
      assert.deepEqual(v.gens.slice(0, own.k).map((g) => g.M), own.gens.map((g) => g.M), `${sig}: the generators first, as they were`);
      const ctx = { dis: false, ...countsOf(v, false), plainTime: true, plainColor: true, draft: null, shownPerms: null, pinned: -1, noTime: false, whyNot: '', problem: '' };
      for (const tab of ['color', 'time', 'coupled']) {
        const said = [...panelHtml(v, tab, ctx).html.matchAll(/data-gen="(\d+)"><span class="tc-name" title="([^"]*)">[\s\S]*?<span class="tc-what">([^<]*)</g)].map(([, i, title, what]) => [Number(i), title, what]);
        assert.deepEqual(said.map(([i]) => i), v.gens.map((_, i) => i), `${sig}, ${tab}: a row to each`);
        names[`${sig} ${set}`] = said.slice(own.k).map(([, title, what]) => { assert.equal(title.toLowerCase(), `${what} · right-click to center`); return what; });
      }
      seen.flat++;
    }
  }
  tcClear();
  assert.ok(seen.flat === FLAT.length + 1 && seen.others > 125, JSON.stringify(seen));
  // (∗∗ had the one along its mirrors, which Play's list has as well, by that name: the other one is counted on from it)
  const two = ['translation 1', 'translation 2'], said = { o: [], '**': ['translation 2'], ii: [], 'i*': [], ix: ['translation'], '*ii': ['translation'], '22i': ['translation'], '2*i': ['translation'], '*22i': ['translation'] };
  for (const [at, rows] of Object.entries(names)) assert.deepEqual(rows, said[at.split(' ')[0]] ?? two, at);
});

test('n-1231-210050: where Play\'s list has a translation too it is the same motion by the same name', () => {
  let asked = 0;
  for (const sig of ['o', '**', '442', '4*2', '*2222']) {
    const { m, ctrl } = createPlayRig(sig), base = baseFluidDomain(m), { look } = cardOf(m, base);
    tcClear();
    const v = look(), rows = v.gens.map((g, i) => ({ M: g.M, label: v.names[i].label })).filter(({ M }) => describeIso('E', M).type === 'slide');
    for (const w of ctrl.pathWays().filter((x) => x.name.kind === 'slide' && /^(slide|handle)/.test(x.id))) {
      const M = ctrl.wayMatrix(w.id), its = rows.find((r) => r.M.every((x, i) => Math.abs(x - M[i]) < 1e-9));
      assert.equal(its?.label, w.label, `${sig}: ${w.id}`);
      asked++;
    }
  }
  assert.equal(asked, 3, 'two on o, and the one on ∗∗');
});

/** The sides of the lattice as the two that the card lists have to lie. */
const len2 = ([x, y]) => x * x + y * y, from = ([x, y]) => (Math.atan2(y, x) * 180) / Math.PI;
test('n-1231-210050: the two are the shortest that make the lattice, the first to the right and nearer to level, the second up; on squares they stand level and upright, on triangles a third of a turn apart', () => {
  const opens = { 442: [0, 90], '*442': [0, 90], '4*2': [0, 90], 2222: [0, 90], '*2222': [0, 90], 333: [0, 120], 632: [0, 120], '*333': [0, 120], '3*3': [0, 120], '*632': [0, 120], '**': [0, 90], xx: [0, 90], '22*': [0, 90], '22x': [0, 90], '2*22': [45, 135] };
  for (const [sig, at] of Object.entries(opens)) { const d = baseFluidDomain(makeModel(sig)); assert.deepEqual(shortSlides(d.e1, d.e2).map((v) => Math.round(from(v))), at, sig); }
  // (and under the sliders of every wallpaper that has some, from end to end)
  let steps = 0, changes = 0;
  const both = new Set();
  const sides = ({ e1, e2 }) => {
    const two = shortSlides(e1, e2), cell = Math.abs(e1[0] * e2[1] - e1[1] * e2[0]), [a, b] = two, at = `[${a}] [${b}]`;
    assert.ok(Math.abs(Math.abs(a[0] * b[1] - a[1] * b[0]) - cell) < 1e-6 * cell, `they make the lattice: ${at}`);
    let least = Infinity;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let p = -3; p <= 3; p++) for (let q = -3; q <= 3; q++) if (Math.abs(i * q - j * p) === 1) least = Math.min(least, len2([i * e1[0] + j * e2[0], i * e1[1] + j * e2[1]]) + len2([p * e1[0] + q * e2[0], p * e1[1] + q * e2[1]]));
    assert.ok(len2(a) + len2(b) < least * (1 + 1e-3), `no two are shorter: ${at}`);
    assert.ok(a[0] > 0 && b[1] > 0 && Math.abs(Math.sin(Math.atan2(a[1], a[0]))) < Math.abs(Math.sin(Math.atan2(b[1], b[0]))) + 1e-3, `the first to the right and the nearer to level, the second up: ${at}`);
    return two;
  };
  /** One slider from end to end, `at(x)` the surface there: a step turns what stays itself by little, and may make one of the two another one, for a shorter one has come. Both at once are two that changed places. */
  const slid = (what, xs, at) => {
    let was = null;
    for (const x of xs) {
      const now = sides(baseFluidDomain(at(x))); steps++;
      if (was) { const turned = now.map((v, i) => Math.abs(from(v) - from(was[i])) > 12).filter(Boolean).length; if (turned > 1) both.add(what(x)); changes += turned; }
      was = now;
    }
  };
  const places = (lo, hi, by) => Array.from({ length: Math.round((hi - lo) / by) + 1 }, (_, i) => lo + i * by);
  for (const sig of WALLPAPERS) {
    const m = makeModel(sig), [cut] = cutsOf(m);
    if (cut && sig !== 'o') slid((L) => `${sig} at ${L.toFixed(2)}`, places(rangeOf(m).lo, rangeOf(m).hi, 0.02), (L) => { setLen(m, cut.id, L); return m; });
  }
  const pillow = makeModel('2222'), shaped = (L, tw) => { setLengthFlat(pillow.st, L); setTwistFlat(pillow.st, tw); return pillow; };
  for (const tw of [-0.5, -0.31, -0.2, 0, 0.1, 0.22, 0.4]) slid((L) => `2222 at ${L.toFixed(2)}, ${tw}`, places(FLAT_LEN_MIN, FLAT_LEN_MAX, 0.02), (L) => shaped(L, tw));
  for (const L of [1, 2, 3, 4]) slid((tw) => `2222 at ${L}, ${tw.toFixed(2)}`, places(-0.5, 0.5, 0.005), (tw) => shaped(L, tw));
  // (round a pillow whose points make triangles three pairs are as short, and no names can go on all the way round: somewhere two change places. Up to a Length of 3.5 that is where the twist passes a quarter, and past it, where the
  //  pillow is three times as long as it is wide, in a few places more)
  assert.deepEqual([...both].filter((at) => !/^2222 at (3\.[5-9]|4)/.test(at)).sort(), ['2222 at 3, -0.25', '2222 at 3, 0.25'], 'nowhere else do the two change places');
  assert.ok(both.size < 14, [...both].join('; '));
  assert.ok(steps > 3000 && changes > 20, `${steps} steps, ${changes} where one of the two became another`);
});

test('n-1231-210050: what a row says is what the picture does: a step of the translation on, each copy has the colors and the time that the row says', () => {
  const lot = lots(7), seen = { plans: 0, rows: 0, slides: 0 };
  for (const sig of FLAT) {
    const card = cardOf(makeModel(sig)), { m, base, put, look } = card, { p0 } = tcGroup(base), sets = tcGenSets(base);
    sets.forEach((gens, set) => {
      const k = gens.length, ways = tcTurnings(base, set).list;
      for (let q = 0; q < 14; q++) {
        const n = 2 + (q % 7), parts = [2, 3, 4, 6, 12][lot(5)], rev = q % 2 ? ways[lot(ways.length)] : ways[0], turned = rev.some(Boolean), cols = allFits(tcRows(base, set), k, n), late = allFits(tcRows(base, set, turned ? rev : null), k, Math.min(parts, k > 3 ? 4 : 12));
        put({ set, n, col: cols[lot(cols.length)], m: Math.min(parts, k > 3 ? 4 : 12), time: late[lot(late.length)], rev: turned ? rev : [], step: q % 3 ? 0 : n % 2 ? 0 : n / 2 });
        const v = look(), tc = tcPlanOn(m, base)?.tc, says = tcImages(tcEffective({ ...v.a, sig: tcSigOf(m) }), v.k);
        if (!tc) continue;       // (nothing is on, by lot, or more copies than the Swirls have room for)
        seen.plans++;
        for (let at = 0; at < 3; at++) {
          const x = [p0[0] + lot(99991) * 1.013e-4, p0[1] + lot(99991) * (base.frieze ? 1e-6 : 0.97e-4), 1];
          v.gens.forEach((g, i) => {
            const was = tc.vals[tcLocate(tc, x).vi], is = tc.vals[tcLocate(tc, apply3(g.M, x)).vi];
            assert.equal(valKey(is), valKey(valMul(says[i], was, tc.m)), `${sig}, set ${set}, ${tcText()}: the row of ${v.names[i].label}`);
            seen.rows++; if (i >= k) seen.slides++;
          });
        }
      }
    });
  }
  tcClear();
  assert.ok(seen.plans > 250 && seen.slides > 1000, JSON.stringify(seen));
});

test('n-1231-210050: a row offers what some assignment of the group has, no more and no less; and a press on it puts that on, by the fewest generators that have to move, and no other translation where that costs nothing', () => {
  const lot = lots(3), seen = { rows: 0, presses: 0, one: 0 };
  for (const sig of FLAT) {
    const { m, base, put, look, edit } = cardOf(makeModel(sig)), sets = tcGenSets(base);
    sets.forEach((gens, set) => {
      const k = gens.length, ways = tcTurnings(base, set).list;
      if (tcGens(base, withSlides(set)).length === k) return;      // (o and two strips have theirs among their generators)
      const asks = [...[2, 3, 4, 6].map((n) => [false, n, ways[0]]), ...[3, 4].map((n) => [true, n, ways[0]]), ...ways.slice(1).filter((_, i) => k < 4 || i % 5 === 0).flatMap((rev) => [[true, 2, rev], [true, k > 2 ? 3 : 4, rev]])];
      for (const [time, n, rev] of asks) {
        const turned = rev.some(Boolean), fits = allFits(tcRows(base, set, turned ? rev : null), k, n), on = (d) => put(time ? { set, m: n, time: d.slice(), rev: turned ? rev : [] } : { set, n, col: d.slice() });
        const has = (v) => Array.from({ length: v.k }, (_, i) => (time ? v.a.time : v.a.col)[i] || 0), all = fits.map((d) => { on(d); return { d, has: has(look()) }; });
        for (const start of [fits[0], fits[lot(fits.length)]]) {
          on(start);
          const was = look(), before = has(was);
          for (let i = k; i < was.k; i++) {
            const offers = offsetsOpen(time ? was.trows : was.rows, was.k, n, i), what = `${sig}, set ${set}, ${time ? 'time' : 'colors'} in ${n}${turned ? `, turned ${rev.join('')}` : ''}, from ${start.join('.')}: ${was.names[i].label}`;
            assert.deepEqual(offers, [...new Set(all.map((a) => a.has[i]))].sort((a, b) => a - b), what);
            seen.rows++; if (offers.length < 2) seen.one++;
            for (const x of offers) {
              on(start); (time ? edit.setDelay : edit.setColor)(i, x);
              const now = time ? tcGet().time : tcGet().col, moved = (d) => d.filter((y, j) => y !== start[j]).length, others = (h) => h.filter((y, j) => j >= k && j !== i && y !== before[j]).length, can = all.filter((a) => a.has[i] === x), least = Math.min(...can.map((a) => moved(a.d)));
              assert.equal(has(look())[i], x, `${what} = ${x}`);
              assert.ok(now.length === k && tcCheck(base, set, tcImages(tcGet(), k), tcGet().m).ok, `${what} = ${x}: ${tcText()} says one value to a generator of the set, and fits the group`);
              assert.equal(moved(now), least, `${what} = ${x}: ${now.join('.')}`);
              assert.equal(others(has(look())), Math.min(...can.filter((a) => moved(a.d) === least).map((a) => others(a.has))), `${what} = ${x}: the other translation`);
              seen.presses++;
            }
          }
          // (and a press on a generator does what it did before there were translations under it)
          for (let i = 0; i < k; i++) for (const x of offsetsOpen(time ? was.own.trows : was.own.rows, k, n, i)) {
            on(start); (time ? edit.setDelay : edit.setColor)(i, x);
            assert.deepEqual(time ? tcGet().time : tcGet().col, offsetsWith(time ? was.own.trows : was.own.rows, start, n, i, x), `${sig}, ${was.names[i].label} = ${x} from ${start.join('.')} in ${n}`);
          }
        }
      }
    });
  }
  tcClear();
  assert.ok(seen.rows > 700 && seen.presses > 1200 && seen.one > 150, JSON.stringify(seen));
});

test('n-1231-210050: the way that time runs along a translation is turned with as few generators as have to turn, where the group lets it turn at all, and both halves of one can be set by one number', () => {
  const seen = { turned: 0, never: 0, pairs: 0 };
  for (const sig of FLAT) {
    const { base, put, look, edit, said } = cardOf(makeModel(sig)), sets = tcGenSets(base);
    sets.forEach((gens, set) => {
      const k = gens.length, ways = tcTurnings(base, set).list, all = tcTurnings(base, withSlides(set)).list;
      for (let i = k; i < tcGens(base, withSlides(set)).length; i++) {
        put({ set, m: 2 });
        const can = all.filter((r) => r[i]), before = look();
        assert.equal(before.canTurn[i], can.length > 0, `${sig}: ${before.names[i].label}`);
        edit.setTurn(i, 1);
        const v = look(), what = `${sig}, set ${set}: ${v.names[i].label}, ${tcText()}`;
        if (!can.length) { assert.deepEqual([tcText(), said.at(-1)], ['', `No time reversal for ${v.names[i].label} on this surface`], what); seen.never++; continue; }
        assert.ok(v.rev[i] === 1 && ways.some((r) => r.join() === v.own.rev.join()), what);
        assert.equal(v.own.rev.filter(Boolean).length, Math.min(...can.map((r) => r.slice(0, k).filter(Boolean).length)), what);
        edit.setTurn(i, 0);
        assert.equal(look().rev[i], 0, what); seen.turned++;
      }
      for (const n of [2, 3, 4, 6]) for (let i = k; i < tcGens(base, withSlides(set)).length; i++) {
        put({ set, n });
        for (const j of offsetsOpen(look().rows, look().k, n, i)) { put({ set, n }); edit.setPair(i, j); assert.equal(pairOf(look(), i), j, `${sig}, set ${set}, in ${n}: ${look().names[i].label} = ${j}, ${tcText()}`); assert.ok(tcCheck(base, set, tcImages(tcGet(), k), tcGet().m).ok); seen.pairs++; }
      }
    });
  }
  tcClear();
  assert.ok(seen.turned >= 15 && seen.never >= 15 && seen.pairs > 150, JSON.stringify(seen));
});

/** With no time at all to look for them in: what a list with translations offers is not left to how quick the machine is. */
const NO_CLOCK = { ms: 0 };
const allPerms = (n) => { const out = [], go = (p, rest) => { if (!rest.length) { out.push(p); return; } rest.forEach((x, i) => go([...p, x], [...rest.slice(0, i), ...rest.slice(i + 1)])); }; go([], permId(n)); return out; };
/** How many exchanges of two colors make it. */
const swapsOf = (p) => p.length - permCycleGroups(p).length - p.filter((x, c) => x === c).length;
/** Every way to give k generators permutations of n colors that the group takes, by trying all whose own orders are right; none where those are more than seven thousand. */
function allPermuted(base, set, n) {
  const gens = tcGens(base, set), S = allPerms(n), of = gens.map(({ what: { type, order } }) => { const o = type === 'mirror' ? 2 : type === 'turn' ? order : 0; return S.filter((p) => !o || p.every((_, c) => { let x = c; for (let i = 0; i < o; i++) x = p[x]; return x === c; })); });
  if (of.reduce((x, list) => x * list.length, 1) > 7000) return [];
  let out = [[]];
  for (const list of of) out = out.flatMap((t) => list.map((p) => [...t, p]));
  const check = tcChecker(base, set);
  return out.filter((t) => check(t.map((p) => ({ p, t: 0 })), 1).ok);
}
test('n-1231-210050: with any permutation a translation is offered every one that it can have, of the forty simplest and the shifts, and each of them can be pressed', () => {
  const lot = lots(5), seen = { lists: 0, pressed: 0 };
  for (const sig of FLAT) {
    const { m, base, put, look, edit } = cardOf(makeModel(sig)), k = tcGens(base, 0).length, list = withSlides(0), gens = tcGens(base, list), K = gens.length;
    const had = gens.map(() => 0);
    for (const n of K > k ? [2, 3, 4, 5, 6, 7, 8] : []) {
      // (what can be had with fewer colors can be had with more: a list goes on up to forty)
      gens.slice(k).forEach((g, i) => { const its = Math.min(40, tcValidPerms(base, list, n, k + i, NO_CLOCK).length); assert.ok(its >= had[i], `${sig} in ${n}: ${its} on ${g.name}, and ${had[i]} in ${n - 1}`); had[i] = its; });
      const all = allPermuted(base, 0, n).map((t) => tcListValues(base, 0, t.map((p) => ({ p, t: 0 })), 1).map(({ p }) => p));
      for (let i = all.length ? k : K; i < K; i++) {
        const real = new Map(all.map((t) => [t[i].join(''), t[i]])), offered = tcValidPerms(base, list, n, i, NO_CLOCK).map((p) => p.join('')), far = Math.max(...offered.slice(0, 40).map((p) => swapsOf(real.get(p))));
        // (the simplest are those that the fewest exchanges of two colors make, and the list may end among the last of them)
        assert.deepEqual([...real].filter(([at, p]) => !offered.includes(at) && (offered.length < 40 || swapsOf(p) < far)), [], `${sig} in ${n}: ${gens[i].name} can have these too`);
        seen.lists++;
      }
    }
    // (and of more colors, from where the last press has left it)
    for (const n of [4, 6, 8]) {
      put({ n, generic: true, perms: Array.from({ length: k }, () => permId(n)) });
      for (let q = 0; q < 3; q++) {
        const i = q % 3 || K === k ? lot(K) : k + lot(K - k), offered = tcValidPerms(base, list, n, i, NO_CLOCK), p = offered[lot(offered.length)];
        edit.setPerm(i, p);
        const v = look();
        assert.deepEqual([edit.draftFor(v), permAt(v.a.perms, i, n), tcGet().perms.length], [null, p, k], `${sig}: ${v.names[i].label} = ${p}, ${tcText()}`);
        assert.ok(tcCheck(base, 0, tcImages(tcGet(), k), 1).ok, tcText());
        seen.pressed++;
      }
    }
    // (a turn of five colors on a translation of 2222 is no shift of any generator, and was missed by the clock)
    if (sig === '2222') assert.ok(tcValidPerms(base, list, 5, k, NO_CLOCK).some((p) => p.join('') === '12340'));
    // (and ∞∗ has its translation among its own: a mirror there swapped two of eight colors only where the clock had come so far)
    if (sig === 'i*') { const swap = [0, 1, 7, 3, 4, 5, 6, 2]; put({ n: 8, generic: true, perms: [permId(8), [4, 5, 6, 7, 0, 1, 2, 3]] }); edit.setPerm(0, swap); assert.deepEqual([edit.draftFor(look()), permAt(look().a.perms, 0, 8)], [null, swap], tcText()); }
  }
  tcClear();
  assert.ok(seen.lists > 60 && seen.pressed > 200, JSON.stringify(seen));
});

test('n-1231-210050: under Coupled, beside offsets in time, a row offers a pair where some cut of the period will do and nowhere else, on every surface of the catalog', () => {
  // (half a period on a translation of 4∗2 is a quarter on its turn: cut in two or in six, as the offsets that were on had it, the period has no such part, and the press came to nothing)
  const seen = { can: 0, gray: 0, slides: 0 };
  for (const sig of precoded()) {
    const m0 = makeModel(sig), base = m0.kind === 'B' ? null : baseFluidDomain(m0);
    for (const [set, { length: own }] of (base ? tcGenSets(base) : []).entries()) {
      const list = withSlides(set), k = tcGens(base, list).length, rows = tcRows(base, list);
      for (const rev of tcTurnings(base, list).list.slice(0, 9)) {
        const turned = rev.some(Boolean), trows = turned ? tcRows(base, list, rev) : rows, kept = new Map(), open = (p, i) => kept.get(20 * i + p) || kept.set(20 * i + p, offsetsOpen(trows, k, p, i)).get(20 * i + p);
        for (let i = 0; i < k; i++) for (const n of [2, 3, 4, 6, 8]) for (const j of offsetsOpen(rows, k, n, i)) for (const m of turned && !open(n, i).includes(j) ? [] : TIME_PARTS) {
          const holds = (p) => p % m === 0 && (j * p) % n === 0 && open(p, i).includes((j * p) / n), cut = cutFor({ n, k, trows, a: { m, time: [1] } }, [j], i);
          assert.ok(cut ? cut <= 12 && holds(cut) : ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].some(holds), `${sig}, set ${set}, turned ${rev.join('')}: row ${i}, ${j} of ${n} beside offsets in ${m} parts, cut in ${cut}`);
          seen[cut ? 'can' : 'gray']++; if (i >= own) seen.slides++;
        }
      }
    }
  }
  assert.ok(seen.can > 1e5 && seen.gray > 1e4 && seen.slides > 5e3, JSON.stringify(seen));
});

/** What each row of a view has: its permutation, its part of the period and its way. */
const hasOf = (v) => tcImages(v.a, v.k).map(({ p, t, r }) => [p.join('.'), t / v.a.m, r ? 1 : 0]);
/** What the card's line said of a press on the row `gen`, `line`, is true of what the rows had, `was`, and have now: who is said to follow is a generator and has something else than before, and as many offsets in time have changed as it says. */
function lineIsTrue(line, was, v, gen, what) {
  const is = hasOf(v), said = { who: 0, many: 0 };
  assert.doesNotMatch(line, /undefined|null|NaN/, what);
  for (const part of line.split('. ')) {
    const who = part.match(/^(.*) follows?, to fit the group$/)?.[1].split(/, | and /).map((name) => v.names.findIndex((n) => n.label === name)), many = part.match(/^(One|\d+) (other )?offsets? changed to fit the symmetry$/);
    if (who) { assert.ok(who.length && who.every((i) => i >= 0 && i < v.own.k && i !== gen && is[i].join() !== was[i].join()), `${what}: "${part}", and the rows had ${was.join(' | ')}, and have ${is.join(' | ')}`); said.who++; }
    if (many) { assert.equal(many[1] === 'One' ? 1 : Number(many[1]), is.filter(([, t], i) => t !== was[i][1] && !(many[2] && i === gen)).length, `${what}: "${part}", and the rows had ${was.join(' | ')}, and have ${is.join(' | ')}`); said.many++; }
  }
  return said;
}
test('n-1231-210050: what the card\'s line says of a press is true of the rows that it lists: it names the generators that follow, and no translation, and counts every offset that has changed', () => {
  // (as the rows of the translations were first built it said "undefined follows, to fit the group" where they alone had followed a permutation, and "One other offset changed" where they had changed beside that one. Surfaces that
  //  list none are held too)
  const lot = lots(13), seen = { presses: 0, who: 0, many: 0, quiet: 0 };
  for (const sig of [...FLAT, '*642', '2223', '3*4', '*532', '222', '*23i']) {
    const { m, base, look, edit, said, put } = cardOf(makeModel(sig)), k = tcGens(base, 0).length, ways = tcTurnings(base, 0).list, K = look().k;
    /** A press from what is on, and the line that it has: put on again before the next one. */
    const press = (on, what, gen, does) => {
      put(on); const was = hasOf(look()), had = said.length, text = tcText(); does();
      const line = said.slice(had).join('. '), v = look(), got = lineIsTrue(line, was, v, gen, `${sig}, ${text || 'nothing on'}, ${v.names[gen].label} ${what} to ${tcText()}`);
      seen.presses++; seen.who += got.who; seen.many += got.many;
      return { line, others: hasOf(v).flatMap((x, i) => (i !== gen && i < k && x.join() !== was[i].join() ? [i] : [])) };
    };
    for (const n of [2, 3, 4, 6]) for (const rev of [ways[0], ways[lot(ways.length)], ways[lot(ways.length)]]) {
      const turned = rev.some(Boolean), late = allFits(tcRows(base, 0, turned ? rev : null), k, n), cols = allFits(tcRows(base, 0), k, n), on = { m: n, n, time: late[lot(late.length)], col: cols[lot(cols.length)], rev: turned ? rev : [] };
      put(on);
      const v = look();
      for (let g = 0; g < K; g++) {
        for (const x of offsetsOpen(v.trows, v.k, n, g)) press(on, `= ${x} of ${n} under Time`, g, () => edit.setDelay(g, x));
        if (v.canTurn[g]) press(on, 'turned the other way', g, () => edit.setTurn(g, 1 - v.rev[g]));
        for (const j of offsetsOpen(v.rows, v.k, n, g)) press(on, `= ${j} of ${n} under Coupled`, g, () => edit.setPair(g, j));
      }
    }
    for (const n of [2, 3, 4]) for (let g = 0; g < K; g++) for (const p of tcValidPerms(base, look().list, n, g, NO_CLOCK).slice(1, 7)) {
      const { line, others } = press({ n, generic: true, perms: Array.from({ length: k }, () => permId(n)) }, `= ${p.join('')}`, g, () => edit.setPerm(g, p));
      assert.equal(!!line, others.length > 0, `${sig}: ${look().names[g].label} = ${p.join('')}: "${line}", and ${others.length} generators followed`); if (!line) seen.quiet++;
    }
  }
  tcClear();
  assert.ok(seen.presses > 6000 && seen.who > 1000 && seen.many > 600 && seen.quiet > 400, JSON.stringify(seen));
});

test('n-1231-210050: a hand that goes over the card by its own keys finds none of them dead: the key that it pressed is lit then, each row has one value, and what is on fits the group', () => {
  const lot = lots(11), seen = { presses: 0, slides: 0 };
  for (const sig of FLAT) {
    const { base, look, countsOf, edit, said } = cardOf(makeModel(sig));
    /** The keys of a tab, as the card writes them: what each does, whether it is lit, and whether it is gray. */
    const keys = (tab) => {
      const v = look(), { a } = v, ctx = { dis: false, ...countsOf(v, false), draft: null, shownPerms: a.generic ? a.perms : null, pinned: -1, noTime: false, whyNot: '', problem: '', plainTime: false, plainColor: false };
      const of = (key, name) => key.match(new RegExp(`${name}="([^"]*)"`))?.[1];
      return [...panelHtml(v, tab, ctx).html.matchAll(/<button([^>]*data-act="(?:set|dir|n|m|col|time|step|pair|perm)"[^>]*)>/g)].map(([, key]) => ({ act: of(key, 'data-act'), gen: Number(of(key, 'data-gen') ?? -1), val: of(key, 'data-val'), lit: of(key, 'aria-checked') === 'true', gray: / disabled/.test(key) || of(key, 'aria-disabled') === 'true' }));
    };
    const does = { set: (_, x) => edit.setSet(x), n: (_, x) => edit.setColors(x), m: (_, x) => edit.setParts(x), step: (_, x) => edit.setStep(x), dir: edit.setTurn, col: edit.setColor, time: edit.setDelay, pair: edit.setPair, perm: edit.setPerm };
    for (let walk = 0; walk < 3; walk++) {
      tcClear();
      for (let i = 0; i < 24; i++) {
        if (i === 12 && walk) edit.setGeneric(!look().a.generic);
        const tab = ['color', 'time', 'coupled'][lot(3)], free = keys(tab).filter((x) => !x.gray && !x.lit), slides = free.filter((x) => x.gen >= look().own.k), some = slides.length && lot(2) ? slides : free;
        if (!some.length) continue;
        const key = some[lot(some.length)], had = said.length, was = tcText(), before = hasOf(look()), is = () => `${sig}, ${was || 'nothing on'}, ${tab}: ${key.act} ${key.gen} ${key.val} to ${tcText()}`;
        does[key.act](key.gen, key.act === 'perm' ? key.val.split('.').map(Number) : Number(key.val));
        const v = look(), now = keys(tab).find((x) => x.act === key.act && x.gen === key.gen && x.val === key.val);
        // (another cut of the period may not have the offsets that are on: the card says so, and they stay)
        if (key.act === 'm' && said.length > had && !now.lit) continue;
        assert.ok(now?.lit && !edit.draftFor(v), is());
        if (key.gen >= 0) lineIsTrue(said.slice(had).join('. '), before, v, key.gen, is());
        assert.ok(!tcText() || tcCheck(base, v.set, tcImages(tcEffective(tcGet()), v.own.k), tcEffective(tcGet()).m).ok, is());
        for (const [which, act] of [['color', v.a.generic ? 'perm' : 'col'], ['time', 'time'], ['time', 'dir']]) { const row = keys(which).filter((x) => x.act === act && x.lit).map((x) => x.gen); assert.deepEqual(row, v.gens.map((_, g) => g), `${is()}: one value to a row under ${which}`); }
        seen.presses++; if (key.gen >= v.own.k) seen.slides++;
      }
    }
  }
  tcClear();
  assert.ok(seen.presses > 1300 && seen.slides > 400, JSON.stringify(seen));
});

test('n-1231-210050: a link says what it said, one value to a generator of the set, and the card changes nothing of it by opening', () => {
  for (const [sig, text, says] of [['4*2', 'c4.0.1', [0, 1, 2, 2]], ['442', 'c2.1.0', [1, 0, 1, 1]], ['333', 'c3.1.0', [1, 0, 1, 1]], ['*2222', 'c4.2.0.2.0_t2.1.0.0.0', [2, 0, 2, 0, 2, 2]], ['*632', 'g1_c2.1.0', [1, 0, 0, 0]], ['22i', 'c2.1.0', [1, 0, 1]], ['**', 'c3.0.0.1', [0, 0, 1, 0]], ['o', 'c2.1.0', [1, 0]]]) {
    const { m, look } = cardOf(makeModel(sig));
    tcSet({ ...tcParse(text), sig: tcSigOf(m) });
    const v = look();
    assert.deepEqual([v.gens.map((_, i) => v.a.col[i] || 0), tcText()], [says, text], sig);
  }
  tcClear();
});
