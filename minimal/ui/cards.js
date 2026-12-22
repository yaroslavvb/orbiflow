// What stands in the card of each held key: the pace and direction of Play,
// the places Centre can return to, and the settings of a projection.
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

export function paceCard({ state, eye, preview, follow, change }) {
  const pace = () => Math.abs(state.rate);
  function setPace(n) {
    const rate = roundRate(n * Math.sign(state.rate));
    if (rate !== state.rate) change({ rate });
  }
  const stops = paceStops.map((n) =>
    el('button', paceText(n), {
      title: 'Pace ' + paceText(n),
      'data-rate': n,
      ariaPressed: () => pace() === n,
      onclick: () => setPace(n),
    }),
  );
  const reverse = el('button#path-reverse', 'Reverse', {
    ariaPressed: () => state.rate < 0,
    onclick: () => change({ rate: -state.rate }),
  });

  // The compass and, on a flat surface, the axes of its generators.
  function ticks() {
    const { kind, generators } = state.scene;
    const axes = generators.flatMap(({ what: { axis } }) => {
      if (kind !== 'E' || !axis) return [];
      const angle = degrees(bearingOf([axis[1], -axis[0]]));
      return [angle, degrees(angle + 180)];
    });
    return [...new Set([0, 45, 90, 135, 180, 225, 270, 315, ...axes])];
  }
  function aim(angle) {
    const dir = String(degrees(angle));
    if (dir !== state.dir) follow(dir);
  }
  // The named motions to follow. Only a sphere spins as a whole.
  function ways(paths) {
    const { scene } = state,
      names = namesOf(scene, scene.generators);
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
  const compass = () => ({
    angle: eye.direction(),
    inherited: state.path.bearing == null,
    ticks: ticks(),
  });
  const list = each(() => state.paths, ways);

  return el(
    'div',
    slider(
      'path-rate',
      () => ({ ...paceScale, value: paceAt(pace()), text: paceText(pace()) }),
      (x) => setPace(4 ** x),
    ),
    el('div#path-stops.nav-notches', ...stops),
    el('div.nav-heading.row.muted', el('span', 'Direction'), reverse),
    el(
      'div.nav-lower',
      dial('path-dial', 'Direction', compass, aim),
      el('div#path-ways.nav-options.grow', list),
    ),
  );
}

// The same places stand in two cards. The view settings begin with a way
// back to none.
export function placeList({ state, preview }, choose, home) {
  const radio = (id) => ({
    role: 'radio',
    'data-place': id ?? '',
    ariaChecked: () => state.centerId === id,
    onclick: () => choose(state.centerId === id ? null : id),
  });
  const none = el('button#view-home', icon('center'), { label: 'Default centre' }, radio(null));
  const place = (p) =>
    chip(preview, placeName(p), p.generator, {
      ...radio(p.id),
      className: 'centre-opt',
      label: p.label,
    });
  const keys = each(
    () => state.places,
    (places) => [...(home ? [none] : []), ...places.map(place)],
  );
  return el('div.nav-options', { role: 'radiogroup', ariaLabel: 'Centre' }, keys);
}

const zoomStops = [0.5, 1, 2, 4, 8];
const zoomText = (z) => (z === 0.5 ? '½' : String(+z.toPrecision(2)));
const zoomScale = { name: 'Zoom', step: 0.01, detent: 0, stops: zoomStops.map(Math.log2), near: 0.072 };

export function viewCard(viewer, choose) {
  const { state, eye, hand, change } = viewer;
  const least = () => state.projection.least ?? 0.35;

  // The camera is the source of truth for the zoom. After a press the slider
  // shows where the short animation will end, until the next change.
  let target;
  function zoomTo(z) {
    target = z;
    refresh(zoomRow);
    target = null;
    hand.zoomTo(z);
  }
  function zoom() {
    const z = target ?? eye.view().zoom,
      value = Math.log2(z);
    const min = Math.min(Math.log2(least()), Math.floor(value)),
      max = Math.max(3, Math.ceil(value));
    return { ...zoomScale, min, max, value, text: zoomText(z) };
  }
  const zoomRow = slider('view-zoom', zoom, (x) => zoomTo(2 ** x));
  const stops = zoomStops.map((z) =>
    el('button', zoomText(z), {
      title: 'Zoom ' + zoomText(z),
      'data-zoom': z,
      hidden: () => z < least(),
      onclick: () => zoomTo(z),
    }),
  );
  function parameter() {
    const p = state.chartParameter;
    if (!p) return null;
    const own = { title: 'Surface default ' + p.own, detent: p.own, stops: [p.own], near: 0.1000001 };
    return { ...p, ...own, step: 0.05, text: String(+p.value.toFixed(2)) };
  }
  const exposure = () => ({
    name: 'Shutter',
    min: 0,
    max: 100,
    value: state.shutter,
    text: state.shutter + ' ms',
  });

  // Turns add up until the projection changes.
  let chart,
    turned = 0;
  function live() {
    if (chart !== state.chart) turned = 0;
    chart = state.chart;
  }
  function turn(angle, step) {
    turned = angle;
    hand.turnBy((step * Math.PI) / 180);
  }
  const compass = () => ({ angle: turned, ticks: [0, 90, 180, 270] });
  const projections = (charts) =>
    charts.map(({ id, name }) =>
      el('button#view-' + id, icon(id), {
        label: name,
        'data-view': id,
        ariaPressed: () => state.chart === id,
        onclick: () => change({ chart: id }),
      }),
    );
  const column = (selector, title, content, props = {}) =>
    el(selector, props, el('span.path-lab.muted', title), content);

  const list = each(() => state.charts, projections);
  return el(
    'div.view-settings',
    { live },
    el('div#view-views.nav-options', { ariaLabel: 'Projection' }, list),
    zoomRow,
    el('div#view-stops.nav-notches', ...stops),
    slider('view-param', parameter, (chartParam) => change({ chartParam })),
    slider('shutter', exposure, (shutter) => change({ shutter })),
    el(
      'div.nav-lower',
      column('div', 'Turn', dial('view-turn', 'Turn', compass, turn, true), {
        hidden: () => !!state.projection.level,
      }),
      column('div.grow', 'Centre', placeList(viewer, choose, true)),
    ),
  );
}
