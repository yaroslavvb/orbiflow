// canvas2d.mjs — a 2D canvas that draws nothing and keeps a tally of what it is told (tally.mjs). It answers what a page
// asks of one: its properties, its matrix and its dashes as they were set; the width of a text by a rule; the pixels of a
// picture by another. Those two are no browser's.
import { world } from './world.mjs';
import { SEED, hashText, hashValue, hex } from './log.mjs';
import { Tally } from './tally.mjs';

/** What is drawn with: a path, a gradient, a pattern. A hash of how it was made stands for it. */
class Made {
  constructor(kind, args) { this.made_ = hashValue(hashText(SEED, kind), args); }
  more_(name, args) { this.made_ = hashValue(hashText(this.made_, name), args); }
  hash_() { return this.made_; }
  word_() { return `${this.constructor.name}#${hex(this.made_)}`; }
}
export class Path2D extends Made { constructor(from) { super('Path2D', from === undefined ? [] : [from]); } }
for (const name of 'moveTo lineTo bezierCurveTo quadraticCurveTo arc arcTo ellipse rect roundRect closePath addPath'.split(' ')) {
  Path2D.prototype[name] = function (...args) { this.more_(name, args); };
}
class CanvasGradient extends Made { addColorStop(at, colour) { this.more_('stop', [at, colour]); } }
class CanvasPattern extends Made { setTransform(m) { this.more_('transform', sixOf(m)); } }

/** A matrix as the six numbers a canvas has: a, b, c, d, e, f. */
const sixOf = (m) => [m.a, m.b, m.c, m.d, m.e, m.f];
const times = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export class DOMMatrix {
  constructor(six = [1, 0, 0, 1, 0, 0]) { [this.a, this.b, this.c, this.d, this.e, this.f] = six; }
  get m11() { return this.a; }
  get m12() { return this.b; }
  get m21() { return this.c; }
  get m22() { return this.d; }
  get m41() { return this.e; }
  get m42() { return this.f; }
  multiply(m) { return new DOMMatrix(times(sixOf(this), sixOf(m))); }
  translate(x, y = 0) { return new DOMMatrix(times(sixOf(this), [1, 0, 0, 1, x, y])); }
  scale(x, y = x) { return new DOMMatrix(times(sixOf(this), [x, 0, 0, y, 0, 0])); }
  inverse() {
    const { a, b, c, d, e, f } = this, det = a * d - b * c;
    return new DOMMatrix([d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]);
  }
  transformPoint({ x = 0, y = 0 }) { return { x: this.a * x + this.c * y + this.e, y: this.b * x + this.d * y + this.f }; }
}

export class ImageData {
  constructor(a, b, c) {
    const given = typeof a !== 'number';
    this.width = given ? b : a;
    this.height = given ? c ?? a.length / 4 / b : b;
    this.data = given ? a : new world.window.Uint8ClampedArray(a * b * 4);
    this.colorSpace = 'srgb';
  }
}

const FRESH = {
  fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
  font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', lineCap: 'butt', lineJoin: 'miter', miterLimit: 10,
  lineDashOffset: 0, shadowBlur: 0,
  shadowColor: 'rgba(0, 0, 0, 0)', shadowOffsetX: 0, shadowOffsetY: 0, filter: 'none', imageSmoothingEnabled: true,
  imageSmoothingQuality: 'low', direction: 'ltr', fontKerning: 'auto', letterSpacing: '0px', wordSpacing: '0px',
  fontStretch: 'normal', fontVariantCaps: 'normal', textRendering: 'auto', lang: 'inherit',
};
const widthOf = (c) => (/[ilj.,:;'|!]/.test(c) ? 0.28 : /[mwMW∞]/.test(c) ? 0.84 : 0.55);

export class CanvasRenderingContext2D {
  constructor(canvas, options) { this.canvas = canvas; this.options_ = options; this.tally_ = new Tally(canvas); this.sized_(); }
  /** A canvas whose size is set, to the same or another, is as new. */
  sized_() { this.state_ = { ...FRESH }; this.matrix_ = [1, 0, 0, 1, 0, 0]; this.dashes_ = []; this.saved_ = []; }
  save() { this.tally_.call('save', []); this.saved_.push([{ ...this.state_ }, this.matrix_, this.dashes_]); }
  restore() {
    this.tally_.call('restore', []);
    if (this.saved_.length) [this.state_, this.matrix_, this.dashes_] = this.saved_.pop();
  }
  transform_(name, args, matrix) { this.tally_.call(name, args); this.matrix_ = times(this.matrix_, matrix); }
  scale(x, y) { this.transform_('scale', [x, y], [x, 0, 0, y, 0, 0]); }
  translate(x, y) { this.transform_('translate', [x, y], [1, 0, 0, 1, x, y]); }
  rotate(a) { const c = Math.cos(a), s = Math.sin(a); this.transform_('rotate', [a], [c, s, -s, c, 0, 0]); }
  transform(...six) { this.transform_('transform', six, six); }
  setTransform(...a) {
    const six = a.length === 6 ? a : a[0] ? sixOf(a[0]) : [1, 0, 0, 1, 0, 0];
    this.tally_.call('setTransform', six);
    this.matrix_ = six;
  }
  resetTransform() { this.tally_.call('resetTransform', []); this.matrix_ = [1, 0, 0, 1, 0, 0]; }
  getTransform() { return new DOMMatrix(this.matrix_); }
  setLineDash(list) { this.tally_.call('setLineDash', [list]); this.dashes_ = [...list]; }
  getLineDash() { return [...this.dashes_]; }
  measureText(words) {
    const px = parseFloat((/([\d.]+)px/.exec(this.state_.font) || [0, 10])[1]);
    let width = 0;
    for (const c of String(words)) width += widthOf(c) * px;
    return {
      width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width, actualBoundingBoxAscent: px * 0.72,
      actualBoundingBoxDescent: px * 0.2, fontBoundingBoxAscent: px * 0.9, fontBoundingBoxDescent: px * 0.25,
    };
  }
  createImageData(w, h) { return typeof w === 'object' ? new ImageData(w.width, w.height) : new ImageData(w, h); }
  getImageData(x, y, w, h) {
    this.tally_.call('getImageData', [x, y, w, h]);
    const picture = new ImageData(Math.abs(w), Math.abs(h));
    fillPixels(picture.data);
    return picture;
  }
  createLinearGradient(...a) { return new CanvasGradient('linear', a); }
  createRadialGradient(...a) { return new CanvasGradient('radial', a); }
  createConicGradient(...a) { return new CanvasGradient('conic', a); }
  createPattern(image, repeat) { return new CanvasPattern(String(repeat), [image]); }
  isPointInPath(...a) { this.tally_.call('isPointInPath', a); return false; }
  isPointInStroke(...a) { this.tally_.call('isPointInStroke', a); return false; }
  getContextAttributes() {
    return { alpha: true, desynchronized: false, colorSpace: 'srgb', willReadFrequently: false, ...this.options_ };
  }
  isContextLost() { return false; }
}
for (const name of `beginPath closePath moveTo lineTo bezierCurveTo quadraticCurveTo arc arcTo ellipse rect roundRect fill stroke clip
  clearRect fillRect strokeRect fillText strokeText drawImage putImageData drawFocusIfNeeded reset`.split(/\s+/)) {
  CanvasRenderingContext2D.prototype[name] = function (...args) { this.tally_.call(name, args); };
}
for (const name of Object.keys(FRESH)) {
  Object.defineProperty(CanvasRenderingContext2D.prototype, name, {
    configurable: true,
    get() { return this.state_[name]; },
    set(v) { this.tally_.call(name, [v]); this.state_[name] = v; },
  });
}

/** The picture that is read back from a canvas or the card: the same bytes always, every one opaque and none like its neighbour. */
export function fillPixels(bytes, scale = 1) {
  for (let i = 0; i < bytes.length; i++) bytes[i] = ((i & 3) === 3 ? 255 : (i * 37 + 11) & 255) * scale;
}
