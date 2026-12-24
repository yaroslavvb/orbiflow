// What stands in the sheets of the toolbar. A sheet is written anew each time it
// opens, so it shows the state of that moment. A choice shuts it.
import './sheets.css';
import { el } from './elements.js';
import { icon } from './icons.js';
import { hold } from './panels.js';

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
  // The usual ones and the one in front. The card has them all.
  function charts() {
    const offered = state.charts.filter(({ id, aside }) => !aside || id === state.chart.id);
    const keys = offered.map(({ id, name }) => {
      const key = choice('chart', id, state.chart.id, icon(id), name, { title: 'Hold for settings' });
      return hold(key, () => choose({ chart: id }, adjust));
    });
    return [el('div.keys', ...keys)];
  }
  return { prints, charts };
}
