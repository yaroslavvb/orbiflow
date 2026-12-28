// Read a symbol in Conway's notation and add up its cost, which tells the geometry. A
// cone costs 1−1/n and a mirror corner half as much. A cusp is the n → infinity limit.

// A symbol can be right and ask for more than numbers can hold.
export const tooLarge = () => Error('This surface is too large for Orbiflow Mini.');

// No order is 1 or 0, so these digits are always part of a longer one.
function ordersOf(s) {
  const pieces = /[.,]/.test(s) ? s.replace(/^\./, '').split(/[.,]/) : s.match(/\(\d+\)|1\d|\d0|./g) || [];
  return pieces.map((piece) => {
    if (piece === 'i') return Infinity;
    const n = piece.replace(/^\((.*)\)$/, '$1');
    if (!/^([2-9]|[1-9]\d)$/.test(n)) throw Error('Expected orders 2–99 or ∞.');
    return +n;
  });
}
// Where one of them has two digits there are dots between them, and before one that is alone.
function token(ns) {
  const dot = ns.some((n) => n > 9 && isFinite(n)) ? '.' : '';
  return (ns.length > 1 ? '' : dot) + ns.map((n) => (n === Infinity ? 'i' : n)).join(dot);
}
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
    .replace(/[•·]$/, '.')
    .replace(/^(\*?)1\.$/, '$1.')
    .replace(/\|/g, '_');
  if (s.length > 320) throw Error('Signature is too long.');
  if (s === '*238c') throw Error('Special colorings are available in the full Orbiflow viewer.');
  const [handles, cross, funnels] = ['o', 'x', 'f'].map((letter) => s.split(letter).length - 1);
  // A dot at the end makes a rosette.
  const [, body, dot] = s.match(/^(.*?)(\.?)$/);
  const [prefix, ...chunks] = body.replace(/[ox]/g, '').split('*');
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
      'x'.repeat(cross) +
      dot || '1';
  const sig = spell(token);
  const type = spell((ns) => 'n'.repeat(ns.length));
  const cost =
    2 * handles + cross + funnels + mirrors + halfFunnels / 2 + defect(orders) + defect(corners) / 2;
  const kind = !funnels && Math.abs(cost - 2) < 1e-10 ? 'E' : cost < 2 ? 'S' : 'H';
  if (kind !== 'H' && (halfFunnels || funnels)) throw Error('Funnels require a hyperbolic surface.');
  if (sig === 'if') throw Error('A tube from a cusp to a funnel is not available.');
  // A sphere or a disc cannot have one special point, or two unequal ones. A rosette has one at most.
  const points = [...orders, ...corners];
  if (dot && !/^\*?(\.\d)?\d?\.$/.test(sig)) throw Error('Only symbols like 5• and ∗5• end in a dot.');
  if (kind === 'S' && /^\*?nn?$/.test(type) && points[0] !== points[1])
    throw Error('This orbifold has no constant-curvature tiling.');
  return { sig, type, kind, cost, orders, corners, segments, mirrors, handles, cross, funnels, halfFunnels };
}
