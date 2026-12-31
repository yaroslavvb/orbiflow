// flat-coat.js — a printed shape of the plane that has come to rest wears its print sharp.
//
// A print that is a picture, and no rule (skin-print.js), is painted off the screen, and the shape is read off that (torus-print.js). The picture is a square with the whole sheet in it, with as many px to a unit of the pattern
// the one way as the other. But a shape draws its pattern out, and a long one far more one way than the other, while in the square there is ever less of it. So many px of his laptop's screen lie over one px of the picture, over half of
// the shape and nine tenths of it:
//
//                          o              o at 5      2222 at 5    ∗2222 at 5   22∗ at 5     ∗×           632
//     the one picture      2.7  3.3       34  41      11  15       9.8  11      13   19      5.8  7.3     6.3  8.1
//     at rest              1.3  1.3       2.8  3.3    1.8  2.3     1.0  1.1     1.1  1.5     1.2  1.5     1.5  1.9
//
// (Over nine tenths of the shape at rest: ×× has 3.5 of them at any Length from 2 on, for it is drawn out unevenly and has all the px there may be, ∗× at 1 has 3.1, 3∗3 and 22× at 5 have 2.5, and most have 1.6 or fewer)
//
// So once nothing moves the print is painted a few times more, each time a part of that picture from nearer by, as the parts of an open tile are (open-picture.js, finerParts), and they are laid side by side in one picture that has as many px
// either way as the shape shows there. Its px go to the way that is drawn out: ∗2222 at 5 takes 2.2 million of them, where the square has 4.2. Under a slider, as the print runs and as the shape opens it is the one picture, as before.
// (The donut and the strip of ∗∗ wear one picture closed and open, and so they open in the sharp one)
// (Found Wed 30 Dec 2026: the ends of the stones on the donut at a Length of 5 went over 60 to 90 px, beside a Pattern where they were an edge. The shapes of the hyperbolic plane have sharp pictures since Tue 22 Dec: fine-coat.js)
//
//   planOf({ mesh, view, lie, scale, size, whole })   -> { box, wide, high, parts, soft, was }, or null where the one picture is as sharp as the screen
//        mesh    of the closed shape;  view: from a place of its sheet to one of the picture, 0 to 1 either way;  lie: from there to the picture as it is painted, of its own sides: the four numbers of a repeat that is no square in it
//        scale   the screen's px to a unit of the mesh;  size: the picture's side, px;  whole: all of the picture is wanted, for it begins again beside itself (a donut's repeat), and not as much as the sheet reads
//        box     what is painted anew, [left, top, right, bottom] of the picture;  wide, high: how many px it has
//        parts   [{ at, k, turn, rect, to, reads }]: the place of the painted picture that a part has in its middle, how many times finer it is painted and turned by how much, as open-picture.js tells them;  rect: where it lies in the new
//                picture, [x, y, wide, high] px;  to: from a px of what is painted to one of that, as a canvas takes it;  reads: so many times it is laid there, across and down, for a px of that is the mean of all it covers
//        soft, was   how many of the screen's px lie over one of the picture's then, and before, over nine tenths of the shape
//   layPart(g, picture, part)   what is painted, on a canvas as large as the part
//   createFlatCoat({ stage, busy, subject, paint, tell }) -> {
//     off()          the one picture is worn again.  true: the sharp one was there
//     renew(byHand)  the print has been painted once more, and is as it was by all that one can say, as where an end is chosen under the scissors: what is worn stays, and is painted once more too, at the next rest. byHand: did somebody press or turn
//                    anything since the last one?  false: it is to go after all: none is worn, or a second press came before that was done, as from picture to picture under a slider
//     again()        see to it at the next rest
//     seen(shape)    the shape as it is read off the sharp picture;  the same one while there is none
//     drop(), state()
//   }
//     subject()      the shape as it stands, { key, … } as planOf takes it; null where none is to be read so;   paint(plan, k, last)   paints a part of the plan and lays it;   tell()   the stage is to be told anew

import { afterPicture } from './loop.js';
import { nowMs } from './browser.js';
import { mul } from './three-planes.js';
import { recordWith } from './body-figure.js';
import { SHARP } from './fine-pictures.js';

/** How long the page has stood still, ms, before the first part is painted (fine-coat.js, REST); and where it was the page itself that had the print painted once more: under the scissors it makes something ready once a second, and paints its small pane after each (page-copies.js). */
const REST = 230, ALONE = 1200;
/** No more parts than this, and no more px in all of the picture that they make: of a card that has the largest pictures, and of another. (The hyperbolic shapes have up to six pictures of 4 million, or eight of 1.3) */
const PARTS = 12, MOST = Object.freeze({ large: 8e6, small: 5e6 }), LARGE = 1600;
/** And no side longer than this: every card has room for it. */
const LONGEST = 8192;
/** A shape is read to so much of it as sharp as the plan says: a few triangles are drawn out without end, as beside a cone point. */
const BY = 0.9;
/** So much sharper it has to be to be worth it. */
const WORTH = 1.2;
/** So many triangles of the shape are asked, about. */
const ASKED = 2500;
/** So much of a painted part is laid down: its rim is there for what a px beside it covers. */
const FILLS = 0.97;
/** And so much is painted round what the sheet reads, of that. */
const ROUND = 0.004;
/** A shape that is shown so many times larger than the plan was made for has another. */
const NEARER = 1.6;

/** The number that so much of the whole lies under: list of [number, weight]. */
function under(list, share) {
  const l = list.sort((a, b) => a[0] - b[0]), all = share * l.reduce((sum, [, w]) => sum + w, 0);
  let had = 0;
  for (const [v, w] of l) if ((had += w) >= all) return v;
  return 0;
}
/** How many of the screen's px a side of the picture has on the shape, across and up and down, over so much of it (BY); and the box of what is read. */
function drawnOut({ mesh: { pos, uv, tri }, view, scale }) {
  const at = new Float64Array(uv.length), box = [Infinity, Infinity, -Infinity, -Infinity], across = [], down = [];
  for (let i = 0; i < uv.length; i += 2) for (let c = 0; c < 2; c++) { const v = (at[i + c] = view[3 * c] * uv[i] + view[3 * c + 1] * uv[i + 1] + view[3 * c + 2]); if (v < box[c]) box[c] = v; if (v > box[c + 2]) box[c + 2] = v; }
  for (let t = 0, step = 3 * Math.max(1, Math.round(tri.length / 3 / ASKED)); t < tri.length; t += step) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2], px = at[2 * b] - at[2 * a], py = at[2 * b + 1] - at[2 * a + 1], qx = at[2 * c] - at[2 * a], qy = at[2 * c + 1] - at[2 * a + 1], area = px * qy - py * qx;
    if (!(Math.abs(area) > 1e-13)) continue;
    let s = 0, u = 0, n = 0; const x = [0, 0, 0], y = [0, 0, 0];
    for (let d = 0; d < 3; d++) {
      x[d] = (pos[3 * b + d] - pos[3 * a + d]) * scale; y[d] = (pos[3 * c + d] - pos[3 * a + d]) * scale;
      const e = (x[d] * qy - y[d] * py) / area, f = (y[d] * px - x[d] * qx) / area; s += e * e; u += f * f;
    }
    for (let d = 0; d < 3; d++) { const e = (d + 1) % 3, f = (d + 2) % 3, v = x[e] * y[f] - x[f] * y[e]; n += v * v; }
    const on = Math.sqrt(n);
    across.push([Math.sqrt(s), on]); down.push([Math.sqrt(u), on]);
  }
  return { box, px: [under(across, BY), under(down, BY)] };
}

/** In how many parts, side by side and one below the other, a box is painted whose two sides are A and B in the painted picture: the fewest that are `need` times finer than that, or the most there may be. */
function partsFor(A, B, need) {
  const a = Math.hypot(...A), b = Math.hypot(...B), lean = Math.abs(A[0] * B[0] + A[1] * B[1]) / (a * b), up = Math.sqrt(1 - lean * lean);
  let best = null;
  for (let m = 1; m <= PARTS; m++) for (let n = 1; m * n <= PARTS; n++) {
    const k = FILLS / Math.max(a / m + (lean * b) / n, (up * b) / n), is = Math.min(k, need);
    if (!best || is > best.is * 1.02 || (is > best.is * 0.98 && m * n < best.m * best.n)) best = { m, n, k, is };
  }
  return best;
}

export function planOf({ mesh, view, lie, scale, size, whole = false }) {
  const { box: read, px } = drawnOut({ mesh, view, scale }), [pad, tall] = [read[2] - read[0], read[3] - read[1]].map((v) => ROUND * v), box = whole ? [0, 0, 1, 1] : [read[0] - pad, read[1] - tall, read[2] + pad, read[3] + tall], most = size >= LARGE ? MOST.large : MOST.small;
  const sides = [box[2] - box[0], box[3] - box[1]], had = [0, 1].map((c) => size * Math.hypot(lie[c], lie[2 + c])), was = Math.max(px[0] / had[0], px[1] / had[1]);
  if (!(was > WORTH * SHARP)) return null;
  // (as many px either way as the shape shows there; and where that is more than there may be, as much fewer both ways)
  const asks = [0, 1].map((c) => (px[c] * sides[c]) / SHARP), less = Math.min(1, Math.sqrt(most / (asks[0] * asks[1])), LONGEST / Math.max(...asks)), wants = asks.map((v) => v * less);
  const A = [lie[0] * sides[0], lie[2] * sides[0]], B = [lie[1] * sides[1], lie[3] * sides[1]], need = Math.max(wants[0] / Math.hypot(...A), wants[1] / Math.hypot(...B)) / size, { m, n, k } = partsFor(A, B, need);
  const turn = Math.atan2(A[1], A[0]), c = Math.cos(turn), s = Math.sin(turn), f = k * size, parts = [];
  // (and no more than are painted, `own`: the twelve parts of a donut of 5 have 1900 px round its long circle, where the shape shows 5000. Laid 5000 px high all the same, until Thu 31 Dec 2026, before it was live, they took 43 MB of the card for what
  // fits into 19, and the page's top line called the shape sharp by them. What the one way leaves the other may have)
  const own = [A, B].map((v) => f * Math.hypot(...v)), has = wants.map((v, c) => Math.min(v, own[c])), [wide, high] = has.map((v, c) => Math.max(16, Math.round(own[1 - c] < wants[1 - c] ? Math.min(asks[c], own[c], most / has[1 - c], LONGEST) : v)));
  // (from a px of the new picture to one of what is painted: along its rows, and down)
  const along = (d, by) => { const x = (d[0] * f) / by, y = (d[1] * f) / by; return [c * x + s * y, c * y - s * x]; }, X = along(A, wide), Y = along(B, high), det = X[0] * Y[1] - X[1] * Y[0], reads = [X, Y].map((v) => Math.ceil(Math.hypot(...v) / 2));
  for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) {
    const [x, x1] = [i, i + 1].map((v) => Math.round((v * wide) / m)), [y, y1] = [j, j + 1].map((v) => Math.round((v * high) / n)), mid = [box[0] + (sides[0] * (x + x1)) / 2 / wide - 0.5, box[1] + (sides[1] * (y + y1)) / 2 / high - 0.5];
    // (its middle lies in the middle of what is painted)
    const back = [Y[1] / det, -X[1] / det, -Y[0] / det, X[0] / det], half = size / 2;
    parts.push({ at: [0.5 + lie[0] * mid[0] + lie[1] * mid[1], 0.5 + lie[2] * mid[0] + lie[3] * mid[1]], k, turn, rect: [x, y, x1 - x, y1 - y], reads,
      to: [...back, (x1 - x) / 2 - back[0] * half - back[2] * half, (y1 - y) / 2 - back[1] * half - back[3] * half] });
  }
  return { box, wide, high, parts, was, soft: Math.max((px[0] * sides[0]) / wide, (px[1] * sides[1]) / high) };
}

export function layPart(g, picture, { rect: [, , wide, high], to, reads: [m, n] }) {
  if (g.canvas.width !== wide || g.canvas.height !== high) { g.canvas.width = wide; g.canvas.height = high; }
  let had = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) {
    // (a canvas reads four px for each of its own; where one covers more, it is laid once for every two of them, each time a little aside, and what is there then is the mean)
    g.globalAlpha = 1 / ++had;
    g.setTransform(to[0], to[1], to[2], to[3], to[4] + (i + 0.5) / m - 0.5, to[5] + (j + 0.5) / n - 0.5);
    g.drawImage(picture, 0, 0);
  }
  g.globalAlpha = 1;
}

export function createFlatCoat({ stage, busy, subject, paint, tell }) {
  // worn: the plan of the picture that is worn, null while it is the one as ever;  plan: of the one that is being painted, or that says there is none to be, with done, how many of its parts are laid. Each with the shape that it was
  // made for (key) and how large that was shown (scale);  read: the shape as it is read off the one that is worn;  worn.old: the print has been painted anew since, 'by hand' or 'alone'
  let worn = null, plan = null, done = 0, timer = 0, since = 0, still = REST, read = null;
  function wait(ms) {
    if (timer) return;
    timer = setTimeout(() => { timer = 0; begin(); }, ms);
    timer.unref?.();
  }
  function again(ms = REST) { since = nowMs(); still = ms; wait(ms); }
  function off() { const was = !!worn; worn = plan = null; return was; }
  function renew(byHand) {
    if (!worn || (byHand && worn.old === 'by hand')) return false;
    worn.old = byHand ? 'by hand' : worn.old ?? 'alone'; plan = null;
    again(byHand ? REST : ALONE);
    return true;
  }
  function begin() {
    const left = still - (nowMs() - since);
    if (left > 8) { wait(left); return; }
    if (!subject()) return;
    if (busy()) { wait(120); return; }
    afterPicture('flat coat', turn);
  }
  /** One turn of the page's spare time: the plan, and then a part in each. true: there is more to do. */
  function turn() {
    const it = subject(), has = plan ?? worn;
    if (!it) { plan = null; return false; }
    if (busy() || nowMs() - since < still - 8) { plan = null; wait(120); return false; }
    if (has?.old || has?.key !== it.key || !(it.scale < NEARER * has.scale)) {
      const next = planOf(has?.old ? { ...it, scale: Math.max(it.scale, has.scale) } : it);
      done = 0;
      // (brought nearer still, one that has all the px there may be is no other)
      plan = { ...(next && !(worn?.key === it.key && !worn.old && worn.wide === next.wide && worn.high === next.high && worn.parts.length === next.parts.length) && next), key: it.key, scale: it.scale };
      stage.whenLarger?.(NEARER * stage.figurePx(), again);
      return !!plan.parts;
    }
    if (!plan?.parts) return false;
    const last = done === plan.parts.length - 1;
    if (!paint(plan, done, last)) { plan = null; return false; }
    done++;
    if (last) { worn = plan; plan = read = null; tell(); }
    return !last;
  }
  /** From a place of the one picture to one of the sharp one. */
  const into = ([x, y, x1, y1]) => [1 / (x1 - x), 0, -x / (x1 - x), 0, 1 / (y1 - y), -y / (y1 - y), 0, 0, 1];
  return {
    off, renew, again: () => again(),
    seen(shape) {
      if (!worn || !shape || shape.opens) return shape;
      if (read?.of !== shape) read = { of: shape, as: recordWith(shape, { view: mul(into(worn.box), shape.view) }) };
      return read.as;
    },
    drop() { clearTimeout(timer); timer = 0; worn = plan = null; },
    /** For the checks: is it worn, how many parts there are and are laid, how many px it has, and how many of the screen's lie over one of them, with it and with the one picture. */
    state() { const { parts, wide, high, soft = null, was = null } = worn ?? plan ?? {}; return { on: !!worn, parts: parts?.length ?? 0, laid: done, size: parts ? [wide, high] : null, soft, was }; },
  };
}
