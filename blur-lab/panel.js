// The panel: the speed, a table of what the sides and the methods give, and sliders for all that lies between.
import { el, refresh } from '../mini/ui/elements.js';
import { isBack, wheel } from './motion.js';
import { pad } from './pad.js';
import { icon, keys, slider } from './parts.js';
import { askedOf, limitOf, passes, sharpest, strong } from './predict.js';
import { inOrbiflow, methodOf, methods, most, speeds, speedScale, surfaces } from './settings.js';
import { openIn } from './shutter.js';
import { frames, ghosts, nameOf, percent, round } from './words.js';

const help = 'https://github.com/yaroslavvb/orbiflow/tree/main/blur-lab#readme';

/** `lab` is what main.js joins. */
export function panel(lab) {
  const { state, live, model, used, change } = lab;
  const shutter = () => state[state.side];
  const set = (patch) => change({ [state.side]: { ...shutter(), ...patch } });
  const hold = () => {
    const { speed, angle, a, b, auto } = state;
    return () => change({ speed, angle, a, b, auto });
  };
  const line = () => passes(state, state.speed); // of the ghosts, over which they are strong
  const lost = () => state.speed > limitOf(state, live.look()); // no eye keeps up

  // ---- the numbers

  let rows = []; // the methods that are for this motion
  let stars = {}; // the best of them, for an eye that tracks and for one that may rest as well

  /** The numbers of a shutter in three cells. They stay until there are new ones. */
  function cells(read, id) {
    let it;
    const eyes = (which) =>
      el('span', { className: () => (which === 'tracked' && lost() ? 'lost' : '') }, () => {
        if (!it) return '';
        const best = id && stars[which] === id && !(which === 'tracked' && lost());
        return [best ? el('i', '★') : '', el(strong(it[which], line()) ? 'em' : 'span', ghosts(it[which], line()))];
      });
    return [{ live: () => (it = (read() && model.of(read())) ?? it) }, el('span', () => it?.edge.toFixed(1) ?? ''), eyes('tracked'), eyes('still')];
  }
  const detail = (side) => {
    const { rate, blur, follow } = state[side];
    const now = [isNaN(blur) && 'blur ' + round(used[side].blur, 2), isNaN(follow) && 'past ' + percent(used[side].follow)];
    return [round(askedOf({ rate }, live.hz())) + ' fps', ...now.filter(Boolean)].join(' · ');
  };
  const sideRow = (side) =>
    el(
      'button.line.tab.' + side,
      {
        role: 'radio',
        ariaChecked: () => String(state.side === side),
        onclick: () => change({ side, ...(state.view !== 'both' && { view: side }) }),
        'data-says': `What you pick and slide below goes to side ${side.toUpperCase()}.`,
      },
      el('span.name', el('b', side.toUpperCase()), el('span', el('span', () => nameOf(state[side])), el('small', () => detail(side)))),
      ...cells(() => state[side]),
    );
  const methodRow = ({ id, name, says }) => {
    const row = () => rows.find((m) => m.id === id);
    return el(
      'button.line',
      { role: 'radio', ariaChecked: () => String(methodOf(shutter())?.id === id), hidden: () => !row(), onclick: () => change({ [state.side]: row().shutter }), 'data-says': says },
      el('span.name', name),
      ...cells(() => row()?.shutter, id),
    );
  };
  const table = el(
    'section',
    el(
      'div.line.head',
      el('span', 'By a model', { 'data-says': 'Nobody’s eye was asked, and a panel with slow pixels shows wider edges.' }),
      el('span', 'Edge', el('br'), 'px', { 'data-says': 'How wide a sharp edge gets for an eye that tracks it. Less is sharper.' }),
      el('span', 'Ghosts', el('br'), 'tracking', {
        'data-says': () => `Ghosts while your eye tracks. Over ${round(line(), 1)} is marked.` + (lost() ? ' This speed is hard to track.' : ''),
      }),
      el('span', 'Ghosts', el('br'), 'eye still', { 'data-says': () => `Ghosts while your eye rests and the picture goes by. Over ${round(line(), 1)} is marked.` }),
    ),
    el('div.list', { role: 'radiogroup', ariaLabel: 'Side to change' }, sideRow('a'), sideRow('b')),
  );
  const rate = keys(
    'Frames a second',
    [
      [120, '120 fps', { className: () => (live.hz() < 100 ? 'off' : ''), 'data-says': 'If this looks like 60, turn Low Power Mode off, and stop what moves on a second screen.' }],
      [60, '60 fps', { 'data-says': 'On a 120 Hz screen every frame stands for two refreshes, as on a 60 Hz one.' }],
      [30, '30 fps', { hidden: () => live.hz() > 100 && shutter().rate !== 30, 'data-says': 'Every frame stands for two refreshes of a 60 Hz screen.' }],
    ],
    () => shutter().rate,
    (rate) => set({ rate }),
  );
  const legend = el(
    'div.legend',
    el('span', '★ sharpest', el('br'), 'without ghosts', { 'data-says': 'Left for an eye that tracks, right for one that may rest as well.' }),
    el('button', 'Forget', { hidden: () => !state.mine.length, onclick: () => change({ mine: [] }), 'data-says': 'The line goes by the numbers you found. This brings back that of a model.' }),
  );
  const list = el('div.list', { role: 'radiogroup', ariaLabel: 'Method' }, ...methods.map(methodRow));

  // ---- the sliders

  const hundred = { to: (x) => 100 * x, from: (x) => x / 100, hold };
  const needs = () => (used[state.side].blur ? '' : 'needs blur');
  const part = (label, key, high, says, more = {}) =>
    slider(label, [0, high, 5], { read: () => used[state.side][key], write: (x) => set({ [key]: x }), show: percent, ...hundred, says, ...more });
  const speed = slider('Speed', [0, 1000, 5], {
    ...{ read: () => state.speed, write: (speed) => change({ speed }), show: (v) => round(v) + ' px/s', hold },
    ...{ to: (v) => 1000 * speedScale.to(v), from: (x) => speedScale.from(x / 1000) },
    says: () => (state.kind === 'spin' ? `The dot goes round ${round(state.speed / (2 * Math.PI * wheel * live.look().rim), 2)} times a second.` : 'How far the dot goes in a second.'),
  });
  const sliders = el(
    'section',
    part('Blur', 'blur', 100 * most.blur, 'How far back a frame is blurred. 1 reaches to the last one, and more makes the ends soft.', { show: frames }),
    part('Crisp', 'crisp', 200, 'Sharpens a frame by what the screen will take from an eye that tracks. Edges can get rims.'),
    part('Past the dot', 'follow', 100, 'How much of the motion of the dot, or of your finger, is left out of the blur.', { idle: () => (state.dot === 'stays' ? 'dot stays' : '') }),
  );
  const spins = () => state.kind === 'spin';
  const more = el(
    'section',
    { hidden: true },
    slider('Gap', [0, most.gap, 0.5], { read: () => shutter().gap, write: (gap) => set({ gap }), show: (v) => round(v, 1) + ' px', idle: needs, hold, says: 'The blur stops this far short of the next copy, so slow parts stay sharp.' }),
    part('Sharp on top', 'layer', 100, 'How much of the sharp picture lies over the blur.', { idle: needs }),
    slider('Direction', [0, 345, 15], {
      ...{ read: () => state.angle, write: (angle) => change({ angle }), show: (v) => round(v) + '°', hold },
      ...{ idle: () => (state.kind === 'hand' ? 'by hand' : ''), hidden: spins, says: '0 is to the right, 90 up.' },
    }),
    keys('Direction', [[false, 'Clockwise'], [true, 'The other way']], () => isBack(state.angle), (back) => change({ angle: back ? 180 : 0 }), { hidden: () => !spins() }),
  );

  // ---- the map

  const map = pad({
    now: () => ({ state, look: live.look(), sides: Object.fromEntries(['a', 'b'].map((side) => [side, { blur: used[side].blur, rate: askedOf(state[side], live.hz()), curve: model.enough(state[side]) }])) }),
    set: (speed, blur) => change({ speed, [state.side]: { ...shutter(), blur } }),
    hover(speed, blur) {
      over = speed && [speed, { ...shutter(), blur }];
      lab.consider(over);
      tell();
    },
    hold,
  });
  map.node.setAttribute('data-says', 'Press to set the speed and the blur.');
  let over; // what the pointer is on there
  const seen = () => {
    const [speed, it] = over;
    const now = model.of(it, speed);
    const start = `${round(speed)} px/s, ${frames(it.blur)}: `;
    if (!now) return start + '…';
    const [tracked, still] = [now.tracked, now.still].map((x) => ghosts(x, passes(state, speed)).replace('–', '0'));
    return start + `edge ${now.edge.toFixed(1)} px, ghosts ${tracked} tracking and ${still} with the eye still.`;
  };

  // ---- the rest

  const what = el(
    'section.two',
    keys('Picture', [[false, 'Jets'], [true, 'Lines']], () => state.lines, (lines) => change({ lines })),
    keys('Symmetry', surfaces.map(({ sig, name }) => [sig, name]), () => state.sig, (sig) => change({ sig })),
  );
  const slim = el(
    'section.slim',
    keys('Sides', [['a', 'A'], ['both', 'Both'], ['b', 'B']], () => state.view, (view) => change({ view, ...(view !== 'both' && { side: view }) })),
    el('div.keys', el('button', 'Eye view', { ariaPressed: () => String(state.eye), onclick: () => change({ eye: !state.eye }), 'data-says': 'Stops, and shows what your eye adds up in a tenth of a second.' })),
    el('div.keys', el('button', 'Find my numbers', { onclick: lab.find.start })),
  );
  const copy = el('button', 'Copy link', {
    async onclick() {
      const link = lab.link();
      try {
        await navigator.clipboard.writeText(link);
        said = 'Copied. It opens this view.';
      } catch {
        said = el('input', { value: link, readOnly: true, ariaLabel: 'Link to this view' });
      }
      tell();
      said.select?.();
    },
    'data-says': 'A link to all of this as it is set now.',
  });
  const there = () => inOrbiflow(shutter(), used[state.side].blur, state, { look: live.look(), hub: live.hub() });
  const orbiflow = el('a.button', () => (there() ? 'Open in Orbiflow' : 'Not in Orbiflow'), {
    target: '_blank',
    className: () => 'button' + (there() ? '' : ' off'),
    live: () => (there() ? (orbiflow.href = there().href) : orbiflow.removeAttribute('href')),
    'data-says': () => there()?.says ?? 'Orbiflow has the blur, from 60 fps on, but no crisp, no gap and nothing past the dot.',
  });
  const last = el(
    'div.keys.last',
    el('button', () => (more.hidden ? 'More' : 'Less'), {
      ariaExpanded: () => String(!more.hidden),
      onclick() {
        more.hidden = !more.hidden;
        sync();
        more.scrollIntoView({ block: 'nearest' });
      },
    }),
    copy,
    orbiflow,
  );

  // ---- a word on what is under the pointer or the finger, or else on the method

  let said; // what has just been told
  let pointed;
  const note = el('p.note', () => said ?? (over && seen()) ?? pointed?.dataset.says ?? about());
  const tell = () => refresh(note);
  function about() {
    const it = methodOf(shutter());
    const point = model.of(shutter())?.point;
    if (!it) return 'Your own mix.';
    if (point && !point[2]) return openIn(shutter()) === 'follow' ? 'Here even all of 2 frames shows ghosts to an eye that rests.' : 'Even 2 frames leave ghosts at this speed.' + (model.isFlat() ? '' : ' “Sharp where I look” has fewer while you track.');
    if (it.id === 'today') return it.says + (model.rateFor(state.side) > 60 ? ' The other rows are for 120 fps.' : '');
    return it.says + (openIn(shutter()) && state.mine.length ? ' It goes by the numbers you found.' : '');
  }
  function point(target) {
    pointed = target?.closest('[data-says]');
    if (pointed) said = undefined;
    tell();
  }
  const node = el(
    'aside',
    {
      ariaLabel: 'Settings',
      onpointerover: (e) => e.pointerType !== 'touch' && point(e.target),
      onpointerdown: (e) => point(e.target),
      onfocusin: (e) => point(e.target),
      onpointerleave: (e) => e.pointerType !== 'touch' && point(null),
    },
    el('header', el('h1', 'Motion Blur Lab'), el('a.button.icon', '?', { href: help, target: '_blank', ariaLabel: 'How it works', 'data-says': 'How it works, and what to expect.' }), el('button.icon', icon('again'), { ariaLabel: 'Start over', onclick: lab.restart, 'data-says': 'Start over. The numbers you found stay.' })),
    el('div.scroll', el('section', speed), slim, table, el('section', el('div.rates', rate, legend), list), note, sliders, map.node, what, more, last),
  );
  document.body.append(node);

  let later;
  function sync() {
    rows = model.rows();
    const known = rows.map(({ shutter }) => model.of(shutter));
    if (known.every(Boolean)) {
      const { tracked, still } = sharpest(known, line());
      stars = { tracked: rows[tracked]?.id, still: rows[still]?.id };
    }
    node.dataset.side = state.side;
    refresh(node);
    // The map has the most to draw, so it goes along a bit slower.
    later ??= setTimeout(() => {
      later = undefined;
      map.draw();
    }, 60);
  }
  /** What the finder has found: points [speed, blur]. */
  function found(points) {
    const all = (i, show) => new Intl.ListFormat('en').format(points.map((p) => show(p[i]))).replace(', and', ' and');
    said = `At ${all(0, round)} px/s you needed ${all(1, (x) => round(x, 1))} frames.`;
    tell();
  }
  return { sync, found };
}
