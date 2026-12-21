// page-words.js — what the page says in words: the line under the field, the step beside the features' keys, and whether
// the Cut key and the scissors have anything to do.
//
//   say(), say(text, tone)   the page's own line for the surface that is up, or one of the caller's, in its place
//   sayAnew()                the page's own line again, after one of a caller's
//   forgetSaid()             another surface is up: every line is written again
//   syncFar()                the target on the card of a cut whose sliders show nothing here is lit
//   cutName(id)              a cut as a sentence names it

import { cutsOf, piecesOf, sigOf, sigText } from './model.js';
import { describe } from './describe.js';
import { escHtml } from './page-cards.js';
import { isFixedCut } from './page-ask.js';

export function createPageWords({ page, ask, els, $, IS_IOS_WK_THIRD_PARTY, fluid, syncDecOff, getSceneCtrl }) {
  const print = page.print;
  const { cutNo, activeSphereChart, label, fluidy } = ask;
  const { cutBtnEl, decBtn } = els;

  const sub3El = $('sub3'), statusEl = $('status'), cutBtn2El = $('cut2');
  // (what stands in the page's own lines now, so that a line is written only when it changes)
  let sub3Html = null, statusHtml = null, statusTone = '', statusAuto = '', cutBtnFlash = false;
  /** What the scissors say on a surface that has nothing to cut and nothing to adjust (say() grays them there). */
  const RIGID_SAYS = 'No adjustable parameters';
  let decTitle = null;

  function cutName(id) {
    const c = cutsOf(page.view.m).find((q) => q.id === id), n = cutNo(id);
    return !c ? 'that cut' : c.o !== undefined ? `the handle's waist ${n}` : c.halfFunnel !== undefined ? `the half-funnel ${n}` : c.open ? `the funnel's cuff ${n}` : c.mir !== undefined ? `the mirror ${n}` : c.cross !== undefined ? `the crosscap ${n}` : c.arc !== undefined ? `the arc ${n}` : c.crown !== undefined || c.twoCrown ? `the crown's neck ${n}` : `cut ${n}`;
  }

  let cutLeftFor = null, cutLeftIs = false;
  function cutLeft() {
    if (!page.view.m || !((page.view.m.kind === 'H' && !page.view.m.st.mirrorDouble && !page.view.m.st.elementary) || (page.view.m.kind === 'E' && !page.view.m.euclid))) return false;
    const key = sigText(page.view.m) + '|' + cutsOf(page.view.m).map((c) => c.id).join(',');
    if (key !== cutLeftFor) { cutLeftFor = key; cutLeftIs = piecesOf(page.view.m).some((p) => (p.ends || []).length >= 4); }
    return cutLeftIs;
  }
  function say(text = null, tone = '') {
    const sub = sub3El, cutBtn = cutBtnEl;
    const canCarve = (page.view.m.kind === 'H' && !page.view.m.st.mirrorDouble && !page.view.m.st.elementary) || (page.view.m.kind === 'E' && !page.view.m.euclid);
    const total = canCarve ? Math.max(0, page.view.feats.length - 3) : 0;
    const made = cutsOf(page.view.m).filter((c) => !isFixedCut(c)).length;
    const H = page.view.m.st.H || 0, B = page.view.m.st.B || 0, X = page.view.m.st.X || 0;
    const ready = !!(page.choice.sel.length === 2 && page.choice.pv && page.choice.pv.ok);
    if (ready && cutBtn.disabled) {
      if (!IS_IOS_WK_THIRD_PARTY) { cutBtn.classList.remove('flash'); void cutBtn.offsetWidth; cutBtn.classList.add('flash'); cutBtnFlash = true; }
    } else if (!ready && cutBtnFlash) { cutBtn.classList.remove('flash'); cutBtnFlash = false; }
    if (cutBtn.disabled !== !ready) cutBtn.disabled = !ready;
    const none = !ready && !cutLeft();
    if (cutBtn.dataset.none !== (none ? '1' : '0')) { cutBtn.dataset.none = none ? '1' : '0'; cutBtn.title = none ? 'Nothing is left to cut on this surface' : ''; }
    // (the second Cut key, beside the features of the cut row, says what the first says: page-ui-input.js, onCut)
    if (cutBtn2El) {
      if (cutBtn2El.disabled !== cutBtn.disabled) cutBtn2El.disabled = cutBtn.disabled;
      if (cutBtn2El.dataset.none !== cutBtn.dataset.none) { cutBtn2El.dataset.none = cutBtn.dataset.none; cutBtn2El.title = cutBtn.title; }
    }
    // (a surface with nothing to cut and no cut to adjust has no number of its own: the scissors are gray, and a press
    //  says so. His note of Thu 10 Dec 2026, 17:28: "if an orbifold has no adjustable parameter, the cut button should
    //  look grayed out. And when I click it, maybe it'll give a message, something like no adjustable parameters")
    if (decBtn) {
      const rigid = !cutLeft() && cutsOf(page.view.m).length === 0;
      if (decBtn.dataset.none !== (rigid ? '1' : '0')) {
        decBtn.dataset.none = rigid ? '1' : '0';
        if (!decTitle) decTitle = { title: decBtn.title, label: decBtn.getAttribute('aria-label') || '' };
        decBtn.title = rigid ? RIGID_SAYS + ': this surface has one shape only' : decTitle.title;
        decBtn.setAttribute('aria-label', rigid ? `${decTitle.label}: ${RIGID_SAYS.toLowerCase()}, this surface has one shape only` : decTitle.label);
      }
      syncDecOff();
    }
    let nextSub;
    if (page.view.m.kind === 'B') nextSub = 'Bad orbifold: no constant-curvature tiling';
    else if (page.view.m.kind === 'S') {
      const scNow = activeSphereChart();
      nextSub = scNow === 'peirce'
        ? 'Spherical orbifold: rigid (drag to pan infinitely)'
        : scNow === 'stereo'
          ? 'Spherical orbifold: rigid (drag to turn stereographically)'
          : scNow === 'projdisc'
            ? 'Spherical orbifold: rigid (drag the projective disc to rotate)'
            : scNow === 'lambert'
              ? 'Spherical orbifold: rigid (drag the equal-area disc to rotate)'
              : 'Spherical orbifold: rigid (drag the globe to rotate)';
    }
    else if (page.view.m.kind === 'E' && page.view.m.euclid) nextSub = page.view.m.st.rosette ? 'Rosette: rigid' : page.view.m.st.frieze ? 'Frieze strip: rigid' : cutsOf(page.view.m).length ? 'Flat orbifold: adjust its shape on the card' : 'Flat orbifold: rigid';
    else if (page.view.m.kind === 'H' && (page.view.m.st.mirrorDouble || page.view.m.st.elementary)) nextSub = cutsOf(page.view.m).length ? 'Adjust the shape on the cards' : 'Rigid mirror polygon: nothing to cut';
    // (what to tap is said here and nowhere else: beside the features' own buttons, in both panes, and it goes on to the
    //  next step. A line on the figure, the status line's tail, the empty place of the cards and the scissors' own name
    //  said it as well)
    else if (page.choice.sel.length === 0) nextSub = made >= total ? (total ? '' : 'One pair of pants: nothing to cut') : 'Tap two features';
    else if (page.choice.sel.length === 1) nextSub = `<b>${label(page.choice.sel[0])}</b> · ${made >= total ? 'nothing is left to cut' : 'tap another'}`;
    else if (page.choice.pv && page.choice.pv.ok) nextSub = `<b>${label(page.choice.sel[0])}</b> + <b>${label(page.choice.sel[1])}</b> · the cut round them is ${page.choice.pv.len.toFixed(2)} long`;
    else nextSub = `<b>${label(page.choice.sel[0])}</b> + <b>${label(page.choice.sel[1])}</b> · ${page.choice.pv ? page.choice.pv.why : ''}`;
    if (sub3Html !== nextSub) { sub3Html = nextSub; sub.innerHTML = nextSub; }
    const st = statusEl;
    if (text !== null) {
      if (statusHtml !== text) { statusHtml = text; st.innerHTML = text; }
      if (statusTone !== tone) { statusTone = tone; st.dataset.tone = tone; }
    } else if (!statusHtml || statusAuto === '1' || st.dataset.auto === '1') {
      if (statusTone !== '') { statusTone = ''; st.dataset.tone = ''; }
      const kagomeState = getSceneCtrl().getKagomeState();
      const fluidNote = fluidy() && !fluid.hasDomain() && page.view.m.kind !== 'B' ? ` <i>(${print.kind === 'waves' ? 'Ripples' : print.kind === 'jets' ? 'Jets' : 'Fluid'} print is not available on this surface — showing chainmail.)</i>` : '';
      const kagomeNote = print.kind === 'kagome' && kagomeState && !kagomeState.ok && page.view.m.kind !== 'B'
        ? (kagomeState.reason === 'overlaps' || kagomeState.reason === 'euclidean' ? ' <i>(The weave’s bands crowd one another here.)</i>' : kagomeState.reason === 'no-crossings' ? ' <i>(No two of this weave’s bands cross here.)</i>' : ' <i>(This weave has no band on this surface.)</i>')
        : '';
      const printNote = fluidNote + kagomeNote;
      let nextStatus;
      if (page.view.m.kind === 'B') {
        // (its name and no more. Until Sun 13 Dec 2026 a paragraph stood under the field here while the scissors were
        //  off, as for no other surface: the name, why it has no geometry, and keys for the sound surfaces near it. His
        //  note of 08:45 that day, at `2`: "there is an extra, menu that pops up below which says, 'Try a valid
        //  neighbor.' ... this is unnecessary information. I, I don't need that completion. Keep it minimal." The
        //  surfaces near it are in its (i) card, about.js.)
        nextStatus = `<b>${escHtml((page.view.m.st.spec || {}).title || 'Bad orbifold')}.</b>`;
      } else if (page.view.m.kind === 'S' || (page.view.m.kind === 'E' && page.view.m.euclid) || (page.view.m.kind === 'H' && (page.view.m.st.mirrorDouble || page.view.m.st.elementary))) {
        const d = describe(sigOf(page.view.m)), nameClean = String(d.name || '').trim().replace(/\.+$/, ''), partClean = String(d.parting || '').trim();
        const combined = partClean ? `${nameClean}. ${partClean}` : `${nameClean}.`, body = combined.length > 155 ? `${nameClean}.` : combined;
        nextStatus = `<b>${escHtml(sigText(page.view.m).replace(/\*/g, '∗'))}</b> — ${escHtml(body)}${printNote}`;
      } else {
        const n = page.view.m.st.orders.length, nCusp = page.view.m.st.orders.filter((p) => p === Infinity).length, nCone = n - nCusp, count = (k, one) => (k > 1 ? k + ' ' + one + 's' : k === 1 ? 'a ' + one : ''), points = [nCone > 1 ? nCone + ' cone points' : nCone ? 'a cone point' : '', count(nCusp, 'cusp')].filter(Boolean).join(' and ');
        const F = page.view.m.st.F || 0, Bm = B - F;
        const list = [H ? (H > 1 ? H + ' handles' : 'a handle') : '', points, F ? (F > 1 ? F + ' open funnels' : 'an open funnel') : '', Bm ? (Bm > 1 ? Bm + ' mirrors' : 'a mirror') : '', X ? (X > 1 ? X + ' crosscaps' : 'a crosscap') : ''].filter(Boolean).join(', ');
        const what = H || B || X ? `${list[0].toUpperCase() + list.slice(1)}: ${page.view.feats.length} features${H ? ', each handle open at its waist' : ''}` : `A sphere with ${points}`;
        nextStatus = (total === 0 ? (H || B || X ? 'Three features make a single pair of pants: there is nothing to cut. The numbers on the cards belong to the features themselves.' : nCusp ? `A sphere with ${points}: three features make a single pair of pants. It is rigid, and there is nothing to cut.` : 'Three cone points make a single pair of pants: it is rigid, and there is nothing to cut.')
          : made === total ? ''
            : what + (page.view.m.kind === 'E' ? ' — flat torus: Length scales one handle, Twist shears it' : made ? ` — ${made} of ${total} cuts made` : '')) + printNote;
      }
      if (statusHtml !== nextStatus) {
        statusHtml = nextStatus;
        st.innerHTML = nextStatus;
      }
    }
    const nextAuto = text === null ? '1' : '0';
    if (statusAuto !== nextAuto) { statusAuto = nextAuto; st.dataset.auto = nextAuto; }
    syncFar();
  }
  /** Another surface is up: every line is written again. */
  function forgetSaid() { sub3Html = null; statusHtml = null; statusTone = ''; statusAuto = ''; cutBtnFlash = false; }
  /** What the page says by itself, said anew: a line about one cut (showCut) goes with it. */
  function sayAnew() { if (statusAuto === '0') say(''); say(); }
  /**
   * The target on the card of the cut whose sliders show nothing here (`slid`) is lit while that is so, and flashes
   * when it begins: the eye is led to the key that brings the cut to the middle. It is the page's whole word on it: he
   * read the still picture as a fault (Mon 30 Nov 2026, "moving the 2 controls doesn't seem to do anything"), and
   * took the sentence away that then said where the cut is (Fri 11 Dec 2026, 22:00).
   */
  function syncFar() {
    if (typeof document === 'undefined') return;
    const want = page.hand.farCut === null ? '' : String(page.hand.farCut), lit = document.querySelector('#cards .card .show[data-far="1"]');
    const has = lit && lit.closest('.card') ? lit.closest('.card').dataset.cut : '';
    if (want === has) return;
    if (lit) { delete lit.dataset.far; lit.classList.remove('flash'); }
    let key = null;
    if (want) for (const c of document.querySelectorAll('#cards .card')) if (c.dataset.cut === want) { key = c.querySelector('.show'); break; }
    if (key) { key.dataset.far = '1'; key.classList.remove('flash'); void key.offsetWidth; key.classList.add('flash'); }
  }

  return { cutName, say, forgetSaid, sayAnew };
}
