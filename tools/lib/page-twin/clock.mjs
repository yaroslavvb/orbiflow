// clock.mjs — the page's time: a clock that stands still while the page works and is moved by the frames alone; timers,
// frames, tasks and idle callbacks, each run in a fixed order. No real clock is read here, so a run takes the same turns
// on a quiet machine and on a busy one. What the page does under a limit of time it therefore always finishes.
import { world } from './world.mjs';
import { say } from './log.mjs';
import { guarded } from './events.mjs';

const TURNS = 4000;             // a chain of timers or tasks longer than this is a loop: it is left for the next frame

let timers = [], frames = [], tasks = [], idles = [], lastId = 0;

/** Everything the page has put off is forgotten (its window is closed). */
export function forgetAll() { timers = []; frames = []; tasks = []; idles = []; lastId = 0; }

/** The promises that can go on do so (Node runs them all before this answers). */
export const settle = () => new Promise((resolve) => { setImmediate(resolve); });

/** Work of the browser's own, or a task of the page's: run after what stands before it, the lowest rank first. */
export const RANK = { now: 0, task: 2, worker: 3, background: 9 };
export function putTask(run, rank = RANK.task, at = 0) { tasks.push({ run, rank, at }); }

export async function runTimers(until) {
  for (let turn = 0; turn < TURNS; turn++) {
    const due = timers.filter((x) => x.at <= until).sort((a, b) => a.at - b.at || a.id - b.id)[0];
    if (!due) return;
    world.now = Math.max(world.now, due.at);
    if (due.every) due.at = world.now + due.every; else timers.splice(timers.indexOf(due), 1);
    say(`${due.every ? 'interval' : 'timeout'} ${due.id} runs`);
    if (typeof due.fn === 'function') guarded(due.fn, ...due.args);
    await settle();
  }
}
export async function runTasks() {
  for (let turn = 0; turn < TURNS && tasks.length; turn++) {
    const next = tasks.reduce((a, b) => (b.rank < a.rank ? b : a));
    tasks.splice(tasks.indexOf(next), 1);
    if (next.at > world.now) { timers.push({ id: ++lastId, at: next.at, fn: next.run, args: [] }); continue; }
    guarded(next.run);
    await settle();
  }
}
export async function runFrames() {
  const mine = frames;
  frames = [];
  for (const x of mine) {
    if (x.cancelled) continue;
    say(`frame ${x.id} runs`);
    guarded(x.fn, world.now);
    await settle();
  }
}
export async function runIdle() {
  const mine = idles;
  idles = [];
  for (const x of mine) { guarded(x.fn, { didTimeout: false, timeRemaining: () => 8 }); await settle(); }
}

/** The names a page puts work off by. */
export const later = {
  setTimeout(fn, ms = 0, ...args) {
    const id = ++lastId;
    say(`setTimeout ${id} ${ms}`);
    timers.push({ id, at: world.now + Math.max(0, +ms || 0), fn, args });
    return id;
  },
  setInterval(fn, ms = 0, ...args) {
    const id = ++lastId, every = Math.max(4, +ms || 0);
    say(`setInterval ${id} ${ms}`);
    timers.push({ id, at: world.now + every, every, fn, args });
    return id;
  },
  clearTimeout(id) {
    if (id) say(`clearTimeout ${id}`);
    timers = timers.filter((x) => x.id !== id);
  },
  requestAnimationFrame(fn) {
    const id = ++lastId;
    say(`frame ${id}`);
    frames.push({ id, fn });
    return id;
  },
  cancelAnimationFrame(id) {
    say(`frame ${id} off`);
    const x = frames.find((y) => y.id === id);
    if (x) x.cancelled = true;
  },
  requestIdleCallback(fn, { timeout = '' } = {}) {
    const id = ++lastId;
    say(`idle ${id} ${timeout}`);
    idles.push({ id, fn });
    return id;
  },
  cancelIdleCallback(id) { say(`idle ${id} off`); idles = idles.filter((x) => x.id !== id); },
  queueMicrotask(fn) { Promise.resolve().then(() => guarded(fn)); },
};
later.clearInterval = later.clearTimeout;

export const scheduler = {
  postTask(fn, o = {}) {
    const id = ++lastId, rank = o.priority === 'user-blocking' ? RANK.now : o.priority === 'background' ? RANK.background : RANK.task;
    say(`task ${id} ${o.priority || ''} ${o.delay || ''}`);
    return new Promise((resolve, reject) => {
      putTask(() => {
        say(`task ${id} runs`);
        try { resolve(fn()); } catch (e) { reject(e); }
      }, rank, o.delay ? world.now + o.delay : 0);
    });
  },
  yield: () => Promise.resolve(),
};
