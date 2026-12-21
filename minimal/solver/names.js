// Camera destinations and solver chips share the same marks. Match
// geometric features by incidence, never by their position in the menu.
import { apply, dot } from '../math.js';

const labels = {
  turn: 'Turn',
  mirror: 'Mirror',
  slide: 'Slide',
  limit: 'Horocycle',
  glide: 'Glide',
  roto: 'Glide',
};
const corners = new Set(['corner', 'ideal-corner']);
const axisKinds = { glide: ['cross'], roto: ['cross'], slide: ['port', 'round', 'waist', 'funnel'] };

export function placeIcon({ kind, order, color }) {
  const shape =
    {
      'ideal-corner': 'ideal',
      cusp: 'ideal',
      corner: 'corner',
      cone: 'mark',
      cross: 'glide',
      mirror: 'mirror',
    }[kind] ?? 'slide';
  return { shape, order, colors: [color] };
}

function named(kind, parts, icon, ends = []) {
  return { kind, label: parts.map((p) => p.text).join(''), parts, icon, ends };
}

export function wordName(kind) {
  return named(kind, [{ text: labels[kind] ?? kind }], { shape: kind, colors: [] });
}

function contains(kind, { M, what }, p) {
  if (!p.point) return false;
  if (what.type === 'roto') return p.kind === 'cross';
  if (axisKinds[what.type]?.includes(p.kind)) {
    const { axis } = what;
    if (kind === 'E') {
      const [x, y] = p.point,
        { dir, at } = axis;
      return Math.abs((x - at[0]) * dir[1] - (y - at[1]) * dir[0]) < 1e-5;
    }
    const [x, y, z] = axis;
    return Math.abs(dot(p.point, [x, y, kind === 'H' ? -z : z])) < 1e-5;
  }
  if (what.type === 'mirror' && !corners.has(p.kind) && p.kind !== 'mirror') return false;
  if (what.type !== 'mirror' && !['turn', 'limit'].includes(what.type)) return false;
  return apply(M, p.point).every((v, i) => Math.abs(v - p.point[i]) < 1e-5);
}

function matches({ kind, places, representatives }, g) {
  return places.filter((p) => representatives.get(p).some((point) => contains(kind, g, { ...p, point })));
}

// A named feature can be in a different copy of the tile (even a
// different copy of a corner). Fold it home and include the other
// representatives of the same vertex reached across incident sides.
function liftsOf(point, walls) {
  if (!point) return [];
  let p = point;
  for (let i = 0; i < 96; i++) {
    const wall = walls.find((w) => dot(w.normal, p) > 1e-6);
    if (!wall) break;
    p = apply(wall.matrix, p);
  }
  const lifts = [p];
  for (const q of lifts)
    for (const w of walls) {
      if (Math.abs(dot(w.normal, q)) > 1e-6 || lifts.length > walls.length) continue;
      const v = apply(w.matrix, q);
      if (!lifts.some((r) => r.every((x, i) => Math.abs(x - v[i]) < 1e-5))) lifts.push(v);
    }
  return lifts;
}

export function makeNamer(kind, places, gens, walls) {
  const representatives = new Map(places.map((p) => [p, liftsOf(p.point, walls)]));
  const namer = { kind, places, representatives };
  gens.forEach((g, i) => {
    for (const p of matches(namer, g)) {
      if (!corners.has(p.kind)) p.generator = i;
    }
  });
  return namer;
}

export function namesOf(namer, gens) {
  const names = gens.map((g) => {
    const type = g.what.type;
    let hits = matches(namer, g);
    // A paired side can split a mirror between its two corner labels.
    // In a two-corner chain both arcs have the same endpoints.
    if (type === 'mirror' && hits.length === 1 && corners.has(hits[0].kind)) {
      const chain = namer.places.filter((p) => corners.has(p.kind));
      if (chain.length === 2) hits = chain;
    }
    if (!hits.length) return wordName(type);
    const p = hits[0],
      q = type === 'mirror' && hits[1];
    const label =
      type === 'mirror' && !q && corners.has(p.kind)
        ? '∗'
        : type === 'slide'
          ? p.label.replace(/[⁺⁻]/, '')
          : p.label;
    const parts = [{ text: label, color: p.color }],
      ends = [p.id];
    if (q) {
      parts.push({ text: '–' }, { text: q.label, color: q.color });
      ends.push(q.id);
    }
    const icon =
      type === 'mirror' ? { shape: type, colors: q ? [p.color, q.color] : [p.color] } : placeIcon(p);
    return named(type, parts, icon, ends);
  });
  // Two independent translations, for instance, need distinct names
  // even when neither is on a labelled geodesic.
  return names.map((name, i) => {
    const group = names.filter((n) => n.label === name.label);
    if (group.length === 1) return name;
    const number = group.indexOf(names[i]) + 1;
    const suffix = name.ends.length ? '′'.repeat(number - 1) : ' ' + number;
    return named(name.kind, [...name.parts, { text: suffix }], name.icon, name.ends);
  });
}

const escape = (text) =>
  String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export function genIconHtml({ shape, colors = [], order }, cls = 'gen-symbol') {
  const color = (i) => escape(colors[i] || colors[0] || 'currentColor');
  const dot = (x, i) => '<circle cx="' + x + '" cy="10" r="3.3" fill="' + color(i) + '" stroke="none"/>';
  const polygon = () => {
    const n = Math.min(10, Math.max(3, order || 4));
    const points = Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n;
      return (10 + 7 * Math.sin(a)).toFixed(1) + ',' + (10 - 7 * Math.cos(a)).toFixed(1);
    });
    return '<polygon points="' + points.join(' ') + '"/>';
  };
  const symbol = {
    mirror: '<path d="M3 10H17" stroke="currentColor"/>' + dot(4, 0) + dot(16, 1),
    ideal: '<circle cx="10" cy="10" r="7" stroke-dasharray="3 3"/>',
    corner: '<path d="M3 16L10 4L17 16M6 11Q10 9 14 11"/>',
    mark: order === 2 ? '<path d="M3 10H17"/>' + dot(10, 0) : polygon(),
    slide: '<path d="M2 10H18M12 4L18 10L12 16"/>',
    glide: '<path d="M2 7H13L9 3M18 13H7L11 17"/>',
    turn: '<path d="M16 7A7 7 0 1 0 16 13M16 2V7H11"/>',
  };
  return (
    '<svg aria-hidden="true" class="' +
    escape(cls) +
    '" viewBox="0 0 20 20" fill="none" stroke="' +
    color(0) +
    '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    (symbol[shape] || symbol.turn) +
    '</svg>'
  );
}

export function genChipHtml({ icon, label, parts }) {
  const words =
    parts
      ?.map(({ text, color }) =>
        color ? '<span style="color:' + escape(color) + '">' + escape(text) + '</span>' : escape(text),
      )
      .join('') ?? escape(label);
  return '<span class="gen-chip">' + (icon ? genIconHtml(icon) : '') + '<span>' + words + '</span></span>';
}
