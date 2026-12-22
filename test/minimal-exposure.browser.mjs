// After building Minimal Slow, run node test/minimal-exposure.browser.mjs --probe
// Compare a moving picture of still ink with 48 sharp views along the way that
// it should have been exposed over: the last step, and for a long step the one
// before it too. A shutter that stays open for longer fails here.
import assert from 'node:assert/strict';
import { pick } from '../tools/lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from '../tools/lib/playwright.mjs';
import { clock } from './minimal-clock.mjs';

function measure(steps) {
  const canvas = document.querySelector('canvas'), gl = canvas.getContext('webgl2');
  draw(120);
  minimal.change({ paused:true });
  draw(3);
  // The canvas has its size only now. Take in the whole width of a disc.
  const w = Math.round(canvas.width*.6), h = Math.round(canvas.height*.4);
  const linear = Array.from({ length:256 },(_,i)=>i<11 ? i/255/12.92 : ((i/255+.055)/1.055)**2.4);
  const color = x => 255*(x<=.0031308 ? 12.92*x : 1.055*x**(1/2.4)-.055);
  function read() {
    const data = new Uint8Array(w*h*4);
    gl.readPixels((canvas.width-w)/2,(canvas.height-h)/2,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
    return data;
  }
  function pan(dx) {
    // The hand is there at the time of the next picture, not a frame before it.
    const event = new WheelEvent('wheel',{ clientX:innerWidth/2,clientY:innerHeight/2,deltaX:-.8*dx,deltaY:-.6*dx });
    Object.defineProperty(event,'timeStamp',{ value:performance.now()+1000/60 });
    canvas.dispatchEvent(event);
    return draw();
  }
  function go(pans) {
    canvas.dispatchEvent(new MouseEvent('dblclick'));
    draw(12);
    let frame;
    for (const dx of pans) frame = pan(dx);
    return frame;
  }
  return steps.map(dx=>{
    const frame = go([dx,dx,dx,dx]), moving = read();
    const next = draw(), still = read();
    const long = Math.max(346,Math.min(1080,innerHeight,innerWidth))/72, soft = Math.max(0,Math.min(1,frame.step/long-1));
    const light = new Float32Array(still.length);
    let all = 0;
    for (let i=0;i<48;i++) {
      const x = (i+.5)/48*(1+soft), share = Math.min(1,x/soft,(1+soft-x)/soft);
      go(x<1 ? [dx,dx,dx,(1-x)*dx] : [dx,dx,(2-x)*dx]);
      draw(3);
      const sharp = read();
      all += share;
      for (let k=0;k<sharp.length;k++) light[k] += share*linear[sharp[k]];
    }
    // The error of a whole picture, and how many of a thousand pixels are far off.
    const off = (picture,k) => k%4===3 ? 0 : Math.abs(picture[k]-color(light[k]/all));
    const error = picture => Math.sqrt(picture.reduce((sum,_,k)=>sum+off(picture,k)**2,0)/(w*h*3));
    let far = 0;
    for (let k=0;k<moving.length;k+=4) far += Math.max(off(moving,k),off(moving,k+1),off(moving,k+2))>32;
    const total = picture => picture.reduce((sum,v,k)=>k%4===3 ? sum : sum+linear[v],0);
    return { dx, step:frame.step, blur:frame.exposure.pixels, instants:frame.exposure.samples, moving:error(moving),
      still:error(still), far:1000*far/(w*h), light:total(moving)/light.reduce((sum,v,k)=>k%4===3 ? sum : sum+v/all,0),
      after:next.exposure.samples, glError:gl.getError() };
  });
}

if (process.argv.includes('--probe')) {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ executablePath:resolveChromeBin(), headless:true,
    args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=metal'] });
  try {
    const all = [];
    for (const [hash,steps,density=1] of [['k=*642&marks=1',[3,10,30]],['k=332',[3,10,30]],['k=2222&print=pebbles',[3,10,30]],['k=332&chart=stereo&print=quotient',[10]],
      // Far tiles at a rim, and a chart that grows very fast there.
      ['k=*642&print=pebbles',[30],2],['k=*642&chart=soft&pull=4&print=quotient',[2],2]]) {
      const page = await browser.newPage({ viewport:pick('laptop')[0].viewport, deviceScaleFactor:density, offline:true });
      const errors = [];
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(clock);
      await page.goto(new URL('../docs/orbiflow-minimal-slow/index.html#'+hash,import.meta.url).href);
      const results = await page.evaluate(measure,steps);
      console.log(hash);
      console.table(results);
      assert.deepEqual(errors,[]);
      // In the plane every point goes as far as the hand.
      if (hash.startsWith('k=2222')) for (const { dx,step } of results) assert.ok(Math.abs(step-dx)<1e-6);
      all.push(...results);
      await page.close();
    }
    for (const r of all) {
      assert.equal(r.glError,0);
      assert.ok(r.blur>=.99*r.step && r.blur<=2*r.step+.01,'the blur is one step, or up to two');
      assert.ok(r.moving<4.5 && r.moving<Math.max(2,r.still/4),'the moving picture must follow its exposure');
      assert.ok(r.far<1.5,'the picture must hold up to its rim');
      assert.ok(Math.abs(r.light-1)<.01,'an exposure keeps its light');
      assert.equal(r.after,1,'the picture after a stop is sharp');
    }
    console.log('Minimal exposure OK. One step long, with soft ends on a long one, sharp after a stop.');
  } finally { await browser.close(); }
}
