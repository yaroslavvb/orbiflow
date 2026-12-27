// sharp-layers-worker.mjs: the arithmetic of tools/sharp-layers.mjs on a thread of its own, so that the browser is not kept waiting by it.
import { parentPort } from 'node:worker_threads';
import { readTaken } from './sharp-layers.mjs';

parentPort.on('message', ({ cell, picture }) => { let got; try { got = readTaken(cell, { picture }); } catch (e) { got = { note: `could not be read: ${e.message}` }; } parentPort.postMessage(got); });
