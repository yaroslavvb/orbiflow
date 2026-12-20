import '../src/frame-clock.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { gestures } from '../docs/orbiflow-minimal-slow/camera.js';
import { catalog } from './surface.js';
import { decode, encode, update } from './view.js';
import { camera } from './camera.js';
import { renderer } from './render.js';
import { shell } from './shell.js';
import { governor } from './budget.js';
import { telemetry } from './telemetry.js';
import jets from './prints/jets.js';
import clocks from './prints/clocks.js';
import pebbles from './prints/pebbles.js';
import quotient from './prints/quotient.js';

const prints = [jets,clocks,pebbles,quotient];
const canvas = document.querySelector('canvas');
const state = {};
const pacer = createMotionPacer();
const quality = governor(matchMedia('(pointer:coarse)').matches);
const monitor = telemetry(__BUILD__);
const display = renderer(canvas);
let last = 0, id = 0, time = 0, action = '', dirty = true, ui;
const eye = camera(canvas,state,mark);
let lastAddress = 0, hash = '';

function mark(event) {
  dirty = true;
  action = event;
}
function save(now, immediate = false) {
  if (dirty) {
    hash = encode(state,eye.pose());
    dirty = false;
  }
  if (location.hash !== hash && (immediate || now-lastAddress >= 220)) {
    history.replaceState(null,'',hash);
    lastAddress = now;
  }
}
function change(patch) {
  const next = update(state,patch,prints);
  display.configure(next,quality.budget);
  const reset = state.scene !== next.scene || state.chart !== next.chart;
  const switched = state.tc !== next.tc;
  Object.assign(state,next);
  if (reset) eye.reset(false,patch);
  else if (switched) eye.reset(true);
  mark(Object.keys(patch)[0]);
  ui?.error('');
  ui?.sync();
  save(performance.now(),true);
}
function reset() { eye.reset(); save(performance.now(),true); }
function focus(dir) {
  change({ dir });
  eye.reset(true);
  save(performance.now(),true);
}
function open() {
  const requested = decode(location.hash,location.search);
  try { change(requested); }
  catch (error) {
    if (!state.scene) {
      try { change({ ...requested, tc:'', dir:null, chart:null, pose:null, playing:false }); }
      catch { change(decode('')); }
    }
    return error.message + ' Showing ' + state.scene.sig + ' with its current settings.';
  }
  return '';
}

const message = open();
ui = shell({ state,change,reset,focus,catalog,
  preview(i) { state.preview=i; } });
ui.error(message);
gestures(canvas,{ ...eye, reset },()=>change({ paused:!state.paused }));
window.addEventListener('keydown',event=>{
  if (event.code==='KeyG' && !event.metaKey && !event.ctrlKey && !event.repeat &&
      !event.target.closest?.('button,input,select,textarea')) change({ marks:!state.marks });
});
window.addEventListener('hashchange',()=>ui.error(open()));
new ResizeObserver(eye.resize).observe(canvas);
document.addEventListener('visibilitychange',()=>{ last=0; eye.clear(); pacer.resetCadence(); });
window.addEventListener('pagehide',event=>{
  save(performance.now(),true);
  if (!event.persisted) monitor.close();
});

function tick(now) {
  requestAnimationFrame(tick);
  const beat = pacer.step(now);
  if (!beat.draw || document.hidden) return;
  const start = performance.now(), dt = last ? Math.min(.05,(now-last)/1000) : 0;
  last = now;
  const delta = state.paused ? 0 : dt;
  time += delta;
  const camera = eye.expose(start,dt,quality.budget.samples);
  display.frame(camera,state,delta,time,quality.budget);
  save(now);
  const samples = camera.views.length, ms = samples>1 ? state.shutter : 0;
  const animating = delta > 0 && state.prints.find(f=>f.id===state.print).animated;
  const frame = {
    id:++id, now, beat, cpuMs:performance.now()-start, step:camera.step,
    active:!!(animating || camera.step || ms), action:action || (state.playing?'play':'ambient'),
    exposure:{ ms,samples }, level:quality.level,
    layers:[state.print,...(state.marks || state.preview>=0 ? ['marks'] : [])]
      .map(id=>({ id, requested:state.shutter, given:ms })),
    view:{ sig:state.scene.sig,kind:state.scene.kind,print:state.print,chart:state.chart,
      zoom:eye.pose().zoom,hash,paused:state.paused,playing:state.playing },
  };
  action = '';
  monitor.record(frame);
  ui.report(frame);
  quality.observe(frame);
}
window.minimal = { frame:monitor.latest, episodes:monitor.episodes, link:()=>encode(state,eye.pose()), change };
requestAnimationFrame(tick);
