// make-worker.js — starts the worker that solves films. build.mjs puts another copy in its place, with the worker's code
// inside the page.
export const makeWorker = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
