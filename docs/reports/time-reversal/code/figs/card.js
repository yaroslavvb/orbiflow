// card.js — the figure "card" (section "The method"): the Time tab of Orbiflow's Time + Color card, small, on seven
// surfaces. It is built only from code/groups.json (the app's own generators, their names, a presentation, and the
// turnings, written from src/ by code/groups.mjs) and code/law.js; every press goes through card-core.js, which
// code/groups.mjs runs press for press beside the app's own card (src/tc-ui.js) and finds the same in every field.
// Beside the card: the address, the kinds of copy the app plans, each relation as an equation in halves (which
// generators may turn time) and in m parts (which offsets fit), and one relation walked letter by letter.
// Under the card, a key presses a few keys for the reader, one at a time (card-core.js EXAMPLES): the worked presses.
// Nothing moves unless asked: start() does nothing; stop() ends a walk that plays, and the line's timer.
import { el as el1 } from './ui.js';
import GROUPS from '../groups.json';
import { offsetsFit, mod } from '../law.js';
import * as core from './card-core.js';

const STYLE = `
[data-fig="card"] .cd-surfaces { margin: 0; }
[data-fig="card"] .cd-body { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr)); gap: 14px 22px; align-items: start; margin-top: 12px; }
[data-fig="card"] .cd-left, [data-fig="card"] .cd-right { min-width: 0; }
[data-fig="card"] .cd-card { border: 1px solid var(--axis); border-radius: 12px; background: var(--surface); padding: 6px 12px 8px; }
[data-fig="card"] .cd-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--grid); margin: 0 -12px 6px; padding: 0 12px; }
[data-fig="card"] .cd-tab { display: inline-flex; align-items: center; gap: 6px; font-weight: 650; font-size: 0.92rem; padding: 6px 2px 6px; border-bottom: 2px solid var(--ink); margin-bottom: -1px; }
[data-fig="card"] .cd-on { width: 7px; height: 7px; border-radius: 50%; background: var(--third); display: inline-block; }
[data-fig="card"] .cd-where { font-size: 0.8rem; color: var(--muted); padding-bottom: 7px; }
[data-fig="card"] .cd-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 4px 0 6px; }
[data-fig="card"] .cd-lab { font-size: 0.82rem; color: var(--ink-2); min-width: 4.4em; }
[data-fig="card"] .cd-chips { display: flex; flex-wrap: wrap; gap: 4px; }
[data-fig="card"] .cd-chip { min-width: 44px; padding: 0 8px; font-variant-numeric: tabular-nums; }
[data-fig="card"] .cd-gen { border-top: 1px solid var(--grid); padding: 7px 0 7px; }
[data-fig="card"] .cd-gen-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
[data-fig="card"] .cd-letter { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; background: var(--code-bg); color: var(--ink-2); font: 600 0.8rem/1 var(--mono); flex: none; }
[data-fig="card"] .cd-name { font-weight: 650; color: var(--ink); }
[data-fig="card"] .cd-what { font-size: 0.8rem; color: var(--ink-2); }
[data-fig="card"] .cd-gen-head .fig-switch { margin-left: auto; }
[data-fig="card"] .cd-gen .cd-chips { margin-top: 6px; }
[data-fig="card"] .cd-foot { display: flex; align-items: center; gap: 10px; border-top: 1px solid var(--grid); padding-top: 8px; }
[data-fig="card"] .cd-note { flex: 1 1 auto; margin: 0; min-height: 2.9em; font-size: 0.84rem; line-height: 1.45; color: var(--ink-2); display: flex; align-items: center; }
[data-fig="card"] .cd-foot .fig-button { flex: none; }
[data-fig="card"] .cd-log { font-size: 0.84rem; color: var(--ink-2); margin: 8px 0 0; line-height: 1.5; min-height: 3em; overflow-wrap: anywhere; }
[data-fig="card"] .cd-log b { color: var(--ink); }
[data-fig="card"] .cd-example { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin: 8px 0 0; }
[data-fig="card"] .cd-example .fig-label { margin: 0; }
[data-fig="card"] .cd-flash { outline: 3px solid var(--third); outline-offset: 2px; }
[data-fig="card"] .cd-h { font-size: 0.74rem; font-weight: 650; letter-spacing: 0.05em; text-transform: uppercase; color: var(--muted); margin: 14px 0 4px; }
[data-fig="card"] .cd-right > .cd-h:first-child { margin-top: 2px; }
[data-fig="card"] .cd-line { font-size: 0.86rem; color: var(--ink-2); margin: 0 0 4px; line-height: 1.5; font-variant-numeric: tabular-nums; }
[data-fig="card"] .cd-line b { color: var(--ink); }
[data-fig="card"] .cd-addr { font-family: var(--mono); font-size: 0.86rem; color: var(--ink); background: var(--code-bg); padding: 2px 6px; border-radius: 4px; }
[data-fig="card"] .cd-open { font-size: 0.82rem; margin-left: 6px; white-space: nowrap; }
[data-fig="card"] .cd-vals { display: flex; flex-wrap: wrap; gap: 4px; margin: 2px 0 2px; }
[data-fig="card"] .cd-val { display: inline-flex; align-items: center; gap: 3px; min-width: 2.7em; padding: 1px 6px; border-radius: 6px; font: 0.8rem/1.6 var(--mono); color: var(--ink); border: 1px solid; }
[data-fig="card"] .cd-val.fwd { background: var(--fwd-soft); border-color: var(--fwd); }
[data-fig="card"] .cd-val.back { background: var(--back-soft); border-color: var(--back); }
[data-fig="card"] .cd-val .g { font-size: 0.66rem; }
[data-fig="card"] .cd-val.fwd .g, [data-fig="card"] .cd-dir.fwd { color: var(--fwd); }
[data-fig="card"] .cd-val.back .g, [data-fig="card"] .cd-dir.back { color: var(--back); }
[data-fig="card"] .cd-eqs { list-style: none; margin: 0; padding: 0; font-size: 0.84rem; display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 3px 10px; line-height: 1.45; }
[data-fig="card"] .cd-eqs li { display: contents; }
[data-fig="card"] .cd-eqs .w { color: var(--ink); font-weight: 650; white-space: nowrap; }
[data-fig="card"] .cd-eqs .e { color: var(--ink); font-variant-numeric: tabular-nums; }
[data-fig="card"] .cd-eqs .n { color: var(--ink-2); }
[data-fig="card"] .cd-var sub { font-size: 0.72em; }
[data-fig="card"] .ok { color: var(--ok); font-weight: 700; }
[data-fig="card"] .no { color: var(--bad); font-weight: 700; }
[data-fig="card"] .cd-turns { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0 0; }
[data-fig="card"] .cd-turn { font: 0.78rem/1.6 var(--mono); padding: 0 5px; border-radius: 5px; color: var(--ink-2); border: 1px solid var(--grid); }
[data-fig="card"] .cd-turn.on { color: var(--surface); background: var(--ink); border-color: var(--ink); }
[data-fig="card"] .cd-walk { display: flex; flex-wrap: wrap; gap: 3px; margin: 8px 0 6px; }
[data-fig="card"] .cd-step { display: grid; justify-items: center; gap: 1px; min-width: 31px; padding: 3px 2px 2px; border-radius: 6px; border: 1px solid var(--grid); font-size: 0.74rem; color: var(--muted); }
[data-fig="card"] .cd-step.read { background: var(--code-bg); color: var(--ink-2); }
[data-fig="card"] .cd-step.now { border-color: var(--ink); }
[data-fig="card"] .cd-step .lt { font-weight: 700; font-size: 0.92rem; color: var(--ink); line-height: 1.2; }
[data-fig="card"] .cd-step:not(.read) .lt, [data-fig="card"] .cd-step:not(.read) .cd-dir { opacity: 0.45; }
[data-fig="card"] .cd-step .tm { font-variant-numeric: tabular-nums; white-space: nowrap; }
[data-fig="card"] .cd-walk-keys { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
[data-fig="card"] .cd-sum { font-size: 0.84rem; color: var(--ink-2); margin: 8px 0 0; line-height: 1.5; font-variant-numeric: tabular-nums; min-height: 4.5em; }
[data-fig="card"] .cd-sum b { color: var(--ink); }
[data-fig="card"] .cd-words .fig-chip { font-weight: 600; padding: 0 9px; }
[data-fig="card"] .cd-hide { display: none; }
[data-fig="card"] .cd-nw { white-space: nowrap; }
`;

const WALK_MS = 650;
/** ui.js's el, with children nested in lists to any depth. */
const el = (tag, attrs = {}, ...kids) => el1(tag, attrs, kids.flat(Infinity));
const APP = 'https://yaroslavvb.github.io/orbiflow/';

const minus = (x) => String(x).replace(/-/g, '−');
const sub = (letter) => el('sub', {}, letter);
const tauOf = (letter) => el('span', { class: 'cd-var' }, 'τ', sub(letter));
const rOf = (letter) => el('span', { class: 'cd-var' }, 'r', sub(letter));

/** c₁x₁ + c₂x₂ + …, a coefficient of 1 left out, a real minus sign; '0' if every coefficient is 0. */
function formOf(coef, sym) {
  const out = [];
  coef.forEach((c, i) => {
    if (!c) return;
    const a = Math.abs(c);
    out.push(out.length ? (c < 0 ? ' − ' : ' + ') : (c < 0 ? '−' : ''));
    if (a !== 1) out.push(String(a));
    out.push(sym(i));
  });
  return out.length ? out : ['0'];
}
/** The same with numbers put in: −4·1 + 4·2 (terms whose coefficient is 0 left out). */
function filledOf(coef, vals) {
  const parts = [];
  coef.forEach((c, i) => {
    if (!c) return;
    const a = Math.abs(c), term = (a === 1 ? '' : a + '·') + vals[i];
    parts.push(parts.length ? (c < 0 ? ' − ' : ' + ') + term : (c < 0 ? '−' : '') + term);
  });
  return parts.join('') || '0';
}
/** The sum worked out: the terms with numbers put in, then their total, which is left out when the terms are it already. */
function workedOf(coef, vals) {
  const f = filledOf(coef, vals), total = minus(coef.reduce((t, c, i) => t + c * vals[i], 0));
  return f === total ? [total] : [f, ' = ', total];
}

function countWhat(gens) {
  const by = new Map();
  for (const g of gens) by.set(g.what, (by.get(g.what) || 0) + 1);
  return [...by].map(([w, n]) => `${n} ${w}${n > 1 ? (w.endsWith('s') ? 'es' : 's') : ''}`).join(', ');
}

export default function mount(node, ctx = {}) {
  if (!document.getElementById('fig-style-card')) document.head.append(el('style', { id: 'fig-style-card' }, STYLE));
  const opts = (ctx && ctx.opts) || {};
  const SURF = new Map(GROUPS.surfaces.map((e) => [e.sig, core.surfaceOf(e)]));
  let S = SURF.get(opts.sig) || SURF.get('*642');
  let a = core.fresh(), whyNot = '', lineTimer = 0, walkTimer = 0, flashTimer = 0, example = 0;
  let word = S.words.length - 1, read = S.words[word].length;
  if (opts.tc) a = core.assignmentOf(opts.tc, S.k);

  // ---- the frame of the figure
  const surfRow = el('div', { class: 'fig-row cd-surfaces' }, el('span', { class: 'fig-label', id: 'cd-surf-lab' }, 'Surface'));
  const surfChips = el('div', { class: 'fig-chips', role: 'group', 'aria-labelledby': 'cd-surf-lab' });
  surfRow.append(surfChips);
  for (const T of SURF.values()) {
    surfChips.append(el('button', {
      type: 'button', class: 'fig-chip', 'data-sig': T.sig, 'aria-pressed': String(T === S),
      title: `${T.label}: ${countWhat(T.gens)}; ${T.turnings.length} way${T.turnings.length > 1 ? 's' : ''} of turning time`,
    }, T.label));
  }
  const cardBox = el('div', { class: 'cd-card', role: 'group' });
  const log = el('p', { class: 'cd-log', 'aria-live': 'polite' });
  const exNext = el('button', { type: 'button', class: 'fig-button' });
  const exAgain = el('button', { type: 'button', class: 'fig-button', title: 'Put nothing on and start the presses again' }, 'Start again');
  const exRow = el('div', { class: 'cd-example' }, exNext, exAgain);
  const right = el('div', { class: 'cd-right' });
  node.append(surfRow, el('div', { class: 'cd-body' }, el('div', { class: 'cd-left' }, cardBox, exRow, log), right));

  // ---- the card
  const keyOf = (act) => (act.kind === 'time' ? `time:${act.gen}:${act.val}` : act.kind === 'dir' ? `dir:${act.gen}` : act.kind === 'm' ? `m:${act.val}` : 'none');
  function renderCard() {
    const v = core.viewOf(S, a, whyNot);
    const had = document.activeElement && cardBox.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    cardBox.setAttribute('aria-label', `The Time tab of the card, on ${S.label}`);
    const chip = (act, text, { pressed = false, gray = false, lone = false, title = '', label = null } = {}) => el('button', {
      type: 'button', class: 'fig-chip cd-chip', 'data-key': keyOf(act), 'data-act': act.kind, 'data-gen': act.gen ?? null, 'data-val': act.val ?? null,
      'aria-pressed': String(pressed), 'aria-disabled': gray || lone ? 'true' : null, 'data-gray': gray ? '1' : null, 'data-lone': lone ? '1' : null,
      title, 'aria-label': label,
    }, text);
    const head = el('div', { class: 'cd-head' },
      el('span', { class: 'cd-tab' }, 'Time', v.plainTime ? null : el('i', { class: 'cd-on', title: 'Something is on', 'aria-label': '(something is on)' })),
      el('span', { class: 'cd-where' }, S.label));
    const periods = el('div', { class: 'cd-row' }, el('span', { class: 'cd-lab', id: 'cd-m-lab' }, 'Period ÷'),
      el('span', { class: 'cd-chips', role: 'group', 'aria-labelledby': 'cd-m-lab' },
        v.periods.map((p) => chip({ kind: 'm', val: p.x }, p.text, { pressed: p.checked, gray: p.gray, title: p.title }))));
    const gens = v.gens.map((g) => el('div', { class: 'cd-gen' },
      el('div', { class: 'cd-gen-head' },
        el('span', { class: 'cd-letter', title: `In the relations: ${g.letter}` }, g.letter),
        el('span', { class: 'cd-name' }, g.name),
        el('span', { class: 'cd-what' }, g.what),
        el('button', {
          type: 'button', role: 'switch', class: 'fig-switch', 'data-key': `dir:${g.i}`, 'data-act': 'dir', 'data-gen': g.i,
          'aria-checked': String(g.sw.checked), 'aria-label': g.sw.aria, title: g.sw.title,
          'aria-disabled': g.sw.gray ? 'true' : null, 'data-gray': g.sw.gray ? '1' : null,
        }, el('span', { class: 'fig-switch-knob', 'aria-hidden': 'true' }), el('span', { class: 'fig-switch-text' }, g.back ? 'backwards' : 'forwards'))),
      el('div', { class: 'cd-chips', role: 'group', 'aria-label': `The offset in time of ${g.name}` },
        g.offsets.map((o) => chip({ kind: 'time', gen: g.i, val: o.v }, o.text, { pressed: o.checked, lone: g.lone, title: o.title, label: o.title })))));
    const foot = el('div', { class: 'cd-foot' },
      el('p', { class: 'cd-note' }, v.note),
      el('button', { type: 'button', class: 'fig-button', 'data-key': 'none', 'data-act': 'none', title: 'No offsets in time, no reversal', 'aria-disabled': v.clearOff ? 'true' : null }, 'Clear'));
    cardBox.replaceChildren(head, periods, ...gens, foot);
    if (had) { const b = cardBox.querySelector(`[data-key="${had}"]`); if (b) b.focus({ preventScroll: true }); }
  }

  // ---- beside it: the address, the copies, the equations, a relation walked
  function renderRight() {
    const v = core.viewOf(S, a, whyNot), m = v.m, k = S.k, L = (i) => S.letters[i];
    const tc = core.addressOf(a), cp = core.copiesOf(a), eqs = core.equationsOf(S, a);
    const tau = v.gens.map((g) => g.cur), rev = v.rev;
    const kids = [];
    // the address
    const href = `${APP}#k=${S.sig}&print=clocks${tc ? '&tc=' + tc : ''}`;
    kids.push(el('p', { class: 'cd-h' }, 'The address'),
      el('p', { class: 'cd-line' }, tc ? el('code', { class: 'cd-addr' }, 'tc=' + tc) : 'Nothing is on: the address has no tc= part.',
        el('a', { class: 'cd-open', href, target: '_blank', rel: 'noopener' }, 'Open in Orbiflow ↗')));
    // the copies
    kids.push(el('p', { class: 'cd-h' }, 'The copies the app plans'),
      el('p', { class: 'cd-line' }, cp.plain ? 'One kind of copy: every copy keeps time, with no offset.'
        : [el('b', {}, String(cp.N)), ` kinds of copy, `, el('b', {}, String(cp.back)), ` of them run${cp.back === 1 ? 's' : ''} backwards:`]),
      cp.plain ? null : el('div', { class: 'cd-vals' }, cp.vals.map((x) => el('span', {
        class: 'cd-val ' + (x.r ? 'back' : 'fwd'),
        title: x.r ? `t ↦ −t + ${core.fracText(x.t, a.m)} of the period: runs backwards` : `t ↦ t + ${core.fracText(x.t, a.m)} of the period: keeps time`,
      }, el('span', { class: 'g', 'aria-hidden': 'true' }, x.r ? '◀' : '▶'), core.valueText(x)))));
    // the turnings: each relation must turn time an even number of times
    const turnRows = el('ul', { class: 'cd-eqs' }, eqs.map((e, wi) => {
      const p = S.plain[wi], even = p.every((x) => x % 2 === 0), sum = p.reduce((s, x, i) => s + x * rev[i], 0);
      return el('li', {}, el('span', { class: 'w' }, e.text), el('span', { class: 'e' }, ...formOf(p, (i) => rOf(L(i))),
        even ? el('span', { class: 'n' }, ' ≡ 0 always') : [' = ', ...workedOf(p, rev),
          mod(sum, 2) ? [' ≢ 0 ', el('span', { class: 'no' }, '✗')] : [' ≡ 0 ', el('span', { class: 'ok' }, '✓')]]));
    }));
    kids.push(el('p', { class: 'cd-h' }, 'Which generators may turn time (mod 2)'), turnRows,
      el('p', { class: 'cd-line' }, 'r = 1 turns time round. ', el('b', {}, String(S.turnings.length)), ` of the ${2 ** k} turnings fit, written `, ...S.letters.map((x) => rOf(x)), ':'),
      el('div', { class: 'cd-turns' }, S.turnings.map((t) => el('span', { class: 'cd-turn' + (t === v.pat ? ' on' : ''), title: t === v.pat ? 'the turning on now' : null }, t))));
    // the offsets: each relation's twisted sum must be a whole number of periods
    let fits = 0;
    const box = Array.from({ length: k }, () => 0);
    for (let ix = 0; ix < m ** k; ix++) { let x = ix; for (let i = 0; i < k; i++) { box[i] = x % m; x = Math.floor(x / m); } if (offsetsFit(v.trows, box, m)) fits++; }
    const offRows = el('ul', { class: 'cd-eqs' }, eqs.map((e) => {
      const c = e.parts.c, sum = c.reduce((s, x, i) => s + x * tau[i], 0);
      return el('li', {}, el('span', { class: 'w' }, e.text), el('span', { class: 'e' }, ...formOf(c, (i) => tauOf(L(i))),
        e.parts.free ? el('span', { class: 'n' }, ' ≡ 0 always')
          : [' = ', ...workedOf(c, tau), mod(sum, m) ? [` ≢ 0 `, el('span', { class: 'no' }, '✗')] : [` ≡ 0 `, el('span', { class: 'ok' }, '✓')]]));
    }));
    // the rows the app itself keeps for this turning (tcRows, in groups.json): another basis of the same fits, which
    // groups.mjs checks for every turning, every count of parts and every choice of τ (its check 2)
    const appRows = v.turned ? (S.entry.rows.find((x) => x.turning === v.pat) || {}).rows : S.entry.plainRows;
    const rowText = (r) => '[' + r.map(minus).join(', ') + ']';
    kids.push(el('p', { class: 'cd-h' }, `Which offsets fit, in ${core.partWord(m)} (mod ${m})${v.turned ? ', under this turning' : ''}`), offRows,
      el('p', { class: 'cd-line' }, el('span', { class: 'cd-var' }, 'τ'), ` counts parts of the period. ${fits} of the ${m ** k} choices of `,
        ...S.letters.flatMap((x, i) => [i ? (i === k - 1 ? ' and ' : ', ') : '', tauOf(x)]), ' fit.'),
      !appRows ? null : el('p', { class: 'cd-line' }, appRows.length
        ? ['In the app, ', el('code', {}, 'tcRows'), ` gives ${appRows.length === 1 ? 'the one row' : 'the rows'} `, el('b', {}, appRows.map(rowText).join(', ')), ': another way of writing the same fits.']
        : ['In the app, ', el('code', {}, 'tcRows'), ' gives no rows here: every choice fits.']));
    // a relation walked letter by letter
    const w = S.words[word], tr = core.traceOf(w, rev, tau, m), n = Math.min(read, w.length);
    const words = el('div', { class: 'fig-chips cd-words', role: 'group', 'aria-label': 'The relation to walk' },
      S.words.map((x, i) => el('button', { type: 'button', class: 'fig-chip', 'data-word': i, 'aria-pressed': String(i === word), title: `Walk ${eqs[i].text}` }, eqs[i].text)));
    const cells = el('div', { class: 'cd-walk' }, tr.steps.map((st, i) => {
      const lt = L(st.g) + (st.e < 0 ? '⁻¹' : ''), back = st.before < 0;
      return el('div', {
        class: 'cd-step' + (i < n ? ' read' : '') + (i === n - 1 ? ' now' : ''),
        title: `${lt}: time runs ${back ? 'backwards' : 'forwards'} before it, so it adds ${st.term > 0 ? '+' : '−'}τ${L(st.g)}`,
      }, el('span', { class: 'cd-dir ' + (back ? 'back' : 'fwd'), 'aria-hidden': 'true' }, back ? '◀' : '▶'), el('span', { class: 'lt' }, lt),
      el('span', { class: 'tm' }, st.term > 0 ? '+' : '−', tauOf(L(st.g))));
    }));
    const keys = el('div', { class: 'cd-walk-keys' },
      el('button', { type: 'button', class: 'fig-button', 'data-walk': 'back', title: n ? 'One letter back' : 'From the start, back to the whole walk' }, '◀ Back'),
      el('button', { type: 'button', class: 'fig-button', 'data-walk': 'step', title: n < w.length ? 'One letter on' : 'The walk is whole: from the start again' }, 'Step ▶'),
      el('button', { type: 'button', class: 'fig-button', 'data-walk': 'play', title: walkTimer ? 'Stop the walk' : 'Walk the whole relation, a letter at a time' }, walkTimer ? 'Pause' : 'Play'));
    const c = n ? tr.steps[n - 1].c : new Array(k).fill(0), sign = n ? tr.steps[n - 1].after : 1, sum = c.reduce((s, x, i) => s + x * tau[i], 0);
    const cText = '(' + c.map(minus).join(', ') + ')';
    const val = n ? { t: tr.steps[n - 1].t, r: tr.steps[n - 1].r } : { t: 0, r: false };
    const dir = (s) => el('span', { class: 'cd-dir ' + (s < 0 ? 'back' : 'fwd') }, s < 0 ? '◀ backwards' : '▶ forwards');
    let summary;
    if (!n) summary = [`Before the first letter time runs `, dir(1), `, and c = ${cText}.`];
    else if (n < w.length) {
      summary = [`After ${n} of ${w.length} letters: c = `, el('b', {}, cText), ', so the copy reached so far is offset by c · τ = ', ...workedOf(c, tau),
        ` ≡ ${mod(sum, m)} (mod ${m}), and time now runs `, dir(sign), `. That copy's value is `, el('b', {}, core.valueText(val)), '.'];
    } else {
      const home = mod(sum, m) === 0 && sign > 0;
      summary = [`The whole of ${core.wordText(w)}: c = `, el('b', {}, cText), `, its row in ${core.partWord(m)}. c · τ = `, ...workedOf(c, tau), ` ≡ ${mod(sum, m)} (mod ${m}), and time runs `, dir(sign),
        home ? [': the walk comes back to the copy it began at ', el('span', { class: 'ok' }, '✓')] : [': the walk does not come back ', el('span', { class: 'no' }, '✗')]];
    }
    kids.push(el('p', { class: 'cd-h' }, 'Walk a relation, letter by letter'), words, cells, keys, el('p', { class: 'cd-sum' }, ...summary));
    // the panel is drawn anew at every step of a walk (and at every press): the key that had the focus gets it back,
    // as renderCard does for the card's own keys, or a keyboard reader who pressed Play could never press Pause
    const f = right.contains(document.activeElement) ? document.activeElement : null;
    const keep = !f ? null : f.dataset.walk ? `[data-walk="${f.dataset.walk}"]` : f.dataset.word != null ? `[data-word="${f.dataset.word}"]`
      : f.classList.contains('cd-open') ? '.cd-open' : null;
    right.replaceChildren(...kids.flat(Infinity).filter((x) => x != null && x !== false));
    if (keep) right.querySelector(keep)?.focus({ preventScroll: true });
  }

  function renderExample() {
    const list = core.EXAMPLES[S.sig] || [];
    exRow.classList.toggle('cd-hide', !list.length);
    exAgain.classList.toggle('cd-hide', !example || example >= list.length);
    if (!list.length) return;
    if (example >= list.length) {
      exNext.textContent = 'The worked presses again';
      exNext.title = 'Put nothing on, then press the first key again';
      return;
    }
    const act = list[example], v = example ? core.viewOf(S, a, whyNot) : core.viewOf(S, core.fresh());
    exNext.textContent = `Worked press ${example + 1} of ${list.length}: ${nameOf(act, v)}`;
    exNext.title = example ? 'Press the next key for me' : 'Put nothing on, then press the first key for me';
  }

  const render = () => { renderCard(); renderRight(); renderExample(); };
  /** What the log line under the card says now (parts nested to any depth). */
  const say = (...parts) => log.replaceChildren(...parts.flat(Infinity).filter((x) => x != null && x !== false && x !== ''));
  const nameOf = (act, v) => (act.kind === 'dir' ? `the switch of ${S.names[act.gen]}` : act.kind === 'time' ? `${core.fracText(act.val, v.m)} on ${S.names[act.gen]}` : act.kind === 'm' ? `Period ÷ ${act.val}` : 'Clear');

  function setLine(text) {
    whyNot = text;
    clearTimeout(lineTimer);
    lineTimer = text ? setTimeout(() => { whyNot = ''; lineTimer = 0; renderCard(); }, core.WHY_MS) : 0;
  }

  /** A press on the card, as the app takes it; `fromExample`: the worked presses pressed it. */
  function press(act, fromExample = false) {
    if (!fromExample) example = 0;
    const v = core.viewOf(S, a, whyNot), what = nameOf(act, v);
    const r = core.press(S, a, act, whyNot);
    if (r.said === null) {
      // (a key the app's card has off: a browser gives it no press. Here it says why.)
      const g = act.kind === 'time' ? v.gens[act.gen] : null;
      say(act.kind === 'none' ? `Nothing is on, so Clear has nothing to do: the app's card has it off.`
        : g ? `Only 0 fits for ${g.name} in ${core.partWord(v.m)} here: the app's card has its offsets off.` : `${what}: nothing to do.`);
      render();
      return;
    }
    const was = JSON.stringify(a);
    a = r.a;
    setLine(r.said);
    const tc = core.addressOf(a), changed = JSON.stringify(a) !== was;
    const now = !changed ? 'nothing changes'
      : [act.kind === 'm' ? `the card counts in ${core.partWord(a.m)}, and ` : '', tc ? ['the address is now ', el('code', { class: 'cd-addr' }, 'tc=' + tc)] : 'nothing is on'];
    say(el('b', {}, what[0].toUpperCase() + what.slice(1)), r.gray ? ' is grey' : '', ': ', now,
      r.said ? `. The card's line: “${r.said}.”` : '. The card says nothing.');
    render();
    return true;
  }

  function flash(act) {
    clearTimeout(flashTimer);
    const b = cardBox.querySelector(`[data-key="${keyOf(act)}"]`);
    if (!b) return;
    b.classList.add('cd-flash');
    flashTimer = setTimeout(() => { const x = cardBox.querySelector('.cd-flash'); if (x) x.classList.remove('cd-flash'); }, 900);
  }

  function setSurface(sig) {
    const T = SURF.get(sig);
    if (!T) return;
    stopWalk();
    S = T; a = core.fresh(); setLine(''); example = 0;
    word = S.words.length - 1; read = S.words[word].length;
    for (const b of surfChips.querySelectorAll('[data-sig]')) b.setAttribute('aria-pressed', String(b.dataset.sig === sig));
    say(`${S.label}: nothing is on. Its generators: `, ...S.names.flatMap((x, i) => [i ? ', ' : '', el('span', { class: 'cd-nw' }, el('b', {}, S.letters[i]), ' = ', x)]), '.');
    render();
  }

  // ---- the walk
  function stopWalk() { if (walkTimer) { clearInterval(walkTimer); walkTimer = 0; } }
  function walkKey(kind) {
    const L = S.words[word].length;
    if (kind === 'back') { stopWalk(); read = read > 0 ? read - 1 : L; }
    else if (kind === 'step') { stopWalk(); read = read < L ? read + 1 : 0; }
    else if (kind === 'play') {
      if (walkTimer) stopWalk();
      else {
        if (read >= L) read = 0;
        walkTimer = setInterval(() => { read = Math.min(L, read + 1); if (read >= L) stopWalk(); renderRight(); }, WALK_MS);
      }
    }
    renderRight();
  }

  // ---- the hand
  surfChips.addEventListener('click', (ev) => { const b = ev.target.closest('[data-sig]'); if (b) setSurface(b.dataset.sig); });
  cardBox.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act]');
    if (!b || !cardBox.contains(b)) return;
    const kind = b.dataset.act, gen = Number(b.dataset.gen), val = Number(b.dataset.val);
    press(kind === 'dir' ? { kind, gen } : kind === 'time' ? { kind, gen, val } : kind === 'm' ? { kind, val } : { kind: 'none' });
  });
  right.addEventListener('click', (ev) => {
    const w = ev.target.closest('[data-word]');
    if (w) { stopWalk(); word = Number(w.dataset.word); read = S.words[word].length; renderRight(); right.querySelector(`[data-word="${word}"]`)?.focus({ preventScroll: true }); return; }
    const k = ev.target.closest('[data-walk]');
    if (!k) return;
    if (k.getAttribute('aria-disabled') === 'true') return;
    walkKey(k.dataset.walk);
    right.querySelector(`[data-walk="${k.dataset.walk}"]`)?.focus({ preventScroll: true });
  });
  exNext.addEventListener('click', () => {
    const list = core.EXAMPLES[S.sig] || [];
    if (!list.length) return;
    if (example >= list.length) example = 0;
    if (!example) { a = core.fresh(); setLine(''); }
    const act = list[example];
    example++;
    press(act, true);
    flash(act);
    exNext.focus({ preventScroll: true });
  });
  exAgain.addEventListener('click', () => {
    example = 0; a = core.fresh(); setLine('');
    say(`${S.label}: nothing is on.`);
    render();
  });

  setSurface(S.sig);
  if (opts.tc) { a = core.assignmentOf(opts.tc, S.k); render(); }
  return {
    start() {},
    stop() { stopWalk(); clearTimeout(flashTimer); if (lineTimer) { setLine(''); renderCard(); } renderRight(); },
    still() { if (walkTimer) { stopWalk(); renderRight(); } },
    theme() {},
  };
}
