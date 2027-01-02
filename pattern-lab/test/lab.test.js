// What the patterns stand on, in plain Node: the sites and the tile of every surface of Mini's catalog, and what the
// page says of its own numbers. node --test pattern-lab/test/*.test.js
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { catalog } from '../../mini/catalog.js';
import { ORIGIN, apply, mul, near, placeOf } from '../../mini/math.js';
import { surface } from '../../mini/surface.js';
import { FIGURES, groundOf, patterns, usual, valuesFor } from '../patterns.js';
import { CONE, CORNER, MOST, sitesOf, standing } from '../sites.js';
import { SIDES, cornersAt, evenSeed, tileOf } from '../tile.js';
import { CARDS, QUICK, SHOWN, SOME, SOURCES, TRIES } from '../words.js';

const scores = JSON.parse(readFileSync(new URL('../scores.json', import.meta.url), 'utf8'));
const scenes = catalog.map((sig) => surface(sig));
const grounds = new Map(scenes.map((scene) => [scene, groundOf(scene).sites]));

test('every finite cone and corner of every surface has a site of its order', () => {
  for (const scene of scenes) {
    const { kinds, list } = grounds.get(scene);
    const told = (kind) => kinds.filter((s) => s.kind === kind && s.order > 1).map((s) => s.order).sort().join();
    const has = (kind) => scene.features.filter((f) => f.kind === kind && f.order > 1 && f.order < Infinity).map((f) => f.order).sort().join();
    assert.equal(told(CONE), has('cone'), scene.sig);
    assert.equal(told(CORNER), has('corner'), scene.sig);
    assert.ok(list.length > 0 && list.length <= MOST, scene.sig);
  }
});

test('the discs of the sites never overlap, so a swirl in one is whole', () => {
  for (const scene of scenes) {
    const { list } = grounds.get(scene), finite = list.filter((s) => s.kind <= CORNER);
    for (const a of finite) for (const b of finite)
      if (a !== b) assert.ok(scene.G.dist(placeOf(a.frame), placeOf(b.frame)) >= a.reach + b.reach - 1e-4, scene.sig);
  }
});

test('a mirror of a corner runs where its angle begins', () => {
  for (const scene of scenes) {
    const { kinds, motions } = grounds.get(scene), { G } = scene;
    for (const s of kinds.filter((s) => s.kind === CORNER)) {
      const F = standing(s), flip = mul(G.inverse(F), mul(motions.find((g) => {
        const m = mul(G.inverse(F), mul(g, F));
        return G.hand(m) < 0 && near(placeOf(m), ORIGIN, 1e-5) && Math.abs(m[3]) < 1e-5 && m[0] > 0;
      }) ?? [NaN], F));
      assert.ok(near(flip, [1, 0, 0, 0, -1, 0, 0, 0, 1], 1e-4), scene.sig + ' ' + s.order);
    }
  }
});

test('the sides of a tile come in pairs, and what one gains the other loses', () => {
  for (const scene of scenes) {
    const tile = tileOf(scene, scene.center), shown = tile.sides.filter((s) => s.shown);
    assert.ok(tile.sides.length <= SIDES, scene.sig);
    for (const s of shown) {
      const t = tile.sides.find((u) => near(u.outward, s.inward, 1e-4));
      if (!t) { assert.ok(scene.walls.length > 70, scene.sig + ': a side without its partner'); continue; }
      assert.ok(Math.abs(s.bow + t.bow) < 1e-9, scene.sig);
      if (s === t && s.hand < 0) assert.equal(s.wave, 0, scene.sig + ': a side on a mirror stays straight');
    }
  }
});

test('every number that a shader gets is one, on every surface', () => {
  for (const scene of scenes) for (const p of patterns.slice(1)) {
    const all = valuesFor(p, scene, usual());
    for (const [name, v] of Object.entries(all)) assert.ok([v].flat().every(Number.isFinite), `${scene.sig} ${p.id} ${name}`);
  }
});

test('the even point makes the sides of a snub alike', () => {
  for (const sig of ['442', '632', '532', '237']) {
    const scene = surface(sig), sites = sitesOf(scene), seed = evenSeed(scene, sites.motions);
    const far = tileOf(scene, seed).sides.filter((s) => s.shown).map((s) => s.distance);
    assert.ok(Math.max(...far) - Math.min(...far) < 1e-3, sig);
    assert.equal(cornersAt(scene, sites, seed).length, sites.list.length);
  }
});

test('the page says of its numbers what they are', () => {
  const fails = (id) => [...scores.chiral.filter((s) => scores.left[id][s] < scores.least), ...scores.mirrored.filter((s) => scores.left[id][s] > scores.most)];
  const good = Object.keys(CARDS).filter((id) => !fails(id).length).sort();
  assert.deepEqual(good, ['bent', 'figure', 'pinwheel', 'ratchet', 'stirred']);
  assert.deepEqual(fails('snub'), ['o']);
  assert.ok(Math.abs(scores.left.quotient['632'] - scores.left.quotient['*632']) < 0.05, '632 and *632 look the same in the Quotient');
  assert.ok(fails('quotient').includes('*632'));
});

test('every picture, pattern and surface that the page names is there', () => {
  assert.deepEqual(Object.keys(CARDS).sort(), patterns.map((p) => p.id).sort());
  for (const id of Object.keys(CARDS)) for (const s of SHOWN)
    assert.ok(existsSync(new URL(`../../docs/pattern-lab/img/${id}--${s.replaceAll('*', 's')}.webp`, import.meta.url)), id + ' ' + s);
  for (const s of [...SHOWN, ...QUICK, ...SOME, ...TRIES.map((t) => t.go.k)]) assert.ok(surface(s), s);
  for (const { go } of TRIES) assert.ok(CARDS[go.a] && (go.b === 'mirror' || CARDS[go.b]) && (go.shape ?? 0) < FIGURES.length);
  for (const { works } of SOURCES) for (const w of works) assert.ok(w.seen === 'memory' || /^https?:/.test(w.url), w.who);
});
