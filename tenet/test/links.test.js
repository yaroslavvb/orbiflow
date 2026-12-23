// The link: a state goes into an address and comes out the same, and rubbish in an address does no harm.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flowAt, solve } from '../engine/vortex.js';
import { CHOICES, INK_IDS, PRESETS, STIRS_MOST, T, ZOOM_MOST, filmChoice, filmKey, fresh, fromLink, jet, real, settle, stir, toLink, view } from '../stage/model.js';

/** What a state shows, without the numbers its jets and stirs are called by. */
const shown = ({ jets, stirs, ...rest }) => ({ ...rest, jets: jets.map(({ id, ...j }) => j), stirs: stirs.map(({ id, ...s }) => s) });
/** The same, with every number rounded as the link rounds it: places to .0001, angles to .1 degree, moments to .001 second. */
const rounded = (state) => {
  const s = shown(state), to = (v, k) => (Math.round(v * k) || 0) / k;
  for (const j of s.jets) { for (const [k, n] of [['x', 1e4], ['y', 1e4], ['phase', 1e4], ['blow', 100], ['speed', 100]]) j[k] = to(j[k], n); j.angle = to((j.angle * 180) / Math.PI, 10); }
  if (s.at != null) s.at = to(s.at, 1000);
  if (s.block) s.cut = to(s.cut ?? 0, 1e4); else { delete s.block; delete s.cut; }
  return s;
};
/** There and back; and what comes back writes the same link again. */
function trip(state) {
  const link = toLink(state), back = fromLink(`#${link}`);
  assert.deepEqual(rounded(back), rounded(state), link);
  assert.equal(toLink(back), link);
  return back;
}
const IDS = Object.keys(PRESETS);
const random = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

test('every preset goes through a link unchanged, by its name alone', () => {
  for (const id of Object.keys(PRESETS)) { assert.equal(toLink(fresh(id)), `p=${id}`); assert.equal(filmKey(trip(fresh(id))), filmKey(fresh(id))); }
});

test('every value of every choice goes through, on a preset and on jets of his own', () => {
  for (const [key, { of }] of Object.entries(CHOICES)) for (const value of Object.keys(of)) for (const id of Object.keys(PRESETS)) {
    assert.equal(trip(fresh(id, { [key]: value }))[key], value);
    const own = fresh(id, { [key]: value });
    own.jets[0].x -= 0.1; own.preset = '';
    assert.equal(trip(own)[key], value);
  }
});

test('jets that were moved, aimed, flipped, added and taken away go through', () => {
  const rnd = random(5), whole = (n) => Math.floor(n * rnd());
  for (let k = 0; k < 60; k++) {
    const s = fresh(IDS[k % IDS.length]);
    s.preset = '';
    s.jets = Array.from({ length: 1 + (k % 12) }, () => jet(3 * rnd() - 1.5, 3 * rnd() - 1.5, whole(721) - 360, whole(3) - 1, INK_IDS[whole(INK_IDS.length)],
      { phase: rnd(), rounds: 1 + whole(6), blow: 0.1 + rnd(), speed: 0.2 + 1.8 * rnd() }));
    trip(s);
    s.jets.forEach(settle); // as a hand leaves them: the link opens the very same film, to the last bit
    assert.equal(filmKey(trip(s)), filmKey(s));
  }
  // a preset with one jet turned round, as the stage leaves it, is written jet by jet; turned back, it says the same as the preset
  const star = fresh('star', { preset: '' }), was = filmKey(star);
  star.jets[2].time = -1;
  assert.match(toLink(star), /^j=/); assert.notEqual(filmKey(trip(star)), was);
  // at the side of a very wide window, and turned round ten times
  const far = fresh('star', { preset: '' });
  Object.assign(far.jets[0], { x: 3.94, angle: 3701.4 * Math.PI / 180 }); far.jets.forEach(settle);
  assert.equal(trip(far).jets[0].x, 3.94); assert.equal(filmKey(trip(far)), filmKey(far)); assert.match(toLink(far), /^j=3\.94,[^,]*,3701\.4,/);
});

test('a picture that he emptied stays empty', () => {
  assert.equal(trip({ ...fresh('wheel'), preset: '', jets: [] }).jets.length, 0);
  assert.equal(fromLink('#j=rubbish').preset, 'star');
});

test('stirs, the block of time, the moment, the way it plays and the part that is looked at go through', () => {
  const rnd = random(9);
  for (let k = 0; k < 40; k++) {
    const s = fresh(IDS[k % IDS.length]);
    s.stirs = Array.from({ length: k % (STIRS_MOST + 1) }, () => stir(2 * rnd() - 1, 2 * rnd() - 1, T * rnd(), rnd() < 0.5 ? 2 : -2));
    if (k % 2) Object.assign(s, { block: true, cut: 2 * rnd() - 1 });
    if (k % 3) s.at = T * rnd();
    if (k % 5 === 0) s.dir = -1;
    if (k % 4 === 0) s.view = view({ x: 3 * rnd() - 1.5, y: 3 * rnd() - 1.5, zoom: 1.001 + (ZOOM_MOST - 1.001) * rnd() }); // as the stage leaves it
    assert.equal(filmKey(trip(s)), filmKey(s));
  }
  for (const s of [fresh('pair', { block: true, cut: 0 }), fresh('pair', { at: 0 }), fresh('pair', { at: T })]) trip(s);
});

// ---- rubbish
/** Whatever the address said, this must hold of the state. */
function sound(state, text) {
  const say = `from ${JSON.stringify(text)}`, one = (v, list) => assert.ok(list.includes(v), `${String(v)} is none of ${list}, ${say}`);
  const among = (v, a, b) => assert.ok(typeof v === 'number' && v >= a && v <= b, `${v} is not in ${a}..${b}, ${say}`);
  for (const [key, { of }] of Object.entries(CHOICES)) { one(state[key], Object.keys(of)); one(real(state, key), Object.keys(of)); }
  assert.ok(state.jets.length <= 12 && state.stirs.length <= 6, say);
  assert.ok(state.jets.length || new URLSearchParams(String(text).replace(/^#/, '')).get('j') === '', `no jets, ${say}`); // only where the link says so
  for (const j of state.jets) {
    assert.ok(Number.isFinite(j.angle), say);
    one(j.time, [1, -1, 0]); one(j.ink, INK_IDS); one(j.rounds, [1, 2, 3, 4, 5, 6]);
    among(j.x, -9, 9); among(j.y, -9, 9); among(j.phase, 0, 1); among(j.blow, 0.1, 3); among(j.speed, 0.2, 2);
  }
  for (const s of state.stirs) { among(s.x, -9, 9); among(s.y, -9, 9); among(s.at, 0, T); among(s.turn, -6, 6); }
  if (state.at != null) among(state.at, 0, T);
  if (state.block) among(state.cut, -3, 3);
  if ('view' in state) { among(state.view.zoom, 1.001, ZOOM_MOST); among(state.view.x, -9, 9); among(state.view.y, -9, 9); }
  one(state.dir, [1, -1]); assert.equal(toLink(fromLink(toLink(state))), toLink(state), say);
}
/** Has it a film with nothing but numbers in it? After one sweep, which is enough to see it. */
function films(state) {
  const film = solve(state.jets, { ...filmChoice(state), slices: 24, tol: Infinity });
  return film.table.every(Number.isFinite) && [[0, 0], [0.4, -0.3]].every(([x, y]) => [0, 12, 24].every((m) => flowAt(film, m, x, y).flat().every(Number.isFinite)));
}

test('rubbish in a link does no harm', () => {
  const rnd = random(21), pick = (a) => a[Math.floor(a.length * rnd())], keys = ['p', 'j', 'medium', 'feel', 'wrap', 'cue', 'meet', 'stir', 'dir', 'block', 't', 'view', 'x', ''];
  const words = ['star', 'water', 'honey', 'gas', 'ideal', 'loop', 'take', 'both', 'none', 'f', 'b', 't', 'azure', 'NaN', 'Infinity', '-Infinity', 'null', 'undefined', '1e9', '-1e9',
    '0', '-0', '.', '-', '', ' ', '%', '%zz', '%00', '%F0%9F%8C%80', '<b>', '"', '\\', '\n', '77', '-45', '0x1f', '3.7', '1,2', '1e40', '\u0000', '\ud800'];
  const some = (most, make, glue) => Array.from({ length: Math.floor(most) }, make).join(glue);
  const value = () => some(40 * rnd() * rnd(), () => pick(words) + pick([',', ',', ',', ';', '', '&', '=', '+']), '');
  const text = () => some(5 * rnd(), () => pick(keys) + pick(['=', '=', '=', '', '==']) + value(), pick(['&', '&', '#', '?', ';']));
  for (let k = 0; k < 600; k++) { const t = text(), s = fromLink(t); sound(s, t); if (k % 8 === 0) assert.ok(films(s), t); }
  for (const t of ['', '#', '##', undefined, null, 42, {}, 'j='.padEnd(5000, '1,2,3,f;'), `stir=${'1,2,3;'.repeat(900)}`]) sound(fromLink(t), t);
});
test('nor do the names that every object has', () => {
  for (const name of ['toString', 'constructor', 'valueOf', '__proto__', 'hasOwnProperty']) {
    for (const t of [`p=${name}`, ...Object.keys(CHOICES).map((key) => `${key}=${name}`), `j=0,0,0,${name},azure`, `j=0,0,0,f,${name}`]) sound(fromLink(t), t);
  }
});
test('nor a link of the first version: what is no longer there is left out', () => {
  for (const t of ['p=relay&feel=none&home=1', 'p=crossfire&medium=gas&meet=flash', 'p=star&feel=some&wrap=bounce&meet=add', 'j=-0.4,0,0,f,azure&feel=forward&medium=gas']) sound(fromLink(t), t);
  assert.equal(fromLink('p=relay').preset, 'star'); assert.equal(fromLink('p=star&wrap=bounce&feel=some').wrap, 'bounce');
});
test('nor a stir a very long way off', () => {
  for (const t of ['stir=1e40,0,300,20', 'stir=1e45,0,300,20', 'stir=0,-1e99,300']) { sound(fromLink(t), t); assert.ok(films(fromLink(t)), t); }
});
