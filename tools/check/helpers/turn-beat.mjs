import { TURN_SHOTS } from '../../../src/tc-turn.js';

// ---- The beat of the Jets' film ("Time + Color" with a time reversal), read off the Jets' own picture.
//
// A copy that runs backwards shows a film that keeps a picture of the fluid every sixth of a second (src/tc-turn.js,
// TURN_SHOTS) and carries the ink between two of them (src/fluid-turn-shaders.js, film). What is right at each picture
// and wrong between them comes and goes in that rhythm, six times a second. The fluid itself has no such rhythm.

/**
 * The stopped Jets stepped through a period of the clock, five readings to a picture of the film. The light of a
 * place, every `every` device px, is weighed with a wave that goes round once from one picture to the next: what is
 * left is how far the light swings in that rhythm, in levels of 255, for the colour of the three that swings most.
 *
 *   back     the places in copies that run backwards: { n, top, over }: how many, what the strongest thousandth of
 *            them reaches, and the share that swings by more than 10
 *   forth    the same of the copies that run forwards: what the ink of the fluid gives by its own motion
 *
 * Gives null where the page does not say which way a place runs, or where a reading would not fall on a whole step.
 */
export function filmBeat(page, { every = 4 } = {}) {
  return page.evaluate(async ({ every, PICTURES }) => {
    const f = window.orbiflow, box = document.getElementById('stage2').getBoundingClientRect(), READ = 5;
    const step = (60 * f.tc().period) / PICTURES / READ;
    if (!Number.isInteger(step)) return null;
    let w = 0, cols = 0, C = null, S = null;
    for (let k = 0; k < PICTURES * READ; k++) {
      f.jetsStep(step);
      const { w: wide, data: d } = f.shot(), c = Math.cos((2 * Math.PI * k) / READ), s = Math.sin((2 * Math.PI * k) / READ);
      if (!C) { w = wide; cols = Math.floor(w / every); C = new Float32Array(3 * cols * Math.floor(d.length / 4 / w / every)); S = new Float32Array(C.length); }
      for (let y = 0, i = 0; i < C.length; y += every) {
        for (let x = 0; x < cols; x++) { const q = 4 * (y * w + x * every); for (let ch = 0; ch < 3; ch++, i++) { C[i] += c * d[q + ch]; S[i] += s * d[q + ch]; } }
      }
      if (k % 6 === 5) await new Promise((r) => setTimeout(r, 0));           // (the page's own turn, now and then)
    }
    const k = w / box.width, n = C.length / 3, at = Array.from({ length: n }, (_, i) => [((i % cols) * every + 0.5) / k, (Math.floor(i / cols) * every + 0.5) / k]);
    const t = f.jetsTurn({ at }), sides = t && t.sides;
    if (!sides) return null;
    const swing = (i) => (2 / (PICTURES * READ)) * Math.max(...[0, 1, 2].map((ch) => Math.hypot(C[3 * i + ch], S[3 * i + ch])));
    const of = (side) => {
      const v = [];
      for (let i = 0; i < n; i++) if (sides[i] === side) v.push(swing(i));
      v.sort((a, b) => b - a);
      return { n: v.length, top: v.length ? v[Math.floor(v.length / 1000)] : 0, over: v.length ? v.filter((x) => x > 10).length / v.length : 0 };
    };
    return { back: of(1), forth: of(0) };
  }, { every, PICTURES: TURN_SHOTS });
}
