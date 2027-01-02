// For the bench (bench.mjs): one still at a time in a browser without a window.
import { easel } from '../pattern-lab/stand.js';
import { live, prints } from './prints.js';
import { carried } from './bake.js';
const one = easel(document.querySelector('canvas'));
window.lab = {
  prints: prints.map(({ id }) => id),
  show({ sig, print, width = 300, height = 300, chart, zoom, knobs = {} }) {
    Object.assign(document.querySelector('canvas').style, { width: width + 'px', height: height + 'px' });
    Object.assign(live, { finer: 1, settled: 1, day: 1, net: 0 }, knobs); live.version++;
    if (!prints.some((p) => p.id === print)) throw Error('There is no pattern ' + print);
    const t = performance.now();
    one.show({ sig, print, chart, zoom });
    one.draw(); // (the first exposure after a zoom has its blur)
    const url = document.querySelector('canvas').toDataURL('image/png');
    return { url, ms: performance.now() - t };
  },
  told: (kind) => { const c = carried(one.state.scene, kind); return { strain: c.strain, before: c.before, flags: c.net.flags.length, degree: [...new Set(c.net.flags.map((f) => f.degree.join('/')))] }; },
};
window.ready = true;
