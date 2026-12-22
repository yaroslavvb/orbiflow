// Conway notation. The defect contributed by a cone is 1−1/n, half
// as much at a mirror corner. A cusp is the n → infinity limit.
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
  const handles = count('o'),
    cross = count('x'),
    funnels = count('f');
  const [prefix, ...chunks] = s.replace(/[ox]/g, '').split('*');
  const orders = ordersOf(s === '1' ? '' : prefix.replaceAll('f', ''));
  const interrupted = s.includes('_');
  if (interrupted && (!chunks.length || chunks.slice(0, -1).some((t) => !t.endsWith('_'))))
    throw Error('Separate mirror segments with | followed by *.');
  const segments = chunks.map((t) => ordersOf(interrupted ? t.replace(/_$/, '') : t));
  const halfFunnelLayout = interrupted ? segments : [],
    halfFunnels = halfFunnelLayout.length;
  const mirrors = interrupted ? [segments.flat()] : segments;
  const spell = (word) =>
    'o'.repeat(handles) +
      word(orders) +
      'f'.repeat(funnels) +
      segments.map((m) => '*' + word(m)).join(interrupted ? '_' : '') +
      'x'.repeat(cross) || '1';
  const sig = spell(token),
    type = spell((ns) => 'n'.repeat(ns.length));
  const cost =
    2 * handles +
    cross +
    funnels +
    halfFunnels / 2 +
    defect(orders) +
    mirrors.reduce((v, m) => v + 1 + defect(m) / 2, 0);
  const kind = !funnels && Math.abs(cost - 2) < 1e-10 ? 'E' : cost < 2 ? 'S' : 'H';
  if (kind !== 'H' && (halfFunnels || funnels)) throw Error('Funnels require a hyperbolic surface.');
  // Exactly 24 symbols cost two: the seventeen wallpaper groups and, with
  // an infinite order among them, the seven friezes.
  const points = [orders, mirrors].flat(2);
  if (kind === 'E' && points.includes(Infinity))
    throw Error('Friezes are available in the full Orbiflow viewer.');
  // A sphere or a disc cannot have one special point, or two unequal ones.
  if (kind === 'S' && /^\*?nn?$/.test(type) && points[0] !== points[1])
    throw Error('This orbifold has no constant-curvature tiling.');
  return { sig, type, kind, cost, orders, mirrors, cross, handles, funnels, halfFunnels, halfFunnelLayout };
}
