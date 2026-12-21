// Conway notation. The defect contributed by a cone is 1−1/n, half
// as much at a mirror corner. A cusp is the n → infinity limit.
export const friezes = ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'];
export const wallpaper = '333 442 632 2222 o ** *x xx 22* 22x *2222 2*22 *632 *442 4*2 *333 3*3'.split(' ');
export const orderLabel = (n) => (n === Infinity ? '∞' : String(n));

function ordersOf(s) {
  const pieces = /[.,]/.test(s) ? s.split(/[.,]/) : s.match(/\(\d+\)|./g) || [];
  return pieces.map((t) => {
    if (t === 'i') return Infinity;
    if (t.startsWith('(') && t.endsWith(')')) t = t.slice(1, -1);
    if (!/^\d{1,2}$/.test(t) || +t < 2 || t[0] === '0') throw Error('Expected orders 2–99 or ∞.');
    return +t;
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
  if (friezes.includes(s)) throw Error('Friezes are available in the full Orbiflow viewer.');
  const count = (letter) => s.split(letter).length - 1;
  const handles = count('o'),
    cross = count('x'),
    funnels = count('f');
  const clean = s.replace(/[ox]/g, '');
  const chunks = clean.split('*'),
    prefix = chunks.shift();
  const orders = ordersOf(s === '1' ? '' : prefix.replaceAll('f', ''));
  const interrupted = s.includes('_');
  if (interrupted && (!chunks.length || chunks.slice(0, -1).some((t) => !t.endsWith('_'))))
    throw Error('Separate mirror segments with | followed by *.');
  const segments = chunks.map((t) => ordersOf(interrupted ? t.replace(/_$/, '') : t));
  const halfFunnelLayout = interrupted ? segments : [],
    halfFunnels = halfFunnelLayout.length;
  const mirrors = interrupted ? [segments.flat()] : segments;
  const sig =
    'o'.repeat(handles) +
      token(orders) +
      'f'.repeat(funnels) +
      segments.map((m) => '*' + token(m)).join(interrupted ? '_' : '') +
      'x'.repeat(cross) || '1';
  const cost =
    2 * handles +
    cross +
    funnels +
    halfFunnels / 2 +
    defect(orders) +
    mirrors.reduce((v, m) => v + 1 + defect(m) / 2, 0);
  const kind = Math.abs(cost - 2) < 1e-10 ? (funnels ? 'H' : 'E') : cost < 2 ? 'S' : 'H';
  if (kind !== 'H' && (halfFunnels || funnels)) throw Error('Funnels require a hyperbolic surface.');
  if (
    kind === 'E' &&
    !wallpaper.includes(sig) &&
    !wallpaper.includes(
      token([...orders].sort((a, b) => b - a)) +
        mirrors.map((m) => '*' + token([...m].sort((a, b) => b - a))).join(''),
    )
  )
    throw Error('Friezes are available in the full Orbiflow viewer.');
  if (kind === 'S') {
    const n = orders.length ? orders : mirrors[0] || [];
    if (
      (!mirrors.length || !orders.length) &&
      !cross &&
      (n.length === 1 || (n.length === 2 && n[0] !== n[1]))
    )
      throw Error('This orbifold has no constant-curvature tiling.');
  }
  return { sig, kind, cost, orders, mirrors, cross, handles, funnels, halfFunnels, halfFunnelLayout };
}
