// tally.mjs — what a canvas is told. A frame's calls are thousands, so the log has one line a frame for each canvas: how
// many calls, and a hash of them all, each with every argument to its last bit and every byte of what it hands over:
//
//   paint #c2 855 5d0c2a91
//
// Where two logs part at such a line, the walk is played once more with that frame's calls written out (`written`).
import { SEED, countObjectsAfresh, hashText, hashValue, hex, log, mix, nameOf, say, word } from './log.mjs';

let tallies = [];
/** Whether each call is a line of its own too: for one frame, when somebody wants to know which call it was. */
export const written = { on: false };

export class Tally {
  constructor(canvas) { this.canvas = canvas; this.calls = 0; this.now = SEED; this.before = SEED; this.lines = []; tallies.push(this); }
  call(name, args) {
    this.calls++;
    let h = hashText(this.now, name);
    for (let i = 0; i < args.length; i++) h = hashValue(h, args[i]);
    this.now = h;
    if (written.on) this.lines.push(`  ${name}(${Array.from(args, word).join(', ')})`);
  }
  /** All it was told until now: what stands for this canvas where another one takes its picture. */
  hash_() { return mix(mix(mix(this.before, this.now), this.canvas.width), this.canvas.height); }
}

/** The frame's line of every canvas that was told anything, in the order the canvases were first used. */
export function sayPaints() {
  for (const t of tallies) {
    if (!t.calls) continue;
    const name = t.canvas.nodeType ? nameOf(t.canvas) : 'an offscreen canvas';
    for (const l of t.lines) { log.lines.push(l); if (log.where) log.where.push([]); }
    say(`paint ${name} ${t.calls} ${hex(t.now)}`);
    Object.assign(t, { before: mix(t.before, t.now), now: SEED, calls: 0, lines: [] });
  }
}
export function forgetPaints() { tallies = []; countObjectsAfresh(); }
