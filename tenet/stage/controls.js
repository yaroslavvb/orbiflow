// controls.js — what stands beside a stage: rows of choices, and the deck that plays the film. The app and the tutorial
// use the same ones. They act on anything that has a state, set(), on() and a clock: a stage, or a figure that borrows one.
import { enhanceRange } from '../../src/vendor/folding/timeline.js';
import { wheelSlide } from '../../src/wheel-slide.js';
import { CHOICES, T, real, why } from './model.js';

const make = (tag, name, attrs = {}, ...kids) => { const e = document.createElement(tag); if (name) e.className = name; for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${d}"/>`; return s; };
const FORTH = 'M7 4.5v15l12.5-7.5z', BACK = 'M17 4.5v15L4.5 12z', PAUSE = 'M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z';

/** A few words beside a row's name: for a moment, or until what they were about has changed. */
export function brief(source) {
  const el = make('span', 'whynot', { role: 'status' });
  let quiet = 0;
  const say = (text = '') => { el.textContent = text; clearTimeout(quiet); if (text) quiet = setTimeout(say, 2600); };
  source.on((kind) => { if (kind === 'state') say(); });
  return { el, say };
}

/** A row of chips for one choice. A value this fluid cannot have is grey, and says why when it is pressed; so does a look that
 *  nothing in the part he looks at shows. Beside the fluid stands its law, and a word where no film with one sharp flow was found. */
export function choiceRow(source, key) {
  const { name, of, law } = CHOICES[key], chips = make('div', 'chips'), said = make('span', 'choicelaw'), note = brief(source), unsettled = make('span', 'unsettled');
  const row = make('div', 'choice', { role: 'group', 'aria-label': name }, make('span', 'choicename', { 'aria-hidden': 'true' }, name), chips, ...(law ? [said, unsettled] : []), note.el);
  const all = Object.entries(of).map(([value, text]) => {
    const b = make('button', 'chip', { type: 'button' }, text);
    b.onclick = () => {
      const no = why(source.state, key, value), was = source.state[key];
      if (!no && was !== value) source.set({ [key]: value });
      const same = (key === 'cue' || key === 'meet') && was !== value && source.alike?.({ [key]: was });
      note.say(no || (same ? 'Nothing here shows it' : ''));
    };
    chips.append(b);
    return [value, b];
  });
  const show = () => {
    const now = real(source.state, key);
    if (law) said.textContent = law[now];
    for (const [value, b] of all) { const no = why(source.state, key, value); b.setAttribute('aria-pressed', value === now); b.setAttribute('aria-disabled', !!no); b.title = no; }
  };
  source.on((kind) => { if (kind === 'state') show(); else if (law && kind === 'film' && source.verdict != null) unsettled.textContent = source.verdict; });
  show();
  return row;
}

/** A hand holds the film: it stands, and goes on when the hand lets go, unless he has set it going himself since. */
function holding(source) {
  let ran = false;
  source.on((kind) => { if (kind === 'play' && source.playing) ran = false; });
  return {
    hold() { if (source.playing) { source.pause(); ran = true; } },
    letGo() { if (!ran) return; ran = false; if (source.goOn) source.goOn(); else source.play(); },
  };
}

/** A finger or a pencil that comes down on a page or a list that glides stops it, and does nothing else. Chrome on Android tells the page of that
 *  press all the same. A page that is zoomed in glides in its window first, and only the window hears of it. The times are the events' own: a press
 *  may wait for a page that is busy. */
let slid = { at: -Infinity };
for (const one of [globalThis, globalThis.visualViewport]) one?.addEventListener?.('scroll', (e) => { slid = { at: e.timeStamp, by: e.target.contains ? e.target : document }; }, { capture: true, passive: true });
export const onlyStops = (e) => ['touch', 'pen'].includes(e.pointerType) && e.timeStamp - slid.at < 100 && slid.by.contains(e.target);

/** What a slider lies in. The hand on it goes by Orbiflow's own rule there: it takes the slider from anywhere along it, where Safari on an iPhone and
 *  an iPad gives a finger the knob alone, it does not make the knob jump, and a second finger does nothing. A page under it scrolls: a finger that
 *  goes up or down from here leaves the slider as it was (`undone` hears of it), and one that goes along it draws it, wherever it goes then. */
export function rail(bar, undone) {
  const el = make('span', 'rail', { 'data-scrub': '' }, bar);
  let hand = null; // which it is, what it found, where it came down, and whether it goes along the slider: that is seen after a few points
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.ctrlKey || onlyStops(e)) e.stopImmediatePropagation(); // the menu that opens swallows the release
    else if (!hand || e.isPrimary) { hand = { by: e.pointerId, found: bar.value, x: e.clientX, y: e.clientY }; bar.classList.add('byhand'); }
  });
  const byKeys = () => bar.classList.remove('byhand'); // the frame round it is for the keys that move it, and not for Cmd or Shift, or for a window that is left and comes back
  bar.addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key !== 'Shift') byKeys(); });
  bar.addEventListener('blur', () => { if (document.activeElement !== bar) byKeys(); });
  el.addEventListener('pointermove', (e) => {
    if (hand?.by !== e.pointerId || hand.along !== undefined) return;
    const x = Math.abs(e.clientX - hand.x), y = Math.abs(e.clientY - hand.y);
    if (Math.hypot(x, y) >= 5) hand.along = x > y;
  });
  el.addEventListener('touchmove', (e) => { if (hand?.along && e.cancelable) e.preventDefault(); }, { passive: false });
  for (const kind of ['pointerup', 'pointercancel']) el.addEventListener(kind, (e) => {
    if (hand?.by !== e.pointerId) return;
    const { found, along } = hand;
    hand = null;
    if (kind === 'pointerup' || along) return;
    if (bar.value !== found) { bar.value = found; bar.dispatchEvent(new Event('input', { bubbles: true })); }
    undone?.();
  });
  el.addEventListener('selectstart', (e) => e.preventDefault()); // Safari marks the words beside it otherwise, whatever the style says
  enhanceRange(bar);
  el.style.touchAction = ''; // the style sheet has it
  return el;
}

/** A part of the page along which the film's time lies, from the left to the right (`sideways`) or up. A press goes to its moment, and a mouse that
 *  is held there draws the film with it, beyond the edges too. So does a finger that goes sideways where the time does: one that goes up or down
 *  scrolls the page. */
export function scrubOn(el, source, sideways = false) {
  const hand = holding(source); let from = null, drawn = false, mouse = false; // where the hand came down and which it is, whether it draws the film by now, and whether it is a mouse
  const seek = (e) => { const { left, top, width, height } = el.getBoundingClientRect(); source.seek(T * Math.min(1, Math.max(0, sideways ? (e.clientX - left) / width : 1 - (e.clientY - top) / height))); };
  const draw = (e) => { drawn = true; hand.hold(); seek(e); };
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.ctrlKey || (from && !e.isPrimary)) return; // as on a rail; and a second finger draws nothing
    mouse = e.pointerType === 'mouse';
    if (mouse || sideways) from = { x: e.clientX, y: e.clientY, by: e.pointerId };
    if (mouse) { el.setPointerCapture(e.pointerId); draw(e); }
  });
  el.addEventListener('pointermove', (e) => { if (from?.by === e.pointerId && e.buttons & 1 && (drawn || Math.abs(e.clientX - from.x) >= Math.max(10, Math.abs(e.clientY - from.y)))) draw(e); });
  for (const kind of ['pointerup', 'pointercancel']) addEventListener(kind, (e) => { if (from?.by === e.pointerId) { from = null; drawn = false; hand.letGo(); } });
  el.addEventListener('touchmove', (e) => { if (drawn && e.cancelable) e.preventDefault(); }, { passive: false }); // the page stays where it is meanwhile
  el.addEventListener('click', (e) => { if (!mouse) seek(e); }); // a mouse has been there already; and one that is let go elsewhere clicks here too
  el.addEventListener('selectstart', (e) => e.preventDefault());
}

/** The deck: play backward, play forward (the way the film runs now, the key pauses it), and the film's time to drag, or to slide with two
 *  fingers. A hand on the bar holds the film. */
export function deck(source) {
  const back = make('button', 'deckkey', { type: 'button' }), forth = make('button', 'deckkey', { type: 'button' }), time = make('span', 'decktime', { 'aria-hidden': 'true' }); // the bar says it to whoever does not see it
  const bar = make('input', 'deckbar', { type: 'range', min: 0, max: T, step: 'any', 'aria-label': 'Time in the film' }), along = rail(bar, () => { if (wished) source.goOn(); }), box = make('div', 'deck', { role: 'group', 'aria-label': 'Film' }, back, forth, along, time);
  const runs = () => (source.playing ? source.way ?? source.state.dir : 0);
  let was = 0, since = -Infinity; // how the film ran before it turned round, stopped or started without these keys, once or twice within a moment, and when it last did
  const press = (dir) => () => {
    const now = runs(), meant = performance.now() - since < 300 ? was : now; // a hand that was on its way then means the keys as they were
    if (meant === dir) source.pause();
    else if (now !== dir) { source.set({ dir }); source.play(); } // set, though it may be so already: the film may be on its way back
    since = -Infinity;
  };
  back.onclick = press(-1); forth.onclick = press(1);
  let own = false; // it is the knob that asks: it stays under the hand
  bar.oninput = () => { own = true; source.seek(+bar.value); own = false; };
  const hand = holding(source); let by = null, wished = false; // the finger that holds the bar: it still does when another one leaves the page; and whether a figure without the stage would have played
  box.addEventListener('pointerdown', () => { if (by === null) wished = source.wants; }, true);
  along.addEventListener('pointerdown', (e) => { if (by === null || e.isPrimary) { by = e.pointerId; hand.hold(); } });
  for (const kind of ['pointerup', 'pointercancel']) addEventListener(kind, (e) => { if (by === null || by === e.pointerId) { by = null; hand.letGo(); } });
  wheelSlide(bar, { over: box, onStart: hand.hold }); bar.addEventListener('change', hand.letGo);
  let seen = '';
  const show = () => {
    const now = runs(), text = source.now.toFixed(1);
    if (seen !== text) { seen = text; time.textContent = `${text} s`; bar.setAttribute('aria-valuetext', `${text} seconds`); }
    if (!own) bar.value = source.now;
    bar.style.setProperty('--at', `${(100 * source.now) / T}%`);
    if (box.dataset.now === String(now)) return;
    if (box.dataset.now) { const t = performance.now(); if (t - since >= 300) was = +box.dataset.now; since = t; }
    box.dataset.now = now;
    for (const [b, dir, d, name] of [[back, -1, BACK, 'Play backward'], [forth, 1, FORTH, 'Play forward']]) { const on = now === dir; b.replaceChildren(icon(on ? PAUSE : d)); b.setAttribute('aria-label', on ? 'Pause' : name); b.title = on ? 'Pause' : name; b.classList.toggle('on', on); }
  };
  source.on(show);
  show();
  return box;
}
