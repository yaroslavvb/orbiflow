// walks.mjs — where a walk goes. ADDRESSES are sixty addresses of the page: every kind of surface, the prints, the charts, the
// cuts, Play, Unfold, on his devices, light and dark, in a frame and bare, with little motion and without. A hand drawn from a
// seed then does two dozen things to each (`randomWalk`). tours.mjs has the walks with an aim.
import { DEVICES } from '../devices.mjs';

/** [device, address, theme, what else]: `still`, little motion asked for; `person`, the browser does not say it is driven. */
export const ADDRESSES = [
  ['laptop', ''], ['laptop', '#k=3333&print=chain'], ['laptop', '#k=3333&print=weave&chart=klein'], ['laptop', '#k=2222&dec=1'],
  ['laptop', '#k=oooo&dec=1&print=jets', 'light'], ['laptop', '#k=*642&print=jets&tab=surface'],
  ['laptop', '#k=333&print=pebbles', 'light'], ['laptop', '#k=632&print=jets&chart=riemann'], ['laptop', '#k=22i&print=scrolls'],
  ['laptop', '#k=22i&print=jets&chart=ring'],
  ['laptop', '#k=5.&print=jets'], ['laptop', '#k=(13).&print=commas', 'light'], ['laptop', '#k=532&print=quotient&chart=globe'],
  ['laptop', '#k=*532&print=weave&chart=peirce'], ['laptop', '#k=332&print=clocks'], ['laptop', '#k=23'],
  ['laptop', '#k=3333&print=draw'],
  ['laptop', '#k=3333&print=clocks', 'light'], ['laptop', '#k=ooo&print=pants'], ['laptop', '#k=23i&chart=uhp&print=jets'],
  ['laptop', '#k=2223&chart=band&print=chain'], ['laptop', '#k=f22&print=jets'], ['laptop', '#k=3333&print=kagome'],
  ['laptop', '#k=3333&print=waves'],
  ['laptop', '#k=3333&print=fluid&chart=equi'], ['laptop', '#k=x&print=jets'], ['laptop', '#k=*2222&tab=surface&dec=1'],
  ['laptop', '#k=3333&tab=surface&unf=1'], ['laptop', '#k=o&tab=surface&zip=1'], ['laptop', '#k=2223&print=commas&lz=4.2&dr=0.4&da=0.3'],
  ['laptop', '#k=237&print=chain&z=30'], ['laptop', '?opt=layout.bleed:0#k=333', 'light'],
  ['laptop', '#k=442&print=jets&play=1&visc=0.4&wells=3&jets=fill&at=a'],
  ['laptop', '#k=333333&play=1&print=weave&z=1.7&marks=0', '', { still: true }],
  ['laptop', '?toy=1#k=3333'], ['laptop-frame', '#k=3333&print=jets', '', { person: true }],
  ['laptop', '#k=632&print=clocks&play=1&paused=1&time=2.5', 'light', { person: true }],
  ['pixel-9', ''], ['pixel-9', '#k=3333&dec=1&print=pebbles', 'light'], ['pixel-9', '#k=333&tab=surface'],
  ['pixel-10', '#k=532&print=jets'], ['pixel-10', '#k=3333&print=draw', '', { person: true }], ['ipad-chrome', '#k=333333&dec=1'],
  ['ipad-chrome', '#k=2222&print=jets&chart=uhp', 'light'], ['ipad-frame', '#k=22i&print=clocks'], ['ipad-frame', '#k=ooo&tab=surface'],
  ['ipad-chrome', '#k=5.&print=waves&inks=own', '', { still: true }],
  ['laptop', '#k=2222&tab=surface&info=1&debug=1&coat=plane', '', { person: true }],
  ['laptop', '#k=oo&print=pants&cut=other&s=ab&dec=1&eye=0.5_0.3_1.4'],
  ['pixel-9', '#k=3333&print=jets&play=1&debug=1', 'light', { person: true }],
  // (what Unfold has laid open, on its flat tile and among the copies, where the hand is the Pattern's since Thu 24 Dec 2026. New ones go in at the end: a walk's hand is drawn from its number. That of four of them, at the seed
  // that is played, shuts Unfold before it takes hold of anything there: they come with what a hand has done in their address, or they would say nothing of it)
  ['laptop', '#k=3333&print=quotient&tab=surface&unf=0.5&hand=0.4_1.1_0.3'], ['laptop', '#k=532&print=jets&tab=surface&unf=0.7&hand=0.2_0.35_0.1_0.909'],
  ['ipad-chrome', '#k=2222&print=pebbles&tab=surface&unf=0.7&hand=0.7_-0.4_0.25'], ['pixel-9', '#k=o&print=chain&tab=surface&unf=0.5'],
  ['laptop', '#k=**&print=weave&tab=surface&unf=0.7', 'light'], ['pixel-10', '#k=22i&print=quotient&tab=surface&unf=0.7'],
  ['ipad-frame', '#k=33&print=jets&tab=surface&unf=0.5'], ['laptop', '#k=3333&tab=surface&coat=plane&unf=0.7'],
  ['ipad-chrome', '#k=532&tab=surface&coat=plane&unf=0.5'],
  ['laptop', '#k=ooo&print=pebbles&chart=klein&tab=surface&unf=0.7&hand=2.1_0.8_-0.2_1.2_0.05_-0.03', '', { still: true }],
  // (the Waves, since Wed 30 Dec 2026: each of the three geometries, an assignment, a stopped picture)
  ['laptop', '#k=3333&print=fields'], ['ipad-chrome', '#k=632&print=fields&tc=t2.1.0', 'light'], ['pixel-10', '#k=532&print=fields&paused=1&time=2'],
].map(([device, address, theme, more = {}], i) => {
  const number = String(i).padStart(2, '0');
  return { id: `${number} ${device} ${address || '(no address)'}`, number: i, device, address, theme: theme || 'dark', ...more };
});

/** Numbers from 0 to 1, the same for the same seed (xorshift). */
function numbersFrom(seed) {
  let q = seed >>> 0 || 1;
  return () => { q ^= q << 13; q >>>= 0; q ^= q >>> 17; q ^= q << 5; q >>>= 0; return q / 4294967296; };
}
const KEYS = ['g', ' ', ...`ArrowRight ArrowLeft ArrowUp ArrowDown Shift+ArrowRight Shift+ArrowUp + - 0 v r p c Escape f d z u x s t h i [ ] . , / ? m
  n b k l a j 1 2 Tab Enter Home Alt+z Delete`.split(/\s+/)];
const SURFACES = '3333 333 532 22i 7. *642 ooo 237 x 442 33f *22i 3x o'.split(' ');
const PRINTS = `jets fields chain commas scrolls clocks weave kagome pebbles rings ripples quotient pants fluid waves draw drops
  pinwheels wheels checker triskele`.split(/\s+/);
const PRINTS_OF_ADDRESS = 'jets fields chain weave clocks draw commas scrolls pebbles quotient waves pants kagome wheels checker triskele'.split(' ');
const CHARTS = 'disc klein uhp band equi lambert gans soft globe stereo peirce projdisc plane riemann ring'.split(' ');
// (each as often as it stands here)
const DONE = `drag drag drag tap tap pinch pinch far wheel key key key press press press press press hold slide slide go print chart zoom
  play play cut hide size hover rightclick again again`.split(/\s+/);

/** The steps of a hand that is drawn from a seed: `things` things done, a frame a step (hand.mjs has what each step does). */
export function randomWalk({ number, device }, { seed = 1, things = 26 } = {}) {
  const next = numbersFrom((number + 1) * 2654435761 + seed * 40503), steps = [];
  const between = (a, b) => a + (b - a) * next(), whole = (a, b) => Math.floor(between(a, b));
  const one = (list) => list[Math.floor(next() * list.length)], often = (share) => next() < share;
  const { touch } = DEVICES.find((d) => d.id === device), type = touch ? 'touch' : 'mouse';
  const step = (act, more = {}) => steps.push({ act, ...more }), rest = (n) => { for (let i = 0; i < n; i++) step('rest'); };
  const js = (method, ...args) => step('run', { js: `o.${method}(${args.map((a) => JSON.stringify(a)).join(', ')})` });
  const pinched = (x, y, way, n) => { for (let i = 0; i < n; i++) step('wheel', { x, y, dx: 0, dy: -100 * way, pinch: true }); };
  const does = {
    drag() {
      let x = between(0.25, 0.75), y = between(0.25, 0.75);
      const vx = between(-0.03, 0.03), vy = between(-0.03, 0.03), n = whole(3, 14);
      step('down', { x, y, type });
      for (let i = 0; i < n; i++) { x += vx * Math.min(1, i / 4); y += vy * Math.min(1, i / 4); step('move', { x, y, type }); }
      if (often(0.3)) for (let i = 0; i < 6; i++) step('move', { x, y, type });           // (held still before it is let go: no coast)
      step('up', { x, y, type });
      rest(whole(2, 26));
    },
    tap() {
      const x = between(0.15, 0.85), y = between(0.15, 0.85);
      step('down', { x, y, type });
      step('up', { x, y, type, click: true });
      if (often(0.3)) { step('down', { x, y, type }); step('up', { x, y, type, click: true, double: true }); }
      rest(5);
    },
    pinch() {
      const x = between(0.3, 0.7), y = between(0.3, 0.7), way = between(-0.06, 0.09), n = whole(6, 22);
      if (!touch) { pinched(x, y, way, n); rest(8); return; }
      let apart = 0.08;
      step('down', { x: x - apart, y, type, id: 7 });
      step('down', { x: x + apart, y, type, id: 8 });
      for (let i = 0; i < n; i++) { apart = Math.max(0.02, apart * (1 + way)); step('two', { x, y: y + i * 0.002, apart, type }); }
      step('up', { x: x - apart, y, type, id: 7 });
      step('up', { x: x + apart, y, type, id: 8 });
      rest(8);
    },
    far() {
      const x = between(0.3, 0.7), y = between(0.3, 0.7), way = one([0.35, 0.35, -0.35]), n = whole(8, 16);
      pinched(x, y, way, n);
      rest(6);
      if (often(0.6)) { pinched(x, y, -way, n + 3); rest(8); }
    },
    wheel() {
      const x = between(0.3, 0.7), y = between(0.3, 0.7), dx = between(-40, 40), dy = between(-40, 40), n = whole(3, 12);
      for (let i = 0; i < n; i++) step('wheel', { x, y, dx, dy });
      rest(whole(4, 26));
    },
    key() { const key = one(KEYS); step('key', { key }); rest(3); if (often(0.3)) step('key', { key }); rest(4); },
    press() { step('press', { u: next() }); rest(whole(3, 14)); if (often(0.25)) { step('key', { key: 'Escape' }); rest(2); } },
    rightclick() {
      const x = between(0.2, 0.8), y = between(0.2, 0.8);
      step('rightclick', { x, y });
      rest(4);
      step('key', { key: 'Escape' });
      rest(2);
    },
    hold() {
      const u = next();
      step('hold', { u, down: true });
      rest(42);
      step('hold', { u, down: false });
      rest(4);
      step('press', { u: next() });
      rest(8);
      step('key', { key: 'Escape' });
      rest(2);
    },
    slide() {
      const u = next(), n = whole(3, 12), from = next(), to = next();
      for (let i = 0; i <= n; i++) step('slide', { u, f: from + ((to - from) * i) / n });
      step('slide', { u, f: to, last: true });
      rest(whole(4, 40));
    },
    go() {
      const print = (k) => (often(0.4) ? `${k}&print=${one(PRINTS_OF_ADDRESS)}` : k);
      let hash = print(`k=${one(SURFACES)}`);
      if (often(0.3)) hash += '&dec=1';
      if (often(0.2)) hash += '&tab=surface';
      step('address', { hash });
      rest(14);
    },
    print() { js('setPrint', one(PRINTS)); rest(12); },
    chart() { js('setChart', one(CHARTS)); rest(8); },
    zoom() { js('setZoom', Math.exp(often(0.3) ? between(2, 6) : between(-1, 1.6))); rest(6); },
    play() { step('key', { key: 'g' }); rest(whole(10, 40)); if (often(0.5)) { step('key', { key: 'g' }); rest(6); } },
    cut() { js('choose', { f: 0 }); rest(3); js('choose', { f: 1 }); rest(3); if (often(0.7)) { js('cut'); rest(30); } },
    hide() { step('hide'); rest(3); step('show'); rest(4); },
    size() {
      step('size', { dw: Math.round(between(-300, 60)), dh: Math.round(between(-260, 40)) });
      rest(6);
      if (often(0.5)) { step('size', { dw: 0, dh: 0 }); rest(4); }
    },
    again() { step('keep'); step('address', { hash: `k=${one(SURFACES)}` }); rest(8); step('back'); rest(18); },
    hover() {
      const how = touch ? 'pen' : 'mouse';
      for (let i = 0; i < 2; i++) { step('hover', { u: next(), type: how }); rest(3); }
      step('hover', { u: -1 });
      rest(1);
    },
  };
  rest(24);
  for (let i = 0; i < things; i++) { const thing = one(DONE); step('mark', { words: thing }); does[thing](); }
  rest(60);
  return steps;
}
