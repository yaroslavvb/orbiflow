// What stands in the cards of the held keys: the pace and direction of Play, and the
// settings of the view. And the places that Centre can return to. A card is made once and
// stays, so what can change in it is a function. Each row remembers what it needs.
import './cards.css';
import { exactRate, roundRate } from '../clock.js';
import { bearingOf, degrees } from '../math.js';
import { motionName, namesOf, placeName } from '../names.js';
import { compass, dial, slider, wheel } from './controls.js';
import { each, el, lit, refresh } from './elements.js';
import { icon, nameTag } from './icons.js';

// A named place or motion, whose id can be that choice of the state. Its wall in the picture
// lights up with it, and a press on the one that is chosen lets it go.
function chip({ state, preview }, choice, name, { id, generator = -1 }, choose, props) {
  const chosen = () => state[choice] === id;
  const light = lit((on) => preview(on ? generator : -1));
  const onclick = () => choose(chosen() ? null : id);
  return el('button', nameTag(name), light, { ariaPressed: chosen, onclick }, props);
}

const paceText = (n) => ({ 0.25: '¼', 0.33: '⅓', 0.5: '½' })[n] ?? String(n);
// The slider is logarithmic. Its unit is a factor of four.
const paceAt = (n) => Math.log2(exactRate(n)) / 2;
const paceStops = [0.33, 0.5, 1, 4, 8].map((n) => [paceAt(n), paceText(n)]);
function paceRow({ state, change }) {
  function read() {
    const pace = Math.abs(state.rate);
    return {
      name: 'Pace',
      min: -1,
      max: 2,
      step: 0.01,
      value: paceAt(pace),
      text: paceText(pace),
      near: 0.07,
    };
  }
  function update(x) {
    const rate = roundRate(4 ** x * Math.sign(state.rate));
    if (rate !== state.rate) change({ rate });
  }
  return slider('pace', read, update, paceStops);
}

// The dial shows the bearing of the selected path, and can set any other. The rim has
// the compass and, on a flat surface, the axes of its generators.
function directionDial({ state, eye, go }) {
  function ticks() {
    const { kind, generators } = state.scene;
    const axes = generators.flatMap(({ what: { axis } }) => {
      if (kind !== 'E' || !axis) return [];
      const angle = degrees(bearingOf([axis[1], -axis[0]]));
      return [angle, degrees(angle + 180)];
    });
    return [...new Set([0, 45, 90, 135, 180, 225, 270, 315, ...axes])];
  }
  const read = () => ({ angle: eye.bearing(), inherited: state.dir == null, ticks: ticks() });
  function aim(angle) {
    const dir = String(degrees(angle));
    if (dir !== state.dir || !state.playing) go(dir);
  }
  return dial('direction', 'Direction', compass, read, aim);
}
// The named motions to follow. Only a sphere spins as a whole. A press on the one that is
// chosen lets it go while Play runs, and starts Play while it stands.
function pathList(viewer) {
  const { state, go } = viewer;
  const choose = (id) => go(id ?? (state.playing ? null : state.dir));
  function ways(paths) {
    const { scene } = state;
    const names = namesOf(scene, scene.generators);
    const nameOf = ({ place, generator, id, name }) =>
      place
        ? placeName(place)
        : (names[generator] ?? (id === 'glide' ? motionName(id) : { parts: [{ text: name }] }));
    return paths
      .filter((p) => p.id !== 'spin' || scene.kind === 'S')
      .map((p) => chip(viewer, 'dir', nameOf(p), p, choose, { label: p.name, 'data-way': p.id }));
  }
  const list = each(() => state.scene.paths, ways);
  return el('div#paths.keys.options', list);
}
export function playCard(viewer) {
  const text = 'Aim the dial or choose a motion, and Play starts. Press the motion again to let it go.';
  const note = el('p.muted', text, { hidden: true });
  const help = el('button#help', '?', { label: 'About Play', onclick: () => (note.hidden = !note.hidden) });
  const aim = el('div.aim', directionDial(viewer), pathList(viewer));
  return [help, note, el('div#play-card.card', paceRow(viewer), aim)];
}

// The same places stand behind Centre and in the settings of the view, where Home leads
// back to none.
export function placeList(viewer, choose, home) {
  const key = (place) =>
    chip(viewer, 'placeId', placeName(place), place, choose, { className: 'place', label: place.label });
  const none = home ? [el('button', 'Home', { onclick: () => choose(null) })] : [];
  const keys = (places) => [...none, ...places.map(key)];
  const list = each(() => viewer.state.scene.places, keys);
  return el('div.keys.options', { role: 'group', ariaLabel: 'Centre' }, list);
}

const zoomText = (z) => (z === 0.5 ? '½' : String(+z.toPrecision(2)));
const zoomStops = [0.5, 1, 2, 4, 8].map((z) => [Math.log2(z), zoomText(z)]);
function zoomRow({ state, hand }) {
  // The slider has room for wherever the hand has gone.
  function read() {
    const { zoom } = hand.goal();
    const value = +Math.log2(zoom).toFixed(6);
    const min = Math.min(Math.log2(state.chart.zoom?.[0] ?? 0.35), Math.floor(value));
    const max = Math.max(3, Math.ceil(value));
    return { name: 'Zoom', min, max, step: 0.01, value, text: zoomText(zoom), near: 0.072 };
  }
  function update(x) {
    hand.zoomTo(2 ** x);
    refresh(line);
  }
  const line = slider('zoom', read, update, zoomStops);
  return line;
}
// The reach or pull of a chart that has one.
function settingRow({ state, change }) {
  function read() {
    const { setting } = state.chart;
    if (!setting) return null;
    const { own, value } = setting;
    return {
      ...setting,
      step: 0.05,
      text: String(+value.toFixed(2)),
      title: 'Surface default ' + own,
      near: 0.1,
    };
  }
  return slider('reach', read, (chartParam) => change({ chartParam }));
}
// All turns add up, by whatever hand, until the view starts again.
function turnDial({ hand }) {
  const read = () => ({ angle: (hand.goal().turned * 180) / Math.PI });
  const turn = (_, step) => hand.turnBy((step * Math.PI) / 180);
  return dial('turn', 'Turn', wheel, read, turn, true);
}
function chartList({ state, change }) {
  const keys = (charts) =>
    charts.map(({ id, name }) =>
      el('button#chart-' + id, icon(id, 22), {
        label: name,
        'data-view': id,
        ariaPressed: () => state.chart.id === id,
        onclick: () => change({ chart: id }),
      }),
    );
  const list = each(() => state.charts, keys);
  return el('div#charts.keys', { ariaLabel: 'Projection' }, list);
}
export function viewCard(viewer) {
  const { state, lookAt } = viewer;
  return el(
    'div#view-card.card',
    chartList(viewer),
    el('p', () => state.chart.name),
    zoomRow(viewer),
    settingRow(viewer),
    el('div.line.turn', { hidden: () => !!state.chart.level }, el('span.muted', 'Turn'), turnDial(viewer)),
    el('div.line', el('span.muted', 'Centre'), placeList(viewer, lookAt, true)),
  );
}
