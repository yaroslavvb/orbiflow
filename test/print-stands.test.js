// A print that goes by itself and is stopped, by its key or as the page falls asleep: the picture that stays is the one that a page opened at that moment shows, and no moving one, in which a ball is the stretch that it flew and the front of a
// scroll a band of the shades that it went through. Until Wed 30 Dec 2026 it was the last moving one, until something asked for another: in Draw a wheel's hub and a cannon's balls stayed pale and drawn out, in the Swirls every front was soft.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClocksView } from '../src/clocks-view.js';
import { createDrawView } from '../src/draw-view.js';
import { foldedItems, starterDrawing } from '../src/draw-model.js';
import { sphereChartGeom, unprojectSphere } from '../src/sphere-chart.js';
import { setFramesAhead } from '../src/ahead.js';
import { swapGlobals } from './_dom.js';
import { lay } from './_draw-helpers.js';
import { Path, isIn } from './support/path.js';

const W = 480, H = 360, noop = () => {};
/** A canvas that keeps what is on it, layer over layer: of each what it covers and in which ink, or the canvas that was laid there. */
function canvas() {
  const st = { globalAlpha: 1, fillStyle: '', globalCompositeOperation: 'source-over' }, on = []; let own = new Path();
  const ctx = new Proxy({
    fill: (...a) => { const { rows } = a[0] instanceof Path ? a[0] : own; on.push({ rows, ink: `${st.fillStyle} ${st.globalAlpha} ${st.globalCompositeOperation}`, odd: a.at(-1) === 'evenodd' }); },
    drawImage: (from) => on.push(...from.on), clearRect: () => { on.length = 0; }, beginPath: () => { own = new Path(); },
  }, { get: (o, k) => (k in o ? o[k] : k in st ? st[k] : typeof own[k] === 'function' ? (...a) => own[k](...a) : noop), set: (o, k, v) => { st[k] = v; return true; } });
  return { on, hidden: true, width: 0, height: 0, style: {}, parentElement: null, getContext: (kind) => (kind === '2d' ? ctx : null), addEventListener: noop };
}
/** What lies on it at places all over the picture: the inks, from below to above. */
const seen = ({ on }) => Array.from({ length: 4000 }, (_, i) => { const x = (i * 0.7548776662 % 1) * W, y = (i * 0.569840291 % 1) * H; return on.filter((f) => isIn(f.rows, x, y, f.odd)).map((f) => f.ink).join(); });

const VIEWS = {
  'the plane of 2222': () => ({ sig: '2222', disc: { kind: 'E', euclidChart: 'plane', toScreen: (p) => [W / 2 + 90 * p[0], H / 2 - 90 * p[1]], toPoint: (x, y) => [(x - W / 2) / 90, (H / 2 - y) / 90, 1], unitAt: () => 1 / 90 } }),
  ...Object.fromEntries([['the globe of 22', '22', 'globe'], ['the stereographic map of 222', '222', 'stereo']].map(([name, sig, sphereChart]) => [name, () => { const G = sphereChartGeom(sphereChart, W, H); return { sig, disc: { kind: 'S', zoom: 1, sphereChart, sphereGeom: () => G, toScreen: () => null, toPoint: (x, y) => unprojectSphere(G, x, y) } }; }])),
};

for (const [print, create] of [['Draw', createDrawView], ['the Swirls', createClocksView]]) test(`${print}, stopped, shows the picture that a page opened at that moment has`, (t) => {
  let asked = [];
  const timeline = { currentTime: 1000 }, page = swapGlobals({ document: { timeline, createElement: canvas }, requestAnimationFrame: (fn) => asked.push(fn), cancelAnimationFrame: noop, Path2D: Path, getComputedStyle: () => ({ backgroundColor: 'rgb(20, 20, 24)' }) });
  t.after(() => page.restore()); setFramesAhead(false); t.after(() => setFramesAhead(true));
  t.mock.method(performance, 'now', () => timeline.currentTime);
  const beat = () => { timeline.currentTime += 1000 / 60; for (const fn of asked.splice(0)) fn(timeline.currentTime); };
  for (const [name, view] of Object.entries(VIEWS)) {
    const { sig, disc } = view(), { m, base, set } = lay(sig), { items } = starterDrawing(m.kind, set.q, Math.min(set.room, 0.6));
    const opened = () => {
      const cv = canvas(), own = create({
        canvas: cv, isShown: () => true, pictureDue: () => true, paneAnimating: () => false, requestFrame: (fn) => requestAnimationFrame(fn), cancelFrame: noop, dark: () => true, shutterFrames: () => 1,
        getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => ({ ...disc, rect: () => ({ width: W, height: H, left: 0, top: 0 }) }), foldedToPiece: noop, rawToPiece: noop,
        getItems: (fr) => ({ items: foldedItems({ items }, fr.set, fr.locate), rev: 1 }), getPicked: () => null, onSet: noop, onStood: () => { told++; },
      });
      own.setOn(true);
      return { cv, own };
    };
    let told = 0;
    const { cv, own } = opened(); own.sync({ kind: m.kind, rest: true });
    for (let i = 0; i < 30; i++) beat();
    const moving = seen(cv), last = own.state().t;
    // (by its key; and a page that falls asleep has no frame after that)
    own.pause(true);
    const stays = seen(cv), at = own.time(), once = told, other = opened();
    assert.ok(stays.some((x) => x), name);
    assert.ok(last > 0.1 && at === last, `${name}: it stands at the moment of the last picture, ${at} and ${last}`);
    assert.ok(moving.some((x, i) => x !== stays[i]), `${name}: the moving picture is another`);
    other.own.pause(true, at); other.own.sync({ kind: m.kind, rest: true });
    seen(other.cv).forEach((x, i) => assert.equal(stays[i], x, `${name}, ${print}, place ${i}`));
    assert.equal(once, 1, 'and the page is told, for a figure that wears the picture');
    own.setOn(false); other.own.setOn(false); asked = [];
  }
});
