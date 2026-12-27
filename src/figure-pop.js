// The walk says which scrolls might be drawn. A layout can lose a figure
// between walks, or jump when the tile under the camera changes. Keep the
// centres that actually made it into two consecutive layouts, regardless
// of phase, paint path or availability of canvas readback.
import { invInto, mulInto } from './hyp.js';

const REACH = 12; // CSS px. Well above the transition from dots to outlines.
const MARGIN = 5; // Keep edge entries, rounding and subpixel drift out.
const STRIDE = 5; // x, y, reach, index in walk, previous entry in bucket

// Screen positions in 16px cells. Even a dense wallpaper with a new
// drawing order need only look in the cells touching the expected centre.
const bucket = (x, y) => (x + 79 * y) & 1023;
const buffer = () => ({ bodies: new Float32Array(STRIDE * 64), heads: new Int16Array(1024).fill(-1), count: 0, walk: null, C: null });

function matches(b, x, y) {
  const a = b.bodies;
  for (let row = (y - MARGIN) >> 4; row <= (y + MARGIN) >> 4; row++) {
    for (let col = (x - MARGIN) >> 4; col <= (x + MARGIN) >> 4; col++) {
      for (let i = b.heads[bucket(col, row)]; i >= 0; i = a[i + 4]) {
        if (Math.abs(a[i] - x) < MARGIN && Math.abs(a[i + 1] - y) < MARGIN) return true;
      }
    }
  }
  return false;
}

/** Capture the copies that reached the drawing lists. No work for a
 * still layout, no readback and no allocation per copy during motion. */
export function createFigureAudit(onCompare) {
  let prev = buffer(), cur = buffer(), most = 0, atX, atY;
  let checked = 0;
  const out = [0, 0, 0, 0], step = new Float64Array(9), map = new Float64Array(9);
  function add(index, x, y, px) {
    if (px < REACH * 0.75) return;
    const i = cur.count;
    if (i === cur.bodies.length) {
      const larger = new Float32Array(2 * i);
      larger.set(cur.bodies);
      cur.bodies = larger;
    }
    const a = cur.bodies, b = bucket(x >> 4, y >> 4);
    a[i] = x; a[i + 1] = y; a[i + 2] = px; a[i + 3] = index; a[i + 4] = cur.heads[b];
    cur.heads[b] = i; cur.count += STRIDE;
  }
  function missing(from, to, transform, C, W, H) {
    let n = 0;
    const a = from.bodies, { set, list } = from.walk;
    for (let i = 0; i < from.count; i += STRIDE) {
      const x = a[i], y = a[i + 1], r = a[i + 2];
      if (r < REACH || x < MARGIN || x > W - MARGIN || y < MARGIN || y > H - MARGIN) continue;
      if (C.put(transform, list[a[i + 3]].p, out) !== 1 || out[2] * set.r < REACH) continue;
      const u = out[0], v = out[1];
      if (u < MARGIN || u > W - MARGIN || v < MARGIN || v > H - MARGIN) continue;
      // Small motions only. At speed the shutter can legitimately
      // carry a whole figure out of its old footprint in one frame.
      if (Math.abs(x - u) > r || Math.abs(y - v) > r) continue;
      checked++;
      if (matches(to, u, v)) continue;
      n++;
      if (r > most) { most = r; atX = x; atY = y; }
    }
    return n;
  }
  function finish(walk, T, C, W, H, travel, afterMark, reported) {
    let lost = 0, gained = 0;
    most = checked = 0;
    cur.walk = walk; cur.T = T; cur.C = C; cur.travel = afterMark;
    const old = prev.walk;
    if (!reported && old && old.set === walk.set && old.stand === walk.stand && old.serial === walk.serial) {
      // The plane keeps one model frame. In H the two walks may use
      // different tiles. Move by the hand's actual step in picture space,
      // removing the travel already accounted for in the last layout.
      if (travel) mulInto(step, travel, invInto(map, prev.travel));
      lost = missing(prev, cur, travel ? mulInto(map, step, prev.T) : T, C, W, H);
      // (where each of them would have stood then the chart of then says. By the chart of now, until Sat 26 Dec 2026, whatever stood off
      // the middle of a disc that is zoomed was looked for in the wrong place, and each picture of a quick zoom had come up with figures)
      gained = missing(cur, prev, travel ? mulInto(map, invInto(step, step), T) : prev.T, prev.C, W, H);
      // Both directions count. This can be zero even with two layouts
      // when every centre was small, near the edge or moving too fast.
      onCompare?.(checked);
    }
    const spare = prev; prev = cur; cur = spare; cur.count = 0; cur.heads.fill(-1);
    if (!most) return null;
    const px = Math.round(10 * most) / 10;
    return { kind: 'local-figure-pop', channel: 'layout', score: px, thresh: REACH, px,
      x: Math.round(atX), y: Math.round(atY), copies: Math.max(lost, gained), lost, gained,
      direction: lost && gained ? 'jump' : lost ? 'drop' : 'restore' };
  }
  return { add, finish, reset() { prev.walk = cur.walk = null; cur.count = 0; cur.heads.fill(-1); } };
}
