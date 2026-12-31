// page-words.js — what the page says in words: the line under the field, the step beside the features' keys, and whether
// the Cut key and the scissors have anything to do.
//
//   say(), say(text, tone)   the page's own line for the surface that is up, or one of the caller's, in its place
//   sayAnew()                the page's own line again, after one of a caller's
//   forgetSaid()             another surface is up: every line is written again
//   cutName(id)              a cut as a sentence names it

import { cutsOf, piecesOf, sigOf, sigText } from './model.js';
import { describe, edgedByMirror } from './describe.js';
import { escHtml, kindOfCut } from './cut-card.js';
import { isFixedCut } from './page-ask.js';
import { nameOfPrint } from './page-print-menu.js';

/** The sentences of a line, each with its full stop. */
const sentencesOf = (line) => line.replace(/\. (?=[A-Z])/g, '.\n').split('\n');
/** What the scissors say on a surface that has nothing to cut and nothing to adjust (they are gray there). */
const RIGID_SAYS = 'No adjustable parameters';

/** Is it a surface that a hand can cut into pairs of pants? The others are rigid, or their cards are all they have. */
const canCarve = (m) => (m.kind === 'H' && !m.st.mirrorDouble && !m.st.elementary) || (m.kind === 'E' && !m.euclid);

/** So many of a thing in words: '', 'a handle', '3 handles'. */
const count = (n, one, a = 'a') => (n > 1 ? `${n} ${one}s` : n === 1 ? `${a} ${one}` : '');

/** What a drag does on a sphere, in its view. */
const SPHERE_DRAGS = {
  globe: 'drag the globe to rotate',
  peirce: 'drag to pan infinitely',
  lee: 'drag to pan infinitely',
  mercator: 'drag to pan infinitely',
  stereo: 'drag to turn stereographically',
  projdisc: 'drag the projective disc to rotate',
  lambert: 'drag the equal-area disc to rotate',
};

/** A surface with nothing to cut: its name, and how it comes apart where a line has the room for that. */
function rigidLine(m) {
  const d = describe(sigOf(m)), name = String(d.name || '').trim().replace(/\.+$/, ''), parting = String(d.parting || '').trim();
  const whole = parting ? `${name}. ${parting}` : `${name}.`;
  return `<b>${escHtml(sigText(m).replace(/\*/g, '∗'))}</b> — ${escHtml(whole.length > 155 ? `${name}.` : whole)}`;
}
/** A surface that a hand cuts: what it is made of, and how far the cutting has come. features: how many it has. */
function carvedLine(m, features, made, total) {
  const st = m.st, H = st.H || 0, B = st.B || 0, X = st.X || 0, F = st.F || 0;
  const cusps = st.orders.filter((p) => p === Infinity).length;
  const points = [count(st.orders.length - cusps, 'cone point'), count(cusps, 'cusp')].filter(Boolean).join(' and ');
  if (total === 0) {
    return H || B || X ? 'Three features make a single pair of pants: there is nothing to cut. The numbers on the cards belong to the features themselves.'
      : cusps ? `A sphere with ${points}: three features make a single pair of pants. It is rigid, and there is nothing to cut.`
        : 'Three cone points make a single pair of pants: it is rigid, and there is nothing to cut.';
  }
  if (made === total) return '';
  const list = [count(H, 'handle'), points, count(F, 'open funnel', 'an'), count(B - F, 'mirror'), count(X, 'crosscap')].filter(Boolean).join(', ');
  const what = H || B || X ? `${list[0].toUpperCase() + list.slice(1)}: ${features} features${H ? ', each handle open at its waist' : ''}` : `A sphere with ${points}`;
  return what + (made ? ` — ${made} of ${total} cuts made` : '');
}

export function createPageWords({ page, ask, parts, dom: { $, iosGuest, cutBtnEl: cutBtn, decBtn } }) {
  const print = page.print;
  const { cutNo, activeSphereChart, label, fluidy } = ask;

  const sub3El = $('sub3'), statusEl = $('status'), cutBtn2 = $('cut2');
  // (what stands in the page's own lines now, so that a line is written only when it changes)
  let sub3Html = null, status = null, statusHtml = null, statusTone = '', statusAuto = '', cutBtnFlash = false;
  let decTitle = null, decWhy = null;

  function cutName(id) {
    const c = cutsOf(page.view.m).find((q) => q.id === id);
    return c ? `${kindOfCut(c).named} ${cutNo(id)}` : 'that cut';
  }

  let cutLeftFor = null, cutLeftIs = false;
  function cutLeft() {
    if (!page.view.m || !canCarve(page.view.m)) return false;
    const key = sigText(page.view.m) + '|' + cutsOf(page.view.m).map((c) => c.id).join(',');
    if (key !== cutLeftFor) { cutLeftFor = key; cutLeftIs = piecesOf(page.view.m).some((p) => (p.ends || []).length >= 4); }
    return cutLeftIs;
  }

  /** The Cut keys: lit where a cut goes round the two features that are chosen; gray for good where none is left. */
  function syncCutKeys() {
    const ready = !!(page.choice.sel.length === 2 && page.choice.pv && page.choice.pv.ok);
    if (ready && cutBtn.disabled) {
      if (!iosGuest) { cutBtn.classList.remove('flash'); void cutBtn.offsetWidth; cutBtn.classList.add('flash'); cutBtnFlash = true; }
    } else if (!ready && cutBtnFlash) { cutBtn.classList.remove('flash'); cutBtnFlash = false; }
    if (cutBtn.disabled !== !ready) cutBtn.disabled = !ready;
    const none = !ready && !cutLeft();
    if (cutBtn.dataset.none !== (none ? '1' : '0')) { cutBtn.dataset.none = none ? '1' : '0'; cutBtn.title = none ? 'Nothing is left to cut on this surface' : ''; }
    // (the second Cut key, beside the features of the cut row, says what the first says: page-bar-keys.js, onCut)
    if (cutBtn2.disabled !== cutBtn.disabled) cutBtn2.disabled = cutBtn.disabled;
    if (cutBtn2.dataset.none !== cutBtn.dataset.none) { cutBtn2.dataset.none = cutBtn.dataset.none; cutBtn2.title = cutBtn.title; }
  }

  // (a surface with nothing to cut and no cut to adjust has no number of its own: the scissors are gray, and a press
  //  says so. His note of Thu 10 Dec 2026, 17:28: "if an orbifold has no adjustable parameter, the cut button should
  //  look grayed out. And when I click it, maybe it'll give a message, something like no adjustable parameters")
  function syncScissors() {
    const rigid = !cutLeft() && cutsOf(page.view.m).length === 0;
    const why = !rigid ? '' : page.view.m.kind === 'B' ? 'this surface has no geometry' : 'this surface has one shape only';
    if (decWhy !== why) {
      decWhy = why;
      decBtn.dataset.none = rigid ? '1' : '0';
      if (!decTitle) decTitle = { title: decBtn.title, label: decBtn.getAttribute('aria-label') || '' };
      decBtn.title = rigid ? `${RIGID_SAYS}: ${why}` : decTitle.title;
      decBtn.setAttribute('aria-label', rigid ? `${decTitle.label}: ${RIGID_SAYS.toLowerCase()}, ${why}` : decTitle.label);
    }
    parts.layout.syncDecOff();
  }

  /** The line beside the features' keys. made, total: the cuts made on the surface, and those that take all of it apart. */
  function stepLine(made, total) {
    const m = page.view.m, sel = page.choice.sel, pv = page.choice.pv;
    if (m.kind === 'B') return 'Bad orbifold: no constant-curvature tiling';
    if (m.kind === 'S') return `Spherical orbifold: rigid (${SPHERE_DRAGS[activeSphereChart()] || SPHERE_DRAGS.globe})`;
    if (m.kind === 'E' && m.euclid) return m.st.rosette ? 'Rosette: rigid' : m.st.frieze ? 'Frieze strip: rigid' : cutsOf(m).length ? 'Flat orbifold: adjust its shape on the card' : 'Flat orbifold: rigid';
    if (!canCarve(m)) return cutsOf(m).length ? 'Adjust the shape on the cards' : `Rigid ${edgedByMirror(m.st.orders.length)}: nothing to cut`;
    // (what to tap is said here and nowhere else: beside the features' own buttons, in both panes, and it goes on to the
    //  next step. A line on the figure, the status line's tail, the empty place of the cards and the scissors' own name
    //  said it as well)
    if (sel.length === 0) return made >= total ? (total ? '' : 'One pair of pants: nothing to cut') : 'Tap two features';
    if (sel.length === 1) return `<b>${label(sel[0])}</b> · ${made >= total ? 'nothing is left to cut' : 'tap another'}`;
    return `<b>${label(sel[0])}</b> + <b>${label(sel[1])}</b> · ${!pv ? '' : pv.ok ? `the cut round them is ${pv.len.toFixed(2)} long` : pv.why}`;
  }

  /** What of the print in front this surface does not have, after the page's own line; '' where nothing is missing. */
  function printNote() {
    const flow = fluidy() && !parts.fluid.hasDomain() ? ` <i>(${nameOfPrint(print.kind)} print is not available on this surface — showing chainmail.)</i>` : '';
    const weave = print.kind === 'kagome' ? parts.scene.getKagomeState() : null;
    if (!weave || weave.ok) return flow;
    return flow + (weave.reason === 'overlaps' || weave.reason === 'euclidean' ? ' <i>(The weave’s bands crowd one another here.)</i>' : weave.reason === 'no-crossings' ? ' <i>(No two of this weave’s bands cross here.)</i>' : ' <i>(This weave has no band on this surface.)</i>');
  }
  /** The page's own line for the surface that is up. */
  function ownLine(made, total) {
    const m = page.view.m;
    // (a bad orbifold's name and no more. Until Sun 13 Dec 2026 a paragraph stood under the field here while the
    //  scissors were off, as for no other surface: the name, why it has no geometry, and keys for the sound surfaces
    //  near it. His note of 08:45 that day, at `2`: "there is an extra, menu that pops up below which says, 'Try a valid
    //  neighbor.' ... this is unnecessary information. I, I don't need that completion. Keep it minimal." The
    //  surfaces near it are in its (i) card, about.js.)
    if (m.kind === 'B') return `<b>${escHtml((m.st.spec || {}).title || 'Bad orbifold')}.</b>`;
    return canCarve(m) ? carvedLine(m, page.view.feats.length, made, total) : rigidLine(m);
  }

  /** line: its sentences;  note: what comes after them, whatever else has no room */
  function putStatus(line, note = '') {
    if (status && status.line === line && status.note === note) return;
    status = { line, note };
    fitLine();
  }
  /**
   * The line has as many of its sentences as there is room for, and all of each. The phone's compact page has two lines for it (page.css, html.toy .status), and on every second surface it broke off there in the middle of a sentence, until
   * Wed 30 Dec 2026. How the surface comes apart, which has no room there, is in its (i) card (about-html.js, cutOn). Two others go: that three features are rigid, which the sentence before
   * it says already, and whose the cards' numbers are.
   */
  function fitLine() {
    if (!status) return;
    const said = sentencesOf(status.line), put = () => { const html = said.join(' ') + status.note; if (statusHtml !== html) statusEl.innerHTML = statusHtml = html; };
    for (put(); said.length > 1 && statusEl.scrollHeight > statusEl.clientHeight + 1; put()) said.pop();
  }
  // (that page comes and goes with the scissors, and is as wide as the window)
  if (typeof ResizeObserver === 'function') new ResizeObserver(fitLine).observe(statusEl);
  const putTone = (tone) => { if (statusTone !== tone) { statusTone = tone; statusEl.dataset.tone = tone; } };
  function say(text = null, tone = '') {
    const total = canCarve(page.view.m) ? Math.max(0, page.view.feats.length - 3) : 0;
    const made = cutsOf(page.view.m).filter((c) => !isFixedCut(c)).length;
    syncCutKeys(); syncScissors();
    const step = stepLine(made, total);
    if (sub3Html !== step) { sub3Html = step; sub3El.innerHTML = step; }
    if (text !== null) { putStatus(text); putTone(tone); }
    else if (!status?.line || statusAuto === '1' || statusEl.dataset.auto === '1') { putTone(''); putStatus(ownLine(made, total), page.view.m.kind === 'B' ? '' : printNote()); }
    const auto = text === null ? '1' : '0';
    if (statusAuto !== auto) { statusAuto = auto; statusEl.dataset.auto = auto; }
    syncFar();
  }
  /** Another surface is up: every line is written again. */
  function forgetSaid() { sub3Html = null; status = null; statusHtml = null; statusTone = ''; statusAuto = ''; cutBtnFlash = false; }
  /** What the page says by itself, said anew: a line about one cut (showCut) goes with it. */
  function sayAnew() { if (statusAuto === '0') say(''); say(); }
  /**
   * The target on the card of the cut whose sliders show nothing here (page.hand.farCut) is lit while that is so, and flashes
   * when it begins: the eye is led to the key that brings the cut to the middle. It is the page's whole word on it: he
   * read the still picture as a fault (Mon 30 Nov 2026, "moving the 2 controls doesn't seem to do anything"), and
   * took the sentence away that then said where the cut is (Fri 11 Dec 2026, 22:00).
   */
  function syncFar() {
    const want = page.hand.farCut === null ? '' : String(page.hand.farCut), lit = document.querySelector('#cards .card .show[data-far="1"]');
    if (want === (lit ? lit.closest('.card').dataset.cut : '')) return;
    if (lit) { delete lit.dataset.far; lit.classList.remove('flash'); }
    const card = want ? [...document.querySelectorAll('#cards .card')].find((c) => c.dataset.cut === want) : null;
    const key = card && card.querySelector('.show');
    if (key) { key.dataset.far = '1'; key.classList.remove('flash'); void key.offsetWidth; key.classList.add('flash'); }
  }

  return { cutName, say, forgetSaid, sayAnew };
}
