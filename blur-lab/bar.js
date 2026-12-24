// What stands on the picture: the keys under it, the names of the sides, the counter, and now and then a word.
import { el, refresh } from '../mini/ui/elements.js';
import { icon, keys } from './parts.js';
import { rateOf } from './predict.js';
import { methodOf } from './settings.js';
import { why } from './sixty.js';
import { framed } from './unlock.js';
import { nameOf, percent, round } from './words.js';

/** `lab` is what main.js joins. */
export function bar(lab) {
  const { state, live, change, find } = lab;
  let report = {}; // what the live picture told last

  // ---- the names of the sides

  /** What a side shows here, in a few words. */
  const spell = (side) => (methodOf(state[side])?.id === 'today' ? '' : round(rateOf(state[side], live.hz())) + ' fps · ') + nameOf(state[side]);
  const tag = (side) =>
    el('button.tag.' + side, el('b', side.toUpperCase()), el('span', () => spell(side)), {
      ariaPressed: () => String(state.view === side),
      onclick: () => change({ view: side, side }),
    });
  const tags = { a: tag('a'), b: tag('b') };
  // Two halves have a name each, in a corner that is its own. One alone has both names, and a press shows the other.
  const names = el('div', { className: () => (state.view === 'both' ? '' : 'pair'), hidden: () => !!state.trial }, tags.a, tags.b);
  function place() {
    const both = state.view === 'both';
    const [x, y, r] = live.meet();
    const { size, lens } = live.look();
    for (const side of ['a', 'b']) {
      const { style } = tags[side];
      Object.assign(style, { left: '', right: '', top: '', bottom: '', transform: '' });
      if (!both) continue;
      const first = (side === 'a') !== state.swap;
      if (r) {
        // Inside the ring, or in the corner outside of it.
        if (first) Object.assign(style, { left: lens[0] + 'px', top: lens[1] + r - 44 + 'px', transform: 'translateX(-50%)' });
        else Object.assign(style, { left: '12px', top: '12px' });
      } else if (first) {
        const mine = -size[0] * x - size[1] * y < 0;
        Object.assign(style, { [mine ? 'left' : 'right']: '12px', top: mine ? '12px' : '58px' });
      } else Object.assign(style, { [-size[0] * x + size[1] * y > 0 ? 'left' : 'right']: '12px', bottom: size[1] - 2 * lens[1] + 12 + 'px' });
    }
  }

  // ---- the counter, and what to know of the screen

  const meter = el('button#meter', { title: 'Refreshes a second, and frames that came late. Press to count anew.', onclick: live.recount });
  let written = '';
  function hear(news) {
    const other = news.best !== report.best;
    report = news;
    const { skips, scale, best } = news;
    const hz = live.hz();
    const text = `${round(hz)}${best > 1.5 * hz ? ` of ${round(best)}` : ''} Hz · ${skips} ${skips === 1 ? 'skip' : 'skips'}` + (scale < 1 ? ` · ${percent(scale)} size` : '');
    if (text !== written) meter.textContent = written = text;
    if (other) refresh(notice);
  }
  let reason; // why a side does not have the rate that it asks for, or does not look as fast
  let fastest;
  let closed = lab.memory.get('.closed');
  const acts = {
    load: () => el('button', 'Load', { onclick: lab.anew }),
    full: () => document.fullscreenEnabled && el('button', 'Full screen', { onclick: () => document.documentElement.requestFullscreen() }),
    open: () => el('a.button', 'Open', { href: lab.link(), target: '_blank' }),
  };
  const notice = el(
    'div.notice',
    {
      live() {
        const hz = live.hz();
        fastest = Math.max(...live.sides().map((side) => state[side].rate));
        reason = fastest > Math.min(60, hz + 5) ? why({ hz, best: report.best, framed, screen, ua: navigator.userAgent, touches: navigator.maxTouchPoints }) : null;
      },
      hidden: () => !reason || reason.says === closed || !!state.trial,
    },
    el('p', () => (reason ? reason.says + (live.hz() < fastest - 5 ? ` The numbers and Eye view are for ${fastest} fps all the same.` : '') : '')),
    el('div', () => [
      acts[reason?.act]?.() || '',
      el('button', 'Close', {
        onclick() {
          lab.memory.set((closed = reason.says), '.closed');
          refresh(notice);
        },
      }),
    ]),
  );
  /** What to do, or what this is. */
  function hint() {
    if (state.trial) return '';
    if (state.eye) return 'What your eye adds up in a tenth of a second';
    if (state.kind === 'hand') return state.playing || lab.dragged() ? '' : 'Drag the picture, or throw it';
    if (!lab.isNew || lab.touched()) return '';
    return state.view === 'both' ? 'Follow a white dot. Tap the picture to swap A and B' : `Follow a white dot. Tap the picture for ${state.view === 'a' ? 'B' : 'A'}`;
  }
  const words = el('p.hint', { hidden: () => !hint() }, hint);
  document.querySelector('main').append(names, meter, notice, words);

  // ---- the keys

  const isOpen = () => !document.body.classList.contains('bare');
  function toggle(on = !isOpen()) {
    document.body.classList.toggle('bare', !on);
    lab.memory.set(on ? 'open' : 'closed', '.panel');
    lab.sync();
  }
  /** Play or stop. Eye view stands, and from there it goes on. */
  const play = () => change({ playing: state.eye || !state.playing, eye: false });
  const plays = () => state.playing && !state.eye;
  const strip = el(
    'nav#bar',
    { hidden: () => !!state.trial },
    keys('Sides', [['a', 'A'], ['both', 'Both'], ['b', 'B']], () => state.view, (view) => change({ view, ...(view !== 'both' && { side: view }) }), { className: 'keys wide' }),
    keys('Motion', [['slide', 'Slide'], ['spin', 'Spin'], ['hand', 'By hand']], () => state.kind, (kind) => change({ kind })),
    el('div.keys', el('button', () => (state.dot === 'moves' ? 'Dot moves' : 'Dot stays'), {
      title: 'Look at the dot. It goes along, or it stays and your eyes rest. (D)',
      ariaPressed: () => String(state.dot === 'moves'),
      onclick: () => change({ dot: state.dot === 'moves' ? 'stays' : 'moves' }),
    })), // prettier-ignore
    el('div.keys.wide', el('button', 'Eye view', {
      title: 'Stops, and shows what your eye adds up in a tenth of a second (E)',
      ariaPressed: () => String(state.eye),
      onclick: () => change({ eye: !state.eye }),
    })), // prettier-ignore
    el('div.keys', el('button.icon', () => icon(plays() ? 'pause' : 'play'), { label: () => (plays() ? 'Pause' : 'Play') + ' (Space)', onclick: play })),
    el('button.find.wide', 'Find my numbers', { title: 'Two presses at each of four speeds say how much blur your own eyes need', onclick: find.start }),
    el('button#settings.icon', icon('settings'), { label: 'Settings', ariaExpanded: () => String(isOpen()), onclick: () => toggle() }),
  );
  // The keys of the finder stay where they are through all of its questions, for they are pressed without a look.
  const asks = (up) => {
    if (state.kind === 'spin') return up ? 'Follow the dot. Press when the ghosts are gone' : 'Follow the dot. Press when the rest shows ghosts';
    return up ? 'Look at the dot. Press when the ghosts are gone' : 'Look at the dot. Press when you see ghosts';
  };
  const isUp = () => !!state.trial?.up;
  const question = (up) => el('span', { style: () => (isUp() === up ? '' : 'visibility: hidden'), ariaHidden: () => String(isUp() !== up) }, () => asks(up));
  const ask = el(
    'nav#ask',
    { hidden: () => !state.trial },
    el('button', 'Stop', { onclick: find.stop }),
    el('span', () => (state.trial ? `${state.trial.round} of ${state.trial.rounds}` : '')),
    el('strong', question(false), question(true)),
    el('button.find', () => (isUp() ? 'Gone' : 'Ghosts'), {
      onpointerdown: find.press,
      ontouchstart: (e) => e.preventDefault(), // or the click would go to what lies here after the last question
      onclick: (e) => e.detail || find.press(),
    }),
  );
  document.body.append(strip, ask);

  function sync() {
    document.body.classList.toggle('asks', !!state.trial);
    for (const node of [names, notice, words, strip, ask]) refresh(node);
    place();
  }
  /** How much of the picture the keys cover, or those of the finder in their place. */
  const foot = () => (getComputedStyle(strip).position === 'fixed' ? (strip.offsetHeight || ask.offsetHeight) + 22 : 0);
  return { sync, hear, foot, toggle, play };
}
