// model.js — what a stage shows: its jets, the choices made about them, ready arrangements, and the link that carries
// all of it. No DOM here.

export const T = 6; // seconds in a film

/** The inks of Orbiflow's Jets: each a deep tone and a light one. */
export const INKS = {
  vermilion: { name: 'Vermilion', deep: [0.98, 0.3, 0.1], light: [1, 0.62, 0.16] },
  azure: { name: 'Azure', deep: [0.05, 0.47, 0.95], light: [0.2, 0.78, 1] },
  amber: { name: 'Amber', deep: [1, 0.7, 0.05], light: [1, 0.88, 0.36] },
  violet: { name: 'Violet', deep: [0.58, 0.2, 0.86], light: [0.9, 0.38, 0.92] },
  emerald: { name: 'Emerald', deep: [0, 0.66, 0.46], light: [0.42, 0.88, 0.5] },
  rose: { name: 'Rose', deep: [0.96, 0.22, 0.5], light: [1, 0.56, 0.68] },
  cyan: { name: 'Cyan', deep: [0.04, 0.72, 0.86], light: [0.46, 0.94, 0.92] },
  lime: { name: 'Lime', deep: [0.52, 0.76, 0.06], light: [0.82, 0.92, 0.3] },
};
export const INK_IDS = Object.keys(INKS);

/** Every choice of the app, each with its short name, and for a fluid the name of its law. The order is the order on the page. */
export const CHOICES = {
  medium: { name: 'Fluid', of: { honey: 'Honey', water: 'Water', ideal: 'Ideal' }, law: { honey: 'Stokes', water: 'Navier–Stokes', ideal: 'Euler' } },
  wrap: { name: 'Time', of: { take: 'Take', bounce: 'There and back', loop: 'Loop' } },
  cue: { name: 'Ink', of: { colour: 'Plain', arrows: 'Arrows', comets: 'Comets', hollow: 'Hollow ◀', redblue: 'Red and blue' } },
  meet: { name: 'Where they meet', of: { hands: 'Handover', cancel: 'Annihilation' } },
};
export const STIRS_MOST = 6, ZOOM_MOST = 40;

/** Why a value of a choice cannot be had in this state, in a few words; '' when it can. The buttons, the keys and the
 *  link all ask here. */
export function why(state, key, value) {
  return key === 'wrap' && value === 'loop' && state.medium === 'ideal' ? 'An ideal fluid forgets nothing' : '';
}
/** The value a choice really has now: his own, or the nearest one this fluid allows. His own is kept for later. */
export function real(state, key) {
  return why(state, key, state[key]) ? 'bounce' : state[key];
}

let last = 0;
/** A hand in the fluid: it turns it about a place at one moment of the film. */
export const stir = (x, y, at, turn = 2) => ({ id: ++last, x: to(x, 4), y: to(y, 4), at: moment(at), turn: to(turn, 1) });
export const jet = (x, y, degrees, time, ink, more = {}) => ({ id: ++last, x, y, angle: (degrees * Math.PI) / 180, time, ink, phase: 0.1, rounds: 2, blow: 0.9, speed: 1, ...more });

/** Jets evenly round a circle, the first `start` degrees from the right, forward and backward in turn, each turned `aside` degrees
 *  from the middle. Their phases come in turn from the list. */
export function ring(n, r, aside, { start = 90, ways = [1, -1], phases = [0], inks = RING, ...more } = {}) {
  return Array.from({ length: n }, (_, i) => {
    const degrees = start + (360 * i) / n, a = (degrees * Math.PI) / 180;
    return jet(r * Math.cos(a), r * Math.sin(a), degrees + 180 + aside, ways[i % ways.length], inks[i % inks.length], { phase: phases[i % phases.length], ...more });
  });
}
const RING = ['vermilion', 'azure', 'amber', 'violet', 'emerald', 'cyan', 'rose', 'lime'];
/** The moments of six jets, forward and backward in turn, for which the film has two symmetries: turned by two places it is the same film
 *  a little later, and, where all aim at the middle, seen in a mirror it is the same film played backwards. */
const IN_TURN = [0, 0, 1 / 3, 2 / 3, 2 / 3, 1 / 3];

/** Ready arrangements, in all of which the two kinds turn each other aside. The plane's unit is half the stage, x to the right and y up. */
export const PRESETS = {
  star: { name: 'Star', medium: 'water', wrap: 'loop', jets: () => ring(6, 0.9, 0, { start: 30, phases: IN_TURN }) },
  galaxy: { name: 'Galaxy', medium: 'water', wrap: 'loop', jets: () => ring(6, 0.5, 50, { start: 30, phases: IN_TURN }) },
  wheel: { name: 'Wheel', medium: 'water', wrap: 'loop', jets: () => ring(8, 0.75, 45, { start: 22.5 }) },
  cross: { name: 'Cross', medium: 'water', wrap: 'loop', jets: () => ring(4, 0.85, 0, { phases: [0, 0.5], blow: 1.3 }) },
  pair: { name: 'Pair', medium: 'water', wrap: 'take', jets: () => [jet(-0.375, -0.4, 60, 1, 'vermilion', { phase: 0 }), jet(0.375, -0.4, 120, -1, 'azure', { phase: 0 })] },
  mill: { name: 'Mill', medium: 'water', wrap: 'loop', jets: () => [
    jet(-0.6, 0.1, 0, 1, 'vermilion', { phase: 0 }), jet(-0.6, -0.1, 0, -1, 'azure', { phase: 0 }), jet(0.6, -0.1, 180, 1, 'amber', { phase: 0 }), jet(0.6, 0.1, 180, -1, 'violet', { phase: 0 })] },
  mirror: { name: 'Mirror', medium: 'water', wrap: 'take', jets: () => [
    jet(-0.75, 0.3, 0, 1, 'vermilion'), jet(0, -0.7, 90, 0, 'emerald'), jet(0.75, 0.3, 180, -1, 'azure')] },
};

export const FIRST = { preset: 'star', medium: 'water', wrap: 'loop', cue: 'colour', meet: 'hands', dir: 1 };
export const fresh = (id = FIRST.preset, more = {}) => { const p = PRESETS[id]; return { ...FIRST, preset: id, medium: p.medium, wrap: p.wrap, jets: p.jets(), stirs: (p.stirs ?? (() => []))(), ...more }; };

/** What the solver needs to know. Two states with the same key have the same film. */
export const filmChoice = (state, draft) => ({ medium: state.medium, T, loop: real(state, 'wrap') === 'loop', stirs: state.stirs.map(({ x, y, at, turn }) => ({ x, y, at, turn })), slices: draft ? 96 : 192 });
export const filmKey = (state) => JSON.stringify([filmChoice(state), state.jets.map((j) => [j.x, j.y, j.angle, j.time, j.phase, j.rounds, j.blow, j.speed])]);

// ---- the link

const FAR = 9; // as far from the middle as a link reaches: a flat window shows more than half as much
const WAY = { 1: 'f', '-1': 'b', 0: 't' }, BACK = { f: 1, b: -1, t: 0 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), to = (v, places) => +v.toFixed(places) || 0, degrees = (angle) => to((angle * 180) / Math.PI, 1);
/** The link gives a number to so many places after the point. What a hand has moved is left standing on the same places, for
 *  then the link opens the very same film. */
export const settle = (j) => Object.assign(j, { x: to(j.x, 4), y: to(j.y, 4), angle: (degrees(j.angle) * Math.PI) / 180, phase: to(j.phase, 4), blow: to(j.blow, 2), speed: to(j.speed, 2) });
export const moment = (t) => to(clamp(t, 0, T), 3);
/** The part of the picture that is looked at: its middle, and how many times larger it is than the whole. */
export const view = ({ x, y, zoom }) => ({ x: to(clamp(x, -FAR, FAR), 5), y: to(clamp(y, -FAR, FAR), 5), zoom: to(clamp(zoom, 1, ZOOM_MOST), 3) });
/** The state as the part of an address after '#'. Only what differs from a preset's own is written. */
export function toLink(state) {
  const p = PRESETS[state.preset], own = p && filmKey({ ...state, jets: p.jets(), stirs: [] }) === filmKey({ ...state, stirs: [] }) && p.jets().every((j, i) => j.ink === state.jets[i].ink);
  const parts = [`p=${state.preset}`];
  if (!own) parts[0] = 'j=' + state.jets.map((j) => [to(j.x, 4), to(j.y, 4), degrees(j.angle), WAY[j.time], j.ink, to(j.phase, 4), j.rounds, to(j.blow, 2), to(j.speed, 2)].join(',')).join(';');
  for (const key of Object.keys(CHOICES)) if (state[key] !== (own && p[key] !== undefined ? p[key] : FIRST[key])) parts.push(`${key}=${state[key]}`);
  if (state.stirs.length) parts.push('stir=' + state.stirs.map((s) => [s.x, s.y, s.at, s.turn].join(',')).join(';'));
  if (state.dir < 0) parts.push('dir=-1');
  if (state.block) parts.push(`block=${to(state.cut ?? 0, 4)}`);
  if (state.at != null) parts.push(`t=${moment(state.at)}`);
  if (state.view) parts.push(`view=${state.view.x},${state.view.y},${state.view.zoom}`);
  return parts.join('&');
}
/** The state a link asks for, on top of the first one. What it cannot read it leaves as it was. */
export function fromLink(text) {
  const q = new URLSearchParams(String(text).replace(/^#/, '')), known = (list, name) => name != null && Object.hasOwn(list, name), state = fresh(known(PRESETS, q.get('p')) ? q.get('p') : FIRST.preset);
  if (q.get('j') != null) {
    const list = [];
    for (const one of q.get('j').split(';').slice(0, 12)) {
      const [x, y, a, way, ink, phase, rounds, blow, speed] = one.split(','), n = [x, y, a].map(Number);
      if (n.some((v) => !Number.isFinite(v)) || !known(BACK, way)) continue;
      const or = (v, d) => (v === undefined || !Number.isFinite(+v) ? d : +v);
      list.push(settle(jet(clamp(n[0], -FAR, FAR), clamp(n[1], -FAR, FAR), clamp(n[2], -36000, 36000), BACK[way], known(INKS, ink) ? ink : INK_IDS[list.length % INK_IDS.length], {
        phase: clamp(or(phase, 0.1), 0, 1), rounds: clamp(Math.round(or(rounds, 2)), 1, 6), blow: clamp(or(blow, 0.9), 0.1, 3), speed: clamp(or(speed, 1), 0.2, 2) })));
    }
    if (list.length || q.get('j') === '') { state.jets = list; state.preset = ''; Object.assign(state, { medium: FIRST.medium, wrap: FIRST.wrap }); }
  }
  for (const [key, { of }] of Object.entries(CHOICES)) if (known(of, q.get(key))) state[key] = q.get(key);
  if (q.get('stir')) state.stirs = q.get('stir').split(';').map((s) => s.split(',').map(Number)).filter((n) => n.length >= 3 && n.every(Number.isFinite)).slice(0, STIRS_MOST).map(([x, y, at, turn = 2]) => stir(clamp(x, -FAR, FAR), clamp(y, -FAR, FAR), at, clamp(turn, -6, 6)));
  if (q.get('dir') === '-1') state.dir = -1;
  const said = (k) => (q.has(k) && Number.isFinite(+q.get(k)) ? +q.get(k) : null);
  if (said('block') != null) Object.assign(state, { block: true, cut: to(clamp(said('block'), -3, 3), 4) });
  if (said('t') != null) state.at = moment(said('t'));
  const [x, y, zoom] = (q.get('view') ?? '').split(',').map(Number);
  if (zoom >= 1.001 && Number.isFinite(x + y + zoom)) state.view = view({ x, y, zoom });
  return state;
}
