// surface-made.js: what the page asks for of the drawings of a surface, made (pure: no page, no GL). It runs in the worker (surface-worker.js), and in the tests as it stands.
//
//   answerTo({ want: 'mesh', id, coarse })            -> the drawing as the stage takes it (surface-mesh.js, madeOf), or null where there is none of that name
//   answerTo({ want: 'picture', id, px, inks, cords }) -> its small picture (surface-thumb.js, thumbOf)

import { SHAPES } from './surface-shapes.js';
import { ROUGH, madeOf, meshOf } from './surface-mesh.js';
import { thumbOf } from './surface-thumb.js';

export function answerTo({ want, id, coarse = false, px = 64, inks = {}, cords }) {
  const shape = SHAPES[id];
  if (!shape) return null;
  if (want === 'picture') return thumbOf(shape, px, inks, { cords });
  // (the fine mesh stands in the coarse one's frame: it takes that one's place on the stage, and nothing may jump)
  const { frame } = meshOf(shape, ROUGH);
  return madeOf(shape, coarse ? ROUGH : 1, frame);
}
