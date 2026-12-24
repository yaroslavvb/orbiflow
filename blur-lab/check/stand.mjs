// A made-up browser for a page: a screen whose clock goes on by a refresh whenever it is told to, a graphics card that
// takes so many ms for a picture of the full size, and a hand.

/** Runs in the page before its own script and puts all of it into window.hand. */
export function stand({ hz, cost, safari }) {
  let [now, ms, id] = [1000, 1000 / hz, 0];
  const [frames, timers, tasks] = [new Map(), new Map(), []];
  const breathe = window.setTimeout.bind(window);
  performance.now = () => now;
  window.requestAnimationFrame = (f) => (frames.set(++id, f), id);
  window.cancelAnimationFrame = (i) => frames.delete(i);
  window.setTimeout = (f, wait = 0) => (timers.set(++id, [now + wait, f]), id);
  window.clearTimeout = (i) => timers.delete(i);
  if (safari) {
    Object.defineProperty(window, 'scheduler', { value: undefined });
    Object.defineProperty(Navigator.prototype, 'vendor', { value: 'Apple Computer, Inc.' });
  } else window.scheduler.postTask = (f) => (tasks.push(f), Promise.resolve());

  // The card takes the pictures in turn. Safari cannot ask it for their times.
  let busy = { ms: 0, done: 0 };
  const card = WebGL2RenderingContext.prototype;
  const { getExtension } = card;
  const timer = safari ? null : { GPU_DISJOINT_EXT: card.RASTERIZER_DISCARD }; // which is always off here
  card.getExtension = function (name) {
    return /timer/.test(name) ? timer : getExtension.call(this, name);
  };
  card.fenceSync = card.createQuery = function () {
    const { width, height, clientWidth, clientHeight } = this.canvas;
    const ms = (cost * width * height) / (clientWidth * clientHeight * devicePixelRatio ** 2);
    return (busy = { ms, done: Math.max(busy.done, now) + ms });
  };
  card.clientWaitSync = ({ done }) => (done > now ? card.TIMEOUT_EXPIRED : card.CONDITION_SATISFIED);
  card.getQueryParameter = ({ ms, done }, what) => (what === card.QUERY_RESULT ? 1e6 * ms : done <= now);
  for (const name of ['deleteSync', 'beginQuery', 'endQuery', 'deleteQuery']) card[name] = () => {};

  // The dots of the newest picture: [x, y, strength]. It has room for seven, and one that is not there is far outside.
  let dots = [];
  const { uniform3fv } = card;
  card.uniform3fv = function (at, v) {
    if (v.length === 21) dots = Array.from({ length: 7 }, (_, i) => v.slice(3 * i, 3 * i + 3)).filter(([x]) => x !== -99);
    return uniform3fv.call(this, at, v);
  };

  async function refresh(n = 1) {
    while (n-- > 0) {
      now += ms;
      for (const [i, [due, f]] of [...timers]) if (due <= now && timers.delete(i)) f();
      // No frame is asked for while two pictures wait for the card.
      for (const [i, f] of busy.done - now > busy.ms ? [] : [...frames]) if (frames.delete(i)) f(now);
      for (const f of tasks.splice(0)) f();
      if (n % 10 === 0) await new Promise((go) => breathe(go, 0));
    }
  }

  // ---- what stands on the screen

  const { getContext } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.getContext = function (kind, how) {
    return getContext.call(this, kind, kind === 'webgl2' ? { ...how, preserveDrawingBuffer: true } : how);
  };
  const canvas = () => document.querySelector('canvas');
  /** The brightness of some rows of the picture, or of all of them. */
  function look(rows) {
    const { width, height } = canvas();
    const paper = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    paper.drawImage(canvas(), 0, 0);
    const row = (y) => paper.getImageData(0, y, width, 1).data.filter((_, i) => i % 4 === 1);
    return (rows ?? Array.from({ length: height }, (_, y) => y)).map(row);
  }
  /** Whether there is a picture at all, by some of its rows. */
  const drawn = (rows = [100, 300, 500]) => look(rows).some((row) => Math.max(...row) - Math.min(...row) > 50);
  /** The most that two such pictures differ, of 255. */
  const apart = (p, q) => Math.max(...p.map((row, y) => row.reduce((most, v, x) => Math.max(most, Math.abs(v - q[y][x])), 0)));
  /** How many pixels the rows have gone to the right. */
  function gone(before, after, most = 70) {
    const width = before[0].length;
    const off = (by) => {
      let sum = 0;
      before.forEach((row, i) => {
        for (let x = most + 1; x < width - most - 1; x++) sum += Math.abs(after[i][x + by] - row[x]);
      });
      return sum;
    };
    const all = Array.from({ length: 2 * most + 1 }, (_, i) => off(i - most));
    const at = all.indexOf(Math.min(...all));
    const [p, q, r] = [all[at - 1] ?? all[at], all[at], all[at + 1] ?? all[at]];
    return Math.round(10 * (at - most + (p === r ? 0 : (p - r) / (2 * (p + r - 2 * q))))) / 10;
  }
  let [last, where] = [];
  /** The same for each of the next refreshes. `act` is what the hand does before each. */
  async function steps(n, act = () => {}, rows = [200, 330, 470]) {
    if (where !== (where = rows.join())) last = look(rows);
    const all = [];
    while (n-- > 0) {
      act();
      await refresh();
      all.push(gone(last, (last = look(rows))));
    }
    return all;
  }

  // ---- the hand

  function send(e, late) {
    Object.defineProperty(e, 'timeStamp', { value: now + late });
    canvas().dispatchEvent(e);
  }
  /** `late` ms after the last refresh. Another `id` is another finger. */
  function pointer(type, [clientX, clientY], { pointerType = 'mouse', late = 0, id = 1 } = {}) {
    const [button, buttons] = [type === 'pointermove' ? -1 : 0, type === 'pointerup' ? 0 : 1];
    const what = { clientX, clientY, pointerId: id, isPrimary: id === 1, bubbles: true, cancelable: true };
    send(new PointerEvent(type, { ...what, pointerType, button, buttons }), late);
  }
  /** A finger comes down on the glass, wherever that is, or leaves it. */
  function finger(down) {
    const touches = down ? [new Touch({ identifier: 1, target: document.body })] : [];
    document.body.dispatchEvent(new TouchEvent(down ? 'touchstart' : 'touchend', { touches, bubbles: true }));
  }
  const scroll = (deltaX, deltaY, late) =>
    send(new WheelEvent('wheel', { deltaX, deltaY, clientX: 400, clientY: 330, bubbles: true, cancelable: true }), late);
  const key = (code) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
  /** The key of that name, if it is to be seen. */
  const find = (name) => [...document.querySelectorAll('button')].find((b) => b.checkVisibility() && [b.textContent, b.ariaLabel].includes(name));
  const press = (name) => find(name).click();

  const wrong = [];
  window.hand = {
    ...{ refresh, look, drawn, apart, steps, pointer, finger, scroll, key, find, press, wrong },
    dots: () => dots,
    run: (seconds) => refresh(Math.round((1000 * seconds) / ms)),
    screen: (hz) => (ms = 1000 / hz),
    text: (at) => document.querySelector(at).textContent,
    should(what, got, want) {
      const [is, was] = [got, want].map((x) => JSON.stringify(x));
      if (is !== was) wrong.push(`${what}: ${is} and not ${was}`);
    },
    near(what, got, want, slack) {
      if (!(Math.abs(got - want) <= slack)) wrong.push(`${what}: ${got} and not ${want}, give or take ${slack}`);
    },
  };
}
