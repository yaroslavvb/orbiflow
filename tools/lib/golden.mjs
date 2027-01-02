// golden.mjs — golden frames: what tools/golden-frames.mjs works out apart from the browser, and what it puts into the page.
//
// A refactor of the frame path is proven by its frames: the same before and after, or the list of the cells it meant to
// change (docs/reports/skips-ghosts-refactors, r1). A cell is one view under one motion: a surface in a chart in a print,
// played on the stepped clock of tools/lib/frames.mjs. For every frame the record keeps
//   the light   each pane's picture on a grid of 48 by 32 cells, the mean colour of a cell in CIELAB, to a hundredth
//   the pixels  one number made of every pixel of the pane: two frames with the same number are the same picture
//   the facts   what the page says of the frame, cheaply: which painter drew, whether a shutter ran, the quality
//
// Three parts: the arithmetic (makeEye, the same text in Node and in the page), the cells and their motions as plain
// data, and the compare. Then the three scripts that go into the page. No browser is needed to import this file.
import zlib from 'node:zlib';

/** The grid of a pane, the hundredths a value is kept in, and the tolerance of a compare when none is given. */
export const GRID = Object.freeze({ w: 48, h: 32 });
export const Q = 100;
/**
 * How far the mean colour of a grid cell may move before a frame counts as another picture, in CIELAB (where 2 is just
 * seen side by side, for whole patches). 0: any change that reaches a hundredth. Two records of one build differ by
 * nothing at all (see the tool's head), so nothing has to be forgiven; a refactor that reorders a sum may ask for more.
 */
export const DEFAULT_TOL = 0;
export const RECORD_VERSION = 1;

// ---------------------------------------------------------------------------------------------- the arithmetic

/**
 * The eye: from a picture's bytes to the light of its grid, and to one number for all its pixels. Self-contained, so
 * that its own text runs in the page (`(${makeEye})()`) and the unit tests run the same lines in Node.
 */
export function makeEye() {
  const LIN = new Float64Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  /** Linear light (0 to 1 each) to CIELAB under D65: white is [100, 0, 0]. The numbers are those of frames.mjs, `apart`. */
  const lab = (r, g, b) => {
    const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
  };
  /** Where the cells of a side begin: cell i of n has the pixels from edges[i] up to edges[i + 1]. Every pixel is in one cell. */
  const edges = (px, n) => { const e = new Int32Array(n + 1); for (let i = 0; i <= n; i++) e[i] = Math.floor((i * px) / n); return e; };
  /**
   * The light of a picture w by h (RGBA bytes, sRGB, rows from the top) on a grid gw by gh: for every cell the mean of
   * its pixels in linear light, as CIELAB times q, rounded: an Int16Array of 3 * gw * gh, [L, a, b] a cell, rows first.
   * A cell with no pixel in it (a picture narrower than its grid) is black.
   */
  const grid = (rgba, w, h, gw, gh, q) => {
    const ex = edges(w, gw), ey = edges(h, gh), col = new Int32Array(w), sum = new Float64Array(3 * gw * gh), out = new Int16Array(3 * gw * gh);
    for (let i = 0; i < gw; i++) for (let x = ex[i]; x < ex[i + 1]; x++) col[x] = 3 * i;
    for (let j = 0; j < gh; j++) {
      const row = 3 * j * gw;
      for (let y = ey[j]; y < ey[j + 1]; y++) {
        for (let x = 0, p = 4 * y * w; x < w; x++, p += 4) { const g = row + col[x]; sum[g] += LIN[rgba[p]]; sum[g + 1] += LIN[rgba[p + 1]]; sum[g + 2] += LIN[rgba[p + 2]]; }
      }
    }
    for (let j = 0, g = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++, g += 3) {
        const n = (ex[i + 1] - ex[i]) * (ey[j + 1] - ey[j]);
        if (!n) continue;
        const v = lab(sum[g] / n, sum[g + 1] / n, sum[g + 2] / n);
        out[g] = Math.round(v[0] * q); out[g + 1] = Math.round(v[1] * q); out[g + 2] = Math.round(v[2] * q);
      }
    }
    return out;
  };
  /**
   * One number for every byte of a picture (MurmurHash3, 32 bits, over words of four bytes; a tail shorter than a word
   * is left out, and a picture's bytes come in fours), as eight hexadecimal digits.
   */
  const hash = (bytes) => {
    const n = bytes.byteLength >> 2, u = new Uint32Array(bytes.buffer, bytes.byteOffset, n);
    let h = 0;
    for (let i = 0; i < n; i++) {
      let k = Math.imul(u[i], 0xcc9e2d51); k = (k << 15) | (k >>> 17); k = Math.imul(k, 0x1b873593);
      h ^= k; h = (h << 13) | (h >>> 19); h = (Math.imul(h, 5) + 0xe6546b64) | 0;
    }
    h ^= n << 2; h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0).toString(16).padStart(8, '0');
  };
  return { LIN, lab, edges, grid, hash };
}

/** How far two grids are apart: the largest distance of a cell's colours in CIELAB, where it is, and how many cells are more than `tol` apart. */
export function gridsApart(a, b, { q = Q, tol = 0 } = {}) {
  if (a.length !== b.length) return { max: Infinity, at: -1, over: a.length / 3 };
  let most = 0, at = -1, over = 0;
  const lim = tol * q;
  for (let g = 0; g < a.length; g += 3) {
    const dl = a[g] - b[g], da = a[g + 1] - b[g + 1], db = a[g + 2] - b[g + 2];
    if (!dl && !da && !db) continue;
    const d = Math.hypot(dl, da, db);
    if (d > lim) over++;
    if (d > most) { most = d; at = g / 3; }
  }
  return { max: most / q, at, over };
}

/** Grids to text and back: sixteen bits a number, the low byte first, deflated, in base64. */
export function packLight(grids) {
  let n = 0;
  for (const g of grids) n += g.length;
  const all = new Int16Array(n);
  let o = 0;
  for (const g of grids) { all.set(g, o); o += g.length; }
  return zlib.deflateSync(Buffer.from(all.buffer, all.byteOffset, all.byteLength), { level: 6 }).toString('base64');
}
export function unpackLight(text) {
  const raw = zlib.inflateSync(Buffer.from(String(text || ''), 'base64'));
  return new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
}
/** A grid as the page hands it over (base64 of its bytes). */
export const gridOfText = (text) => { const raw = Buffer.from(text, 'base64'); return new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)); };

// ---------------------------------------------------------------------------------------------- the cells

/**
 * The surfaces a sample is made on, one of each kind. This list is the tool's own: the page has no "one of each kind".
 * What each offers (its prints, its charts, whether a cut of it has sliders) is asked of the page (G.plan, below).
 */
export const SURFACES = Object.freeze([
  { role: 'hyperbolic', sig: '3333' },
  { role: 'wallpaper', sig: '632' },
  { role: 'sphere', sig: '*532' },
  { role: 'frieze', sig: '22i' },
  { role: 'rosette', sig: '5.' },
  { role: 'cusp', sig: '23i' },
]);

/** How long a page is left to itself before a motion begins, in frames of 1/60 s. */
export const SETTLE = 120;

const still = (ph, n, rec = true) => Array.from({ length: n }, () => ({ ph, rec }));
const stroke = (from, to, n) => [
  { ph: 'drag', rec: true, a: ['down', from[0], from[1]] },
  ...Array.from({ length: n }, (_, i) => ({ ph: 'drag', rec: true, a: ['move', +(from[0] + ((to[0] - from[0]) * (i + 1)) / n).toFixed(5), +(from[1] + ((to[1] - from[1]) * (i + 1)) / n).toFixed(5)] })),
  { ph: 'drag', rec: true, a: ['up', to[0], to[1]] },
];
const pinches = (ph, n, by) => Array.from({ length: n }, () => ({ ph, rec: true, a: ['pinch', by] }));
const playOf = (rate) => () => [...still('settle', SETTLE, false), ...still('rest', 4), { ph: 'play', rec: true, a: ['play', rate] }, ...still('play', 59)];

/**
 * The motions, each as the frames it is made of. A frame is { ph: its part's name, rec: whether it is kept, a: what
 * the hand does before it }. A hand's places are shares of the pane, so a stroke is the same stroke on every screen.
 *   rest      the first 20 frames after the load, kept; the page left alone; 20 frames at rest, kept
 *   drag      a straight drag over half the pane in 40 frames, let go, 30 frames of coast
 *   dragfast  across three quarters of the pane in 16 frames, let go, 44 frames of coast
 *   play      Play at four times the page's pace for 60 frames (play1: at the page's own; play16: at sixteen times)
 *   zoom      a pinch in by 3 % a frame for 36 frames, to 2.9, and out again: through a change of painter where a
 *             view has one (zoom8: in to 8 in 70 frames, and 20 frames at rest there)
 *   slider    a cut is made round the surface's first two features (the page then has a card with a Length and a
 *             Twist); once that has come to rest, the first slider is moved by one of its steps a frame for six
 *             frames, held, let go, and left to rest
 */
export const MOTIONS = Object.freeze({
  rest: () => [...still('load', 20), ...still('settle', SETTLE - 20, false), ...still('rest', 20)],
  drag: () => [...still('settle', SETTLE, false), ...still('rest', 4), ...stroke([0.25, 0.5], [0.75, 0.56], 40), ...still('coast', 30)],
  dragfast: () => [...still('settle', SETTLE, false), ...still('rest', 4), ...stroke([0.12, 0.42], [0.88, 0.6], 16), ...still('coast', 44)],
  play: playOf(4),
  play1: playOf(1),
  play16: playOf(16),
  zoom: () => [...still('settle', SETTLE, false), ...still('rest', 4), ...pinches('zoom-in', 36, 0.03), ...pinches('zoom-out', 36, -0.03), ...still('rest', 14)],
  zoom8: () => [...still('settle', SETTLE, false), ...still('rest', 4), ...pinches('zoom-in', 70, +(Math.log(8) / 70).toFixed(6)), ...still('rest', 20)],
  slider: () => [{ ph: 'settle', rec: false, a: ['cut'] }, ...still('settle', SETTLE - 1, false), ...still('rest', 6), ...Array.from({ length: 6 }, (_, i) => ({ ph: 'slide', rec: true, a: ['slider', i + 1] })), ...still('held', 12), { ph: 'let-go', rec: true, a: ['slider-end'] }, ...still('rest', 24)],
});
/** The five motions of the sample, in the order its rotation takes them. */
export const SAMPLE_MOTIONS = Object.freeze(['rest', 'drag', 'play', 'zoom', 'slider']);

/** The frames of a motion. */
export function framesOf(motion) {
  const make = MOTIONS[motion];
  if (!make) throw new Error(`no such motion: ${motion} (${Object.keys(MOTIONS).join(', ')})`);
  return make();
}

const SAFE = [['*', 'star'], ['.', 'dot']];
/** A signature in letters a shell and a file system take, and back: ∗532 is star532, 5• is 5dot. */
export const safeSig = (sig) => SAFE.reduce((s, [c, w]) => s.split(c).join(w), String(sig));
export const sigOfSafe = (safe) => SAFE.reduce((s, [c, w]) => s.split(w).join(c), String(safe));

/**
 * A cell's name: <surface>-<chart>-<print>-<motion>, which is also its file's. `any` for the chart or the print: as
 * the page opens that surface (an address that does not say).
 */
export function cellId({ sig, chart = 'any', print = 'any', motion }) { return [safeSig(sig), chart, print, motion].join('-'); }
export function cellOf(id) {
  const parts = String(id).trim().split('-');
  if (parts.length !== 4 || parts.some((p) => !/^[A-Za-z0-9]+$/.test(p))) throw new Error(`no such cell: ${id} (a cell is <surface>-<chart>-<print>-<motion>, as 3333-uhp-scrolls-drag)`);
  const [safe, chart, print, motion] = parts;
  if (!MOTIONS[motion]) throw new Error(`no such motion in ${id}: ${motion} (${Object.keys(MOTIONS).join(', ')})`);
  return withId({ sig: sigOfSafe(safe), chart, print, motion });
}
const withId = (c) => ({ ...c, id: cellId(c), hash: hashOf(c) });

/**
 * The address a cell opens: its surface, and its chart and its print where it names them. Under Play the scissors are
 * off: Play does not start while they are on, and a surface that has a cut of its own opens with them on (∗2222).
 */
export function hashOf({ sig, chart = 'any', print = 'any', motion = '' }) {
  return [`k=${sig}`, ...(chart !== 'any' ? [`chart=${chart}`] : []), ...(print !== 'any' ? [`print=${print}`] : []), ...(/^play/.test(motion) ? ['dec=0'] : [])].join('&');
}

/**
 * His views of Sun 13 Dec 2026, the day golden frames were asked for: 333's Scrolls dragged; 3333's Scrolls in the
 * half-plane dragged fast; 3333's Clocks zoomed to 8; ∗2222's Scrolls on Riemann's sphere under Play; × at rest, as
 * the page opens it; 237's Pebbles in the disc under Play at sixteen times.
 */
export const HIS_VIEWS = Object.freeze([
  { sig: '333', chart: 'plane', print: 'scrolls', motion: 'drag' },
  { sig: '3333', chart: 'uhp', print: 'scrolls', motion: 'dragfast' },
  { sig: '3333', chart: 'disc', print: 'clocks', motion: 'zoom8' },
  { sig: '*2222', chart: 'riemann', print: 'scrolls', motion: 'play1' },
  { sig: 'x', chart: 'any', print: 'any', motion: 'rest' },
  { sig: '237', chart: 'disc', print: 'pebbles', motion: 'play16' },
].map((c) => Object.freeze({ ...withId(c), his: true })));

const MAIN = ['hyperbolic', 'wallpaper', 'sphere'];
const FLAT4 = ['rest', 'drag', 'play', 'zoom'];
// (which of what a surface offers, by its place in the page's list; the motion; 0 the chart it opens in, 1 its next.
// The last of the rosette's and the hyperbolic surface's are cells the rotation leaves out, each of which saw a spoiled
// copy of the page that the rest of the sample did not, in the review of Sun 13 Dec 2026: the rosette's first print at
// rest (a phone's grid on a rosette), the first dragged in the disc (a tablet's taps under a finger; and a phone's, in
// the Pixel 9's class), the second under a slider (the short search of a slider's frames))
const EXTRAS = {
  frieze: [[2, 'drag', 0], [0, 'play', 1]],
  rosette: [[1, 'zoom', 0], [3, 'rest', 1], [0, 'rest', 0]],
  cusp: [[1, 'drag', 1], [5, 'zoom', 0]],
  hyperbolic: [[0, 'drag', 0], [1, 'slider', 0]],
};

const offeredOf = (plan, s) => plan.prints.filter((p) => s.offers.includes(p));
const chartsOf = (s) => { const i = Math.max(0, s.charts.indexOf(s.chart)); return [s.chart, s.charts.length > 1 ? s.charts[(i + 1) % s.charts.length] : s.chart]; };
const unique = (cells) => { const seen = new Set(); return cells.filter((c) => !seen.has(c.id) && seen.add(c.id)); };

/**
 * The sample: every print the page lists, on a hyperbolic surface, a wallpaper and a sphere, each of the three under
 * another motion and in one of two charts (the one the surface opens in, and the page's next), so that every print
 * meets three motions, every motion every kind of surface that has it, and every kind both charts; two cells each on a
 * frieze, a rosette and a surface with a cusp, in prints they offer; three cells that saw what the rest did not (EXTRAS);
 * and his views. About 39 cells.
 *
 * `plan`: what the page said, { prints: [the listed prints], surfaces: [{ role, sig, chart: the one it opens in,
 * charts: [its views, in the page's order], offers: [the prints its list shows], sliders: how many a cut of it has }] }.
 */
export function sampleOf(plan) {
  const at = (role) => plan.surfaces.find((s) => s.role === role), cells = [];
  plan.prints.forEach((print, i) => {
    MAIN.forEach((role, k) => {
      const s = at(role);
      if (!s || !s.offers.includes(print)) return;
      // (the rotation: a hyperbolic surface goes through five motions two prints on; the others through four, in step
      // with it so that no print has one motion twice. A surface with no slider takes the next motion instead)
      let motion = k === 0 ? SAMPLE_MOTIONS[(i + 2) % 5] : FLAT4[(i + (k === 1 ? 0 : 3)) % 4];
      if (motion === 'slider' && !s.sliders) motion = FLAT4[(i + 1) % 4];
      cells.push(withId({ sig: s.sig, chart: chartsOf(s)[(i + k) % 2 === 1 ? 0 : 1], print, motion }));
    });
  });
  for (const [role, picks] of Object.entries(EXTRAS)) {
    const s = at(role), offered = s ? offeredOf(plan, s) : [];
    if (!offered.length) continue;
    for (const [n, motion, c] of picks) if (motion !== 'slider' || s.sliders) cells.push(withId({ sig: s.sig, chart: chartsOf(s)[c], print: offered[n % offered.length], motion }));
  }
  return unique([...cells, ...HIS_VIEWS]);
}

/** Every cell: each surface, each print it offers, the chart it opens in and the next, each motion it has; and his views. */
export function fullOf(plan) {
  const cells = [];
  for (const s of plan.surfaces) {
    for (const print of offeredOf(plan, s)) {
      for (const chart of [...new Set(chartsOf(s))]) {
        for (const motion of SAMPLE_MOTIONS) if (motion !== 'slider' || s.sliders) cells.push(withId({ sig: s.sig, chart, print, motion }));
      }
    }
  }
  return unique([...cells, ...HIS_VIEWS]);
}

/** The cells of a set ('sample' or 'full') of each plan, as one list: the first plan's, then the cells another adds. */
export function cellsOfPlans(set, ...plans) {
  return unique(plans.flatMap((p) => (set === 'full' ? fullOf(p) : sampleOf(p))));
}

/**
 * What one page offers and the other does not, in words; empty when the two plans are the same. A plan is what G.plan
 * said of each surface (and `prints`, the prints the page lists): the prints listed, the chart a surface opens in, the
 * charts it steps through, the prints its list shows, how many sliders a cut of it gives, and what was said of the cut.
 * The cells are made of these, so a page that offers less is played less: it is not the same.
 */
export function planDiff(before, after) {
  const out = [], seq = (v) => (Array.isArray(v) ? v : []);
  const lists = (what, a, b) => {
    a = seq(a); b = seq(b);
    const gone = a.filter((x) => !b.includes(x)), come = b.filter((x) => !a.includes(x));
    if (gone.length || come.length) out.push(`${what}: ${[gone.length ? `${gone.join(', ')} before only` : '', come.length ? `${come.join(', ')} after only` : ''].filter(Boolean).join('; ')}`);
    else if (a.join() !== b.join()) out.push(`${what}: another order (${a.join(', ')}; then ${b.join(', ')})`);
  };
  lists('the prints the page lists', before && before.prints, after && after.prints);
  const bySig = (p) => new Map(seq(p && p.surfaces).map((s) => [s.sig, s]));
  const A = bySig(before), B = bySig(after);
  for (const sig of [...new Set([...A.keys(), ...B.keys()])]) {
    const a = A.get(sig), b = B.get(sig);
    if (!a || !b) { out.push(`${sig}: asked of the page ${a ? 'before' : 'after'} only`); continue; }
    for (const k of ['kind', 'chart', 'print']) if ((a[k] || '') !== (b[k] || '')) out.push(`${sig}: opens with ${k} ${a[k] || 'none'}, then ${b[k] || 'none'}`);
    lists(`${sig}: the charts it steps through`, a.charts, b.charts);
    lists(`${sig}: the prints its list shows`, a.offers, b.offers);
    if ((a.sliders || 0) !== (b.sliders || 0)) out.push(`${sig}: a cut of it gives ${a.sliders || 0} slider${a.sliders === 1 ? '' : 's'}, then ${b.sliders || 0}`);
    // (a plan made by the tool before it asked has no `said`: its cut's words are not compared)
    const sa = seq(a.said).join('; '), sb = seq(b.said).join('; ');
    if (Array.isArray(a.said) && Array.isArray(b.said) && sa !== sb) out.push(`${sig}: of its cut the page said ${sa ? `"${sa}"` : 'nothing'}, then ${sb ? `"${sb}"` : 'nothing'}`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- the classes

/**
 * A class of device: whose screen and touch a page is given (tools/lib/devices.mjs), what the graphics card says its
 * name is, and the class the page must then say it is in, with the lowest and the highest level its governor may take
 * (src/device-profile.js, classifyGpu: floorTier, maxTier). The fluid's engine and the governor decide by these; one
 * Chromium takes each path. It is Chromium at that size with that name: not the device's own engine or card.
 *   desktop    the laptop: desktop_high, level 0
 *   tablet     the iPad: tablet_high, levels 0 to 1
 *   phone      the Pixel 10, its PowerVR D: mobile_mid from level 1
 *   phone-mid  the Pixel 9 as it reports itself (Mali-G715): mobile_mid from level 0, which no PowerVR cap holds
 *   phone-low  the Pixel 9's screen with a Pixel 6's card (Mali-G78): mobile_low, held at level 2 (none of his
 *              devices is in this class today; old builds put the Pixel 10 there)
 */
export const CLASSES = Object.freeze({
  desktop: { device: 'laptop', card: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)', vendor: 'Google Inc. (Apple)', gpu: 'desktop_high', levels: [0, 0] },
  tablet: { device: 'ipad-chrome', card: 'Apple GPU', vendor: 'Apple Inc.', gpu: 'tablet_high', levels: [0, 1] },
  phone: { device: 'pixel-10', card: 'PowerVR D-Series DXT-48-1536', vendor: 'Imagination Technologies', gpu: 'mobile_mid', levels: [1, 2] },
  'phone-low': { device: 'pixel-9', card: 'Mali-G78', vendor: 'ARM', gpu: 'mobile_low', levels: [2, 2] },
  'phone-mid': { device: 'pixel-9', card: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)', vendor: 'ARM', gpu: 'mobile_mid', levels: [0, 2] },
});

/** What the page works out of a screen (src/device-profile.js, detectGovernorDevice), for a device of the table. */
export function flagsOf(device) {
  const least = Math.min(device.viewport.width, device.viewport.height), isPhone = least <= 500, isTouch = !!device.touch || isPhone;
  return { isPhone, isTouch, highResTablet: !isPhone && isTouch && least >= 820 && device.dpr >= 2 };
}
/** The class a screen has when none is asked for: no touch, a desk's; a small touch screen, a phone's; else a tablet's. */
export function classOf(device) { const f = flagsOf(device); return !f.isTouch ? 'desktop' : f.isPhone ? 'phone' : 'tablet'; }

// ---------------------------------------------------------------------------------------------- a record

/**
 * What makes a played cell no proof (its problems: the record is kept, and the cell fails) and what is told of it (its
 * notes): the class the page and the fluid's engine say they took, against the one asked for; a worker that did not
 * answer; the window, the print and the chart. `env`: { klass, gpu, device } asked for; `view`: what the page said of
 * itself after the cell (G.view); `up`: what it said before the first frame (G.begin); `played`: the frames kept.
 */
export function judgeCell({ cell, env, view, up, played }) {
  const last = played.length ? played[played.length - 1].f || {} : {}, problems = [], notes = [...(view.said || [])];
  if (!played.length) problems.push('no frame was kept');
  if (view.gpuClass !== env.gpu) problems.push(`the page says its class is ${view.gpuClass || 'unknown'}, not ${env.gpu} (--class ${env.klass})`);
  // (two classes may share a name, as the two mobile_mid phones: their levels tell them apart)
  else if (env.levels && view.floor !== undefined && (view.floor !== env.levels[0] || view.most !== env.levels[1])) problems.push(`the page's governor takes levels ${view.floor} to ${view.most}, not ${env.levels[0]} to ${env.levels[1]} (--class ${env.klass})`);
  if (last.fluidClass && last.fluidClass !== env.gpu) problems.push(`the fluid's engine says its class is ${last.fluidClass}, not ${env.gpu} (--class ${env.klass})`);
  if (view.late) problems.push(`a worker gave no answer within 5 s, ${view.late} time${view.late === 1 ? '' : 's'}: its answer may land in another frame on another run`);
  if (view.noFrame) notes.push(`the browser gave no frame of its own within 250 ms, ${view.noFrame} time${view.noFrame === 1 ? '' : 's'}`);
  if (up.vw !== env.device.viewport.width || up.vh !== env.device.viewport.height) notes.push(`the window was ${up.vw}×${up.vh}`);
  if (cell.print !== 'any' && view.print !== cell.print) notes.push(`shows ${view.print}: ${cell.print} is not offered here`);
  if (cell.chart !== 'any' && view.chart !== cell.chart) notes.push(`shows the chart ${view.chart}, not ${cell.chart}`);
  return { problems, notes };
}

const runs = (list) => { const out = []; for (const v of list) { const last = out[out.length - 1]; if (last && last[0] === v) last[1]++; else out.push([v, 1]); } return out; };
const unrun = (pairs) => { const out = []; for (const [v, n] of pairs || []) for (let i = 0; i < n; i++) out.push(v); return out; };
const tabled = (list) => { const table = [], at = new Map(), of = []; for (const v of list) { const k = JSON.stringify(v); if (!at.has(k)) { at.set(k, table.length); table.push(v); } of.push(at.get(k)); } return { table, of }; };

/**
 * A cell's record, from what the page gave frame by frame: `played` is [{ ph, ms, panes: [{ id, w, h, hash, grid:
 * Int16Array }], f: the facts }].
 */
export function recordOf({ cell, meta, view = null, end = null, played, notes = [], errors = [], took = 0, grid = GRID, q = Q }) {
  const panes = tabled(played.map((p) => p.panes.map((a) => [a.id, a.w, a.h])));
  const facts = tabled(played.map((p) => p.f || {}));
  const painters = [];
  for (const p of played) { const name = p.f && p.f.painter; if (name && painters[painters.length - 1] !== name) painters.push(name); }
  return {
    golden: RECORD_VERSION, id: cell.id, cell, meta, view, end, grid: [grid.w, grid.h], q,
    frames: played.length,
    phases: runs(played.map((p) => p.ph)),
    panes: { table: panes.table, of: runs(panes.of) },
    facts: { table: facts.table, of: runs(facts.of) },
    painters,
    pixels: played.map((p) => p.panes.map((a) => a.hash).join('.')),
    ms: played.map((p) => Math.round(10 * (p.ms || 0)) / 10),
    light: packLight(played.flatMap((p) => p.panes.map((a) => a.grid))),
    notes, errors, took,
  };
}

/** A record opened: its frames one by one, { ph, panes: [{ id, w, h, grid }], pixels, f }. */
export function openRecord(rec) {
  if (!rec || rec.golden !== RECORD_VERSION) throw new Error(`not a golden frames record of version ${RECORD_VERSION}${rec && rec.id ? `: ${rec.id}` : ''}`);
  const [gw, gh] = rec.grid, size = 3 * gw * gh, light = unpackLight(rec.light);
  const phases = unrun(rec.phases), sets = unrun(rec.panes.of), facts = unrun(rec.facts.of), frames = [];
  let o = 0;
  for (let i = 0; i < rec.frames; i++) {
    const panes = (rec.panes.table[sets[i]] || []).map(([id, w, h]) => { const grid = light.subarray(o, o + size); o += size; return { id, w, h, grid }; });
    frames.push({ ph: phases[i] || '', panes, pixels: rec.pixels[i] || '', f: rec.facts.table[facts[i]] || {} });
  }
  if (o !== light.length) throw new Error(`${rec.id}: the record's light is ${light.length} numbers long and its frames ask for ${o}`);
  return { id: rec.id, cell: rec.cell, meta: rec.meta || {}, q: rec.q || Q, grid: { w: gw, h: gh }, frames, notes: rec.notes || [], errors: rec.errors || [] };
}

// ---------------------------------------------------------------------------------------------- the compare

const shown = (v) => (v === undefined ? 'nothing' : typeof v === 'string' ? v : JSON.stringify(v));

/**
 * Two records of one cell, frame by frame: A is the one before, B the one after (both opened).
 *   frames   how many were compared (the shorter record's), and each record's own count
 *   differ   frames whose light is more than `tol` apart in some cell of the grid, or whose panes are not the same
 *   any      frames whose light differs at all;  pixels: frames whose pixels differ (the stricter count)
 *   max      the largest distance, with its frame, pane and cell;  first: the first frame that differs, or -1
 *   facts    frames in which a fact both records keep is not the same, and the first of them
 *   bad      the cell is not the same: a frame differs, the counts do, or (unless `facts` is false) a fact does
 */
export function compareCell(A, B, { tol = DEFAULT_TOL, facts = true } = {}) {
  const n = Math.min(A.frames.length, B.frames.length);
  const row = {
    id: A.id, frames: n, framesA: A.frames.length, framesB: B.frames.length, differ: 0, any: 0, pixels: 0, panes: 0,
    max: 0, maxAt: null, first: -1, firstPhase: '', facts: 0, firstFact: null, factsNot: [], notes: [], bad: false,
  };
  if (A.q !== B.q || A.grid.w !== B.grid.w || A.grid.h !== B.grid.h) { row.notes.push('the two records were not made on one grid'); row.bad = true; row.max = Infinity; return row; }
  const keysOf = (R) => { const k = new Set(); for (const f of R.frames) for (const name of Object.keys(f.f)) k.add(name); return k; };
  const ka = keysOf(A), kb = keysOf(B), both = [...ka].filter((k) => kb.has(k));
  row.factsNot = [...[...ka].filter((k) => !kb.has(k)).map((k) => `${k} (before only)`), ...[...kb].filter((k) => !ka.has(k)).map((k) => `${k} (after only)`)];
  const sizes = (f) => f.panes.map((p) => `${p.id} ${p.w}×${p.h}`).join(', ') || 'no pane';
  let other = null;
  for (let i = 0; i < n; i++) {
    const a = A.frames[i], b = B.frames[i];
    let far = 0, over = false, where = null;
    if (a.panes.length !== b.panes.length || a.panes.some((p, j) => p.id !== b.panes[j].id || p.w !== b.panes[j].w || p.h !== b.panes[j].h)) {
      // (a pane that came, went or changed its size: no cell of the one lies on a cell of the other)
      row.panes++; far = Infinity; over = true; where = { frame: i, pane: '', cell: null };
      other = other || `frame ${i}: ${sizes(a)}, then ${sizes(b)}`;
    } else {
      for (let j = 0; j < a.panes.length; j++) {
        const d = gridsApart(a.panes[j].grid, b.panes[j].grid, { q: A.q, tol });
        if (d.max > far) { far = d.max; where = { frame: i, pane: a.panes[j].id, cell: [d.at % A.grid.w, Math.floor(d.at / A.grid.w)] }; }
        if (d.over) over = true;
      }
    }
    if (far > 0) row.any++;
    if (a.pixels !== b.pixels) row.pixels++;
    if (over) { row.differ++; if (row.first < 0) { row.first = i; row.firstPhase = b.ph || a.ph; } }
    if (far > row.max) { row.max = far; row.maxAt = where; }
    const k = both.find((name) => JSON.stringify(a.f[name]) !== JSON.stringify(b.f[name]));
    if (k !== undefined) { row.facts++; if (!row.firstFact) row.firstFact = { frame: i, key: k, was: shown(a.f[k]), is: shown(b.f[k]) }; }
  }
  if (row.framesA !== row.framesB) row.notes.push(`${row.framesA} frames before, ${row.framesB} after`);
  if (row.panes) row.notes.push(`in ${row.panes} frame${row.panes === 1 ? '' : 's'} the panes are not the same (${other})`);
  row.bad = row.differ > 0 || row.framesA !== row.framesB || (facts && row.facts > 0);
  return row;
}

/**
 * Two sets of records, cell by cell. `before` and `after` are maps from a cell's name to its record, as it was written
 * (not opened). A cell that only one of them has is not the same. Returns the rows in the order of `after`'s cells.
 * `unplayed`: { before, after }, each a map from a cell's name to why, of the cells that record asked for and has no
 * record of (its own list, _record.json). A cell asked for and played in neither is named too, and is not the same.
 */
export function compareRecords(before, after, opts = {}) {
  const ub = (opts.unplayed && opts.unplayed.before) || new Map(), ua = (opts.unplayed && opts.unplayed.after) || new Map();
  const rows = [], ids = [...new Set([...after.keys(), ...before.keys(), ...ua.keys(), ...ub.keys()])];
  for (const id of ids) {
    const a = before.get(id), b = after.get(id);
    if (!a || !b) {
      const only = a ? 'before' : b ? 'after' : 'neither';
      const why = [['before', ub], ['after', ua]].filter(([, u]) => u.has(id)).map(([side, u]) => `asked in the record ${side} and not played there${u.get(id) ? `: ${u.get(id)}` : ''}`);
      rows.push({ id, only, bad: true, frames: 0, differ: 0, any: 0, pixels: 0, facts: 0, max: 0, first: -1, notes: [only === 'neither' ? 'in neither record' : `only in the record ${only}`, ...why] });
      continue;
    }
    rows.push(compareCell(openRecord(a), openRecord(b), opts));
  }
  return rows;
}

/**
 * What a compare found, in a line. `plan`: what one page offers and the other does not (planDiff); when it says
 * anything the two are not the same, whatever their frames.
 */
export function verdictOf(rows, { tol = DEFAULT_TOL, facts = true, plan = [] } = {}) {
  const n = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`, sum = (f) => rows.reduce((t, r) => t + (f(r) || 0), 0);
  const bad = rows.filter((r) => r.bad), light = rows.filter((r) => r.differ > 0), fact = rows.filter((r) => r.facts > 0), px = rows.filter((r) => r.pixels > 0);
  const only = rows.filter((r) => r.only === 'before' || r.only === 'after'), neither = rows.filter((r) => r.only === 'neither');
  const parts = [`${n(rows.length, 'cell')}, ${n(sum((r) => r.frames), 'frame')}`];
  parts.push(light.length ? `${n(light.length, 'cell differs', 'cells differ')} by more than ${tol} in CIELAB (${n(sum((r) => r.differ), 'frame')})` : `no frame differs by more than ${tol} in CIELAB`);
  parts.push(px.length ? `the pixels of ${n(sum((r) => r.pixels), 'frame')} in ${n(px.length, 'cell')} are not the same` : 'every frame has the same pixels');
  if (fact.length) parts.push(`${n(fact.length, 'cell has', 'cells have')} other facts (${n(sum((r) => r.facts), 'frame')})${facts ? '' : ', not judged'}`);
  if (only.length) parts.push(`${n(only.length, 'cell is', 'cells are')} in one record only`);
  if (neither.length) parts.push(`${n(neither.length, 'cell was', 'cells were')} asked for and played in neither record`);
  if (plan.length) parts.push(`the two pages do not offer the same (${plan.join('; ')})`);
  const named = [...(plan.length ? ['what the pages offer'] : []), ...bad.map((r) => r.id)];
  return { bad: bad.length + (plan.length ? 1 : 0), text: `${parts.join('; ')}. ${named.length ? `NOT THE SAME: ${named.join(', ')}` : 'The same.'}` };
}

/** The compare's table: a line a cell. */
export function tableText(rows) {
  const far = (r) => (r.only ? '-' : r.max === Infinity ? 'panes' : r.max.toFixed(2));
  const first = (r) => (r.first < 0 ? '-' : `f${r.first}${r.firstPhase ? ` ${r.firstPhase}` : ''}`);
  const fact = (r) => (r.only ? '-' : !r.facts ? '0' : `${r.facts}: ${r.firstFact.key} ${r.firstFact.was} → ${r.firstFact.is} at f${r.firstFact.frame}`);
  const head = ['', 'cell', 'frames', 'differ', 'max ΔE', 'first', 'pixels', 'facts'];
  const lines = rows.map((r) => [r.bad ? 'DIFF' : 'same', r.id, String(r.frames), r.only ? '-' : String(r.differ), far(r), first(r), r.only ? '-' : r.pixels ? String(r.pixels) : 'same', fact(r) + (r.notes && r.notes.length ? `  (${r.notes.join('; ')})` : '')]);
  const wide = head.map((h, c) => Math.max(h.length, ...lines.map((l) => l[c].length)));
  const put = (l) => l.map((s, c) => (c === 0 || c === 1 || c === l.length - 1 ? s.padEnd(wide[c]) : s.padStart(wide[c]))).join('  ').trimEnd();
  return [put(head), ...lines.map(put)].join('\n');
}

/** Which frames of a record a still is kept of: `keep` of them, the first and the last among them, evenly spread. */
export function keptFrames(frames, keep) {
  const n = Math.max(0, Math.min(frames, Math.floor(keep) || 0));
  if (!n) return [];
  if (n === 1) return [frames - 1];
  return [...new Set(Array.from({ length: n }, (_, i) => Math.round((i * (frames - 1)) / (n - 1))))];
}

// ---------------------------------------------------------------------------------------------- in the page

/** What this tool owns besides the stepped clock, by name; `--without` leaves some of them to the machine. */
export const OWNED = Object.freeze(['time', 'card', 'workers', 'frame']);

/**
 * The clocks that the stepped clock of tools/lib/frames.mjs does not own, owned. Given to the page before that clock
 * and before the page's own scripts. `not`: those of OWNED left as the machine has them, to show what each is for (on
 * the M5, Sun 13 Dec 2026, two records of one build made with none of them differed in 21 cells of 36; without
 * `time` alone in 20, without `card` alone in 2, without `workers` or `frame` in none: tools/golden-frames.mjs).
 *   time     an event's time, and the document's timeline, are the page's clock. Left to the machine, the speed a
 *            hand lets go at (src/release.js, stampOf), a wheel's stream (src/pattern-gestures.js) and the pencil's
 *            strokes go by the machine's clock, and so does the Clocks' own time (src/clocks-view.js). (An event's time
 *            is the stepped clock's own since Thu 31 Dec 2026; the timeline is still owned here alone)
 *   card     the card answers at once: no program is ready "some frames later" (KHR_parallel_shader_compile), nothing
 *            is timed (EXT_disjoint_timer_query), and a picture read back is there when it is asked for (fenceSync)
 *   workers  a worker's answer is waited for, the page's clock standing while one is owed: the geometry's
 *            (src/geo-worker-client.js), the meter's look (src/canvas-probe.js)
 *   frame    after each frame of the page's clock the browser has one of its own: its styles, its layout and what
 *            watches a size have run before the next
 * And always: nothing is reported (the page reports nothing from a driven browser as it is; this is a second lock),
 * and `card` is what the graphics card says it is, by which the page picks its class.
 */
export function goldenOwn({ card = '', vendor = '', not = [] } = {}) {
  const own = { time: !not.includes('time'), card: !not.includes('card'), workers: !not.includes('workers'), frame: !not.includes('frame') };
  const G = (window.__golden = { owes: 0, asked: 0, late: 0, noFrame: 0, own });   // (owes: answers of workers still to come; asked: messages sent to them in all)
  const rawFrame = window.requestAnimationFrame.bind(window), rawLater = window.setTimeout.bind(window);
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    const P = C && C.prototype;
    if (!P) continue;
    const get = P.getParameter, ext = P.getExtension, par = P.getSyncParameter;
    G.cardOwn = G.cardOwn || ((gl) => { try { const e = ext.call(gl, 'WEBGL_debug_renderer_info'); return String(get.call(gl, e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); } catch { return ''; } });
    if (card) P.getParameter = function (p) { return p === 0x9246 ? card : p === 0x9245 ? vendor || card : get.call(this, p); };
    if (!own.card) continue;
    P.getExtension = function (name) { return /parallel_shader_compile|disjoint_timer_query/i.test(String(name)) ? null : ext.call(this, name); };
    if (P.clientWaitSync) P.clientWaitSync = function () { return 0x911a; };                                    // (ALREADY_SIGNALED)
    if (par) P.getSyncParameter = function (sync, p) { return p === 0x9114 ? 0x9119 : par.call(this, sync, p); };   // (SYNC_STATUS: SIGNALED)
  }
  const ask = window.fetch;
  if (ask) window.fetch = (u, o) => (/workers\.dev/.test(String((u && u.url) || u)) ? Promise.resolve(new Response('{}')) : ask.call(window, u, o));
  try { Navigator.prototype.sendBeacon = () => true; } catch { /* as it is */ }
  if (own.time) {
    Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: () => performance.now() });
    if (window.AnimationTimeline) Object.defineProperty(AnimationTimeline.prototype, 'currentTime', { configurable: true, get: () => performance.now() });
  }
  const RawWorker = window.Worker;
  if (own.workers && RawWorker) {
    const W = function (...a) {
      const w = new RawWorker(...a), post = w.postMessage, end = w.terminate;
      let owes = 0;
      const got = () => { if (owes > 0) { owes--; G.owes--; } }, lost = () => { G.owes -= owes; owes = 0; };
      w.addEventListener('message', got); w.addEventListener('messageerror', got); w.addEventListener('error', lost);
      w.postMessage = function (...m) { owes++; G.owes++; G.asked++; try { return post.apply(w, m); } catch (e) { got(); throw e; } };
      w.terminate = function () { lost(); return end.call(w); };
      return w;
    };
    W.prototype = RawWorker.prototype;
    window.Worker = W;
  }
  /** Until no worker owes an answer; then what the answer set going has run too. The page's clock stands meanwhile. */
  G.quiet = async () => {
    if (!own.workers) return;
    const S = window.__step, t0 = S.real();
    let waited = false;
    while (G.owes > 0) { waited = true; if (S.real() - t0 > 5000) { G.late++; break; } await S.tick(); }
    if (waited) { await S.tick(); await S.tick(); }
  };
  /** One frame of the browser's own: its styles, its layout and what watches a size (a ResizeObserver) have run. */
  G.realFrame = async () => {
    if (!own.frame) return;
    await new Promise((done) => { let on = true; const go = (late) => { if (on) { on = false; if (late === true) G.noFrame++; done(); } }; rawFrame(() => go(false)); rawLater(() => go(true), 250); });
    await window.__step.tick();
  };
}

/**
 * The look at a frame, and the hand. Given to the page before its own scripts (it only adds names to window.__golden).
 * `eye`: makeEye(), made in the page from its own text.
 */
export function goldenPage(eye, { gw, gh, q, touch = false }) {
  const G = window.__golden, fn = () => window.orbiflow, kept = new Map();
  const PANES = [['pattern', 'stage2'], ['surface', 'stage3']];
  let drawsWas = null, fluidWas = null, slider = null;
  const text = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s); };
  // (what lies behind a pane's canvases: the grounds of the pane and of all it stands in, the outermost first)
  const groundsOf = (el) => {
    const out = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && c !== 'transparent' && !/^rgba\([^)]*,\s*0\)$/.test(c)) out.unshift(c); }
    return out;
  };

  /**
   * Each pane that is in sight, with every canvas in it laid on one as the page stacks them (by their z-index, then in
   * the order they stand), at one pixel of the picture to a CSS pixel. What is not a canvas (a name's label, a key over
   * the picture) is not in it.
   */
  G.look = (png = false) => {
    const out = [];
    for (const [id, stage] of PANES) {
      const st = document.getElementById(stage);
      if (!st) continue;
      const box = st.getBoundingClientRect(), w = Math.round(box.width), h = Math.round(box.height), own = getComputedStyle(st);
      if (w < 40 || h < 40 || own.visibility === 'hidden' || own.display === 'none' || box.right <= 0 || box.bottom <= 0 || box.left >= window.innerWidth || box.top >= window.innerHeight) continue;
      let k = kept.get(id);
      if (!k || k.cv.width !== w || k.cv.height !== h) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; k = { cv, cx: cv.getContext('2d', { willReadFrequently: true }) }; kept.set(id, k); }
      const cx = k.cx;
      cx.globalAlpha = 1; cx.fillStyle = '#000'; cx.fillRect(0, 0, w, h);
      for (const ground of groundsOf(st)) { cx.fillStyle = ground; cx.fillRect(0, 0, w, h); }
      const layers = [...st.querySelectorAll('canvas')].map((c, i) => { const cs = getComputedStyle(c); return { c, i, cs, z: parseInt(cs.zIndex, 10) || 0 }; }).sort((a, b) => a.z - b.z || a.i - b.i);
      for (const { c, cs } of layers) {
        const r = c.getBoundingClientRect();
        if (cs.visibility === 'hidden' || cs.display === 'none' || !c.width || !c.height || r.width < 40) continue;
        let alpha = Number(cs.opacity);
        for (let e = c.parentElement; e && e !== st.parentElement; e = e.parentElement) alpha *= Number(getComputedStyle(e).opacity);
        if (!(alpha > 0)) continue;
        cx.globalAlpha = Math.min(1, alpha);
        cx.drawImage(c, r.left - box.left, r.top - box.top, r.width, r.height);
      }
      cx.globalAlpha = 1;
      const d = cx.getImageData(0, 0, w, h).data, grid = eye.grid(d, w, h, gw, gh, q);
      out.push({ id, w, h, hash: eye.hash(d), grid: text(new Uint8Array(grid.buffer)), ...(png ? { png: k.cv.toDataURL('image/png') } : null) });
    }
    return out;
  };

  /**
   * What the page says of the frame just drawn, by its own debug api: each fact only where the build has it. A count
   * the page keeps (pictures drawn, steps of the fluid) is told as its change since the frame before.
   */
  G.facts = () => {
    const o = fn(), f = {};
    const put = (k, get) => { try { const v = get(); if (v !== undefined && v !== null && v !== '' && !(typeof v === 'number' && !Number.isFinite(v))) f[k] = typeof v === 'number' ? Math.round(v * 1000) / 1000 : v; } catch { /* a build without it */ } };
    put('painter', () => o.disc.renderPath());
    put('pane', () => (document.getElementById('stage2').dataset.pane === '1' ? 1 : undefined));
    try {
      const m = o.motion.get(), was = drawsWas;
      drawsWas = [m.draws, m.blurredDraws];
      if (was) { put('drew', () => m.draws - was[0]); put('shuttered', () => m.blurredDraws - was[1]); }
    } catch { /* no count of pictures */ }
    try { const b = o.motion.blurInfo(); if (b) { put('shutter', () => (b.blurActive ? `${b.blurTaps || 0}x${b.blurPasses || 1}` : 0)); put('drs', () => b.drsScale); put('marksIn', () => (b.blurActive ? !!b.drewCones : undefined)); } } catch { /* no shutter to ask */ }
    try { const l = o.disc.lodState(); put('detail', () => l.source); put('ppt', () => l.ppt); } catch { /* no level of detail to ask */ }
    try { const t = o.perf.tier(); put('tier', () => t.tier); put('class', () => t.gpuClass); } catch { /* no governor */ }
    try {
      const s = o.fluid();
      if (s && s.active) {
        const was = fluidWas;
        fluidWas = [s.frames, s.shutFrames, s.stepCount];
        if (was) { put('fluidDrew', () => s.frames - was[0]); put('fluidShut', () => s.shutFrames - was[1]); put('fluidSteps', () => s.stepCount - was[2]); }
        put('fluidClass', () => s.gpuClass); put('fluidDrs', () => s.drsScale); put('fluidGrid', () => `${s.simRes}/${s.dyeRes}`); put('fluidIters', () => s.pressureIters);
        put('fluidTaps', () => (s.shut && s.shut.taps) || undefined);
        put('fluidZoom', () => (s.zoomActive || s.hypZoomActive || s.sphereZoomActive ? 1 : undefined));
      } else fluidWas = null;
    } catch { /* no fluid */ }
    try { const c = o.clocks(); if (c && c.on) { put('clocks', () => (c.still ? 'still' : c.held ? 'held' : 'on')); put('clocksShutter', () => c.shutter || undefined); put('clocksWhy', () => c.why || undefined); } } catch { /* no Clocks */ }
    return f;
  };

  // ---- the hand
  const pane = () => document.getElementById(document.getElementById('stage2').dataset.pane === '1' ? 'p2' : 'c2');
  const hand = (type, fx, fy, down) => {
    const el = pane(), r = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, clientX: r.left + fx * r.width, clientY: r.top + fy * r.height,
      pointerId: touch ? 7 : 1, pointerType: touch ? 'touch' : 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: down, pressure: down ? 0.5 : 0,
    }));
  };
  // (what stays where it is as a zoom grows: the middle of the picture, and in the half-plane the point one unit over its rim: frames.mjs, centre)
  const centre = () => { const c = document.getElementById('c2').getBoundingClientRect(), v = fn().paintView(), g = v && v.geom; return v && v.kind === 'H' && v.chart === 'uhp' && g ? { x: g.cx, y: g.y0 - g.S } : { x: v && v.cx !== undefined ? v.cx : c.width / 2, y: v && v.cy !== undefined ? v.cy : c.height / 2 }; };
  const sliders = () => [...document.querySelectorAll('#cards .card input[type=range]')].filter((e) => !e.disabled);
  const said = [];
  const ACTS = {
    // (the scissors: the surface's first two features are chosen and cut round, as two taps and the Cut key do)
    cut: () => { const o = fn(); try { o.choose({ f: 0 }); o.choose({ f: 1 }); o.cut(); } catch (e) { said.push(`no cut: ${String((e && e.message) || e).slice(0, 80)}`); } },
    down: (x, y) => hand('pointerdown', x, y, 1),
    move: (x, y) => hand('pointermove', x, y, 1),
    up: (x, y) => hand('pointerup', x, y, 0),
    // (a pinch as Chrome tells a page of one: a wheel with Control that no key gave; `by`, the zoom's logarithm)
    pinch: (by) => { const el = pane(), r = document.getElementById('c2').getBoundingClientRect(), o = centre(); el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -100 * by, deltaMode: 0, ctrlKey: true, clientX: r.left + o.x, clientY: r.top + Math.min(r.height - 2, Math.max(2, o.y)) })); },
    play: (rate) => { fn().path.set({ rate, dir: null }); if (!fn().goOn(true)) said.push('Play did not start here'); },
    slider: (k) => {
      const el = sliders()[0];
      if (!el) { if (k === 1) said.push('no slider here'); return; }
      if (!slider) { const base = Number(el.value), step = Number(el.step) || 0.01; slider = { id: el.id, base, step: base + 6 * step <= Number(el.max) ? step : -step }; said.push(`the slider ${el.id || 'of the first card'}, from ${base} by ${slider.step} a frame`); }
      el.value = String(+(slider.base + k * slider.step).toFixed(6)); el.dispatchEvent(new Event('input', { bubbles: true }));
    },
    'slider-end': () => { const el = slider && (document.getElementById(slider.id) || sliders()[0]); if (el) el.dispatchEvent(new Event('change', { bubbles: true })); },
  };

  /** Before the first frame: the fonts are in, the browser has laid the page out, no worker owes an answer. */
  G.begin = async () => {
    if (G.own.frame && document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, G.realFrame().then(G.realFrame)]);
    await G.realFrame(); await G.realFrame(); await G.quiet();
    return { build: String(window.__ORBIFLOW_BUILD__ || ''), buildAt: String(window.__ORBIFLOW_BUILD_TS__ || ''), mark: String(window.__ORBIFLOW_BUILD_MARK__ || ''), vw: window.innerWidth, vh: window.innerHeight, dpr: window.devicePixelRatio, coarse: matchMedia('(pointer: coarse)').matches, touchPoints: navigator.maxTouchPoints };
  };

  /**
   * Frames, one after another: the hand's act, the page's clock on by 1/60 s, then the browser's own frame and the
   * workers' answers (where they are owned); and of a frame that is kept, the look and the facts.
   */
  G.play = async (steps) => {
    const S = window.__step, out = [];
    for (const s of steps) {
      const act = s.a ? () => ACTS[s.a[0]](...s.a.slice(1)) : null;
      const ms = await S.frame(act);
      await G.realFrame(); await G.quiet();
      const f = G.facts();
      if (s.rec) out.push({ ph: s.ph, ms, panes: G.look(!!s.png), f });
    }
    return out;
  };

  /** What the page shows, by its own word; and the card's name as the page reads it, and the card's own. */
  G.view = () => {
    const s = fn().state(), gov = (() => { try { return fn().perf.tier(); } catch { return null; } })();
    const gl = (window.__step.gls || []).find((g) => g && !g.isContextLost());
    let card = '';
    try { const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); card = gl ? String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '') : ''; } catch { /* none */ }
    return {
      sig: s.sig, kind: s.kind, chart: s.chart, print: s.print, zoom: s.zoom, main: s.main, dec: s.dec, dark: s.dark, pane: !!s.pane, quality: s.quality || '', fluid: !!s.fluidActive, moving: !!s.moving, address: s.address,
      gpuClass: gov ? gov.gpuClass : '', tier: gov ? gov.tier : null, floor: gov ? gov.floorTier : undefined, most: gov ? gov.maxTier : undefined, card, cardOwn: gl && G.cardOwn ? G.cardOwn(gl) : '',
      workers: G.asked, late: G.late, noFrame: G.noFrame, said: said.slice(),
    };
  };

  /**
   * What the page offers on the surface it shows: the prints it lists and those the list shows here, its views in the
   * order the page steps through them, how many sliders its cards have once a cut is made (the `cut` of the hand), and
   * what was said of that cut (a cut that throws gives no sliders, and its slider cells would be another motion).
   */
  G.plan = async () => {
    const S = window.__step, o = fn();
    const frames = async (n) => { for (let i = 0; i < n; i++) { await S.frame(); await G.quiet(); } };
    await frames(30);
    const st = o.state(), charts = [st.chart];
    for (let i = 0; i < 8; i++) { o.nextView(); await frames(2); const c = o.state().chart; if (charts.includes(c)) break; charts.push(c); }
    // (the half-plane is out of the page's steps since Thu 17 Dec 2026, and a link still opens it: it stays in the plan,
    //  where it stood, so that the frames of a refactor go on covering it and a plan of before is the plan of after)
    if (st.kind === 'H' && !charts.includes('uhp')) { o.setChart('uhp'); await frames(2); if (o.state().chart === 'uhp') charts.splice(Math.min(1, charts.length), 0, 'uhp'); }
    // (so is the equal-area disc since Wed 23 Dec 2026, which stood last on a ball that has it)
    if (st.kind === 'S' && !charts.includes('lambert')) { o.setChart('lambert'); await frames(2); if (o.state().chart === 'lambert') charts.push('lambert'); }
    o.setChart(st.chart); await frames(2);
    const offers = [...document.querySelectorAll('.print-opt')].filter((b) => !b.hidden).map((b) => b.dataset.print);
    const before = said.length;
    ACTS.cut(); await frames(90);
    return { sig: st.sig, kind: st.kind, chart: st.chart, print: st.print, prints: st.listed || [], charts, offers, sliders: sliders().length, said: said.slice(before) };
  };
}

/** The text that makes the look and the hand in a page, to be given before the page's own scripts. */
export function pageScript({ touch = false, grid = GRID, q = Q } = {}) {
  return `(${goldenPage})((${makeEye})(), ${JSON.stringify({ gw: grid.w, gh: grid.h, q, touch })});`;
}
