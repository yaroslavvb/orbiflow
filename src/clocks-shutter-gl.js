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
// (Peirce's square with the sphere turning has no shutter: where a point of the sphere goes in the square is an
// elliptic integral, which this pass does not have.)

import { warmClockMesh } from './clocks-mesh-gl.js';
import { createGlProbe } from './gl-probe.js';

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = vec2(0.5 * (aPos.x + 1.0), 0.5 * (1.0 - aPos.y)); gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;      // the picture, css pixels
uniform vec3 uGeom;      // the chart's middle, and its scale (the globe's radius; the stereographic chart's unit)
uniform int uMode;       // 0 the globe, 1 the stereographic chart, 2 a slide, 3 projective disc, 4 equal-area disc
uniform vec3 uAxis;      // the turn's axis
uniform float uAngle;    // the turn the picture made since the frame before (radians): the shutter's whole way
uniform vec2 uSlide;     // the slide over that time (css pixels)
uniform float uTaps;
uniform int uPass;       // 0 direct, 1 short exposure, 2 collect the short exposures
uniform vec2 uPixels;    // native backing pixels
varying vec2 vUv;
vec3 turned(vec3 p, float a) { float c = cos(a), s = sin(a); return p * c + cross(uAxis, p) * s + uAxis * dot(uAxis, p) * (1.0 - c); }
// (light for the average, and back: fast IEC polynomial inside the loop, exact gamma once on output)
vec4 light(vec4 c) {
  vec3 x = max(c.rgb, vec3(0.0));
  return vec4(x * (x * (0.305306011 * x + 0.682171111) + 0.012522878), c.a);
}
vec4 stored(vec4 c) {
  vec3 x = max(c.rgb, vec3(0.0));
  return vec4(max(1.055 * pow(x, vec3(1.0 / 2.4)) - 0.055, vec3(0.0)), c.a);
}
void main() {
  // Draw the transparent layer once into the mesh texture. Texture row
  // zero is the top of the canvas and the bottom row of the framebuffer.
  if (uMode == -1) { gl_FragColor = texture2D(uTex, vec2(vUv.x, 1.0 - vUv.y)); return; }
  // Texture row zero is the top of the picture. A short exposure is drawn
  // into another texture, so its output must have that same orientation.
  vec2 uv = uPass == 1 ? vec2(vUv.x, 1.0 - vUv.y) : vUv;
  vec2 s = uv * uSize;
  vec4 acc = vec4(0.0);
  float n = 0.0;
  if (uMode == 2) {
    for (int j = 0; j < 96; j++) {
      if (float(j) >= uTaps) break;
      acc += light(texture2D(uTex, (s + ((float(j) + 0.5) / uTaps) * uSlide) / uSize));
    }
    gl_FragColor = stored(acc / uTaps);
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
  float taps = uPass == 0 ? clamp(ceil(here / 0.75), 4.0, uTaps) : uTaps;
  float dA = uAngle / taps;
  float cStep = cos(dA), sStep = sin(dA), oneMc = 1.0 - cStep;
  // (from the frame's own moment back to the frame before: step w incrementally so zero trig executes inside the loop)
  vec3 w = uPass == 2 ? p : turned(p, 0.5 * dA);
  for (int j = 0; j < 96; j++) {
    if (float(j) >= taps) break;
    vec2 o;
    if (uMode == 0) {
      if (w.z >= 0.0) {
        o = uGeom.xy + uGeom.z * vec2(w.x, -w.y);
        // The source edges have already had pixel coverage applied (4x MSAA
        // or canvas). Narrow the linear sampler's second tent at each texel
        // centre, leaving the weights positive, symmetric and summing to one.
        vec2 pixel = o * (uPixels / uSize) - 0.5;
        vec2 at = floor(pixel) + 0.5 + smoothstep(vec2(0.1), vec2(0.9), fract(pixel));
        vec4 sampleLight = light(texture2D(uTex, at / uPixels));
        float weight = uPass == 2 ? sampleLight.a : 1.0;
        acc += weight * sampleLight;
        n += weight;
      }
    } else if (uMode == 3) {
      vec3 wa = w.z < 0.0 ? -w : w;
      o = uGeom.xy + (uGeom.z / (1.0 + wa.z)) * vec2(wa.x, -wa.y);
      acc += light(texture2D(uTex, o / uSize));
      n += 1.0;
    } else if (uMode == 4) {
      if (w.z >= -0.995) {
        float den = sqrt(max(1e-4, 2.0 * (1.0 + w.z)));
        o = uGeom.xy + (uGeom.z / den) * vec2(w.x, -w.y);
        acc += light(texture2D(uTex, o / uSize));
        n += 1.0;
      }
    } else if (w.z >= -0.98) {
      o = uGeom.xy + (uGeom.z / (1.0 + w.z)) * vec2(w.x, -w.y);
      acc += light(texture2D(uTex, o / uSize));
      n += 1.0;
    }
    w = w * cStep + cross(uAxis, w) * sStep + uAxis * (dot(uAxis, w) * oneMc);
  }
  gl_FragColor = n > 0.0 ? stored(acc / n) : texture2D(uTex, uv);
  // A short exposure straddling the limb contributes only its visible part.
  gl_FragColor.a = uPass == 1 ? n / taps : 1.0;
}`;

// A long sweep uses the group law of a turn. A short exposure of A moments
// over 1/B of a frame, sampled B times starting at 0, has the same sample
// times (j*A + i + 1/2)/(A*B) as one long trailing exposure.
export function globeExposure(taps) {
  // Keep even the longest requested exposure within 96 moments (8 x 12).
  const groups = Math.min(8, Math.floor(Math.sqrt(taps)));
  return { groups, inner: Math.ceil(taps / groups) };
}

/**
 * `under`: the Clocks' own canvas; the shutter's canvas is laid right over it, and shown only while a blurred
 * picture is on it.
 *   blur({ src, W, H, mode, geom: [cx, cy, scale], axis, angle, slide, taps })   true if the picture was drawn
 *   hide()                                                                       the canvas put away
 *   isShown()
 */
export function createClocksShutter(under) {
  let cv = null, gl = null, prog = null, tex = null, loc = null, dead = false, shown = false;
  let overlayTex = null;
  let thumb = null;                                      // (the meters' small copy of the picture: gl-probe.js)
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
    for (const name of ['uTex', 'uSize', 'uGeom', 'uMode', 'uAxis', 'uAngle', 'uSlide', 'uTaps', 'uPixels', 'uPass']) loc[name] = gl.getUniformLocation(prog, name);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; gl = null; thumb = null; shown = false; cv.hidden = true; });
    return true;
  }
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
  function blur(o) {
    if (!o || !o.src || !(o.W > 2) || !(o.H > 2)) return false;
    const w = o.src.width, h = o.src.height;
    if (!prepare(w, h, !!o.paintMesh)) return false;
    if (o.paintMesh && !o.paintMesh(gl, target, w, h, true)) return false;
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (o.paintMesh && o.overlay) {
      if (!overlayTex) {
        overlayTex = gl.createTexture();
        if (!overlayTex) return false;
        gl.bindTexture(gl.TEXTURE_2D, overlayTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      } else gl.bindTexture(gl.TEXTURE_2D, overlayTex);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o.overlay); } catch { return false; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(loc.uTex, 0);
      gl.uniform1i(loc.uMode, -1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, tex);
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
    const ax = o.axis || [0, 0, 1];
    gl.uniform3f(loc.uAxis, ax[0], ax[1], ax[2]);
    gl.uniform2f(loc.uSlide, o.slide ? o.slide[0] : 0, o.slide ? o.slide[1] : 0);
    const taps = Math.max(1, Math.min(96, Math.round(o.taps || 8)));
    const split = o.mode === 0 && taps >= 24 && prepareShort(w, h) ? globeExposure(taps) : null;
    if (split) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shortTarget);
      gl.uniform1i(loc.uPass, 1);
      gl.uniform1f(loc.uAngle, o.angle / split.groups);
      gl.uniform1f(loc.uTaps, split.inner);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, shortTex);
    }
    gl.uniform1i(loc.uPass, split ? 2 : 0);
    gl.uniform1f(loc.uAngle, o.angle || 0);
    gl.uniform1f(loc.uTaps, split ? split.groups : taps);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    passes = split ? 2 : 1;
    moments = split ? split.groups * split.inner : taps;
    if (!shown) { cv.hidden = false; shown = true; }
    return true;
  }
  function warm(w, h, mesh) {
    if (shown || !prepare(w, h, mesh)) return false;
    // (what a fast turn and the meters' first look at it would make in the middle of it: a texture of the whole picture
    // takes Safari 25 ms on his laptop)
    if (mesh) { prepareShort(w, h); look().warm(w, h); }
    return !mesh || warmClockMesh(gl, target, w, h);
  }
  /** The moving picture once, onto the shutter's own source, while nothing of it shows. */
  const rehearse = (w, h, paintMesh) => !shown && prepare(w, h, true) && paintMesh(gl, target, w, h);
  const look = () => thumb || (thumb = createGlProbe(gl));
  /** The meters' small copy of the picture that is up: the whole of it, for this canvas has the ground, the scrolls and the marks. */
  const probe = {
    take: (meta) => !!gl && shown && look().take(cv.width, cv.height, meta),
    poll: () => (gl && thumb ? thumb.poll() : []),
    pending: () => !!gl && !!thumb && thumb.pending(),
  };
  return { blur, warm, rehearse, hide, probe, passes: () => passes, moments: () => moments, isShown: () => shown, canvas: () => cv };
}
