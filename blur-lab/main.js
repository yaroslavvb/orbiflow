// Start here. Join the state, its address, the live picture and the panel.
import '../src/frame-clock.js'; // first of all: Safari holds a page in a frame back to half its rate until a tap
import { finder } from './finder.js';
import { panel } from './panel.js';
import { least, lineOf, predict, rateOf } from './predict.js';
import { besides, read, speedOf, startFor, surfaces, write } from './settings.js';
import { stage } from './stage.js';
import { unlock } from './unlock.js';

const kept = 'motion-blur-lab';
const memory = {
  get: () => attempt(() => localStorage.getItem(kept)) ?? '',
  set: (text) => attempt(() => localStorage.setItem(kept, text)),
};
// In a frame a browser may refuse to keep anything.
function attempt(act) {
  try {
    return act();
  } catch {
    return undefined;
  }
}

const alert = document.querySelector('body > output');
let state, live, controls, finding;
const model = { a: [], b: [] }; // by the model, the least blur that is enough: points [step, blur]
const rules = { a: [], b: [] }; // what the sides go by

function boot() {
  const small = Math.min(innerWidth, innerHeight) < 600;
  document.body.classList.toggle('bare', innerWidth < 1100 || small);
  const from = location.hash.length > 1 ? location.hash : memory.get();
  state = from ? read(from) : startFor([innerWidth, innerHeight]);
  live = stage(document.querySelector('canvas'), state, { tell: hear, foot: () => controls?.foot() ?? 84, curves: rules });
  const at = Object.assign((side) => predict(state, side, live.hz(), live.look(), rules[side]), { curves: model, address });
  controls = panel(state, change, live, { at, find: { start: find, press: () => finding?.press(), stop: () => finding?.stop() }, again });
  if (!open()) {
    // An address with a surface that is not for here. Keep the rest of it.
    const said = alert.textContent;
    Object.assign(state, { sig: '*632', tc: '' });
    if (!open()) return; // this browser cannot draw at all, and says why
    alert.textContent = said;
  }
  reckon();
  controls.sync();
  window.lab = { state, change, live, at }; // for the console and the tests
}

/** What the live picture has to say. */
function hear(news) {
  if (news.report) {
    controls?.hear(news.report);
    if (window.lab) window.lab.report = news.report;
  }
  else if (news.hz) {
    if (state.auto) change({ b: besides(news.hz) }, { quietly: true });
    reckon();
    controls?.hear(news);
  } else if (news.pressed) finding ? finding.press() : (caught = state.kind === 'hand' && state.playing);
  else if (news.tapped) {
    if (finding || caught) return;
    change(state.view === 'both' ? { swap: !state.swap } : { view: state.view === 'a' ? 'b' : 'a', side: state.view === 'a' ? 'b' : 'a' });
  } else if (news.stopped) change({ playing: false });
  else if (news.taken) change({ eye: false });
  else if (news.thrown) change({ speed: speedOf(news.thrown.speed), angle: Math.round(news.thrown.angle + 360) % 360, playing: true });
  else if (news.changed) {
    controls?.sync();
    save();
  }
}
let caught = false; // this press has stopped a pattern that was thrown

/** The one way to change anything. */
function change(patch, { quietly } = {}) {
  const before = { ...state };
  const differs = (...keys) => keys.some((key) => state[key] !== before[key]);
  if (patch.b && !quietly) patch.auto = false;
  if (patch.sig && !('tc' in patch)) patch.tc = surfaces.find((s) => s.sig === patch.sig)?.tc ?? '';
  if (patch.kind && patch.kind !== state.kind) patch.playing = patch.kind !== 'hand';
  if (patch.speed) patch.speed = speedOf(patch.speed);
  if (patch.playing && state.eye && !('eye' in patch)) patch.eye = false;
  Object.assign(state, patch);
  if (differs('sig', 'tc') && !open()) {
    Object.assign(state, { sig: before.sig, tc: before.tc });
    const said = alert.textContent;
    open();
    alert.textContent = said;
  }
  if (differs('kind')) live.seat();
  else if (differs('angle')) live.line();
  live.change();
  reckon();
  controls.sync();
  if (!quietly) save();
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

// ---- the least blur that is enough

let job, worked;
/** Work the curves out again if they depend on what has changed, a little at a time between the pictures. */
function reckon() {
  const what = ['a', 'b'].map((side) => JSON.stringify([state.kind === 'spin', state.dot, state.most, rateOf(state[side], live.hz()), { ...state[side], blur: 0, rate: 0 }]));
  for (const side of ['a', 'b']) rules[side] = state.mine.length ? state.mine : model[side];
  if (what.join() === worked) return;
  worked = what.join();
  const mine = (job = (function* () {
    for (const side of ['a', 'b']) model[side] = yield* least(state, side, live.hz());
  })());
  (function on() {
    if (job !== mine) return;
    const end = performance.now() + 2;
    while (performance.now() < end) {
      if (!mine.next().done) continue;
      job = null;
      reckon();
      live.change();
      return controls.sync();
    }
    setTimeout(on, 4);
  })();
}

// ---- the numbers of one pair of eyes

function find() {
  const before = { ...state };
  const bare = document.body.classList.contains('bare');
  const { side } = state;
  const small = Math.min(innerWidth, innerHeight) < 600;
  change({ view: side, playing: true, eye: false, dot: 'stays', ...(state.kind === 'hand' && { kind: 'slide' }) });
  finding = finder([480, 960, 1920, 3840].map((v) => v / (small ? 2 : 1)), {
    side,
    begin: (speed) => change({ speed }),
    done(points) {
      finding = null;
      delete state.trial;
      const back = { speed: before.speed, view: before.view, kind: before.kind, dot: before.dot, playing: before.kind !== 'hand' };
      if (!points) change(back);
      else {
        const rate = rateOf(state[side], live.hz());
        const mine = points.map(([speed, blur]) => [speed / rate, blur]);
        const line = Math.max(1, Math.min(100, lineOf(mine, state, side, live.hz())));
        change({ ...back, mine, most: line, [side]: { ...state[side], blur: 'least' } });
      }
      controls.toggle(!!points || !bare);
    },
  });
  state.trial = finding.trial;
  controls.toggle(false);
  let asked;
  (function on(now) {
    finding?.step(now);
    if (!finding) return;
    const { round, up } = finding.trial;
    if (asked !== round + '' + up) controls.sync(); // another question, by a press or by itself
    asked = round + '' + up;
    requestAnimationFrame(on);
  })(performance.now());
}

// ---- the address

let saving;
function address() {
  const { origin, pathname } = location;
  return origin + pathname + write(state);
}
function save() {
  clearTimeout(saving);
  saving = setTimeout(keep, 300);
}
function keep() {
  clearTimeout(saving);
  if (!state || state.trial) return;
  const link = write(state);
  if (link !== location.hash) attempt(() => history.replaceState(history.state, '', link));
  memory.set(link);
  // The page round a frame of Spacesheep shows it too. It takes no other characters.
  if (window.parent !== window) window.parent.postMessage({ type: 'ss-hash', hash: '#' + link.slice(1).replace(/[^\w.=&%/-]/g, encodeURIComponent).replaceAll('*', '%2A') }, '*');
}
addEventListener('pagehide', keep);
addEventListener('hashchange', () => {
  if (location.hash.length < 2 || location.hash === write(state)) return;
  clearTimeout(saving);
  finding?.stop();
  const { sig, tc } = state;
  Object.assign(state, read(location.hash));
  if (state.auto) state.b = besides(live.hz());
  if ((sig !== state.sig || tc !== state.tc) && !open()) {
    Object.assign(state, { sig, tc });
    open();
  }
  live.seat();
  live.change();
  reckon();
  controls.sync();
});

const again = unlock({ boot, wanted: () => [state?.a, state?.b].some((side) => side?.rate === 120), keep });
