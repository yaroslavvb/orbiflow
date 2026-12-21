// A cut plan is a list of triples, each describing a pair of pants.
// Use the explicit URL alphabet internally. f0 and k0 are the first point
// and corner. c1 is the first cuff, c1m/c1p its two marked handle ports,
// and t denotes the reflected end of a doubled collar.
const series = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const round = (n) => Math.round(n * 1e5) / 1e5;
const fail = (detail) => {
  throw Error('Invalid cut plan. ' + detail);
};
const compare = (a, b) => a.slice().sort().join() === b.slice().sort().join();

// Start pure polygons with a common incircle. Each vertex accounts for
// two equal arcs between adjacent contact points. After solving for the
// radius we can measure a cut directly between the two supporting lines.
function polygonLengths(orders) {
  const weights = orders.map((m) => Math.cos(Math.PI / (2 * m)));
  const arcs = (scale) => weights.map((w) => 2 * Math.asin(w * scale));
  let a = 0,
    b = 1;
  for (let k = 0; k < 54; k++) {
    const x = (a + b) / 2;
    if (arcs(x).reduce((u, v) => u + v) > 2 * Math.PI) b = x;
    else a = x;
  }
  const angle = [0];
  for (const d of arcs(b)) angle.push(angle.at(-1) + d);
  return (lo, hi) => 4 * Math.acosh(Math.max(1, Math.sin((angle[hi] - angle[lo]) / 2) / b));
}

// Join consecutive blocks around one central triple on large surfaces.
// The order, including the choice at an odd split, is part of the URL.
function partition(parts, ends, split, threshold, lean = false) {
  const n = ends.length;
  if (n < 3) fail('A pair of pants requires three ends.');
  if (n <= threshold) {
    let head = ends[0];
    for (let j = 1; j < n - 2; j++) {
      const tail = split(0, j + 1);
      parts.push([head, ends[j], tail]);
      head = tail;
    }
    parts.push([head, ...ends.slice(-2)]);
    return 0;
  }
  function branch(i, j) {
    if (j - i === 1) return ends[i];
    const mid = (lean ? Math.floor : Math.ceil)((i + j) / 2);
    const triple = [branch(i, mid), branch(mid, j), split(i, j)];
    parts.push(triple);
    return triple[2];
  }
  const thirds = series(3, (i) => branch(Math.floor((i * n) / 3), Math.floor(((i + 1) * n) / 3)));
  return parts.push(thirds) - 1;
}

function defaultPlan(signature) {
  const {
    orders = [],
    mirrors = [],
    handles = 0,
    cross = 0,
    funnels = 0,
    halfFunnels = 0,
    halfFunnelLayout,
  } = signature;
  const borders = [...series(funnels, () => []), ...mirrors];
  const corners = borders.flat();
  const cones = orders.map((_, i) => 'f' + i);
  const rim = corners.map((_, i) => 'k' + i);
  const size = cones.length + 2 * handles + cross + borders.length;
  const parts = [],
    cuts = [];
  const shape = {
    orders,
    corners,
    borders,
    funnels,
    halfFunnels,
    handles,
    cross,
    parts,
    cuts,
    root: 0,
    doubled: (size < 3 && !!corners.length) || !!halfFunnels,
  };
  let rank = 0;
  function cut(tag = '', length = 2.4, twist = 0, show = !!tag) {
    cuts.push({ tag, length: round(length), twist, rank: show ? ++rank : 0 });
    return 'c' + cuts.length;
  }
  function boundary(i) {
    return cut((borders[i].length ? 'c' : 'm') + i);
  }
  let index = 0;
  function collar(i, neck) {
    let end = rim[index++];
    const count = borders[i].length;
    for (let j = 1; j < count; j++) {
      const leg = cut('a' + i, 2.4, j + 1 === count ? 0.25 : 0, shape.doubled);
      parts.push([end, rim[index++], leg]);
      end = leg;
    }
    return parts.push([neck, neck + 't', end]) - 1;
  }
  if (halfFunnels) {
    if (funnels || handles || cross || orders.length) fail('Interrupted mirrors require one polygon.');
    let k = 0,
      h = 0;
    const layout = halfFunnelLayout?.length
      ? halfFunnelLayout.flatMap((part) => [...part, '|'])
      : [...corners, ...Array(halfFunnels).fill('|')];
    const ends = layout.map((x) => (x === '|' ? cut('h' + h++) : rim[k++]));
    partition(parts, ends, () => cut('a0'), Infinity);
    shape.polygon = true;
  } else if (size === 2 && funnels && !corners.length && !cones.length) {
    shape.tube = cross ? 'fx' : funnels === 2 ? 'ff' : 'f*';
    cut('', 2.4, 0, true);
  } else if (size === cones.length || size === 1) {
    shape.polygon = !cones.length;
    const metric = polygonLengths(shape.polygon ? corners : orders);
    shape.root = partition(
      parts,
      shape.polygon ? rim : cones,
      (lo, hi) => cut(shape.polygon ? 'a0' : '', metric(lo, hi)),
      8,
    );
  } else if (shape.doubled) {
    const crowns = borders.map((cs, i) => (cs.length ? i : -1)).filter((i) => i >= 0);
    const neck = cones[0] ?? (cross ? cut('x0') : boundary(crowns.length === 2 ? 0 : 1 - crowns[0]));
    shape.root = collar(crowns[0], neck);
    if (crowns.length === 2) collar(crowns[1], neck);
  } else {
    const ports = series(handles, (i) => {
      const waist = cut('o' + i, 2);
      return [waist + 'm', waist + 'p'];
    });
    const necks = borders.map((_, i) => boundary(i));
    const loose = [...cones, ...necks, ...series(cross, (i) => cut('x' + i))];
    const bridge = () => cut('', 3.6);
    if (ports.length + loose.length === 2) {
      if (ports.length === 1) parts.push([...ports[0], loose[0]]);
      else {
        const link = bridge();
        parts.push([...ports[0], link], [link, ...ports[1]]);
      }
    } else {
      const units = ports
        .map((pair) => {
          const link = bridge();
          parts.push([...pair, link]);
          return link;
        })
        .concat(loose);
      shape.root = partition(parts, units, bridge, 5, true);
      shape.central = handles && funnels && !cones.length && !corners.length && units.length <= 5;
    }
    borders.forEach((cs, i) => {
      if (cs.length) collar(i, necks[i]);
    });
  }
  return shape;
}

export function readEnd(label) {
  const [, type, number, side] = /^([fkc])(\d+)([tmp]?)$/.exec(label) || [];
  if (!type || (side && type === 'k') || (type === 'f' && side && side !== 't')) fail('Unknown end ' + label);
  return { type, number: +number, side };
}

function encode({ parts, cuts, orders, corners, doubled, tube }) {
  const c = cuts.map((q) => [q.length, q.twist, q.rank, q.tag].filter((v) => v !== '').join('_')).join('/');
  if (tube) return { c };
  const long = doubled || orders.length > 10 || cuts.length + corners.length > 26;
  const token = (word) => {
    const { type, number, side } = readEnd(word);
    if (long) return type + number + side;
    if (type === 'f') return String(number);
    if (type === 'k') return String.fromCharCode(122 - number);
    return String.fromCharCode((side === 't' || side === 'p' ? 64 : 96) + number);
  };
  return { p: parts.map((triple) => triple.map(token).join(long ? '-' : '')).join('.'), c };
}

function parseCuts(text) {
  if (typeof text !== 'string') fail('Expected lengths and twists.');
  if (!text) return [];
  return text.split(/[,/]/).map((row) => {
    const [l, t, v, tag = ''] = row.split('_');
    const length = round(Number(l)),
      twist = round(Number(t)),
      rank = Number(v);
    if (
      !(length >= 0.05 && length <= 13 && Math.abs(twist) <= 0.5 && rank >= 0 && Number.isSafeInteger(rank))
    )
      fail('Check lengths, twists and visibility.');
    if (/^[mxh]/.test(tag) && twist) fail('A boundary cannot carry a twist.');
    if (/^[mxhoc]/.test(tag) && !rank) fail('A marked boundary must be numbered.');
    return { length, twist, rank, tag };
  });
}

function parseParts(text, cuts) {
  if (typeof text !== 'string') fail('Expected a decomposition.');
  const short = (ch) => {
    if (/^\d$/.test(ch)) return 'f' + ch;
    if (!/^[a-z]$/i.test(ch)) fail('Unknown label ' + ch);
    const i = ch.toLowerCase().charCodeAt(0) - 96,
      row = cuts[i - 1];
    if (!row) return 'k' + (26 - i);
    const upper = ch !== ch.toLowerCase();
    const suffix = row.tag[0] === 'o' ? (upper ? 'p' : 'm') : upper ? 't' : '';
    return 'c' + i + suffix;
  };
  return text.split('.').map((part) => (part.includes('-') ? part.split('-') : Array.from(part, short)));
}

// Check the marked ends as a multiset. A re-pairing may change adjacency,
// never the number of ports or which boundary a collar belongs to.
function validate(plan, original) {
  const { cuts, parts } = plan;
  const marks = (p) => p.cuts.map((q) => q.tag);
  if (!compare(marks(plan), marks(original))) fail('Cut labels do not match this surface.');
  if (plan.tube) {
    if (parts.length || cuts[0].twist || cuts[0].rank !== 1) fail('A tube has only a length.');
    return;
  }
  const counts = ({ parts, cuts }) =>
    parts.flat().map((word) => {
      const { type, number, side } = readEnd(word);
      if (type !== 'c') return word;
      const cut = cuts[number - 1];
      if (!cut) fail('Unknown cuff ' + word);
      return 'c:' + cut.tag + ':' + side;
    });
  if (!compare(counts(plan), counts(original))) fail('The ends do not match this signature.');
  parts.forEach((triple) => {
    if (triple.length !== 3) fail('A piece needs three ends.');
    if (triple.some((e) => e.endsWith('t')) && triple[1] !== triple[0] + 't') fail('Misplaced collar twin.');
  });
  const labels = parts.flat();
  cuts.forEach((q, i) => {
    const name = 'c' + (i + 1);
    const count = labels.filter((x) => x === name).length;
    if (!/^[mxhoc]/.test(q.tag) && count !== 2) fail('Each internal cut needs two sides.');
    if (q.tag[0] === 'a') {
      if (!plan.doubled && q.rank) fail('Internal collar cuts are hidden.');
      // Mirrored half-cuffs must meet at their endpoints. A collar
      // ends in a reflected triple, offset by a quarter turn.
      const top = parts.some(([, b, c]) => b.endsWith('t') && c === name);
      if (!Number.isInteger(2 * q.twist - (top ? 0.5 : 0)))
        fail('Twist breaks the mirror along ' + name + '.');
    }
  });
}

export function planFor(signature, input) {
  const original = defaultPlan(signature);
  const defaults = encode(original);
  let plan = original;
  if (input.e != null) fail('A flat metric cannot be used here.');
  if (input.p != null || input.c != null) {
    const p = input.p ?? defaults.p,
      c = input.c ?? defaults.c;
    const cuts = parseCuts(c);
    const parts = p == null ? [] : parseParts(p, cuts);
    plan = { ...original, cuts, parts };
    validate(plan, original);
    const saved = encode(plan);
    const normalized = c.replaceAll(',', '/').replace(/-?\d+\.\d+/g, (v) => String(round(+v)));
    if (p !== saved.p || normalized !== saved.c) fail('Use canonical parameters.');
    if (p !== defaults.p && !plan.doubled) {
      plan.root = 0;
      plan.central = false;
    }
  }
  // For funnels this is the bending of the compact core.
  const area = 2 * Math.PI * (signature.cost - 2);
  return { ...plan, area, spec: { sig: input.sig, ...encode(plan) } };
}
