// what waits under 'My jets' in the app
import test from 'node:test';
import assert from 'node:assert/strict';
import { join, keep, read, shapeOf, take, touched } from '../app/mine.js';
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

test('what another page has on show waits once, as it shows it now; and what was put aside stays, though another page shows the same and goes on with it', () => {
  const star = plain('star'), his = one(turned(star), star), shows = (link, page = '7') => ({ page, mine: [], shows: { ...one(link, star), page } });
  let mine = []; for (const link of [his.link, stirred(his.link), turned(his.link, 1)]) mine = join(mine, shows(link), '1');
  assert.deepEqual(all(mine), [turned(his.link, 1)]); assert.equal(mine[0].page, '7');
  mine = join(join([his], shows(his.link), '1'), shows(turned(his.link, 1)), '1'); assert.deepEqual(all(mine), [turned(his.link, 1), his.link]);
  assert.deepEqual(all(join(mine, { page: '7', mine: [{ ...one(FRIEND), page: '1' }], shows: null }, '1')), [his.link], 'what it has seen here is not news');
  assert.deepEqual(join([], shows(FRIEND), '1').length, 1); assert.deepEqual(join([], { page: '7', mine: [], shows: one(FRIEND) }, '1'), [], 'what he has not touched there does not wait here');
});

test('three pages of the app lose nothing of each other, unless more than eight wait: thousands of presses at random', () => {
  let seed = 5, pages = 0; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, pick = (list) => list[Math.floor(rnd() * list.length)], ids = Object.keys(PRESETS);
  let full = 0, looks = 0, most = 0; // how many waited at the fullest moment of an act
  for (let walk = 0; walk < 80; walk++) {
    let store = null, aside = new Set(); // what some page has put aside, and none has taken out since
    const show = (p, link, start = link) => { const now = take(p.mine, { link, start }); p.mine = now.mine; p.here = { link, start: now.start, his: {} }; aside.delete(shapeOf(link)); };
    const load = (link) => { const p = { id: String(++pages), mine: [], seen: store }; if (store) p.mine = join([], { ...store, shows: link ? store.shows : null }, p.id); most = Math.max(most, p.mine.length); show(p, link ?? store?.shows.link ?? plain('star'), link ? undefined : store?.shows.start); return p; };
    const put = (p, behind) => { const x = { ...p.here, left: ++clock }; p.mine = keep(p.mine, x, behind); most = Math.max(most, p.mine.length); if (p.mine.some((y) => shapeOf(y.link) === shapeOf(x.link))) aside.add(shapeOf(x.link)); };
    const write = (p) => { if (store && p.seen !== store) p.mine = join(p.mine, store, p.id); most = Math.max(most, p.mine.length); store = p.seen = { page: p.id, mine: p.mine, shows: { ...p.here, page: p.id } }; };
    const open = [load(), load(), load()]; for (const p of open) write(p);
    for (let act = 0; act < 60; act++) {
      const n = Math.floor(rnd() * 3), p = open[n], what = rnd(); most = 0;
      if (what < 0.2) { put(p); show(p, plain(pick(ids))); }
      else if (what < 0.32) p.here = { ...p.here, link: stirred(p.here.link) };
      else if (what < 0.62) p.here = { ...p.here, link: turned(p.here.link, Math.floor(rnd() * read(p.here.link).jets.length)) };
      else if (what < 0.68) { if (touched(p.here)) put(p); show(p, pick([FRIEND, p.here.link, open[(n + 1) % 3].here.link])); }
      else if (what < 0.74) open[n] = load(pick([undefined, plain('pair'), p.here.link]));
      else if (p.mine.length) { const [x] = p.mine, from = p.here; show(p, x.link, x.start); const to = p.here; p.here = from; put(p, true); p.here = to; }
      write(open[n]);
      const there = new Set(store.mine.map((x) => shapeOf(x.link))); assert.equal(there.size, store.mine.length, 'nothing is there twice'); assert.ok(there.size <= 8);
      for (const x of aside) { looks++; if (there.has(x)) continue; full++; aside.delete(x); assert.equal(most, 8, `${x} is gone, though no more than ${most} waited`); }
    }
  }
  assert.ok(looks > 5000 && full > 50, `${looks} looks, more than eight ${full} times`);
});
