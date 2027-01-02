#!/usr/bin/env node
// judge.mjs — is it a film? One of grow.cpp's or break.cpp's is run again from its start alone, by the law of hard balls that the tutorial's box runs by (../tutorial/bounce.js). That law knows
// nothing of how the film was found.
//
//   node tenet/lab/judge.mjs film.json …                                   says of each whether every knock in its list happens, and no other, and how far the blue balls end from home
//   node tenet/lab/judge.mjs --page tenet/tutorial/balls.js film.json …    and writes how they start for the page
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { big, num, read, run, write } from '../tutorial/bounce.js';
import { HALF, NUDGE, ending, opening } from '../tutorial/particles.js';

const knocksOf = (hits) => hits.filter(([, , j]) => j >= 0), name = (i, j) => (i < j ? `${i}-${j}` : `${j}-${i}`);
/** Runs a start (whole numbers) and gives the meetings, and by how many radii each blue ball misses its place. */
export function outcome({ n, r, home, T, x, v, red }, nudge = -1) {
  const from = x.slice(); if (nudge >= 0) from[2 * nudge] += big(NUDGE * r); const end = run({ x: from, v, r, half: HALF, T }), to = ending({ n, r, home, red });
  return { hits: end.hits, misses: Array.from({ length: n }, (_, i) => Math.hypot(num(end.x[2 * (n + i)] - to[2 * i]), num(end.x[2 * (n + i) + 1] - to[2 * i + 1])) / r) };
}
/** What becomes of a film's start: how many knocks, whether they are those of its list, one after the other, and by how many radii the blue balls miss their places at most. */
export function judge({ n, r, T, home, start, rest, t, ball, red, redv, blue, bluev }) {
  const all = start?.map((z, k) => big(z) + big(rest[k])), film = red ? { n, r, home, T, red: red.join(' '), x: [...red, ...blue].map(read), v: [...redv, ...bluev].map(read) } : { n, r, home, T, x: all.slice(0, 4 * n), v: all.slice(4 * n) }, { hits, misses } = outcome(film), knocks = knocksOf(hits), miss = Math.max(...misses);
  const listed = red ? knocks.map(([at, i, j]) => [at, name(i, j)]) : t.map((at, e) => [at, name(ball[2 * e], ball[2 * e + 1])]).sort((a, b) => a[0] - b[0]), same = listed.length === knocks.length && knocks.every(([at, i, j], k) => name(i, j) === listed[k][1] && Math.abs(at - listed[k][0]) < 1e-9);
  return { film, knocks: knocks.length, redBlue: knocks.filter(([, i, j]) => i < n !== j < n).length, walls: hits.length - knocks.length, same, miss, good: same && miss < 1e-6 };
}
/** The red ball whose nudge spoils most of the blue ones, and how many of them then miss their places by more than a radius. */
export function sorest(film) { let ball = 0, most = -1; for (let b = 0; b < film.n; b++) { const { misses } = outcome(film, b), spoilt = misses.filter((m) => m > 1).length + Math.min(...misses) / 1e3; if (spoilt > most) { most = spoilt; ball = b; } } return { ball, spoilt: Math.floor(most) }; }

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = process.argv.slice(2), to = files[0] === '--page' ? files.splice(0, 2)[1] : null, out = []; let good = true;
  for (const file of files) {
    const j = judge(JSON.parse(readFileSync(file))), { film } = j, { n, r, home } = film; good &&= j.good;
    console.log(`${file}: ${j.good ? 'a film' : 'NO FILM'}: ${2 * n} balls, ${j.knocks} knocks, ${j.same ? 'those of its list' : 'NOT those of its list'}, ${j.redBlue} of red and blue, ${j.walls} at walls; blue misses its places by ${j.miss.toExponential(1)} radii at most`);
    if (!to || !j.good) continue;
    const digits = (all) => all.map((z) => write(z, 24)), blue = digits(film.x.slice(2 * n)), speeds = digits(film.v), red = film.red && digits(film.x.slice(0, 2 * n)), page = { ...film, red: red?.join(' '), x: opening({ n, r, home, red: red?.join(' '), blue: blue.join(' ') }), v: speeds.map(read) }, { misses } = outcome(page), { ball, spoilt } = sorest(page); good &&= Math.max(...misses) < 1e-6 && spoilt === n;
    console.log(`  as the page has it: blue misses by ${Math.max(...misses).toExponential(1)}; with red ball ${ball} nudged by a fiftieth of its radius ${spoilt} of ${n} blue balls miss by more than a radius${spoilt < n ? ', and the page says that ALL do: take another film' : ''}`);
    const rows = (all) => { const lines = []; for (let k = 0; k < all.length; k += 4) lines.push(`    ${all.slice(k, k + 4).join(' ')}`); return lines.join('\n'); }; out.push(`  { n: ${n}, r: ${r}, home: ${home}, nudge: ${ball}, ${red ? `red: \`\n${rows(red)}\`, ` : ''}blue: \`\n${rows(blue)}\`, speeds: \`\n${rows(speeds)}\` },`);
  }
  if (to && good) writeFileSync(to, `// balls.js — how the films in the box of balls begin (particles.js). Found by ../lab/break.cpp and ../lab/grow.cpp, tried and written by ../lab/judge.mjs.
// n of each colour, of radius r; red begins in a triangle about −home, and blue ends in one about home; in a billiard break each red ball has a place of its own (\`red\`), the cue ball's last, and lies still but for that one. \`nudge\` is the red ball whose nudge spoils most, \`blue\` where
// the blue balls are at the start, \`speeds\` how fast everybody is then, red first: x and y of each in turn. So many digits, because an error grows by as many as fourteen of them
// until the end; r, home and the sides of the box count as the browser's own numbers, to their last bit.
export const BALLS = [
${out.join('\n')}
];
`);
  process.exitCode = good ? 0 : 1;
}
