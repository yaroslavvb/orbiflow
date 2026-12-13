#!/usr/bin/env node
// Does a moving sphere carry its marks through the exposure, or are
// sharp marks stacked over an exposed picture? Check the actual top
// canvas as well as the renderer, while a drag is still in progress.
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { contextOf, pick } from './lib/devices.mjs';
import { sphereChartsFor, sphereSubtype } from '../src/sphere-chart.js';
import { makeModel } from '../src/model.js';

const quick = process.argv.includes('--quick');
const url = pathToFileURL(resolve(process.argv.slice(2).find(a => !a.startsWith('--')) || 'docs/index.html')).href;
const pw = await loadPlaywright();
const browser = await pw.chromium.launch({ executablePath: resolveChromeBin() });
let failed = 0, count = 0;
try {
  // An empty top canvas alone also passes if the marks were lost. Put an
  // asymmetric white mark above a black mesh and measure its exposure:
  // it must spread in the direction of travel, on the original row.
  const testPage = await browser.newPage(contextOf(pick('pixel-10')[0]));
  const { outputFiles } = await build({
    entryPoints: ['src/clocks-shutter-gl.js'], globalName: 'shutterTest', bundle: true,
    format: 'iife', write: false,
  });
  await testPage.addScriptTag({ content: outputFiles[0].text });
  const samples = await testPage.evaluate(() => {
    const canvas = () => {
      const cv = document.createElement('canvas');
      cv.width = 96; cv.height = 64;
      return cv;
    };
    const src = document.body.appendChild(canvas()), overlay = canvas();
    const shutter = window.shutterTest.createClocksShutter(src);
    const g = overlay.getContext('2d');
    g.fillStyle = 'white'; g.fillRect(42, 15, 4, 6);
    const paintMesh = (gl, target) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return true;
    };
    return [12, -12, 0].map(dx => {
      const drawn = shutter.blur({ src, overlay: dx ? overlay : null, paintMesh, mode: 2,
        geom: [48, 32, 1], W: 96, H: 64, slide: [dx, 0], taps: 24 });
      if (!drawn) throw Error('No spherical mesh shutter');
      const c = canvas().getContext('2d');
      c.drawImage(shutter.canvas(), 0, 0);
      const scan = y => {
        const px = c.getImageData(0, y, 96, 1).data;
        let n = 0, peak = 0, sum = 0;
        for (let i = 0; i < 96; i++) if (px[4 * i] > 10) {
          peak = Math.max(peak, px[4 * i]); n++; sum += i;
        }
        return { n, peak, x: sum / (n || 1) };
      };
      return { dx, ...scan(17), flipped: scan(46).n };
    });
  });
  await testPage.close();
  const exposed = samples.every(s => !s.flipped && (!s.dx ? !s.n :
    s.n >= 14 && s.peak > 100 && s.peak < 200 && Math.abs(s.x - (43.5 - s.dx / 2)) < 1));
  console.log(exposed ? 'ok' : 'FAIL', 'generator in both directions, then off', samples);
  if (!exposed) failed++;
  for (const dev of pick(quick ? 'ipad-chrome' : 'ipad-chrome,laptop,pixel-10')) {
    const ctx = await browser.newContext(contextOf(dev));
    const page = await ctx.newPage();
    page.on('pageerror', e => { console.error(e.message); failed++; });
    for (const sig of quick ? ['x', '532'] : ['x', '532', '*532']) {
      const charts = quick ? [sig === 'x' ? 'peirce' : 'globe'] : sphereChartsFor(sphereSubtype(makeModel(sig)));
      for (const chart of charts) for (const print of quick ? ['clocks', 'chain'] : ['clocks', 'scrolls', 'chain']) {
        const pose = sig === 'x' && chart === 'peirce' ? '&v=-0.4382777_-0.070729_-0.1427575_0.8846075_-2.2140282_1.7682036' :
          sig === '532' && chart === 'globe' ? '&v=-0.000619_-0.088911_0.9960367_0.0023052' : '';
        await page.goto('about:blank');
        await page.goto(url + '#k=' + sig + '&chart=' + chart + '&print=' + print + '&marks=1' + pose);
        await page.waitForFunction(() => window.orbiflow?.state().marksOn);
        const {x, y, width: w, height: h} = await page.locator('#c2').boundingBox();
        const sample = async () => page.evaluate(() => {
          const info = window.orbiflow.motion.blurInfo();
          const cv = document.getElementById('c2');
          if (!info?.blurActive) return null;
          const tmp = document.createElement('canvas');
          tmp.width = 200; tmp.height = 200;
          const g = tmp.getContext('2d');
          g.drawImage(cv, 0, 0, 200, 200);
          let ink = 0;
          const px = g.getImageData(0, 0, 200, 200).data;
          for (let i = 3; i < px.length; i += 4) if (px[i] > 10) ink++;
          return { inTex: info.marksInTex === true, sharp: !!info.unblurredMarks, ink };
        });
        const frames = [];
        await page.mouse.move(x + w * 0.35, y + h * 0.46);
        await page.mouse.down();
        for (const sign of [1, -1]) {
          for (let i = 1; i <= 6; i++) {
            await page.mouse.move(x + w * (0.5 + sign * (i - 3) * 0.05), y + h * (0.46 + 0.01 * i));
            await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
            const f = await sample();
            if (f) frames.push(f);
          }
        }
        await page.mouse.up();
        const ok = frames.length > 0 && frames.every(f => f.inTex && !f.sharp && (print === 'chain' || !f.ink));
        console.log(ok ? 'ok' : 'FAIL', dev.id, sig, chart, print, frames.length, 'exposures,', frames.filter(f => !f.inTex || f.sharp).length, 'sharp,', Math.max(0, ...frames.map(f => f.ink)), 'top pixels');
        if (!ok) failed++;
        count++;
      }
    }
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(count, 'views,', failed, 'failures');
if (failed) process.exitCode = 1;
