// what waits under 'My jets' in the app
import test from 'node:test';
import assert from 'node:assert/strict';
import { keep, read, shapeOf, take, touched } from '../app/mine.js';
import { CHOICES, PRESETS, fresh, toLink } from '../stage/model.js';

let clock = 0;
const plain = (id, more = {}) => toLink(fresh(id, more));
const turned = (link, i = 0) => { const s = read(link), j = s.jets[i]; j.time = j.time === 1 ? -1 : j.time === -1 ? 0 : 1; s.preset = ''; return toLink(s); };
const stirred = (link, n = 1) => { const s = read(link); for (let i = 0; i < n; i++) s.stirs.push({ id: 90 + i, x: 0.1 * (s.stirs.length + 1), y: 0.1, at: 1, turn: 1 }); return toLink(s); };
const one = (link, start = link) => ({ link, start, his: {}, left: ++clock });
const all = (list) => list.map(({ link }) => link);
const FRIEND = 'j=0,0.5,90,f,vermilion,0,1,1,1;0,-0.5,270,b,azure,0.5,1,1,1';

test('a ready arrangement as it comes is nobody’s, in whatever fluid, time and look, and neither is an empty picture', () => {
  for (const id of Object.keys(PRESETS)) {
    assert.deepEqual(keep([], one(plain(id))), [], id);
    for (const [key, { of }] of Object.entries(CHOICES)) for (const v of Object.keys(of)) assert.deepEqual(keep([], one(plain(id, { [key]: v }))), [], `${id}, ${key} ${v}`);
    const round = turned(turned(turned(plain(id)))); assert.notEqual(round, plain(id)); assert.deepEqual(keep([], one(round, plain(id))), [], `${id}, with a jet turned until it was as before`);
    assert.equal(keep([], one(stirred(plain(id)), plain(id))).length, 1, `${id}, stirred`); assert.equal(keep([], one(turned(plain(id)), plain(id))).length, 1, `${id}, with a jet turned`);
  }
  const none = read(FRIEND); none.jets = []; assert.deepEqual(keep([], one(toLink(none), FRIEND)), []);
});

test('the same jets with the same stirs wait once, as he left them last; with other stirs they are something else', () => {
  const his = turned(plain('star')), honey = toLink({ ...read(his), medium: 'honey' });
  assert.deepEqual(all(keep(keep([], one(his, plain('star'))), one(honey, plain('star')))), [honey]);
  const more = stirred(his, 2); assert.deepEqual(all(keep(keep([], one(more, plain('star'))), one(his, plain('star')))), [his, more]);
});

test('the last one comes first, and jets of his own before those that he only stirred or that a link brought', () => {
  let mine = []; const own = ['star', 'pair'].map((id) => one(turned(plain(id)), plain(id))), poked = one(stirred(plain('mill')), plain('mill')), friend = one(FRIEND);
  for (const x of [own[0], friend, own[1], poked]) mine = keep(mine, x);
  assert.deepEqual(mine, [own[1], own[0], poked, friend]);
});

test('of more than eight the oldest goes, but none of his own for a light one', () => {
  const ids = Object.keys(PRESETS), own = Array.from({ length: 9 }, (_, i) => one(turned(plain(ids[i % 7]), i < 7 ? 0 : 1), plain(ids[i % 7]))), light = ids.map((id) => one(stirred(plain(id)), plain(id)));
  let mine = []; for (const x of own.slice(0, 6)) mine = keep(mine, x); for (const x of light) mine = keep(mine, x, x === light[3]);
  assert.equal(mine.length, 8); for (const x of own.slice(0, 6)) assert.ok(mine.includes(x)); assert.deepEqual(mine.filter((x) => light.includes(x)), [light[6], light[5]]);
  for (const x of own.slice(6)) mine = keep(mine, x);
  assert.deepEqual(mine, own.slice(1).reverse()); assert.deepEqual(keep(mine, one(FRIEND)), mine);
});

test('jets that wait and are opened by a link wait no longer, and it is known where they began', () => {
  const his = one(turned(plain('star')), plain('star')), other = one(FRIEND), mine = [other, his], link = toLink({ ...read(his.link), medium: 'ideal' });
  assert.deepEqual(take(mine, one(link)), { mine: [other], start: plain('star') }); assert.deepEqual(take(mine, one(plain('star'))), { mine, start: plain('star') });
  assert.equal(keep(mine, one(link))[0].start, plain('star'), 'nor is it forgotten when another page has them by their link alone'); assert.equal(keep([one(link)], his)[0].start, plain('star'));
});

test('whatever leaves the picture waits, whole and once, until more than eight do: thousands of presses at random', () => {
  let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, pick = (list) => list[Math.floor(rnd() * list.length)];
  const ready = new Set(Object.keys(PRESETS).map((id) => shapeOf(plain(id)))), jetsOf = (link) => shapeOf(toLink({ ...read(link), stirs: [] })), light = (x) => jetsOf(x.link) === jetsOf(x.start), without = (list, link) => list.filter((x) => shapeOf(x.link) !== shapeOf(link));
  let full = 0;
  for (let walk = 0; walk < 60; walk++) {
    let mine = [], here = one(plain('star')), made = []; // what he has had on show, each thing as he left it last
    const comes = (link, start = link) => { const now = take(mine, { link, start }); mine = now.mine; made = without(made, link); here = one(link, now.start); };
    const leaves = (behind) => {
      const x = { ...here, left: ++clock }; mine = keep(mine, x, behind); made = without(made, x.link); if (!ready.has(shapeOf(x.link))) made.push(x);
      const gone = made.filter((m) => !mine.some((y) => shapeOf(y.link) === shapeOf(m.link))); if (!gone.length) return;
      full++; assert.deepEqual([gone.length, mine.length], [1, 8], gone[0].link); made = without(made, gone[0].link);
      const alike = mine.filter((y) => light(y) === light(gone[0])); assert.ok(alike.every((y) => y.left > gone[0].left), 'the oldest goes'); assert.ok(light(gone[0]) || !mine.some(light), 'a light one goes first');
    };
    for (let act = 0; act < 100; act++) {
      const what = rnd();
      if (what < 0.25) { leaves(); comes(plain(pick(Object.keys(PRESETS)))); }
      else if (what < 0.45) here = { ...here, link: stirred(here.link) };
      else if (what < 0.65) here = { ...here, link: turned(here.link, Math.floor(rnd() * read(here.link).jets.length)) };
      else if (what < 0.72) { const link = pick([FRIEND, stirred(FRIEND), ...all(made)]); if (touched(here)) leaves(); comes(link); } // what he has not touched the browser's Back has
      else if (mine.length) { const [x] = mine, from = here; comes(x.link, x.start); const to = here; here = from; leaves(true); here = to; }
      assert.deepEqual(mine.map((x) => shapeOf(x.link)).sort(), made.map((x) => shapeOf(x.link)).sort());
    }
  }
  assert.ok(full > 100, `more than eight, ${full} times`);
});
