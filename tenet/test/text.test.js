// The tutorial's sentences that rest on a measurement say what lab/numbers.json says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const html = read('../tutorial/index.src.html'), n = JSON.parse(read('../lab/numbers.json'));
const said = (name) => {
  const m = html.match(new RegExp(`<span data-say="${name}">([^<]*)</span>`));
  assert.ok(m?.[1].trim(), `the tutorial says something in its sentence "${name}"`);
  return m[1].replace(/\s+/g, ' ').trim();
};
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, and the text says ${b}`);

test('how many arrangements settle', () => {
  const runs = [n.odds.water.take, n.odds.water.loop, n.odds.ideal.take], sum = (how) => runs.reduce((v, run) => v + run[how].settled, 0), all = runs.length * n.odds.of;
  const [, films, arrangements] = said('odds').match(/^Of (\d+) films, from (\d+) random arrangements/);
  assert.deepEqual([all, n.odds.of], [+films, +arrangements]);
  assert.equal(sum('mixed'), all, 'all of them settle');
  near(sum('sharp') / all, 1 / 6, 0.03, 'one in six with a sharp flow');
});
test('how far a stir reaches back', () => {
  const { before, after } = n.stir.both.forward, [, times] = said('stir').match(/(\d+) times as far after it as before it/);
  near(after / before, +times, 4, 'how much farther after the stir');
});
test('how fast an error grows in the ideal fluid', () => {
  const [, times, seconds] = said('bits').match(/about (\d+) times in (\d+) s/), { median } = n.nudge.every.ideal;
  near(median[n.nudge.about.seconds.indexOf(+seconds)], +times, 5, 'growth of an error');
});
test('what one particle does to the way home of the gas', () => {
  const { at, alone, taken } = n.poke, [, seconds, percent] = said('gas').match(/^Take one particle out at (\d) s, and at the end ([\d.]+)% of the lattice is wrong/);
  assert.equal(at, +seconds);
  assert.deepEqual(alone, { wrong: 0, out: 0 }, 'left alone, every node and all of the ink is as it was');
  for (const part of taken.wrong) near(100 * part, +percent, 0.1, 'how much of the lattice is wrong');
  for (const part of taken.out) near(part, 1, 0.1, 'how much ink is still out');
});
test('how the blobs differ from a grid', () => {
  const { blobs, grid } = n.compare.one.went;
  assert.match(said('compare'), /half as far again in 3 s/);
  assert.equal(n.compare.about.seconds, 3);
  near(blobs / grid, 1.5, 0.08, 'how much farther');
});
test('the ink does not stop when the fluid does', () => {
  assert.match(said('freeze'), /glides on/);
  assert.equal(n.freeze.smooth.whole.half, 0);
  assert.ok(n.freeze.smooth.ink.half > 0.5 * n.freeze.smooth.ink.mean);
});
