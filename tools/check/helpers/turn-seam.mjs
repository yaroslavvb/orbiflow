// ---- The seam of the Jets under a time reversal ("Time + Color"), read off the Jets' own picture.
//
// The seam is where a copy whose time runs forwards meets one whose time runs backwards. Since Fri 25 Dec 2026 one flow goes through both and
// carries two inks, of which a place shows the stronger: the fluid's own, and what is going to be caught, which is on film (src/tc-turn.js;
// src/fluid-turn-gl.js). Two faults of the first film are measured here, on a stopped print the check steps itself:
//
//   a cut    the picture stepped at the seam: a copy showed the fluid or the film, a yes or a no for each cell of the
//            grid, and the two differ wherever the fluid at the seam is not the same forwards and backwards
//            (seamCut)
//   a leak   the film's ink was laid into the fluid's own, flowed across the seam, was filmed again and laid again:
//            stripes that grew from one period to the next (filmLeak)
//
// The page says of a place which way its copy's time runs (orbiflow.jetsTurn({ at })), so the seam is found on the
// picture itself, whatever the surface, the chart and the zoom.

/**
 * Where scan lines of the picture cross the seam: `lines` across and as many down, read every `step` css px.
 * Gives [{ hor, at, p }] in css px of the picture (a line at `at`, crossed at `p` along it), or null where the page
 * says nothing of the sides.
 */
export function seamCrossings(page, { lines = 28, step = 2 } = {}) {
  return page.evaluate(({ lines, step }) => {
    const f = window.orbiflow, box = document.getElementById('stage2').getBoundingClientRect(), out = [];
    for (let j = 0; j < lines; j++) {
      for (const hor of [true, false]) {
        const at = (j + 0.5) / lines * (hor ? box.height : box.width), n = Math.floor((hor ? box.width : box.height) / step);
        const t = f.jetsTurn({ at: Array.from({ length: n }, (_, i) => (hor ? [i * step + 1, at] : [at, i * step + 1])) }), s = t && t.sides;
        if (!s) return null;
        for (let i = 1; i < s.length; i++) if (s[i] >= 0 && s[i - 1] >= 0 && s[i] !== s[i - 1]) out.push({ hor, at, p: (i - 0.5) * step + 1 });
      }
    }
    return out;
  }, { lines, step });
}

/**
 * A cut at the seam. The picture is read `shots` times, `apart` steps of the fluid between two readings. Along each
 * scan line that crosses the seam the picture's step is taken: the mean over the three colours of the difference
 * between two places four device px apart (0..255), at every offset from the crossing.
 *
 *   lit      the crossings with ink near them (a colour over 40 within 40 device px), over all the readings
 *   cuts     of those, the crossings where the largest step within 10 device px of the seam is at least 18, and at
 *            least three times what nine tenths of the steps 20 to 40 device px away stay under
 *   share    cuts / lit
 *   peak     the mean step over a reading's crossings, at each offset: its largest value within 10 device px of the
 *            seam against its mean 20 to 40 device px away, the readings weighed by their crossings. About 1 where
 *            the seam is a place like any other
 *
 * Measured Sun 20 Dec 2026 on eleven views (mirrors, half and quarter turns, glides and a slide of the plane;
 * mirrors, a handle and a cusp of the hyperbolic plane; his laptop's, iPad's and phone's sizes): the first film gave
 * a peak of 2.8 to 13.1 and a share of 0.26 to 0.82; the two exposures a peak of 1.0 to 2.0 and a share of 0.03 to
 * 0.20, which is what the sharp sides of the fluid's own ink give anywhere.
 */
export async function seamCut(page, { shots = 6, apart = 61, lines = 28 } = {}) {
  const cross = await seamCrossings(page, { lines });
  if (!cross) return { why: 'the page does not say which way a place runs' };
  return page.evaluate(async ({ cross, shots, apart }) => {
    const f = window.orbiflow, box = document.getElementById('stage2').getBoundingClientRect(), W = 10;
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    let lit = 0, cuts = 0, read = 0, nearSum = 0, awaySum = 0;
    for (let i = 0; i < shots; i++) {
      if (i) f.jetsStep(apart);
      await frame();
      const sh = f.shot(), w = sh.w, h = sh.data.length / 4 / w, d = sh.data, k = w / box.width;
      const prof = new Float64Array(8 * W + 1);
      let n = 0;
      for (const c of cross) {
        const line = Math.round(c.at * k), p = Math.round(c.p * k), long = c.hor ? w : h, wide = c.hor ? h : w;
        if (p - 4 * W - 3 < 0 || p + 4 * W + 3 >= long || line < 1 || line >= wide - 1) continue;
        const at = (o, ch) => d[4 * (c.hor ? line * w + p + o : (p + o) * w + line) + ch];
        const far = [];
        let near = 0, bright = 0;
        for (let o = -4 * W; o <= 4 * W; o++) {
          const v = (Math.abs(at(o + 2, 0) - at(o - 2, 0)) + Math.abs(at(o + 2, 1) - at(o - 2, 1)) + Math.abs(at(o + 2, 2) - at(o - 2, 2))) / 3;
          prof[o + 4 * W] += v;
          if (Math.abs(o) <= W) near = Math.max(near, v); else if (Math.abs(o) >= 2 * W) far.push(v);
          bright = Math.max(bright, at(o, 0), at(o, 1), at(o, 2));
        }
        far.sort((a, b) => a - b);
        n++;
        if (bright > 40) { lit++; if (near >= 18 && near >= 3 * (far[Math.floor(0.9 * far.length)] + 2)) cuts++; }
      }
      // (this reading's mean step at each offset: its peak near the seam, and its mean away from it)
      let near = 0, away = 0, na = 0;
      for (let o = -4 * W; o <= 4 * W; o++) {
        const v = prof[o + 4 * W] / Math.max(1, n);
        if (Math.abs(o) <= W) near = Math.max(near, v); else if (Math.abs(o) >= 2 * W) { away += v; na++; }
      }
      read += n; nearSum += near * n; awaySum += (na ? away / na : 0) * n;
    }
    return { crossings: cross.length, read, lit, cuts, share: lit ? cuts / lit : 0, near: read ? nearSum / read : 0, away: read ? awaySum / read : 0, peak: awaySum > 0 ? nearSum / awaySum : 0 };
  }, { cross, shots, apart });
}

/**
 * A leak of the film into the fluid. The film's ink is hidden (orbiflow.jetsTurn({ band: { ink: 0 } })): the
 * picture is then the fluid's own ink and nothing else. The fluid is stepped through seven periods, a frame drawn
 * every `chunk` steps, and its own picture read at the end of each: four with the film hidden, then three with it shown.
 *
 *   hidden   the mean absolute difference of the colours (0..255) between a reading and the one before it, for the
 *            second period, the third and the fourth: how far the fluid is from the same picture a period on, with no
 *            film anywhere
 *   shown    the same for the three periods after them: the same, after a period with the film shown
 *   half     the same of two readings half a period apart, the film hidden: how much the picture goes through in between
 *   lit      the mean colour of the last reading: how much there is to see
 *
 * A film that never reaches the fluid leaves `shown` what `hidden` is. Measured Sun 20 Dec 2026 on the six views of
 * its section: the first film, laid into the fluid's ink at every step, gave a `shown` of 20.0 to 28.2 against a
 * `hidden` of 4.8 to 8.9; the two exposures 2.1 to 6.8 against 3.3 to 8.5; and the one flow of Fri 25 Dec 0.1 to 4.3 for
 * both. The film is shown again when this ends.
 *
 * Three periods of each kind. A zoom's flat window goes its own way from run to run: over eleven periods of one page its picture
 * went by 1.0 to 14.3 with the film hidden and by 1.0 to 13.9 with it shown (his two views, two builds, Thu 24 Dec 2026), and a
 * check of one period of each said now and then that the film leaks. What leaks, leaks in every period.
 */
export function filmLeak(page, { chunk = 4 } = {}) {
  return page.evaluate(async ({ chunk }) => {
    const f = window.orbiflow, T = Math.round(60 * (f.tc().period || 6));
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const own = async () => { f.jetsTurn({ band: { ink: 0 } }); await frame(); await frame(); return f.shot().data; };
    const period = async (ink, midway = null) => {
      f.jetsTurn({ band: { ink } });
      for (let k = 0; k < T; k += chunk) { f.jetsStep(Math.min(chunk, T - k)); await frame(); if (midway && k < T / 2 && k + chunk >= T / 2) midway(await own()); }
      return own();
    };
    const apart = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / (3 * a.length / 4); };
    const hidden = [], shown = [];
    let last = await period(0), half = 0;
    const midway = (now) => { half ||= apart(last, now); };
    for (const [ink, into] of [[0, hidden], [0, hidden], [0, hidden], [1, shown], [1, shown], [1, shown]]) {
      const now = await period(ink, half ? null : midway);
      into.push(apart(last, now));
      last = now;
    }
    f.jetsTurn({ band: { ink: 1 } });
    await frame();
    let lit = 0;
    for (let i = 0; i < last.length; i += 4) lit += last[i] + last[i + 1] + last[i + 2];
    return { hidden, shown, half, lit: lit / (3 * last.length / 4) };
  }, { chunk });
}
