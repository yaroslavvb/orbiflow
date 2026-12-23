// What stands in the sheets of the toolbar. A sheet is written anew each time it
// opens, so it shows the state of that moment. A choice shuts it.
import './sheets.css';
import { catalog, famous } from '../catalog.js';
import { el, refresh } from './elements.js';
import { icon } from './icons.js';
import { hold } from './panels.js';

const curvatures = { H: 'Hyperbolic', E: 'Euclidean', S: 'Spherical' };
const books = { E: ['Wallpaper', 'bricks'], S: ['Spherical', 'globe'], H: ['Hyperbolic', 'disc'] };
const typeset = (sig) => sig.replace(/[*xi]/g, (mark) => ({ '*': '∗', x: '×', i: '∞' })[mark]);
export const price = (cost) => '$' + cost.toFixed(2);

export function sheets({ state }, choose, adjust) {
  const choice = (key, value, current, ...parts) =>
    el('button', ...parts, {
      ['data-' + key]: value,
      ariaPressed: value === current,
      onclick: () => choose({ [key]: value }),
    });
  const surfaceKey = (sig) => choice('sig', sig, state.scene.sig, typeset(sig));

  const whole = (heading) => [heading, el('div.keys.choices.catalog', ...catalog.map(surfaceKey))];
  // The famous surfaces of each geometry stand behind a tab, in groups. The first line
  // of a group says how many columns it has.
  function book(_, close) {
    let shown = state.scene.kind;
    const tabs = Object.entries(books).map(([kind, [label, sign]]) =>
      el('button', icon(sign, 26), {
        role: 'tab',
        label,
        style: '--hue:' + famous[kind][0][0],
        ariaSelected: () => kind === shown,
        tabIndex: () => (kind === shown ? 0 : -1),
        onclick() {
          shown = kind;
          refresh(root);
        },
      }),
    );
    function tray([hue, ariaLabel, keys]) {
      const style = `--hue:${hue};--columns:${keys.split('/')[0].split(' ').length}`;
      const cells = keys.split(/[ /]/).map((sig) => (sig === '-' ? el('i') : surfaceKey(sig)));
      return el('div.tray', { role: 'group', ariaLabel, title: ariaLabel, style }, ...cells);
    }
    const trays = () => famous[shown].map(tray);
    const head = el('div.row', el('div.row.grow', { role: 'tablist' }, ...tabs), close);
    const root = el('div.book', head, el('div.keys.trays.row', { role: 'tabpanel' }, trays));
    return [root];
  }
  function prints() {
    const keys = state.prints.map(({ id, name }) => choice('print', id, state.print.id, name));
    return [el('div.keys.choices', ...keys)];
  }
  function charts() {
    const keys = state.charts.map(({ id, name }) => {
      const key = choice('chart', id, state.chart.id, icon(id), name, { title: 'Hold for settings' });
      return hold(key, () => choose({ chart: id }, adjust));
    });
    return [el('div.keys.choices', ...keys)];
  }
  function help(heading) {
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
    return [heading, el('dl', ...rows.flatMap(([term, text]) => [el('dt', term), el('dd.muted', text)]))];
  }
  return { book, whole, prints, charts, help };
}
