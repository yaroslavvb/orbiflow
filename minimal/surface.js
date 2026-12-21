import { parseSignature, orderLabel } from './signature.js';
import { wallpaperSurface } from './wallpaper.js';
import { sphereSurface } from './sphere.js';
import { hyperbolic } from './hyperbolic.js';
import { cell } from './cell.js';
import { presentation } from './solver/presentation.js';
import { apply, ORIGIN } from './math.js';
import { COLORS } from './palette.js';

const suffix = (i) =>
  String(i)
    .split('')
    .map((c) => '₀₁₂₃₄₅₆₇₈₉'[c])
    .join('');
const symbols = {
  mirror: '∗',
  cross: '×',
  port: 'o⁻',
  round: 'o⁺',
  funnel: 'f',
  waist: 'C',
  halfFunnel: '|',
};
function placesOf({ features }, sig) {
  // The two ports of a torus are the same marked point seen from
  // opposite sides. The fluid still has only one source there.
  if (sig === 'o') features = ['port', 'round'].map((kind, fi) => ({ kind, fi, D: features[0].D }));
  let corner = 0,
    cone = 0,
    cut = 0;
  const seen = new Map();
  const list = features.flatMap(({ D, kind, fi, sub, order }, i) => {
    if (kind === 'free') return [];
    const mirror = kind === 'corner' || kind === 'ideal-corner',
      cusp = kind === 'ideal-corner' || kind === 'cusp';
    const k = mirror ? (sub ?? corner++) : undefined;
    const glyph = mirror
      ? '∗' + orderLabel(order)
      : kind === 'cone' || kind === 'cusp'
        ? String.fromCharCode(80 + (cone++ % 11)) + orderLabel(order)
        : (symbols[kind] ?? kind);
    const endpoint = kind === 'port' || kind === 'round' || sig === 'ff';
    const end = endpoint ? (kind === 'port' || (sig === 'ff' && !i) ? '-' : '+') : '';
    const landmark = kind === 'cone' || kind === 'cusp';
    if (!landmark && !mirror && end !== '+') cut++;
    const id = mirror ? 'k' + k : landmark ? 'f' + (fi ?? i) : 'c' + cut + end;
    const point = apply(D, cusp ? [0, -1, 1] : ORIGIN);
    const index = (seen.get(glyph) || 0) + 1;
    seen.set(glyph, index);
    return [
      {
        id,
        f: fi ?? i,
        k,
        kind,
        point,
        order,
        glyph,
        index,
        color: COLORS[(fi ?? i) % COLORS.length],
        frame: D,
      },
    ];
  });
  return list.map(({ glyph, index, ...p }) => {
    const ordinal = seen.get(glyph) > 1 ? suffix(index) : '';
    const label = glyph.replace(/([⁺⁻]?)$/, ordinal + '$1');
    return { ...p, label, title: p.kind + ' ' + label };
  });
}

// The compiler owns the cut description. Each geometry returns outward
// side pairings in world coordinates and a camera in the same frame.
const constructors = { S: sphereSurface, E: wallpaperSurface, H: hyperbolic };
export function surface(source) {
  const input = typeof source === 'string' ? { sig: source } : source;
  const signature = parseSignature(input?.sig),
    { sig, kind, cost } = signature;
  const result = constructors[kind](signature, { ...input, sig });
  const { center, faces } = result;
  const { vertices, walls } = cell(kind, center, faces);
  const radii = walls.map((w) => w.distance);
  const scale = radii.length ? radii.reduce((sum, r) => sum + r, 0) / radii.length : 1;
  const places = placesOf(result, sig);
  const labels = presentation({ kind, walls, center, features: result.features, sig, scale, places });
  return {
    ...result,
    ...labels,
    kind,
    vertices,
    walls,
    sig,
    cost: '$' + cost.toFixed(2),
    scale,
    inradius: Math.min(scale, ...radii),
  };
}
