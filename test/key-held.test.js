// A key of the bar that is held (src/page-pops.js, holdOpens): the prints', the views' and the book's show all that they have
// then, and a press does what it did. One press, one answer: with a mouse held down, its right button, a finger, whose long
// press the browser tells of a second time, and the keyboard's menu key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { holdOpens } from '../src/page-pops.js';
import { PATH } from '../src/play-path.js';

const ev = (type, more = {}) => Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, clientX: 10, clientY: 10, ...more });

test('a key held for PATH.hold opens once, and the click that ends the hold is not heard by the key', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const key = new EventTarget();
  let opened = 0, clicks = 0;
  // (the hold takes the click away in the capturing phase, which a browser hears before the key's own listeners whatever
  //  the order they were added in; node's EventTarget hears listeners in the order they were added, so the hold is added
  //  first here. The browser's order is held by the section of tools/check/ui/the-views-key-held-shows-every-view.mjs.)
  holdOpens(key, { open: () => { opened++; } });
  key.addEventListener('click', () => { clicks++; });
  // (a press: nothing is opened, and the key hears its click)
  key.dispatchEvent(ev('pointerdown')); t.mock.timers.tick(PATH.hold - 50); key.dispatchEvent(ev('pointerup')); key.dispatchEvent(ev('click'));
  assert.deepEqual([opened, clicks], [0, 1]);
  // (a hold: opened, once; the click that follows is taken away)
  key.dispatchEvent(ev('pointerdown')); t.mock.timers.tick(PATH.hold + 1);
  assert.equal(opened, 1);
  key.dispatchEvent(ev('pointerup')); key.dispatchEvent(ev('click'));
  assert.deepEqual([opened, clicks], [1, 1]);
  // (and the next press is a press again)
  t.mock.timers.tick(500);
  key.dispatchEvent(ev('pointerdown')); key.dispatchEvent(ev('pointerup')); key.dispatchEvent(ev('click'));
  assert.deepEqual([opened, clicks], [1, 2]);
});

test('the right button and the menu key open it at once; a touch screen\'s own long press, which comes as the same event after the hold, opens it once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const key = new EventTarget();
  let opened = 0;
  holdOpens(key, { open: () => { opened++; } });
  const menu = ev('contextmenu', { button: 2 });
  key.dispatchEvent(menu);
  assert.equal(opened, 1);
  assert.equal(menu.defaultPrevented, true, 'the browser\'s own menu does not come up');
  // (a finger held: the timer answers, then the browser sends its contextmenu for the same press)
  t.mock.timers.tick(500);
  key.dispatchEvent(ev('pointerdown', { pointerType: 'touch' })); t.mock.timers.tick(PATH.hold + 1);
  key.dispatchEvent(ev('contextmenu', { pointerType: 'touch', button: 0 }));
  assert.equal(opened, 2);
});

test('the keyboard\'s menu key opens it and keeps nothing back: Enter after it is heard; a finger\'s long press that the browser tells of before the hold\'s own time opens it once, and the finger\'s leaving is no press', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const key = new EventTarget();
  let opened = 0, clicks = 0;
  holdOpens(key, { open: () => { opened++; } });
  key.addEventListener('click', () => { clicks++; });
  // (the menu key: the same event with no pointer down)
  key.dispatchEvent(ev('contextmenu', { button: 0 }));
  assert.equal(opened, 1);
  key.dispatchEvent(ev('click'));
  assert.equal(clicks, 1, 'Enter on the key after the menu key is a press');
  // (a finger: the browser's long press comes first, sooner than PATH.hold)
  key.dispatchEvent(ev('pointerdown', { pointerType: 'touch' })); t.mock.timers.tick(PATH.hold - 100);
  key.dispatchEvent(ev('contextmenu', { pointerType: 'touch', button: 0 }));
  t.mock.timers.tick(PATH.hold);
  assert.equal(opened, 2, 'once, though the hold\'s own time has passed since');
  key.dispatchEvent(ev('pointerup', { pointerType: 'touch' })); key.dispatchEvent(ev('click'));
  assert.equal(clicks, 1, 'the finger\'s leaving is no press');
});

test('a press that slides off, the right button held down, a second finger and a key that cannot open are no holds', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const key = new EventTarget();
  let opened = 0, can = true;
  holdOpens(key, { can: () => can, open: () => { opened++; } });
  key.dispatchEvent(ev('pointerdown')); key.dispatchEvent(ev('pointermove', { clientX: 40 })); t.mock.timers.tick(PATH.hold + 1);
  key.dispatchEvent(ev('pointerup'));
  key.dispatchEvent(ev('pointerdown', { button: 2 })); t.mock.timers.tick(PATH.hold + 1); key.dispatchEvent(ev('pointerup'));
  key.dispatchEvent(ev('pointerdown', { isPrimary: false })); t.mock.timers.tick(PATH.hold + 1); key.dispatchEvent(ev('pointerup'));
  key.dispatchEvent(ev('pointerdown')); key.dispatchEvent(ev('pointerleave')); t.mock.timers.tick(PATH.hold + 1);
  can = false;
  key.dispatchEvent(ev('pointerdown')); t.mock.timers.tick(PATH.hold + 1); key.dispatchEvent(ev('pointerup'));
  const menu = ev('contextmenu', { button: 2 });
  key.dispatchEvent(menu);
  assert.equal(opened, 0);
  assert.equal(menu.defaultPrevented, false, 'a key that opens nothing leaves the browser\'s menu alone');
});

test('the click that ends a hold is taken away ahead of every listener, and when it lands off the key; leaving the key is no release', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // (the window: it hears a click before the key does, wherever the click lands)
  const win = new EventTarget(), key = Object.assign(new EventTarget(), { ownerDocument: { defaultView: win } });
  let opened = 0;
  holdOpens(key, { open: () => { opened++; } });
  key.dispatchEvent(ev('pointerdown')); t.mock.timers.tick(PATH.hold + 1);
  // (what opened comes over the key: the finger is still down, for as long as it likes)
  key.dispatchEvent(ev('pointerleave')); t.mock.timers.tick(2000);
  win.dispatchEvent(ev('pointerup'));
  const click = ev('click'); win.dispatchEvent(click);
  assert.equal(opened, 1);
  assert.equal(click.defaultPrevented, true);
  // (one click only; and a press elsewhere right after a hold is heard)
  const next = ev('click'); win.dispatchEvent(next);
  assert.equal(next.defaultPrevented, false);
  key.dispatchEvent(ev('pointerdown')); t.mock.timers.tick(PATH.hold + 1); win.dispatchEvent(ev('pointerup'));
  win.dispatchEvent(ev('pointerdown'));
  const other = ev('click'); win.dispatchEvent(other);
  assert.equal(other.defaultPrevented, false);
});
