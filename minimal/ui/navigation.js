import { createPathPop } from '../../src/path-pop.js';
import { createCentrePop } from '../../src/centre-pop.js';
import { PATH } from '../../src/play-path.js';
import { namesOf, placeIcon, wordName } from '../../src/gen-names.js';
import { viewCard } from './chart-settings.js';

// One gesture for the three keys. Let the following click fall through
// only on a short press, including when the finger opens a card over it.
export function hold(key, open) {
  let timer, held;
  const cancel = () => clearTimeout(timer);
  function show() { cancel(); held = true; open(); }
  key.onpointerdown = e => {
    held = false;
    if (e.button === 0) timer = setTimeout(show,PATH.hold);
  };
  key.onpointerup = key.onpointercancel = key.onpointerleave = cancel;
  key.oncontextmenu = e => { e.preventDefault(); if (!held) show(); };
  key.onkeydown = e => {
    if (e.key === 'ArrowDown' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      e.stopPropagation();
      open();
    }
  };
  key.addEventListener('click',e=>{
    if (held && e.detail) { e.stopImmediatePropagation(); held = false; }
  },true);
}

// Use the same names, icons and colours as the assignment editor.
function namedWays({scene,paths}) {
  const names = namesOf(scene.namer,scene.generators.map(g=>({M:g.matrix,what:g.what})));
  return paths.filter(p=>p.bearing == null && (p.id!=='spin' || scene.kind==='S')).map(p=>{
    const pt = p.place;
    const name = pt ? {label:pt.label,icon:placeIcon(pt),parts:[{text:pt.label,color:pt.color}]} :
      names[p.generator] ?? (p.id==='glide' ? wordName('glide') : null);
    const kind = pt || p.id==='spin' || p.id.startsWith('turn') ? 'orbit' : 'line';
    return {id:p.id, label:name?.label ?? p.name, title:p.name, kind, name};
  });
}

export function navigation(viewer, go, home, views, dismiss) {
  const { state, focus, preview, change, reset } = viewer;
  const kept = () => state.centerId;
  const center = pt => { change({centerId:pt?.id ?? null}); reset(); };
  const pop = id => document.getElementById(id+'-pop');
  let ways, surface, ticks, lines;
  const play = createPathPop({
    pop:pop('path'), key:go, getPath:()=>({rate:state.rate, dir:state.path.bearing ?? state.dir}),
    setPath:({rate,dir})=>{
      const id = dir == null ? null : String(dir);
      if (state.dir !== id) focus(id);
      if (state.rate !== rate) change({rate});
    },
    can:()=>({rate:true,dir:true,reverse:true}),
    ticks:()=>ticks, lineTicks:()=>lines,
    ownDir:viewer.eye.direction, activeDir:viewer.eye.direction,
    ways() {
      if (surface !== state.scene) {
        ways = namedWays(state);
        surface = state.scene;
        lines = surface.kind==='E' ? surface.generators.flatMap(({what})=>{
          const xy = what.axis?.dir ?? what.dir;
          if (!xy) return [];
          const a = Math.round(Math.atan2(xy[1],xy[0])*180/Math.PI+360)%360;
          return [a,(a+180)%360];
        }) : [];
        ticks = [...new Set([0,45,90,135,180,225,270,315,...lines])].sort((a,b)=>a-b);
      }
      return ways;
    },
    onWayHover:id=>preview(state.paths.find(p=>p.id===id)?.generator ?? -1),
    onOpen:()=>dismiss(play),
  });
  const places = createCentrePop({
    pop:pop('centre'), key:home, kept, points:()=>state.places,
    onSelect:pt=>center(pt.id===kept() ? null : pt), onHover:pt=>preview(pt?.generator ?? -1), onOpen:()=>dismiss(places),
  });
  const chart = viewCard({...viewer,kept},views,()=>dismiss(chart),center);
  const cards = [play,places,chart];
  for (const [key,card] of [[go,play],[home,places],[views,chart]]) {
    key.ariaHasPopup = 'dialog';
    key.ariaExpanded = 'false';
    hold(key,()=>card.isOpen() ? card.close() : card.open());
  }
  return {
    settings:chart.open,
    close(except) { for (const card of cards) if (card!==except && card.isOpen()) card.close(); },
    sync() { for (const card of cards) if (card.isOpen()) card.sync(); },
  };
}
