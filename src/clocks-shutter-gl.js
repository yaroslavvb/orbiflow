// clocks-shutter-gl.js — the Clocks through a shutter on the sphere (clocks-view.js draws the picture).
//
// The pane blurs a picture drawn in two dimensions as the hyperbolic plane or the flat plane moves (disc.js,
// chain-gl.js), and the Clocks go through that with the marks. It has no such blur for the sphere, whose own prints
// are drawn another way. So here is one for the Clocks alone, for the three ways a sphere's picture moves:
//   the globe turning           a place of the picture is a point of the sphere; where that point's pattern stood
//   the stereographic chart     a little earlier and a little later is the same point turned back and on, and the
//      turning                  picture there is what the eye had at this place then
//   Peirce's square sliding     the whole picture slides: the same picture a little to either side
// The picture is taken at the frame's own moment and averaged over the way the picture came since the frame before:
// from where each place's pattern stood then to where it stands now, and nothing ahead of that (the page has not
// been there). The average is of light, not of the stored values: a bright scroll smeared over dark ground keeps
// its light, as a thing that moves before the eye does. (Until Sat 12 Dec 2026 the window lay half before the
// frame's moment and half after it, and the stored values were averaged as they stood: at Play x16 the scrolls
// lost a quarter of their light, tools/perf/motion-naturalness.mjs, view clocks16.) A part of the turn during
// which a place's point was on the far side of the globe has no picture, and is left out of the average.
//
// A fast frame's exposure has a soft end (exposure.js): it goes on behind the step for `soft` of a step more, and
// its light rises over that length at the near end and falls over it at the far one (the even step averaged once
// more over that part of itself; a tent of two steps at 1). The moments then stand over the whole length, each
// weighed by the light the exposure has there. An even step turns a thin hand into a flat ribbon with two hard
// ends, and the ends are what an eye at rest sees of a picture too fast to follow (ghost-model.js).
//
// (Peirce's square with the sphere turning has no shutter: where a point of the sphere goes in the square is an
// elliptic integral, which this pass does not have.)

import { warmClockMesh } from './clocks-mesh-gl.js';
import { createGpuFenceTracker } from './gpu-monitor.js';
import { SHUTTER_LIGHT_GLSL } from './gl-utils.js';
import { RING_BAND_HALF, SOFT_SPAN_PX, ringOuterRadius, softEnd } from './exposure.js';

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = vec2(0.5 * (aPos.x + 1.0), 0.5 * (1.0 - aPos.y)); gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;      // the picture, css pixels
uniform vec3 uGeom;      // the chart's middle, and its scale (the globe's radius; the stereographic chart's unit; ring's outer radius)
uniform int uMode;       // 0 the globe, 1 the stereographic chart, 2 a slide, 3 projective disc, 4 equal-area disc, 5 conformal ring
uniform vec3 uAxis;      // the turn's axis
uniform float uAngle;    // the turn over this pass's whole exposure (radians): the step and its soft end, or one short exposure
uniform vec2 uSlide;     // the slide over that time (css pixels)
uniform float uTaps;
uniform int uPass;       // 0 direct, 1 short exposure, 2 collect the short exposures
uniform vec2 uPixels;    // native backing pixels
uniform float uSoft;     // the exposure's soft end, in steps (0: the even step); a short exposure has none
varying vec2 vUv;
// the exposure's light at u steps back from the frame's own moment: it rises over uSoft, holds to 1, falls to 1 + uSoft
float shutW(float u) { return uSoft > 1e-4 ? clamp(min(u, 1.0 + uSoft - u) / uSoft, 0.0, 1.0) : 1.0; }
vec3 turned(vec3 p, float a) { float c = cos(a), s = sin(a); return p * c + cross(uAxis, p) * s + uAxis * dot(uAxis, p) * (1.0 - c); }
// (light for the average, and back: exact inverse cubic pair from gl-utils.js so dark ground and tones round-trip to the last bit across 1-pass and 2-pass turns; n-1212-194952)
${SHUTTER_LIGHT_GLSL}
vec4 light(vec4 c) { return vec4(lightIn(c.rgb), c.a); }
vec4 stored(vec4 c) { return vec4(clamp(lightOut(c.rgb), 0.0, 1.0), c.a); }
void main() {
  // Draw the transparent layer once into the mesh texture. Texture row
  // zero is the top of the canvas and the bottom row of the framebuffer.
  if (uMode == -1) { gl_FragColor = texture2D(uTex, vec2(vUv.x, 1.0 - vUv.y)); return; }
  // Sharp WebGL2 mesh copy for unblurred motion frames (keeps the GL layer active without 2D fallback).
  if (uMode == -2) { gl_FragColor = texture2D(uTex, vUv); return; }
  // Texture row zero is the top of the picture. A short exposure is drawn
  // into another texture, so its output must have that same orientation.
  vec2 uv = uPass == 1 ? vec2(vUv.x, 1.0 - vUv.y) : vUv;
  vec2 s = uv * uSize;
  vec4 acc = vec4(0.0);
  float n = 0.0;
  if (uMode == 2) {
    for (int j = 0; j < 96; j++) {
      if (float(j) >= uTaps) break;
      float u = (1.0 + uSoft) * (float(j) + 0.5) / uTaps, wt = shutW(u);
      if (uPass == 2) u = float(j) / uTaps;
      acc += wt * light(texture2D(uTex, (s + u * uSlide) / uSize));
      n += wt;
    }
    gl_FragColor = stored(acc / max(n, 1e-5));
    gl_FragColor.a = 1.0;
    return;
  }
  if (uMode == 5) {
    vec2 d = s - uGeom.xy;
    float r = length(d);
    float here = abs(uAngle) * r;
    if (r < 1.5 || (uPass == 0 && here < 0.5)) {
      gl_FragColor = texture2D(uTex, uv);
      gl_FragColor.a = 1.0;
      return;
    }
    float taps = uPass == 0 ? clamp(ceil(here / 0.75), 4.0, uTaps) : uTaps;
    float dA = uAngle / taps;
    float du = (1.0 + uSoft) / taps;
    float cStep = cos(dA), sStep = sin(dA);
    float c0 = cos(0.5 * dA), s0 = sin(0.5 * dA);
    vec2 w = uPass == 2 ? d : vec2(d.x * c0 - d.y * s0, d.x * s0 + d.y * c0);
    for (int j = 0; j < 128; j++) {
      if (float(j) >= taps) break;
      vec2 o = uGeom.xy + w;
      if (o.x >= 0.0 && o.x <= uSize.x && o.y >= 0.0 && o.y <= uSize.y) {
        vec4 sampleLight;
        if (uPass == 2) {
          sampleLight = light(texture2D(uTex, o / uSize));
        } else {
          vec2 pixel = o * (uPixels / uSize) - 0.5;
          vec2 at = floor(pixel) + 0.5 + smoothstep(vec2(0.1), vec2(0.9), fract(pixel));
          sampleLight = light(texture2D(uTex, at / uPixels));
        }
        float wt = shutW((float(j) + 0.5) * du);
        float weight = wt * (uPass == 2 ? sampleLight.a : 1.0);
        acc += weight * sampleLight;
        n += weight;
      }
      w = vec2(w.x * cStep - w.y * sStep, w.x * sStep + w.y * cStep);
    }
    gl_FragColor = n > 1e-5 ? stored(acc / n) : texture2D(uTex, uv);
    gl_FragColor.a = uPass == 1 ? (n > 1e-5 ? n / taps : 1.0) : 1.0;
    return;
  }
  vec2 q = (s - uGeom.xy) / uGeom.z;
  q.y = -q.y;
  float r2 = dot(q, q);
  vec3 p;
  if (uMode == 0 || uMode == 3 || uMode == 4) {
    if (r2 >= 1.0) { gl_FragColor = texture2D(uTex, uv); return; }
  }
  if (uMode == 0) {
    p = vec3(q, sqrt(1.0 - r2));
  } else if (uMode == 4) {
    p = vec3(2.0 * sqrt(max(0.0, 1.0 - r2)) * q, 1.0 - 2.0 * r2);
  } else {
    p = vec3(2.0 * q, 1.0 - r2) / (1.0 + r2);
  }
  // (as many moments as leave under a pixel between one and the next at this place: the picture moves the faster
  // the farther the place is from the turn's axis, and in the stereographic chart the farther out it lies)
  float scaleAtP = uMode == 0 ? uGeom.z
    : uMode == 4 ? 0.5 * uGeom.z
    : uGeom.z / max(uMode == 3 ? 0.05 : 0.02, 1.0 + p.z);
  vec3 velocity = cross(uAxis, p);
  float speed = length(velocity);
  if (uMode == 0) speed = min(speed, length(velocity.xy) + speed * uAngle);
  float here = uAngle * speed * scaleAtP;
  float taps = uPass == 2 ? uTaps : clamp(ceil(here / 0.75), uPass == 1 ? 1.0 : 4.0, uTaps);
  float dA = uAngle / taps;
  // (a moment's place in the exposure, in steps back from the frame's own: the middle of its part; collected short
  // exposures are the stairs under the same shape)
  float du = (1.0 + uSoft) / taps;
  float cStep = cos(dA), sStep = sin(dA), oneMc = 1.0 - cStep;
  // (from the frame's own moment back to the frame before: step w incrementally so zero trig executes inside the loop)
  vec3 w = uPass == 2 ? p : turned(p, 0.5 * dA);
  for (int j = 0; j < 96; j++) {
    if (float(j) >= taps) break;
    vec2 o;
    float wt = shutW((float(j) + 0.5) * du);
    if (uMode == 0) {
      if (w.z >= 0.0) {
        o = uGeom.xy + uGeom.z * vec2(w.x, -w.y);
        vec4 sampleLight;
        if (uPass == 2) {
          sampleLight = light(texture2D(uTex, o / uSize));
        } else {
          // The source edges have already had pixel coverage applied (4x MSAA
          // or canvas). Narrow the linear sampler's second tent at each texel
          // centre, leaving the weights positive, symmetric and summing to one.
          vec2 pixel = o * (uPixels / uSize) - 0.5;
          vec2 at = floor(pixel) + 0.5 + smoothstep(vec2(0.1), vec2(0.9), fract(pixel));
          sampleLight = light(texture2D(uTex, at / uPixels));
        }
        float weight = wt * (uPass == 2 ? sampleLight.a : 1.0);
        acc += weight * sampleLight;
        n += weight;
      }
    } else if (uMode == 3) {
      vec3 wa = w.z < 0.0 ? -w : w;
      o = uGeom.xy + (uGeom.z / (1.0 + wa.z)) * vec2(wa.x, -wa.y);
      acc += wt * light(texture2D(uTex, o / uSize));
      n += wt;
    } else if (uMode == 4) {
      if (w.z >= -0.995) {
        float den = sqrt(max(1e-4, 2.0 * (1.0 + w.z)));
        o = uGeom.xy + (uGeom.z / den) * vec2(w.x, -w.y);
        vec4 sampleLight = light(texture2D(uTex, o / uSize));
        float weight = wt * (uPass == 2 ? sampleLight.a : 1.0);
        acc += weight * sampleLight;
        n += weight;
      }
    } else if (w.z >= -0.98) {
      o = uGeom.xy + (uGeom.z / (1.0 + w.z)) * vec2(w.x, -w.y);
      vec4 sampleLight = light(texture2D(uTex, o / uSize));
      float weight = wt * (uPass == 2 ? sampleLight.a : 1.0);
      acc += weight * sampleLight;
      n += weight;
    }
    w = w * cStep + cross(uAxis, w) * sStep + uAxis * (dot(uAxis, w) * oneMc);
  }
  gl_FragColor = n > 1e-5 ? stored(acc / n) : texture2D(uTex, uv);
  // A short exposure straddling the limb contributes only its visible part.
  gl_FragColor.a = uPass == 1 ? n / taps : 1.0;
}`;

// A long sweep uses the group law of a turn. A short exposure of A moments
// over 1/B of a frame, sampled B times starting at 0, has the same sample
// times (j*A + i + 1/2)/(A*B) as one long trailing exposure.
//
// With a soft end the collected short exposures are the stairs under the exposure's shape (a trapezoid; a tent of
// two steps at `soft` 1), each weighed by the shape's height at its middle. Twelve stairs over a tent leave what
// a true tent leaves (read on the globe's own shutter, sphere-gl.js: 3.8 jnd against 3.8, where an even step left
// 18), so a soft exposure is cut into up to twelve.
export function globeExposure(taps, soft = 0) {
  // Keep even the longest requested exposure within 96 moments (8 x 12, or 12 x 8 under a soft end).
  const groups = soft > 0 ? Math.min(12, Math.floor(Math.sqrt(taps * (1 + soft)))) : Math.min(8, Math.floor(Math.sqrt(taps)));
  return { groups, inner: Math.ceil(taps / groups) };
}

// Bounded upload region + motion-blurred resolution for the transparent sphere overlay (marks/names/rim).
// On a full-bleed retina laptop (3410x2164 = 7.38 MP), uploading the entire 2D canvas to WebGL2 every frame
// stalls WebKit CoreGraphics readback for ~17 ms (dropping Scrolls/Clocks with marks=1 to 30 fps; n-1212-195231).
// Circular sphere charts (globe=0, projdisc=3, lambert=4) clip all overlay ink to (cx, cy, R) plus the thin rim,
// and shutter frames are motion-blurred over >= 1.5 CSS px (>= 3 device px), so downsampling > 1.2 MP HiDPI
// overlays to 1x CSS pixels cuts upload bandwidth 4-8x while leaving rest frames at native 2x DPR.
export function overlayUploadBounds(mode, W, H, w, h, geom) {
  const scaleX = w / Math.max(1, W), scaleY = h / Math.max(1, H);
  let x0 = 0, y0 = 0, x1 = w, y1 = h;
  if ((mode === 0 || mode === 3 || mode === 4) && geom && geom[2] > 0) {
    const pad = 8;
    const cx0 = Math.max(0, Math.floor(geom[0] - geom[2] - pad));
    const cy0 = Math.max(0, Math.floor(geom[1] - geom[2] - pad));
    const cx1 = Math.min(Math.ceil(W), Math.ceil(geom[0] + geom[2] + pad));
    const cy1 = Math.min(Math.ceil(H), Math.ceil(geom[1] + geom[2] + pad));
    x0 = Math.max(0, Math.min(w, Math.round(cx0 * scaleX)));
    y0 = Math.max(0, Math.min(h, Math.round(cy0 * scaleY)));
    x1 = Math.max(x0, Math.min(w, Math.round(cx1 * scaleX)));
    y1 = Math.max(y0, Math.min(h, Math.round(cy1 * scaleY)));
  }
  const sw = x1 - x0, sh = y1 - y0;
  if (sw < 2 || sh < 2) return null;
  const downsample = sw * sh > 1_200_000 && (scaleX > 1.05 || scaleY > 1.05);
  const tw = downsample ? Math.max(2, Math.round(sw / Math.max(1, scaleX))) : sw;
  const th = downsample ? Math.max(2, Math.round(sh / Math.max(1, scaleY))) : sh;
  const full = x0 === 0 && y0 === 0 && sw === w && sh === h && tw === w && th === h;
  return { x0, y0, sw, sh, tw, th, full };
}

/**
 * `under`: the Clocks' own canvas; the shutter's canvas is laid right over it, and shown only while a blurred
 * picture is on it.
 *   blur({ src, W, H, mode, geom: [cx, cy, scale], axis, angle, slide, taps, soft })   true if the picture was drawn
 *     (`soft`: the exposure's soft end, in steps; `taps` are laid over the whole of it)
 *   hide()                                                                       the canvas put away
 *   isShown()
 */
export function createClocksShutter(under) {
  let cv = null, gl = null, prog = null, tex = null, loc = null, dead = false, shown = false;
  let fence = null, frameSeq = 0;
  let overlayTex = null, overlayTexW = 0, overlayTexH = 0, overlayCv = null, overlayCtx = null;
  let target = null, targetW = 0, targetH = 0;
  let shortTex = null, shortTarget = null, shortW = 0, shortH = 0, passes = 1, moments = 0;
  function init() {
    if (gl || dead) return !!gl;
    if (typeof document === 'undefined' || !under || !under.parentElement) { dead = true; return false; }
    cv = document.createElement('canvas');
    cv.className = 'clocks clocks-gl';
    cv.setAttribute('aria-hidden', 'true');
    cv.hidden = true;
    under.parentElement.insertBefore(cv, under.nextSibling);
    // (the picture is kept between frames: the page's own probe of what is shown looks at this canvas when it has time to)
    const options = { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true };
    gl = cv.getContext('webgl2', options) || cv.getContext('webgl', options);
    if (!gl) { dead = true; cv.remove(); return false; }
    const make = (type, text) => { const sh = gl.createShader(type); gl.shaderSource(sh, text); gl.compileShader(sh); return sh; };
    const vs = make(gl.VERTEX_SHADER, VERT), fs = make(gl.FRAGMENT_SHADER, FRAG);
    prog = gl.createProgram();
    if (prog) { gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.bindAttribLocation(prog, 0, 'aPos'); gl.linkProgram(prog); }
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!prog || !gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (prog) gl.deleteProgram(prog);
      dead = true; gl = null; cv.remove(); return false;
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    loc = {};
    for (const name of ['uTex', 'uSize', 'uGeom', 'uMode', 'uAxis', 'uAngle', 'uSlide', 'uTaps', 'uPixels', 'uPass', 'uSoft']) loc[name] = gl.getUniformLocation(prog, name);
    fence = createGpuFenceTracker(gl);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; gl = null; shown = false; cv.hidden = true; overlayTex = null; overlayTexW = 0; overlayTexH = 0; if (fence) fence.onContextLost(); });
    return true;
  }
  const DEFAULT_AXIS = [0, 0, 1];
  const hide = () => { if (cv && shown) { cv.hidden = true; shown = false; } };
  function prepare(w, h, mesh = false) {
    if (!(w >= 2 && h >= 2) || !init()) return false;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    if (mesh) {
      if (!gl.createVertexArray) return false;
      if (!target || targetW !== w || targetH !== h) {
        if (!target) target = gl.createFramebuffer();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (!ok) return false;
        targetW = w; targetH = h;
      }
    }
    return true;
  }
  function prepareShort(w, h) {
    if (!gl.createVertexArray) return false;
    if (shortW === w && shortH === h) return true;
    if (!shortTex) shortTex = gl.createTexture();
    if (!shortTarget) shortTarget = gl.createFramebuffer();
    if (!shortTex || !shortTarget) return false;
    gl.bindTexture(gl.TEXTURE_2D, shortTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shortTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shortTex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (ok) { shortW = w; shortH = h; }
    return ok;
  }
  function shortSize(w, h, W, H) {
    if (w * h > 1_200_000 && W > 2 && H > 2 && w > W * 1.2) {
      return [Math.max(2, Math.round(W)), Math.max(2, Math.round(H))];
    }
    return [w, h];
  }
  function blur(o) {
    if (!o || !o.src || !(o.W > 2) || !(o.H > 2)) return false;
    const w = o.src.width, h = o.src.height;
    if (!prepare(w, h, !!o.paintMesh)) return false;
    if (fence) fence.poll();
    if (o.paintMesh && !o.paintMesh(gl, target, w, h, true)) return false;
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (o.paintMesh && o.overlay) {
      const bounds = overlayUploadBounds(o.mode, o.W, o.H, w, h, o.geom);
      if (bounds) {
        let srcOv = o.overlay, ovW = o.overlay.width || w, ovH = o.overlay.height || h;
        let vx = 0, vy = 0, vw = w, vh = h;
        if (!bounds.full && typeof o.overlay.tagName === 'string' && typeof document !== 'undefined') {
          if (!overlayCv) {
            overlayCv = document.createElement('canvas');
            overlayCtx = overlayCv && typeof overlayCv.getContext === 'function' ? overlayCv.getContext('2d') : null;
          }
          if (overlayCtx && typeof overlayCtx.drawImage === 'function') {
            if (overlayCv.width !== bounds.tw || overlayCv.height !== bounds.th) {
              overlayCv.width = bounds.tw; overlayCv.height = bounds.th;
            }
            overlayCtx.globalCompositeOperation = 'copy';
            overlayCtx.drawImage(o.overlay, bounds.x0, bounds.y0, bounds.sw, bounds.sh, 0, 0, bounds.tw, bounds.th);
            srcOv = overlayCv; ovW = bounds.tw; ovH = bounds.th;
            vx = bounds.x0; vy = bounds.y0; vw = bounds.sw; vh = bounds.sh;
          }
        }
        if (!overlayTex) {
          overlayTex = gl.createTexture();
          if (!overlayTex) return false;
          gl.bindTexture(gl.TEXTURE_2D, overlayTex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          overlayTexW = overlayTexH = 0;
        } else gl.bindTexture(gl.TEXTURE_2D, overlayTex);
        try {
          if (typeof gl.texSubImage2D === 'function' && overlayTexW === ovW && overlayTexH === ovH) {
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, srcOv);
          } else {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcOv);
            overlayTexW = ovW; overlayTexH = ovH;
          }
        } catch { return false; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        if (vx !== 0 || vy !== 0 || vw !== w || vh !== h) gl.viewport(vx, vy, vw, vh);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1i(loc.uTex, 0);
        gl.uniform1i(loc.uMode, -1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (vx !== 0 || vy !== 0 || vw !== w || vh !== h) gl.viewport(0, 0, w, h);
        gl.bindTexture(gl.TEXTURE_2D, tex);
      }
    }
    if (!o.paintMesh) {
      targetW = targetH = 0;
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o.src); } catch { return false; }
    }
    gl.uniform1i(loc.uTex, 0);
    gl.uniform2f(loc.uSize, o.W, o.H);
    gl.uniform2f(loc.uPixels, w, h);
    gl.uniform3f(loc.uGeom, o.geom[0], o.geom[1], o.geom[2]);
    gl.uniform1i(loc.uMode, o.mode);
    const ax = o.axis || DEFAULT_AXIS;
    gl.uniform3f(loc.uAxis, ax[0], ax[1], ax[2]);
    const sx = o.slide ? o.slide[0] : 0, sy = o.slide ? o.slide[1] : 0;
    const maxCap = o.mode === 5 ? 128 : 96;
    const taps = Math.max(1, Math.min(maxCap, Math.round(o.taps || 8)));
    // (the moments stand over the whole exposure: the step and, behind it, its soft end)
    const soft = o.soft > 0 ? Math.min(1, o.soft) : 0, reach = (o.angle || 0) * (1 + soft);
    const [sw, sh] = shortSize(w, h, o.W, o.H);
    const canSplit = ((o.mode >= 0 && o.mode <= 4) || (o.mode === 5 && !(soft > 0))) && taps >= 16 && prepareShort(sw, sh);
    const split = canSplit ? globeExposure(taps, soft) : null;
    if (split) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shortTarget);
      if (sw !== w || sh !== h) gl.viewport(0, 0, sw, sh);
      gl.uniform1i(loc.uPass, 1);
      gl.uniform1f(loc.uSoft, 0);
      gl.uniform1f(loc.uAngle, reach / split.groups);
      gl.uniform2f(loc.uSlide, (sx * (1 + soft)) / split.groups, (sy * (1 + soft)) / split.groups);
      gl.uniform1f(loc.uTaps, split.inner);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (sw !== w || sh !== h) gl.viewport(0, 0, w, h);
      gl.bindTexture(gl.TEXTURE_2D, shortTex);
    }
    gl.uniform1i(loc.uPass, split ? 2 : 0);
    gl.uniform1f(loc.uSoft, soft);
    gl.uniform1f(loc.uAngle, reach);
    gl.uniform2f(loc.uSlide, split ? sx * (1 + soft) : sx, split ? sy * (1 + soft) : sy);
    gl.uniform1f(loc.uTaps, split ? split.groups : taps);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (fence) fence.push();
    frameSeq += 1;
    passes = split ? 2 : 1;
    moments = split ? split.groups * split.inner : taps;
    if (!shown) { cv.hidden = false; shown = true; }
    return true;
  }
  function getGpuMetrics() {
    if (!shown || !gl || !fence) return null;
    const fst = fence.stats();
    return {
      source: 'clocks-shutter-gl',
      gpuGeneration: fst.generation,
      gpuFrameSeq: frameSeq,
      gpuMs: null, gpuMsP95: null, gpuMsMax: null,
      gpuInFlight: fst.inFlight,
      gpuQueueMs: +fst.queueMs.toFixed(2),
      gpuQueueMsMax: +fst.queueMsMax.toFixed(2),
      lifetimeGpuQueueMsMax: +fst.lifetimeQueueMsMax.toFixed(2),
      gpuFenceSeq: fst.fenceSeq, gpuFencePollSeq: fst.pollSeq, gpuFenceGen: fst.generation,
      gpuOldestFenceSeq: fst.oldestFenceSeq,
      fboPasses: passes, drawCalls: passes,
      renderW: cv ? cv.width : 0, renderH: cv ? cv.height : 0,
      totalCompiles: 1, totalFboAllocs: 0, compiles: 1, fboAllocs: 0,
      shutTaps: moments,
      timerSupported: false,
    };
  }
  function present(o) {
    if (!o || !o.src || !o.paintMesh || !(o.W > 2) || !(o.H > 2)) return false;
    const w = o.src.width, h = o.src.height;
    if (!prepare(w, h, true)) return false;
    if (fence) fence.poll();
    if (!o.paintMesh(gl, target, w, h, true)) return false;
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(loc.uTex, 0);
    gl.uniform1i(loc.uMode, -2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (fence) fence.push();
    frameSeq += 1;
    passes = 1;
    moments = 0;
    if (!shown) { cv.hidden = false; shown = true; }
    return true;
  }
  function warm(w, h, mesh, globe = false, W = 0, H = 0) {
    if (shown || !prepare(w, h, mesh)) return false;
    if (globe) { const [sw, sh] = shortSize(w, h, W, H); prepareShort(sw, sh); }   // (the target between a long turn's two passes: where a mesh is laid, rehearse() makes it)
    return !mesh || warmClockMesh(gl, target, w, h);
  }
  /** The moving picture once, onto the shutter's own source, while nothing of it shows; on a globe with the target between a long turn's two passes. */
  function rehearse(w, h, paintMesh, globe = false, W = 0, H = 0) {
    const [sw, sh] = shortSize(w, h, W, H);
    if (shown || !prepare(w, h, true) || !prepareShort(sw, sh) || !paintMesh(gl, target, w, h)) return false;
    if (typeof gl.scissor === 'function' && gl.SCISSOR_TEST !== undefined) {
      // Compile and execute FRAG's GPU pipeline during idle turn 3 (cv stays hidden) so first motion never stalls.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 1, 1);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc.uTex, 0);
      gl.uniform2f(loc.uSize, w, h);
      gl.uniform2f(loc.uPixels, w, h);
      gl.uniform3f(loc.uGeom, 0.5 * w, 0.5 * h, 0.4 * Math.min(w, h));
      gl.uniform1i(loc.uMode, globe ? 0 : 3);
      gl.uniform3f(loc.uAxis, 0, 0, 1);
      gl.uniform2f(loc.uSlide, 0, 0);
      gl.uniform1i(loc.uPass, 0);
      gl.uniform1f(loc.uSoft, 0);
      gl.uniform1f(loc.uAngle, 0.01);
      gl.uniform1f(loc.uTaps, 6);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    }
    return true;
  }
  return { blur, present, warm, rehearse, hide, getGpuMetrics, passes: () => passes, moments: () => moments, isShown: () => shown, canvas: () => cv };
}

/**
 * Pure conformal-ring shutter exposure plan (`uMode == 5`):
 *   - measures travel at the outer frieze band (`ringOuterRadius`, never empty viewport corners)
 *   - ramps smoothly from 1.5 to 3.0 CSS px
 *   - adds trailing trapezoid `soft` above `softSizes(spanPx).from`, bounded by `prevStepPx`
 *   - chooses up to 128 radius-adaptive taps (`<= 0.90 CSS px` spacing even on 112 px flicks).
 */
export function planRingShutter({
  dTh = 0,
  ringMid = 0,
  ringKappa = 0,
  W = 0,
  H = 0,
  cx = W * 0.5,
  cy = H * 0.5,
  shutter = 2,
  prevStepPx = Infinity,
  stripHalf = RING_BAND_HALF,
  maxTaps = 128,
} = {}) {
  const corner = W > 0 && H > 0 ? Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) : Infinity;
  const outerR = ringOuterRadius(ringMid, ringKappa, stripHalf, corner);
  const ang = Number.isFinite(dTh) ? dTh : 0;
  const rawStepPx = Math.abs(ang) * outerR;
  if (!(rawStepPx >= 1.5) || !(shutter > 0)) return null;
  const scale = Math.min(1, shutter);
  const ramp = Math.min(1, (rawStepPx - 1.5) / 1.5);
  const stepPx = rawStepPx * scale * ramp;
  const angle = ang * scale * ramp;
  const spanPxScreen = W > 0 && H > 0 ? Math.min(W, H) : SOFT_SPAN_PX;
  const soft = softEnd(stepPx, shutter, prevStepPx, spanPxScreen);
  const spanPx = stepPx * (1 + soft);
  const cap = Math.max(6, Math.min(128, Math.round(maxTaps || 128)));
  const taps = Math.max(6, Math.min(cap, Math.ceil(spanPx / 0.75)));
  return {
    W,
    H,
    mode: 5,
    geom: [cx, cy, outerR],
    angle,
    soft,
    taps,
    stepPx,
    spanPx,
  };
}
