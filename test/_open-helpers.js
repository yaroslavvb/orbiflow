// _open-helpers.js — how a surface opens (src/open-unfold.js), for the tests that look at it: each opening made once, however many of them ask.
import { makeModel, parseSignature } from '../src/model.js';
import { whole } from '../src/in-steps.js';
import { makeOpen, openOf, openShape } from '../src/open-unfold.js';
import { printedUnfold } from '../src/printed-unfold.js';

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
