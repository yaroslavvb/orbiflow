// After building Minimal Slow, run node test/minimal-jets.browser.mjs --probe
import assert from 'node:assert/strict';
import { pick } from '../tools/lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from '../tools/lib/playwright.mjs';
import { apply, inv, kernel } from '../minimal/geometry.js';
import { surface } from '../minimal/surface.js';
import { solve } from '../minimal/symmetry.js';
import { clock } from './minimal-clock.mjs';

const hash = '#k=*642&p=k0-k1-k2&c=&print=jets&chart=disc&tc=c2.0.0.1_t2.0.0.1&camera=2.8591752329_0.040728981_-0.1001976661_-0.4456228028_0.8995354891_0.0879987419_-0.947823826_-0.4398922402_0.3031092017_-0.3113674477_-0.0516650677_1.048627182_0_0_1_1';

// A dark wall would pass any continuity check. Lay a smooth bright spot
// over the wall, swapping the two ink slots in the second time phase.
// The real advection passes should carry it as one uninterrupted plume.
function sample({ uv, points }) {
  const { gpu:{ dyeRes:w }, views:[{ center:[cx,cy], radius }] } = draw(2);
  const gl = document.querySelector('canvas').getContext('webgl2');
  const program = gl.getParameter(gl.CURRENT_PROGRAM);
  gl.activeTexture(gl.TEXTURE0+gl.getUniform(program,gl.getUniformLocation(program,'dye')));
  const data = new Float32Array(4*w*w), side = w/2;
  for (let y=0;y<side;y++) for (let x=0;x<side;x++) {
    const r2 = ((x+.5)/side-uv[0])**2 + ((y+.5)/side-uv[1])**2;
    const v = .67*Math.exp(-50*r2);
    // One ink has the color in each phase, and all have its amount.
    for (const ink of [0,1]) for (const phase of [0,1]) {
      const i = 4*((y+side*ink)*w+x+side*phase);
      data[i] = ink===phase ? v : 0;
      data[i+3] = v;
    }
  }
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,w,w,gl.RGBA,gl.FLOAT,data);
  gl.generateMipmap(gl.TEXTURE_2D);
  draw(12);
  const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
  const rgb = new Uint8Array(4*width*height);
  gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,rgb);
  let peak = 0;
  const jumps = points.map(([x,y,z])=>{
    const i = Math.floor(cx+radius*x/(1+z)-.5), j = Math.floor(height-cy+radius*y/(1+z));
    const a = 4*(j*width+i);
    peak = Math.max(peak,Math.min(rgb[a+2],rgb[a+6]));
    return Math.max(...[0,1,2].map(k=>Math.abs(rgb[a+k]-rgb[a+4+k])));
  }).sort((a,b)=>a-b);
  return { error:gl.getError(), peak, p95:jumps[Math.floor(.95*jumps.length)], max:jumps.at(-1) };
}

// The share of the picture that is lit after some seconds, or a WebGL error.
function lit(seconds) {
  draw(60*seconds);
  const gl = document.querySelector('canvas').getContext('webgl2');
  const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
  const rgb = new Uint8Array(4*width*height);
  gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,rgb);
  let count = 0;
  for (let i=0;i<rgb.length;i+=4) count += Math.max(rgb[i],rgb[i+1],rgb[i+2])>40;
  return gl.getError() ? 'error' : count/(width*height);
}

if (process.argv.includes('--probe')) {
  const scene = kernel(surface('*642')), params = new URLSearchParams(hash.slice(1));
  const tc = solve(scene,params.get('tc'));
  const { from,to } = scene.walls[tc.walls.findIndex(w=>w.perm[0] && w.time)];
  const camera = inv(params.get('camera').split('_').slice(3,12).map(Number));
  const uv = scene.project(scene.G.mix(from,to,.5)).map((v,i)=>(v-scene.low[i])/scene.span[i]);
  const points = Array.from({length:400},(_,i)=>apply(camera,scene.G.mix(from,to,(i+.5)/400)));
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ executablePath:resolveChromeBin(), headless:true,
    args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=metal'] });
  try {
    const page = await browser.newPage({ viewport:pick('laptop')[0].viewport, offline:true });
    await page.addInitScript(clock);
    await page.goto(new URL('../docs/orbiflow-minimal-slow/index.html'+hash,import.meta.url).href);
    const stats = await page.evaluate(sample,{ uv,points });
    console.log('Jets mirror, 400 pixel pairs',stats);
    assert.equal(stats.error,0);
    assert.ok(stats.peak>130,'expected a bright blue plume on both sides');
    assert.ok(stats.p95<8 && stats.max<24,'the mirror breaks the plume');
    // Cells that are open at a funnel, thin at a cusp or without a wall.
    for (const sig of ['iff','iif','of','2f*','ff','iii','33','1']) {
      await page.goto('about:blank');
      await page.goto(new URL('../docs/orbiflow-minimal-slow/index.html#k='+sig+'&print=jets',import.meta.url).href);
      const share = await page.evaluate(lit,4);
      console.log(sig,'lit',share);
      assert.ok(share>.02 && share<.6,sig+' stays dark or runs away');
    }
  } finally { await browser.close(); }
}
