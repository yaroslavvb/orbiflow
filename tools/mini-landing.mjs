#!/usr/bin/env node
// Solve the landing of Orbiflow Mini beforehand. Chrome solves its flow with Mini's own code, writes the film of it as
// one picture, mini/landing.webp, and reads that back to say how far off it is. mini/test/landing.txt gets a mark of
// the fluid, by which npm test in mini/ tells that a change of the fluid needs a new picture.
//   node tools/mini-landing.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fluidMark } from '../mini/test/kit.js';
import { REPO_ROOT, loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';

const mini = join(REPO_ROOT, 'mini');

// This runs in the page.
async function solve() {
  const files = 'landing compute prints/jets prints/jets/film render/gpu viewer/link viewer/state'.split(' ');
  const mini = Object.assign({}, ...(await Promise.all(files.map((file) => import(`/${file}.js`)))));
  const { landing, compute, default: jets, image, periods, gpu, decode, update } = mini;
  const { scene, tc, nozzle } = update({}, decode(''));
  const canvas = document.createElement('canvas');

  // The shots of a film, each as its texels. The passes that take them have these names.
  async function filmOf(flow) {
    landing.flow = flow;
    const card = gpu(canvas);
    const shots = new Map();
    function pass(code, constants) {
      const draw = card.pass(code, constants);
      if (!/pack\((flow|developed)\(p\),turn\)/.test(code)) return draw;
      return (target, values) => (shots.set(target.texture, target), draw(target, values));
    }
    const advance = jets.create({ ...card, pass }, scene, compute(), tc);
    card.build();
    while (!flow && advance({ delta: 0, view: {}, nozzle, scale: 1 }).solved < periods.flow / periods.ink)
      await new Promise(requestAnimationFrame);
    const film = [...shots.values()].map(({ buffer, width, height }) => {
      const texels = new Float32Array(4 * width * height);
      card.gl.bindFramebuffer(card.gl.FRAMEBUFFER, buffer);
      card.gl.readPixels(0, 0, width, height, card.gl.RGBA, card.gl.FLOAT, texels);
      return { width, height, texels };
    });
    card.dispose();
    return film;
  }

  // Some of the shots go onto a sheet of paper, as film.js reads them. The large nozzles forgive the small
  // errors of a picture that is a third as heavy. Thin streams get knots from them.
  const film = await filmOf(null);
  const [{ width, height }] = film;
  const deep = image.shots + 1;
  const paper = new OffscreenCanvas(2 * width, deep * height);
  const context = paper.getContext('2d');
  const picture = context.createImageData(paper.width, paper.height);
  let fastest = 0;
  for (let shot = 0; shot < deep; shot++) {
    const { texels } = film[((shot % image.shots) * film.length) / image.shots];
    for (let i = 0; i < 2 * width * height; i++) {
      const v = texels[4 * Math.floor(i / 2) + (i % 2)];
      const root = Math.sign(v) * Math.sqrt(Math.abs(v) / image.fastest);
      const [x, row] = [(Math.floor(i / 2) % width) + (i % 2) * width, Math.floor(i / 2 / width)];
      const gray = 127.5 + 127.5 * root;
      picture.data.set([gray, gray, gray, 255], 4 * (2 * width * (row * deep + shot) + x));
      fastest = Math.max(fastest, Math.abs(v));
    }
  }
  context.putImageData(picture, 0, 0);
  const blob = await paper.convertToBlob({ type: 'image/webp', quality: 0.95 });

  const flow = Object.assign(new Image(), { src: URL.createObjectURL(blob) });
  await flow.decode();
  let [error, size] = [0, 0];
  for (const [i, { texels }] of (await filmOf(flow)).entries())
    film[i].texels.forEach((v, k) => {
      if (k % 4 > 1) return;
      error += (texels[k] - v) ** 2;
      size += v ** 2;
    });
  const about = {
    shots: film.length,
    width,
    height,
    fastest,
    most: image.fastest,
    off: Math.sqrt(error / size),
  };
  return { ...about, bytes: [...new Uint8Array(await blob.arrayBuffer())] };
}

const { chromium } = await loadPlaywright();
const args = ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal'];
const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args });
try {
  const page = await browser.newPage();
  await page.route('http://mini/**', (route) => {
    const { pathname } = new URL(route.request().url());
    return route.fulfill(pathname === '/' ? { body: '' } : { path: join(mini, pathname) });
  });
  await page.goto('http://mini/');
  const { bytes, shots, width, height, fastest, most, off } = await page.evaluate(solve);
  console.log(`${shots} shots of ${width} × ${height}, as fast as ${fastest.toFixed(3)}`);
  if (fastest > most) throw Error(`The picture has room for ${most}, see prints/jets/film.js`);
  writeFileSync(join(mini, 'landing.webp'), Buffer.from(bytes));
  writeFileSync(join(mini, 'test/landing.txt'), fluidMark() + '\n');
  console.log(`mini/landing.webp has ${bytes.length} bytes, and its flow is ${(100 * off).toFixed(1)} % off`);
} finally {
  await browser.close();
}
