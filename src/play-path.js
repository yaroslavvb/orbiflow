// play-path.js — Play's path, { rate, dir }: how fast it goes, and along what.
//
//   normPath, parseWayDir, pathOf, pathTokens    a path as an address or a control has it, and as it is written there
//   RATE_SLIDER, RATE_DETENTS, sliderOfRate, rateOfSlider, exactRate    the pace, and the slider that sets it
//   angOf, pickDir, dirTicks                     closed lines by the angle they run at
//   pathCan, applyPath                           what a surface lets a path do, and the line Play then takes
import { reversed } from './play-keep.js';

export const PATH = { min: 0.25, max: 16, detent: 0.07, hold: 500 };
export const PATH0 = Object.freeze({ rate: 1, dir: null });

const r2 = (x) => Math.round(x * 100) / 100;
const NAMED_DIR_RE = /^(horo|orbit|mirror|glide|cut|handle|slide|trans|spin|cw|ccw)(?:\.(\d{1,3}))?(?:\.(\d{1,3}))?$/;

/** Parse a `dir` value into `{ kind: 'deg', deg, token }` or `{ kind, param, index, token }`, or null when unset/invalid. */
export function parseWayDir(dir) {
  if (dir === null || dir === undefined) return null;
  if (typeof dir === 'number') {
    if (!Number.isFinite(dir)) return null;
    const deg = ((Math.round(dir) % 360) + 360) % 360;
    return { kind: 'deg', deg, token: String(deg) };
  }
  const s = String(dir).trim().toLowerCase();
  if (!s) return null;
  const num = Number(s);
  if (Number.isFinite(num)) {
    const deg = ((Math.round(num) % 360) + 360) % 360;
    return { kind: 'deg', deg, token: String(deg) };
  }
  const m = NAMED_DIR_RE.exec(s);
  if (!m) return null;
  const param = m[2] !== undefined ? Number(m[2]) : null;
  const index = m[3] !== undefined ? Number(m[3]) : null;
  const token = index !== null ? `${m[1]}.${param}.${index}` : param !== null ? `${m[1]}.${param}` : m[1];
  return { kind: m[1], param, index, token };
}

/** Any input made a path: the pace within its bounds, never 0; the direction a whole degree in [0, 360), a named trajectory token, or null. */
export function normPath(p) {
  let rate = p && Number.isFinite(Number(p.rate)) && Number(p.rate) !== 0 ? Number(p.rate) : 1;
  rate = r2(Math.sign(rate) * Math.min(PATH.max, Math.max(PATH.min, Math.abs(rate))));
  const parsed = p ? parseWayDir(p.dir) : null;
  return { rate, dir: !parsed ? null : parsed.kind === 'deg' ? parsed.deg : parsed.token };
}

export const isOwnPath = (p) => !p || (p.rate === 1 && p.dir === null);

/**
 * The path's words in an address: none for the page's own. `way`, where it is wanted (play-controller.js, pathTold): which copy of its line Play goes along, as Orbiflow Mini reads it too (play-told.js); and with one number more, 1, where that is no line that the path would
 * lead to from here, but a line all the same: a build that does not know that goes by the path alone.
 * It is 2 where a swipe has led Play off a way with a name: Play has the pace of such a way still (`byName`: play-view.js, goSpeed).
 */
export function pathTokens(p) {
  const out = [];
  if (p && p.rate !== 1) out.push('rate=' + p.rate);
  if (p && p.dir !== null) out.push('dir=' + p.dir);
  if (p?.way) out.push('way=' + p.way.map((v) => String(+v.toFixed(10))).join('_') + (p.isItself ? (p.byName ? '_2' : '_1') : ''));
  return out;
}

/** The path an address names (get: a name → its value or null), and `way`, `isItself` and `byName`, where it says so. */
export function pathOf(get) {
  const [x, y, w, more, ...rest] = (get('way') || '').split('_').map(Number), way = [x, y, w], path = normPath({ rate: get('rate'), dir: get('dir') });
  return Math.abs(Math.hypot(...way) - 1) < 1e-3 && (more === undefined || more === 1 || more === 2) && !rest.length ? { ...path, way, ...(more ? { isItself: true } : null), ...(more === 2 ? { byName: true } : null) } : path;
}

/**
 * The pace slider: every half of its unit doubles the pace. It runs from -1, a quarter of the page's pace, to 2,
 * sixteen times it, with the page's own at 0, held there over a stretch.
 *
 * His note of Wed 9 Dec 2026, 13:41: "when I do the long press on play, it lets me control the speed ... Right now,
 * it's maximum times four. Make it maximum times sixteen." The slider's scale is as it was (four times is still at
 * 1, and an address's rate= means what it meant); its track goes on from there to 2.
 */
export const RATE_SLIDER = Object.freeze({ min: Math.log2(PATH.min) / 2, max: Math.log2(PATH.max) / 2 });
/** Exact multiplier for a pace: maps the 0.33 detent (r2(1/3)) to exact 1/3 so 3 cycles traverse 1 generator period. */
export function exactRate(rate) {
  const r = Number(rate);
  if (!Number.isFinite(r) || r === 0) return 1;
  return Math.abs(Math.abs(r) - 0.33) < 1e-4 || Math.abs(Math.abs(r) - 1 / 3) < 1e-4
    ? Math.sign(r) / 3
    : r;
}

/** Paces the slider snaps to and marks with clickable ticks below (his notes of Mon 14 Dec 21:59, Wed 16 Dec 10:34 & 13:51). */
export const RATE_DETENTS = Object.freeze([0.33, 0.5, 1, 4, 8]);
export const sliderOfRate = (rate) => Math.min(RATE_SLIDER.max, Math.max(RATE_SLIDER.min, Math.log2(Math.abs(exactRate(rate)) || 1) / 2));
export function rateOfSlider(x) {
  const u = Math.min(RATE_SLIDER.max, Math.max(RATE_SLIDER.min, Number(x) || 0));
  for (const r of RATE_DETENTS) {
    if (Math.abs(u - sliderOfRate(r)) < PATH.detent) return r;
  }
  return r2(2 ** (2 * u));
}

/**
 * What a path may set for the picture in front. ctx: { kind: 'H' | 'E' | 'S', uhp, rosette, frieze }.
 * Every active geometry (hyperbolic, Euclidean wallpaper/frieze/rosette, spherical) supports choosing Play's
 * trajectory (`dir`). On UHP, reversing the page's own upright slide via negative rate alone is left off (`reverse: false`),
 * while explicit `dir` trajectories still obey negative rate.
 */
export function pathCan(ctx) {
  const ok = !!ctx && (ctx.kind === 'H' || ctx.kind === 'E' || ctx.kind === 'S');
  return { rate: ok, reverse: ok && !(ctx.kind === 'H' && ctx.uhp), dir: ok };
}

/** The angle of a heading [x, y], in degrees from 0 to 360. */
export const angOf = (t) => (((Math.atan2(t[1], t[0]) * 180) / Math.PI) % 360 + 360) % 360;
const apart = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/** Of the closed lines' directions (dirs: [{ t: [x, y] of length 1, len }]), the one nearest the asked angle; of equals, the shortest. */
export function pickDir(dirs, deg) {
  let best = null;
  for (const d of dirs || []) {
    const off = apart(angOf(d.t), deg);
    if (!best || off < best.off - 1e-6 || (off < best.off + 1e-6 && d.len < best.len)) best = { off, t: d.t, len: d.len };
  }
  return best;
}

/** The angles a dial may stand at, in whole degrees, in order, each once. */
export function dirTicks(dirs) {
  return [...new Set((dirs || []).map((d) => Math.round(angOf(d.t)) % 360))].sort((a, b) => a - b);
}

/**
 * The line Play takes, as the path has it. line: what the page chose ({ F, Fi, len } on a hyperbolic surface,
 * { t, len } on a flat one, { axis, len } on a sphere, with spin or pan). Returns a line of its own; the one given is
 * not changed.
 *   The other way, on a hyperbolic surface: the frame turned by a half turn about its own point, so that a step
 *   along it is the step back along the same line.
 */
export function applyPath(line, path, ctx) {
  if (isOwnPath(path)) return line;
  const can = pathCan(ctx);
  const parsed = parseWayDir(path.dir);
  let out = line;
  if (parsed && can.dir) {
    if (typeof ctx?.resolveDir === 'function') {
      const custom = ctx.resolveDir(parsed, out);
      if (custom) out = custom;
    } else if (out && parsed.kind === 'deg' && out.t && !out.spin && !out.pan && !ctx?.frieze && !ctx?.rosette) {
      const pick = pickDir(ctx.dirs, parsed.deg);
      if (pick) out = { ...out, t: [pick.t[0], pick.t[1]], len: pick.len };
    }
  }
  if (!out) return null;
  const allowRev = can.reverse || (ctx?.kind === 'H' && ctx?.uhp && parsed !== null);
  if (allowRev && path.rate < 0) {
    if (out.horo || out.orbit || out.spin) out = { ...out, sense: -(out.sense || 1) };
    else if (out.F && out.Fi) out = { ...out, ...reversed(out.F, out.Fi) };
    else if (out.axis) out = { ...out, axis: out.axis.map((v) => -v + 0) };
    else if (out.t) out = { ...out, t: out.t.map((v) => -v + 0) };
  }
  return out;
}
