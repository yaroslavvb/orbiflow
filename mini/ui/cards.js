// What stands under the toolbar, but for Time + Color: two menus, the places that Centre can return
// to, and the card of Play with its pace and direction. All are made when they open. What can change
// while one is open is a function.
import './cards.css';
import { exactRate, roundRate } from '../clock.js';
import { shortest } from '../math.js';
import { motionName, namesOf, placeName } from '../names.js';
import { prints } from '../prints.js';
import { dial, slider } from './controls.js';
import { el, lit, option } from './elements.js';
import { icon, nameTag } from './icons.js';

export function printMenu({ state }, choose) {
  const pick = (print) => choose({ print });
  const key = ({ id, name }) => option('print', id, id === state.print.id, pick, name);
  return el('div.keys', ...prints.map(key));
}
export function chartMenu({ state }, choose) {
  const pick = (chart) => choose({ chart });
  const key = ({ id, name }) => option('chart', id, id === state.chart.id, pick, icon(id), name);
  return el('div.keys', ...state.charts.map(key));
}

// A named place or motion, whose id can be that choice of the state. Its wall in the picture
// lights up with it, and a press on the one that is chosen lets it go.
function chip({ state, preview }, choice, name, { id, generator = -1 }, choose, props) {
  const chosen = () => state[choice] === id;
  const onclick = () => choose(chosen() ? null : id);
  return el('button', nameTag(name), lit(preview, generator), { ariaPressed: chosen, onclick }, props);
}

const paceText = (n) => ({ 0.25: '¼', 0.33: '⅓', 0.5: '½' })[n] ?? String(n);
// A value of the slider and its text. The slider is logarithmic. Its unit is a factor of four.
const paceMark = (n) => [Math.log2(exactRate(n)) / 2, paceText(n)];
const paceStops = [0.33, 0.5, 1, 4, 8].map(paceMark);
function paceRow({ state, change }) {
  const read = () => paceMark(Math.abs(state.rate));
  function update(x) {
    const rate = roundRate(4 ** x * Math.sign(state.rate));
    if (rate !== state.rate) change({ rate });
  }
  return slider('pace', 'Pace', [-1, 2], read, update, paceStops);
}

// The dial shows the bearing of the selected path, and can set another. The rim has the ways to the next centers
// in light dots, and the compass where there is room beside them.
function directionDial({ state, eye, go }) {
  function read() {
    const ways = eye.ways().map(({ angle }) => angle);
    const free = (tick) => ways.every((way) => Math.abs(shortest(way - tick)) > 9);
    const ticks = [...ways, ...[0, 45, 90, 135, 180, 225, 270, 315].filter(free)];
    const angle = eye.bearing();
    const inherited = state.dir == null;
    // The dot by which Play goes is lit, and that of a way also while the view is still led over to it.
    const off = (tick) => (angle == null ? Infinity : Math.abs(shortest(tick - angle)));
    const next = ticks.reduce((a, b) => (off(b) < off(a) ? b : a));
    const lit = !inherited && off(next) < (state.path.angle == null ? 1 : 20) ? next : null;
    return { angle, inherited, lit, ticks, ways };
  }
  // A flick can have left a plain way with the angle of a dot.
  function aim(angle) {
    const { path, playing } = state;
    const isOn = angle === (read().ways.includes(angle) ? path.angle : path.bearing);
    if (!isOn || !playing) go(String(angle));
  }
  return dial('direction', 'Direction of Play. Light dots lead to the next centers.', read, aim);
}
// The named motions to follow. Only a sphere spins as a whole. A press on the one that is
// chosen lets it go while Play runs, and starts Play while it stands.
function pathList(viewer) {
  const { state, go } = viewer;
  const { scene } = state;
  const names = namesOf(scene, scene.generators);
  // The two ways of what goes round are those of a clock.
  const wordOf = ({ id, name }) => (scene.figure && !state.chart.level ? id.toUpperCase() : name);
  const nameOf = (p) =>
    p.place
      ? placeName(p.place)
      : (names[p.generator] ?? (p.id === 'glide' ? motionName(p.id) : { parts: [{ text: wordOf(p) }] }));
  const choose = (id) => go(id ?? (state.playing && !scene.figure ? null : state.dir));
  const keys = scene.paths
    .filter((p) => p.id !== 'spin' || scene.kind === 'S')
    .map((p) => chip(viewer, 'dir', nameOf(p), p, choose, { label: wordOf(p), 'data-way': p.id }));
  return el('div.keys.options', ...keys);
}
export function playCard(viewer) {
  const dial = viewer.state.scene.figure ? [] : [directionDial(viewer)]; // it goes only two ways
  const dots =
    ' A light dot leads to the next center of its kind in one period. Press a name again to let it go.';
  const text = 'Choose a way to go, and Play starts.' + (dial[0] ? dots : '');
  const note = el('p.muted', text, { hidden: true });
  const help = el('button#help', '?', { label: 'About Play', onclick: () => (note.hidden = !note.hidden) });
  const aim = el('div.aim.line', ...dial, pathList(viewer));
  return [help, note, el('div#play-card.card', paceRow(viewer), aim)];
}

export function placeList(viewer, choose) {
  const key = (place) =>
    chip(viewer, 'placeId', placeName(place), place, choose, { className: 'place', label: place.label });
  return el('div.keys.options', { role: 'group', ariaLabel: 'Centre' }, ...viewer.state.scene.places.map(key));
}
