// The controls. Each reads the state and hands a patch to change(); sync() brings them all up to date.
import { el, neighbor, refresh } from '../mini/ui/elements.js';
import { wheelSlide } from '../src/wheel-slide.js';
import { pad } from './pad.js';
import { predict, rateOf } from './predict.js';
import { inOrbiflow, most, preset, presetOf, presets, speeds, surfaces } from './settings.js';
import { why } from './sixty.js';
import { framed } from './unlock.js';

const round = (x, digits = 0) => (+x.toFixed(digits)).toLocaleString('en', { maximumFractionDigits: digits });
const percent = (x) => Math.round(100 * x) + '%';
const frames = (x) => round(x, 2) + (x === 1 ? ' frame' : ' frames');

/** A row of keys of which one is down. */
function keys(label, options, read, write, more = {}) {
  const key = ([value, text, props]) =>
    el('button', ...[text].flat(), { role: 'radio', ariaChecked: () => String(read() === value), onclick: () => write(value), ...props });
  return el('div.keys', { role: 'radiogroup', ariaLabel: label, ...more }, ...options.map(key));
}
/** A name, a slider and its value. The slider runs over [low, high] in even steps of what `to` makes of a value. */
function slider(label, [low, high, step], read, write, show, { title = '', off, to = (x) => x, from = (x) => x } = {}) {
  const input = el('input', {
    type: 'range',
    ...{ min: low, max: high, step, title },
    ariaLabel: label,
    value: () => to(read()),
    disabled: () => !!off?.(),
    ariaValueText: () => show(read()),
    oninput: () => write(from(+input.value)),
  });
  const row = el('label.row', el('span', label), input, el('output', () => show(read())));
  wheelSlide(input, { over: row });
  return row;
}

/** `at` gives the numbers of the moment, `find` starts and stops the finder, and `again` loads the page anew for 120 Hz. */
export function panel(state, change, live, { at, find, again }) {
  let report = {};
  const hz = () => live.hz();
  const shutter = () => state[state.side];
  const set = (patch) => change({ [state.side]: { ...shutter(), ...patch } });
  const blurNow = (side) => at(side).blur;

  /** What a side is, in a few words. */
  function spell(side) {
    const { gap, follow, crisp, layer, ...it } = state[side];
    const like = presetOf(state[side]);
    if (like?.id === 'today') return like.name;
    const more = [gap && `gap ${gap} px`, follow && `past the dot ${percent(follow)}`, crisp && `crisp ${percent(crisp)}`, layer && `sharp ${percent(layer)}`];
    const blur = typeof it.blur === 'number' ? (it.blur ? frames(it.blur) : 'No blur') : presets.find((p) => p.blur === it.blur).name;
    return [round(rateOf(it, hz())) + ' fps', like?.name ?? blur, ...(like ? [] : more.filter(Boolean))].join(' · ');
  }

  // ---- what moves

  const log = (x) => 1000 * (Math.log(x / speeds[0]) / Math.log(speeds[1] / speeds[0]));
  const speed = slider('Speed', [0, 1000, 1], () => state.speed, (speed) => change({ speed: +speed.toPrecision(2) }), (v) => round(v) + ' px/s', {
    to: log,
    from: (x) => speeds[0] * (speeds[1] / speeds[0]) ** (x / 1000),
    title: 'How fast the dot goes, in CSS pixels a second',
  });
  const what = el(
    'div.two',
    keys('Picture', [[false, 'Jets'], [true, 'Lines']], () => state.lines, (lines) => change({ lines })),
    keys('Symmetry', surfaces.map(({ sig, name }) => [sig, name]), () => state.sig, (sig) => change({ sig })),
  );

  // ---- the shutter of a side

  const tab = (side) => [side, [el('b', side.toUpperCase()), el('span', () => spell(side))], { className: side }];
  const tabs = keys('Side to change', [tab('a'), tab('b')], () => state.side, (side) => change({ side, ...(state.view !== 'both' && { view: side }) }), { className: 'keys tabs' });
  const slow = () => (hz() < 100 ? 'off' : '');
  const rate = keys(
    'Frames a second',
    [
      [120, '120 fps', { className: slow, title: 'If it looks like 60, turn Low Power Mode off, and stop what moves on a second screen.' }],
      [60, '60 fps'],
      [30, '30 fps', { hidden: () => hz() > 100 && shutter().rate !== 30 }],
    ],
    () => shutter().rate,
    (rate) => set({ rate }),
  );
  const reason = () => (shutter().rate > hz() + 5 ? why({ hz: hz(), best: report.best, framed, screen, ua: navigator.userAgent, touches: navigator.maxTouchPoints }) : '');
  const slowly = el('p.note', { hidden: () => !reason() }, () => {
    const text = reason();
    if (/load the page again/.test(text)) return [text + ' ', el('button.link', 'Load', { onclick: () => again.flip('manual') })];
    if (/in full screen/.test(text) && document.fullscreenEnabled) return [text + ' ', el('button.link', 'Full screen', { onclick: () => document.documentElement.requestFullscreen() })];
    if (/on its own/.test(text)) return [text + ' ', el('a', 'Open', { href: 'https://yaroslavvb.github.io/orbiflow/motion-blur-lab/' + location.hash, target: '_blank' })];
    return [text];
  });
  const starts = el(
    'div.keys.chips',
    { role: 'radiogroup', ariaLabel: 'Method' },
    ...presets.map(({ id, name }) =>
      el('button', name, {
        role: 'radio',
        ariaChecked: () => String(presetOf(shutter())?.id === id),
        onclick: () => change({ [state.side]: preset(id, shutter().rate) }),
      }),
    ),
  );
  const says = el('p.note', () => {
    const it = presetOf(shutter());
    if (it?.id === 'eye' && state.kind === 'slide' && state.dot === 'moves') return it.says + ' On a slide nothing does, so every frame is sharp.';
    if (it?.id === 'least') return it.says + (state.mine.length ? ' It goes by the numbers you found.' : ' It goes by a model until you find your own numbers.');
    return it?.says ?? 'Your own mix.';
  });
  const hundred = { to: (x) => 100 * x, from: (x) => x / 100 };
  const blur = slider('Blur', [0, 200, 5], () => blurNow(state.side), (blur) => set({ blur }), frames, {
    ...hundred,
    title: 'How far back a frame is blurred. 1 frame reaches from the last one to this one. More makes the ends soft.',
  });
  const gap = slider('Gap', [0, most.gap, 0.5], () => shutter().gap, (gap) => set({ gap }), (v) => round(v, 1) + ' px', {
    title: 'The blur stops this far short of the next copy, so slow parts stay sharp',
  });
  const side = el('section.side', tabs, rate, slowly, starts, says, blur, gap);

  // ---- what to expect of it

  const table = el('table');
  const words = (x) => (x < 1 ? 'none' : `${x < state.most ? 'faint' : 'strong'} ${round(x)}`);
  const hint = el('p.note.steady');
  const usual = () =>
    state.kind === 'spin'
      ? 'You can track one place of a wheel. “Sharp where I look” blurs only the others.'
      : 'While you track a slide there are no ghosts at any blur. Blur is for when your eye lets go.';
  const chart = pad({
    set: (speed, blur) => change({ speed, [state.side]: { ...shutter(), blur } }),
    hover(speed, blur) {
      if (speed === undefined) return (hint.textContent = usual());
      const p = predict({ ...state, speed, [state.side]: { ...shutter(), blur } }, state.side, hz(), live.look());
      hint.textContent = `${round(speed)} px/s, ${frames(blur)}: edge ${round(p.edge)} px, ghosts ${words(p.tracked)} tracked, ${words(p.still)} with eyes still.`;
    },
  });
  const expect = el('section', chart.node, hint, table);
  function tell() {
    const [a, b] = [at('a'), at('b')];
    const row = (name, title, read) => el('tr', { title }, el('th', name), el('td', read(a)), el('td', read(b)));
    table.replaceChildren(
      el('thead', el('tr', el('th', 'By a model'), el('th.a', el('b', 'A')), el('th.b', el('b', 'B')))),
      el(
        'tbody',
        row('Edge, eyes tracking', 'How wide a sharp edge gets on the retina of an eye that goes with it, on a fast screen', (p) => round(p.edge, p.edge < 10 ? 1 : 0) + ' px'),
        row('Ghosts, eyes tracking', 'In just-noticeable differences', (p) => words(p.tracked)),
        row('Ghosts, eyes still', `In just-noticeable differences. ${round(state.most)} and more are called strong.`, (p) => words(p.still)),
      ),
    );
    chart.draw(state, hz(), live.look(), at.curves);
    hint.textContent = usual();
  }

  // ---- the rest

  let open = false;
  const part = (label, key, high, title, off) =>
    slider(label, [0, high, 5], () => shutter()[key], (value) => set({ [key]: value }), percent, { ...hundred, title, off });
  const view = () =>
    el('button', 'Eye view', {
      title: 'Stops, and shows what your eye adds up over a tenth of a second (E)',
      ariaPressed: () => String(state.eye),
      onclick: () => change({ eye: !state.eye }),
    });
  const more = el(
    'section.side',
    { hidden: () => !open },
    el('div.keys.slim', view()),
    part('Past the dot', 'follow', 100, 'How much of the motion of the dot, or of your finger, is left out of the blur'),
    part('Crisp', 'crisp', 200, 'Sharpens the blur by what the screen will take from an eye that tracks'),
    part('Sharp on top', 'layer', 100, 'How much of the sharp picture lies over the blur'),
    slider('Direction', [0, 345, 15], () => state.angle, (angle) => change({ angle }), (v) => round(v) + '°', { off: () => state.kind === 'hand', title: '0 is to the right, 90 up. A wheel turns the other way from 105 to 255.' }),
  );
  const link = () => inOrbiflow(shutter(), blurNow(state.side), state);
  const copied = el('button', 'Copy link', {
    async onclick() {
      try {
        await navigator.clipboard.writeText(at.address());
        copied.textContent = 'Copied';
      } catch {
        copied.textContent = 'No clipboard here';
      }
      setTimeout(() => (copied.textContent = 'Copy link'), 1500);
    },
  });
  const last = el(
    'div.two',
    el('div.keys', el('button', () => (open ? 'Less' : 'More'), { ariaExpanded: () => String(open), onclick: () => ((open = !open), sync()) }), copied),
    el('div.keys', el('a.button', () => (link() ? 'Open in Orbiflow' : 'Not in Orbiflow yet'), {
      target: '_blank',
      className: () => 'button' + (link() ? '' : ' off'),
      live: () => {},
    })),
  );
  const opens = last.querySelector('a');

  const meter = el('button#meter', { title: 'Refreshes a second, and frames that came late. Press to count anew.', onclick: live.recount });
  const aside = el('aside', { ariaLabel: 'Settings' }, el('header', el('h1', 'Motion Blur Lab')), el('section', what, speed), side, expect, more, last);

  // ---- on the picture

  const tag = (side) => el(`div.tag.${side}`, el('b', side.toUpperCase()), el('span', () => spell(side)));
  const tags = { a: tag('a'), b: tag('b') };
  const icon = { play: 'M8 5v14l11-7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z', more: 'M4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4z' };
  const draw = (name) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    node.setAttribute('viewBox', '0 0 24 24');
    node.innerHTML = `<path d="${icon[name]}"/>`;
    return node;
  };
  const play = el('button.icon', () => draw(state.playing ? 'pause' : 'play'), {
    label: () => (state.playing ? 'Pause' : 'Play') + ' (Space)',
    disabled: () => state.kind === 'hand' && !state.playing,
    onclick: () => change({ playing: !state.playing }),
  });
  const bar = el(
    'nav#bar',
    { hidden: () => !!state.trial },
    keys('Sides', [['a', 'A'], ['both', 'Both'], ['b', 'B']], () => state.view, (view) => change({ view, ...(view !== 'both' && { side: view }) }), { className: 'keys wide' }),
    keys('Motion', [['slide', 'Slide'], ['spin', 'Spin'], ['hand', 'By hand']], () => state.kind, (kind) => change({ kind })),
    el('div.keys', el('button', () => (state.dot === 'moves' ? 'Dot moves' : 'Dot stays'), {
      title: 'Look at the dot. It goes along, or it stays and your eyes rest. (D)',
      ariaPressed: () => String(state.dot === 'moves'),
      onclick: () => change({ dot: state.dot === 'moves' ? 'stays' : 'moves' }),
    })),
    el('div.keys.wide', view()),
    el('div.keys', play),
    el('button.find', 'Find', el('span.wide', ' my numbers'), { title: 'Two presses at each of four speeds say how much blur your own eyes need', onclick: find.start }),
    el('button.icon.more', draw('more'), { label: 'Settings', ariaExpanded: () => String(!document.body.classList.contains('bare')), onclick: () => toggle() }),
  );
  const ask = el(
    'nav#ask',
    { hidden: () => !state.trial },
    el('span', () => (state.trial ? `${state.trial.round} of ${state.trial.rounds}` : '')),
    el('strong', () => (state.trial?.up ? 'Press when the ghosts are gone' : 'Look at the dot. Press when you see ghosts')),
    el('button.find', () => (state.trial?.up ? 'Gone' : 'Ghosts'), { onpointerdown: () => find.press(), onclick: (e) => e.detail || find.press() }),
    el('button', 'Stop', { onclick: find.stop }),
  );
  function toggle(on = document.body.classList.contains('bare')) {
    document.body.classList.toggle('bare', !on);
    sync();
  }
  document.querySelector('main').append(tags.a, tags.b, meter);
  document.body.append(aside, bar, ask);

  // The keyboard stays with the picture, whichever key the mouse presses.
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('button')) return;
    e.preventDefault();
    document.activeElement?.blur();
  });
  addEventListener('keydown', (e) => {
    const next = neighbor(e);
    if (next && e.target.closest('button')) {
      next.focus();
      next.click();
      return e.preventDefault();
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const on = e.target.closest?.('button, input, a');
    if (state.trial) {
      if (e.code === 'Escape') find.stop();
      else if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat && !on) find.press();
      else return;
      return e.preventDefault();
    }
    const nudge = (by) => set({ blur: Math.max(0, Math.min(most.blur, Math.round(10 * (blurNow(state.side) + by)) / 10)) });
    const faster = (by) => change({ speed: +(state.speed * 2 ** by).toPrecision(2) });
    const arrows = { ArrowUp: () => nudge(0.1), ArrowDown: () => nudge(-0.1), ArrowRight: () => faster(0.25), ArrowLeft: () => faster(-0.25) };
    const letters = {
      Space: () => play.disabled || play.click(),
      KeyA: () => change({ view: 'a', side: 'a' }),
      KeyB: () => change({ view: 'b', side: 'b' }),
      KeyS: () => change({ view: 'both' }),
      KeyD: () => change({ dot: state.dot === 'moves' ? 'stays' : 'moves' }),
      KeyE: () => change({ eye: !state.eye }),
      Escape: () => (state.eye ? change({ eye: false }) : toggle(false)),
    };
    const act = arrows[e.code] ?? (e.repeat ? null : letters[e.code]);
    if (!act || (on && (arrows[e.code] || e.code === 'Space'))) return;
    act();
    e.preventDefault();
  });

  let later;
  function sync() {
    for (const node of aside.querySelectorAll('section.side')) node.className = 'side ' + state.side;
    refresh(document.body);
    if (link()) opens.href = link();
    else opens.removeAttribute('href');
    place();
    // The model takes some milliseconds. Let the picture go first.
    clearTimeout(later);
    later = setTimeout(tell, 60);
  }
  /** Put the name of each side into a corner that is its own. */
  function place() {
    const look = live.look();
    const both = live.sides().length > 1;
    for (const side of ['a', 'b']) tags[side].hidden = !live.sides().includes(side);
    if (!look) return;
    const [x, y, r] = live.meet();
    const { size, lens } = look;
    for (const side of live.sides()) {
      const first = (side === 'a') !== state.swap;
      const { style } = tags[side];
      Object.assign(style, { left: '', right: '', top: '', bottom: '', transform: '' });
      if (both && r) {
        // Inside the ring, or in the corner outside of it.
        if (first) Object.assign(style, { left: lens[0] + 'px', top: lens[1] + r - 44 + 'px', transform: 'translateX(-50%)' });
        else Object.assign(style, { left: '12px', top: '12px' });
      } else if (!both || first) {
        const mine = !both || -size[0] * x - size[1] * y < 0;
        Object.assign(style, { [mine ? 'left' : 'right']: '12px', top: mine ? '12px' : '52px' });
      } else Object.assign(style, { [-size[0] * x + size[1] * y > 0 ? 'left' : 'right']: '12px', bottom: size[1] - 2 * lens[1] + 12 + 'px' });
    }
  }
  let written = '';
  function hear(news) {
    report = { ...report, ...news };
    const { skips = 0, scale = 1, best = 0 } = report;
    const text = `${round(hz())}${best > 1.5 * hz() ? ` of ${round(best)}` : ''} Hz · ${skips} ${skips === 1 ? 'skip' : 'skips'}` + (scale < 1 ? ` · ${percent(scale)} size` : '');
    if (text !== written) meter.textContent = written = text;
    if ('hz' in news && Object.keys(news).length === 1) sync();
  }
  /** How much of the picture the keys cover, the bar or what the finder asks in its place. */
  const foot = () => (getComputedStyle(bar).position === 'fixed' ? (bar.offsetHeight || ask.offsetHeight) + 22 : 0);
  return { sync, hear, toggle, foot };
}
