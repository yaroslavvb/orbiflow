// Render through the actual controls. Rank single-step changes separately at
// the centre and rim. A maximum is a place to look, not by itself a fault.
// node tools/slider-picture.mjs --only 3333 --print chain --dense
// node tools/slider-picture.mjs --euclidean
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { makeModel, parseSignature, encode } from '../src/model.js';
import { EUCLID_WALLPAPERS } from '../src/euclidean.js';
import { precoded } from './jets-list.mjs';
import { contextOf, pick } from './lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { clockInit } from './perf/motion-naturalness.mjs';

const arg = (key, fallback) => {
  const i = process.argv.indexOf('--'+key);
  return i < 0 ? fallback : process.argv[i+1];
};
const opt = { dense: process.argv.includes('--dense'), print: arg('print', '').split(',').filter(Boolean) };
const src = pathToFileURL(resolve(arg('file','docs/index.html'))).href;
const wanted = arg('only', '').split(',').filter(Boolean);
// Include every deformable wallpaper, even when absent from the presets.
// 2222 keeps its cut separately. Friezes and rosettes have no shape slider.
const flat = [...EUCLID_WALLPAPERS, '2222'];
const catalogue = process.argv.includes('--euclidean') ? flat : new Set([...precoded(), ...flat]);
const { chromium } = await loadPlaywright();
const browser = await chromium.launch({executablePath: resolveChromeBin()});
let failures = 0, runs = 0;
try {
  for (const sig of wanted.length ? wanted : catalogue) {
    const model = makeModel(parseSignature(sig));
    const plane = model.kind === 'E';
    if (plane) {
      if (model.euclid && !(model.st.dim > 0)) continue;
      if (!model.euclid) model.st.vis = 1;
    } else {
      if (model.kind !== 'H' || !Object.keys(model.st.cuts || {}).length) continue;
      let v = 0;
      for (const cut of Object.values(model.st.cuts)) cut.vis = ++v;
    }
    const page = await browser.newPage(contextOf(pick(arg('device','laptop'))[0]));
    page.on('pageerror', err => { failures++; console.error(sig,err.message); });
    try {
      await page.addInitScript(clockInit);
      await page.goto(src+'#'+encode(model)+'&print=chain&marks=0');
      const rows = await page.evaluate(async ({dense,print,plane}) => {
        const api = window.orbiflow, tick = () => window.__gm.step(1000/60);
        for (let i=0;i<12;i++) await tick();
        const ids = [...document.querySelectorAll('.card input[type=range]')].filter(e=>!e.disabled).map(e=>e.id);
        if (plane && !ids.length) throw Error('no controls on a deformable wallpaper');
        const size = 192;
        const out = document.createElement('canvas');
        out.width = out.height = size;
        const ctx = out.getContext('2d',{willReadFrequently:true});
        function picture() {
          const top = document.getElementById('c2'), box = top.getBoundingClientRect();
          ctx.clearRect(0,0,size,size);
          for (const layer of document.querySelectorAll('canvas')) {
            const r = layer.getBoundingClientRect();
            if (r.width === box.width && r.left === box.left && r.top === box.top &&
                r.height === box.height && getComputedStyle(layer).visibility === 'visible') {
              ctx.drawImage(layer,0,0,size,size);
            }
          }
          return ctx.getImageData(0,0,size,size).data;
        }
        const band = [];
        for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
          const u = 2*(x+.5)/size-1, v = 2*(y+.5)/size-1;
          // The plane fills the visible canvas. Its outer band includes
          // all four corners, unlike the annulus on the disc.
          const r = plane ? Math.max(Math.abs(u), Math.abs(v)) : Math.hypot(u,v);
          band.push(r>.70 ? (!plane && r>.98 ? -1 : 1) : 0);
        }
        function delta(a,b) {
          const sum=[0,0], count=[0,0], changed=[0,0];
          for (let i=0;i<band.length;i++) {
            const k=band[i];
            if (k<0) continue;
            const j=4*i;
            const diff=(Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2]))/3;
            sum[k]+=diff;
            count[k]++;
            if (diff>48) changed[k]++;
          }
          return sum.map((x,i)=>x/count[i]).concat(changed.map((x,i)=>x/count[i]));
        }
        const rows = [];
        for (const kind of print.length ? print : api.state().prints) {
          api.setPrint(kind);
          for(let i=0;i<6;i++) await tick();
          if (api.state().print!==kind) continue;
          for (const id of ids) {
            const el = () => document.getElementById(id);
            const put = (val, event='input') => {
              const e=el();
              e.value=String(val);
              e.dispatchEvent(new Event(event,{bubbles:true}));
            };
            const base = +el().value, lo = +el().min, hi = +el().max, step=+el().step;
            const n = dense ? Math.round((hi-lo)/step) : 6;
            const history=[];
            for (const start of dense ? [lo] : [Math.max(lo,Math.min(base-3*step,hi-6*step))]) {
              put(start);
              for(let i=0;i<4;i++) await tick();
              let last=picture();
              for(let j=1;j<=n;j++){
                const val=+(start+j*step).toFixed(6);
                put(val);
                await tick();
                const now=picture();
                history.push([val,...delta(last,now)]);
                last=now;
              }
            }
            put(base); await tick(); put(base,'change'); await tick();
            const peaks = [1,2,3,4].map(i=>{
              const rank=history.slice().sort((a,b)=>b[i]-a[i]);
              return [rank[0][0], +rank[0][i].toFixed(5), +rank[n>>1][i].toFixed(5)];
            });
            rows.push({kind,id,n,peaks});
          }
        }
        return rows;
      },{...opt,plane});
      runs+=rows.length;
      console.log(JSON.stringify({sig,rows}));
    } catch (e) {
      failures++;
      console.error(sig,e.message);
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
console.error(runs+' print/control pairs, '+failures+' errors');
if(failures || !runs) process.exitCode=1;
