// cut-card.js — the card of one cut (page-cards.js, #cards): its tab with its number and its dots, its length and its
// twist, and its two keys; and what kind of cut it is, in the page's own words.

import { cutsOf, setLen, setTw } from './model.js';
import { tabDots } from './tab-dots.js';
import { wheelSlide } from './wheel-slide.js';
import { isFixedCut } from './page-ask.js';

export const escHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');

const fmtTw = (v) => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3);

/** The target on a card: bring this cut to the middle of the pattern. */
const TARGET = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="5.2"/><path d="M10 1.8v3.2M10 15v3.2M1.8 10h3.2M15 10h3.2"/><circle cx="10" cy="10" r="1.3" fill="currentColor" stroke="none"/></svg>';

/**
 * The kinds of cut. label: what a card is called by, beside its number ('' for a cut that a hand made); named: as a
 * sentence names it (page-words.js); press: what a press on the card's tab does; twists: has it a twist to turn.
 */
const WAIST = { label: 'handle', named: "the handle's waist", press: "The handle's waist: choose its two ends", twists: true };
const HALF_FUNNEL = { label: 'half-funnel', named: 'the half-funnel', press: 'Choose this half-funnel', twists: false };
const FUNNEL = { label: 'funnel', named: "the funnel's cuff", press: "The funnel's cuff: choose the funnel as a feature", twists: false };
const MIRROR = { label: 'mirror', named: 'the mirror', press: 'Choose this mirror as a feature', twists: false };
const CROSSCAP = { label: 'crosscap', named: 'the crosscap', press: 'Choose this crosscap as a feature', twists: false };
const ARC = { label: 'arc', named: 'the arc', press: 'Orthogeodesic arc across the mirror polygon', twists: false };
const CROWN = { label: 'crown', named: "the crown's neck", press: "The crown's neck: choose the crown as a feature", twists: true };
const NECK = { ...CROWN, label: 'neck' };
const CUT = { label: '', named: 'cut', press: 'Choose this cut as a feature', twists: true };
export const kindOfCut = (c) => (c.o !== undefined ? WAIST : c.halfFunnel !== undefined ? HALF_FUNNEL : c.open ? FUNNEL
  : c.mir !== undefined ? MIRROR : c.cross !== undefined ? CROSSCAP : c.arc !== undefined ? ARC : c.crown !== undefined ? CROWN : c.twoCrown ? NECK : CUT);

/**
 * The two sides of a cut as they are named, each a list of its features: the smaller side first, and of two equal
 * sides the one the surface's tree has first; a mirror, a crown, a funnel or a crosscap has itself alone.
 */
function sidesOf(c, featAt) {
  const known = (ks) => (ks || []).map((k) => featAt.get(k)).filter(Boolean);
  const s = c.sides || [[], []];
  if (c.label) return [known(s[0]), known(s[1])];
  if (c.mir !== undefined || c.crown !== undefined || c.cross !== undefined || c.halfFunnel !== undefined || c.elementary === 'f*' || c.elementary === 'fx') return [known(s[0]), []];
  return c.o !== undefined || (s[0] || []).length <= (s[1] || []).length ? [known(s[0]), known(s[1])] : [known(s[1]), known(s[0])];
}

/** A cut in words: its features by their names, the two sides parted by a bar ("P3 Q3 | R3 S3"). What its tab is called, and what a pointer held over the tab is told. */
function partsText(c, featAt) {
  const [a, b] = sidesOf(c, featAt), words = (xs) => xs.map((x) => x.name).join(' ');
  return a.length && b.length ? words(a) + ' | ' + words(b) : words(a) || words(b) || c.label || 'cut';
}

/** Compact colored dots for a cut's tab (tab-dots.js), or label text when feature-free. */
function dotsHtml(c, featAt, used) {
  const [a, b] = sidesOf(c, featAt), byKey = new Map([...a, ...b].map((x) => [x.key, x]));
  const xs = tabDots(a.map((x) => x.key), b.map((x) => x.key), { waist: c.o !== undefined, used }).map((k) => byKey.get(k));     // (tab-dots.js)
  if (!xs.length) return `<span class="parts">${escHtml(c.label || 'cut')}</span>`;
  return `<span class="dots" data-n="${xs.length}" aria-hidden="true">${xs.map((x) => `<i data-f="${x.i}" style="background:${x.color}"></i>`).join('')}</span>`;
}

const sliderRow = (id, word, min, max, step, value, shown) => `
<div class="row"><label for="${id}">${word}</label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"><output>${shown}</output></div>`;

/**
 * What a slider asks for. Its knob goes by hundredths, and a Length that came out of a cut is seldom a whole number of them: where the knob stands again as it did when the card was made, the number is the one that the cut had then,
 * to the last digit, and so the picture is the one that was there (slider-hold.js). (Until Sun 27 Dec 2026 a cut of 3.0571 that was slid there and back was 3.06.)
 */
const askedOf = (el, was) => { const stood = el.value; return () => (el.value === stood ? was : Number(el.value)); };
/** The slider of the length: the cut may not go as far as it is asked, and the slider goes back to where it is. */
function hearLength(deps, c, len, out) {
  const asks = askedOf(len, c.len);
  let shown = out.textContent;
  len.addEventListener('input', () => {
    const asked = asks(), m = deps.page.view.m;
    deps.slide((at) => setLen(m, c.id, asked, true, at), c.id);
    const now = (cutsOf(m).find((q) => q.id === c.id) || c).len, stands = String(now), text = now.toFixed(2);
    if (Math.abs(now - asked) > 0.006 && len.value !== stands) len.value = stands;
    if (text !== shown) { shown = text; out.textContent = text; }
  });
}
function hearTwist(deps, c, tw, out) {
  const asks = askedOf(tw, c.tw);
  let shown = out.textContent;
  tw.addEventListener('input', () => {
    deps.onTwistInput(c.id);
    const asked = asks(), m = deps.page.view.m, text = fmtTw(asked);
    deps.slide((at) => setTw(m, c.id, asked, true, at), c.id);
    if (text !== shown) { shown = text; out.textContent = text; }
  });
  tw.addEventListener('change', () => deps.onTwistChange());
}

/**
 * The card of the cut `c`, the i-th of the surface. reach: { lo, hi }, how short and how long a cut can be; used: the
 * dots that the tabs before this one show. deps: createPageCards's (page-cards.js).
 */
export function cutCard(deps, c, i, reach, used) {
  const page = deps.page, m = page.view.m, featAt = page.view.featAt, kind = kindOfCut(c), fixed = isFixedCut(c);
  const card = document.createElement('article');
  card.className = 'card'; card.dataset.cut = String(c.id);
  const hi = Math.max(reach.hi, Math.ceil(c.len * 10) / 10), lo = Math.min(reach.lo, Math.max(0.05, Math.floor(c.len * 10) / 10));
  const twists = c.hasTwist !== false && (c.hasTwist === true || (kind.twists && !c.elementary));
  // (the tab says which cut it is by its number and its dots; its features' names, and what kind of cut it is,
  // are what it is called and what a pointer held over it is told)
  const called = escHtml(`Cut ${i + 1}: ${partsText(c, featAt)}${kind.label ? ' (' + kind.label + ')' : ''}`);
  const mark = dotsHtml(c, featAt, used);
  if (kind.label) card.dataset.kind = kind.label;
  if (!mark.startsWith('<span class="dots"')) card.dataset.word = '1';    // (a word, not dots: its tab is as wide as the word)
  // (the cut's two keys, its target and Join, are one group: on the tabs' line they stand at its end together)
  const tools = (m.kind === 'H' && !m.st.elementary ? `<button class="btn-icon show" type="button" title="Bring this cut to the middle of the pattern" aria-label="Bring cut ${i + 1} to the middle of the pattern">${TARGET}</button>` : '') + (fixed ? '' : '<button class="btn-quiet join" type="button" title="Join the two pieces again">Join</button>');
  card.innerHTML = `<div class="card-head"><button class="card-pick" type="button" aria-pressed="false" aria-label="${called}" title="${called}. ${kind.press}"><span class="no">${i + 1}</span>${mark}</button>${tools ? `<span class="card-tools">${tools}</span>` : ''}</div>`
    + sliderRow('len' + c.id, 'Length', lo, hi, 0.01, c.len, c.len.toFixed(2)) + (twists ? sliderRow('tw' + c.id, 'Twist', -0.5, 0.5, 0.001, c.tw, fmtTw(c.tw)) : '');

  const [len, tw] = card.querySelectorAll('input'), [lenOut, twOut] = card.querySelectorAll('output');
  hearLength(deps, c, len, lenOut);
  if (tw) hearTwist(deps, c, tw, twOut);
  for (const el of [len, tw]) if (el) el.addEventListener('change', () => deps.onSliderChange());
  for (const el of [len, tw]) if (el) wheelSlide(el);
  const take = (item) => deps.choose(deps.promote(item));
  card.querySelector('.card-pick').addEventListener('click', () => {
    if (kind !== WAIST) { take({ c: c.id }); return; }
    deps.choose(null); take({ c: c.id, s: 0 }); take({ c: c.id, s: 1 });
  });
  // (the card a hand is on: its cut is lit in both pictures)
  const point = (on) => {
    const was = page.choice.active, next = on ? c.id : (was === c.id ? null : was);
    if (next !== was) { page.choice.active = next; deps.onPointChange(); }
  };
  card.addEventListener('pointerenter', () => point(true)); card.addEventListener('pointerleave', () => point(false));
  card.addEventListener('focusin', () => point(true)); card.addEventListener('focusout', () => point(false));
  if (!fixed) card.querySelector('.join').addEventListener('click', () => deps.joinNow(c.id));
  const show = card.querySelector('.show');
  if (show) show.addEventListener('click', () => deps.showCut(c.id));
  return card;
}
