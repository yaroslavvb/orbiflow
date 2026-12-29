// surface-worker.js: the worker that makes the drawings of a surface (inlined by tools/build-surface-worker.mjs). One question at a time, one answer for each: surface-maker.js asks.

import { answerTo } from './surface-made.js';

self.onmessage = ({ data }) => {
  let it = null, error = '';
  try { it = answerTo(data); } catch (e) { error = String((e && e.message) || e); }
  self.postMessage({ it, error });
};
