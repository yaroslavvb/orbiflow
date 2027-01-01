import { TURN_SHOTS } from '../../../src/tc-turn.js';

// ---- The beat of the Jets' film ("Time + Color" with a time reversal), read off the Jets' own picture.
//
// Both inks are read from a film that keeps a picture every quarter of a second (src/tc-turn.js, TURN_SHOTS; until Mon 28 Dec 2026 the ink that is going to be caught
// alone was, every sixth) and are found between two of them by a walk along the wind (src/fluid-walk-shaders.js). What is right at each picture
// and wrong between them comes and goes in that rhythm. The fluid itself has no such rhythm more than any other: thin
// ink that goes by fast has all of them, and the sharper it is the more. So the rhythms on both sides of the film's are read as well, one turn more and one fewer in a period.

/**
 * The stopped Jets stepped through a period of the clock, five readings to a picture of the film. The light of a
 * place, every `every` device px, is weighed with a wave that goes round once from one picture to the next: what is
 * left is how far the light swings in that rhythm, in levels of 255, for the colour of the three that swings most.
 *
 *   back     the places in copies that run backwards: { n, top, over, beside }: how many, what the strongest thousandth of
 *            them reaches, the share that swings by more than 10, and that share in the two rhythms beside the film's (their mean)
 *   forth    the same of the copies that run forwards: what the ink of the fluid gives by its own motion
 *
 * From the beginning of the next round on, so that every run reads the same seconds of the same flow. Until Thu 31 Dec 2026 it was read from where the solve had left the clock, some 28 s in, where a flow does not come round yet: in a zoom's window at the Pixel 10's size one nozzle swings
 * in the film's rhythm, and it stood in a copy that runs backwards then, .24 % of the places against .03, and in one that runs forwards six seconds later, .04 against .25. That was a thousandth of it over the bound in 3 of 9 runs on his laptop's chip, by how many pictures the page had drawn
 * before the solve. From 30 s on it is .09 and .05 there, and .08 and .03 on an M4.
 *
 * Gives null where the page does not say which way a place runs, or where a reading would not fall on a whole step.
 */
export function filmBeat(page, { every = 4 } = {}) {
  return page.evaluate(async ({ every, PICTURES }) => {
    const f = window.orbiflow, box = document.getElementById('stage2').getBoundingClientRect(), READ = 5;
    const step = (60 * f.tc().period) / PICTURES / READ;
    if (!Number.isInteger(step)) return null;
    const T = f.tc().period, c = f.jets().clock;
    for (let on = Math.round(60 * (T * Math.ceil(c / T - 1e-6) - c)); on > 0; on -= 60) f.jetsStep(Math.min(60, on));
    const turns = [PICTURES, PICTURES - 1, PICTURES + 1], N = PICTURES * READ;
    let w = 0, cols = 0, C = null, S = null;
    for (let k = 0; k < N; k++) {
      f.jetsStep(step);
      const { w: wide, data: d } = f.shot(), c = turns.map((h) => Math.cos((2 * Math.PI * h * k) / N)), s = turns.map((h) => Math.sin((2 * Math.PI * h * k) / N));
      if (!C) { w = wide; cols = Math.floor(w / every); const n = 3 * cols * Math.floor(d.length / 4 / w / every); [C, S] = [0, 1].map(() => turns.map(() => new Float32Array(n))); }
      for (let y = 0, i = 0; i < C[0].length; y += every) {
        for (let x = 0; x < cols; x++) { const q = 4 * (y * w + x * every); for (let ch = 0; ch < 3; ch++, i++) { const v = d[q + ch]; if (v) for (let h = 0; h < 3; h++) { C[h][i] += c[h] * v; S[h][i] += s[h] * v; } } }
      }
      if (k % 6 === 5) await new Promise((r) => setTimeout(r, 0));           // (the page's own turn, now and then)
    }
    const k = w / box.width, n = C[0].length / 3, at = Array.from({ length: n }, (_, i) => [((i % cols) * every + 0.5) / k, (Math.floor(i / cols) * every + 0.5) / k]);
    const t = f.jetsTurn({ at }), sides = t && t.sides;
    if (!sides) return null;
    const swing = (i, h) => (2 / N) * Math.max(...[0, 1, 2].map((ch) => Math.hypot(C[h][3 * i + ch], S[h][3 * i + ch])));
    const of = (side) => {
      const v = turns.map(() => []);
      for (let i = 0; i < n; i++) if (sides[i] === side) turns.forEach((_, h) => v[h].push(swing(i, h)));
      const over = v.map((list) => (list.length ? list.filter((x) => x > 10).length / list.length : 0)), film = v[0].sort((a, b) => b - a);
      return { n: film.length, top: film.length ? film[Math.floor(film.length / 1000)] : 0, over: over[0], beside: (over[1] + over[2]) / 2 };
    };
    return { back: of(1), forth: of(0) };
  }, { every, PICTURES: TURN_SHOTS });
}
