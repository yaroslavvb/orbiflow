// euclid-rosette.js — the names of the flat groups, and the measures of the two that do not fill the plane: how wide
// the strip of a frieze is printed, and how far the picture of a rosette may be turned, held and zoomed.

export const EUCLID_WALLPAPERS = [
  'o', '**', '*x', 'xx', '22*', '22x', '*2222', '2*22',
  '*632', '632', '*442', '442', '4*2', '*333', '333', '3*3',
];
export const EUCLID_FRIEZES = ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'];
export const FRIEZE_PERIOD = 2;
export const FRIEZE_STRIP_SCALE = 0.75;
export const AXIS_KEEP = 0.3;
export const BAND = 1.05;
export const ROSETTE_CELL = 6.4;
export const ROSETTE_VIEW = 2.88;
export const ROSETTE_WHOLE = 0.5 * ROSETTE_CELL;
/** Where the view V shows the middle of a rosette, the middle of its cell. */
export const rosetteMiddle = (V) => { const c = 0.5 * ROSETTE_CELL; return [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5], 1]; };

// The printed strip reaches this far from the centre of a conformal ring. A translation along y scales both
// edges exponentially. When zoomed in, only the part within reach of a corner can move across the picture.
// (asked by tools/lib/pane-tape.mjs, for a turn of a given length; the page asks the shutter itself: plan-pane.js, planFlat)
export function ringOuterPx(G, y = 0) {
  const edge = y + FRIEZE_PERIOD * FRIEZE_STRIP_SCALE;
  return Math.min(Math.hypot(G.cx, G.cy), G.ringMid * Math.exp(Math.max(-6, Math.min(6, edge / G.ringKappa))));
}

export function flatFit(W, H, { whole = 0, cover = 0, cellScale = 1, disc = Math.max(10, (0.94 * Math.min(W, H)) / 2) } = {}) {
  if (whole > 0) return (0.5 * Math.min(W, H)) / whole;
  if (cover > 0) return (0.5 * Math.hypot(W, H)) / cover;
  return (disc / 2.35) * cellScale;
}

export const ROSETTE_REACH = 0.8 * ROSETTE_VIEW;
export const rosetteLocked = (key) => { const ro = rosetteOfKey(key); return !!ro && (ro.n > 1 || ro.mirror); };

export function rosetteTurn(hx, hy, dx, dy, r = 0, grip = 0) {
  if (!Number.isFinite(hx + hy + dx + dy + r + grip)) return 0;
  const mx = hx - dx / 2, my = hy - dy / 2;
  const D = Math.max(mx * mx + my * my + r * r, grip * grip), q = (dx * dx + dy * dy) / 4, along = mx * dx + my * dy;
  const den = D - q + Math.sqrt(Math.max(0, (D + q) * (D + q) - along * along));
  return den > 0 ? 2 * Math.atan((mx * dy - my * dx) / den) : 0;
}

export function rosetteShare(hx, hy, r = 0) {
  if (!(r > 0) || !Number.isFinite(hx + hy)) return 1;
  return (r * r) / (hx * hx + hy * hy + r * r);
}

export const ROSETTE_ZOOM_MIN = 0.5;

export function rosetteHold(px, py, R = ROSETTE_REACH) {
  const far = Math.hypot(px, py);
  return far > R + 1e-9 ? [(px * R) / far, (py * R) / far] : [px, py];
}

export const ROSETTE_FLUID_MAX = 12;

export const WP_SET = new Set(EUCLID_WALLPAPERS);
export const FZ_SET = new Set(EUCLID_FRIEZES);

export function rosetteOfKey(key) {
  const m = /^(\*)?(\d{0,2})\.$/.exec(String(key || ''));
  if (!m) return null;
  const n = m[2] ? Number(m[2]) : 1;
  return n >= 1 ? { n, mirror: !!m[1] } : null;
}
export const rosetteKey = (n, mirror) => (mirror ? '*' : '') + (n > 1 ? String(n) : '') + '.';
export const rosetteStreams = (key) => { const ro = rosetteOfKey(key); return !!ro && (ro.mirror ? 2 : 1) * ro.n <= ROSETTE_FLUID_MAX; };
export const rosetteWhole = (key) => rosetteLocked(key) && rosetteStreams(key);
