// ahead-wait.test.js: the switch that keeps the next picture's work some ms behind the browser's own for the frame before it (src/ahead.js, ahead.wait), for a trial on his laptop. Off, nothing is changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resetFlags, setFlags } from '../src/flags.js';

// A browser's frame clock and its timers, by hand: a frame is had by frame(t), and what a task waits for by after(ms).
let waiting = [], timers = [], nextId = 1, now = 1000;
Object.defineProperty(performance, 'now', { value: () => now, configurable: true, writable: true });
globalThis.requestAnimationFrame = (cb) => { const id = nextId++; waiting.push({ id, cb }); return id; };
globalThis.cancelAnimationFrame = (id) => { waiting = waiting.filter((w) => w.id !== id); };
globalThis.scheduler = { postTask: (fn, { priority, delay = 0 }) => { assert.equal(priority, 'user-blocking'); timers.push({ at: now + delay, fn }); return Promise.resolve(); } };
const pressed = new Map(); globalThis.window = { addEventListener: (type, fn) => pressed.set(type, fn) };
const frame = (t) => { now = t; const list = waiting; waiting = []; for (const w of list) w.cb(t); };
const after = (ms) => { for (const end = now + ms; ;) { const next = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!next) { now = end; return; } now = next.at; timers = timers.filter((x) => x !== next); next.fn(); } };

const { requestFrame, cancelFrame, onHandover, isFrameHandoverPending } = await import('../src/ahead.js');

/** Two pictures of a loop on a screen of 120 Hz that draws at every second beat, as Play does: [when each was drawn, when each handover was told of], in ms after its beat. */
function play(beats) {
  const drawn = [], told = [], loop = (t) => { if (Math.round((t - 2000) / 8) % 2 === 0) drawn.push(now - t); id = requestFrame(loop, true); };
  let id = requestFrame(loop, true);
  onHandover((t, took) => told.push(took));
  for (let i = 0; i < beats; i++) { frame(2000 + 8 * i); after(1); }
  cancelFrame(id); onHandover(null); timers = []; waiting = [];
  return [drawn, told];
}

test('a picture\'s work follows the browser\'s own at once, and with the switch on so many ms later; the handover is told of at once either way', () => {
  try {
    resetFlags();
    assert.deepEqual(play(4), [[0, 0], [0, 0, 0, 0]]);
    setFlags({ 'ahead.wait': 4 });
    const drawn = [], told = []; let id = requestFrame(function loop(t) { drawn.push([t, now - t]); id = requestFrame(loop, true); }, true);
    onHandover((t, took) => told.push([t, took]));
    for (let i = 0; i < 3; i++) { frame(4000 + 8 * i); after(1); assert.equal(told.length, i + 1, 'told of at once'); assert.equal(drawn.length, i, 'and nothing drawn yet'); assert.equal(isFrameHandoverPending(), true); after(5); }
    assert.deepEqual(drawn, [[4000, 4], [4008, 4], [4016, 4]]);
    assert.deepEqual(told, [[4000, 0], [4008, 0], [4016, 0]], 'each once');
    cancelFrame(id);
  } finally { resetFlags(); onHandover(null); timers = []; waiting = []; }
});

test('a press, and the next beat, do not wait for it', () => {
  try {
    setFlags({ 'ahead.wait': 6 });
    const drawn = [];
    requestFrame((t) => drawn.push([t, now]));
    frame(5000); after(2);
    assert.deepEqual(drawn, []);
    pressed.get('pointerdown')({ type: 'pointerdown', isTrusted: true });
    assert.deepEqual(drawn, [[5000, 5002]], 'the press has the picture drawn before it is told of');
    after(20);
    assert.equal(drawn.length, 1, 'and it is not drawn again');
    // (a beat that comes while it waits: the older picture first)
    requestFrame((t) => drawn.push([t, now]));
    frame(6000); after(1);
    requestFrame((t) => drawn.push([t, now]));
    frame(6004);
    assert.deepEqual(drawn.slice(1), [[6000, 6004]]);
    after(10);
    assert.deepEqual(drawn.slice(2), [[6004, 6010]]);
  } finally { resetFlags(); timers = []; waiting = []; }
});

test('the switch goes from 0 to 8 ms, and is off', async () => {
  const { flag } = await import('../src/flags.js');
  resetFlags(); assert.equal(flag('ahead.wait'), 0);
  setFlags({ 'ahead.wait': 40 }); assert.equal(flag('ahead.wait'), 8);
  resetFlags();
});
