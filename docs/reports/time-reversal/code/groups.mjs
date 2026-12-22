#!/usr/bin/env node
// groups.mjs — the groups of the surfaces the tutorial's card figure shows, read off Orbiflow's own code, written to
// code/groups.json, and checked.
//
//   node docs/reports/time-reversal/code/groups.mjs            write code/groups.json from src/, then check it
//   node docs/reports/time-reversal/code/groups.mjs --check    check code/groups.json against src/ (writes nothing)
//   --src <folder>   another checkout's src/ (default: the src/ of the repository this file is in)
//   --quick          fewer random presses in check 7: 12 sequences of 14 presses a surface instead of 40
//   --sequences N    N sequences a surface (a long run belongs on a machine that is not busy)
//   --show           print where each of the figure's worked presses lands on the app's card
//
// Exit 1 on any mismatch. Runs in about ten seconds (four with --quick). Read only as far as src/ goes: it imports the
// app's modules and changes nothing there.
//
// For each surface (∗642, ∗442, ∗632, ∗333, 442, 333, o), from the app's own functions at the commit this checkout holds:
//   gens        the standard generators in the code's order (tcGens): the code's letter, the card's name (namesOf, the
//               names the Time tab shows), what it is (genLabel) and its order (2 for a mirror; null for a slide)
//   relations   a presentation: the relations the piece itself shows (tcRelations, Poincaré's polygon theorem), each
//               word with what cancels taken out, a word with inverse letters written the readable way round (one of
//               its rotations or of its inverse's: the same relation), each once. Every word is checked to be a
//               relation: its generators' motions multiplied out come to nothing (check 1)
//   plainRows   the code's own rows of the group (tcRows, in echelon form): the offsets d fit when r · d ≡ 0 for each
//   turnings    every way the generators can turn time round (tcTurnings), and canTurn: which switches can ever be on
//   opening     the counts the card offers and the one it opens on (openingOf)
//   rows        the code's own rows under each turning (tcRows with the turning)
//   plans       for each turning and m in 2, 3, 4, 6: how many offsets fit, and the kinds of copy the app plans for
//               them (tcPlan, as the Clocks ask it): [N, how many run backwards, how many offsets give that, the
//               first of them as an address]
//
// The checks (all must pass):
//   1  each relation word multiplies out to nothing (the generators' own matrices)
//   2  the words' twisted rows (twistSums) let through exactly the offsets the code's rows do: every turning the app
//      lists, every Period ÷ of the card (2, 3, 4, 5, 6, 8, 12), every offset of every generator
//   3  the words' plain rows mod 2 allow exactly the app's turnings, listed in the same order (law.js turningsOf)
//   4  the words' rows and the code's are one lattice (each holds the other's rows), so they agree in every count
//   5  card-core's canTurn and opening are the app's
//   6  card-core's count of kinds of copy (imageOf) is the app's tcPlan for every fitting offset in every count
//   7  the card figure's logic (card-core.js, from groups.json and law.js) against the app's own card (src/tc-ui.js,
//      createTcDialog, run here with a stand-in for the page): the page's worked presses, then random presses from
//      an empty card; after each, everything the Time tab shows must be the same: the count on show, the switches and
//      their titles, the offsets on offer and their titles, the grey counts, the line, Clear, the address, and the
//      kinds of copy the app plans
//   8  a Period ÷ press keeps each delay's part of the period, and is refused exactly where one is no whole number of
//      the new parts: every retiming of fitting delays that is whole fits (every turning, every count to every count)
//   9  the figure's equations and its walk of a relation (card-core equationsOf, traceOf): under every turning of the
//      generators (allowed or not) and every offset in 2, 3, 4 and 6 parts, a turning is allowed exactly when every
//      relation's equation in halves holds, and the offsets fit exactly when every relation's equation in m parts
//      holds; walking each relation letter by letter, the value multiplied out so far (valMul) has offset c · τ and
//      runs backwards exactly when the running sign is −1, at every letter; a relation walked whole keeps time
//      exactly under an allowed turning, and comes back to 0 exactly when its equation holds
//  10  card-core's own checkCard (the worked presses, from groups.json alone): what code/check.mjs runs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as law from './law.js';
import * as core from './figs/card-core.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const CHECK = argv.includes('--check');
const SRC = path.resolve(opt('--src') || path.join(HERE, '..', '..', '..', '..', 'src'));
const OUT = path.join(HERE, 'groups.json');
const SURFACES = ['*642', '*442', '*632', '*333', '442', '333', 'o'];
const PLAN_COUNTS = [2, 3, 4, 6];
const SEQUENCES = opt('--sequences') ? Math.max(1, parseInt(opt('--sequences'), 10) || 1) : argv.includes('--quick') ? 12 : 40, SEQ_LEN = 14;
const t0 = Date.now();

const imp = (f) => import(pathToFileURL(path.join(SRC, f)).href);
const { makeModel } = await imp('model.js');
const { baseFluidDomain, tcSigOf } = await imp('fluid-domain.js');
const store = await imp('tc-store.js');
const K = await imp('tc-kernel.js');
const G = await imp('tc-group.js');
const UI = await imp('tc-ui.js');
const GN = await imp('gen-names.js');

const failures = [];
const fail = (what) => { failures.push(what); if (failures.length <= 40) console.log('  MISMATCH ' + what); };
const key = (r) => r.join('');
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;

// ---------------------------------------------------------------------------------------------------------------
// the surfaces, from src/

/** The relations the piece shows, made readable: cancelled, each once, a word with inverse letters turned the readable way round. */
function presentationOf(base, k) {
  const R = K.tcRelations(base);
  if (!R.whole) fail(`tcRelations is not whole on this surface: the piece's relations may not be all of them`);
  const inv = (w) => w.slice().reverse().map(([g, e]) => [g, -e]);
  const rots = (w) => w.map((_, i) => w.slice(i).concat(w.slice(0, i)));
  const text = (w) => w.map(([g, e]) => String.fromCharCode(97 + g) + (e < 0 ? '-' : '')).join('');
  const out = [], seen = new Set();
  for (const raw of R.words) {
    let w = G.reduceWord(raw);
    if (!w.length) continue;
    const forms = rots(w).concat(rots(inv(w)));
    const classKey = forms.map(text).sort()[0];
    if (seen.has(classKey)) continue;
    seen.add(classKey);
    if (w.some(([, e]) => e < 0)) {
      // (fewest inverse letters; then the earliest letters first, a letter before its inverse: a b a⁻¹ b⁻¹)
      const codes = (x) => x.map(([g, e]) => 2 * g + (e < 0 ? 1 : 0));
      const order = (x, y) => {
        const d = x.filter(([, e]) => e < 0).length - y.filter(([, e]) => e < 0).length;
        if (d) return d;
        const a = codes(x), b = codes(y);
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
        return 0;
      };
      w = forms.slice().sort(order)[0];
    }
    out.push(w);
  }
  // the powers of one generator first, by generator; then the others in the order the piece gave them
  const single = (w) => (w.every(([g]) => g === w[0][0]) ? w[0][0] : k);
  return out.map((w, i) => ({ w, i })).sort((x, y) => single(x.w) - single(y.w) || x.i - y.i).map((x) => x.w);
}

/** Whether a word's motions multiply out to nothing (the generators' matrices in the piece's frame). */
function isRelation(kind, mats, w) {
  let M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (const [g, e] of w) M = G.mul3(M, e > 0 ? mats[g] : G.invIso(kind, mats[g]));
  const big = Math.max(1, ...M.map(Math.abs));
  return M.every((x, i) => Math.abs(x - [1, 0, 0, 0, 1, 0, 0, 0, 1][i]) < 1e-7 * big);
}

/** Every offset vector in (Z/m)^k. */
function* vectors(k, m) {
  const t = new Array(k).fill(0);
  for (;;) {
    yield t;
    let i = 0;
    while (i < k && ++t[i] === m) { t[i] = 0; i++; }
    if (i === k) return;
  }
}

/** The app's plan for an assignment: the kinds of copy and how many run backwards (null where it plans none). */
function planned(surf, text) {
  store.tcSet({ ...store.tcParse(text), sig: surf.sigOf });
  const plan = K.tcPlan(surf.base, surf.sigOf, null, true);
  return plan && plan.tc ? { N: plan.tc.N, back: plan.tc.vals.filter((v) => v.r).length } : { N: null, back: null, problem: store.tcInfo().problem };
}

function surfaceData(sig) {
  store.tcClear();
  const model = makeModel(sig), base = baseFluidDomain(model), grp = K.tcGroup(base), sigOf = tcSigOf(model);
  const gens = K.tcGens(base, 0), k = gens.length, sets = K.tcGenSets(base);
  const names = GN.namesOf(GN.createGenNamer(model, base, grp.p0), gens).map((n) => n.label);
  const words = presentationOf(base, k);
  const plainRows = K.tcRows(base, 0);
  const T = K.tcTurnings(base, 0);
  const rows = {};
  for (const r of T.list) if (r.some(Boolean)) rows[key(r)] = K.tcRows(base, 0, r);
  const o = UI.openingOf(plainRows, k, sets.some((s) => s.length < 2));
  const surf = { sig, model, base, grp, sigOf, k, mats: gens.map((g) => g.M), kind: grp.kind, turnings: T.list, rows, plainRows };
  const plans = [];
  for (const r of T.list) {
    const counts = [];
    plans.push({ turning: key(r), counts });
    const real = r.some(Boolean) ? rows[key(r)] : plainRows;
    for (const m of PLAN_COUNTS) {
      const kinds = new Map();
      let fits = 0;
      for (const t of vectors(k, m)) {
        if (!G.offsetsFit(real, t, m)) continue;
        fits++;
        const text = store.tcText({ set: 0, n: 1, generic: false, col: [], perms: [], m, time: t.slice(), rev: r.some(Boolean) ? r.slice() : [] });
        const p = text ? planned(surf, text) : { N: 1, back: 0 };
        const id = p.N + '|' + p.back;
        if (!kinds.has(id)) kinds.set(id, [p.N, p.back, 0, text]);
        kinds.get(id)[2]++;
      }
      counts.push({ m, fits, kinds: [...kinds.values()].sort((x, y) => (x[0] ?? 999) - (y[0] ?? 999) || x[1] - y[1]) });
    }
  }
  store.tcClear();
  const entry = {
    sig, label: sig.replace(/\*/g, '∗'), kind: grp.kind, k,
    gens: gens.map((g, i) => ({ letter: g.name, name: names[i], what: UI.genLabel(g.what), type: g.what.type, order: g.what.type === 'mirror' ? 2 : g.what.order || null })),
    relations: words.map((w) => ({ word: w, text: G.wordText(w) })),
    plainRows, turnings: T.list.map(key), turningsTotal: T.total,
    canTurn: gens.map((_, i) => G.offsetsOpen(plainRows, k, 2, i).length > 1),
    opening: { parts: o.parts, part: o.part },
    rows: T.list.filter((r) => r.some(Boolean)).map((r) => ({ turning: key(r), rows: rows[key(r)] })),
    plans,
  };
  return { entry, surf };
}

// ---------------------------------------------------------------------------------------------------------------
// checks 1 to 6

function checkPresentation({ entry, surf }) {
  const k = entry.k, words = entry.relations.map((r) => r.word), n = { words: 0, cases: 0, rho: 0, lattices: 0, plans: 0 };
  // 1
  for (const w of words) { n.words++; if (!isRelation(surf.kind, surf.mats, w)) fail(`${entry.label}: ${G.wordText(w)} does not multiply out to nothing`); }
  const presRows = (r) => words.map((w) => law.twistSums(w, r.some(Boolean) ? r.map((x) => (x ? -1 : 1)) : null, k).c);
  const realRows = (r) => (r.some(Boolean) ? surf.rows[key(r)] : surf.plainRows);
  // 2
  for (const r of surf.turnings) {
    const P = presRows(r), Rr = realRows(r);
    for (const m of core.TIME_PARTS) {
      let bad = 0;
      for (const t of vectors(k, m)) { n.cases++; if (law.offsetsFit(P, t, m) !== G.offsetsFit(Rr, t, m)) bad++; }
      if (bad) fail(`${entry.label} turning ${key(r)} ÷${m}: ${bad} offsets fit one set of rows and not the other`);
    }
  }
  // 3
  const P0 = presRows(new Array(k).fill(0));
  for (const rho of vectors(k, 2)) { n.rho++; if (law.offsetsFit(P0, rho, 2) !== G.offsetsFit(surf.plainRows, rho, 2)) fail(`${entry.label}: the turning ${key(rho)} is allowed by one set of rows only`); }
  const mine = law.turningsOf(P0, k);
  if (mine.list.map(key).join(' ') !== entry.turnings.join(' ') || mine.total !== entry.turningsTotal) fail(`${entry.label}: turnings ${mine.list.map(key).join(' ')} against the app's ${entry.turnings.join(' ')}`);
  // 4
  const has = (basis, v) => {
    const x = v.slice();
    for (let c = 0; c < x.length; c++) {
      if (!x[c]) continue;
      const row = basis.find((b) => b.piv === c);
      if (!row || x[c] % row.v[c]) return false;
      const q = x[c] / row.v[c];
      for (let i = c; i < x.length; i++) x[i] -= q * row.v[i];
    }
    return true;
  };
  const basisOf = (rows) => { const b = []; for (const r of rows) if (r.some((x) => x)) law.latticeAdd(b, r); return b; };
  for (const r of surf.turnings) {
    n.lattices++;
    const A = basisOf(presRows(r)), B = basisOf(realRows(r));
    if (!presRows(r).every((v) => has(B, v)) || !realRows(r).every((v) => has(A, v))) fail(`${entry.label} turning ${key(r)}: the words' lattice is not the code's`);
  }
  // 5
  const S = core.surfaceOf(entry);
  if (key(S.canTurn.map(Number)) !== key(entry.canTurn.map(Number))) fail(`${entry.label}: canTurn ${S.canTurn} against ${entry.canTurn}`);
  if (S.opening.part !== entry.opening.part || S.opening.parts.join() !== entry.opening.parts.join()) fail(`${entry.label}: opening ${JSON.stringify(S.opening)} against ${JSON.stringify(entry.opening)}`);
  // 6
  for (const r of surf.turnings) {
    const Rr = realRows(r);
    for (const m of core.TIME_PARTS) {
      for (const t of vectors(k, m)) {
        if (!G.offsetsFit(Rr, t, m)) continue;
        const a = { m, time: t.slice(), rev: r.some(Boolean) ? r.slice() : [] };
        const text = core.addressOf(a);
        const appText = store.tcText({ set: 0, n: 1, generic: false, col: [], perms: [], ...a });
        if (text !== appText) fail(`${entry.label}: address ${text} against tcText ${appText}`);
        if (!text) continue;
        n.plans++;
        const mine2 = core.copiesOf(a), app = planned(surf, text);
        if (mine2.N !== app.N || mine2.back !== app.back) fail(`${entry.label} ${text}: ${mine2.N} kinds (${mine2.back} back) against the app's ${app.N} (${app.back}) ${app.problem || ''}`);
      }
    }
  }
  store.tcClear();
  return n;
}

// ---------------------------------------------------------------------------------------------------------------
// check 7: the app's own card, run here

const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const attrsOf = (s) => { const out = {}; for (const m of s.matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)) out[m[1]] = m[2] === undefined ? '' : unesc(m[2]); return out; };

/** The app's card (createTcDialog) on one surface, with a stand-in for the page: its HTML is read back as text. */
function appCard(surf) {
  let html = '';
  const listeners = {};
  class El {
    constructor(attrs) { this.attrs = attrs; this.disabled = 'disabled' in attrs; this.dataset = {}; for (const [n, v] of Object.entries(attrs)) if (n.startsWith('data-')) this.dataset[n.slice(5)] = v; }
    getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
    closest(sel) { return sel === '[data-act]' && 'data-act' in this.attrs ? this : null; }
    focus() {}
  }
  const noteText = () => { const m = /<p class="tc-note[^"]*" id="tc-note" role="status">([\s\S]*?)<\/p>/.exec(html); return m ? unesc(m[1]) : null; };
  const pop = {
    hidden: true, scrollTop: 0, style: {}, ownerDocument: {},
    get innerHTML() { return html; }, set innerHTML(h) { html = h; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    contains: () => false,
    querySelector: (sel) => (sel === '#tc-note' && noteText() !== null ? { textContent: noteText(), className: 'tc-note' } : null),
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ height: 0, width: 0, top: 0, left: 0, right: 0, bottom: 0 }),
  };
  const saved = ['window', 'document', 'Element', 'getComputedStyle'].map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]);
  Object.assign(globalThis, {
    window: { innerWidth: 400, innerHeight: 800, addEventListener() {}, removeEventListener() {} },
    document: { activeElement: null, addEventListener() {}, removeEventListener() {} },
    Element: El, getComputedStyle: () => ({ maxHeight: 'none' }),
  });
  const ctrl = UI.createTcDialog({ pop, key: null, getModel: () => surf.model, getBase: () => surf.base, noFluid: () => true, still: () => false });
  ctrl.open('time');
  let lastPlan = null;
  // (the page's Clocks plan each assignment the card puts on, and the card looks again: tcInfo may have something to say)
  const plan = () => { const a = store.tcGet(); lastPlan = a.sig === surf.sigOf && !store.tcIsPlain(a) ? K.tcPlan(surf.base, surf.sigOf, null, true) : null; };
  const buttons = () => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ attrs: attrsOf(m[1]), text: unesc(m[2].replace(/<[^>]*>/g, '')).trim() }));
  return {
    buttons,
    click(b) {
      // (a browser gives a disabled key no press at all)
      if ('disabled' in b.attrs) return;
      const t = new El(b.attrs);
      for (const fn of listeners.click || []) fn({ target: t });
      plan();
      ctrl.sync(true);
    },
    set(a) { store.tcSet({ ...store.tcFresh(), ...a, sig: surf.sigOf }); plan(); ctrl.sync(true); },
    /** Shut the card, put nothing on, open it again on the Time tab: the line says nothing, no timer waits. */
    restart() { ctrl.close(false); store.tcClear(); lastPlan = null; ctrl.open('time'); },
    read() {
      const st = ctrl.state(), bs = buttons();
      const pick = (act, gen) => bs.filter((b) => b.attrs['data-act'] === act && (gen === undefined || b.attrs['data-gen'] === String(gen)));
      return {
        m: st.m, pat: st.rev, times: st.gens.map((g) => g.time), names: st.gens.map((g) => g.label), note: st.note,
        periods: pick('m').map((b) => ({ x: +b.attrs['data-val'], text: b.text, checked: b.attrs['aria-checked'] === 'true', gray: b.attrs['data-none'] === '1' && b.attrs['aria-disabled'] === 'true', title: b.attrs.title })),
        gens: st.gens.map((_, i) => {
          const sw = pick('dir', i)[0];
          return {
            sw: { checked: sw.attrs['aria-checked'] === 'true', gray: sw.attrs['data-none'] === '1', title: sw.attrs.title, aria: sw.attrs['aria-label'] },
            offsets: pick('time', i).map((b) => ({ v: +b.attrs['data-val'], text: b.text, checked: b.attrs['aria-checked'] === 'true', title: b.attrs.title, off: 'disabled' in b.attrs })),
          };
        }),
        clearOff: 'disabled' in (pick('none')[0] || { attrs: { disabled: '' } }).attrs,
        address: store.tcText(store.tcGet()),
        copies: store.tcIsPlain(store.tcGet()) ? [1, 0] : lastPlan && lastPlan.tc ? [lastPlan.tc.N, lastPlan.tc.vals.filter((x) => x.r).length] : [null, null],
      };
    },
    done() {
      ctrl.dispose();
      for (const [n, d] of saved) { if (d) Object.defineProperty(globalThis, n, d); else delete globalThis[n]; }
    },
  };
}

/** Everything the Time tab shows, from card-core, in the shape appCard().read() gives. */
function coreRead(S, a, whyNot) {
  const v = core.viewOf(S, a, whyNot);
  return {
    m: v.m, pat: v.pat, times: v.gens.map((g) => g.cur), names: v.gens.map((g) => g.name), note: v.note,
    periods: v.periods.map((p) => ({ x: p.x, text: p.text, checked: p.checked, gray: p.gray, title: p.title })),
    gens: v.gens.map((g) => ({ sw: { ...g.sw }, offsets: g.offsets.map((o) => ({ v: o.v, text: o.text, checked: o.checked, title: o.title, off: g.lone })) })),
    clearOff: v.clearOff, address: v.address, copies: [v.copies.N, v.copies.back],
  };
}

const actOf = (b) => {
  const at = b.attrs, act = at['data-act'];
  if (act === 'dir') return { kind: 'dir', gen: +at['data-gen'] };
  if (act === 'time') return { kind: 'time', gen: +at['data-gen'], val: +at['data-val'] };
  if (act === 'm') return { kind: 'm', val: +at['data-val'] };
  if (act === 'none') return { kind: 'none' };
  return null;
};
const sayAct = (S, act, m) => (act.kind === 'dir' ? `switch of ${S.names[act.gen]}` : act.kind === 'time' ? `${core.fracText(act.val, m)} on ${S.names[act.gen]}` : act.kind === 'm' ? `÷${act.val}` : 'Clear');

/** A small, fixed sequence of random numbers (mulberry32), so that every run presses the same keys. */
function random(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function checkAgainstApp({ entry, surf }, groupsJson) {
  const S = core.surfaceOf(groupsJson.surfaces.find((s) => s.sig === entry.sig));
  const n = { worked: 0, examples: 0, presses: 0, compared: 0, addresses: new Set(), lines: new Set(), landed: [] };
  const compare = (where, app, mine) => {
    n.compared++;
    n.addresses.add(app.address);
    if (app.note) n.lines.add(app.note);
    const A = JSON.stringify(app), B = JSON.stringify(mine);
    if (A === B) return true;
    for (const f of Object.keys(app)) if (JSON.stringify(app[f]) !== JSON.stringify(mine[f])) { fail(`${entry.label} ${where}: ${f}: app ${JSON.stringify(app[f]).slice(0, 300)} | figure ${JSON.stringify(mine[f]).slice(0, 300)}`); break; }
    return false;
  };
  store.tcClear();
  const card = appCard(surf);
  try {
    // the page's worked presses, on the app's card and on card-core
    for (const w of core.WORKED.filter((x) => x.sig === entry.sig)) {
      n.worked++;
      card.restart();
      const a0 = core.assignmentOf(w.from, entry.k);
      card.set(a0);
      if (w.act) {
        const b = card.buttons().find((x) => { const act = actOf(x); return act && JSON.stringify(act) === JSON.stringify(w.act); });
        if (!b) { fail(`${entry.label} worked press "${w.what}": no such key on the app's card`); continue; }
        card.click(b);
      }
      const app = card.read();
      if (app.address !== w.want || app.note !== w.line) fail(`${entry.label} worked press "${w.what}": the app's card gives ${app.address || '(nothing on)'} “${app.note}”, the page ${w.want || '(nothing on)'} “${w.line}”`);
      const r = w.act ? core.press(S, a0, w.act) : { a: a0, said: '' };
      compare(`worked press "${w.what}"`, app, coreRead(S, r.a, r.said || ''));
    }
    // the figure's worked presses (card-core EXAMPLES), from an empty card, on both
    card.restart();
    let ea = core.fresh(), ewhy = '';
    const landed = [];
    for (const act of core.EXAMPLES[entry.sig] || []) {
      const b = card.buttons().find((x) => { const y = actOf(x); return y && JSON.stringify(y) === JSON.stringify(act); });
      if (!b) { fail(`${entry.label} worked press ${JSON.stringify(act)}: no such key on the app's card`); break; }
      const m0 = core.viewOf(S, ea, ewhy).m;
      card.click(b);
      n.examples++;
      const r = core.press(S, ea, act, ewhy);
      ea = r.a;
      if (r.said !== null) ewhy = r.said;
      const app = card.read();
      landed.push(`${sayAct(S, act, m0)} → ${app.address || '(nothing on)'}${app.note ? ' “' + app.note + '”' : ''}${app.address ? ` [${app.copies[0]} kinds, ${app.copies[1]} back]` : ''}`);
      if (!compare(`worked press ${sayAct(S, act, m0)}`, app, coreRead(S, ea, ewhy))) break;
    }
    n.landed = landed;
    // random presses from an empty card
    const rnd = random(0x7e3a + entry.sig.length * 977 + entry.sig.charCodeAt(entry.sig.length - 1));
    for (let s = 0; s < SEQUENCES; s++) {
      card.restart();
      let a = core.fresh(), whyNot = '';
      const trail = [];
      if (!compare('empty card', card.read(), coreRead(S, a, whyNot))) continue;
      for (let p = 0; p < SEQ_LEN; p++) {
        const keys = card.buttons().filter((b) => actOf(b));
        const b = keys[Math.floor(rnd() * keys.length)], act = actOf(b);
        trail.push(sayAct(S, act, core.viewOf(S, a, whyNot).m));
        card.click(b);
        n.presses++;
        const r = core.press(S, a, act, whyNot);
        a = r.a;
        if (r.said !== null) whyNot = r.said;
        if (!compare(`after ${trail.join(', ')}`, card.read(), coreRead(S, a, whyNot))) break;
      }
    }
  } finally { card.done(); }
  store.tcClear();
  return n;
}

// ---------------------------------------------------------------------------------------------------------------
// make it, check it, write it

const lastChange = (() => {
  try {
    const root = path.resolve(SRC, '..');
    return execFileSync('git', ['-C', root, 'log', '-1', '--format=%h', '--', 'src/tc-group.js', 'src/tc-kernel.js', 'src/tc-store.js', 'src/tc-ui.js', 'src/gen-names.js', 'src/tc-offset-solve.js'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch { return null; }
})();

console.log(`groups.mjs: reading the surfaces from ${path.relative(process.cwd(), SRC) || SRC}`);
const made = SURFACES.map(surfaceData);
const data = {
  about: 'The groups of the surfaces the card figure shows, read off Orbiflow\'s own code (src/) by code/groups.mjs: ' +
    'generators in the code\'s order with the card\'s names, a presentation, the code\'s rows, turnings and plans. ' +
    'Made by node code/groups.mjs; checked by node code/groups.mjs --check. Do not edit.',
  sources: 'src/tc-kernel.js (tcGens, tcRelations, tcRows, tcTurnings, tcPlan), src/tc-group.js, src/tc-store.js, src/tc-ui.js (openingOf, genLabel), src/gen-names.js (namesOf)',
  sourcesLastChanged: lastChange,
  timeParts: core.TIME_PARTS, planCounts: PLAN_COUNTS, period: store.TC_PERIOD,
  surfaces: made.map((x) => x.entry),
};
/** JSON with an object's fields one to a line, and a list of numbers or strings, or of such lists, on one line. */
function pretty(x, ind = '') {
  const flat = (v) => v === null || typeof v !== 'object' || (Array.isArray(v) && v.every((y) => y === null || typeof y !== 'object' || (Array.isArray(y) && y.every((z) => z === null || typeof z !== 'object'))));
  const line = (v) => (Array.isArray(v) ? '[' + v.map(line).join(', ') + ']' : JSON.stringify(v));
  if (flat(x)) return line(x);
  const next = ind + ' ';
  if (!Array.isArray(x) && Object.values(x).every(flat)) {
    const one = '{' + Object.entries(x).map(([k, v]) => JSON.stringify(k) + ': ' + line(v)).join(', ') + '}';
    if (one.length + ind.length <= 120) return one;
  }
  if (Array.isArray(x)) return '[\n' + x.map((v) => next + pretty(v, next)).join(',\n') + '\n' + ind + ']';
  return '{\n' + Object.entries(x).map(([k, v]) => next + JSON.stringify(k) + ': ' + pretty(v, next)).join(',\n') + '\n' + ind + '}';
}
const text = pretty(data) + '\n';
const groupsJson = JSON.parse(text);

const lap = (() => { let t = Date.now(); return () => { const d = (Date.now() - t) / 1000; t = Date.now(); return d.toFixed(1) + ' s'; }; })();
console.log(`  (${lap()})`);
console.log('checks 1-6: the presentation, the turnings, the lattices, the openings and the plans');
const totals = { words: 0, cases: 0, rho: 0, lattices: 0, plans: 0, worked: 0, examples: 0, presses: 0, compared: 0, retimed: 0, walked: 0 };
for (const x of made) {
  const n = checkPresentation(x);
  for (const [f, v] of Object.entries(n)) totals[f] += v;
  console.log(`  ${x.entry.label.padEnd(5)} ${many(x.entry.k, 'generator')}, ${many(x.entry.relations.length, 'relation')} (${x.entry.relations.map((r) => r.text).join(', ')}); ${many(x.entry.turningsTotal, 'turning')}; ${n.cases} offset cases, ${n.plans} plans compared`);
}
console.log(`  (${lap()})`);
console.log(`check 7: the figure's card against the app's own card (${SEQUENCES} random sequences of ${SEQ_LEN} presses a surface)`);
for (const x of made) {
  const n = checkAgainstApp(x, groupsJson);
  for (const f of ['worked', 'examples', 'presses', 'compared']) totals[f] += n[f];
  console.log(`  ${x.entry.label.padEnd(5)} ${n.worked} of the page's worked presses, ${n.examples} of the figure's, ${n.presses} random presses, ${n.compared} views compared; they reached ${n.addresses.size} addresses and ${n.lines.size} different lines`);
  if (argv.includes('--show')) for (const l of n.landed) console.log('          ' + l);
}
console.log(`  (${lap()})`);
// 8: a count the card's Period ÷ is pressed to keeps every delay's part of the period (retimeOffsets), and is refused
// where one is no whole number of the new parts. Where all are whole, they fit: c · τ ≡ 0 (mod from) is
// c · τ · to/from ≡ 0 (mod to). So the fit the card asks for then (setCount) never refuses anything more.
console.log('check 8: a Period ÷ press is refused exactly when a delay is no whole number of the new parts');
let retimed = 0, refused = 0;
for (const { entry, surf } of made) {
  for (const r of surf.turnings) {
    const real = r.some(Boolean) ? surf.rows[key(r)] : surf.plainRows;
    for (const from of core.TIME_PARTS) {
      for (const t of vectors(entry.k, from)) {
        if (!G.offsetsFit(real, t, from)) continue;
        for (const to of core.TIME_PARTS) {
          const scaled = core.retimeOffsets(t.slice(), from, to);
          if (!scaled) { refused++; continue; }
          retimed++;
          if (!G.offsetsFit(real, scaled, to)) fail(`${entry.label} turning ${key(r)}: ${t.join('.')} in ${from} parts is ${scaled.join('.')} in ${to}, and does not fit`);
        }
      }
    }
  }
}
totals.retimed = retimed;
console.log(`  ${retimed} retimings of fitting delays all fit; ${refused} are refused, a delay being no whole number of the new parts`);
console.log(`  (${lap()})`);
console.log('check 9: the equations and the walk of each relation, as the figure shows them');
let walked = 0, letters = 0;
for (const { entry, surf } of made) {
  const S = core.surfaceOf(groupsJson.surfaces.find((x) => x.sig === entry.sig));
  const allowed = new Set(entry.turnings);
  for (const rho of vectors(entry.k, 2)) {
    const r = rho.slice(), ok = allowed.has(key(r));
    const real = !ok ? null : r.some(Boolean) ? surf.rows[key(r)] : surf.plainRows;
    for (const m of PLAN_COUNTS) {
      for (const t of vectors(entry.k, m)) {
        const a = { m, time: t.slice(), rev: r.some(Boolean) ? r.slice() : [] };
        const eqs = core.equationsOf(S, a);
        if (eqs.every((e) => e.halves.now === 0) !== ok) fail(`${entry.label}: the equations in halves ${ok ? 'refuse' : 'allow'} the turning ${key(r)}`);
        if (ok && eqs.every((e) => e.parts.now === 0) !== G.offsetsFit(real, t, m)) fail(`${entry.label} ${core.addressOf(a)}: the equations in ${m} parts and the code's rows disagree`);
        eqs.forEach((e, wi) => {
          const tr = core.traceOf(e.word, r, t, m);
          walked++;
          for (const st of tr.steps) {
            letters++;
            if (st.t !== st.sum || st.r !== (st.after < 0)) { fail(`${entry.label} ${key(r)} ${t.join('.')}/${m}: ${e.text} at a letter: value ${st.r ? 'r' : ''}${st.t}, c · τ = ${st.sum}, sign ${st.after}`); break; }
          }
          if ((tr.sign === 1) !== (e.halves.now === 0)) fail(`${entry.label} ${key(r)}: ${e.text} walked whole ${tr.sign === 1 ? 'keeps' : 'turns'} time, its equation in halves says otherwise`);
          if (JSON.stringify(tr.c) !== JSON.stringify(S.trows(r)[wi])) fail(`${entry.label} ${key(r)}: ${e.text} walked whole gives c = ${tr.c}, its row is ${S.trows(r)[wi]}`);
          if (tr.sum !== e.parts.now) fail(`${entry.label} ${key(r)}: ${e.text} walked whole comes to ${tr.sum}, its equation to ${e.parts.now}`);
        });
      }
    }
  }
}
totals.walked = walked;
console.log(`  ${walked} relations walked, ${letters} letters: the value so far is c · τ at every letter, and each equation says what the walk does`);
console.log(`  (${lap()})`);
console.log('check 10: card-core checkCard (the worked presses from groups.json alone)');
const cc = core.checkCard(groupsJson);
for (const r of cc.results) if (!r.ok) fail(`checkCard: ${r.what}: want ${r.want}, got ${r.got}`);
console.log(`  ${cc.results.filter((r) => r.ok).length} of ${cc.results.length} pass`);

if (CHECK) {
  // (the data must be what src/ gives now; the commit that last touched the card's sources is a note, and a commit
  //  there that changes none of it fails nothing)
  let now = null;
  try { now = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { now = null; }
  const bare = (x) => JSON.stringify({ ...x, sourcesLastChanged: null });
  if (!now || bare(now) !== bare(data)) fail('code/groups.json is not what src/ gives now: run node code/groups.mjs');
  else console.log(`code/groups.json is what src/ gives now${now.sourcesLastChanged !== data.sourcesLastChanged ? ` (made when the card's sources were at ${now.sourcesLastChanged}; ${data.sourcesLastChanged ? `they are at ${data.sourcesLastChanged} now` : 'git cannot say where they are here'}, with the same data)` : ''}`);
} else if (!failures.length) {
  fs.writeFileSync(OUT, text);
  console.log(`wrote ${path.relative(process.cwd(), OUT)} (${text.length} bytes)`);
}
console.log(`${totals.words} relation words multiplied out; ${totals.cases} offset cases and ${totals.rho} turnings compared with the code's rows; ` +
  `${totals.lattices} lattices compared; ${totals.plans} plans compared with tcPlan; ${totals.worked + totals.examples} worked presses and ${totals.presses} random presses ` +
  `on the app's own card, ${totals.compared} views compared; ${totals.retimed} retimings fit; ${totals.walked} relations walked; ${(Date.now() - t0) / 1000} s`);
if (failures.length) { console.log(`groups.mjs: ${failures.length} mismatches${CHECK ? '' : '; groups.json not written'}`); process.exit(1); }
console.log('groups.mjs: every check passes');
