// Build pairs of pants and sew them together. Each is two copies of a generalized
// triangle. An ordinary vertex is a cone, an ideal vertex is a cusp, and a vertex
// outside the disc is replaced by its polar line, the geodesic cuff. Work in the
// hyperboloid throughout. Here a line is the direction across it, pointing out, which
// moves like a point does. `dual` gives its covector.
import { apply, compose, cross, flip, horo, mul, ORIGIN, sum, times, transpose } from '../../math.js';
import { H, dual, inverse, slide } from './plane.js';

const opposite = (v) => times(-1, v);
const perpendicular = (a, b) => dual(cross(a, b));
const tangent = (p, t) => transpose([...t, ...perpendicular(p, t), ...p]);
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
  const d = distance / 2;
  const x = Math.cosh(d);
  const z = Math.sinh(d);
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
function cap(e, incoming, outgoing) {
  const back = opposite(incoming);
  if (e.cut) {
    const p = times(1 / e.s, sum(outgoing, times(e.c, incoming)));
    const q = times(1 / e.s, sum(incoming, times(e.c, outgoing)));
    const middle = tangent(H.norm(sum(incoming, outgoing)), H.norm(sum(outgoing, back)));
    return { ...e, axis: tangent(p, back), middle, inside: apply(middle, [0, 1, 0]), vertices: [p, q] };
  }
  if (e.cusp) {
    // The common null direction has scale fixed by the half-lap length
    // 1/2. Project a finite point to <p,tip>=-1 along this direction.
    const tip = times(2, sum(incoming, outgoing));
    const u = times(1 / tip[2], sum(ORIGIN, times(incoming[2], incoming)));
    const p = sum(u, times((1 + H.form(u, u)) / 2, tip));
    const axis = tangent(p, back);
    const q = apply(mul(axis, horo(0.5)), ORIGIN);
    const vertices = [p, q].map((v) => sum(times(0.5, v), times(0.75, tip)));
    return { ...e, axis, middle: mul(axis, horo(0.25)), tip, vertices };
  }
  return { ...e, vertices: [H.norm(perpendicular(outgoing, incoming))] };
}

// Two half-turns squeeze a flat piece onto a segment. A twin closes a
// collar with the reflection of its neck. The core lies outside all collars.
function pieceOf(triple, id) {
  const marks = triple.map(measure);
  const seams = normals(marks);
  const ends = marks.map((e, i) => cap(e, seams[(i + 1) % 3], seams[(i + 2) % 3]));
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
// opposite hands after a flip. A twist of a quarter turn slides them past each
// other, so that a sheet borders both of the other piece. Without one it meets
// the second in a point. The bridge leads from front to front.
function sew(a, b) {
  const { twist, length } = a.cut;
  for (const hand of [1, -1])
    a[hand] = [1, -1].flatMap((other) => {
      const [offset, turn] = other === hand ? [twist, halfTurn] : [twist - 0.5, flip(1, -1)];
      if (offset === -0.5) return [];
      const map = compose(a.middle, slide(hand * offset * length), turn, inverse(b.middle));
      return { piece: b.piece, hand: other, map };
    });
  a.bridge = a[1][0];
}

// All steps off one sheet of a piece, each over one of its sides, the seams and then the
// cuffs. Nothing lies beyond a funnel, and a cone has no cuff.
function steps(piece, hand) {
  const { seams, ends, sides } = piece;
  const back = -hand;
  function beyond(end) {
    const { kind, middle, side } = end;
    if (kind === 'mirror') return [{ piece, hand, map: reflection(end.inside) }];
    if (kind === 'cross') return [{ piece, hand: back, map: compose(middle, halfTurn, inverse(middle)) }];
    if (side !== 't') return end[hand] ?? [];
    return (ends[0][hand] ?? []).map((step) => ({ ...step, map: mul(flip(-1, 1), step.map) }));
  }
  const cuffs = ends.filter((e) => e.cut);
  return [
    ...seams.map((over) => ({ piece, hand: back, map: reflection(over), over })),
    ...cuffs.flatMap((end, i) => beyond(end).map((step) => ({ ...step, over: sides[3 + i] }))),
  ];
}

// The gluing graph. piece[1] and piece[-1] hold the steps off its front and
// its back, end[1] and end[-1] those across one sewn cuff.
export function assemble({ parts, cuts }) {
  const pieces = parts.map(pieceOf);
  const ends = pieces.flatMap((p) => p.ends);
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
    for (const { bridge } of piece.ends)
      if (bridge && !found.has(bridge.piece)) found.set(bridge.piece, across(v, bridge));
  return found;
}

// One lift of each piece.
export const placements = (start, map) => spread(start, map, (m, bridge) => mul(m, bridge.map));

// The first piece from which every other is reached in the fewest steps.
export function innermost(pieces) {
  const reach = (piece) => Math.max(...spread(piece, 0, (n) => n + 1).values());
  return pieces.toSorted((a, b) => reach(a) - reach(b))[0];
}
