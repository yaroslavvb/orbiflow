// The page: one pattern on its own wallpaper and on any surface beside it, a pen that draws on both, and the stills.
import { catalog } from '../mini/catalog.js';
import { easel, stand } from '../pattern-lab/stand.js';
import { carried } from './bake.js';
import { designs } from './designs.js';
import { goesTo, live } from './prints.js';
import { ADVICE, LEAD, LIMITS, SHOWN, SOME, SOURCES, STEPS, SURFACES, HERO } from './words.js';
import { begin, hand, nextTo, strokes } from './yours.js';
import counts from './counts.json';
import './style.css';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const sign = (sig) => sig.replaceAll('*', '∗').replaceAll('x', '×').replaceAll('i', '∞').replace(/^(\d+)\.(\d+)\.(\d+)$/, (_, ...n) => n.slice(0, 3).map((x) => (x.length > 1 ? `(${x})` : x)).join(''));
const file = (print, sig) => `img/${print}--${sig.replaceAll('*', 's')}.webp`;
const designOf = (id) => designs.find((d) => d.id === id) ?? designs[0];

const first = { k: '237', a: designs[0].id, chart: '', finer: 1, net: 0, day: 1 };
const now = { ...first };
function readLink() {
  const said = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  if (!said.k && !said.a) return false;
  Object.assign(now, first);
  if (said.k) now.k = said.k;
  if (said.a) now.a = designOf(said.a).id;
  if (said.chart) now.chart = said.chart;
  if (+said.finer === 2 || +said.finer === 3) now.finer = +said.finer;
  now.net = said.net === '1' ? 1 : 0;
  now.day = said.day === '0' ? 0 : 1;
  return true;
}
const link = () => '#' + String(new URLSearchParams(Object.entries(now).filter(([k, v]) => k === 'k' || k === 'a' || v !== first[k]))).replaceAll('*', '%2A');
let asked = 0;
const keep = () => { clearTimeout(asked); asked = setTimeout(() => { try { history.replaceState(null, '', link()); } catch { /* a browser may take only so many */ } }, 300); };

// ---- the two pictures
let plane = null, worn = null, drawing = false;
const tell = (text = '') => { $('trouble').textContent = text; };
const changed = () => { Object.assign(live, { finer: now.finer, net: now.net, day: now.day }); live.version++; };
function adopt(patch) {
  const before = { ...now }, design = designOf(patch.a ?? now.a);
  Object.assign(now, patch);
  try {
    if (patch.k && patch.k !== before.k) now.chart = patch.chart ?? '';
    changed();
    worn.adopt({ sig: now.k, print: now.a, ...(now.chart ? { chart: now.chart } : patch.chart === '' ? { chart: undefined } : {}) });
    plane.adopt({ sig: design.group, print: now.a });
    tell();
    return true;
  } catch (e) {
    Object.assign(now, before);
    changed();
    tell(/no net|Cannot|undefined/.test(e.message) ? `${sign(patch.k ?? now.k)} cannot wear these patterns yet: it runs out for ever, or has too few points for a net.` : e.message);
    try { worn.adopt({ sig: now.k, print: now.a }); } catch { /* as it was */ }
    return false;
  } finally { controls(); keep(); }
}
const chip = (text, on, press, title = '') => { const b = el('button', { type: 'button', textContent: text, onclick: press, title }); if (on != null) b.setAttribute('aria-pressed', String(!!on)); return b; };
const press = (id, on) => $(id).setAttribute('aria-pressed', String(!!on));
const INKS = ['#1F5E8C', '#D2472F', '#E0A030', '#2F8F6B', '#7A4E9E', '#20242C', '#FFFFFF'];
function controls() {
  const design = designOf(now.a);
  $('patterns').replaceChildren(...designs.map((d) => chip(d.name, d.id === now.a, () => adopt({ a: d.id }))));
  $('surfaces').replaceChildren(...SURFACES.map(([name, sigs]) => el('div', { className: 'kind' }, el('span', { textContent: name }), ...sigs.split(' ').map((s) => chip(sign(s), s === now.k, () => adopt({ k: s }))))));
  if (document.activeElement !== $('symbol')) $('symbol').value = SURFACES.some(([, s]) => s.split(' ').includes(now.k)) ? '' : now.k;
  $('says-first').textContent = `Drawn here: wallpaper ${sign(design.group)}`;
  $('says-second').textContent = `Worn here: ${sign(now.k)}`;
  $('pens').hidden = !design.yours;
  if (!design.yours) drawing = false;
  press('pen', drawing); press('net', now.net); press('day', !now.day); press('mirrors', hand.mirrors); press('play', worn?.state.playing);
  press('thin', hand.width < 0.04); press('thick', hand.width > 0.04);
  $('finer').textContent = `Finer: ${now.finer}×`;
  $('inks').replaceChildren(...INKS.map((c) => { const b = chip('', c === hand.color, () => { hand.color = c; controls(); }, c); b.style.background = c; b.setAttribute('aria-label', 'Ink ' + c); return b; }));
  for (const id of ['first', 'second']) $(id).classList.toggle('pointing', drawing);
  if (worn?.state.scene) {
    $('charts').replaceChildren(...(worn.state.charts.length > 1 ? worn.state.charts.map((c) => chip(c.name, c.id === worn.state.chart.id, () => adopt({ chart: c.id }))) : []));
    const own = carried(worn.state.scene, design.plane);
    if (own) $('strain').textContent = own.strain < 1.006 ? 'Angles kept: no stretching that one could see.' : `Stretched ${Math.round(100 * (own.strain - 1))} % more than a map that keeps angles.`;
  }
}

// ---- the averaging, as a film
let film = 0;
function settleTo(t, size) { live.settled = t; live.size = size; live.version++; $('settled').value = t; }
function watch() {
  cancelAnimationFrame(film);
  const begun = performance.now();
  const step = (at) => {
    const t = Math.min(1, Math.max(0, (at - begun - 500) / 2200)), e = t * t * (3 - 2 * t);
    settleTo(e, t < 1 ? 384 : 1024);
    if (t < 1) film = requestAnimationFrame(step); else { live.settled = 0.99999; live.version++; requestAnimationFrame(() => settleTo(1, 1024)); }
  };
  film = requestAnimationFrame(step);
}

// ---- the pen
let line = null;
function spot(which, canvas, e) {
  const box = canvas.getBoundingClientRect(), p = which().under([e.clientX - box.left, e.clientY - box.top]);
  return p && goesTo(which().state.scene, p);
}
function penOn(canvas, which) {
  const stop = (e) => { if (drawing) { e.stopImmediatePropagation(); e.preventDefault(); } return drawing; };
  canvas.addEventListener('pointerdown', (e) => {
    if (!stop(e)) return;
    const p = spot(which, canvas, e);
    if (!p) return;
    canvas.setPointerCapture(e.pointerId);
    line = { canvas, points: [p] };
    strokes.push({ color: hand.color, width: hand.width, points: line.points });
    if (strokes.length > 200) strokes.shift();
    live.strokes++; live.version++;
  }, true);
  canvas.addEventListener('pointermove', (e) => {
    if (!stop(e) || line?.canvas !== canvas) return;
    for (const one of e.getCoalescedEvents?.() ?? [e]) {
      const p = spot(which, canvas, one), last = line.points.at(-1);
      if (!p) continue;
      const q = nextTo(6, last, p), d = Math.hypot(q[0] - last[0], q[1] - last[1]);
      if (d > 0.004 && d < 0.35 && line.points.length < 600) line.points.push(q);
    }
    live.strokes++; live.version++;
  }, true);
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => { if (stop(e)) line = null; }, true);
}

// ---- the page's pictures
const picture = (print, sig, under = sign(sig)) => el('button', { className: 'open', type: 'button', onclick: () => { adopt({ a: print, k: sig, chart: '' }); $('lab').scrollIntoView(); } }, el('img', { src: file(print, sig), alt: `${designOf(print).name} on ${sign(sig)}`, loading: 'lazy', width: 360, height: 360 }), el('span', { textContent: under }));
function write() {
  $('lead').innerHTML = LEAD;
  $('hero').append(...HERO.map(([a, k]) => picture(a, k)));
  $('cards').append(...designs.filter((d) => !d.yours).map((d) => el('article', { className: 'card', id: 'p-' + d.id },
    el('h3', {}, d.name, el('span', { className: 'tag', textContent: d.group.startsWith('*') ? `${sign(d.group)} · has mirrors` : `${d.group} · turns only, shows its hand` })),
    el('p', { textContent: d.says }), el('div', { className: 'pictures' }, ...SHOWN[d.plane].map((s) => picture(d.id, s))))));
  $('steps').innerHTML = STEPS.map(([h, img, p]) => `<div><img src="img/${img}.webp" alt="" loading="lazy"><h3>${h}</h3><p>${p}</p></div>`).join('');
  $('sources').innerHTML = SOURCES; $('limited').innerHTML = LIMITS.replace('__COUNT__', counts.wears).replace('__OO__', counts.oo); $('advice').innerHTML = ADVICE;
}
let wall = 0;
async function showWall() {
  const mine = ++wall, canvas = el('canvas'), design = designOf(now.a);
  canvas.style.cssText = 'position:fixed;left:-999px;width:200px;height:200px';
  document.body.append(canvas);
  const one = easel(canvas);
  $('wall').replaceChildren();
  for (const sig of SOME) {
    if (mine !== wall) break;
    try {
      one.show({ sig, print: design.id });
      const img = el('img', { src: canvas.toDataURL('image/webp', 0.85), alt: `${design.name} on ${sign(sig)}` });
      $('wall').append(el('button', { className: 'open', type: 'button', onclick: () => { adopt({ k: sig }); $('lab').scrollIntoView(); } }, img, el('span', { textContent: sign(sig) })));
    } catch { /* this one cannot wear it */ }
    await new Promise((r) => setTimeout(r));
  }
  one.forget(); canvas.remove();
}

write();
begin();
readLink();
penOn($('first'), () => plane);
penOn($('second'), () => worn);
try {
  plane = stand($('first'), null, { poked() {} });
  worn = stand($('second'), null, { poked() {} });
  adopt({});
} catch (e) { tell('This browser cannot draw it: ' + e.message); }
addEventListener('hashchange', () => { if (readLink()) adopt({ k: now.k, chart: now.chart }); });
$('symbol').onchange = () => { const s = $('symbol').value.trim().replaceAll('∗', '*').replaceAll('×', 'x').replaceAll('∞', 'i'); if (s) adopt({ k: s }); };
$('settle').onclick = watch;
$('settled').oninput = () => { cancelAnimationFrame(film); settleTo(+$('settled').value, 384); };
$('settled').onchange = () => { const t = +$('settled').value; live.settled = -1; settleTo(Math.min(1, t + 1e-6), 1024); $('settled').value = t; };
$('finer').onclick = () => adopt({ finer: (now.finer % 3) + 1 });
$('net').onclick = () => adopt({ net: 1 - now.net });
$('day').onclick = () => adopt({ day: 1 - now.day });
$('play').onclick = () => { const playing = !worn.state.playing; worn.adopt({ playing }); plane.adopt({ playing }); controls(); };
$('pen').onclick = () => { drawing = !drawing; controls(); };
$('thin').onclick = () => { hand.width = 0.022; controls(); };
$('thick').onclick = () => { hand.width = 0.06; controls(); };
$('mirrors').onclick = () => { hand.mirrors = !hand.mirrors; live.strokes++; live.version++; controls(); };
$('undo').onclick = () => { strokes.pop(); live.strokes++; live.version++; };
$('clear').onclick = () => { strokes.length = 0; live.strokes++; live.version++; };
$('wall-some').onclick = showWall;
new IntersectionObserver(([e]) => { plane?.watch(e.isIntersecting); worn?.watch(e.isIntersecting); }).observe(document.querySelector('.pair'));
window.page = { now, live, catalog, adopt, get worn() { return worn; }, get plane() { return plane; }, strokes };
