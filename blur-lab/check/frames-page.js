// The browser's half of frames.mjs. It draws with the lab's own painter and works out the right picture by itself.
import { surface } from '../../mini/surface.js';
import { assign } from '../../mini/time-color.js';
import { aim } from '../aim.js';
import { after, exp, move } from '../flow.js';
import { motion, steady, wheel } from '../motion.js';
import { painter } from '../picture.js';
import { retina } from '../retina.js';
import { plain } from '../shutter.js';

const canvas = document.body.appendChild(document.createElement('canvas'));
const paint = painter(canvas);
const { gl } = paint;
const paths = motion(1);
let look, k, scene;

/** A surface, seen from its opening after a turn in half turns and a slide in pixels. */
function open(sig, size, dpr, { zoom = 1, turn = 0, go = [0, 0] } = {}) {
  scene = surface(sig);
  const tc = assign(scene, '');
  paint.show(scene, tc);
  k = scene.G.curvature;
  fit(size, dpr, zoom);
  paint.resize(size, dpr);
  paths.stand(scene, tc, scene.opening);
  paths.go(exp(k, [(turn * Math.PI) / 2, 0, 0]));
  paths.go(exp(k, [0, ...go.map((x) => x / look.unit)]));
  for (let i = 0; i < 240; i++) paint.flow(1 / 60, look);
}
/** As large as stage.js makes it. */
function fit(size, dpr, zoom) {
  const rim = 0.47 * Math.min(...size);
  const radius = (k ? rim : (0.4 * Math.min(...size)) / Math.sqrt(24)) * zoom;
  look = { k, size, dpr, rim, lens: [size[0] / 2, size[1] / 2, radius], unit: radius / (k ? 1 : 0.5) };
}

const light = Float64Array.from({ length: 256 }, (_, i) => (i <= 10.31 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const code = (l) => 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
function read([x, y, w, h]) {
  paint.present(look, []);
  const out = new Uint8Array(4 * w * h);
  gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return out;
}
const seam = [0, 0, 0, 0]; // none
const view = (pose = paths.pose()) => ({ ...look, pose });

/** One shutter on one motion, against the mean of `count` sharp pictures. The answer has the errors in steps of 255. */
function compare({ kind = 'slide', px, before, angle = 20, dot = 'moves', hand = false, ...shutter }, crop, count) {
  const [now, last] = [px, before ?? px].map((speed) => steady({ kind, speed, angle }, look));
  const at = kind === 'spin' ? [0, (wheel * look.rim) / look.unit] : [0, 0];
  const how = aim({ ...plain, ...shutter }, { now, before: last, dot: at, moves: dot === 'moves', ahead: !hand }, look);
  const { length, soft, gap, layer, crisp, follow, eye } = how;
  const [x, y, w, h] = crop;

  // Where the pattern was t steps ago, as a motion from where it is, and where an eye on the dot was.
  const ago = (t) => (t <= 1 ? exp(k, now, -t) : after(k, exp(k, last, 1 - t), exp(k, now, -1)));
  const eyeAt = (t) => move(k, ago(t), at);
  const open = length * (1 + soft) * (1 - gap / px); // (a gap is tried on a slide of the plane, where all is as fast)
  const middle = hand ? open / 2 : -0.5;
  const at0 = hand ? 0 : middle; // the moment that the picture is made for
  // An eye that goes on smears each picture over its way, and what comes from beside the crop goes in too.
  const fastest = Math.max(1, (before ?? px) / px) * Math.hypot(...eye) * look.dpr;
  const rim = Math.ceil(fastest * Math.max(crisp && 0.5, follow * (open + 0.5))) + 2;
  const [W, H] = [w + 2 * rim, h + 2 * rim];
  const sum = new Float64Array(3 * W * H);
  const frozen = aim({ ...plain, blur: 0 }, { now: [0, 0, 0], dot: at }, look);
  function add(t, share) {
    paint.sharp(view(paths.seen(ago(t))), false, [frozen]);
    paint.expose(view(paths.seen(ago(t))), frozen, { seam });
    const got = read([x - rim, y - rim, W, H]);
    // The eye is `off` device pixels from where it is at that moment.
    const [a, b] = [eyeAt(t), eyeAt(at0)];
    const off = [0, 1].map((i) => follow * (a[i] - b[i]) * look.unit * look.dpr);
    const [i0, j0] = off.map(Math.floor);
    const [u, v] = [off[0] - i0, off[1] - j0];
    for (let r = 0; r < H; r++)
      for (let c = 0; c < W; c++)
        for (let p = 0; p < 3; p++) {
          const take = (dc, dr) => light[got[4 * (Math.min(H - 1, Math.max(0, r + j0 + dr)) * W + Math.min(W - 1, Math.max(0, c + i0 + dc))) + p]];
          const l = follow ? (1 - v) * ((1 - u) * take(0, 0) + u * take(1, 0)) + v * ((1 - u) * take(0, 1) + u * take(1, 1)) : light[got[4 * (r * W + c) + p]];
          sum[3 * (r * W + c) + p] += share * l;
        }
  }
  const n = open ? count : 1;
  const all = Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * open);
  const shares = all.map((s) => (soft ? Math.min(1, Math.min(s, open - s) / soft) : 1));
  const total = shares.reduce((a, b) => a + b);
  all.forEach((s, i) => add(middle - open / 2 + s, ((1 - layer) * shares[i]) / total));
  if (layer) add(at0, layer);
  let right = sum;
  if (crisp) right = crispened(sum, W, H, eye.map((x) => x * look.dpr), crisp);

  paint.sharp(view(), false, [how]);
  paint.expose(view(), how, { seam });
  return { ...apart(crop, right, rim), moments: how.moments, reach: how.reach };
}
/** How far the board is from the right light, which goes on by a rim round this crop. */
function apart(crop, right, rim) {
  const [, , w, h] = crop;
  const got = read(crop);
  const errors = [];
  let square = 0;
  for (let r = 0; r < h; r++)
    for (let c = 0; c < w; c++) {
      let worst = 0;
      for (let p = 0; p < 3; p++) {
        const e = got[4 * (r * w + c) + p] - code(right[3 * ((r + rim) * (w + 2 * rim) + c + rim) + p]);
        square += e * e;
        worst = Math.max(worst, Math.abs(e));
      }
      errors.push(worst);
    }
  errors.sort((a, b) => a - b);
  return { rms: Math.sqrt(square / errors.length / 3), most: errors[Math.floor(0.99 * errors.length)] };
}

/** What an eye adds up in a tenth of a second, against each picture as it passes the eye. For a slide of the plane. */
function added({ px, moves, ...more }, crop) {
  const [hz, n, parts] = [60, 6, 48];
  const shutter = { ...plain, ...more, rate: hz };
  const now = steady({ kind: 'slide', speed: px, angle: 20 }, look);
  const pose = paths.pose();
  const seen = (way) => paths.seen(way, pose);
  const aimed = (shutter, way) => aim(shutter, way, look);
  const pictures = retina(paint, { hz, look, moves, second: now.map((x) => x * hz), dot: [0, 0], lines: false, seen, aimed, sides: [{ shutter, seam }] });
  while (!pictures.next().done);
  const sum = read(crop);
  const [x, y, w, h] = crop;
  const right = new Float64Array(3 * w * h);
  const how = aim(shutter, { now, dot: [0, 0], moves, ahead: true }, look);
  const full = [0, 0, canvas.width, canvas.height];
  for (let i = n; i > 0; i--) {
    paint.sharp(view(seen(exp(k, now, -i))), false, [how]);
    paint.expose(view(seen(exp(k, now, -i))), how, { seam });
    const got = read(full);
    for (let part = 0; part < parts; part++) {
      // It stands from i steps before the end to i - 1, and the eye was this far back then, in device pixels.
      const back = i - (part + 0.5) / parts;
      const off = moves ? now.slice(1).map((v) => -v * back * look.unit * look.dpr) : [0, 0];
      const [i0, j0] = off.map(Math.floor);
      const [u, v] = [off[0] - i0, off[1] - j0];
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++)
          for (let p = 0; p < 3; p++) {
            const take = (dc, dr) => light[got[4 * ((y + r + j0 + dr) * canvas.width + x + c + i0 + dc) + p]];
            const l = (1 - v) * ((1 - u) * take(0, 0) + u * take(1, 0)) + v * ((1 - u) * take(0, 1) + u * take(1, 1));
            right[3 * (r * w + c) + p] += l / n / parts;
          }
    }
  }
  // The board has the last of these pictures now, and the sum has to be compared.
  const errors = Array.from({ length: w * h }, (_, i) => Math.max(...[0, 1, 2].map((p) => Math.abs(sum[4 * i + p] - code(right[3 * i + p]))))).sort((a, b) => a - b);
  return { rms: Math.hypot(...errors) / Math.sqrt(errors.length), most: errors[Math.floor(0.99 * errors.length)] };
}

/** The brightest that is left outside of the disc by a fast motion, after a picture that filled the window. */
function outside({ kind = 'slide', px, hand = false, ...shutter }, before) {
  const { size, dpr } = look;
  const draw = () => {
    const at = kind === 'spin' ? [0, (wheel * look.rim) / look.unit] : [0, 0];
    const how = aim({ ...plain, ...shutter }, { now: steady({ kind, speed: px, angle: 20 }, look), dot: at, moves: true, ahead: !hand }, look);
    paint.sharp(view(), false, [how]);
    paint.expose(view(), how, { seam });
    return how;
  };
  fit(size, dpr, before);
  draw();
  fit(size, dpr, 1);
  const { away } = draw();
  const got = read([0, 0, canvas.width, canvas.height]);
  let most = 0;
  for (let r = 0; r < canvas.height; r++)
    for (let c = 0; c < canvas.width; c++) {
      if (Math.hypot(c + 0.5 - canvas.width / 2, r + 0.5 - canvas.height / 2) < (1 + away) * look.unit * dpr + 4) continue;
      for (let p = 0; p < 3; p++) most = Math.max(most, got[4 * (r * canvas.width + c) + p]);
    }
  return most;
}

// What the hold will take along a straight way, put in again, but of the brightness alone. The way is in device pixels, y
// down.
function crispened(f, W, H, [x, y], crisp) {
  const n = 64;
  const out = new Float64Array(f.length);
  const bright = Float64Array.from({ length: W * H }, (_, i) => 0.2126 * f[3 * i] + 0.7152 * f[3 * i + 1] + 0.0722 * f[3 * i + 2]);
  for (let r = 0; r < H; r++)
    for (let c = 0; c < W; c++) {
      let left = 0;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n - 0.5;
        const [a, b] = [Math.min(W - 1.001, Math.max(0, c + t * x)), Math.min(H - 1.001, Math.max(0, r - t * y))];
        const [i0, j0] = [Math.floor(a), Math.floor(b)];
        const take = (dc, dr) => bright[(j0 + dr) * W + i0 + dc];
        left += ((1 - (b - j0)) * ((1 - (a - i0)) * take(0, 0) + (a - i0) * take(1, 0)) + (b - j0) * ((1 - (a - i0)) * take(0, 1) + (a - i0) * take(1, 1))) / n;
      }
      const here = bright[r * W + c];
      const more = Math.max(0, here + crisp * (here - left)) / Math.max(here, 1e-9);
      for (let p = 0; p < 3; p++) out[3 * (r * W + c) + p] = Math.min(1, f[3 * (r * W + c) + p] * more);
    }
  return out;
}

/** What it costs the graphics card to expose the whole window once, in ms: the least of some runs. */
function cost({ kind = 'slide', px, sharp = false, ...shutter }) {
  const now = steady({ kind, speed: px, angle: 20 }, look);
  const at = kind === 'spin' ? [0, (wheel * look.rim) / look.unit] : [0, 0];
  const how = aim({ ...plain, ...shutter }, { now, dot: at, moves: true, ahead: true }, look);
  const one = new Uint8Array(4);
  const done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
  const run = () => {
    paint.present(look, []);
    done();
    const began = performance.now();
    for (let i = 0; i < 4; i++) {
      if (sharp) paint.sharp(view(), false, [how]);
      paint.expose(view(), how, { seam });
    }
    paint.present(look, []);
    done();
    return (performance.now() - began) / 4;
  };
  return { ms: Math.min(...Array.from({ length: 12 }, run)), moments: how.moments };
}
window.check = { open, compare, added, outside, cost };
