// guests-page.test.js — one guest of the Surface comes in the place of the figure, or of the other guest, on the whole built page in Node (tools/lib/page-twin/): whose picture gives way to whose, and that none does so at a stroke.
// Zip it up lays its patch over the page's own figure, which goes from under it in a fifth of a second (src/zipview.js, comeUp). Until Wed 30 Dec 2026 the figure was told of the patch as that began to come, and took off its print there and
// then: a pillow in the Weave was a ball of teal from one picture to the next, and that ball faded. And from Zip it up over to Unfold the patch went at a stroke (src/page-guests.js, unfoldUp), and the ball stood under what opened.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guests-page-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;                                // (the runner would take the build for a test)
const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });

/** Before anything is done, and at each picture: how much there is of the figure and of the patch, what the figure wears, and who is there. (At each: a picture that nobody has looked at would hide a stroke) */
const LOOK = (o) => {
  const much = (id) => { const el = document.getElementById(id), up = el.closest('.guest'); return up?.hidden ? 0 : el.style.opacity === '' ? 1 : Number(el.style.opacity); };
  (window.films ??= []).push([much('c3'), much('zip-stage'), o.state().surfacePrint, o.zip.state().open ? 'zip' : o.unfold.state().open ? 'unf' : '']);
};
const inPage = (fn, ...given) => ({ act: 'run', js: `(${LOOK})(o); return (${fn})(o${given.map((v) => `, ${JSON.stringify(v)}`).join('')})` });
/** n pictures, and what was looked at since the last such line;   and a press. */
const film = (n) => [...Array.from({ length: n - 1 }, () => inPage(() => {})), inPage(() => JSON.stringify([window.films.splice(0)]))], asks = (who, what, ...a) => inPage((o, who, what, ...a) => { o[who][what](...a); }, who, what, ...a);
async function walk(address, steps) {
  assert.equal(build.status, 0, build.stderr);
  const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk: { id: 'the two guests', device: 'laptop', address: `#${address}&tab=surface&marks=0`, theme: 'dark', brief: true, steps: [...Array.from({ length: 80 }, () => ({ act: 'rest' })), ...steps.flat()] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "[')).map((l) => JSON.parse(JSON.parse(l.slice(8)))[0]);
}
/** The most that one of them changes by from one picture to the next. */
const stroke = (film, i) => Math.max(...film.slice(1).map((l, k) => Math.abs(l[i] - film[k][i])));
/** A pillow, a ball, a ball with a cross-cap, the donut, a cylinder, a flat ball and one with a handle; in a print that stands, one that is a rule, and one that runs. */
const VIEWS = [['3333', 'chain'], ['532', 'quotient'], ['x', 'weave'], ['o', 'quotient'], ['**', 'pebbles'], ['2222', 'jets'], ['o33', 'pebbles']];

test('the figure keeps its print for as long as any of it is seen under the patch of Zip it up, and has it again before any of it is seen', async () => {
  for (const [k, print] of VIEWS) {
    // (the last three: it is asked for again, shut in the middle of its way in, and asked for in the middle of its way out)
    const [up, down, half, back, once, more] = await walk(`k=${k}&print=${print}`, [asks('zip', 'open', null), film(60), asks('zip', 'close'), film(30), asks('zip', 'open', null), film(6), asks('zip', 'close'), film(4), asks('zip', 'open', null), film(30), asks('zip', 'close'), film(30)]), words = `${k} in the print ${print}`;
    assert.ok(half.at(-1)[1] > 0.1 && half.at(-1)[1] < 0.9 && back.at(-1)[1] > 0.02 && back.at(-1)[1] < 0.8, `${words}: ${JSON.stringify([half, back])}`);
    for (const [name, all] of [['as the patch comes', up], ['as it goes', down], ['turned back half way', [...half, ...back, ...once]], ['and shut', more]]) {
      const bare = all.filter(([figure, , wears]) => figure > 0 && wears !== print);
      assert.deepEqual(bare, [], `${words}, ${name}: so much of the figure was seen without it`);
    }
    // (sixty times a second and a fifth of a second long)
    assert.deepEqual(up.at(-1), [0, 1, '', 'zip'], `${words}: the patch is there, and nothing is worn under it`);
    for (const [name, all] of [['as the patch comes', up], ['as it goes', down], ['turned back half way', [...half, ...back, ...once, ...more]]]) assert.ok(stroke(all, 0) < 0.2 && stroke(all, 1) < 0.2, `${words}, ${name}: ${JSON.stringify(all.slice(0, 24))}`);
    assert.deepEqual([down.at(-1).slice(0, 3), once.at(-1), more.at(-1).slice(0, 3)], [[1, 0, print], [0, 1, '', 'zip'], [1, 0, print]], `${words}: and the figure again`);
  }
});

// (a link to Zip it up sent the card 2.9 MB for 1.4 as it opened, and had 340 MB there for 311: the figure's print, for the ten pictures in which the patch came over it. Thu 31 Dec 2026, by the budgets)
test('where an address opens on the patch the figure under it is not painted, for nobody has seen it in its print', async () => {
  const [at] = await walk('k=3333&print=weave', [asks('zip', 'open', 1.4), film(14)]);
  assert.ok(at.length >= 14 && at.slice(1).every(([, , wears]) => wears === ''), JSON.stringify(at));
});

test('at Unfold\'s end the style is told that the marks rise over a flow that goes on, for as long as the Pattern stands there; and not in a print that stands, nor before', async () => {
  // (page-print.js, markEdges, and page.css: without that word all marks are there at a stroke, and nothing else says so)
  const RISES = () => JSON.stringify([[['rises', 'lines', 'goes'].filter((k) => k in document.getElementById('work').dataset).join(' ')]]), says = (n) => [...Array.from({ length: n }, () => inPage(() => {})), inPage(RISES)];
  for (const [print, there] of [['jets', 'rises lines'], ['chain', 'lines']]) {
    const got = await walk(`k=632&print=${print}&unf=0.9`, [says(4), inPage((o) => { o.setMarks(true); o.unfold.to(1); }), says(60), inPage((o) => { o.unfold.to(0.9); }), says(6)]);
    assert.deepEqual(got.flat(2).map((x) => String(x)), ['', there, ''], print);
  }
});

test('from Zip it up over to Unfold the patch goes as the figure that opens comes, and not at a stroke; but an address has the one or the other at once', async () => {
  for (const [k, print] of [VIEWS[0], VIEWS[2], VIEWS[3], VIEWS[5]]) {
    const [, over] = await walk(`k=${k}&print=${print}`, [asks('zip', 'open', null), film(40), asks('unfold', 'open'), film(30)]), words = `${k} in the print ${print}`;
    // (the first look is the last one before the press)
    assert.ok(over.slice(1).every(([, , , who]) => who === 'unf') && over.at(-1)[0] === 1 && over.at(-1)[1] === 0, `${words}: ${JSON.stringify(over.at(-1))}`);
    assert.ok(over[0][1] > 0.8 && stroke(over, 0) < 0.2 && stroke(over, 1) < 0.2, `${words}: ${JSON.stringify(over.slice(0, 16))}`);
  }
  // (pressed while the patch is still on its way in, it goes from where it is)
  const all = (await walk('k=3333&print=weave', [asks('zip', 'open', null), film(6), asks('unfold', 'open'), film(30)])).flat();
  assert.ok(stroke(all, 0) < 0.2 && stroke(all, 1) < 0.2, JSON.stringify(all.slice(0, 20)));
  const [, at] = await walk('k=3333&print=chain', [asks('zip', 'open', null), film(40), asks('unfold', 'open', 0.7), film(2)]);
  assert.deepEqual(at.map(([, patch]) => patch), [1, 0, 0], 'to a place on the way');
});
