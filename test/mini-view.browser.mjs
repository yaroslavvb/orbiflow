// Run with node test/mini-view.browser.mjs --probe after building Orbiflow Mini.
import assert from 'node:assert/strict';
import { loadPlaywright, resolveChromeBin } from '../tools/lib/playwright.mjs';
import { prints } from '../mini/patterns.js';
import { DEVICES } from '../tools/lib/devices.mjs';

async function probe() {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ executablePath:resolveChromeBin(), headless:true,
    args:['--enable-webgl','--ignore-gpu-blocklist','--use-angle=metal'] });
  const errors = [];
  try {
    const { viewport } = DEVICES.find(d=>d.id==='pixel-10');
    const page = await browser.newPage({ viewport });
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(10000);
    const url = new URL('../docs/orbiflow-mini/index.html',import.meta.url);
    await page.goto(url.href+'#k=*iii&chart=uhp&print=jets');
    await page.waitForFunction(()=>window.mini?.frame()?.id>30);
    // Sample the drawing buffer while it is still valid, before compositing.
    const pixels = () => page.evaluate(()=>new Promise(resolve=>{
      requestAnimationFrame(()=>{
        const gl = document.querySelector('canvas').getContext('webgl2');
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        const rgba = new Uint8Array(w*h*4);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
        let bright = 0;
        for (let i=0;i<rgba.length;i+=4) if (rgba[i]+rgba[i+1]+rgba[i+2]>140) bright++;
        resolve(gl.getError() ? -1 : bright/(w*h));
      });
    }));
    assert.ok(await pixels()>.005,'cusped tile must emit dye');
    const field = page.locator('#custom-in');
    const before = await page.evaluate(()=>mini.link());
    for (const text of ['*22i', '5•']) {
      await field.fill(text);
      await field.press('Enter');
      assert.match(await page.innerText('#notice'),/full Orbiflow/);
      assert.equal(await page.evaluate(()=>mini.link()),before);
    }
    // A name starts its surface at its last key. Backspace edits the name that
    // stands there, and what is wrong with it is told after a rest.
    const notice = page.locator('#notice');
    await field.press('Escape');
    await field.click();
    await page.keyboard.type('632');
    await page.waitForFunction(()=>mini.frame().view.sig==='632');
    await field.press('Enter');
    await field.click();
    await field.press('Backspace');
    assert.deepEqual([await field.inputValue(),await notice.isHidden()],['63',true]);
    await notice.waitFor();
    await field.blur();
    assert.deepEqual([await field.inputValue(),await notice.isHidden()],['632',true]);
    await field.fill('s642');
    await page.waitForFunction(()=>mini.frame().view.sig==='*642');
    // The book opens at the geometry of the surface. Its key, held, shows them all.
    await page.click('#famous-key');
    assert.equal(await page.innerText('.book [aria-pressed=true]'),'∗642');
    await page.click('.book [title="Spherical"]');
    await page.click('.book [data-sig="532"]');
    await page.waitForFunction(()=>mini.frame().view.sig==='532');
    assert.equal(await page.locator('.book').count(),0);
    await page.click('#famous-key',{delay:620});
    assert.equal(await page.locator('.catalog [data-sig]').count(),126);
    await page.click('.catalog [data-sig="*642"]');
    await page.waitForFunction(()=>mini.frame().view.sig==='*642');
    await page.click('#anim-pause');
    await page.click('#marks');
    assert.equal(await page.locator('#path-key').count(),0);
    await page.click('#reset2',{button:'right'});
    assert.equal(await page.locator('.centre-opt').count(),3);
    await page.locator('.centre-opt').first().click();
    await page.click('#go2',{delay:620});
    await page.click('#path-pop [data-way="mirror.1"]');
    await page.click('#path-pop [data-rate="8"]');
    assert.match(await page.evaluate(()=>mini.link()),/dir=mirror.1.*rate=8/);
    assert.equal(await page.getAttribute('#go2','aria-pressed'),'false');
    await page.keyboard.press('Escape');
    await page.click('#go2');
    await page.waitForFunction(()=>mini.frame().exposure.samples>1);
    const frame = await page.evaluate(()=>mini.frame());
    assert.ok(frame.view.paused && frame.view.playing);
    assert.equal(frame.marks.show,1);
    assert.ok(frame.exposure.pixels>=frame.step && frame.exposure.pixels<=2*frame.step+1e-9);
    // The address waits for the view to come to rest.
    const address = page.url();
    await page.waitForFunction(id=>mini.frame().id>id+30,frame.id);
    assert.equal(page.url(),address);
    assert.match(await page.innerText('#fps-meter'),/^\d+ fps\* · \d+ skips?$/);
    await page.hover('#fps-meter');
    assert.match(await page.getAttribute('#fps-meter','title'),/ms into a frame and has a blur of \d+\.\d px/);
    // A click on the line begins its count and an episode anew.
    const skips = () => page.evaluate(()=>+document.querySelector('#fps-meter').textContent.match(/(\d+) skip/)[1]);
    const counted = await skips();
    await page.click('#fps-meter');
    await page.waitForFunction(()=>mini.episodes().at(-1)?.reason==='reset');
    assert.ok(await skips()<=counted);
    await page.click('#go2');
    await page.mouse.move(viewport.width/2,viewport.height/2);
    await page.mouse.wheel(0,-120);
    await page.waitForFunction(()=>mini.frame().view.zoom>1 && mini.frame().exposure.samples===1);
    await page.click('#views-key',{button:'right'});
    await page.click('#view-pop [data-view="log"]');
    assert.equal(await page.inputValue('#view-param'),'2');
    await page.locator('#view-param').press('ArrowRight');
    assert.match(await page.evaluate(()=>mini.link()),/reach=2\.0/);
    await page.keyboard.press('Escape');
    await page.click('#views-key');
    await page.click('[data-chart="band"]');
    for (const { id:print } of [...prints.slice(1),prints[0]]) {
      await page.click('#print-pick');
      await page.click('[data-print="'+print+'"]');
      await page.waitForFunction(id=>mini.frame().view.print===id,print);
      const drawn = await page.evaluate(()=>{
        const { views, exposure, gpu } = mini.frame();
        const gl = document.querySelector('canvas').getContext('webgl2');
        return [views.length===exposure.samples, gpu.renderW===gl.drawingBufferWidth,
          gpu.renderH===gl.drawingBufferHeight, gpu.dyeRes>0 && gpu.simRes>0];
      });
      assert.deepEqual(drawn,[true,true,true,print==='jets']);
    }
    await page.click('#print-tc');
    // A mirror can translate the clock by half a turn, never a third.
    await page.click('#tc-tab-time');
    await page.click('[data-act=m][data-val="3"]');
    const saved = await page.evaluate(()=>mini.link());
    await page.click('[data-act=time][data-gen="0"][data-val="1"]');
    assert.match(await page.innerText('#tc-note'),/No solution/);
    assert.equal(await page.evaluate(()=>mini.link()),saved);
    await page.click('[data-act=m][data-val="2"]');
    await page.click('[data-act=time][data-gen="2"][data-val="1"]');
    assert.match(await page.evaluate(()=>mini.link()),/t2.0.0.1/);
    await page.click('#tc-tab-color');
    await page.check('#tc-generic');
    await page.click('[data-act=n][data-val="3"]');
    await page.click('[data-act=perm][data-gen="0"][data-val="021"]');
    assert.match(await page.evaluate(()=>mini.link()),/p3\.021.*_t2.0.0.1/);
    await page.reload();
    await page.waitForFunction(()=>window.mini?.frame()?.id>8);
    assert.match(await page.evaluate(()=>mini.link()),/p3\.021.*_t2.0.0.1/);
    await page.click('#print-tc');
    assert.equal(await page.locator('#tc-generic').isChecked(),true);
    await page.keyboard.press('Escape');
    await page.evaluate(()=>mini.change({sig:'*2223',tc:'g1_p4.1032.0213.2310_t2.1.1.0'}));
    await page.click('#print-tc');
    const selected = page.locator('[data-act=perm][aria-checked=true]');
    assert.equal(await selected.count(),3);
    assert.ok(await selected.evaluateAll(buttons=>buttons.every(b=>{
      const chip = b.getBoundingClientRect(), strip = b.parentElement.getBoundingClientRect();
      return chip.left >= strip.left-1 && chip.right <= strip.right+1;
    })));
    await page.keyboard.press('Escape');
    await page.evaluate(()=>{
      mini.change({sig:'3333', p:'02a.a13',c:'2.8_0_0'});
      mini.change({c:'2.8_0.1_0'});
    });
    await page.reload();
    await page.waitForFunction(()=>window.mini?.frame()?.view.sig==='3333');
    assert.match(await page.evaluate(()=>mini.link()),/p=02a.a13&c=2.8_0.1_0/);
    assert.equal(await page.innerText('body > output'),'');
    // The generators are thin out to the rim. With them only a few pixels differ.
    const marked = await page.evaluate(async ()=>{
      const gl = document.querySelector('canvas').getContext('webgl2');
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      async function shot(marks) {
        mini.change({ sig:'*2223',print:'quotient',chart:'disc',playing:false,paused:true,marks });
        for (let n=0;n<4;n++) await new Promise(requestAnimationFrame);
        const rgba = new Uint8Array(4*w*h);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
        return rgba;
      }
      const [plain,lined] = [await shot(false),await shot(true)];
      return plain.filter((v,i)=>i%4===1 && Math.abs(v-lined[i])>40).length/(w*h);
    });
    assert.ok(marked>.005 && marked<.06,'the marks change '+marked);
    await page.evaluate(()=>mini.change({ marks:false }));
    // On the real clock every picture goes one equal step. None is drawn inside
    // a frame, and the browser and the graphics card answer for each.
    await page.evaluate(()=>mini.change({ sig:'2222',print:'pebbles',rate:4,playing:true,paused:false }));
    const flow = await page.evaluate(async ()=>{
      const seen = new Map();
      let inside = 0;
      for (let n=0; n<90; n++) {
        const now = await new Promise(requestAnimationFrame), picture = mini.frame();
        inside += picture.now===now;
        seen.set(picture.id,picture);
      }
      const all = [...seen.values()].slice(5,-9);
      return { inside, steps:all.map(p=>p.step), told:all.every(p=>p.work.answered && p.taken.ms>0 && p.fps!==null) };
    });
    assert.equal(flow.inside,0);
    assert.ok(flow.steps.length>20 && Math.max(...flow.steps)<1.02*Math.min(...flow.steps),flow.steps.join(' '));
    assert.ok(flow.told);
    // An old duplicate-generator assignment has no unambiguous meaning.
    // Don't overwrite its URL while displaying the warning and fallback.
    const old = '#k=oooo&print=pebbles&tc=c2.0.1.0.0.0.0.0.0.0.0.0.0.0.0';
    await page.goto(url.href+old);
    await page.reload();
    await page.waitForFunction(()=>window.mini?.frame()?.id>3);
    assert.equal(new URL(page.url()).hash,old);
    assert.match(await page.innerText('#notice'),/generator list/);
    await page.click('#marks');
    assert.notEqual(new URL(page.url()).hash,old);
    assert.deepEqual(errors,[]);
    console.log('Mini viewer OK. Cusp dye, typed names, the book, paused camera, marks, wheel, charts, four prints, solver and cut reload.');
  } finally { await browser.close(); }
}

if (process.argv.includes('--probe')) await probe();
