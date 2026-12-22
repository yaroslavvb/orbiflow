// canvas.mjs — the context a canvas gives, one for its life; and the canvas that stands in no document.
import { hex, say, text } from './log.mjs';
import { EventTarget } from './events.mjs';
import { CanvasRenderingContext2D } from './canvas2d.mjs';
import { WebGL2RenderingContext } from './card.mjs';
import { world } from './world.mjs';

const CONTEXTS = { '2d': CanvasRenderingContext2D, webgl2: WebGL2RenderingContext };

/** The canvas's context of this kind; null where it has one of another, or the browser has none (WebGL 1, WebGPU). */
export function contextOf(canvas, kind, options) {
  if (canvas.context_) return canvas.contextKind_ === kind ? canvas.context_ : null;
  if (!CONTEXTS[kind]) return null;
  canvas.contextKind_ = kind;
  canvas.context_ = new CONTEXTS[kind](canvas, options || {});
  return canvas.context_;
}

/** A picture taken off a canvas: what the canvas was told until then stands for it. A message hands it over as it is. */
export class ImageBitmap {
  handedOver_ = true;
  constructor(canvas) { Object.assign(this, { width: canvas.width, height: canvas.height, taken_: canvas.hash_() }); }
  hash_() { return this.taken_; }
  close() {}
}

export class OffscreenCanvas extends EventTarget {
  constructor(width, height) { super(); say(`offscreen ${width} ${height}`); this.size_ = { width, height }; }
  get width() { return this.size_.width; }
  set width(v) { this.size_.width = v; this.context_?.sized_(); }
  get height() { return this.size_.height; }
  set height(v) { this.size_.height = v; this.context_?.sized_(); }
  getContext(kind, options) { say(`context offscreen ${kind} ${options ? text(options) : ''}`); return contextOf(this, kind, options); }
  transferToImageBitmap() { return new ImageBitmap(this); }
  convertToBlob() { return Promise.resolve(new world.window.Blob([`png ${hex(this.hash_())}`])); }
  hash_() { return this.context_ ? this.context_.tally_.hash_() : 0; }
}
