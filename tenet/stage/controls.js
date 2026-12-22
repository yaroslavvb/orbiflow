// controls.js — what stands beside a stage: rows of choices, and the deck that plays the film. The app and the tutorial
// use the same ones. They act on anything that has a state, set(), on() and a clock: a stage, or a figure that borrows one.
import { CHOICES, T, real, why } from './model.js';

const make = (tag, name, attrs = {}, ...kids) => { const e = document.createElement(tag); if (name) e.className = name; for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${d}"/>`; return s; };
const FORTH = 'M7 4.5v15l12.5-7.5z', BACK = 'M17 4.5v15L4.5 12z', PAUSE = 'M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z';

/** A row of chips for one choice. A value this fluid cannot have is grey, and says why when it is pressed.
 *  @param {object} o  { only: the values to offer; name: whether the row shows its name } */
export function choiceRow(source, key, { only = Object.keys(CHOICES[key].of), name = true } = {}) {
  const { name: title, of, law } = CHOICES[key], chips = make('div', 'chips'), said = law ? [make('span', 'choicelaw')] : [], note = make('span', 'whynot', { role: 'status' });
  const row = make('div', 'choice', { role: 'group', 'aria-label': title }, ...(name ? [make('span', 'choicename', { 'aria-hidden': 'true' }, title)] : []), chips, ...said, note);
  let quiet = 0;
  const all = only.map((value) => {
    const b = make('button', 'chip', { type: 'button' }, of[value]);
    b.onclick = () => {
      const no = why(source.state, key, value);
      note.textContent = no; clearTimeout(quiet);
      if (no) quiet = setTimeout(() => { note.textContent = ''; }, 2600); else source.set({ [key]: value });
    };
    chips.append(b);
    return [value, b];
  });
  const show = () => { const now = real(source.state, key); if (law) said[0].textContent = law[now]; for (const [value, b] of all) { const no = why(source.state, key, value); b.setAttribute('aria-pressed', value === now); b.setAttribute('aria-disabled', !!no); b.title = no; } };
  source.on((kind) => { if (kind === 'state') show(); });
  show();
  return row;
}

/** The deck: play backward, play forward (the one that runs pauses), and the film's time to drag. A hand on the bar holds the film. */
export function deck(source) {
  const back = make('button', 'deckkey', { type: 'button' }), forth = make('button', 'deckkey', { type: 'button' }), time = make('output', 'decktime');
  const bar = make('input', 'deckbar', { type: 'range', min: 0, max: T, step: 0.01, 'aria-label': 'Time in the film' }), box = make('div', 'deck', { role: 'group', 'aria-label': 'Film' }, back, forth, bar, time);
  const press = (dir) => () => {
    if (source.playing && source.state.dir === dir) return source.pause();
    if (source.state.dir !== dir) source.set({ dir });
    source.play();
  };
  back.onclick = press(-1); forth.onclick = press(1);
  bar.oninput = () => source.seek(+bar.value);
  let ran = false;
  bar.addEventListener('pointerdown', () => { ran = source.playing; if (ran) source.pause(); });
  for (const kind of ['pointerup', 'pointercancel']) addEventListener(kind, () => { if (ran) { ran = false; source.play(); } });
  let seen = '';
  const show = () => {
    const now = source.playing ? source.state.dir : 0, text = source.now.toFixed(1);
    if (seen !== text) { seen = text; time.textContent = `${text} s`; bar.setAttribute('aria-valuetext', `${text} seconds`); }
    if (document.activeElement !== bar || source.playing) bar.value = source.now;
    bar.style.setProperty('--at', `${(100 * source.now) / T}%`);
    if (box.dataset.now === String(now)) return;
    box.dataset.now = now;
    for (const [b, dir, d, name] of [[back, -1, BACK, 'Play backward'], [forth, 1, FORTH, 'Play forward']]) { const on = now === dir; b.replaceChildren(icon(on ? PAUSE : d)); b.setAttribute('aria-label', on ? 'Pause' : name); b.title = on ? 'Pause' : name; b.classList.toggle('on', on); }
  };
  source.on(show);
  show();
  return box;
}
