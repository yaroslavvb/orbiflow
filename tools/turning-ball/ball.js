import '../../src/frame-clock.js';
import { createTurner, createSpinStepper, flingVelocity, qmul, qangle, swing } from '../../src/turn.js';
import { renderer } from './globe.js';

const $ = id => document.getElementById(id);
const canvas = $('ball'), play = $('play'), blur = $('blur'), reset = $('reset');
const home = swing(-.37, .22), turn = createTurner(home), coast = createSpinStepper();
const initial = new URLSearchParams(location.hash.slice(1));
const sliders = [...document.querySelectorAll('input')];
const pointers = new Map();
let zoom = 1, radius = 1, dpr = 1, exposure = initial.get('blur') !== '0';
let previous = home, playing = false, last = 0, pending = false;
let paint, trail = [], frames = [], lastMeter = 0, movedAt = -Infinity;

function prepare() {
  try { paint = renderer(canvas); }
  catch (e) { console.error(e); $('error').hidden = false; canvas.hidden = true; document.querySelectorAll('button,input').forEach(el => el.disabled = true); }
}
function request() {
  if (!pending && paint) { pending = true; requestAnimationFrame(frame); }
}
function resize() {
  const {width, height} = canvas.getBoundingClientRect();
  if (!width || !height) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  radius = .465 * Math.min(width, height);
  request();
}
function setPlay(want) {
  playing = want;
  coast.stop();
  play.querySelector('span').textContent = playing ? 'Pause' : 'Play';
  play.querySelector('path').setAttribute('d', playing ? 'M4 2H8V16H4ZM11 2H15V16H11Z' : 'M4 2L16 9 4 16Z');
  last = 0;
  request();
}
function settings(save) {
  const addr = new URLSearchParams();
  for (const slider of sliders) {
    const unit = {shutter:'%', samples:'', speed:'°/s'}[slider.id];
    const caption = slider.value + unit;
    slider.previousElementSibling.value = caption;
    slider.setAttribute('aria-valuetext', caption);
    addr.set(slider.id, slider.value);
  }
  blur.textContent = exposure ? 'Blur on' : 'Blur off';
  blur.setAttribute('aria-pressed', String(exposure));
  addr.set('blur', exposure ? '1' : '0');
  if (save) try { history.replaceState(null, '', '#' + addr); } catch { /* portable copy */ }
  request();
}
function frame(now) {
  pending = false;
  if (!paint) return;
  if (last && now - last < 13) { request(); return; }
  const dt = last ? Math.min(50, now - last) : 1000 / 60;
  last = now;
  if (playing) turn.set(qmul(swing($('speed').valueAsNumber * dt * Math.PI / 180000, 0), turn.q));
  else if (coast.active()) {
    const next = coast.applyTo(turn.q, now, dt);
    if (next) turn.set(next.q);
  }
  const step = qangle(turn.q, previous), moving = step > 1e-7;
  const fraction = exposure && moving ? $('shutter').valueAsNumber / 100 : 0;
  const samples = fraction ? $('samples').valueAsNumber : 1;
  paint(radius * dpr * zoom, turn.q, previous, fraction, samples);
  previous = turn.q;
  if (moving) {
    if (now - movedAt > 200) frames = [];
    movedAt = now;
    frames.push(now);
    while (frames.length > 2 && now - frames[0] > 1000) frames.shift();
    if (now - lastMeter >= 200 && frames.length > 1) {
      const rate = Math.round(1000 * (frames.length - 1) / (now - frames[0]));
      const span = fraction * step * radius * zoom;
      $('meter').textContent = rate + ' fps · ' + span.toFixed(1) + ' px';
      lastMeter = now;
    }
  } else if (!playing && !coast.active()) {
    $('meter').textContent = 'Still';
    frames = [];
  }
  // One last pass at rest removes the previous exposure, even after a fast stop.
  if (playing || coast.active() || moving) request();
}
for (const el of sliders) {
  if (initial.has(el.id) && Number.isFinite(+initial.get(el.id))) el.value = initial.get(el.id);
  el.oninput = () => { if (el.id === 'shutter') exposure = true; settings(false); };
  el.onchange = () => settings(true);
}
play.onclick = () => setPlay(!playing);
blur.onclick = () => { exposure = !exposure; settings(true); };
reset.onclick = () => {
  setPlay(false);
  zoom = 1;
  previous = turn.set(home);
  for (const el of sliders) el.value = el.defaultValue;
  exposure = true;
  settings(true);
};
function hand() {
  const [a,b] = pointers.values();
  if (!b) return a;
  return {x:(a.x+b.x)/2, y:(a.y+b.y)/2, angle:Math.atan2(b.y-a.y,b.x-a.x), gap:Math.hypot(b.x-a.x,b.y-a.y)};
}
function point(e) { return {x:e.clientX, y:e.clientY, t:e.timeStamp}; }
function magnify(factor) { zoom = Math.min(3,Math.max(.45,zoom*factor)); }
canvas.onpointerdown = e => {
  if (e.button !== 0 || pointers.size >= 2) return;
  canvas.setPointerCapture(e.pointerId);
  setPlay(false);
  turn.rest();
  pointers.set(e.pointerId,point(e));
  trail = [point(e)];
};
canvas.onpointermove = e => {
  if (!pointers.has(e.pointerId)) return;
  const a = hand();
  pointers.set(e.pointerId,point(e));
  const b = hand(), r = radius * zoom;
  turn.turn((b.x-a.x)/r, (b.y-a.y)/r, e.timeStamp);
  if (a.gap > 2 && b.gap > 2) { turn.roll(a.angle-b.angle); magnify(b.gap/a.gap); }
  trail.push({...b, t:e.timeStamp});
  if (trail.length > 40) trail.shift();
  request();
};
canvas.onlostpointercapture = canvas.onpointercancel = canvas.onpointerup = e => {
  if (!pointers.delete(e.pointerId)) return;
  if (pointers.size) trail = [{...hand(),t:e.timeStamp}];
  else if (e.type === 'pointerup') {
    const v = flingVelocity(trail,e.timeStamp,{isPen:e.pointerType==='pen'});
    if (v) coast.start(v.vx,v.vy,1/(radius*zoom));
  }
  turn.rest();
  request();
};
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  setPlay(false);
  const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? radius : 1;
  if (e.ctrlKey) magnify(Math.exp(-.01*e.deltaY*scale));
  else turn.turn(-e.deltaX*scale/(radius*zoom),-e.deltaY*scale/(radius*zoom),e.timeStamp);
  request();
},{passive:false});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') setPlay(false);
  if (e.target.matches('button,input') || e.altKey || e.metaKey || e.ctrlKey) return;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) setPlay(!playing); return; }
  const dir = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if (dir) { e.preventDefault(); setPlay(false); turn.turn(dir[0]*.1,dir[1]*.1,e.timeStamp); request(); }
});
canvas.onwebglcontextlost = e => { e.preventDefault(); paint = null; };
canvas.onwebglcontextrestored = () => { prepare(); resize(); };
document.addEventListener('visibilitychange', () => { last = 0; frames = []; });
$('meter').title = 'Drawn frames per second and maximum shutter travel in screen pixels';
prepare();
settings(false);
new ResizeObserver(resize).observe(canvas);
resize();
