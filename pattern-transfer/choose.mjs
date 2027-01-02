#!/usr/bin/env node
// choices.json: which points make the best net of a surface, found beforehand, for the page to begin with. A surface with
// handles or crosscaps has few points of its own, and there the free ones are moved about for as long as it gets better.
//
//   node pattern-transfer/choose.mjs [--sigs oo,o2] [--seconds 20] [--out file]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { mul, placeOf } from '../mini/math.js';
import { catalog } from '../mini/catalog.js';
import { homeOf } from '../mini/fold.js';
import { surface } from '../mini/surface.js';
import { PLANES, bestNet, costOf, sitesIn } from './carry.js';
import { groundOf, netOf } from './net.js';

const { values: v } = parseArgs({ options: { sigs: { type: 'string' }, seconds: { type: 'string' }, out: { type: 'string' }, planes: { type: 'string' } } });
const file = v.out ?? join(import.meta.dirname, 'choices.json');
const read = () => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } };
const asked = v.sigs?.split(',') ?? catalog.filter((s) => !read()[s]);
let random = 7;
const chance = () => (random = (random * 16807) % 2147483647) / 2147483647;
// (the whole catalog, when no surface is named, but for those that a search has been spent on)

for (const sig of asked) for (const kind of (v.planes ?? '6,4').split(',')) {
  const scene = surface(sig), { G } = scene, plane = PLANES[kind], t0 = performance.now(), best = bestNet(scene, plane);
  if (!best) { console.log(sig, kind, 'none'); continue; }
  const first = best.cost, value = (choice) => { const net = netOf(scene, sitesIn(scene, choice)); return net ? costOf(scene, net, plane, 8) : Infinity; };
  let choice = best.choice.map((c) => (typeof c === 'number' && sitesIn(scene, [c])[0].order === 1 ? placeOf(sitesIn(scene, [c])[0].frame) : c)), cost = value(choice), size = 0.35;
  if (cost > best.cost + 1e-6) [choice, cost] = [choice, best.cost];
  // (a net on a cone alone leaves nothing to move: begin with the free places that the surface was given)
  const given = groundOf(scene).kinds;
  if (+(v.seconds ?? 20) > 0 && choice.every((c) => typeof c === 'number') && given.some((k) => k.order === 1)) { const all = given.map((k, i) => (k.order === 1 ? placeOf(k.frame) : i)), c = value(all); if (isFinite(c)) [choice, cost] = [all, c]; }
  const free = choice.flatMap((c, i) => (typeof c === 'number' ? [] : [i]));
  let tries = 0;
  while (free.length && performance.now() - t0 < 1000 * +(v.seconds ?? 20)) {
    // Move one of the free places, or now and then add one or leave one out.
    const next = choice.slice(), dice = chance(), spots = next.flatMap((c, i) => (typeof c === 'number' ? [] : [i])), i = spots[Math.floor(chance() * spots.length)];
    const somewhere = (p, r) => { const q = placeOf(mul(G.lift(p), G.slide(r, 2 * Math.PI * chance()))); return placeOf(homeOf(scene, G.lift(G.norm(q)))); };
    if (dice < 0.08 && next.length < 9) next.push(somewhere(scene.center, 2 * scene.inradius * chance()));
    else if (dice < 0.14 && spots.length > 1) next.splice(i, 1);
    else next[i] = somewhere(next[i], size * (0.1 + chance()));
    const c = value(next);
    tries++;
    if (c < cost - 1e-6) { [choice, cost] = [next, c]; } else size = Math.max(0.01, size * 0.985);
    if (size <= 0.0101) size = 0.35;
  }
  const all = read();
  (all[sig] ??= {})[kind] = [choice.map((c) => (typeof c === 'number' ? c : c.map((x) => +x.toFixed(6))))];
  writeFileSync(file, '{\n' + Object.entries(all).sort().map(([k, x]) => ` ${JSON.stringify(k)}: ${JSON.stringify(x)}`).join(',\n') + '\n}\n');
  console.log(sig, kind, `cost ${first.toFixed(3)} → ${cost.toFixed(3)} with ${choice.length} places after ${tries} tries`);
}
