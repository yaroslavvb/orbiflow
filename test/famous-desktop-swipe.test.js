// Desktop horizontal swipe (two-finger trackpad wheel + mouse drag) for open famous category boards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFamous, SWIPE, WHEEL } from '../src/famous.js';
import { parseSignature, sigTextOf } from '../src/signature.js';

const read = (ascii) => {
  const r = parseSignature(ascii);
  return r.orders ? { text: sigTextOf(r) } : { error: r.error || '' };
};

function makeHarness({ width = 600, height = 400, scrollHeight = 400 } = {}) {
  let nextAnimId = 1;
  class FakeEl {
    constructor(tag, cls = '') {
      this.tagName = tag;
      this.className = cls;
      this.id = '';
      this.dataset = {};
      this.attrs = {};
      this.children = [];
      this.parent = null;
      this.listeners = new Map();
      this.style = {
        transform: '',
        filter: '',
        transition: '',
        setProperty() {},
        removeProperty() {},
      };
      this.scrollHeight = scrollHeight;
      this.clientHeight = height;
      this.clientWidth = width;
      this.scrollTop = 0;
      this.hidden = false;
      this.open = false;
      this.disabled = false;
      this.inert = false;
      this.draggable = true;
      this.isConnected = true;
      this.tabIndex = 0;
      this._captured = new Set();
    }
    get childNodes() { return this.children; }
    get classList() {
      const self = this;
      return {
        add(...cs) {
          const set = new Set(self.className.split(/\s+/).filter(Boolean));
          for (const c of cs) set.add(c);
          self.className = [...set].join(' ');
        },
        remove(...cs) {
          const drop = new Set(cs);
          self.className = self.className.split(/\s+/).filter((c) => c && !drop.has(c)).join(' ');
        },
        contains(c) { return self.className.split(/\s+/).includes(c); },
      };
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    append(...nodes) { this.appendChild(...nodes); }
    appendChild(...nodes) {
      for (const n of nodes) {
        if (n && typeof n === 'object') {
          if (n.parent && n.parent !== this) {
            n.parent.children = n.parent.children.filter((c) => c !== n);
          }
          n.parent = this;
          this.children.push(n);
        }
      }
      return nodes[0];
    }
    replaceChildren(...nodes) {
      for (const c of this.children) c.parent = null;
      this.children = [];
      this.append(...nodes);
    }
    remove() {
      if (this.parent) {
        this.parent.children = this.parent.children.filter((c) => c !== this);
        this.parent = null;
      }
    }
    contains(node) {
      let cur = node;
      while (cur) { if (cur === this) return true; cur = cur.parent; }
      return false;
    }
    cloneNode(deep = false) {
      const c = new FakeEl(this.tagName, this.className);
      c.id = this.id;
      c.dataset = { ...this.dataset };
      c.attrs = { ...this.attrs };
      c.clientWidth = this.clientWidth;
      c.clientHeight = this.clientHeight;
      c.scrollHeight = this.scrollHeight;
      if (deep) {
        for (const ch of this.children) c.appendChild(ch.cloneNode(true));
      }
      return c;
    }
    getBoundingClientRect() {
      let x = 0;
      const m = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px/.exec(this.style.transform || '');
      if (m) x = parseFloat(m[1]) || 0;
      const top = this.parent ? -this.parent.scrollTop : 0;
      return { left: x, top, right: x + this.clientWidth, bottom: top + this.clientHeight, width: this.clientWidth, height: this.clientHeight };
    }
    animate() {
      const a = {
        id: '',
        currentTime: 0,
        onfinish: null,
        cancel() {},
      };
      // Finish immediately on next microtask/timer so glides settle predictably in unit tests.
      const id = nextAnimId++;
      a._timer = setTimeout(() => { if (a.onfinish) a.onfinish(); }, 15);
      a.cancel = () => { clearTimeout(a._timer); };
      a._id = id;
      return a;
    }
    setPointerCapture(id) { this._captured.add(id); }
    releasePointerCapture(id) { this._captured.delete(id); }
    addEventListener(type, fn, opts) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push({ fn, capture: opts === true || (opts && opts.capture) });
    }
    dispatch(type, ev = {}) {
      ev.target = ev.target || this;
      ev.defaultPrevented = false;
      ev.preventDefault = ev.preventDefault || (() => { ev.defaultPrevented = true; });
      ev.stopPropagation = ev.stopPropagation || (() => { ev._stopped = true; });
      const chain = [];
      for (let cur = this; cur; cur = cur.parent) chain.push(cur);
      for (let i = chain.length - 1; i >= 0; i--) {
        ev.eventPhase = 1;
        for (const h of chain[i].listeners.get(type) || []) {
          if (h.capture) h.fn(ev);
        }
        if (ev._stopped) return ev;
      }
      for (let i = 0; i < chain.length; i++) {
        ev.eventPhase = i === 0 ? 2 : 3;
        for (const h of chain[i].listeners.get(type) || []) {
          if (!h.capture) h.fn(ev);
        }
        if (ev._stopped) return ev;
      }
      return ev;
    }
    matches(sel) {
      return sel.split(',').some((s) => {
        const cls = s.trim().replace(/^\./, '');
        return this.className.split(/\s+/).includes(cls);
      });
    }
    closest(sel) {
      let cur = this;
      while (cur) { if (cur.matches(sel)) return cur; cur = cur.parent; }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => { for (const c of n.children) { if (c.matches(sel)) out.push(c); walk(c); } };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() {}
  }

  const prevDoc = globalThis.document;
  const prevEl = globalThis.Element;
  const prevGcs = globalThis.getComputedStyle;
  const prevMatch = globalThis.matchMedia;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;

  globalThis.Element = FakeEl;
  globalThis.getComputedStyle = (node) => ({
    paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', paddingBottom: '0px',
    transform: node && node.style ? node.style.transform : '',
  });
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 8);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
  globalThis.document = {
    createElement: (tag) => new FakeEl(tag),
    createElementNS: (_ns, tag) => new FakeEl(tag),
    getElementById: () => null,
    activeElement: null,
  };

  const dlg = new FakeEl('dialog', 'famous');
  const sheet = new FakeEl('div', 'famous-sheet');
  const head = new FakeEl('div', 'famous-head');
  const back = new FakeEl('button', 'famous-back');
  const down = new FakeEl('button', 'famous-down');
  const steps = new FakeEl('span', 'famous-steps');
  const prev = new FakeEl('button', 'famous-step');
  const next = new FakeEl('button', 'famous-step');
  const body = new FakeEl('div', 'famous-body');
  const board = new FakeEl('div', 'famous-board');
  steps.append(prev, next);
  head.append(back, down, steps);
  body.append(board);
  sheet.append(head, body);
  dlg.append(sheet);

  const chosen = [];
  const famous = createFamous(
    { dialog: dlg, body, list: board, back, down, steps, prev, next },
    { read, current: () => '3333', onChoose: (e) => chosen.push(e.id) },
  );

  const cleanup = () => {
    famous.close();
    globalThis.document = prevDoc;
    globalThis.Element = prevEl;
    globalThis.getComputedStyle = prevGcs;
    globalThis.matchMedia = prevMatch;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
  };

  return { famous, dlg, sheet, head, body, board, back, prev, next, chosen, cleanup };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('mouse horizontal drag on an open category pairs live, switches left/right, and suppresses only trailing click', async () => {
  const h = makeHarness();
  try {
    h.famous.open();
    h.famous.go('rosettes');
    assert.equal(h.famous.state().cat, 'rosettes');

    const tile = h.board.querySelector('.famous-tile');
    assert.ok(tile, 'rosettes board renders tiles');

    // Drag left by 120px (> SWIPE.far = 56px) -> switches to friezes.
    tile.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 1, clientX: 300, clientY: 200 });
    tile.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 1, clientX: 294, clientY: 200 });
    assert.equal(h.famous.state().slide.beside, null, 'within 8px slop does not enter drag');

    tile.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 1, clientX: 220, clientY: 202 });
    const mid = h.famous.state();
    assert.equal(mid.cat, 'rosettes', 'category stays rosettes while dragging');
    assert.equal(mid.slide.beside, 'friezes', 'friezes pairs beside rosettes during mouse drag');
    assert.equal(mid.slide.drag, -80, 'drag offset tracks mouse delta');

    tile.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 1, clientX: 180, clientY: 202 });
    tile.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 1, clientX: 180, clientY: 202 });
    assert.equal(h.famous.state().cat, 'friezes', 'releasing past SWIPE.far advances to friezes');

    // Trailing click synthesized after pointerup must NOT select a tile or close the dialog.
    const nextTile = h.board.querySelector('.famous-tile');
    const evTileClick = nextTile.dispatch('click', {});
    assert.equal(evTileClick.defaultPrevented, true, 'trailing click on tile is suppressed');
    assert.deepEqual(h.chosen, [], 'trailing click must not choose a group');
    assert.equal(h.famous.isOpen(), true, 'trailing click must not close dialog');

    await wait(30);

    // Drag right by 120px -> switches back to rosettes.
    h.body.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 2, clientX: 150, clientY: 200 });
    h.body.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 2, clientX: 230, clientY: 201 });
    assert.equal(h.famous.state().slide.beside, 'rosettes', 'rosettes pairs when dragging right');
    h.body.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 2, clientX: 270, clientY: 201 });
    h.body.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 2, clientX: 270, clientY: 201 });
    assert.equal(h.famous.state().cat, 'rosettes', 'dragging right returns to rosettes');

    // Trailing click on dialog backdrop after drag must not close dialog.
    h.dlg.dispatch('click', { target: h.dlg });
    assert.equal(h.famous.isOpen(), true, 'trailing backdrop click after drag is suppressed');

    await wait(30);

    // Normal clicks still work on next button and on tiles!
    h.next.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 3, clientX: 580, clientY: 20 });
    h.next.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 3, clientX: 581, clientY: 20 });
    h.next.dispatch('click', {});
    assert.equal(h.famous.state().cat, 'friezes', 'normal click on next arrow still advances');

    await wait(30);
    const tileToPick = h.board.querySelector('.famous-tile');
    tileToPick.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 4, clientX: 120, clientY: 160 });
    tileToPick.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 4, clientX: 122, clientY: 161 });
    tileToPick.dispatch('click', {});
    assert.deepEqual(h.chosen, [tileToPick.dataset.id], 'normal click within 8px slop still selects group');
  } finally {
    h.cleanup();
  }
});

test('mouse drag rejects steep vertical movement, short release settles back, and edge applies drag resistance', async () => {
  const h = makeHarness();
  try {
    h.famous.open();
    h.famous.go('spherical');

    // Steep vertical movement must not trigger horizontal swipe.
    h.body.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 10, clientX: 200, clientY: 100 });
    h.body.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 10, clientX: 215, clientY: 160 });
    assert.equal(h.famous.state().slide.drag, 0, 'steep movement stays out of horizontal drag');
    h.body.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 10, clientX: 215, clientY: 160 });

    // Dragging right at the first category (spherical) hits boundary with 0.3x resistance and settles back.
    h.body.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 11, clientX: 200, clientY: 100 });
    h.body.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 11, clientX: 300, clientY: 100 });
    assert.equal(h.famous.state().slide.beside, null, 'no previous category at spherical');
    assert.equal(h.famous.state().slide.drag, 30, 'boundary drag applies 0.3x rubber-band resistance');
    h.body.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 11, clientX: 300, clientY: 100 });
    await wait(40);
    assert.equal(h.famous.state().cat, 'spherical');
    assert.equal(h.famous.state().slide.drag, 0);

    // Short drag left (< SWIPE.far, < SLIDE.far * width) after holding settles back without switching.
    h.body.dispatch('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 12, clientX: 200, clientY: 100 });
    h.body.dispatch('pointermove', { pointerType: 'mouse', isPrimary: true, pointerId: 12, clientX: 160, clientY: 100 });
    assert.equal(h.famous.state().slide.beside, 'rosettes');
    h.body.dispatch('pointerup', { pointerType: 'mouse', isPrimary: true, pointerId: 12, clientX: 160, clientY: 100 });
    await wait(40);
    assert.equal(h.famous.state().cat, 'spherical', 'short drag settles back to spherical');
    assert.equal(h.famous.state().slide.beside, null);
  } finally {
    h.cleanup();
  }
});

test('horizontal trackpad wheel switches left/right, absorbs inertial tail without double-stepping, and preserves vertical scroll', async () => {
  const h = makeHarness({ width: 600, height: 400, scrollHeight: 700 });
  try {
    h.famous.open();
    h.famous.go('rosettes');

    // Vertical scroll inside scrollable famous-body must NOT be prevented and must NOT switch category.
    const vertEv = h.board.dispatch('wheel', { deltaX: 1, deltaY: 45, deltaMode: 0, cancelable: true });
    assert.equal(vertEv.defaultPrevented, false, 'vertical scroll inside scrollable body is preserved');
    assert.equal(h.famous.state().cat, 'rosettes');
    assert.equal(h.famous.state().slide.beside, null);

    // Moderate horizontal wheel left (deltaX > 0) pairs friezes live, then commits after debounce.
    const w1 = h.board.dispatch('wheel', { deltaX: 80, deltaY: 2, deltaMode: 0, cancelable: true });
    assert.equal(w1.defaultPrevented, true, 'horizontal wheel prevents browser back/forward scroll');
    assert.equal(h.famous.state().cat, 'rosettes', 'mid-gesture waits for rest or commit threshold');
    assert.equal(h.famous.state().slide.beside, 'friezes', 'friezes pairs live during horizontal wheel');
    assert.equal(h.famous.state().slide.drag, -80);

    await wait(WHEEL.endMs + 40);
    assert.equal(h.famous.state().cat, 'friezes', 'debounce commits one step to friezes');

    //Wait past cooldown before testing fast flick + macOS inertial tail.
    // (the lock's cooldown of 380 ms is gone since Wed 9 Dec 2026: these waits are as long as they were)
    await wait(420);

    // Fast flick right -> wallpapers, plus macOS inertial wheel events that must NOT double-step to hyperbolic-triangles.
    h.board.dispatch('wheel', { deltaX: 130, deltaY: 0, deltaMode: 0, cancelable: true });
    await wait(12);
    h.board.dispatch('wheel', { deltaX: 110, deltaY: 0, deltaMode: 0, cancelable: true }); // crosses 0.35 * 600 = 210
    assert.equal(h.famous.state().cat, 'wallpapers', 'fast flick commits to wallpapers');

    // Inertial tail events arriving right after commit must be eaten without double-stepping!
    for (const d of [70, 50, 35, 20, 12, 6, 3]) {
      await wait(14);
      const tailEv = h.board.dispatch('wheel', { deltaX: d, deltaY: 0, deltaMode: 0, cancelable: true });
      assert.equal(tailEv.defaultPrevented, true);
    }
    await wait(WHEEL.endMs + 40);
    assert.equal(h.famous.state().cat, 'wallpapers', 'inertial tail must not double-step past wallpapers');

    // Wait for cooldown + tail to clear, then horizontal wheel right (deltaX < 0) goes back to friezes.
    await wait(420);
    h.board.dispatch('wheel', { deltaX: -90, deltaY: 0, deltaMode: 0, cancelable: true });
    assert.equal(h.famous.state().slide.beside, 'friezes', 'negative deltaX pairs previous category friezes');
    await wait(WHEEL.endMs + 40);
    assert.equal(h.famous.state().cat, 'friezes', 'negative deltaX switches back to friezes');

    // Short wheel gesture (< SWIPE.far) settles back without switching.
    await wait(420);
    h.board.dispatch('wheel', { deltaX: 25, deltaY: 0, deltaMode: 0, cancelable: true });
    assert.equal(h.famous.state().slide.beside, 'wallpapers');
    await wait(WHEEL.endMs + 60);
    assert.equal(h.famous.state().cat, 'friezes', 'short wheel gesture settles back to friezes');
    assert.equal(h.famous.state().slide.beside, null);

    // Level 0 (bags grid, at === null): horizontal wheel must NOT open or switch categories.
    h.famous.go(null);
    assert.equal(h.famous.state().level, 0);
    h.board.dispatch('wheel', { deltaX: 150, deltaY: 0, deltaMode: 0, cancelable: true });
    await wait(WHEEL.endMs + 40);
    assert.equal(h.famous.state().level, 0);
    assert.equal(h.famous.state().cat, null);
  } finally {
    h.cleanup();
  }
});

// His note of Wed 9 Dec 2026, 10:56: "now it's working. Now it's not working. So the swipes are inconsistent. I just
// swiped right ... and then when I swiped l- left, it didn't respond". A swipe that was taken has a tail (the
// trackpad's momentum), and the next swipe begun in it was read as more of the tail. The tail is read now
// (wheel-tail.js). The events here carry their own times, as a trackpad's do: the tail's pace is read from those.
const stream = (h, t0 = 1000) => {
  let t = t0;
  return (dx, dt) => { t += dt; return h.board.dispatch('wheel', { deltaX: dx, deltaY: 0, deltaMode: 0, cancelable: true, timeStamp: t }); };
};

test('a swipe back that begins in the tail of the swipe that was taken is taken: the board follows it and it goes back', async () => {
  const h = makeHarness({ width: 600, height: 400, scrollHeight: 400 });
  try {
    h.famous.open();
    h.famous.go('rosettes');
    const ev = stream(h);
    ev(130, 8); ev(110, 8);                                                  // (a flick: taken as it crosses 0.35 of 600)
    assert.equal(h.famous.state().cat, 'friezes');
    for (const d of [70, 62, 55, 48, 42]) assert.equal(ev(d, 16).defaultPrevented, true, 'the tail is eaten');
    assert.equal(h.famous.state().cat, 'friezes');
    await wait(WHEEL.again + 60);                                            // (the push is at rest; the lock held for 380 ms until now)
    // (fingers come down, which stops the tail, and set off the other way 30 ms later)
    ev(-6, 30);
    assert.equal(h.famous.state().slide.beside, null, '6 px back is not yet a swipe');
    ev(-14, 8);
    assert.equal(h.famous.state().slide.beside, 'rosettes', 'a swipe the other way: the kind before stands beside the board again');
    assert.equal(h.famous.state().cat, 'friezes');
    ev(-50, 8); ev(-70, 8); ev(-80, 8);
    assert.equal(h.famous.state().cat, 'rosettes', 'and it is taken as it crosses 0.35 of the room');
    // (its own tail is eaten in turn)
    for (const d of [-60, -50, -40, -30, -20, -10, -4]) ev(d, 16);
    await wait(WHEEL.endMs + 40);
    assert.equal(h.famous.state().cat, 'rosettes');
  } finally {
    h.cleanup();
  }
});

test('two swipes the same way, the second begun in the first one\'s tail, are two steps; one flick with a long tail is one', async () => {
  const h = makeHarness({ width: 600, height: 400, scrollHeight: 400 });
  try {
    h.famous.open();
    h.famous.go('rosettes');
    const ev = stream(h);
    ev(130, 8); ev(110, 8);
    assert.equal(h.famous.state().cat, 'friezes');
    for (const d of [70, 62, 55, 48, 42, 36, 30, 25, 20, 16]) ev(d, 16);
    await wait(WHEEL.again + 60);
    // (the tail goes on, fading: nothing of it is a swipe, though a new swipe would be taken by now)
    for (const d of [13, 11, 9, 8, 7, 6, 5, 4, 3, 3, 2, 2, 1, 1]) { assert.equal(ev(d, 16).defaultPrevented, true); await wait(4); }
    assert.equal(h.famous.state().cat, 'friezes', 'one flick, one step');
    assert.equal(h.famous.state().slide.beside, null);
    // (a second push: fingers come down and set off the same way)
    ev(4, 40); ev(10, 8); ev(22, 8); ev(40, 8);
    assert.equal(h.famous.state().slide.beside, 'wallpapers', 'the new push is followed');
    ev(70, 8); ev(90, 8); ev(90, 8);
    assert.equal(h.famous.state().cat, 'wallpapers', 'and taken: two swipes, two steps');
  } finally {
    h.cleanup();
  }
});

test('a swipe back made while the last push is still on its way waits for it, and is then a step at once if it has come a sweep\'s length', async () => {
  const h = makeHarness({ width: 600, height: 400, scrollHeight: 400 });
  try {
    h.famous.open();
    h.famous.go('rosettes');
    const ev = stream(h);
    ev(130, 8); ev(110, 8);
    assert.equal(h.famous.state().cat, 'friezes');
    // (at once, the other way: the push has only begun, and less than WHEEL.again ms have gone)
    ev(-20, 8); ev(-40, 8); ev(-50, 8);
    assert.equal(h.famous.state().cat, 'friezes', 'not while the push is on its way');
    assert.equal(h.famous.state().slide.beside, null);
    await wait(WHEEL.again + 60);
    ev(-30, 16);                                                             // (its tail: the first event after the push is at rest)
    assert.equal(h.famous.state().cat, 'rosettes', 'a step at once: it had come ' + SWIPE.far + ' px and more');
    // (and the rest of it is its tail)
    for (const d of [-26, -22, -18, -14, -10, -6, -3]) ev(d, 16);
    await wait(WHEEL.endMs + 40);
    assert.equal(h.famous.state().cat, 'rosettes');
  } finally {
    h.cleanup();
  }
});

test('a quick swipe back with no tail to it, made and over while the push is on its way, is taken when the push is at rest; a twitch back is not', async () => {
  for (const [back, want] of [[[-30, -40, -50], 'rosettes'], [[-9, -11], 'friezes'], [[-3, -2], 'friezes']]) {
    const h = makeHarness({ width: 600, height: 400, scrollHeight: 400 });
    try {
      h.famous.open();
      h.famous.go('rosettes');
      const ev = stream(h);
      ev(130, 8); ev(110, 8);
      assert.equal(h.famous.state().cat, 'friezes');
      for (const d of back) ev(d, 8);                                         // (at once, and then nothing more comes)
      assert.equal(h.famous.state().cat, 'friezes', 'not while the push is on its way');
      await wait(WHEEL.again / 2);
      assert.equal(h.famous.state().cat, 'friezes', `nor ${WHEEL.again / 2} ms later: no sooner than ${WHEEL.again} ms after the swipe was taken`);
      await wait(WHEEL.again / 2 + 140);
      assert.equal(h.famous.state().cat, want, `${-back.reduce((a, b) => a + b, 0)} px back`);
      // (and nothing more comes of it later)
      await wait(380);
      assert.equal(h.famous.state().cat, want);
    } finally {
      h.cleanup();
    }
  }
});

test('a busy page is handed a second of the tail late, bunched: no second step; and after a tail that stopped, a slow drag of two fingers is followed from its first events', async () => {
  const h = makeHarness({ width: 600, height: 400, scrollHeight: 400 });
  try {
    h.famous.open();
    h.famous.go('rosettes');
    const ev = stream(h);
    ev(130, 8); ev(110, 8);
    assert.equal(h.famous.state().cat, 'friezes');
    for (const d of [70, 62, 55, 48, 42]) ev(d, 16);
    // (the page is busy: nothing is handed to it for longer than the lock's old timer and its old cooldown)
    await wait(460);
    assert.equal(ev(420, 320).defaultPrevented, true, 'the tail of that time as one event, stamped 320 ms after the last: eaten');
    for (const d of [14, 12, 11, 9, 8, 6, 5, 4, 3, 2, 1]) assert.equal(ev(d, 16).defaultPrevented, true);
    assert.equal(h.famous.state().cat, 'friezes', 'one flick, one step');
    assert.equal(h.famous.state().slide.beside, null, 'and no board was drawn out by it');
    // (the tail has stopped. 150 ms by the events' own times, and two fingers drag slowly on)
    ev(3, 150); ev(3, 16); ev(3, 16);
    assert.equal(h.famous.state().slide.beside, 'wallpapers', 'followed after 9 px, as a first swipe is');
    for (let i = 0; i < 6; i++) ev(3, 16);
    assert.equal(h.famous.state().cat, 'friezes', 'not yet a step: 27 px');
    await wait(WHEEL.endMs + 60);
    assert.equal(h.famous.state().cat, 'friezes', 'let go under a sweep\'s length, it goes back');
  } finally {
    h.cleanup();
  }
});

test('a gentle swipe is taken as its stream ends; a swipe begun 150 ms after its last event, while the push is on its way, is not lost: it is taken when the push is at rest (the same way, and back)', async () => {
  for (const [dir, want] of [[1, 'wallpapers'], [-1, 'rosettes']]) {
    const h = makeHarness({ width: 600, height: 400, scrollHeight: 400 });
    try {
      h.famous.open();
      h.famous.go('rosettes');
      const ev = stream(h);
      for (let i = 0; i < 10; i++) ev(12, 16);                                // (120 px, slowly: under 0.35 of the room)
      assert.equal(h.famous.state().cat, 'rosettes', 'followed, not yet taken');
      assert.equal(h.famous.state().slide.beside, 'friezes');
      await wait(WHEEL.endMs + 30);
      assert.equal(h.famous.state().cat, 'friezes', 'taken as the stream ends');
      // (the next swipe: its first event 150 ms after the last, by the events' own times; the swipe was taken 30 ms ago)
      ev(dir * 34, 150);
      for (let i = 0; i < 8; i++) ev(dir * 34, 8);
      assert.equal(h.famous.state().cat, 'friezes', 'not while the push is on its way');
      for (const d of [27, 25, 23, 21, 19, 17]) ev(dir * d, 16);              // (its tail)
      await wait(WHEEL.again + 140);
      assert.equal(h.famous.state().cat, want, 'and then it is');
      // (the rest of its tail is its tail)
      for (const d of [15, 13, 11, 9, 7, 5, 3, 1]) assert.equal(ev(dir * d, 16).defaultPrevented, true);
      await wait(WHEEL.endMs + 60);
      assert.equal(h.famous.state().cat, want);
      assert.equal(h.famous.state().slide.beside, null);
    } finally {
      h.cleanup();
    }
  }
});

test('a finish that came early (the page was busy for a tenth of a second in the middle of a stream): what still comes of the stream is the tail of the swipe that was taken, and no second step', async () => {
  const h = makeHarness({ width: 600, height: 400, scrollHeight: 400 });
  try {
    h.famous.open();
    h.famous.go('rosettes');
    const ev = stream(h);
    for (let i = 0; i < 10; i++) ev(12, 16);                                  // (120 px: followed, under 0.35 of the room)
    await wait(WHEEL.endMs + 30);                                             // (nothing is handed to the page for 130 ms: the swipe is taken as if the stream had ended)
    assert.equal(h.famous.state().cat, 'friezes');
    // (and the stream goes on, 16 ms after the last by its own times: its tail)
    for (const d of [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]) assert.equal(ev(d, 16).defaultPrevented, true, 'eaten');
    await wait(WHEEL.again + 140);
    assert.equal(h.famous.state().cat, 'friezes', 'one swipe, one step');
    assert.equal(h.famous.state().slide.beside, null);
  } finally {
    h.cleanup();
  }
});

test('a swipe back whose events still come as the push comes to rest is a step at the first of them after it, from rest: the board is not first drawn out under the fingers', async () => {
  const h = makeHarness({ width: 600, height: 400, scrollHeight: 400 });
  try {
    h.famous.open();
    h.famous.go('rosettes');
    const ev = stream(h);
    ev(130, 8); ev(110, 8);
    assert.equal(h.famous.state().cat, 'friezes');
    // (the other way, an event every 20 ms, for as long as it takes)
    let took = -1, drawn = false;
    for (let i = 0; i < 20 && took < 0; i++) {
      await wait(20);
      const before = h.famous.state();
      ev(-30, 16);
      const s = h.famous.state();
      if (s.cat === 'rosettes') took = i;
      else if (s.slide.beside) drawn = true;
      assert.ok(before.cat === 'friezes');
    }
    assert.ok(took >= 3, `not before ${WHEEL.again} ms had gone (taken at the event ${took + 1}, 20 ms apart)`);
    assert.ok(took <= 12, `and then at once (the event ${took + 1})`);
    assert.equal(drawn, false, 'the board stood still until then');
  } finally {
    h.cleanup();
  }
});

// Until Thu 31 Dec 2026 a finger's swipe and a mouse's, and the two fingers' up and down, were timed by when the page came to hear of them, and of those across the tail alone by the events' own times: on a page that was busy meanwhile a quick swipe was
// a slow one, which does nothing, and one swipe down the pad was two, of which the second put the sheet away. Seen first as a check that failed now and then on every machine.
test('a page that is busy hears of a swipe late, and takes the one that was made: a finger\'s across and up, a mouse\'s, two fingers\' across in small steps, and two fingers\' down a pad, which is one swipe however long the page was away in the middle of it', async () => {
  const real = performance.now.bind(performance), h = makeHarness({ width: 600, height: 400, scrollHeight: 400 });
  let away = 0, t = 1000;
  Object.defineProperty(performance, 'now', { configurable: true, writable: true, value: () => real() + away });
  const finger = (x, y) => ({ clientX: x, clientY: y }), says = () => [h.famous.isOpen(), h.famous.state().level, h.famous.state().cat].join(' ');
  /** From one place to the other in 100 ms, and 100 more there; the page hears of the way 900 ms late. */
  const touch = (from, to) => {
    h.board.dispatch('touchstart', { touches: [finger(...from)], timeStamp: t });
    for (let i = 1; i <= 6; i++) h.board.dispatch('touchmove', { touches: [finger(from[0] + (to[0] - from[0]) * i / 6, from[1] + (to[1] - from[1]) * i / 6)], cancelable: true, timeStamp: t + 16 * i });
    away += 900; h.board.dispatch('touchend', { touches: [], changedTouches: [finger(...to)], timeStamp: t += 200 }); t += 1000;
  };
  try {
    h.famous.open(); h.famous.go('rosettes');
    touch([300, 200], [230, 204]); assert.equal(says(), 'true 1 friezes', 'a finger\'s swipe across a bag, 70 px in 200 ms'); await wait(60);
    const mouse = { pointerType: 'mouse', isPrimary: true, button: 0, pointerId: 1, clientY: 200 };
    h.board.dispatch('pointerdown', { ...mouse, clientX: 230, timeStamp: t }); h.board.dispatch('pointermove', { ...mouse, clientX: 300, timeStamp: t + 90 });
    away += 900; h.board.dispatch('pointerup', { ...mouse, clientX: 300, timeStamp: t += 200 }); assert.equal(says(), 'true 1 rosettes', 'and a mouse\'s back'); t += 1000; await wait(60);
    // (steps of 10 px, 80 in all: too short to be a step by how far it came, and too gentle to be one by its pace at any moment, so it goes by how long it took, once its stream has ended. Then the same by a hand that took a second over it, which the board follows, and comes back from)
    const across = (dx, ms) => h.board.dispatch('wheel', { deltaX: dx, deltaY: 0, deltaMode: 0, cancelable: true, timeStamp: t += ms });
    for (let i = 0; i < 8; i++) { if (i === 4) away += 900; across(10, 16); } await wait(WHEEL.endMs + 260); assert.equal(says(), 'true 1 friezes', 'two fingers\' across in 128 ms, of which the page was away for 900'); t += 1000;
    for (let i = 0; i < 8; i++) across(-10, 125); await wait(WHEEL.endMs + 260); assert.equal(says(), 'true 1 friezes', 'and across in a second, which the page heard of at once: no swipe'); t += 1000;
    for (let i = 0; i < 8; i++) across(-10, 16); await wait(WHEEL.endMs + 260); assert.equal(says(), 'true 1 rosettes', 'and back'); t += 1000;
    const pad = (dy, ms) => h.board.dispatch('wheel', { deltaX: 0, deltaY: dy, deltaMode: 0, cancelable: true, timeStamp: t += ms });
    // (24 px, and the page is away for 200 ms: the rest of the swipe, 16 ms after that by its own times, and its tail)
    pad(-12, 16); pad(-12, 16); away += 200; pad(-12, 16); pad(-12, 16); assert.equal(says(), 'true 0 ', 'two fingers down the pad, 48 px in 64 ms: from the bag to the kinds');
    for (const dy of [-12, -10, -8, -6, -5, -4, -3, -2, -1, -1]) { away += 40; pad(dy, 16); } assert.equal(says(), 'true 0 ', 'and its tail is no second swipe, which would put the sheet away'); t += 1000; await wait(60);
    touch([300, 300], [302, 200]); assert.equal(says(), 'true 1 rosettes', 'a finger\'s swipe up on the kinds, 100 px in 200 ms: down into the bag that one came up from');
    // (and one that was slow is slow however soon the page hears of it: over the 700 ms that a swipe has)
    await wait(60); h.board.dispatch('touchstart', { touches: [finger(300, 200)], timeStamp: t }); h.board.dispatch('touchmove', { touches: [finger(225, 200)], cancelable: true, timeStamp: t + 300 }); h.board.dispatch('touchend', { touches: [], changedTouches: [finger(225, 200)], timeStamp: t + 900 });
    assert.equal(says(), 'true 1 rosettes', '75 px in 900 ms are no swipe');
  } finally { delete performance.now; h.cleanup(); }
});
