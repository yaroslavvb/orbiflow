// The solve and the store of films put together (film-wire.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { wireFilms } from '../src/film-wire.js';
import { buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { buildJets, JET_ENGINE } from '../src/jets.js';
import { makeModel } from '../src/model.js';
import { tcParse, tcSet } from '../src/tc-store.js';

function rig(films = {}) {
  let hear, t = 0;
  const it = { looked: [], kept: [], given: [], waits: [], takes: true, read: 'its own film', speed: undefined, open(sig, text) { const m = makeModel(sig); tcSet({ ...tcParse(text), sig: tcSigOf(m) }); it.domain = buildFluidDomain(m); it.set = buildJets(m, it.domain); }, say: (what) => hear(what), at: (ms) => { t = ms; }, runWaits() { for (const go of it.waits.splice(0)) go(); }, settle: () => new Promise((go) => setTimeout(go, 0)) };
  const fluid = { onFilm(fn) { hear = fn; return () => { hear = null; }; }, giveFilm(f) { it.given.push(f); return it.takes; }, readFilm: ({ soon }) => { soon(it.read); return null; } };
  const store = { async findFilm(key) { it.looked.push(key); return typeof films === 'function' ? films(key) : null; }, async keepFilm(key, film) { it.kept.push([key, film]); } };
  it.off = wireFilms(fluid, () => ({ domain: it.domain, set: it.set, engine: JET_ENGINE, speed: it.speed }), { store, calm: (go) => it.waits.push(go), later: (go) => it.waits.push(go), now: () => t });
  return it;
}

test('a film that is there is given, and not kept again', async () => {
  const it = rig(() => 'a film');
  it.open('*442', 'c2.1.0.0_t2.r0.0.0');
  it.say('comes'); await it.settle(); it.say('begins'); it.say('ends'); it.runWaits();
  assert.deepEqual([it.looked.length, it.given, it.kept], [1, ['a film'], []]);
});

test('where there is none the solve’s own is kept, by the same word', async () => {
  const it = rig();
  it.open('*442', 'c2.1.0.0_t2.r0.0.0');
  it.say('comes'); await it.settle(); it.say('begins'); it.say('ends'); assert.equal(it.kept.length, 0); it.runWaits();
  assert.deepEqual(it.kept, [[it.looked[0], 'its own film']]);
});

test('one that the solve would not take any more does not stand in the way of its own', async () => {
  const it = rig(() => 'a film');
  it.takes = false;
  it.open('*442', 'c2.1.0.0_t2.r0.0.0');
  it.say('comes'); await it.settle(); it.say('ends'); it.runWaits();
  assert.equal(it.kept.length, 1);
});

test('without a time reversal nothing is looked for or kept', async () => {
  const it = rig(() => 'a film');
  it.open('*442', 'c2.1.0.0_t2.1.0.0');
  it.say('comes'); await it.settle(); it.say('ends'); it.runWaits();
  assert.deepEqual([it.looked, it.given, it.kept], [[], [], []]);
});

test('a film that comes for a piece that has gone is not given, nor is one kept that another setting has changed', async () => {
  const it = rig(() => 'a film');
  it.open('*442', 'c2.1.0.0_t2.r0.0.0'); it.say('comes');
  it.open('*632', 'g1_c2.0.1_t2.0.r0');
  await it.settle();
  assert.deepEqual(it.given, []);
  const other = rig();
  other.open('*442', 'c2.1.0.0_t2.r0.0.0'); other.say('comes'); await other.settle(); other.say('ends');
  other.speed = 40; other.runWaits();
  assert.deepEqual(other.kept, []);
});

test('under a slider the last piece alone is looked for', async () => {
  const it = rig(), of = (sig) => { it.open(sig, 'c2.1.0.0_t2.r0.0.0'); it.say('comes'); };
  it.at(1000); of('*442'); it.at(1016); of('*442'); it.at(1032); of('*442'); await it.settle();
  assert.equal(it.looked.length, 1);
  it.runWaits(); await it.settle();
  assert.equal(it.looked.length, 2);
});
