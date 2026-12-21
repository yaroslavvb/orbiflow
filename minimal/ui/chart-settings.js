import { key, el, dial, slider } from './controls.js';

const zoomText = (z) => (z === 0.5 ? '½' : String(+z.toPrecision(2)));
const zoomStops = [0.5, 1, 2, 4, 8];

// Leave the actual camera as the source of truth for optical zoom. While
// the slider is moving it shows the target of the short zoom animation.
export function viewCard({ state, eye, hand, change }, places) {
  const choices = el('div', { id: 'view-views', className: 'nav-options', ariaLabel: 'Projection' });
  const turn = dial('view-turn', 'Turn', hand.turnBy, { relative: true, ticks: [0, 90, 180, 270] });
  const zoom = slider('view-zoom', 'Zoom', (value, dragging) => {
    const snap = dragging && zoomStops.find((z) => Math.abs(Math.log2(z) - value) < 0.072);
    const target = snap || 2 ** value;
    showZoom(target);
    hand.zoomTo(target);
  });
  function showZoom(z) {
    const low = state.chart === 'uhp' || state.chart === 'band' ? 1 : 0.35;
    zoom.set(Math.log2(z), zoomText(z), {
      min: Math.min(Math.log2(low), Math.floor(Math.log2(z))),
      max: Math.max(3, Math.ceil(Math.log2(z))),
      step: 0.01,
      detent: 0,
    });
  }
  const marks = el('div', { className: 'nav-notches', id: 'view-stops' });
  const parameter = slider('view-param', 'Reach', (x, dragging) => {
    const { own } = state.chartParameter;
    change({ chartParam: dragging && Math.abs(x - own) <= 0.1000001 ? own : x });
  });
  const shutter = slider('shutter', 'Shutter', (value) => change({ shutter: value }));
  shutter.row.id = 'view-shutter-row';
  const center = el(
    'div',
    { className: 'nav-center' },
    el('span', { className: 'path-lab' }, 'Centre'),
    places.root,
  );
  const turnRow = el(
    'div',
    { className: 'nav-turn' },
    el('span', { className: 'path-lab' }, 'Turn'),
    turn.root,
  );
  const body = el(
    'div',
    { className: 'view-settings' },
    choices,
    zoom.row,
    marks,
    parameter.row,
    shutter.row,
    el('div', { className: 'nav-lower' }, turnRow, center),
  );
  let family, current;
  function sync() {
    if (family !== state.charts) {
      family = state.charts;
      choices.replaceChildren(
        ...family.map(({ id, name }) => {
          const item = key('view-' + id, id, name, () => change({ chart: id }));
          item.dataset.view = id;
          return item;
        }),
      );
    }
    for (const item of choices.children) item.ariaPressed = String(item.dataset.view === state.chart);
    if (current !== state.chart) {
      current = state.chart;
      turn.set(0);
      const straight = current === 'uhp' || current === 'band';
      marks.replaceChildren(
        ...zoomStops
          .filter((z) => !straight || z >= 1)
          .map((z) => {
            const b = el(
              'button',
              {
                type: 'button',
                title: 'Zoom ' + zoomText(z),
                onclick: () => {
                  showZoom(z);
                  hand.zoomTo(z);
                },
              },
              zoomText(z),
            );
            b.dataset.zoom = z;
            return b;
          }),
      );
    }
    showZoom(eye.view().zoom);
    const p = state.chartParameter;
    parameter.row.hidden = !p;
    if (p) {
      parameter.set(p.value, String(+p.value.toFixed(2)), { ...p, step: 0.05, detent: p.own });
      parameter.input.title = 'Surface default ' + p.own;
    }
    shutter.set(state.shutter, state.shutter + ' ms', { min: 0, max: 100 });
    turnRow.hidden = state.chart === 'band';
    places.sync();
  }
  return { body, sync };
}
