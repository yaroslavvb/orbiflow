// The tutorial's sentences that rest on a measurement say what lab/numbers.json says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { engine } from '../lab/measure.mjs';
import { real } from '../stage/model.js';
import { FILMS } from '../tutorial/films.js';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const html = read('../tutorial/index.src.html'), n = JSON.parse(read('../lab/numbers.json'));
const said = (name) => {
  const m = html.match(new RegExp(`<span data-say="${name}">([^<]*)</span>`));
  assert.ok(m?.[1].trim(), `the tutorial says something in its sentence "${name}"`);
  return m[1].replace(/\s+/g, ' ').trim();
};
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, and the text says ${b}`);

test('a ▶ jet blows and a ◀ jet catches in every figure when it is first seen: none runs there and back, or half of the time it would be the other way', () => {
  for (const [id, { state }] of Object.entries(FILMS)) { const s = state(); assert.ok(real(s, 'wrap') !== 'bounce' && s.dir === 1, id); }
});
test('each of the seven choices says which one I would take, in the table and again, with the reason, where it is discussed', () => {
  const rows = [...html.matchAll(/<tr><td><a href="#(\w+)">(\d)\. .*?<\/a><\/td><td>(.*?)<\/td><td data-l="I would take">(.*?)<\/td><\/tr>/g)];
  assert.deepEqual(rows.map(([, , nr]) => +nr), [1, 2, 3, 4, 5, 6, 7]);
  for (const [, id, nr, options, picks] of rows) {
    const mine = html.split(`<h2 id="${id}">`)[1].split('<h2')[0].replace(/\s+/g, ' ').split('I would take ').slice(1).map((one) => one.split('</p>')[0]).join(' ');
    for (const [, name, use] of picks.matchAll(/<b>(.*?)<\/b>([^<,]*)/g)) { // "to look at", say
      assert.ok(options.replace(/ \([^)]*\)/g, '').split(' · ').includes(name), `${nr}: ${name} is one of the options`);
      const after = mine.match(new RegExp(`<b>[^<]*\\b${name.split(' ').at(-1)}</b>([^<]*)`))?.[1];
      assert.ok(after?.startsWith(use), `${nr}: ${name}${use}`);
      assert.ok(after.slice(use.length).trim().split(' ').length > 5, `${nr}: ${name}, and why`);
    }
  }
});
test('the numbers were measured with this very engine', () => { assert.equal(n.made.engine, engine(), 'run node tenet/lab/measure.mjs'); });
test('how many arrangements have one flow', () => {
  const runs = [n.odds.water.take, n.odds.water.loop, n.odds.ideal.take], { plain } = n.odds, [, films, arrangements, repeated, first, one] = said('odds').match(/^Of (\d+) films, from (\d+) random arrangements of two to six jets, plain repetition settles (\d+)\. With the mixing (\d+) settle at the first try, and (\d+) when the search may start again/);
  const all = (list, key) => list.reduce((sum, run) => sum + run[key], 0);
  assert.deepEqual([runs.length * n.odds.of, n.odds.of, all([plain.water.take, plain.water.loop, plain.ideal.take], 'settled'), all(runs, 'atOnce'), all(runs, 'one')], [films, arrangements, repeated, first, one].map(Number));
  assert.equal(runs.reduce((sum, run) => sum + run.none, 0), 0, 'the others are all found with a blur');
  assert.match(html, /For the other nine each kind/);
  assert.equal(films - one, 9);
  const few = (jets) => [1, 2].map((k) => runs.flatMap((run) => run.byJets).filter(([of]) => jets.includes(of)).reduce((sum, row) => sum + row[k], 0));
  const [, a, b, c, d] = said('more').match(/^It found one (\d+) times in (\d+) for two to four random jets, and (\d+) times in (\d+) for five or six/);
  assert.deepEqual([...few([2, 3, 4]), ...few([5, 6])], [a, b, c, d].map(Number));
});
test('the line of the chart that is said not to settle does not, and the jets that are said to be easy are', () => {
  const [, id] = read('../tutorial/charts.js').match(/UNMIXED = '(\w+)'/), enough = 0.001;
  assert.ok(n.settle[id].plain.every((v) => v > 100 * enough), `${id}, unmixed, stays far above the dashed line`);
  for (const k of ['star', 'pair', 'mill']) assert.ok(n.settle[k].mixed.some((v) => v < enough), `${k}, mixed, settles`);
  assert.match(html, /Easy jets settle without the third step too, and the Pair even sooner\./);
  const sweeps = (a) => a.findIndex((v) => v < enough), { star, pair } = n.settle;
  assert.ok(sweeps(star.plain) > 0 && sweeps(pair.plain) > 0 && sweeps(pair.plain) < sweeps(pair.mixed), 'both settle unmixed too, and the Pair in fewer sweeps');
});
test('how far a stir reaches to its other side', () => {
  const [, times] = said('stir').match(/(\d+) times as far after it as before it/);
  for (const kind of ['forward', 'backward']) near(n.stir[kind].times, +times, 0.6, `how much farther on its own side, ${kind}`);
  const [, least, most, half] = said('stir').match(/from (\d+) to (\d+) times, for half of them about (\d+) or more/);
  for (const kind of ['forward', 'backward']) { const e = n.stir.elsewhere[kind]; near(e.median, +half, 0.6, `elsewhere, ${kind}`); near(e.least, +least, 0.6, 'the least'); near(e.most, +most, 0.6, 'the most'); }
});
test('in which fluid the two kinds turn each other aside the most', () => {
  assert.match(html, /I would take <b>water<\/b>\. As a rule the two kinds turn each other aside the most there/);
  const all = Object.values(n.fluids);
  assert.ok(all.length === 7 && all.every(({ water, honey, ideal }) => water > honey && water > ideal), 'in every ready arrangement');
});
test('what it costs in bits to run a flow back', () => {
  assert.match(said('bits'), /in water for its drag alone/);
  const [, seconds, ideal, water] = said('bits').match(/in (\d+) s about (\d+) more for every number in the ideal fluid, and (\d+) in water/), bits = (cause) => n.bits.find((b) => b.cause.startsWith(cause)).bits;
  assert.equal(n.nudge.about.seconds.at(-1), +seconds);
  near(bits('Ideal'), +ideal, 0.6, 'the ideal fluid'); near(bits('Water: friction'), +water, 0.6, 'the friction of water');
});
test('how often the first draft is another film than the whole one: the README says it', () => {
  const [, another, of] = read('../README.md').match(/In (\d+) of (\d+) \(the seven ready arrangements, in every fluid and with each time\) it had to be blurred, and the whole film is another/).map(Number);
  assert.deepEqual([n.hasty.another, n.hasty.blurred, n.hasty.of], [another, another, of]);
});
test('how the blobs differ from a grid', () => {
  const farther = ({ went: { blobs, grid } }) => blobs / grid;
  assert.match(said('compare'), /a quarter farther in 3 s, and where two puffs cross nearly half as far again/);
  assert.equal(n.compare.about.seconds, 3);
  near(farther(n.compare.one), 1.25, 0.06, 'how much farther'); near(farther(n.compare.two), 1.46, 0.06, 'where two cross');
});
test('how often there is a second film', () => {
  assert.match(html, /Looked for in five ways, four of the app's seven ready arrangements gave a second one/);
  const all = Object.values(n.several);
  assert.deepEqual([all.length, all.filter(({ films }) => films > 1).length], [7, 4]);
  assert.ok(all.every(({ which }) => Object.keys(which).length === 5));
});
test('where every jet runs both ways the fluid stands still at the middle of the film', () => {
  assert.match(html, /for a moment everything stands still/);
  assert.ok(n.still.alone.half < 1e-6 && n.still.alone.mean > 0.01);
});
