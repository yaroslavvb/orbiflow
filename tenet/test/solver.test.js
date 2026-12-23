// Who asks for films: one is solved at a time, what was wished for last always comes, and nothing is solved for nobody.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSolver } from '../stage/solver.js';

const jets = (name) => [{ x: name, y: 0, angle: 0, time: 1 }];
/** A solver with a worker that answers when it is told to. */
function desk() {
  const asked = [], came = [];
  let worker = null, hired = 0;
  const solver = createSolver(() => { hired++; return (worker = { postMessage: (job) => asked.push(job), terminate() { worker = null; } }); });
  const name = ({ jets: [{ x }], choice }) => x + (choice.quick ? ' draft' : '');
  return {
    solver, came, get asked() { return asked.map(name); }, get hired() { return hired; },
    /** The stage wishes for a film: for its draft first, if it is told to (`near`: a hand drags), and then for all of it. */
    wish(of, { draft = false, whole = true, near = false } = {}) {
      for (const quick of [...(draft ? [true] : []), ...(whole ? [false] : [])]) solver.film(jets(of), { quick, near: quick && near }, of).then((film) => came.push(film ?? `no ${of}${quick ? ' draft' : ''}`));
    },
    /** The worker has done what it was asked last. */
    async answer() { const job = asked.at(-1); worker.onmessage({ data: { id: job.id, film: name(job) } }); await new Promise(setImmediate); },
  };
}

test('a draft comes, and then the whole film', async () => {
  const d = desk(); d.wish('A', { draft: true });
  assert.deepEqual(d.asked, ['A draft']); await d.answer(); assert.deepEqual(d.asked, ['A draft', 'A']); await d.answer();
  assert.deepEqual(d.came, ['A draft', 'A']); assert.equal(d.solver.busy, false);
});

test('a newer wish sends away whatever waits for an older one', async () => {
  const d = desk(); d.wish('A', { draft: true }); d.wish('B', { draft: true }); await d.answer(); await d.answer(); await d.answer();
  assert.deepEqual(d.asked, ['A draft', 'B draft', 'B']); assert.deepEqual(d.came, ['no A', 'A draft', 'B draft', 'B']); assert.equal(d.solver.busy, false);
});

test('he changes his mind and changes it back: what is being solved is not begun again, and its whole film still comes', async () => {
  const d = desk(); for (const of of ['A', 'B', 'A']) d.wish(of, { draft: true });
  await d.answer(); await d.answer();
  assert.deepEqual(d.asked, ['A draft', 'A']); assert.equal(d.solver.busy, false);
  assert.deepEqual([...d.came].sort(), ['A', 'A draft', 'A draft', 'no A', 'no B', 'no B draft']); // both of his wishes for the draft are answered
});

test('also when a whole film is being solved', async () => {
  const d = desk(); d.wish('A'); d.wish('B'); d.wish('A'); await d.answer();
  assert.deepEqual(d.asked, ['A']); assert.deepEqual(d.came, ['no B', 'A', 'A']); assert.equal(d.solver.busy, false);
});

test('a jet that is dragged is followed as fast as films can be solved, and the last place it was at is never left out', async () => {
  const d = desk(); for (let i = 0; i < 20; i++) d.wish(`place ${i}`, { draft: true, whole: false, near: true });
  d.wish('place 19'); // he lets go
  await d.answer(); await d.answer(); await d.answer();
  assert.deepEqual(d.asked, ['place 0 draft', 'place 19 draft', 'place 19']);
});

const longer = () => new Promise((resolve) => setTimeout(resolve, 320)); // than a newer wish waits
test('a film that nobody wants any more is given up, and its worker with it: a whole one, or its first draft', async () => {
  const d = desk(); d.wish('A'); d.wish('B'); await longer();
  assert.deepEqual(d.asked, ['A', 'B']); assert.equal(d.hired, 2); await d.answer();
  assert.deepEqual(d.came, ['no A', 'B']); assert.equal(d.solver.busy, false);
  const first = desk(); first.wish('A', { draft: true }); first.wish('B', { draft: true }); await longer(); // the ideal fluid's Wheel, say, and what he presses next
  assert.deepEqual(first.asked, ['A draft', 'B draft']); assert.equal(first.hired, 2); await first.answer(); await first.answer();
  assert.deepEqual(first.came, ['no A', 'no A draft', 'B draft', 'B']); assert.equal(first.solver.busy, false);
});

test('but not one that he wants again, nor the draft of a drag, nor one that nothing waits for', async () => {
  const again = desk(); for (const of of ['A', 'B', 'A']) again.wish(of); await longer();
  assert.deepEqual(again.asked, ['A']); await again.answer(); assert.deepEqual(again.came, ['no B', 'A', 'A']);
  const back = desk(); back.wish('A'); back.wish('B'); back.wish('A', { draft: true }); await longer(); await back.answer(); await back.answer();
  assert.deepEqual(back.asked, ['A', 'A draft']); assert.ok(back.came.includes('A'));
  const draft = desk(); draft.wish('A', { draft: true, whole: false, near: true }); draft.wish('B', { draft: true, whole: false, near: true }); await longer();
  assert.deepEqual(draft.asked, ['A draft']);
  const alone = desk(); alone.wish('A'); await longer(); assert.deepEqual([again, back, draft, alone].map((d) => d.hired), [1, 1, 1, 1]);
});

test('a page that may not start a worker, or whose worker breaks, solves by itself', async () => {
  const small = { medium: 'water', T: 6, loop: false, stirs: [], slices: 12 };
  for (const make of [() => { throw new Error('refused'); }, undefined, () => { const w = { postMessage: () => setTimeout(() => w.onerror(), 0) }; return w; }]) {
    const film = await createSolver(make).film([{ x: -0.4, y: 0, angle: 0, time: 1, phase: 0.1, rounds: 1, blow: 0.9, speed: 1 }], small, 'one');
    assert.ok(film.table.length && film.ms >= 0);
  }
});
