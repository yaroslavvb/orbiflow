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

test('how many arrangements have one flow', () => {
  const runs = [n.odds.water.take, n.odds.water.loop, n.odds.ideal.take], { plain } = n.odds, [, films, arrangements, repeated, one] = said('odds').match(/^Of (\d+) films, from (\d+) random arrangements of two to six jets, plain repetition settles (\d+)\. With the mixing (\d+) are found with one flow/);
  assert.deepEqual([runs.length * n.odds.of, n.odds.of, [plain.water.take, plain.water.loop, plain.ideal.take].reduce((sum, run) => sum + run.settled, 0), runs.reduce((sum, run) => sum + run.one, 0)], [+films, +arrangements, +repeated, +one]);
  assert.equal(runs.reduce((sum, run) => sum + run.none, 0), 0, 'the others are all found with a blur');
  assert.match(html, /For the other nine each kind/);
  assert.equal(films - one, 9);
  const few = (jets) => [1, 2].map((k) => runs.flatMap((run) => run.byJets).filter(([of]) => jets.includes(of)).reduce((sum, row) => sum + row[k], 0));
  const [, a, b, c, d] = said('more').match(/^Of the random arrangements, (\d+) of the (\d+) films with two to four jets have one, and (\d+) of the (\d+) with five or six/);
  assert.deepEqual([...few([2, 3, 4]), ...few([5, 6])], [a, b, c, d].map(Number));
});
test('the line of the chart that is said never to settle does not', () => {
  const [, id] = read('../tutorial/charts.js').match(/UNMIXED = '(\w+)'/), enough = 0.001;
  assert.ok(n.settle[id].plain.every((v) => v > 100 * enough), `${id}, unmixed, stays far above the dashed line`);
  for (const k of ['star', 'pair', 'mill']) assert.ok(n.settle[k].mixed.some((v) => v < enough), `${k}, mixed, settles`);
});
test('how far a stir reaches to its other side', () => {
  const [, times] = said('stir').match(/(\d+) times as far after it as before it/);
  for (const kind of ['forward', 'backward']) near(n.stir[kind].times, +times, 0.6, `how much farther on its own side, ${kind}`);
});
test('what it costs in bits to run a flow back', () => {
  const [, seconds, ideal, water] = said('bits').match(/in (\d+) s about (\d+) more for every number in the ideal fluid, and (\d+) in water/), bits = (cause) => n.bits.find((b) => b.cause.startsWith(cause)).bits;
  assert.equal(n.nudge.about.seconds.at(-1), +seconds);
  near(bits('Ideal'), +ideal, 0.6, 'the ideal fluid'); near(bits('Water: friction'), +water, 0.6, 'the friction of water');
});
test('how the blobs differ from a grid', () => {
  const { blobs, grid } = n.compare.one.went;
  assert.match(said('compare'), /a quarter farther in 3 s/);
  assert.equal(n.compare.about.seconds, 3);
  near(blobs / grid, 1.25, 0.06, 'how much farther');
});
test('how often there is a second film', () => {
  assert.match(html, /Looked for in five ways, four of the seven ready arrangements gave a second one/);
  const all = Object.values(n.several);
  assert.deepEqual([all.length, all.filter(({ films }) => films > 1).length], [7, 4]);
  assert.ok(all.every(({ which }) => Object.keys(which).length === 5));
});
test('where every jet runs both ways the fluid stands still at the middle of the film', () => {
  assert.match(html, /for a moment everything stands still/);
  assert.ok(n.still.alone.half < 1e-6 && n.still.alone.mean > 0.01);
});
