// step.js — one step of the program taken apart: its eight rules in their order, what each of them acts on, and what it changes.
import { el, button, row, reducedMotion } from './ui.js';
import { anatomy, mod } from '../films.js';
import { small } from '../scenes.js';
import { stage, timeBar, asker, ORANGE, BLUE, WHITE } from '../stage.js';

const B = '<b class="blown">blown half</b>', C = '<b class="caught">caught half</b>';
const RULES = [
  { name: 'Push', on: 'blown', acts: 'the blown half', text: `The jet that blows gives the fluid in its mouth a push. Only the ${B} gets it. At the jet that catches nothing is done, in this step or in any other. The stream stops there by itself: in the recording it started there, and the recording is read in reverse.`,
    idle: `The jet rests at this moment, so nothing is pushed. Choose a moment on the orange stretch to see it.`, code: 'push(blown, jet, force * dt)' },
  { name: 'Spread', on: 'blown', acts: 'the blown half', text: `Viscosity: each cell’s speed goes a little of the way to the mean of its neighbors. In one step that is too little to see.`, code: 'spread(blown, viscosity * dt)' },
  { name: 'No squeezing', on: 'blown', acts: 'the blown half', text: `The push, and the carrying of the last step, leave places where more flows in than out <i class="heap">(yellow)</i> and places where more flows out than in <i class="thin">(violet)</i>. The pressure answers at once, everywhere: it moves the whole strip so that as much flows into every cell as out of it.`,
    idle: `The jet rests at this moment, so there is little to put right: only what the carrying of the last step has squeezed. The pressure answers at once, everywhere, so that as much flows into every cell as out of it.`, code: 'press(blown)' },
  { name: 'Record', on: 'film', acts: 'the recording', text: `The ${B} is written into the recording at the moment now, the solid hand below. It writes over what stood there a period ago.`, code: 'recording[now] = blown' },
  { name: 'Read the mirror', on: 'caught', acts: 'the caught half', text: `The recording is read at the mirrored moment, the hollow hand. What is found there is mirrored, left for right, and every arrow is turned round. That is the ${C}, all of it.`, code: 'caught = mirrorAndTurn(recording[-now])' },
  { name: 'Add', on: 'wind', acts: 'the wind', text: `The two halves are added, arrow by arrow. The sum is the wind. It needs no pressure of its own, for where neither half squeezes the fluid, their sum does not either. This is the only rule in which the two halves meet.`, code: 'wind = blown + caught' },
  { name: 'Carry', on: 'blown', acts: 'the blown half and the ink', text: `The wind carries everything one step along: the ink, and the ${B} of the flow itself. So the puff that was blown is turned aside by the one that will be caught. (Shown: ten steps at once. The ink of these figures is laid afterwards, along the finished wind.)`, code: 'blown = carry(blown, wind, dt)' },
  { name: 'Rub', on: 'blown', acts: 'the blown half', text: `Friction takes 2.5 % off the ${B} in each step, which leaves less than a quarter of a motion after a second. The caught half is left alone. It grows by as much with no rule applied, because each step reads the recording one step earlier. (Shown: half a second of friction at once.)`, code: 'blown *= exp(-friction * dt)' },
];
/** How long a rule takes to be shown, and how long Play stays with it (milliseconds). */
const SHOWN = [1100, 1100, 2600, 1100, 2200, 1100, 1100, 1100], STAYS = [2600, 2600, 4000, 2600, 4200, 2600, 2600, 2600];

const mean = (a, b, k) => a + (b - a) * k, soft = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
export default function mount(node, { reduced }) {
  const grid = node.appendChild(el('div', { class: 'step-grid' })), left = grid.appendChild(el('div')), box = left.appendChild(el('div', { class: 'stage-box' })), right = grid.appendChild(el('div', { class: 'step-side' }));
  const st = stage(box, { label: 'The strip while one step of the program is worked out' }), scene = small(), N = scene.N, map = document.createElement('canvas');
  st.set({ still: true }); map.addEventListener('contextrestored', () => { if (parts) paintMap(); });
  let film = null, parts = null, rule = 0, begun = 0, id = 0, live = false, wanted = -1;

  // the moment: a hand on the bar chooses it, and Play walks through the rules
  const c = { T: scene.T, playing: false, hear: new Set(), t: 0.8, get: () => c.t, set(x) { c.t = mod(x, c.T); take(); }, play(on) { c.playing = on; if (on) begun = performance.now(); for (const f of c.hear) f(c.t); wake(); }, again: () => take() };
  const bar = timeBar(left, c, () => film), films = asker(node, box, st, c), list = right.appendChild(el('ol', { class: 'rules', 'aria-label': 'The rules of one step, in order' }));
  const buttons = RULES.map((r, i) => { const b = el('button', { type: 'button', class: `rule on-${r.on}`, onclick: () => { c.play(false); go(i); } }, el('span', { class: 'rule-n' }, String(i + 1)), el('span', { class: 'rule-name' }, r.name), el('span', { class: 'rule-on' }, r.acts)); list.append(el('li', {}, b)); return b; });
  const says = node.appendChild(el('div', { class: 'step-says', 'aria-live': 'polite' })), what = says.appendChild(el('p')), code = says.appendChild(el('p', { class: 'step-code' })), steps = row(node);
  button(steps, { text: '◂ Back', title: 'The rule before', onClick: () => { c.play(false); if (rule) go(rule - 1); else { go(7); c.set(c.t - c.T / N); } } });
  button(steps, { text: 'Next rule ▸', title: 'The rule after', onClick: () => { c.play(false); onward(); } });

  /** The step that the moment lies in, taken apart. */
  function take() {
    for (const f of c.hear) f(c.t);
    const n = Math.floor(c.t * N / c.T + 1e-6);
    if (!film || n === wanted) return;
    wanted = n; delete node.dataset.ready;
    anatomy(scene, n).then((got) => { if (n !== wanted) return; parts = got; paintMap(); go(rule); node.dataset.ready = '1'; });
  }
  function onward() { if (rule < 7) go(rule + 1); else { go(0); c.set(c.t + c.T / N); } }
  function go(i) {
    const { name, text, idle, code: said } = RULES[i], rests = idle && parts && (i ? !parts.parting.some((v) => Math.abs(v) > 2) : !parts.push.some((v) => v));
    rule = i; begun = performance.now(); buttons.forEach((b, k) => b.setAttribute('aria-current', k === i ? 'step' : 'false'));
    const now = `<b>${i + 1}. ${name}.</b> ${rests ? idle : text}`; if (what.dataset.now !== now) { what.dataset.now = now; what.innerHTML = now; code.replaceChildren(el('code', {}, said)); }
    wake();
  }
  /** A colour for each cell: how much more flows into it than out of it, or the other way. */
  function paintMap() {
    const { nx, ny, parting } = parts, g = (map.width = nx, map.height = ny, map.getContext('2d')), p = g.createImageData(nx, ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = parting[j * nx + i]; p.data.set([...(x < 0 ? [255, 211, 77] : [176, 124, 255]), 235 * Math.sqrt(Math.min(1, Math.abs(x) / 25))], 4 * ((ny - 1 - j) * nx + i)); }
    g.putImageData(p, 0, 0);
  }
  /** A part of the step as a flow to draw. */
  const field = (name) => { const f = parts[name], { nx, ny, d } = parts; return (x, y, out) => {
    const X = x / d + 0.5 * nx - 0.5, Y = Math.max(0, Math.min(ny - 1.001, y / d + 0.5 * ny - 0.5)), l = Math.floor(X), p = X - l, i0 = mod(l, nx), i1 = (i0 + 1) % nx, j = Math.floor(Y), q = Y - j;
    for (let k = 0; k < 2; k++) out[k] = (1 - q) * ((1 - p) * f[2 * (j * nx + i0) + k] + p * f[2 * (j * nx + i1) + k]) + q * ((1 - p) * f[2 * ((j + 1) * nx + i0) + k] + p * f[2 * ((j + 1) * nx + i1) + k]);
  }; };
  const between = (a, b, k) => { const u = [0, 0], v = [0, 0]; return (x, y, out) => { a(x, y, u); b(x, y, v); out[0] = mean(u[0], v[0], k); out[1] = mean(u[1], v[1], k); }; };
  const times = (a, k) => (x, y, out) => { a(x, y, out); out[0] *= k; out[1] *= k; };

  /** The rule as far as it has come, `k` from 0 to 1. */
  function draw(k) {
    const s = soft(k); let flow = [], under = null, dim = 0.34, at = c.t;
    if (rule === 0) flow = [{ at: field('before'), colour: ORANGE, alpha: 0.55 }, { at: times(field('push'), s * 1.6), colour: WHITE, wide: 3 }];
    if (rule === 1) flow = [{ at: field('loose'), colour: ORANGE }];
    if (rule === 2) {
      const answered = soft((k - 0.55) / 0.45); flow = [{ at: between(field('loose'), field('blown'), answered), colour: ORANGE }];
      under = (g, to) => { const [x0, y0] = to(-0.5 * film.w, 0.5 * film.h), [x1, y1] = to(0.5 * film.w, -0.5 * film.h); g.globalAlpha = 1 - answered; g.imageSmoothingEnabled = true; g.drawImage(map, x0, y0, x1 - x0, y1 - y0); g.globalAlpha = 1; };
    }
    if (rule === 3) flow = [{ at: field('blown'), colour: ORANGE }];
    if (rule === 4) {
      // the recording as it lies there; turned over like a page, about the mirror; and then every arrow turned round
      const page = Math.cos(Math.PI * soft((k - 0.12) / 0.4)), turn = Math.PI * soft((k - 0.6) / 0.35), other = field('other');
      flow = [{ at: (x, y, out) => { const X = x / (Math.abs(page) < 0.02 ? 0.02 : page); if (Math.abs(X) > 1) { out[0] = out[1] = 0; return; } other(X, y, out); out[0] *= page; }, colour: turn > Math.PI / 2 ? BLUE : ORANGE, turn }]; dim = 0.2;
    }
    if (rule === 5) flow = [{ at: field('blown'), colour: ORANGE, alpha: 1 - 0.2 * s, shift: -5 }, { at: field('caught'), colour: BLUE, alpha: 1 - 0.2 * s, shift: 5 }, { at: field('wind'), colour: WHITE, alpha: 0.92 * s, wide: 2 }];
    if (rule === 6) { at += 10 * parts.dt * s; dim = 1; flow = [{ at: field('wind'), colour: WHITE, alpha: 0.4 }]; }
    if (rule === 7) flow = [{ at: times(field('carried'), parts.keep ** (30 * s)), colour: ORANGE }];
    st.set({ dim, flow, under }); st.draw(at, rule === 6 && k < 1);
  }
  let drawn = -1;
  function frame(now) {
    id = 0; if (!live || !parts) return;
    const still = reduced || reducedMotion(), gone = now - begun, k = still ? (rule === 2 ? 0 : 1) : Math.min(1, gone / SHOWN[rule]), which = rule === 3 ? 'now' : rule === 4 ? 'mirrored' : null;
    // (a rule that has been shown is drawn no more; only the ring round the hand that it speaks of goes on)
    if (drawn !== begun) { draw(k); if (k >= 1 || still) drawn = begun; }
    bar.point(which, still ? 0.5 : 0.5 + 0.5 * Math.sin(now / 160));
    if (c.playing && gone > STAYS[rule]) onward();
    // (what the third rule puts right is gone before one has read of it, so it is shown again)
    else if (!c.playing && !still && rule === 2 && gone > 4200) begun = now;
    if (!still && (k < 1 || which || rule === 2 || c.playing)) wake();
  }
  function wake() { if (live && !id) id = requestAnimationFrame(frame); }

  films.ask(scene, (f) => { film = f; wanted = -1; st.draw(c.t, false); });
  go(0);
  return { clock: c, pick: go, start() { live = true; drawn = -1; wake(); }, stop() { live = false; cancelAnimationFrame(id); id = 0; }, still: () => c.play(false), theme: bar.theme };
}
