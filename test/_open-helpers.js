// _open-helpers.js — how a surface opens (src/open-unfold.js), for the tests that look at it: each opening made once, however many of them ask.
import { makeModel, parseSignature } from '../src/model.js';
import { whole } from '../src/in-steps.js';
import { makeOpen, openOf, openShape } from '../src/open-unfold.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { apply } from '../src/three-planes.js';

/** A cell for the prints of the flat surfaces: any does, where nothing is read off it. */
export const CELL = { inverse: [0.5, 0, 0, -0.5], disc: true };
const made = new Map();

/** What is made of the opening of a model, or of the surface of that name as it opens. pole: the disc it opens into (disc-pole.js). */
export function openedOf(surface, pole = 1) {
  const model = typeof surface === 'string' ? makeModel(parseSignature(surface)) : surface;
  whole(makeOpen(model, pole));
  return { model, o: openOf(model, pole) };
}
export function opening(name, pole = 1) {
  const key = `${name}|${pole}`;
  if (!made.has(key)) made.set(key, openedOf(name, pole));
  return made.get(key);
}
/** The shape that opens, before the view that the model has now. same: is the pattern the same in every copy of the tile? */
export const shapeOf = (model, pole = 1, same = true) => { whole(makeOpen(model, pole)); return openShape(model, printedUnfold(model, CELL), same, pole); };
/** The copies of the tile as they lie at the end. */
export const restOf = (o) => Array.from({ length: o.copies.count }, (_, i) => o.copies.at(i, 1));
/** Of so many places of the plane by lot, out to where the copies cover it, how many lie on none of them and how many on two. */
export function covered(o, n = 150) {
  const { plane, ring, reach } = o, rest = restOf(o), far = Math.min(4.5, o.copies.cover(1)), back = rest.map((g) => ({ mid: plane.unit(apply(g, [0, 0, 1])), g: plane.inv(g) }));
  const within = ([x, y, z]) => { let odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j], ay = a[1] / a[2], by = b[1] / b[2], py = y / z; if ((ay > py) !== (by > py) && x / z < ((b[0] / b[2] - a[0] / a[2]) * (py - ay)) / (by - ay) + a[0] / a[2]) odd = !odd; } return odd; };
  let seed = 7, none = 0, two = 0;
  const lot = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let k = 0; k < n; k++) {
    const r = far * Math.sqrt(lot()), a = 2 * Math.PI * lot(), p = [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)], on = back.filter((b) => plane.dist(b.mid, p) < reach + 1e-6 && within(apply(b.g, p))).length;
    if (!on) none++; else if (on > 1) two++;
  }
  return { none, two, far };
}
