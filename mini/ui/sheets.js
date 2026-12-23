// What stands in the sheets of the toolbar. A sheet is written anew each time it
// opens, so it shows the state of that moment. A choice shuts it.
import './sheets.css';
import { typeset } from '../names.js';
import { el } from './elements.js';
import { icon } from './icons.js';
import { hold } from './panels.js';

const curvatures = { H: 'Hyperbolic', E: 'Euclidean', S: 'Spherical' };
export const price = (cost) => '$' + cost.toFixed(2);

export function sheets({ state }, choose, adjust) {
  const choice = (key, value, current, ...parts) =>
    el('button', ...parts, {
      ['data-' + key]: value,
      ariaPressed: value === current,
      onclick: () => choose({ [key]: value }),
    });
  function prints() {
    const keys = state.prints.map(({ id, name }) => choice('print', id, state.print.id, name));
    return [el('div.keys', ...keys)];
  }
  // The first three of a geometry, and the one in front. The card has them all.
  function charts() {
    const offered = state.charts.filter(({ id }, i) => i < 3 || id === state.chart.id);
    const keys = offered.map(({ id, name }) => {
      const key = choice('chart', id, state.chart.id, icon(id), name, { title: 'Hold for settings' });
      return hold(key, () => choose({ chart: id }, adjust));
    });
    return [el('div.keys', ...keys)];
  }
  function help(close) {
    const { sig, kind, cost } = state.scene;
    const rows = [
      [typeset(sig), curvatures[kind] + ' · ' + price(cost)],
      ['Pan', 'Drag or scroll'],
      ['Zoom', 'Pinch or wheel'],
      ['Turn', 'Twist or Shift + wheel'],
      ['Pace and direction', 'Hold Play'],
      ['Centre', 'Double-click or R'],
      ['Choose a place', 'Hold Centre'],
      ['View settings', 'Hold View'],
      ['Hold shortcuts', 'Right-click or ↓'],
      ['Generators', 'G'],
      ['Pause animation', 'Space'],
      ['Whole catalog', 'Hold the book'],
      ['Show controls', 'Esc'],
    ];
    return [
      el('h2.row', 'About this view', close),
      el('dl', ...rows.flatMap(([term, text]) => [el('dt', term), el('dd.muted', text)])),
    ];
  }
  return { prints, charts, help };
}
