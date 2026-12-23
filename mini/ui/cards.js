// What stands in the cards of the held keys: the pace and direction of Play, the
// places Centre can return to, and the settings of the view. A card is made once and
// stays, so what can change in it is a function. Each row remembers what it needs.
import './cards.css';
import { exactRate, roundRate } from '../clock.js';
import { bearingOf } from '../math.js';
import { motionName, namesOf, placeName } from '../names.js';
import { degrees, dial, slider } from './controls.js';
import { each, el, refresh } from './elements.js';
import { icon, nameTag } from './icons.js';

// A named place or motion. Its wall lights up under a mouse or the keyboard
// focus, never a touch.
function chip(preview, name, generator = -1, props) {
  const reached = () => key.matches(':focus-visible');
  const key = el('button', nameTag(name), props, {
    onpointerenter: (e) => e.pointerType !== 'touch' && !e.buttons && preview(generator),
    onpointerleave: (e) => e.pointerType !== 'touch' && !reached() && preview(-1),
    onfocus: () => reached() && preview(generator),
    onblur: () => preview(-1),
  });
  return key;
}

const paceStops = [0.25, 0.33, 0.5, 1, 2, 4, 8, 16];
const paceText = (n) => ({ 0.25: '¼', 0.33: '⅓', 0.5: '½' })[n] ?? String(n);
// The slider is logarithmic. Its unit is a factor of four.
const paceAt = (n) => Math.log2(exactRate(n)) / 2;
const paceScale = {
  name: 'Pace',
  min: -1,
  max: 2,
  step: 0.01,
  detent: 0,
  stops: paceStops.map(paceAt),
  near: 0.07,
};
function paceRows({ state, change }) {
  const pace = () => Math.abs(state.rate);
  function setPace(n) {
    const rate = roundRate(n * Math.sign(state.rate));
    if (rate !== state.rate) change({ rate });
  }
  const read = () => ({ ...paceScale, value: paceAt(pace()), text: paceText(pace()) });
  const stops = paceStops.map((n) =>
    el('button', paceText(n), {
      title: 'Pace ' + paceText(n),
      'data-rate': n,
      ariaPressed: () => pace() === n,
      onclick: () => setPace(n),
    }),
  );
  return [slider('pace', read, (x) => setPace(4 ** x)), el('div#pace-stops.keys.stops', ...stops)];
}

// The dial shows the bearing of the selected path, and can set any other. The rim has
// the compass and, on a flat surface, the axes of its generators.
function directionDial({ state, eye, follow }) {
  function ticks() {
    const { kind, generators } = state.scene;
    const axes = generators.flatMap(({ what: { axis } }) => {
      if (kind !== 'E' || !axis) return [];
      const angle = degrees(bearingOf([axis[1], -axis[0]]));
      return [angle, degrees(angle + 180)];
    });
    return [...new Set([0, 45, 90, 135, 180, 225, 270, 315, ...axes])];
  }
  const read = () => ({ angle: eye.bearing(), inherited: state.path.bearing == null, ticks: ticks() });
  function aim(angle) {
    const dir = String(degrees(angle));
    if (dir !== state.dir) follow(dir);
  }
  return dial('direction', 'Direction', read, aim);
}
// The named motions to follow. Only a sphere spins as a whole.
function pathList({ state, preview, follow }) {
  function ways(paths) {
    const { scene } = state;
    const names = namesOf(scene, scene.generators);
    const nameOf = ({ place, generator, id, name }) =>
      place
        ? placeName(place)
        : (names[generator] ?? (id === 'glide' ? motionName(id) : { parts: [{ text: name }] }));
    return paths
      .filter((p) => p.id !== 'spin' || scene.kind === 'S')
      .map((p) =>
        chip(preview, nameOf(p), p.generator, {
          label: p.name,
          'data-way': p.id,
          ariaPressed: () => state.dir === p.id,
          onclick: () => follow(state.dir === p.id ? null : p.id),
        }),
      );
  }
  const list = each(() => state.scene.paths, ways);
  return el('div#paths.keys.options.grow', list);
}
export function playCard(viewer) {
  const { state, change } = viewer;
  const reverse = el('button#reverse', 'Reverse', {
    ariaPressed: () => state.rate < 0,
    onclick: () => change({ rate: -state.rate }),
  });
  return el(
    'div',
    ...paceRows(viewer),
    el('div.heading.caption.row.muted', el('span', 'Direction'), reverse),
    el('div.side-by-side', directionDial(viewer), pathList(viewer)),
  );
}

// The same places stand in two cards. The view settings begin with a way
// back to none.
export function placeList({ state, preview }, choose, home) {
  const radio = (id) => ({
    role: 'radio',
    'data-place': id ?? '',
    ariaChecked: () => state.placeId === id,
    onclick: () => choose(state.placeId === id ? null : id),
  });
  const none = el('button#default-centre', icon('center'), { label: 'Default centre' }, radio(null));
  const key = (place) =>
    chip(preview, placeName(place), place.generator, {
      ...radio(place.id),
      className: 'place',
      label: place.label,
    });
  const keys = (places) => [...(home ? [none] : []), ...places.map(key)];
  const list = each(() => state.scene.places, keys);
  return el('div.keys.options', { role: 'radiogroup', ariaLabel: 'Centre' }, list);
}

const zoomStops = [0.5, 1, 2, 4, 8];
const zoomText = (z) => (z === 0.5 ? '½' : String(+z.toPrecision(2)));
const zoomScale = { name: 'Zoom', step: 0.01, detent: 0, stops: zoomStops.map(Math.log2), near: 0.072 };
function zoomRows({ state, eye, hand }) {
  const least = () => state.chart.least ?? 0.35;
  // The camera is the source of truth for the zoom. After a press the slider
  // shows where the short animation will end, until the next change.
  let target;
  function zoomTo(z) {
    target = z;
    refresh(row);
    target = null;
    hand.zoomTo(z);
  }
  function read() {
    const z = target ?? eye.view().zoom;
    const value = Math.log2(z);
    const min = Math.min(Math.log2(least()), Math.floor(value));
    const max = Math.max(3, Math.ceil(value));
    return { ...zoomScale, min, max, value, text: zoomText(z) };
  }
  const row = slider('zoom', read, (x) => zoomTo(2 ** x));
  const stops = zoomStops.map((z) =>
    el('button', zoomText(z), {
      title: 'Zoom ' + zoomText(z),
      'data-zoom': z,
      hidden: () => z < least(),
      onclick: () => zoomTo(z),
    }),
  );
  return [row, el('div#zoom-stops.keys.stops', ...stops)];
}
// The reach or pull of a chart that has one.
function settingRow({ state, change }) {
  function read() {
    const { setting } = state.chart;
    if (!setting) return null;
    const { own, value } = setting;
    const stop = { title: 'Surface default ' + own, detent: own, stops: [own], near: 0.1000001 };
    return { ...setting, ...stop, step: 0.05, text: String(+value.toFixed(2)) };
  }
  return slider('reach', read, (chartParam) => change({ chartParam }));
}
function shutterRow({ state, change }) {
  const read = () => ({ name: 'Shutter', min: 0, max: 100, value: state.shutter, text: state.shutter + '%' });
  return slider('shutter', read, (shutter) => change({ shutter }));
}
// Turns add up until the chart changes.
function turnDial({ state, hand }) {
  let chart;
  let turned = 0;
  function read() {
    if (chart !== state.chart.id) turned = 0;
    chart = state.chart.id;
    return { angle: turned, ticks: [0, 90, 180, 270] };
  }
  function turn(angle, step) {
    turned = angle;
    hand.turnBy((step * Math.PI) / 180);
  }
  return dial('turn', 'Turn', read, turn, true);
}
function chartList({ state, change }) {
  const keys = (charts) =>
    charts.map(({ id, name }) =>
      el('button#chart-' + id, icon(id), {
        label: name,
        'data-view': id,
        ariaPressed: () => state.chart.id === id,
        onclick: () => change({ chart: id }),
      }),
    );
  const list = each(() => state.charts, keys);
  return el('div#charts.keys.options', { ariaLabel: 'Projection' }, list);
}
export function viewCard(viewer) {
  const { state, lookAt } = viewer;
  return el(
    'div.view-settings',
    chartList(viewer),
    ...zoomRows(viewer),
    settingRow(viewer),
    shutterRow(viewer),
    el(
      'div.side-by-side',
      el('div', { hidden: () => !!state.chart.level }, el('span.caption.muted', 'Turn'), turnDial(viewer)),
      el('div.grow', el('span.caption.muted', 'Centre'), placeList(viewer, lookAt, true)),
    ),
  );
}
