// Start here. Join the state, its address, the live picture, the numbers and the keys.
import '../src/frame-clock.js'; // first of all: Safari holds a page in a frame back to half its rate until a tap
import { bar } from './bar.js';
import { finder } from './finder.js';
import { keyboard } from './keyboard.js';
import { wheel } from './motion.js';
import { screenNow } from './notes.js';
import { numbers } from './numbers.js';
import { panel } from './panel.js';
import { askedOf, counted, finish, judge, limitOf, rateOf, settle } from './predict.js';
import { besides, isSmall, read, speedOf, startFor, surfaces, write } from './settings.js';
import { openIn } from './shutter.js';
import { stage } from './stage.js';
import { framed, unlock } from './unlock.js';

const home = 'https://yaroslavvb.github.io/orbiflow/motion-blur-lab/';
// In a frame a browser may refuse to keep anything.
function attempt(act) {
  try {
    return act();
  } catch {
    return undefined;
  }
}
const memory = {
  get: (name = '') => attempt(() => localStorage.getItem('motion-blur-lab' + name)) ?? '',
  set: (text, name = '') => attempt(() => localStorage.setItem('motion-blur-lab' + name, text)),
};

const alert = document.querySelector('body > output');
const known = location.hash.length > 1 ? location.hash : memory.get();
const room = () => [innerWidth || screen.width, innerHeight || screen.height]; // a frame that is hidden has no size yet
const state = known ? read(known) : startFor(room());
const rules = { a: {}, b: {} }; // what the shutters of the sides leave open, worked out
const used = {}; // and the shutters with that, as they are at this speed
let live, model, controls, finding;
let touched = !!memory.get('.touched'); // a hand has been on the picture, now or before
let dragged = false; // and has moved it in "By hand"

function boot() {
  const { body } = document;
  body.classList.toggle('bare', innerWidth < 1100 || isSmall() || memory.get('.panel') === 'closed');
  live = stage(document.querySelector('canvas'), state, { tell: hear, foot: () => controls?.bar.foot() ?? 84, rules });
  model = numbers(state, { look: live.look, hz: atRest, shown: live.hz }, fresh);
  const lab = {
    ...{ state, used, live, hz: atRest, model, change, sync, memory, link, anew },
    consider: reckon,
    restart: () => take({ ...startFor(room()), mine: state.mine }),
    find: { start: find, press: () => finding?.press(), stop: () => finding?.stop() },
    ...{ touched: () => touched, dragged: () => dragged },
  };
  controls = { panel: panel(lab), bar: bar(lab) };
  keyboard(lab, controls.bar);
  if (!open()) {
    // An address with a surface that is not for here. Keep the rest of it.
    const said = alert.textContent;
    Object.assign(state, { sig: '*632', tc: '' });
    if (!open()) return; // this browser cannot draw at all, and says why
    excuse(said);
  }
  reckon();
  sync();
  window.lab = lab; // for the console and the tests
}
function sync() {
  const look = live.look();
  if (!look) return; // a frame that has no size yet
  for (const side of ['a', 'b']) used[side] = settle(state, { ...state[side], rate: askedOf(state[side], calm) }, look, rules[side].asked);
  controls.panel.sync();
  controls.bar.sync();
}

// ---- what the live picture has to say

let caught = false; // this press was for something else than a tap
let answered = false; // and that was an answer to the finder
function hear(news) {
  if (news.report) return controls?.bar.hear(news.report);
  if (news.hz) return suit(news.hz);
  if (news.lost) return lost();
  // The way that a hand went is for Play and for Eye view. Until then the dots stay where it left them.
  if (news.way !== undefined) state.angle = news.way;
  if (news.felt || news.thrown || 'way' in news) dragged ||= state.kind === 'hand';
  if (news.changed) return reckon(), sync(), save();
  if (news.pressed) {
    answered = !!finding;
    caught = answered || (state.kind === 'hand' && state.playing && !state.eye);
    finding?.press();
    if (!touched) {
      touched = true;
      memory.set(1, '.touched');
      sync();
    }
  }
  if (finding) return;
  if (news.tapped) caught || change(state.view === 'both' ? { swap: !state.swap } : other());
  if (news.taken) change({ eye: false });
  if (news.felt) change({ speed: news.felt }, { quietly: true });
  if (news.stopped) change({ playing: false });
  if (news.thrown && !answered) change({ ...news.thrown, playing: true });
}
const other = () => ({ view: state.view === 'a' ? 'b' : 'a', side: state.view === 'a' ? 'b' : 'a' });

// A phone gives more refreshes while a finger moves. All that the panel says goes by the rate without one, or a key would
// change or be gone under the finger that presses it.
let calm = 60;
let fingers = 0;
let leaves; // a finger has gone a moment ago
const atRest = () => calm;
function touches(e) {
  fingers = e.touches.length;
  clearTimeout(leaves);
  leaves = fingers ? 0 : setTimeout(left, 2000);
}
function left() {
  leaves = 0;
  suit(live.hz());
}
for (const type of ['touchstart', 'touchend', 'touchcancel']) addEventListener(type, touches, { capture: true, passive: true });

// Side B goes by the screen as long as nobody has chosen it. On one screen it only goes up, and not once a finger has been
// there.
const suited = { on: '', hz: 0 };
let fingered = false;
addEventListener('pointerdown', (e) => (fingered ||= e.pointerType === 'touch'), true);
function suit(hz) {
  if (!fingers && !leaves) calm = hz;
  const on = screenNow();
  const better = on !== suited.on || (hz > suited.hz && !fingered);
  if (better) Object.assign(suited, { on, hz });
  if (better && state.auto) return change({ b: besides(hz) }, { quietly: true });
  reckon();
  sync();
}

// Another load brings a lost graphics card back, once somebody looks at the page.
function lost() {
  keep();
  const now = Date.now();
  if (now - memory.get('.lost') < 30000) return void (alert.textContent = 'The graphics card gave this page up twice. Close other pages and load it again.');
  memory.set(now, '.lost');
  const load = () => document.hidden || location.reload();
  document.addEventListener('visibilitychange', load);
  load();
}

// ---- what changes

let paces = {}; // the speed and the angle that each motion had last
/** What the panel, the keys and the picture change. Only a pinch and another address set the state themselves. */
function change(patch, { quietly } = {}) {
  const before = { ...state };
  const differs = (...names) => names.some((name) => state[name] !== before[name]);
  const next = { ...patch };
  if (next.b && !quietly) next.auto ??= false;
  if (next.sig && !('tc' in next)) next.tc = surfaces.find((s) => s.sig === next.sig)?.tc ?? '';
  if (next.kind && next.kind !== state.kind) {
    const { speed, angle } = state;
    paces[state.kind] = { speed, angle };
    next.playing ??= next.kind !== 'hand';
    // Half a turn a second is easy to follow.
    const first = next.kind === 'spin' ? { speed: Math.PI * wheel * live.look().rim, angle: 0 } : { speed, angle };
    const last = paces[next.kind] ?? first;
    next.speed ??= last.speed;
    next.angle ??= last.angle;
  }
  if ('speed' in next) next.speed = speedOf(next.speed || 0);
  if (next.playing) next.eye ??= false;
  Object.assign(state, next);
  if (differs('sig', 'tc')) reopen(before);
  if (differs('kind')) live.seat();
  else if (differs('angle')) live.line();
  live.change();
  reckon();
  sync();
  if (!quietly) save();
}
/** Take up a whole other state. */
function take(next) {
  finding?.stop();
  paces = {};
  model.forget();
  const { sig, tc } = state;
  Object.assign(state, next);
  if (state.auto) state.b = besides(suited.hz || 60);
  if (sig !== state.sig || tc !== state.tc) reopen({ sig, tc });
  live.fit();
  live.seat();
  live.change();
  reckon();
  sync();
  save();
}
function open() {
  alert.textContent = '';
  try {
    live.open();
    return true;
  } catch (error) {
    alert.textContent = error.message;
    return false;
  }
}
/** Show another surface, or keep the one before where this is not for here. */
function reopen({ sig, tc }) {
  if (open()) return;
  Object.assign(state, { sig, tc });
  excuse(alert.textContent);
}
/** Say for a while why a surface is not for here. */
function excuse(said) {
  alert.textContent = said;
  setTimeout(() => alert.textContent === said && (alert.textContent = ''), 10000);
}

let pointed = null; // what the pointer is on in the map: [speed, shutter]
/** Have worked out what the model says of all this, and of what the pointer is on. */
function reckon(on = pointed) {
  pointed = on;
  model.ask(pointed);
  rule();
}
/** Take up what the shutters leave open. The answer is whether that has changed. */
function rule() {
  const before = JSON.stringify(rules);
  for (const side of ['a', 'b']) rules[side] = { asked: model.rule(state[side]), live: model.rule(model.live(state[side])) };
  return JSON.stringify(rules) !== before;
}
/** There are new answers. */
function fresh() {
  if (rule()) live.change();
  sync();
}

// ---- the numbers of one pair of eyes

function find() {
  const { side, view, kind, dot, speed, playing, auto, eye } = state;
  const before = { view, kind, dot, speed, playing, auto, eye, [side]: state[side] };
  const was = { ...paces };
  function back(patch) {
    change({ ...before, ...patch });
    paces = was;
  }
  // Who tracks a slide sees no ghosts, so there the eye has to rest. On a wheel it need not.
  const spins = kind === 'spin' && dot === 'moves';
  const own = { ...state[side], follow: openIn(state[side]) === 'follow' ? 0 : state[side].follow };
  change({ view: side, playing: true, [side]: own, auto, ...(!spins && { kind: 'slide', dot: 'stays' }) }, { quietly: true });
  const most = limitOf(state, live.look());
  finding = finder(spins ? [0.2, 0.35, 0.6, 1].map((part) => part * most) : [480, 960, 1920, 3840].map((v) => v / (isSmall() ? 2 : 1)), {
    side,
    begin: (speed) => change({ speed }, { quietly: true }),
    done(found) {
      finding = null;
      delete state.trial;
      if (!found) return back();
      // The ghosts that they let pass at each speed. These hold for other shutters and motions too.
      const shutter = { ...own, rate: rateOf(own, calm) };
      const mine = found.map(([speed, blur]) => {
        const seen = finish(judge({ ...state, speed }, { ...shutter, blur }, live.look()));
        return [speed, Math.max(0.1, Math.min(1000, counted(seen, state)))];
      });
      back({ auto: auto && side === 'a', mine, [side]: { ...own, blur: 'least' } });
      controls.bar.toggle(true);
      controls.panel.found(found);
    },
  });
  state.trial = finding.trial;
  sync();
  let asked;
  (function on(now) {
    finding?.step(now);
    if (!finding) return;
    const { round, up } = finding.trial;
    if (asked !== round + '' + up) sync(); // another question, by a press or by itself
    asked = round + '' + up;
    requestAnimationFrame(on);
  })(performance.now());
}

// ---- the address

/** This view, for another window. The address of a frame is of no use there. `whole`: with a side B that goes by the screen. */
const link = (whole) => (framed ? home : location.origin + location.pathname) + write(whole ? { ...state, auto: false } : state);
let waits;
/** Keep it at once, and the address once nothing has changed for a moment and nothing is held. The browser draws its bar for
    each new one, and an extension may read the whole page again, which costs a picture or two. */
function save() {
  if (state.trial) return;
  memory.set(write(state));
  clearTimeout(waits);
  waits = setTimeout(() => (fingers || document.querySelector(':active') ? save() : keep()), 400);
}
function keep() {
  if (state.trial || !live) return; // before the start there is nothing yet, and an address would make the page an old one
  const now = write(state);
  if (now !== location.hash) attempt(() => history.replaceState(history.state, '', now));
  memory.set(now);
  // The page round a frame of Spacesheep shows it too. It takes no other characters.
  if (window.parent !== window) window.parent.postMessage({ type: 'ss-hash', hash: '#' + now.slice(1).replace(/[^\w.=&%/-]/g, encodeURIComponent).replaceAll('*', '%2A') }, '*');
}
addEventListener('pagehide', keep);
addEventListener('hashchange', () => {
  if (!live || location.hash.length < 2 || location.hash === write(state)) return;
  take(read(location.hash));
});

/** Load the page again for 120 Hz, or say that this does not work here. */
async function anew() {
  if (!(await reload())) alert.textContent = 'This browser does not let the page do that, as in a private tab.';
}
const wanted = () => state.auto || state.a.rate > 60 || state.b.rate > 60;
const reload = unlock({ boot, wanted, busy: () => !!finding, keep });
