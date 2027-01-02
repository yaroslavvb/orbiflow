// The page: the lab under a hand, the pictures that open in it, the table, the test of one's eye, and what the sources say.
import { catalog } from '../mini/catalog.js';
import { mul, rotation } from '../mini/math.js';
import { COLOURS, FIGURES, KNOBS, live, patternOf, patterns, usual } from './patterns.js';
import scores from './scores.json';
import { easel, stand } from './stand.js';
import { CARDS, QUICK, SHOWN, SOME, SOURCES, TRIES } from './words.js';
import './style.css';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const sign = (sig) => sig.replaceAll('*', '∗').replaceAll('x', '×').replaceAll('i', '∞');
const file = (print, sig) => `img/${print}--${sig.replaceAll('*', 's')}.webp`;
const nameOf = (id) => patternOf(id).name;
const order = Object.keys(CARDS);

// ---- what the lab shows, as a link tells it
const first = { k: '632', a: 'pinwheel', b: 'quotient', chart: '', marks: 0 };
const now = { ...first };
function readLink() {
  const said = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  if (!said.k && !said.a) return false;
  Object.assign(now, first);
  live.knobs = usual();
  for (const key of ['k', 'a', 'b', 'chart']) if (said[key]) now[key] = said[key];
  now.marks = said.marks === '1' ? 1 : 0;
  for (const key in KNOBS) if (said[key] && isFinite(said[key])) live.knobs[key] = Math.min(KNOBS[key][1], Math.max(KNOBS[key][0], +said[key]));
  const pick = (key, n) => { const x = Math.round(+said[key]); if (said[key] && x >= 0 && x < n) live.knobs[key] = x; };
  pick('shape', FIGURES.length); pick('colours', COLOURS.length); pick('day', 2);
  if (said.seed === 'even') live.knobs.seed = 'even';
  else if (said.seed) { const p = said.seed.split('_').map(Number); if (p.length === 3 && p.every((x) => Math.abs(x) < 1e4)) live.knobs.seed = p; }
  return true;
}
function link() {
  const k = live.knobs, was = usual(), said = new URLSearchParams();
  for (const key in first) if (now[key] !== first[key] || key === 'k' || key === 'a') said.set(key, now[key]);
  for (const key in k) if (k[key] !== was[key]) said.set(key, Array.isArray(k[key]) ? k[key].map((x) => +x.toFixed(5)).join('_') : k[key]);
  return '#' + String(said).replaceAll('*', '%2A');
}
const pageAddress = () => (/spacesheep/.test(location.hostname) ? 'https://spacesheep.dev/@yaroslavvb/pattern-lab' : location.href.split('#')[0]);
let asked = 0;
function keep() {
  clearTimeout(asked);
  asked = setTimeout(() => { try { history.replaceState(null, '', link()); } catch { /* a browser may take only so many */ } }, 300);
}

// ---- the lab
let lab = null, pointing = false;
const tell = (text = '') => { $('trouble').textContent = text; };
function compare() {
  $('beside').parentElement.classList.toggle('alone', now.b === 'none');
  lab?.compare(now.b === 'none' ? null : now.b === 'mirror' ? { mirror: true } : { print: now.b });
}
function adopt(patch) {
  const before = { ...now };
  Object.assign(now, patch);
  try {
    if (patch.k && patch.k !== before.k) { if (live.knobs.seed !== 'even') live.knobs.seed = null; now.chart = patch.chart ?? ''; }
    lab.adopt({ ...(patch.k || !lab.state.scene ? { sig: now.k } : {}), print: now.a, marks: !!now.marks, ...(now.chart ? { chart: now.chart } : patch.chart === '' ? { chart: undefined } : {}) });
    compare();
    tell();
    return true;
  } catch (e) {
    Object.assign(now, before);
    tell(e.message);
    return false;
  } finally { controls(); keep(); }
}
function turn(knob, value) {
  live.knobs = { ...live.knobs, [knob]: value };
  lab.changed();
  keep();
}
const chip = (text, on, press, title = '') => {
  const b = el('button', { type: 'button', textContent: text, onclick: press, title });
  if (on != null) b.setAttribute('aria-pressed', String(!!on));
  return b;
};
const fill = (id, kids) => $(id).replaceChildren(...kids);

const HANDS = { one: 'One', hands: 'Left and right', places: 'Each place', conway: 'Turns and mirrors' };
function controls() {
  const p = patternOf(now.a), q = now.b === 'mirror' || now.b === 'none' ? null : patternOf(now.b), k = live.knobs;
  const uses = (what) => p[what] || q?.[what];
  fill('surfaces', QUICK.map((s) => chip(sign(s), s === now.k, () => adopt({ k: s }))));
  if (document.activeElement !== $('symbol')) $('symbol').value = QUICK.includes(now.k) ? '' : now.k;
  fill('patterns', order.map((id) => chip(nameOf(id), id === now.a, () => adopt({ a: id }))));
  fill('besides', [
    chip('Its mirror image', now.b === 'mirror', () => adopt({ b: 'mirror' })), chip('Nothing', now.b === 'none', () => adopt({ b: 'none' })),
    ...order.filter((id) => id !== now.a).map((id) => chip(nameOf(id), id === now.b, () => adopt({ b: id }))),
  ]);
  const wanted = [...new Set([...p.knobs, ...(p.extra ?? []), ...(q ? [...q.knobs, ...(q.extra ?? [])] : [])])];
  if ($('knobs').dataset.of !== wanted.join()) {
    $('knobs').dataset.of = wanted.join();
    fill('knobs', wanted.map((id) => {
      const [low, high, step, , name] = KNOBS[id];
      const out = el('output'), range = el('input', { type: 'range', min: low, max: high, step });
      range.dataset.knob = id;
      range.oninput = () => { turn(id, +range.value); out.textContent = range.value; };
      range.ondblclick = () => { range.value = KNOBS[id][3]; range.oninput(); };
      return el('label', { className: 'knob' }, el('span', { textContent: name }), out, range);
    }));
  }
  for (const range of $('knobs').querySelectorAll('input')) { range.value = k[range.dataset.knob]; range.previousSibling.textContent = range.value; }
  fill('colours', COLOURS.map((c, i) => chip(HANDS[c], k.colours === i, () => { turn('colours', i); controls(); })));
  $('row-figures').hidden = !uses('shaped');
  fill('figures', FIGURES.map((f, i) => chip(f[0].toUpperCase() + f.slice(1), k.shape === i, () => { turn('shape', i); controls(); })));
  $('row-seed').hidden = !uses('seeded');
  fill('seeds', [
    chip('Move it on the picture', pointing, () => { pointing = !pointing; controls(); }),
    chip('Off every axis', k.seed == null, () => { turn('seed', null); controls(); }),
    chip('Evenly spaced', k.seed === 'even', () => { turn('seed', 'even'); controls(); }),
  ]);
  if (!uses('seeded')) pointing = false;
  $('first').classList.toggle('pointing', pointing);
  if (lab?.state.scene) fill('charts', lab.state.charts.map((c) => chip(c.name, c.id === lab.state.chart.id, () => adopt({ chart: c.id }))));
  $('says-first').textContent = `${sign(now.k)} · ${p.name}`;
  $('says-second').textContent = now.b === 'mirror' ? 'The same in a mirror' : `${sign(now.k)} · ${q?.name ?? ''}`;
  $('play').setAttribute('aria-pressed', String(!!lab?.state.playing));
  $('marks').setAttribute('aria-pressed', String(!!now.marks));
  $('day').setAttribute('aria-pressed', String(!!k.day));
  $('mini').href = `https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#k=${encodeURIComponent(now.k).replaceAll('*', '%2A')}&print=quotient`;
}
function show(patch, knobs = {}) {
  live.knobs = { ...usual(), day: live.knobs.day, ...knobs };
  lab.changed();
  const done = adopt({ b: 'quotient', marks: 0, chart: '', ...patch });
  $('lab').scrollIntoView();
  return done;
}

// Where the point of the tiles goes under a hand. Mini's own hand must not see that press.
function point(e) {
  const box = $('first').getBoundingClientRect(), p = lab.under([e.clientX - box.left, e.clientY - box.top]);
  if (p) turn('seed', p);
}
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
  $('first').addEventListener(type, (e) => {
    if (!pointing) return;
    e.stopImmediatePropagation();
    if (type === 'pointerdown') $('first').setPointerCapture(e.pointerId);
    if (type === 'pointerdown' || (type === 'pointermove' && e.buttons)) point(e);
    if (type === 'pointerup') controls();
  });

function begin() {
  try {
    lab = stand($('first'), $('second'));
  } catch (e) { tell('This browser has no WebGL 2, so the lab stays dark. The pictures below are stills. ' + e.message); return; }
  const linked = readLink();
  if (!adopt({ k: now.k })) { Object.assign(now, first); const why = $('trouble').textContent; adopt({ k: now.k }); tell(why); }
  if (linked && !location.hash.includes('a=')) keep();
  new IntersectionObserver(([e]) => lab.watch(e.isIntersecting)).observe($('first'));
}
addEventListener('hashchange', () => { if (/^#[a-z]*$/.test(location.hash)) return; if (lab && readLink()) { lab.changed(); adopt({ ...now }); } });
$('symbol').onchange = () => { const k = $('symbol').value.trim().replaceAll('∗', '*').replaceAll('×', 'x').replaceAll('∞', 'i'); if (k) adopt({ k }); };
$('play').onclick = () => { lab.adopt({ playing: !lab.state.playing }); controls(); };
$('flip').onclick = () => lab.mirror();
$('marks').onclick = () => adopt({ marks: now.marks ? 0 : 1 });
$('day').onclick = () => { turn('day', live.knobs.day ? 0 : 1); controls(); };
$('reset').onclick = () => { live.knobs = usual(); lab.changed(); lab.adopt({ playing: false }); adopt({ ...first, k: now.k, a: now.a }); lab.reset(); };
$('copy').onclick = async () => {
  const address = pageAddress() + link();
  try { await navigator.clipboard.writeText(address); $('copy').textContent = 'Copied'; } catch { prompt('The link to this view', address); }
  setTimeout(() => ($('copy').textContent = 'Copy link'), 1500);
};
fill('tries', TRIES.map(({ say, go }) => {
  const b = el('button', { type: 'button', innerHTML: `<span>${say}</span>` });
  b.onclick = () => { const { k, a, b: beside, ...knobs } = go; show({ k, a, b: beside }, knobs); };
  return b;
}));

// ---- the pattern on many surfaces, one still after another
let painter = null, walls = 0;
async function wall(list) {
  const mine = ++walls, size = 116, ratio = Math.min(2, devicePixelRatio || 1);
  painter ??= easel(Object.assign(document.body.appendChild(el('canvas')), { style: `position:fixed;left:-999px;width:${size}px;height:${size}px;visibility:hidden` }));
  const kids = list.map((sig) => {
    const c = el('canvas', { width: size * ratio, height: size * ratio });
    const b = el('button', { type: 'button', className: 'open', onclick: () => adopt({ k: sig }) && $('lab').scrollIntoView() }, c, el('span', { textContent: sign(sig) }));
    return { sig, c, b };
  });
  fill('wall', kids.map((k) => k.b));
  for (const { sig, c } of kids) {
    await new Promise((done) => setTimeout(done, 8));
    if (mine !== walls) return;
    try {
      live.version++;
      painter.show({ sig, print: now.a });
      const from = painter.canvas;
      c.getContext('2d').drawImage(from, 0, 0, c.width, c.height);
    } catch { c.style.opacity = 0.2; }
  }
}
$('wall-some').onclick = () => wall(SOME);
$('wall-all').onclick = () => wall(catalog);

// ---- the pictures
const still = (print, sig, knobs) => {
  const b = el('button', { type: 'button', className: 'open', onclick: () => show({ k: sig, a: print, b: print === 'quotient' ? 'pinwheel' : 'quotient' }, knobs) });
  b.append(el('img', { src: file(print, sig), loading: 'lazy', width: 360, height: 360, alt: `${nameOf(print)} on ${sign(sig)}` }), el('span', { textContent: sign(sig) }));
  return b;
};
fill('hero', [
  el('span'), ...['632', '*632', '3*3'].map((s) => el('b', { textContent: { 632: 'Only turns', '*632': 'All mirrors', '3*3': 'Some of each' }[s] })),
  ...['quotient', 'pinwheel'].flatMap((id) => [el('b', { className: 'side', textContent: id === 'quotient' ? 'Quotient, today' : 'Pinwheels' }), ...['632', '*632', '3*3'].map((s) => still(id, s))]),
]);
fill('cards', order.map((id) => {
  const c = CARDS[id], card = el('article', { className: 'card', id });
  const row = (t, d) => el('div', {}, el('dt', { textContent: t }), el('dd', { textContent: d }));
  card.append(
    el('h3', {}, nameOf(id).replace(' (today)', ''), ...(c.tag ? [el('span', { className: 'tag', textContent: c.tag })] : [])),
    el('p', { textContent: c.rule }),
    el('div', { className: 'pictures' }, ...SHOWN.map((s) => still(id, s))),
    el('dl', {}, row('For it', c.good), row('Against it', c.bad), row('Where it comes from', c.from)),
  );
  return card;
}));

// ---- the numbers
function table() {
  const { chiral, mirrored, left } = scores, head = el('tr', {}, el('th')), names = el('tr', {}, el('th'));
  head.append(el('th', { colSpan: chiral.length, className: 'group', textContent: 'No ∗ and no ×: should be far from its mirror image' }), el('th', { colSpan: mirrored.length, className: 'group', textContent: 'With ∗ or ×: should be 0' }));
  for (const s of [...chiral, ...mirrored]) names.append(el('th', { scope: 'col', textContent: sign(s) }));
  const rows = order.map((id) => {
    const tr = el('tr', {}, el('th', { scope: 'row', textContent: nameOf(id) }));
    for (const s of [...chiral, ...mirrored]) {
      const x = left[id][s], wants = chiral.includes(s), bad = wants ? x < scores.least : x > scores.most;
      const td = el('td', { textContent: Math.round(100 * x), className: bad ? 'bad' : '' });
      if (!bad) td.style.cssText = `background:rgba(27,102,168,${(0.06 + 0.7 * x).toFixed(2)});color:${x > 0.6 ? '#fff' : 'inherit'}`;
      tr.append(td);
    }
    return tr;
  });
  const passes = rows.filter((tr) => !tr.querySelector('.bad')).length;
  $('verdict').textContent = `${['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'All'][passes]} of the eight pass both tests. The Quotient fails ${rows.at(-1).querySelectorAll('.bad').length} of ${chiral.length + mirrored.length}`;
  fill('table', [el('thead', {}, head, names), el('tbody', {}, ...rows)]);
  $('table-note').textContent = `100 is the average over all the ways I laid the mirror image down. Framed cells fail: under ${100 * scores.least} on the left, over ${100 * scores.most} on the right. All in one color, so only shape and tone count. The mirror image was tried from ten places of each surface at most, at 180 angles, so more tries could only lower a number. It finds any mirror, not the right one: the Quotient’s 0 on 4∗2 comes from a mirror that 4∗2 does not have. Grain’s thin lines cost a few points on the right. Measured on stills from a software renderer.`;
}
table();

// ---- the test of one's eye
const store = 'pattern-lab.eye';
const remembered = () => { try { return JSON.parse(localStorage.getItem(store)) ?? {}; } catch { return {}; } };
let eyes = null;
function results() {
  const all = remembered(), box = $('test'), rows = order.filter((id) => all[id]?.n).map((id) => ({ id, ...all[id], part: all[id].right / all[id].n, time: all[id].ms / all[id].n / 1000 }));
  rows.sort((a, b) => b.part - a.part || a.time - b.time);
  const bars = el('div', { className: 'bars' });
  rows.forEach((r, i) => {
    const bar = el('i', { className: i ? '' : 'best' });
    bar.style.width = Math.max(2, 100 * r.part) + '%';
    bars.append(el('span', { textContent: nameOf(r.id) }), bar, el('span', { textContent: `${r.right} of ${r.n}, ${r.time.toFixed(1)} s` }));
  });
  const again = chip('Sixteen more', null, quiz), clear = chip('Forget these', null, () => { localStorage.removeItem(store); box.replaceChildren(el('button', { className: 'strong', textContent: 'Start', onclick: quiz })); });
  box.replaceChildren(el('p', { textContent: 'You need about half right by guessing alone. Two pairs say little, so go round a few times.' }), bars, el('div', { className: 'answers' }, again, clear));
}
function quiz() {
  const box = $('test'), at = (what) => el('canvas', { ariaLabel: what });
  const canvases = [at('Left picture'), at('Right picture')];
  const pair = el('div', { className: 'pair' }, ...canvases), count = el('p'), answers = el('div', { className: 'answers' });
  box.replaceChildren(count, pair, answers);
  try { eyes?.forEach((e) => e.forget()); eyes = canvases.map((c) => easel(c)); } catch (e) { box.textContent = e.message; return; }
  const some = (list) => list[Math.floor(Math.random() * list.length)];
  const trials = [...order, ...order].map((id) => ({ id, sig: some(['632', '442', '333', '532', '433', '237']), same: Math.random() < 0.5, by: Math.random() }));
  for (let i = trials.length - 1; i; i--) { const j = Math.floor(Math.random() * (i + 1)); [trials[i], trials[j]] = [trials[j], trials[i]]; }
  let n = 0, since = 0;
  const mine = live.knobs;
  function next() {
    if (n === trials.length) { live.knobs = mine; lab?.changed(); return results(); }
    const t = trials[n];
    count.textContent = `${n + 1} of ${trials.length}`;
    live.knobs = { ...usual(), colours: 0 };
    live.version++;
    const a = Math.random() * 360, turns = [a, a + 40 + 280 * t.by].map((d) => (d * Math.PI) / 180);
    eyes.forEach((e, i) => {
      e.show({ sig: t.sig, print: t.id, chart: '' });
      const { scene } = e.state, pose = e.eye.pose(), flip = i && !t.same ? [-1, 0, 0, 0, 1, 0, 0, 0, 1] : [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const matrix = mul(mul(pose.matrix, flip), rotation(turns[i]));
      e.eye.reset({ ...pose, matrix, copy: [0, 0, 1, scene.G.hand(matrix)] });
      e.draw();
    });
    live.knobs = mine; live.version++;
    since = performance.now();
  }
  function answer(same) {
    const t = trials[n++], all = remembered(), was = all[t.id] ?? { n: 0, right: 0, ms: 0 };
    all[t.id] = { n: was.n + 1, right: was.right + (same === t.same ? 1 : 0), ms: was.ms + Math.min(60000, performance.now() - since) };
    try { localStorage.setItem(store, JSON.stringify(all)); } catch { /* a private window keeps nothing */ }
    next();
  }
  answers.append(chip('Same hand', null, () => answer(true)), chip('Mirror image', null, () => answer(false)));
  next();
}
$('begin').onclick = quiz;
if (Object.keys(remembered()).length) results();

// ---- the sources
const SEEN = { source: '', extract: 'Read in a search extract, not in the text itself.', memory: 'From memory, not checked.' };
fill('literature', SOURCES.flatMap(({ name, works }) => [
  el('h3', { className: 'strand', textContent: name }),
  el('div', { className: 'works' }, ...works.map((w) => el('div', { className: 'work' },
    w.url ? el('a', { className: 'who', href: w.url, target: '_blank', rel: 'noopener', textContent: w.who }) : el('span', { className: 'who', textContent: w.who }),
    el('p', { textContent: w.what }), el('p', { className: 'use', textContent: 'Here: ' + w.use + (SEEN[w.seen] ? ' ' + SEEN[w.seen] : '') })))),
]));
$('advice').innerHTML = `
  <ol class="steps">
    <li><b>Pinwheels as a layer of its own.</b> Blue for one hand, orange for the other, gray where a mirror leaves none. It is the one picture here that shows the symbol’s digits, and whether they stand on mirrors. Handles and crosscaps it does not show.</li>
    <li><b>The Quotient’s tones put right.</b> Light and deep told inside each copy, so that a mirror is a mirror. That is the Stirred quotient with Stir at 0. In one color ∗632 then has a single tone. Surfaces with a × need some other answer, for there the tone would jump where no line is.</li>
    <li><b>Stir, if you like it in the lab,</b> as one slider under the Quotient, beginning at 0.</li>
  </ol>
  <p>Yours to say: whether Pinwheels take the Quotient’s place or stand beside it, whether mirrors are gray or Conway’s red, and what should mark o, where I put one blade in the middle of nowhere.</p>
  <p class="small">Left out on purpose: weaves, since a mirror turns over into under (Tegula’s source says where that breaks), and hooked four-armed wheels, for what they look like. Not tried: your phone and iPads, motion blur, and the speed of these shaders on a real graphics card.</p>`;
begin();
if (location.hash && /^#[a-z]+$/.test(location.hash)) document.querySelector(location.hash)?.scrollIntoView();
