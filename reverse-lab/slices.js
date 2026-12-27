// slices.js — one short line of the picture through two seconds, time downwards, for the way left and the way right of the divider.
//
// An edge that goes with a fluid draws a smooth curve here, and one that jitters draws saw teeth, so this shows without an eye for motion what is wrong with a way. The rows come from the same painters as the
// picture: each is a picture one dot high, at its own sixtieth of a second. They are drawn into a corner of the canvas before the picture is laid over it, some in every frame, and come back from the card a
// frame or two later without anybody waiting for them. The first ones stand eight rows apart, so that the whole strip is there at once, and then it grows finer.

import { el } from '../mini/ui/elements.js';

export const SPAN = 2, ROWS = 120;      // seconds, and rows: one for each sixtieth of a second
const MOST = 40, WORK = 3;              // so many rows in a frame at the most, and so many milliseconds to ask for them
const KEPT = 24;                        // so many strips are kept
const ORDER = [8, 4, 2, 1].flatMap((step, n) => Array.from({ length: ROWS / step }, (_, i) => i * step).filter((row) => !n || row % (2 * step))); // 0, 8, 16 … 4, 12 … 2, 6 … 1, 3 …

/** state: main.js. get(id): what draws a way, or null. stage: stage.js. seek(t): the hand asks for a moment. */
export function createSlices({ state, get, stage, period, seek }) {
  const side = (name) => ({ name, paper: el('canvas', { height: ROWS, ariaHidden: 'true' }), key: '', strip: null });
  const sides = [side('left'), side('right')], mark = el('i.now'), board = el('div.strips', { role: 'img', ariaLabel: 'The line through two seconds, on the left as the left way draws it, on the right as the right one does.' }, ...sides.map((s) => s.paper), mark);
  const strips = new Map(), waiting = [], spare = []; let width = 0, block = 0, shown = -1, lost = false, sight = true, few = 4; // `sight`: whether the strips are to be seen at all; `few`: so many rows go into a frame now

  const fresh = (key) => ({ key, image: new ImageData(width, ROWS), have: new Uint8Array(ROWS), asked: 0, got: 0 });
  const blocks = Math.round(period / SPAN), blockAt = (t) => Math.floor((((t % period) + period) % period) / SPAN) % blocks;
  /** A strip is the same as long as its way, its ink, its line and its width are. */
  function keyOf(id, k) { const { at, len } = stage.line; return [id, state.show, at[0].toFixed(5), at[1].toFixed(5), len.toFixed(5), width, k].join(' '); }
  function stripOf(key) {
    let s = strips.get(key); if (s) { strips.delete(key); strips.set(key, s); return s; } // the newest stands last
    strips.set(key, s = fresh(key)); if (strips.size > KEPT) strips.delete(strips.keys().next().value); return s;
  }
  /** The strip as far as it is there, on its paper: a row that is still missing has the one above it. */
  function show(one, s) {
    const c = one.paper.getContext('2d'), { image, have } = s, n = 4 * width; let last = have.indexOf(1);
    if (last < 0) return;
    if (s.got < ROWS) for (let r = 0; r < ROWS; r++) if (have[r]) last = r; else image.data.copyWithin(r * n, last * n, (last + 1) * n);
    c.putImageData(image, 0, 0); one.paper.classList.remove('bare');
  }
  function wipe(one) { one.paper.getContext('2d').clearRect(0, 0, one.paper.width, ROWS); one.paper.classList.add('bare'); }

  /** Rows that have come back from the card. */
  function gather(gl) {
    while (waiting.length) {
      const w = waiting[0], is = gl.clientWaitSync(w.sync, 0, 0); if (is === gl.TIMEOUT_EXPIRED) break;
      waiting.shift(); gl.deleteSync(w.sync); const bytes = new Uint8Array(4 * w.width * w.rows.length);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, w.buffer); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); spare.push(w.buffer);
      w.rows.forEach(([s, row], i) => { if (s.image.width !== w.width) return; s.image.data.set(bytes.subarray(4 * w.width * i, 4 * w.width * (i + 1)), 4 * w.width * row); s.have[row] = 1; s.got++; });
      for (const one of sides) if (one.strip && w.rows.some(([s]) => s === one.strip)) show(one, one.strip);
    }
  }
  /** What is to be drawn next: the two strips on show, side by side, and then those of the two seconds that come. */
  function wants() {
    const coming = (block + (state.back ? blocks - 1 : 1)) % blocks, out = [];
    for (const k of [block, coming]) { for (const id of new Set([state.left, state.right])) { const draw = get(id); if (draw) { const s = stripOf(keyOf(id, k)); if (s.asked < ROWS) out.push({ id, draw, s, k }); } } if (out.length) return out; }
    return out;
  }

  const it = {
    el: board,
    /** Something may have changed. */
    sync() {
      if (!width) return; block = blockAt(stage.now);
      for (const one of sides) {
        const id = state[one.name], key = keyOf(id, block); if (key === one.key && one.strip) continue;
        const was = one.key.split(' ')[0]; one.key = key; one.strip = get(id) ? stripOf(key) : null;
        if (one.strip?.got) show(one, one.strip); else if (!one.strip || was !== id) wipe(one); // while the line is dragged the last strip stays until the next one comes
        one.paper.ariaBusy = String(!one.strip);
      }
    },
    /** Draws some rows, and fewer of them when the last pictures came late. The answer is whether it has used the canvas, or still waits for something. */
    step(gl, late, failed) {
      if (lost || !width || !sight || gl.isContextLost()) return false;
      gather(gl); few = late ? Math.max(1, few / 2) : Math.min(MOST, few * 1.1);
      const list = wants(); if (!list.length || waiting.length > 2) return waiting.length > 0;
      const end = performance.now() + WORK, rows = [], w = width, buffer = spare.pop() ?? gl.createBuffer(), view = stage.rowView(w);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, 4 * w * MOST, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      for (let n = 0; rows.length < Math.floor(few) && list.some(({ s }) => s.asked < ROWS) && (n < 2 || performance.now() < end); n++) {
        const { id, draw, s, k } = list[n % list.length]; if (s.asked >= ROWS) continue;
        const row = ORDER[s.asked++];
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
        try { draw({ t: k * SPAN + (row + 0.5) / 60, view, w, h: 1, kinds: state.show, whole: true }); } catch (e) { failed(id, e.message || String(e)); s.asked = ROWS; continue; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.readPixels(0, 0, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, 4 * w * rows.length); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        rows.push([s, row]);
      }
      if (rows.length) { waiting.push({ buffer, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), rows, width: w }); gl.flush(); } else spare.push(buffer);
      return true;
    },
    /** The clock stands at t: the mark goes down, and after two seconds the next strips take their place. */
    shown(t) {
      const k = blockAt(t); if (k !== block) it.sync();
      const y = (((t % period) + period) % period) / SPAN - k, px = Math.round(y * it.height); if (px !== shown) { shown = px; mark.style.transform = `translateY(${px}px)`; }
    },
    get height() { return tall; },
    /** The card has gone, with all that lay on it; or it is there again. */
    forget(gone) { lost = gone; waiting.length = 0; spare.length = 0; for (const [k, s] of strips) if (s.got < ROWS) strips.delete(k); for (const one of sides) one.key = ''; },
    /** Whether both strips on show are complete; and whether something is still to be drawn that is seen. */
    get whole() { return sides.every((one) => one.strip?.got === ROWS); }, get busy() { return !lost && width > 0 && sight && sides.some((one) => one.strip && one.strip.got < ROWS); },
    sides,
  };

  let tall = 240;
  function fit() {
    const w = sides[0].paper.clientWidth; if (!w) { width = 0; return; } tall = sides[0].paper.clientHeight;
    const dots = Math.round(w * Math.min(3, devicePixelRatio || 1));
    if (dots !== width) { width = dots; for (const one of sides) { one.paper.width = dots; one.key = ''; } }
    shown = -1; it.sync(); stage.wake();
  }
  new ResizeObserver(fit).observe(board);
  new IntersectionObserver((all) => { sight = all.at(-1).isIntersecting; if (sight) stage.wake(); }, { rootMargin: '160px' }).observe(board);

  // a press on the strips sets the clock to that moment; a mouse may go on along them, and a finger that goes on scrolls the page
  function at(e) { const b = board.getBoundingClientRect(); seek(block * SPAN + Math.min(0.999, Math.max(0, (e.clientY - b.top) / b.height)) * SPAN); }
  board.addEventListener('pointerdown', (e) => { if (e.button > 0 || e.pointerType !== 'mouse') return; e.preventDefault(); board.setPointerCapture(e.pointerId); at(e); });
  board.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && board.hasPointerCapture(e.pointerId)) at(e); });
  board.addEventListener('click', (e) => { if (e.pointerType !== 'mouse') at(e); });
  return it;
}
