// opens.mjs — Unfold gone through on one surface, from its closed figure to its pattern, for the sections that ask the same of many.
//
// Since Thu 24 Dec 2026 it is the page's own figure that opens, on the page's own stage and under its own camera (src/open-unfold.js).
// Until then a second drawing, a sheet of paper, came up over the figure in a frame of its own, and the sections asked of that frame's
// numbers whether it jumped, whether the camera held it, and whether the sheet lay on the figure as it came up. What they asked through
// those numbers is asked here of the picture, as it is seen:
//
//   press    the closed figure, and the first moment of the way: one picture (it was: the sheet stands on the figure, point for point,
//            in the figure's own frame; and the page's marks are on the sheet's)
//   seams    a hair before and a hair after each place where one part of the way gives way to the next: one picture (it was: the frame
//            does not jump)
//   back     back at the first moment from the far end, at a stroke: the figure is drawn sharp at once (it was: with no smear across the way)
//   eye      over the pattern's half the picture draws back, or comes nearer, never the one and then the other, and by little at a step
//   held     the stage's camera stands where it stood before the press, at every place of the way
//   marks    the page's own marks, which go with the points of the open tile: in the box and above the strip there, gone at the pattern
import { baseFor, rest, waitFrames } from '../harness.mjs';
import { gvCorner } from './gv-corner.mjs';

/** What lies over the picture and is no part of it: the keys, the strip, the words, and the card of the title in a wide window's corner. */
const KEYS = '#stage3 > :not(canvas, .labels, .unfview), #unfview > :not(canvas, .labels), .win-bar, .app > .top, .app::after, .fps-row, #ctrl-bar, #shader-progress { opacity: 0 !important; transition: none !important; }';

/** As Unfold begins and ends the stage lays its last picture over the next ones, less of it in each, for a third of a second (src/last-picture.js). A jump would not be seen under it: it is let go at once. */
async function bare(P) { await P.evaluate(() => window.orbiflow.stage.dropLast?.()); await waitFrames(P, 2); }

/** The Surface's box as it stands on the screen, whatever is drawn there and without what lies over it, the last picture too: a PNG (base64). */
export async function boxOf(P, o = {}) { await bare(P); return (await P.locator('#stage3').screenshot({ style: KEYS, ...o })).toString('base64'); }

/** The Surface's picture above the strip, without the keys and the last picture, 240 px wide, kept in the page under a name; marks: with those of its points. (A canvas of WebGL cannot be read once it has been shown) */
export async function take(P, name, marks = true) {
  const shot = await boxOf(P, marks ? {} : { style: `${KEYS} .labels { visibility: hidden !important; }` });
  await P.evaluate(async ([name, b64]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const box = document.getElementById('stage3').getBoundingClientRect(), nav = document.getElementById('unf-nav').getBoundingClientRect();
    const foot = nav.height ? (nav.top - box.top) / box.height : (window.__takes?.foot ?? 1);
    const w = 240, h = Math.round((240 * img.height) / img.width), o = document.createElement('canvas'); o.width = w; o.height = h;
    const g = o.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
    const t = (window.__takes ??= { all: {} }); t.foot = foot;
    const d = g.getImageData(0, 0, w, h).data;
    t.all[name] = { w, h, d };
    // (a pattern of the plane fills the box, corners and all: what the ground is, the closed figure's picture says)
    if (name === 'closed') t.ground = [d[0], d[1], d[2]];
  }, [name, shot]);
}

/**
 * How far apart two of them are above the strip: `mean`, over their places, of 255; `off`, how many in a thousand places differ by more than 24, which the eye sees.
 * grounds: a place that has its own picture's ground (the colour of its corner) in both is the same in both, whatever the two grounds are.
 */
export const apart = (P, a, b, grounds = false) => P.evaluate(([a, b, grounds]) => {
  const { all, foot } = window.__takes, A = all[a], B = all[b], n = A.w * Math.floor(A.h * foot), bare = (T, i) => Math.max(Math.abs(T.d[i] - T.d[0]), Math.abs(T.d[i + 1] - T.d[1]), Math.abs(T.d[i + 2] - T.d[2])) <= 1;
  let sum = 0, off = 0;
  for (let i = 0; i < 4 * n; i += 4) { if (grounds && bare(A, i) && bare(B, i)) continue; const d = Math.max(Math.abs(A.d[i] - B.d[i]), Math.abs(A.d[i + 1] - B.d[i + 1]), Math.abs(A.d[i + 2] - B.d[i + 2])); sum += d; if (d > 24) off++; }
  return { mean: sum / n, off: (1000 * off) / n };
}, [a, b, grounds]);

/**
 * What is in one of them. The ground is whatever the box's own corner is (in the picture of the closed figure, where one was taken), by day or by night, and the surface is what differs from it:
 *   share    of the box above the strip that is the surface;   teal, sand: of the surface, its outside and its inside (as Plain has them)
 *   w, h     how wide and how tall it is, in its 240 px, and cx, cy its middle
 *   across   how wide it is in each row from its top down;   runs: which way it is longest, by its weight, in radians from the right, up
 *   holes    the patches of ground that it shuts in, which no way leads out of to the picture's edge
 *   fields   of the box's 8 × 8 fields above the strip, how many have some of the surface: for a print whose ground is as pale as the page
 */
export const seenIn = (P, name) => P.evaluate((name) => {
  const { all, foot, ground } = window.__takes, { w: W, h, d } = all[name], [r0, g0, b0] = ground ?? d, H = Math.floor(h * foot) - 1, on = new Uint8Array(W * H);
  let n = 0, teal = 0, sand = 0, x0 = W, x1 = -1, y0 = H, y1 = -1;
  const sum = [0, 0, 0, 0, 0];
  for (let q = 0; q < W * H; q++) {
    const i = 4 * q, [r, g, b] = [d[i], d[i + 1], d[i + 2]];
    if (Math.max(Math.abs(r - r0), Math.abs(g - g0), Math.abs(b - b0)) <= 34) continue;
    const x = q % W, y = (q - x) / W;
    on[q] = 1; n++; sum[0] += x; sum[1] += y; sum[2] += x * x; sum[3] += y * y; sum[4] += x * y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    if (g > r + 14 && b > r + 6) teal++; else if (r > b + 14) sand++;
  }
  const has = new Set(); for (let q = 0; q < W * H; q++) if (on[q]) has.add(8 * Math.min(7, Math.floor((8 * (q - (q % W))) / W / H)) + Math.min(7, Math.floor((8 * (q % W)) / W)));
  const across = [];
  for (let y = y0; y <= y1; y++) { let l = W, r = -1; for (let x = x0; x <= x1; x++) if (on[y * W + x]) { l = Math.min(l, x); r = x; } across.push(r - l + 1); }
  const reached = new Uint8Array(W * H), left = [], push = (x, y, k) => { const q = y * W + x; if (x < 0 || y < 0 || x >= W || y >= H || on[q] || reached[q]) return; reached[q] = k; left.push(q); };
  const flood = (k) => { let area = 0; while (left.length) { const q = left.pop(), x = q % W, y = (q - x) / W; area++; push(x + 1, y, k); push(x - 1, y, k); push(x, y + 1, k); push(x, y - 1, k); } return area; };
  for (let x = 0; x < W; x++) { push(x, 0, 1); push(x, H - 1, 1); }
  for (let y = 0; y < H; y++) { push(0, y, 1); push(W - 1, y, 1); }
  flood(1);
  const areas = [];
  for (let q = 0; q < W * H; q++) if (!on[q] && !reached[q]) { push(q % W, (q - (q % W)) / W, 2); const area = flood(2); if (area >= 10) areas.push(area); }
  return { share: n / (W * H), teal: n ? teal / n : 0, sand: n ? sand / n : 0, w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, runs: Math.atan2(-2 * (sum[4] - (sum[0] * sum[1]) / n), sum[2] - (sum[0] * sum[0]) / n - sum[3] + (sum[1] * sum[1]) / n) / 2, across, fields: has.size, holes: areas.length, areas };
}, name);

/** What is seen, in full, at places of the flat picture (unfold.probe: in a disc, whose radius is 1): the red, green and blue at each, or null where a place is not on the picture; and `ground`, that of the box's own corner. */
export async function shownAt(P, places) {
  const shot = await boxOf(P);
  return P.evaluate(async ([places, b64]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const o = document.createElement('canvas'); o.width = img.width; o.height = img.height;
    const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const { data: d } = g.getImageData(0, 0, o.width, o.height), k = o.width / document.getElementById('stage3').getBoundingClientRect().width;
    const at = (x, y) => (x >= 0 && y >= 0 && x < o.width && y < o.height ? [0, 1, 2].map((c) => d[4 * (y * o.width + x) + c]) : null);
    return { ground: at(6, 6), seen: places.map((p) => { const s = p && window.orbiflow.unfold.probe(p).screen; return s ? at(Math.round(s[0] * k), Math.round(s[1] * k)) : null; }) };
  }, [places, shot]);
}

/** At how many places of the flat picture (as above) the stage has drawn nothing, and the ground is seen: by its own canvas, which is clear there, read in the task that draws it. `seen`: how many of them are on the picture */
export const clearAt = (P, places) => P.evaluate((places) => {
  window.orbiflow.stage.dropLast?.(); window.orbiflow.stage.render(performance.now());
  const c = document.getElementById('c3'), o = document.createElement('canvas'), k = c.width / c.getBoundingClientRect().width; o.width = c.width; o.height = c.height;
  const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0);
  const { data: d } = g.getImageData(0, 0, o.width, o.height), seen = places.map((p) => window.orbiflow.unfold.probe(p).screen).filter(Boolean).map(([x, y]) => [Math.round(x * k), Math.round(y * k)]).filter(([x, y]) => x >= 0 && y >= 0 && x < o.width && y < o.height);
  return { seen: seen.length, clear: seen.filter(([x, y]) => d[4 * (y * o.width + x) + 3] < 128).length };
}, places);

/**
 * How much of what the stage draws at a place of the way is clear, where it is to be solid: of a thousand places that have ink on every side of them, `by` px of its canvas away, those that let the ground
 * through by a fiftieth or more. By its own canvas, read in the task that draws it. all: how many places were looked at
 */
export const clearOf = (P, j, by = 4) => P.evaluate(([j, by]) => {
  window.orbiflow.unfold.to(j); window.orbiflow.stage.dropLast?.(); window.orbiflow.stage.render(performance.now());
  const c = document.getElementById('c3'), w = c.width, h = c.height, o = document.createElement('canvas'); o.width = w; o.height = h;
  const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0);
  const { data: d } = g.getImageData(0, 0, w, h), at = (x, y) => d[4 * (y * w + x) + 3];
  let all = 0, clear = 0;
  for (let y = by; y < h - by; y += 2) for (let x = by; x < w - by; x += 2) {
    if ([[-by, 0], [by, 0], [0, -by], [0, by], [-by, -by], [by, by], [-by, by], [by, -by]].some(([a, b]) => at(x + a, y + b) < 128)) continue;
    all++; if (at(x, y) < 250) clear++;
  }
  return { all, clear: (1000 * clear) / Math.max(1, all) };
}, [j, by]);

/** How much of the Surface's picture is red as a mirror is, and as the line is where a sheet passes through itself, in css px². (No side that is cut has a colour near it, nor has Plain) */
export async function redOf(P) {
  const shot = await boxOf(P);
  return P.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const o = document.createElement('canvas'); o.width = img.width; o.height = img.height;
    const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const { data: d } = g.getImageData(0, 0, o.width, o.height), k = o.width / document.getElementById('stage3').getBoundingClientRect().width;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 140 && d[i] - d[i + 1] > 70 && d[i] - d[i + 2] > 70) n++;
    return n / (k * k);
  }, shot);
}

/** The note under the question mark as it reads: its paragraphs. */
export const noteOf = (P) => P.evaluate(() => {
  // (innerText is told only of what is shown, and the note is shut)
  const pop = document.getElementById('unf-pop'), was = pop.hidden;
  pop.hidden = false;
  const said = [...pop.querySelectorAll('p')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.innerText.trim().replace(/\s+/g, ' '));
  pop.hidden = was;
  return said;
});

/** Unfold, up and drawn, by the address or by a press. -> is it? */
export const isUp = (P, timeout = 40000) => P.waitForFunction(() => { const s = window.orbiflow?.unfold?.state?.(); return !!s && s.open && s.drawn && !s.holding; }, null, { timeout }).then(() => true, () => false);

/** The page at an address, loaded anew: from an empty one. (An address that differs after its # alone is read by the page that is there. That was loaded again while it was at it, had written an address of its own by then,
 *  and o came up in the Jets where Plain had been asked for, once in some times on a busy machine) */
export async function load(P, hash) {
  await P.goto('about:blank'); await P.goto(baseFor() + '#' + hash);
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 40000 }).catch(() => null);
}

/** Unfold shut, and gone. (Part of the way open it goes from over the figure in a moment: src/unfoldview.js) */
export async function shut(P) {
  await P.evaluate(() => window.orbiflow.unfold.close());
  await P.waitForFunction(() => !window.orbiflow.unfold.state().closing, null, { timeout: 10000 });
  await rest(P); await waitFrames(P, 3);
}

export const to = async (P, j, n = 3) => { await P.evaluate((j) => window.orbiflow.unfold.to(j), j); await waitFrames(P, n); };

/**
 * One surface gone through. hash: its address, the Surface in front, without Unfold; it is loaded at the pattern's end (unf=1), as a link
 * brings it, shut there, and opened from its figure. extra: more places of the way to be looked at, { name: place, or a function of the
 * tile's place }. -> null where the view did not open, else what stands at the head of this file, and
 *   byLink, shut, at0, early, tile, mid, end   state() there: as the link brought it, shut, and at 0, .3, the tile, halfway through the copies, 1;
 *                                              with `marks`: how many of the page's marks are seen, and how far any is out of the box (`side`) or into the strip (`low`), px
 *   seen          what is in the pictures (seenIn): closed, tile, mid, end, and those asked for
 *   corner, note, ticks, geo, fold, far, runsOn, own
 */
export async function goThrough(P, hash, { extra = {}, early = 0.3 } = {}) {
  await load(P, hash + '&unf=1');
  if (!(await isUp(P))) return null;
  await rest(P);
  const look = () => P.evaluate(() => {
    const u = window.orbiflow.unfold.state(), box = document.getElementById('stage3').getBoundingClientRect(), nav = document.getElementById('unf-nav').getBoundingClientRect();
    const seen = [...document.querySelectorAll('#labels3 > .fig-label')].filter((el) => { const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.02; }).map((el) => (el.querySelector('.fig-mark') || el).getBoundingClientRect()).filter((r) => r.width > 0);
    const mid = seen.map((r) => [r.left + r.width / 2, r.top + r.height / 2]);
    const c = window.orbiflow.stage.camera();
    return { ...u, marks: { n: mid.length, low: Math.max(0, ...mid.map(([, y]) => y - (nav.height ? nav.top : box.bottom))), side: Math.max(0, ...mid.map(([x, y]) => Math.max(box.left - x, x - box.right, box.top - y))) }, camera: c };
  });
  const r = { seams: [], seen: {}, byLink: await look(), corner: await gvCorner(P), note: await noteOf(P) };
  Object.assign(r, await P.evaluate(() => { const v = document.getElementById('unfview').dataset, u = window.orbiflow.unfold.state(); return { ticks: u.ticks.filter((t) => t.main).map((t) => t.label).join(' | '), geo: v.geo, fold: v.fold, far: v.far, runsOn: v.open, a: u.a, out: u.out, own: u.own }; }));
  await take(P, 'link');
  await shut(P);
  r.shut = await look();
  await take(P, 'closed');
  // (at the figure; its picture is to be the same, and the camera is to stay where it is)
  await P.evaluate(() => window.orbiflow.unfold.open(0));
  if (!(await isUp(P))) return null;
  await waitFrames(P, 3);
  r.at0 = await look();
  await take(P, 'press'); r.press = await apart(P, 'closed', 'press');
  // (a play goes over two hairs in a two hundredth of a frame)
  const hair = 1e-5, a = r.a, places = [['press', 0], ['tile', a], ['the copies all out', a + (1 - a) * r.out], ['pattern', 1]];
  for (const [name, x] of places) {
    await to(P, Math.max(0, x - hair)); await take(P, 'before'); await to(P, Math.min(1, x + hair)); await take(P, 'after');
    r.seams.push({ name, ...(await apart(P, 'before', 'after')) });
  }
  r.eye = await eyeOver(P, a);
  for (const [name, x] of [['early', early], ['tile', a], ['mid', a + 0.5 * (1 - a)], ['end', 1], ...Object.entries(extra)]) {
    await to(P, typeof x === 'function' ? x(r) : x);
    // (the stage's last picture goes from over the Pattern in .34 s, where that has the marks of the group: torus-print.js, edgesOver)
    if (name === 'end') await P.waitForTimeout(500);
    r[name] = await look();
    await take(P, name); r.seen[name] = await seenIn(P, name);
  }
  r.seen.closed = await seenIn(P, 'closed');
  r.link = await apart(P, 'link', 'end');
  // (from the far end back to the figure at a stroke)
  await to(P, 0); await take(P, 'back'); r.back = await apart(P, 'closed', 'back');
  const still = (c) => Math.max(Math.hypot(...c.target.map((v, i) => v - r.shut.camera.target[i])) / c.radius, Math.abs(Math.log(c.radius / r.shut.camera.radius)), Math.abs(Math.log(c.zoom / r.shut.camera.zoom)), ...c.q.map((v, i) => Math.abs(v - r.shut.camera.q[i])));
  r.held = Math.max(...['at0', 'early', 'tile', 'mid', 'end'].map((k) => still(r[k].camera)));
  return r;
}

/**
 * How large the flat picture is drawn (unfold.probe) at a hundred steps of the pattern's half, from the tile alone:
 *   both   the share by which it goes the one way and then the other again: nothing, for an eye that only draws back, or only comes nearer
 *   step   the most that it changes at a step;   slide: the most that its middle moves at one, of the box's smaller side
 */
export const eyeOver = (P, a, steps = 100) => P.evaluate(([a, steps]) => {
  const U = window.orbiflow.unfold, S = window.orbiflow.stage, box = document.getElementById('stage3').getBoundingClientRect(), least = Math.min(box.width, box.height);
  let up = 0, down = 0, step = 0, slide = 0, was = null, seen = 0;
  for (let i = 0; i <= steps; i++) {
    U.to(a + ((1 - a) * i) / steps); S.render(performance.now());
    const p = U.probe([0, 0]).screen, q = U.probe([1, 0]).screen;
    if (!p || !q) continue;
    const now = { l: Math.log(Math.hypot(q[0] - p[0], q[1] - p[1])), x: p[0], y: p[1] };
    if (was) { const d = now.l - was.l; if (d > 0) up += d; else down -= d; step = Math.max(step, Math.abs(d)); slide = Math.max(slide, Math.hypot(now.x - was.x, now.y - was.y) / least); }
    was = now; seen++;
  }
  return { both: Math.min(up, down), step, slide, seen };
}, [a, steps]);

/** The most that a picture may be from another that is to be the same: what the edges' pixels make of a hair of the way. */
export const SAME = { mean: 0.5, off: 4 };
export const isSame = (d) => d.mean < SAME.mean && d.off < SAME.off;
/** And where the copies are all out: from there on the disc is whole, and what they left of its rim is filled at that one place, which is a narrow ring (his note of Tue 15 Dec 2026, 14:18: "at the very end I just
 *  fill it in ... it's fine to snap and fill in the missing pieces"). */
const FILLED = { mean: 1, off: 10 };
const told = (d) => `${d.mean.toFixed(2)} of 255, ${d.off.toFixed(1)} in a thousand places`;

/** What a surface's way has to be for all of them, in complaints by the kind: { bad, jumps, loose, out }, each a list of words. sig: its name in them. */
export function faultsOf(sig, r) {
  const f = { bad: [], jumps: [], loose: [], out: [] }, { byLink: l, at0, early, tile, mid, end } = r;
  if (!r.own) f.bad.push(`${sig}: a sheet of paper opens, and not the page's own figure`);
  if (!(l.stop === 'pattern' && l.shown === l.copies && l.copies > 0 && l.nonFinite === 0 && l.stats?.triangles > 0)) f.bad.push(`${sig}: by its link at ${l.stop}, ${l.shown} of ${l.copies} copies, ${l.nonFinite} bad points`);
  if (!(at0.j === 0 && at0.stop === 'surface' && at0.nonFinite === 0)) f.bad.push(`${sig}: on its figure at ${at0.stop} (${at0.j}), ${at0.nonFinite} bad points`);
  if (!(early.t > 0 && early.t < 1 && early.nonFinite === 0)) f.bad.push(`${sig}: at ${early.j} t is ${early.t}, ${early.nonFinite} bad points`);
  if (!(tile.stop === 'tile' && tile.t === 0 && tile.shown <= 1 && tile.nonFinite === 0)) f.bad.push(`${sig}: at the tile ${tile.stop}, t ${tile.t}, ${tile.shown} shown, ${tile.nonFinite} bad points`);
  // (of a surface that has few of them, all may be on their way by then)
  if (!(mid.shown >= 1 && (mid.shown < end.copies || end.copies <= 40) && mid.nonFinite === 0)) f.bad.push(`${sig}: halfway through its copies ${mid.shown} of ${end.copies}`);
  if (!(end.stop === 'pattern' && end.shown === end.copies && end.copies === l.copies && end.nonFinite === 0 && isSame(r.link))) f.bad.push(`${sig}: at its end ${end.stop}, ${end.shown} of ${end.copies} copies; ${told(r.link)} from what its link brings`);
  if (!isSame(r.press)) f.jumps.push(`${sig} at the press: ${told(r.press)}`);
  for (const s of r.seams) if (!isSame(s) && !(s.name === 'the copies all out' && s.mean < FILLED.mean && s.off < FILLED.off)) f.jumps.push(`${sig} at the seam "${s.name}": ${told(s)}`);
  if (!isSame(r.back)) f.jumps.push(`${sig} back at the figure at a stroke: ${told(r.back)}`);
  const e = r.eye;
  if (!(e.seen === 101 && e.both < 1e-6 && e.step < 0.12 && e.slide < 0.12)) f.jumps.push(`${sig}'s eye: ${(100 * e.both).toExponential(1)} % the one way and back, ${(100 * e.step).toFixed(1)} % at a step, its middle ${(100 * e.slide).toFixed(1)} % of the box (${e.seen} steps seen)`);
  if (!(r.held < 1e-9)) f.loose.push(`${sig} ${r.held.toExponential(1)}`);
  if (tile.marks.low > 2 || tile.marks.side > 0) f.out.push(`${sig} at the tile: a mark ${tile.marks.low.toFixed(0)} px into the strip, ${tile.marks.side.toFixed(0)} px out of the box`);
  if (end.marks.n) f.out.push(`${sig} at the pattern: ${end.marks.n} of the figure's marks are left`);
  return f;
}
/** The worst of the seams, for a check's own words. */
export const worstOf = (r) => Math.max(r.press.mean, r.back.mean, ...r.seams.map((s) => s.mean));

/**
 * Many surfaces gone through, one after the other. cases: [{ sig, hash (its address; without one, under Plain), extra, early }]; own(c, r, f): what a section asks of each besides, put into f, the
 * lists of complaints -> { bad, jumps, loose, out, kinds, lit, notes, said, worst }: the complaints about all of them, each surface with how many copies it has at its end, and the worst seam
 */
export async function goThroughAll(P, cases, own = () => {}) {
  const f = { bad: [], jumps: [], loose: [], out: [], kinds: [], lit: [], notes: [], said: [], worst: 0 };
  for (const c of cases) {
    const r = await goThrough(P, c.hash ?? `k=${encodeURIComponent(c.sig)}&tab=surface&coat=plane`, c);
    if (!r) { f.bad.push(`${c.sig}: the view did not open`); continue; }
    for (const [kind, words] of Object.entries(faultsOf(c.sig, r))) f[kind].push(...words);
    await own(c, r, f);
    f.worst = Math.max(f.worst, worstOf(r)); f.said.push(`${c.sig} ${r.end.copies}`);
  }
  return f;
}
