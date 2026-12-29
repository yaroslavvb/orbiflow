// What stands under the toolbar, but for Time + Color: two menus, the places that Centre can return
// to, and the card of Play with its pace and direction. All are made when they open. What can change
// while one is open is a function.
import './cards.css';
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

// How large the nozzles of the Jets are: 1 is a large ball of ink.
export function nozzleRow({ state, change }) {
  const range = { type: 'range', min: 0.1, max: 1, step: 0.05, value: () => state.nozzle };
  const slider = el('input', range, { oninput: () => change({ nozzle: slider.value }) });
  const size = el('output.muted', () => state.nozzle.toFixed(2));
  // Two fingers on a trackpad take it along with no press first, as in the full app.
  let steps = 0;
  function onwheel(e) {
    if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    steps -= (18 * e.deltaX) / slider.offsetWidth;
    const whole = Math.trunc(steps);
    steps -= whole;
    if (whole) change({ nozzle: state.nozzle + whole / 20 });
  }
  return el('label#nozzle.row', { hidden: () => state.print.id !== 'jets', onwheel }, 'Nozzle', slider, size);
}

// The paces that Play offers, and the one of a link that asks for another.
function paceRow({ state, change }) {
  function key(rate) {
    const text = { 0.25: '¼', 0.33: '⅓', 0.5: '½' }[rate] ?? String(rate);
    const isOn = () => rate === state.rate;
    return option('rate', rate, isOn, change, text, { label: 'Pace ' + text, className: 'grow' });
  }
  const rates = new Set([0.33, 0.5, 1, 2, 4, 8, 16, state.rate]);
  const keys = [...rates].sort((a, b) => a - b).map(key);
  return el('div.line', el('span.muted', 'Pace'), el('div.keys', ...keys));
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
  return el('div#play-card.card', paceRow(viewer), aim);
}

export function placeList(viewer, choose) {
  const key = (place) => chip(viewer, 'placeId', placeName(place), place, choose);
  return el('div.keys.options', ...viewer.state.scene.places.map(key));
}
