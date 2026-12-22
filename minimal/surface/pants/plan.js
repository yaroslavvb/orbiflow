// A cut plan is a list of pairs of pants, each a triple of ends. Labels
// follow the URL alphabet. f0 and k0 are the first cone point and mirror
// corner. c1 is the first cut, c1m and c1p the two ports of a handle, and
// f0t or c1t the reflected end of a doubled collar.
//
// The tag of a cut says what it bounds. o0 is the waist of a handle, c0 the
// neck of a mirror with corners, m0 a funnel or a plain mirror, h0 half a
// funnel and x0 a crosscap. a0 lies among corners. Other cuts have no tag.
const names = (letter, n) => Array.from({ length: n }, (_, i) => letter + i);
const round = (n) => Math.round(n * 1e5) / 1e5;
export function check(ok, detail) {
  if (!ok) throw Error('Invalid cut plan. ' + detail);
}

// Start with sides that touch a common incircle. Each vertex accounts for
// two equal arcs between adjacent contact points. The radius then gives the
// length of a cut directly, between the two lines that support it.
function polygonLengths(orders) {
  const weights = orders.map((m) => Math.cos(Math.PI / (2 * m)));
  const contacts = (x) => weights.reduce((sums, w) => [...sums, sums.at(-1) + 2 * Math.asin(w * x)], [0]);
  let low = 0,
    high = 1;
  for (let k = 0; k < 54; k++) {
    const x = (low + high) / 2;
    if (contacts(x).at(-1) > 2 * Math.PI) high = x;
    else low = x;
  }
  const angle = contacts(high);
  return (lo, hi) => 4 * Math.acosh(Math.max(1, Math.sin((angle[hi] - angle[lo]) / 2) / high));
}

function defaultPlan(signature) {
  const { orders, mirrors, handles, cross, funnels, halfFunnels, halfFunnelLayout } = signature;
  const borders = [...Array(funnels).fill([]), ...mirrors];
  const corners = borders.flat();
  const units = orders.length + handles + cross + borders.length;
  // One polygon, or a crown around one other end, is half of its double.
  const doubled = halfFunnels > 0 || (corners.length > 0 && units + handles < 3);
  const parts = [],
    cuts = [];
  const cones = names('f', orders.length);
  let k = 0,
    rank = 0;
  // The corners along each mirror, or each segment of an interrupted one.
  const rims = (halfFunnels ? halfFunnelLayout : borders).map((cs) => cs.map(() => 'k' + k++));
  // The default view starts from the piece numbered root, unless a central
  // plan has it start from the innermost one.
  const plan = { ...signature, corners, rims, doubled, parts, cuts, root: 0 };

  // Tagged cuts are numbered, except inside a collar of a larger surface.
  function cut(tag, length = 2.4, twist = 0) {
    const shown = tag && (doubled || tag[0] !== 'a');
    cuts.push({ tag, length: round(length), twist, rank: shown ? ++rank : 0 });
    return 'c' + cuts.length;
  }

  // Trade a run of ends for one cut, with a pair of pants at each junction.
  const joiner = (ends, split, divide = (lo, hi) => hi - 1) =>
    function join(lo = 0, hi = ends.length) {
      if (hi - lo === 1) return ends[lo];
      const mid = divide(lo, hi);
      const triple = [join(lo, mid), join(mid, hi), split(lo, hi)];
      parts.push(triple);
      return triple[2];
    };

  // Cut off a few ends one after another. Divide a longer list into thirds
  // around a central triple, then into halves. The order, including the
  // choice at an odd split, is part of the URL.
  function partition(ends, tag, length, few, halve = Math.ceil) {
    const n = ends.length,
      row = n <= few;
    const split = (lo, hi) => cut(tag, length(lo, hi));
    const join = joiner(ends, split, row ? undefined : (lo, hi) => halve((lo + hi) / 2));
    const marks = row ? [0, n - 2, n - 1, n] : [0, n / 3, (2 * n) / 3, n].map(Math.floor);
    parts.push([0, 1, 2].map((i) => join(marks[i], marks[i + 1])));
    return row ? 0 : parts.length - 1;
  }

  // Close the corners of a crown with its neck and the reflected neck. The
  // last cut is a quarter turn off the mirror.
  function collar(i, neck) {
    const n = rims[i].length;
    const leg = joiner(rims[i], (_, hi) => cut('a' + i, 2.4, hi === n ? 0.25 : 0));
    if (n) parts.push([neck, neck + 't', leg()]);
  }

  if (halfFunnels) {
    check(units === 1, 'Interrupted mirrors require one polygon.');
    const ends = rims.flatMap((rim, i) => [...rim, cut('h' + i)]);
    partition(ends, 'a0', () => 2.4, Infinity);
  } else if (units === 1) {
    plan.polygon = true;
    partition(rims[0], 'a0', polygonLengths(corners), 8);
  } else if (units === cones.length) {
    plan.root = partition(cones, '', polygonLengths(orders), 8);
  } else if (doubled) {
    // The other end is the neck. Two crowns share the neck of the first.
    const plain = rims.findIndex((rim) => !rim.length);
    const neck = cones[0] ?? cut(cross ? 'x0' : plain < 0 ? 'c0' : 'm' + plain);
    rims.forEach((_, i) => collar(i, neck));
    plan.root = parts.findIndex(([, twin]) => twin.endsWith('t'));
  } else if (units === 2 && !handles) {
    plan.tube = true;
    cut('');
    cuts[0].rank = 1;
  } else {
    const waists = names('o', handles).map((tag) => cut(tag, 2));
    const necks = rims.map((rim, i) => cut((rim.length ? 'c' : 'm') + i));
    const caps = names('x', cross).map((tag) => cut(tag));
    const links = waists.flatMap((waist, i) => {
      const ports = [waist + 'm', waist + 'p'];
      // Of only two units, the last handle joins the other directly.
      return units === 2 && i === handles - 1 ? ports : joiner(ports, () => cut('', 3.6))();
    });
    plan.root = partition([...links, ...cones, ...necks, ...caps], '', () => 3.6, 5, Math.floor);
    plan.central = handles && funnels && !cones.length && !corners.length && units <= 5;
    rims.forEach((_, i) => collar(i, necks[i]));
  }

  // List the features in groups that share a source of ink. In a larger
  // surface the corners along one mirror do. A handle shows both its ports.
  const alone = (list) => list.map((name) => [name]);
  const ports = names('o', handles).flatMap((waist) => [waist + 'm', waist + 'p']);
  const marked = cuts.map((q) => q.tag).filter((tag) => /^[mhx]/.test(tag));
  plan.legend = doubled
    ? alone([...cones, ...rims.flat(), ...marked])
    : [
        ...alone([...cones, ...ports]),
        ...rims.map((rim, i) => (rim.length ? rim : ['m' + i])),
        ...alone(names('x', cross)),
      ];
  return plan;
}

// Look up what each label stands for. The name of an end is independent of
// the numbering of cuts. Its kind is the feature it shows on the surface.
function resolve(plan) {
  const { orders, corners, cuts, funnels } = plan;
  function read(label) {
    const [, type, number, side] = /^(k(?=\d+$)|f(?=\d+t?$)|c)(\d+)([tmp]?)$/.exec(label) ?? [];
    check(type, 'Unknown end ' + label);
    const cut = type === 'c' && cuts[number - 1];
    check(cut || type !== 'c', 'Unknown cuff ' + label);
    const order = { f: orders, k: corners }[type]?.[number];
    const name = cut ? cut.tag + side : label;
    const kind = {
      f: 'cone',
      k: 'corner',
      m: parseInt(name.slice(1)) < funnels ? 'funnel' : 'mirror',
      h: 'halfFunnel',
      o: side === 'p' ? 'round' : 'port',
      x: 'cross',
    }[name[0]];
    return { label, type, number: +number, side, name, kind, order, cusp: order === Infinity, cut };
  }
  return { ...plan, parts: plan.parts.map((triple) => triple.map(read)) };
}

// A small plan writes each end as one base-36 digit. Cones count up from 0,
// cuts from a, corners back from z. A capital is the second side of a cut.
function encode({ parts, cuts, orders, corners, doubled, tube }) {
  const c = cuts
    .map(({ length, twist, rank, tag }) => [length, twist, rank].join('_') + (tag && '_' + tag))
    .join('/');
  if (tube) return { c };
  const long = doubled || orders.length > 10 || cuts.length + corners.length > 26;
  const spell = ({ type, number, side }) => {
    if (long) return type + number + side;
    const digit = { f: number, c: 9 + number, k: 35 - number }[type].toString(36);
    return side === 't' || side === 'p' ? digit.toUpperCase() : digit;
  };
  return { p: parts.map((triple) => triple.map(spell).join(long ? '-' : '')).join('.'), c };
}

function parseCuts(text) {
  check(typeof text === 'string', 'Expected lengths and twists.');
  if (!text) return [];
  return text.split(/[,/]/).map((row) => {
    const [l, t, v, tag = ''] = row.split('_');
    const length = round(+l),
      twist = round(+t),
      rank = +v;
    check(
      length >= 0.05 && length <= 13 && Math.abs(twist) <= 0.5 && rank >= 0 && Number.isSafeInteger(rank),
      'Check lengths, twists and visibility.',
    );
    check(!twist || !/^[mxh]/.test(tag), 'A boundary cannot carry a twist.');
    check(rank || !/^[mxhoc]/.test(tag), 'A marked boundary must be numbered.');
    return { length, twist, rank, tag };
  });
}

function parseParts(text, cuts) {
  check(typeof text === 'string', 'Expected a decomposition.');
  function read(digit) {
    const n = parseInt(digit, 36);
    check(!isNaN(n), 'Unknown label ' + digit);
    const cut = cuts[n - 10],
      capital = digit !== digit.toLowerCase();
    if (!cut) return n < 10 ? 'f' + n : 'k' + (35 - n);
    return 'c' + (n - 9) + (cut.tag[0] === 'o' ? (capital ? 'p' : 'm') : capital ? 't' : '');
  }
  return text.split('.').map((part) => (part.includes('-') ? part.split('-') : Array.from(part, read)));
}

function checkPieces({ parts, cuts, doubled }) {
  for (const triple of parts) {
    check(triple.length === 3, 'A piece needs three ends.');
    const [a, b] = triple;
    check(b.label === a.label + 't' || triple.every((e) => e.side !== 't'), 'Misplaced collar twin.');
  }
  cuts.forEach(({ tag, twist, rank }, i) => {
    if (/^[mxhoc]/.test(tag)) return;
    const name = 'c' + (i + 1);
    const sides = parts.flat().filter((e) => e.label === name);
    check(sides.length === 2, 'Each internal cut needs two sides.');
    if (!tag) return;
    check(doubled || !rank, 'Internal collar cuts are hidden.');
    // Mirrored half-cuffs must meet at their endpoints. A collar
    // ends in a reflected triple, offset by a quarter turn.
    const offset = parts.some(([, twin, leg]) => twin.side === 't' && leg.label === name) ? 0.5 : 0;
    check(Number.isInteger(2 * twist - offset), 'Twist breaks the mirror along ' + name + '.');
  });
}

// Read the parameters of a link over the default plan. The names of the
// ends must agree as a multiset. A re-pairing may change adjacency, never
// the number of ends or which boundary a collar belongs to.
export function planFor(signature, { p, c, e }) {
  const original = resolve(defaultPlan(signature)),
    usual = encode(original);
  check(e == null, 'A flat metric cannot be used here.');
  if (p == null && c == null) return { ...original, parameters: usual };
  p ??= usual.p;
  c ??= usual.c;
  const cuts = parseCuts(c),
    labels = p == null ? [] : parseParts(p, cuts);
  const bag = (key, list) => String(list.map((x) => x[key]).sort());
  check(bag('tag', cuts) === bag('tag', original.cuts), 'Cut labels do not match this surface.');
  if (original.tube)
    check(!labels.length && !cuts[0].twist && cuts[0].rank === 1, 'A tube has only a length.');
  const plan = resolve({ ...original, cuts, parts: labels });
  check(
    bag('name', plan.parts.flat()) === bag('name', original.parts.flat()),
    'The ends do not match this signature.',
  );
  if (!plan.tube) checkPieces(plan);
  const saved = encode(plan);
  const normalized = c.replaceAll(',', '/').replace(/-?\d+\.\d+/g, (v) => round(+v));
  check(p === saved.p && normalized === saved.c, 'Use canonical parameters.');
  if (p !== usual.p && !plan.doubled) Object.assign(plan, { root: 0, central: false });
  return { ...plan, parameters: saved };
}
