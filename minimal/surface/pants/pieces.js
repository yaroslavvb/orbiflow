// A hyperbolic pair of pants is two copies of a generalized triangle.
// An ordinary vertex is a cone, an ideal vertex is a cusp, and a vertex
// outside the disc is replaced by its polar line, the geodesic cuff.
// Work in the hyperboloid throughout, with line normals pointing out.
import { apply, compose, cross, flip, horo, mul, ORIGIN, sum, times, transpose } from '../../math.js';
import { check } from './plan.js';
import { H, inverse, slide } from './plane.js';

const opposite = (v) => times(-1, v);
const dual = ([x, y, z]) => [x, y, -z];
const perpendicular = (a, b) => dual(cross(a, b));
const frame = (p, t) => transpose([...t, ...perpendicular(p, t), ...p]);
const reflection = (n) => H.reflect(dual(n));
const halfTurn = flip(-1, -1);

// Measure half a cone angle or half a cuff by its cosine and sine.
function measure(end) {
  const { cut, order, cusp } = end;
  const a = cut ? cut.length / 2 : Math.PI / order;
  return {
    ...end,
    c: cut ? Math.cosh(a) : order === 2 ? 0 : Math.cos(a),
    s: cut ? Math.sinh(a) : cusp ? 1 : Math.sin(a),
  };
}

// Put the seam joining ends 0 and 1 on y=0 with its midpoint at the
// origin. From <n_i,n_j> = -c_k for the outward unit normals, solve for
// their x and z components. For a cusp measure up to a unit horocycle.
function normals([a, b, c]) {
  const u = (a.c * b.c + c.c) / (a.s * b.s);
  const distance =
    a.cusp || b.cusp ? Math.log(2 * u) : !a.cut !== !b.cut ? Math.asinh(u) : Math.acosh(Math.max(u, 1));
  const d = distance / 2,
    x = Math.cosh(d),
    z = Math.sinh(d);
  function oblique(e, direction) {
    if (e.cusp) return [(direction * Math.exp(d)) / 2, 1, Math.exp(d) / 2];
    return [direction * e.s * (e.cut ? z : x), e.c, e.s * (e.cut ? x : z)];
  }
  return [oblique(b, 1), oblique(a, -1), [0, -1, 0]];
}

// At a genuine corner the two adjacent lines intersect. Otherwise a cap
// leads from the incoming line to the outgoing one in half a lap. Its axis
// is the frame at the start, with tangent -incoming, and its middle the frame
// halfway along.
function corner(e, incoming, outgoing) {
  const back = opposite(incoming);
  if (e.cut) {
    const p = times(1 / e.s, sum(outgoing, times(e.c, incoming)));
    const q = times(1 / e.s, sum(incoming, times(e.c, outgoing)));
    const middle = frame(H.norm(sum(incoming, outgoing)), H.norm(sum(outgoing, back)));
    return { ...e, axis: frame(p, back), middle, inside: apply(middle, [0, 1, 0]), vertices: [p, q] };
  }
  if (e.cusp) {
    // The common null direction has scale fixed by the half-lap length
    // 1/2. Project a finite point to <p,tip>=-1 along this direction.
    const tip = times(2, sum(incoming, outgoing));
    const u = times(1 / tip[2], sum(ORIGIN, times(incoming[2], incoming)));
    const p = sum(u, times((1 + H.form(u, u)) / 2, tip));
    const axis = frame(p, back);
    const q = apply(mul(axis, horo(0.5)), ORIGIN);
    const vertices = [p, q].map((v) => sum(times(0.5, v), times(0.75, tip)));
    return { ...e, axis, middle: mul(axis, horo(0.25)), tip, vertices };
  }
  return { ...e, vertices: [H.norm(perpendicular(outgoing, incoming))] };
}

// Two half-turns squeeze a flat piece onto a segment. A twin closes a
// collar with the reflection of its neck. The core lies outside all collars.
function piece(triple, id) {
  const marks = triple.map(measure);
  if (marks.every((e) => e.order) && marks.reduce((s, e) => s + 1 / e.order, 0) >= 1 - 1e-12)
    throw Error('Invalid cone angles for a hyperbolic triangle.');
  const seams = normals(marks);
  const ends = marks.map((e, i) => corner(e, seams[(i + 1) % 3], seams[(i + 2) % 3]));
  const vertices = ends.flatMap((e) => e.vertices);
  const twin = ends[1].side === 't';
  const self = {
    id,
    ends,
    seams,
    sides: [...seams, ...ends.filter((e) => e.cut).map((e) => opposite(e.inside))],
    vertices,
    center: H.norm(vertices.reduce(sum)),
    flat: ends.filter((e) => e.order === 2).length === 2,
    twin,
    core: !twin && ends.every((e) => e.kind !== 'corner'),
  };
  for (const e of ends) e.piece = self;
  return self;
}

// Measure distances in turns around a cuff. Each sheet holds half a turn.
// Two of the same hand meet after a half-turn about the middle, two of
// opposite hands after a flip. A twist slides them past each other, so a
// sheet can border both of the other piece. Count only positive overlaps.
function sew(a, b) {
  const { twist, length } = a.cut,
    start = 0.5 + twist;
  const across = (offset, turn) => compose(a.middle, slide(offset * length), turn, inverse(b.middle));
  a.other = b.piece;
  a.bridge = across(start - 0.5, halfTurn);
  for (const hand of [1, -1])
    a[hand] = [1, -1].flatMap((other) => {
      const [target, turn] = other === hand ? [0.5, halfTurn] : [0, flip(1, -1)];
      const s = hand * start,
        offset = s + Math.round(target - s) - target;
      if (Math.abs(offset) >= 0.5 - 1e-10) return [];
      return { piece: b.piece, hand: other, map: across(offset, turn), edge: a };
    });
}

// All steps off one sheet of a piece, over the seams and then the cuffs.
// Nothing lies beyond a funnel, and a cone has no cuff.
function steps(piece, hand) {
  const { seams, ends } = piece,
    back = -hand;
  function over(edge) {
    const { kind, middle, side } = edge;
    if (kind === 'mirror') return { piece, hand, map: reflection(edge.inside) };
    if (kind === 'cross') return { piece, hand: back, map: compose(middle, halfTurn, inverse(middle)) };
    if (side !== 't') return edge[hand] ?? [];
    return (ends[0][hand] ?? []).map((step) => ({ ...step, map: mul(flip(-1, 1), step.map), edge }));
  }
  return [...seams.map((n) => ({ piece, hand: back, map: reflection(n) })), ...ends.flatMap(over)];
}

// The gluing graph. piece[1] and piece[-1] hold the steps off its front and
// its back, end[1] and end[-1] those across one sewn cuff.
export function assemble({ parts, cuts }) {
  const pieces = parts.map(piece),
    ends = pieces.flatMap((p) => p.ends);
  for (const cut of cuts) {
    const [a, b] = ends.filter((e) => e.cut === cut && e.side !== 't');
    if (b) {
      sew(a, b);
      sew(b, a);
    }
  }
  for (const p of pieces) for (const hand of [1, -1]) p[hand] = steps(p, hand);
  return pieces;
}

export const endNamed = (pieces, name) => pieces.flatMap((p) => p.ends).find((e) => e.name === name);

// Carry a value over the glued pieces, breadth first. The order of the ends
// of a piece chooses between shortest paths, a convention of saved views.
function spread(start, value, across) {
  const found = new Map([[start, value]]);
  for (const [piece, v] of found)
    for (const end of piece.ends)
      if (end.other && !found.has(end.other)) found.set(end.other, across(v, end));
  return found;
}

// One lift of each piece.
export function placements(pieces, start, map) {
  const lifts = spread(start, map, (m, end) => mul(m, end.bridge));
  check(lifts.size === pieces.length, 'Some pieces are disconnected.');
  return lifts;
}

// The first piece from which every other is reached in the fewest steps.
export function innermost(pieces) {
  const reach = (piece) => Math.max(...spread(piece, 0, (n) => n + 1).values());
  return pieces.toSorted((a, b) => reach(a) - reach(b))[0];
}
