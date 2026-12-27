#!/usr/bin/env node
// app.mjs <dump.json> <dump.u.bin> <dump.w.bin> — the app's own two-way flow as flow files, from a dump of its engine (dump.mjs): flows/app.bin, the wind, and flows/app-blown.bin, the part of it
// that the jets that blow make, by which today's film moves its pictures.
import { readFileSync, writeFileSync } from 'node:fs';
import { modes } from '../harmonics.js';
import { pack, unpack } from '../flows.js';

const [json, u, w] = process.argv.slice(2), data = JSON.parse(readFileSync(json, 'utf8')), L = 80, N = 60, big = modes(data.L), list = modes(L), at = new Map(big.map(([l, m], i) => [1000 * l + m, i]));
for (const [file, name, lawful] of [[w, 'app', true], [u, 'app-blown', false]]) {
  const b = readFileSync(file), all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), a = new Float32Array(N * list.length), every = data.N / N;
  for (let k = 0; k < N; k++) list.forEach(([l, m], i) => { a[k * list.length + i] = data.pace * all[k * every * big.length + at.get(1000 * l + m)]; });
  const bytes = pack({ L, N, a }, { lawful }), back = unpack(bytes); let off = 0, size = 0;
  for (let i = 0; i < a.length; i++) { const g = list[i % list.length][0] ** 2; off += g * (back.a[i] - a[i]) ** 2; size += g * a[i] ** 2; }
  writeFileSync(new URL(`../flows/${name}.bin`, import.meta.url), bytes); console.log(`${name}: ${(bytes.length / 1024).toFixed(0)} kB; ${(100 * Math.sqrt(off / size)).toFixed(2)} % from the dump${lawful ? ' (the law put on it, and the rounding)' : ''}`);
}
