// After building Minimal Slow, run node test/minimal-backwards.browser.mjs --probe
// A copy across a wall that turns time has to show the film of its neighbor
// backwards. What it shows at step s the neighbor showed at the step that adds
// up with s to a turn of the clock. Read both at the same points of the cell.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../tools/lib/playwright.mjs';
import { apply, dot, inv } from '../minimal/geometry.js';
import { range } from '../minimal/math.js';
import { prints } from '../minimal/patterns.js';
import { decode, update } from '../minimal/view.js';
import { clock } from './minimal-clock.mjs';

const views = [
  '*442&tc=t2.0.0.r0&z=.4', '*244&tc=t2.0.0.r0&z=.4', '*2222&tc=t2.0.0.0.r0&z=.5', '**&tc=t2.0.r0.0&z=.5',
  '*632&tc=g1_t2.r0.0&z=.5', 'o&tc=t2.0.r0&z=.5', '22x&tc=t2.r0.0&z=.5', '*222&tc=t2.r0.0.0',
  '*642&tc=t2.0.0.r1', '*642&tc=t4.r1.0.r2', '*642&tc=t6.r1.r1.r1', '*iii&tc=t3.r1.r1.r1',
];

// The light at each point in 36 readings, a quarter of a second apart, once it
// is solved. The fluid takes one step when it is made, then those of the solve
// and one in every picture. A page of before 22 Dec 2026 has no solve.
function read({ pairs, stride }) {
  const solve = draw(2).solved==null ? 0 : 720, steps = () => 1+solve+minimal.frame().id;
  for (let left=400;minimal.frame().solved<1;left--) if (left) draw(); else return { error:'it is never solved' };
  if (!solve) draw(720);
  while (steps()%stride) draw();
  const gl = document.querySelector('canvas').getContext('webgl2'), px = new Uint8Array(4*9);
  const { views:[{ center:[cx,cy], radius }] } = minimal.frame(), height = gl.drawingBufferHeight;
  const look = ([x,y]) => {
    gl.readPixels(Math.round(cx+radius*x)-1,Math.round(height-cy+radius*y)-1,3,3,gl.RGBA,gl.UNSIGNED_BYTE,px);
    return [0,1,2].map(k=>px.reduce((sum,v,i)=>sum+(i%4===k)*v/9,0));
  };
  const start = steps()/stride, light = [];
  for (let i=0;i<36;i++,draw(stride)) light.push(pairs.map(({ seen })=>seen.map(look)));
  return { start, light, error:gl.getError() };
}

if (process.argv.includes('--probe')) {
  const file = process.argv.slice(2).find(a=>a.endsWith('.html')) ?? new URL('../docs/orbiflow-minimal-slow/index.html',import.meta.url).pathname;
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ executablePath:resolveChromeBin(), headless:true,
    args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=metal'] });
  const failed = [];
  try {
    for (const view of views) {
      const hash = '#k='+view+'&print=jets', state = update({},decode(hash),prints), { scene, tc } = state;
      const page = await browser.newPage({ viewport:{ width:900, height:900 }, offline:true });
      await page.addInitScript(clock);
      await page.goto(pathToFileURL(resolve(file)).href+hash);
      // The camera of the opening view, and points of the cell beside their
      // images behind each wall that turns time.
      const { matrix:eye, radius } = await page.evaluate(()=>draw().views[0]), back = inv(eye);
      const { G, low, span, world } = scene, edge = { H:.95,E:445/radius,S:.93 }[G.kind];
      const points = range(576).map(i=>[(i%24+.5)/24,(Math.floor(i/24)+.5)/24]).map(([u,v])=>{
        const x = low[0]+span[0]*u, y = low[1]+span[1]*v, f = 1/(1+G.sgn*(x*x+y*y)/4);
        return apply(world,[x*f,y*f,2*f-1]);
      }).filter(p=>scene.walls.every(({ normal })=>dot(normal,p)<0));
      const pairs = scene.walls.flatMap(({ matrix },w)=>tc.walls[w].reverse ? points.map(p=>({
        turn:24*tc.walls[w].time/tc.m,
        seen:[p,apply(inv(matrix),p)].map(q=>state.projection.fromModel(apply(back,q))),
      })) : []).filter(({ seen })=>seen.every(q=>q && Math.hypot(...q)<edge));
      const result = pairs.length>20 ? await page.evaluate(read,{ pairs, stride:15 }) : { error:pairs.length+' points' };
      await page.close();
      if (result.error) { failed.push(view); console.log(view,result.error); continue; }
      const { start, light } = result;
      // A point behind the wall against the one before it, at the reading that
      // each moment asks for.
      function off(partner) {
        let sum = 0, n = 0;
        for (const [k,{ turn }] of pairs.entries()) for (let i=0;i<36;i++) for (let j=0;j<36;j++) {
          if (Math.abs(((partner(start+i,turn)-start-j)%24+36)%24-12)>1e-6) continue;
          for (const c of [0,1,2]) { sum += Math.abs(light[i][k][1][c]-light[j][k][0][c]); n++; }
        }
        return sum/n;
      }
      const law = off((s,turn)=>turn-s), onward = off((s,turn)=>turn+s);
      console.log(view.padEnd(26),String(pairs.length).padStart(4),'points, off the film played backwards by',law.toFixed(1),'and played forwards by',onward.toFixed(1));
      if (!(law<onward/4)) failed.push(view);
    }
  } finally { await browser.close(); }
  assert.deepEqual(failed,[],'these do not run backwards');
}
