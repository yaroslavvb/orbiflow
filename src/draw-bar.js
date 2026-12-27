// draw-bar.js — the bar of Draw (draw-ui.js says what is in it, and why it stands as it does on a phone): its keys, its inks
// and its counts, brought up to what is chosen, and what it says of the things that move.

import { inkCss } from './draw-paint.js';
import { canUndo, canRedo } from './draw-model.js';
import { DRAW_PERIOD, CANNON, gapsOf } from './draw-motion.js';
import { wheelSlide } from './wheel-slide.js';
import { clamp } from './gl-math.js';
import { walkList } from './pop-card.js';

export const DRAW_TOOLS = Object.freeze(['hand', 'pen', 'eraser', 'wheel', 'cannon', 'pulse']);
/** The inks every copy shows alike, with their names. */
const DRAW_FIXED_INKS = Object.freeze([['#ffffff', 'White'], ['#f2b134', 'Gold'], ['#111318', 'Black']]);

const ICONS = {
  hand: '<path d="M6.2 9.3V4.4a1.1 1.1 0 0 1 2.2 0v4M8.4 8.2V3.3a1.1 1.1 0 0 1 2.2 0v4.9M10.6 8.4V4.2a1.1 1.1 0 0 1 2.2 0v5M12.8 9.4V6.3a1.1 1.1 0 0 1 2.2 0v5.2c0 3.2-1.9 5.2-4.9 5.2-2.3 0-3.4-.9-4.6-2.7L3.3 10.7a1.1 1.1 0 0 1 1.8-1.3l1.1 1.5"/>',
  pen: '<path d="M14.4 3.1a1.9 1.9 0 0 1 2.7 2.7L7.6 15.3 3.4 16.6l1.3-4.2z"/><path d="M12.8 4.7l2.5 2.5"/>',
  eraser: '<path d="M8.7 16.4H5.9l-2.6-2.6a1.5 1.5 0 0 1 0-2.1l7.4-7.4a1.5 1.5 0 0 1 2.1 0l3.9 3.9a1.5 1.5 0 0 1 0 2.1l-6.1 6.1h6.2"/><path d="M7.2 8.2l4.9 4.9"/>',
  wheel: '<circle cx="10" cy="10" r="6.6"/><path d="M10 10V3.4M10 10l5.7 3.3M10 10l-5.7 3.3"/><circle cx="10" cy="10" r="1" fill="currentColor" stroke="none"/>',
  cannon: '<circle cx="5.6" cy="14.4" r="2.6"/><path d="M7.4 12.6l5-5"/><circle cx="14.2" cy="5.8" r="1.1" fill="currentColor" stroke="none"/><circle cx="17" cy="3" r=".8" fill="currentColor" stroke="none"/>',
  pulse: '<circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="10" cy="10" r="3.9"/><circle cx="10" cy="10" r="7" stroke-dasharray="2.2 2.6"/>',
  undo: '<path d="M7 5.2L3.6 8.6 7 12"/><path d="M3.8 8.6h7.6a4.3 4.3 0 0 1 0 8.6H8.6"/>',
  redo: '<path d="M13 5.2l3.4 3.4L13 12"/><path d="M16.2 8.6H8.6a4.3 4.3 0 0 0 0 8.6h2.8"/>',
  clear: '<path d="M4.4 6h11.2M8 6V4.2h4V6M6 6l.7 10h6.6L14 6M8.6 8.6v5M11.4 8.6v5"/>',
};
const TOOL_NAMES = { hand: 'Move', pen: 'Pen', eraser: 'Eraser', wheel: 'Wheel', cannon: 'Cannon', pulse: 'Pulse' };
const svg = (d, size = 20) => `<svg viewBox="0 0 20 20" width="${size}" height="${size}" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

function el(doc, tag, attrs = {}, html = '') {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === false || v == null) continue; if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : String(v)); }
  if (html) e.innerHTML = html;
  return e;
}
/** An ink of his own choosing: a colour that is none of the bar's own. */
const isOwnInk = (ink) => typeof ink === 'string' && ink[0] === '#' && !DRAW_FIXED_INKS.some(([fixed]) => fixed === ink);
/** A gap as a few figures: a length of the surface. */
export const gapText = (g) => (!(g > 0) ? '0' : g >= 0.095 ? g.toFixed(2) : g >= 0.00095 ? g.toFixed(3) : g.toExponential(0).replace('e-', 'e−'));

/**
 * `ui`, `parts`: what the hand and the bar share (createDrawUi); `bar`: the element it is built in; `stage`: the pattern's,
 * or none; `loopProblem()`: why the assignment that was asked for has no loop, or nothing.
 *   sync(), soon()   the bar is brought up to date: now; after the frame that found it out of date
 *   inks()           its row of inks is made anew: another assignment, another theme
 *   fit()            it is laid out for the window
 *   sayState()       what it says of the drawing, and whether Solve is there
 *   shut()           what stands open behind one of its keys is shut; false where nothing did
 *   sliders()        the two sliders stand where what is chosen has them
 *   gaps(), told()   what stands in the way of a closed picture; and how the bar stands (for the checks)
 *   chip, solveKey   what Solve writes into
 */
export function createDrawBar({ ui, parts, doc, win, bar, stage, isOn, isDark, loopProblem }) {
  const { chosen } = ui, { acts } = parts;
  let barDue = false;
  bar.textContent = '';
  bar.classList.add('draw-bar');
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Draw');
  const rowTools = el(doc, 'div', { class: 'draw-row draw-tools', role: 'radiogroup', 'aria-label': 'Tool' });
  const toolKeys = {};
  for (const t of DRAW_TOOLS) {
    const b = el(doc, 'button', { class: 'draw-key', type: 'button', role: 'radio', 'data-tool': t, 'aria-checked': 'false', 'aria-label': TOOL_NAMES[t], title: TOOL_NAMES[t] }, svg(ICONS[t]));
    b.addEventListener('click', () => acts.setTool(t));
    toolKeys[t] = b; rowTools.appendChild(b);
  }
  // (the arrows go along the tools and the inks, as along every row of choices: of the tools Tab reaches the chosen one alone)
  rowTools.addEventListener('keydown', (ev) => walkList(ev, [...rowTools.children], (b) => { b.focus(); acts.setTool(b.dataset.tool); }));
  const rowInks = el(doc, 'div', { class: 'draw-row draw-inks', role: 'radiogroup', 'aria-label': 'Color' });
  rowInks.addEventListener('keydown', (ev) => walkList(ev, [...rowInks.querySelectorAll('.draw-ink')], (b) => { b.focus(); acts.setInk(b.dataset.ink); }));
  const rowSize = el(doc, 'div', { class: 'draw-row draw-sizes' });
  const sizeIn = el(doc, 'input', { type: 'range', min: 1, max: 40, step: 0.5, value: chosen.sizePx, class: 'draw-range', 'aria-label': 'Width', title: 'Width' });
  const alphaIn = el(doc, 'input', { type: 'range', min: 0.1, max: 1, step: 0.05, value: chosen.alpha, class: 'draw-range', 'aria-label': 'Opacity', title: 'Opacity' });
  const sizeDot = el(doc, 'span', { class: 'draw-dot', 'aria-hidden': 'true' });
  rowSize.append(sizeDot, sizeIn, el(doc, 'span', { class: 'draw-fade', 'aria-hidden': 'true' }), alphaIn);
  const rowOpts = el(doc, 'div', { class: 'draw-row draw-opts' });
  const rowActs = el(doc, 'div', { class: 'draw-row draw-acts' });
  const rowState = el(doc, 'div', { class: 'draw-row draw-state' });
  const actKey = (name, icon) => el(doc, 'button', { class: 'draw-key', type: 'button', 'aria-label': name, title: name }, svg(icon));
  const undoKey = actKey('Undo', ICONS.undo), redoKey = actKey('Redo', ICONS.redo), clearKey = actKey('Clear', ICONS.clear);
  const chip = el(doc, 'span', { class: 'draw-chip', role: 'status', 'aria-live': 'polite' });
  // (said only where the browser did not keep his drawing: saveNow)
  const lost = el(doc, 'span', { class: 'draw-chip draw-lost', role: 'status', 'aria-live': 'polite' }, 'not kept');
  lost.hidden = true;
  const solveKey = el(doc, 'button', { class: 'draw-solve', type: 'button' }, 'Solve');
  rowActs.append(undoKey, redoKey, clearKey);
  rowState.append(lost, chip, solveKey);
  // (the two keys of a narrow window: the ink that is up, and the pen's point as wide and as opaque as it is; behind
  // them the inks, and the sizes with the counts. In a wide window neither key is shown and all of it stands open)
  const more = el(doc, 'div', { class: 'draw-more' });
  more.append(rowSize, rowOpts);
  const rowPops = el(doc, 'div', { class: 'draw-row draw-pops' });
  const inkKey = el(doc, 'button', { class: 'draw-key draw-pop-key draw-ink-key', type: 'button', 'aria-label': 'Color', title: 'Color', 'aria-haspopup': 'true', 'aria-expanded': 'false' }, '<span class="draw-ink-now" aria-hidden="true"></span>');
  const moreKey = el(doc, 'button', { class: 'draw-key draw-pop-key draw-more-key', type: 'button', 'aria-label': 'Width, opacity and counts', title: 'Width, opacity and counts', 'aria-haspopup': 'true', 'aria-expanded': 'false' }, '<span class="draw-dot" aria-hidden="true"></span>');
  const inkNow = inkKey.firstChild, moreDot = moreKey.firstChild;
  rowPops.append(inkKey, moreKey);
  // (the tools and what undoes them first: on a phone they are one row; then the inks, the sizes, the counts of the
  // tool that is up, and what the moving things say of themselves)
  bar.append(rowTools, rowActs, rowInks, more, rowPops, rowState);
  // (two fingers on a trackpad slide either slider, as they slide every slider of the page: wheel-slide.js)
  wheelSlide(sizeIn, { over: sizeIn });
  wheelSlide(alphaIn, { over: alphaIn });

  /** What stands open behind one of the two keys: '' | 'inks' | 'more'. */
  let pop = '';
  function setPop(p) {
    pop = p || '';
    if (pop) bar.dataset.pop = pop; else delete bar.dataset.pop;
    inkKey.setAttribute('aria-expanded', String(pop === 'inks'));
    moreKey.setAttribute('aria-expanded', String(pop === 'more'));
  }
  inkKey.addEventListener('click', () => setPop(pop === 'inks' ? '' : 'inks'));
  moreKey.addEventListener('click', () => setPop(pop === 'more' ? '' : 'more'));
  // (a press anywhere else shuts it; on the picture that press is the first point of a line as well)
  if (doc.addEventListener) {
    doc.addEventListener('pointerdown', (ev) => {
      const t = ev.target;
      if (pop && !(t && t.closest && t.closest('.draw-more, .draw-inks, .draw-pop-key'))) setPop('');
    }, true);
  }
  const shut = () => { if (!pop) return false; setPop(''); return true; };
  /**
   * In a narrow window: whether the inks have their row, or stand behind their key. They have it where the page is
   * then no taller than its window; the page is asked, so that a frame round it, or a bar of the browser's, counts.
   */
  const narrow = win && win.matchMedia ? win.matchMedia('(max-width: 639px), (max-height: 500px) and (pointer: coarse)') : null;   // (page.css has the same)
  function fit() {
    // (where the bar lies on the picture, what else stands at the picture's foot stands above it: the cut view's
    // own key and its line of help. page.css, --draw-lift)
    // (and only where the bar is shown: with Zip it up, Unfold or the surface in front the page's styles put it
    // away, and what stands at the picture's foot is lifted over nothing)
    const cs = !bar.hidden && win && win.getComputedStyle ? win.getComputedStyle(bar) : null;
    const lifts = !!cs && cs.display !== 'none' && cs.position === 'fixed';
    const rootStyle = doc.documentElement && doc.documentElement.style;
    if (rootStyle && rootStyle.setProperty) { if (lifts) rootStyle.setProperty('--draw-lift', `${Math.round(bar.offsetHeight) + 8}px`); else rootStyle.removeProperty('--draw-lift'); }
    if (!narrow || !narrow.matches || bar.hidden) {
      if (bar.dataset.fit) delete bar.dataset.fit;
      shut();
      return;
    }
    bar.dataset.fit = 'roomy';
    const root = doc.documentElement;
    // (where the bar lies on the picture, as it does with the picture alone on the screen, it takes no room of the
    // page's and would only hide more of the picture: the inks stay behind their key)
    const onPicture = win.getComputedStyle ? win.getComputedStyle(bar).position === 'fixed' : false;
    // (and with the scissors on, a phone's page keeps to its window by making the picture smaller: every row of the
    // bar is then taken from the picture, which had 172 px of a window of 771 left with the inks in their rows)
    const squeezes = !!(root && root.classList && root.classList.contains('toy'));
    if (onPicture || squeezes || (root && root.scrollHeight > win.innerHeight + 1)) bar.dataset.fit = 'tight';
    if (pop === 'inks' && bar.dataset.fit !== 'tight') setPop('');
  }
  if (win && win.addEventListener) win.addEventListener('resize', () => { if (isOn()) fit(); });
  // (the bar is as tall as what it holds, and that changes with the tool)
  if (win && typeof win.ResizeObserver === 'function') new win.ResizeObserver(() => { if (isOn()) fit(); }).observe(bar);

  /**
   * A count with a key either side: { root, say() }. `hi`: the most, or a function that gives it now, as
   * { most, why } (why the count stops short of what the key goes to elsewhere: the key says it).
   */
  function stepper(label, lo, hi, step, get, put, show = (v) => String(v)) {
    const root = el(doc, 'span', { class: 'draw-step', role: 'group', 'aria-label': label });
    const less = el(doc, 'button', { class: 'draw-step-key', type: 'button', 'aria-label': `${label}: fewer` }, '−');
    const more = el(doc, 'button', { class: 'draw-step-key', type: 'button', 'aria-label': `${label}: more` }, '+');
    const val = el(doc, 'span', { class: 'draw-step-val' });
    const top = () => (typeof hi === 'function' ? hi() : { most: hi, why: '' });
    const say = () => {
      const v = get(), t = top();
      val.textContent = `${label} ${show(v)}`; less.disabled = v <= lo + 1e-9; more.disabled = v >= t.most - 1e-9;
      if (more.disabled && t.why) more.title = t.why; else more.removeAttribute('title');
    };
    less.addEventListener('click', () => { put(clamp(Math.round((get() - step) / step) * step, lo, top().most)); say(); });
    more.addEventListener('click', () => { put(clamp(Math.round((get() + step) / step) * step, lo, top().most)); say(); });
    root.append(less, val, more);
    say();
    return { root, say };
  }
  const turnsText = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2));
  /**
   * The most balls a period: eight, and for a cannon that is chosen no more than stay in the air at once (CANNON,
   * draw-motion.js: its balls last `life` periods each, as Solve timed them).
   */
  const BALLS_MOST = 8;
  const ballsMost = () => {
    const it = acts.pickedItem();
    if (!it || it.type !== 'cannon') return { most: BALLS_MOST, why: '' };
    const fit = Math.max(it.n, Math.floor(CANNON.inAir / it.life + 1e-9));
    return fit < BALLS_MOST ? { most: fit, why: `Its balls fly ${it.life >= 10 ? Math.round(it.life) : Math.round(10 * it.life) / 10} periods each: more of them would crowd the way` } : { most: BALLS_MOST, why: '' };
  };
  const steppers = {
    beads: stepper('Beads', 0, 8, 1, () => acts.optOf('stroke', 'beads', 'beads'), (v) => acts.setOpt('stroke', 'beads', 'beads', v)),
    spokes: stepper('Spokes', 1, 12, 1, () => acts.optOf('wheel', 'spokes', 'n'), (v) => acts.setOpt('wheel', 'spokes', 'n', v)),
    turns: stepper('Turns', -4, 4, 0.25, () => acts.optOf('wheel', 'turns', 'speed'), (v) => acts.setOpt('wheel', 'turns', 'speed', v), turnsText),
    balls: stepper('Balls', 1, ballsMost, 1, () => acts.optOf('cannon', 'balls', 'n'), (v) => acts.setOpt('cannon', 'balls', 'n', v)),
    rings: stepper('Rings', 1, 6, 1, () => acts.optOf('pulse', 'rings', 'n'), (v) => acts.setOpt('pulse', 'rings', 'n', v)),
  };
  const OPTS = { pen: ['beads'], wheel: ['spokes', 'turns'], cannon: ['balls'], pulse: ['rings'], hand: [], eraser: [] };

  /** The assignment that is up, or null: what the first inks of the row are the colours of. */
  const tcUp = () => (ui.set && ui.set.on ? ui.set.tc : null);
  function inkRow() {
    rowInks.textContent = '';
    const tc = tcUp(), n = tc && tc.n > 1 ? tc.n : 0, dark = isDark();
    const add = (ink, label) => {
      const b = el(doc, 'button', { class: 'draw-ink', type: 'button', role: 'radio', 'data-ink': ink, 'aria-checked': String(chosen.ink === ink), 'aria-label': label, title: label });
      b.style.setProperty('--draw-ink', inkCss(ink, tc, 0, dark));
      b.addEventListener('click', () => { acts.setInk(ink); if (pop === 'inks') setPop(''); });
      rowInks.appendChild(b);
    };
    // (with colours in "Time + Color", as many inks as it has; else the eight of the page's palette)
    const count = n || 8;
    if (chosen.ink[0] === 'c' && Number(chosen.ink[1]) >= count) chosen.ink = 'c0';
    for (let c = 0; c < count; c++) add('c' + c, `Color ${c + 1}`);
    rowInks.appendChild(el(doc, 'span', { class: 'draw-gap', 'aria-hidden': 'true' }));
    for (const [ink, name] of DRAW_FIXED_INKS) add(ink, name);
    // (any other colour: the browser's own chooser, behind a wheel of colours; its middle is the colour it gave last)
    const ownLab = el(doc, 'label', { class: 'draw-own', title: 'Another color' });
    const own = el(doc, 'input', { type: 'color', 'aria-label': 'Another color', value: isOwnInk(chosen.ink) ? chosen.ink : '#7aa2ff' });
    own.addEventListener('input', () => acts.setInk(own.value.toLowerCase()));
    ownLab.appendChild(own);
    rowInks.appendChild(ownLab);
  }

  function syncBar() {
    const { cur, solving } = ui;
    for (const t of DRAW_TOOLS) { toolKeys[t].setAttribute('aria-checked', String(chosen.tool === t)); toolKeys[t].tabIndex = chosen.tool === t ? 0 : -1; }
    rowOpts.textContent = '';
    for (const k of OPTS[chosen.tool] || []) { steppers[k].say(); rowOpts.appendChild(steppers[k].root); }
    rowOpts.hidden = !rowOpts.childElementCount;
    rowSize.hidden = chosen.tool === 'hand' || chosen.tool === 'eraser';
    rowInks.hidden = chosen.tool === 'hand' || chosen.tool === 'eraser';
    for (const b of rowInks.querySelectorAll('.draw-ink')) b.setAttribute('aria-checked', String(b.dataset.ink === chosen.ink));
    const ownLab = rowInks.querySelector('.draw-own');
    if (ownLab) {
      if (isOwnInk(chosen.ink)) { ownLab.dataset.on = '1'; ownLab.style.setProperty('--draw-ink', chosen.ink); }
      else { delete ownLab.dataset.on; ownLab.style.removeProperty('--draw-ink'); }
    }
    const tc = tcUp(), dark = isDark();
    for (const dot of [sizeDot, moreDot]) {
      dot.style.setProperty('--draw-ink', inkCss(chosen.ink, tc, 0, dark));
      dot.style.setProperty('--draw-d', `${clamp(chosen.sizePx, 2, 22)}px`);
      dot.style.opacity = String(chosen.alpha);
    }
    inkNow.style.setProperty('--draw-ink', inkCss(chosen.ink, tc, 0, dark));
    inkKey.hidden = rowInks.hidden;
    moreKey.hidden = rowSize.hidden && rowOpts.hidden;
    rowPops.hidden = inkKey.hidden && moreKey.hidden;
    if ((pop === 'inks' && inkKey.hidden) || (pop === 'more' && moreKey.hidden)) setPop('');
    undoKey.disabled = !cur || !canUndo(cur) || !!solving;
    redoKey.disabled = !cur || !canRedo(cur) || !!solving;
    clearKey.disabled = !cur || !cur.items.length || !!solving;
    bar.dataset.tool = chosen.tool;
    if (stage) { if (isOn()) stage.dataset.drawTool = chosen.tool; else delete stage.dataset.drawTool; }
    sayState();
    fit();
  }
  /** The bar brought up to date after the frame that found it out of date (the view asks in the middle of a frame). */
  function barSoon() {
    if (barDue) return;
    barDue = true;
    const run = () => { barDue = false; if (isOn()) { inkRow(); syncBar(); } };
    if (typeof queueMicrotask === 'function') queueMicrotask(run); else setTimeout(run, 0);
  }

  /** What stands in the way of a closed picture, said in the bar; and whether Solve has anything to do. */
  function gaps() {
    const { cur, set } = ui;
    if (!cur || !set) return null;
    const loop = !!(set.on && set.tc && set.tc.m > 1), g = gapsOf(parts.keep.folded(), set, ui.locate, loop);
    // (a cannon on a pattern where no way closes is not open: nothing can be done for it)
    const never = g.cannons.filter((c) => c.never).length, open = g.cannons.filter((c) => !c.closed && !c.never).length, closed = g.cannons.length - open - never;
    const seams = g.wheels.filter((w) => w.seam > 1e-9).length + g.beads.filter((b) => b.seam > 1e-9).length;
    return { loop, g, open, closed, never, seams, todo: open + seams, moving: g.cannons.length + g.wheels.length + g.beads.length + cur.items.filter((x) => x.type === 'pulse').length };
  }
  const NOT_KEPT = {
    none: 'This browser gives the page no place to keep a drawing: it lasts until the page is closed.',
    full: 'The browser\'s store for this page is full: this drawing lasts until the page is closed.',
    refused: 'The browser would not keep this drawing: it lasts until the page is closed.',
  };
  function sayState() {
    const why = ui.cur ? ui.cur.notKept || '' : '';
    lost.hidden = !why;
    if (why) lost.title = NOT_KEPT[why] || NOT_KEPT.refused; else lost.removeAttribute('title');
    if (ui.solving) return;
    const s = gaps();
    if (!s) { chip.textContent = ''; solveKey.hidden = true; rowState.hidden = lost.hidden; return; }
    const problem = loopProblem();
    if (problem) {
      solveKey.hidden = true;
      chip.textContent = 'No loop found';
      chip.title = problem;
      rowState.hidden = false;
      return;
    }
    solveKey.hidden = !s.todo;
    bar.dataset.loop = s.loop ? '1' : '0';
    if (!s.moving) chip.textContent = '';
    else if (s.never && !s.todo) chip.textContent = 'No cannon loop';
    else {
      const head = s.loop ? `loop ${DRAW_PERIOD} s` : 'free';
      chip.textContent = s.todo ? `${head} · gap ${gapText(s.g.worst)}` : s.closed ? `${head} · closed` : head;
    }
    chip.title = s.never && !s.todo ? 'This pattern has no translation that can return a ball to its cannon.' : '';
    rowState.hidden = !chip.textContent && solveKey.hidden && lost.hidden;
  }
  sizeIn.addEventListener('input', () => { chosen.sizePx = Number(sizeIn.value) || 6; acts.keepChosen(); syncBar(); });
  alphaIn.addEventListener('input', () => { chosen.alpha = clamp(Number(alphaIn.value) || 1, 0.05, 1); acts.keepChosen(); syncBar(); });
  undoKey.addEventListener('click', acts.undo);
  redoKey.addEventListener('click', acts.redo);
  clearKey.addEventListener('click', acts.clear);
  solveKey.addEventListener('click', () => { parts.solve(); });

  return {
    sync: syncBar, soon: barSoon, inks: inkRow, fit, sayState, shut, gaps, chip, solveKey,
    sliders: () => { sizeIn.value = String(chosen.sizePx); alphaIn.value = String(chosen.alpha); },
    told: () => ({ chip: chip.textContent, solveShown: !solveKey.hidden, fit: bar.dataset.fit || '', pop, notKeptShown: !lost.hidden && !rowState.hidden }),
  };
}
