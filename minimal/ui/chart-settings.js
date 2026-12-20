import { createViewPop } from '../../src/view-pop.js';
import { chartZoomMin, ZOOM_MAX } from '../../src/chart.js';
import { RADIAL_SNAP } from '../../src/radial-chart.js';
import { icon } from '../icons.js';
import { el, range } from './controls.js';

// The original card owns the dial, detents, keyboard and pointer handling.
// Route them through the same camera and settings as gestures and links.
export function viewCard(viewer, key, closeOthers, center) {
  const { state, eye, change } = viewer;
  const pop = document.getElementById('view-pop');
  const row = range('shutter','Shutter',0,100,1,state.shutter,' ms',shutter=>change({shutter}));
  row.id = 'view-shutter-row';
  row.className = 'path-row';
  row.firstChild.replaceWith(el('span',{className:'path-lab'},'Shutter'));
  row.lastElementChild.className = 'path-out';
  pop.append(row);

  // An arrow moves by less than the pointer's detent. Let it step away
  // from the surface default without immediately snapping back.
  const parameter = pop.querySelector('#view-param');
  let stepping = false;
  parameter.onkeydown = () => { stepping = true; };
  parameter.onkeyup = parameter.onblur = () => { stepping = false; };

  function adjust(scale, angle) {
    const { center } = eye.view();
    eye.move(center,center,scale,angle);
  }
  function syncShutter() {
    row.querySelector('input').value = state.shutter;
    row.lastElementChild.textContent = state.shutter + ' ms';
  }
  const card = createViewPop({
    pop, key,
    views: () => ({
      family:state.scene.kind, ids:state.charts.map(c=>c.id), now:state.chart,
      nameOf:id=>state.charts.find(c=>c.id===id)?.name,
      picOf:id=>el('div',{innerHTML:icon(id)}).firstElementChild,
    }),
    setView:chart=>change({chart}),
    zoom:() => ({ z:eye.pose().zoom, min:chartZoomMin(state.chart), max:ZOOM_MAX }),
    zoomBy:d=>adjust(Math.exp(d),0),
    canTurn:()=>state.chart!=='band',
    turnBy:angle=>adjust(1,angle),
    param:() => {
      const p = state.chartParameter;
      return p && { ...p, v:p.value, snap:stepping ? 0 : RADIAL_SNAP };
    },
    setParam:chartParam=>change({chartParam}),
    places:()=>state.places,
    onPlaceHover:pt=>viewer.preview(pt?.generator ?? -1),
    kept:viewer.kept,
    goPlace:center, goHome:()=>center(null),
    onOpen() { closeOthers(); syncShutter(); },
  });
  return { ...card, sync() { if (card.isOpen()) syncShutter(); card.sync(); } };
}
