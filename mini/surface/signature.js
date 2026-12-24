// Read a symbol in Conway's notation and add up its cost, which tells the geometry. A
// cone costs 1−1/n and a mirror corner half as much. A cusp is the n → infinity limit.

// A symbol can be right and ask for more than numbers can hold.
export const tooLarge = () => Error('This surface is too large for Orbiflow Mini.');

function ordersOf(s) {
  const pieces = /[.,]/.test(s) ? s.split(/[.,]/) : s.match(/\(\d+\)|./g) || [];
  return pieces.map((piece) => {
    if (piece === 'i') return Infinity;
    const n = piece.replace(/^\((.*)\)$/, '$1');
    if (!/^([2-9]|[1-9]\d)$/.test(n)) throw Error('Expected orders 2–99 or ∞.');
    return +n;
  });
}
const token = (ns) =>
  ns.map((n) => (n === Infinity ? 'i' : n)).join(ns.some((n) => n >= 10 && isFinite(n)) ? '.' : '');
const defect = (ns) => ns.reduce((a, n) => a + 1 - 1 / n, 0);
export function parseSignature(text) {
  if (typeof text !== 'string' || !text.trim()) throw Error('Enter an orbifold signature.');
  const s = text
    .toLowerCase()
    .replace(/\s/g, '')
    .replace(/[∗⋆★＊s]/g, '*')
    .replace(/[○◯°]/g, 'o')
    .replace(/[×✕]/g, 'x')
    .replace(/∞/g, 'i')
    .replace(/\|/g, '_');
  if (s.length > 320) throw Error('Signature is too long.');
  if (/[.•·]$/.test(s)) throw Error('Rosettes are available in the full Orbiflow viewer.');
  if (s === '*238c') throw Error('Special colorings are available in the full Orbiflow viewer.');
  const count = (letter) => s.split(letter).length - 1;
  const handles = count('o');
  const cross = count('x');
  const funnels = count('f');
  const [prefix, ...chunks] = s.replace(/[ox]/g, '').split('*');
  const orders = ordersOf(s === '1' ? '' : prefix.replaceAll('f', ''));
  const interrupted = s.includes('_');
  if (interrupted && (!chunks.length || chunks.slice(0, -1).some((t) => !t.endsWith('_'))))
    throw Error('Separate mirror segments with | followed by *.');
  const segments = chunks.map((t) => ordersOf(t.replace(/_$/, '')));
  const corners = segments.flat();
  const mirrors = interrupted ? 1 : segments.length;
  const halfFunnels = interrupted ? segments.length : 0;
  const spell = (word) =>
    'o'.repeat(handles) +
      word(orders) +
      'f'.repeat(funnels) +
      segments.map((m) => '*' + word(m)).join(interrupted ? '_' : '') +
      'x'.repeat(cross) || '1';
  const sig = spell(token);
  const type = spell((ns) => 'n'.repeat(ns.length));
  const cost =
    2 * handles + cross + funnels + mirrors + halfFunnels / 2 + defect(orders) + defect(corners) / 2;
  const kind = !funnels && Math.abs(cost - 2) < 1e-10 ? 'E' : cost < 2 ? 'S' : 'H';
  if (kind !== 'H' && (halfFunnels || funnels)) throw Error('Funnels require a hyperbolic surface.');
  if (sig === 'if') throw Error('A tube from a cusp to a funnel is not available.');
  // Without funnels exactly 24 symbols cost two, the seventeen wallpaper groups and,
  // with an infinite order among them, the seven friezes.
  const points = [...orders, ...corners];
  if (kind === 'E' && points.includes(Infinity))
    throw Error('Friezes are available in the full Orbiflow viewer.');
  // A sphere or a disc cannot have one special point, or two unequal ones.
  if (kind === 'S' && /^\*?nn?$/.test(type) && points[0] !== points[1])
    throw Error('This orbifold has no constant-curvature tiling.');
  return { sig, type, kind, cost, orders, corners, segments, mirrors, handles, cross, funnels, halfFunnels };
}
