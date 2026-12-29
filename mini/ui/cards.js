// What stands under the toolbar, but for Time + Color: two menus, the places that Centre can return
// to, and the card of Play with its pace and direction. All are made when they open. What can change
// while one is open is a function.
import './cards.css';
import { exactRate } from '../clock.js';
import { motionName, namesOf, placeName } from '../names.js';
import { prints } from '../prints.js';
import { directionDial } from './dial.js';
import { el, lit, option } from './elements.js';
import { icon, nameTag } from './icons.js';

export function printMenu({ state }, choose) {
  const key = ({ id, name }) => option('print', id, id === state.print.id, choose, name);
  return el('div.keys', ...prints.map(key));
}
export function chartMenu({ state }, choose) {
  const key = ({ id, name }) => option('chart', id, id === state.chart.id, choose, icon(id), name);
  return el('div.keys', ...state.charts.map(key));
}

// A named place or motion, whose id can be that choice of the state. Its wall in the picture
// lights up with it, and a press on the one that is chosen lets it go.
function chip({ state, preview }, choice, name, { id, generator = -1 }, choose, props = {}) {
  const chosen = () => state[choice] === id;
  const onclick = () => choose(chosen() ? null : id);
  return el('button', nameTag(name), lit(preview, generator), { ariaPressed: chosen, onclick }, props);
}

// A row with a slider and its value. read() tells where the thumb stands and what that is called, and write() gets
// the place that a hand takes it to.
function slider(name, { min, max, step }, read, write) {
  const range = { type: 'range', min, max, step, ariaLabel: name };
  const input = el('input', range, { live, oninput: () => write(input.valueAsNumber) });
  const output = el('output.muted');
  function live() {
    const [at, text] = read();
    input.value = at;
    output.value = input.ariaValueText = text;
  }
  // Two fingers on a trackpad take it along with no press first, as in the full app.
  let steps = 0;
  function onwheel(e) {
    if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    steps -= ((max - min) / step) * (e.deltaX / input.offsetWidth);
    const whole = Math.trunc(steps);
    steps -= whole;
    if (whole) write(input.valueAsNumber + whole * step);
  }
  return el('label.slider.line', { onwheel }, el('span.muted', name), input, output);
}

// How large the nozzles of the Jets are: 1 is a large ball of ink.
export function nozzleRow({ state, change }) {
  const read = () => [state.nozzle, state.nozzle.toFixed(2)];
  const row = slider('Nozzle', { min: 0.1, max: 1, step: 0.05 }, read, (nozzle) => change({ nozzle }));
  return el('div#nozzle', { hidden: () => state.print.id !== 'jets' }, row);
}

// The pace of Play, from a quarter to sixteen times the usual one. Half a unit of its slider doubles it, as in the
// full app, and there is a key for each pace that one wants exactly.
const paceText = (rate) => ({ 0.25: '¼', 0.33: '⅓', 0.5: '½' })[rate] ?? String(rate);
function paceRows({ state, change }) {
  const read = () => [Math.log2(exactRate(state.rate)) / 2, paceText(state.rate)];
  const row = slider('Pace', { min: -1, max: 2, step: 0.05 }, read, (x) => change({ rate: 4 ** x }));
  function key(rate) {
    const text = paceText(rate);
    const isOn = () => rate === state.rate;
    return option('rate', rate, isOn, change, text, { label: 'Pace ' + text, className: 'grow' });
  }
  return [row, el('div.keys', ...[0.33, 0.5, 1, 2, 4, 8, 16].map(key))];
}

// The named motions to follow. Only a sphere spins as a whole. A press on the one that is
// chosen lets it go while Play runs, and starts Play while it stands.
function pathList(viewer) {
  const { state, go } = viewer;
  const { scene } = state;
  const names = namesOf(scene);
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
  const aim = el('div.aim.line', ...dial, pathList(viewer));
  return el('div#play-card.card', ...paceRows(viewer), aim);
}

export function placeList(viewer, choose) {
  const key = (place) => chip(viewer, 'placeId', placeName(place), place, choose);
  return el('div.keys.options', ...viewer.state.scene.places.map(key));
}
