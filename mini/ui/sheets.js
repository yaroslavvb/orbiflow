// The menus of the toolbar. One is written anew each time it opens, so it shows the state of
// that moment. A choice shuts it.
import './sheets.css';
import { prints } from '../prints.js';
import { el } from './elements.js';
import { icon } from './icons.js';
import { hold } from './panels.js';

export function sheets({ state }, choose, adjust) {
  const choice = (kind, { id, name }, ...parts) =>
    el('button', ...parts, name, {
      ['data-' + kind]: id,
      ariaPressed: id === state[kind].id,
      onclick: () => choose({ [kind]: id }),
    });
  const layers = () => [el('div.keys', ...prints.map((print) => choice('print', print)))];
  // The usual ones and the one in front. The card has them all.
  function charts() {
    const offered = state.charts.filter(({ id, aside }) => !aside || id === state.chart.id);
    const keys = offered.map((chart) => {
      const key = choice('chart', chart, icon(chart.id), { title: 'Hold for settings' });
      return hold(key, () => choose({ chart: chart.id }, adjust));
    });
    return [el('div.keys', ...keys)];
  }
  return { layers, charts };
}
