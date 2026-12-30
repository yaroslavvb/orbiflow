// How a chart ends, at a circle or nowhere.
import { times } from '../math.js';

// The zooms that a link can hold, and a chart without an end.
export const zoomRange = [0.05, 128];
export const infinite = { zoom: [0.18, 128], edge: () => 1, edgeGLSL: '1.' };

export const length = (p) => Math.hypot(...p);
// The point as far as r in the direction of p.
export const atRadius = (p, r) => times(r / (length(p) || 1), p);
export const discEdge = {
  round: true,
  zoom: [0.35, 128],
  edge: (p) => 1 - length(p),
  edgeGLSL: '1.-length(z)',
};
