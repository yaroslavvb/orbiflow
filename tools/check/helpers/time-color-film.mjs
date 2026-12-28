// The film of the Jets under "Time + Color" as a section reads it: the card and its keys, and whether the picture has the law of the assignment.
import { waitFrames } from '../harness.mjs';

const T = 6, PER = 12;                                    // (the period, s; pictures read in one)
/** Until the Jets run. */
export const jetsReady = (pg) => pg.waitForFunction(() => { const fl = window.orbiflow.fluid(), j = window.orbiflow.jets(); return fl && fl.ready && j && j.on; }, null, { timeout: 20000 }).catch(() => null);
/** What the page says of the assignment that is on, and the card of it if that is open. */
export const saidOf = (pg) => pg.evaluate(() => {
  const t = window.orbiflow.tc(), card = document.getElementById('tc-pop');
  return { text: t.text, index: t.index, problem: t.info.problem, address: window.orbiflow.state().address, jets: window.orbiflow.jets().jets.length, words: card && !card.hidden ? card.textContent.replace(/\s+/g, ' ') : '',
    offers: [...document.querySelectorAll('#tc-pop .tc-gen .tc-chip')].filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b.dataset.val !== '0').length, look: card && !card.hidden };
});
/** A key of the card pressed. (One that is grey, or not there, is left: what should have come of it is then missing.) */
export const pressKey = async (pg, act, gen, val) => {
  const key = pg.locator(`#tc-pop [data-act="${act}"]${gen === null ? '' : `[data-gen="${gen}"]`}[data-val="${val}"]`);
  if ((await key.count()) !== 1 || !(await key.isEnabled())) return;
  if (await pg.evaluate(() => navigator.maxTouchPoints > 0)) await key.tap(); else await key.click();
  await waitFrames(pg, 8);
};
/**
 * Where the generator `gen` carries some thousand places within `reach` of the middle of the picture (window.orbiflow.tcCarry, the page's own map): [[place, place that it is carried to]…], or null.
 * (The card draws a generator for a mouse that has moved since the last tap, tc-hover.js, and it writes itself anew a moment after a press and whenever the fluid has something new to say: on a
 * busy machine the drawing had gone again by the time its map was asked for. So the map is asked for until it is there.)
 */
export const carriedPlaces = async (pg, gen, reach) => {
  let at = null;
  for (let i = 0; i < 40 && !at; i++) {
    await pg.mouse.move(6, 6 + 4 * (i % 2)); await pg.mouse.move(14, 14);
    await pg.hover(`.tc-gen[data-gen="${gen}"] .tc-name`, { timeout: 5000 }).catch(() => null); await waitFrames(pg, 3);
    at = await pg.evaluate((reach) => {
      const box = document.getElementById('stage2').getBoundingClientRect(), pts = [];
      for (let y = 8; y < box.height - 8; y += 12) for (let x = 8; x < box.width - 8; x += 12) pts.push([x, y]);
      const to = window.orbiflow.tcCarry(pts, reach);
      return to ? pts.map((p, k) => [p, to[k]]).filter((x) => x[1]) : null;
    }, reach);
  }
  return at;
};
/**
 * The film, read off the screen every twelfth of a period for a period and as much more as the generator costs, the
 * Jets' clock stepped from one to the next: at those places and where the generator carries each of them. `law`: how far the picture
 * at the carried place is from the picture at the place, `cost` of a period earlier (0..255); `moments`: how far the
 * picture at the same places is from itself that much earlier. For a generator that costs no time but moves the colours:
 * `law` is taken at one moment by the strongest of the three channels, which an ink of another hue has as strong, and
 * `moments` is how far the places are from one another.
 */
export const filmLaw = async (pg, gen, cost, reach) => {
  await pg.evaluate(() => { for (let i = 0; i < 7; i++) window.orbiflow.jetsStep(120); });
  const at = await carriedPlaces(pg, gen, reach);
  if (!at) return { law: 999, moments: 1, places: 0 };
  return pg.evaluate(async ({ at, cost, T, PER }) => {
    const O = window.orbiflow, box = document.getElementById('stage2').getBoundingClientRect(), shift = Math.round(cost * PER), frames = [];
    const t0 = O.jets().clock, raf = () => new Promise((r) => requestAnimationFrame(r));
    const read = () => {
      const s = O.shot(), w = s.w, h = s.data.length / 4 / w, kx = w / box.width, ky = h / box.height, r = Math.max(2, Math.round(4 * kx));
      const mean = ([x, y]) => {
        const cx = Math.round(x * kx), cy = Math.round(y * ky), c = [0, 0, 0]; let n = 0;
        for (let v = Math.max(0, cy - r); v <= Math.min(h - 1, cy + r); v += 2) for (let u = Math.max(0, cx - r); u <= Math.min(w - 1, cx + r); u += 2) { const i = 4 * (v * w + u); c[0] += s.data[i]; c[1] += s.data[i + 1]; c[2] += s.data[i + 2]; n++; }
        return [c[0] / n, c[1] / n, c[2] / n];
      };
      return { from: at.map((a) => mean(a[0])), to: at.map((a) => mean(a[1])) };
    };
    for (let j = 0; j < PER + shift; j++) {
      const need = Math.round(60 * (t0 + (j * T) / PER - O.jets().clock));
      if (need > 0) O.jetsStep(need);
      await raf(); await raf();
      frames.push(read());
    }
    const far = (A, B) => { let s = 0; for (let i = 0; i < A.length; i++) s += (Math.abs(A[i][0] - B[i][0]) + Math.abs(A[i][1] - B[i][1]) + Math.abs(A[i][2] - B[i][2])) / 3; return s / A.length; };
    const strong = (A, B) => { let s = 0; for (let i = 0; i < A.length; i++) s += Math.abs(Math.max(...A[i]) - Math.max(...B[i])); return s / A.length; };
    let law = 0, moments = 0, n = 0;
    for (let j = 0; j < PER; j++, n++) {
      const now = frames[j + shift], was = frames[j];
      if (shift) { law += far(now.to, was.from); moments += far(now.from, was.from); } else { law += strong(now.to, now.from); moments += strong(now.from, now.from.map((_, i) => now.from[(i + 137) % now.from.length])); }
    }
    return { law: law / n, moments: moments / n, places: at.length };
  }, { at, cost, T, PER });
};

/**
 * Whether the picture has the colours of a colouring in n inks, 2 or 3, where the generator `gen` moves each by `by` places: at so many of those places that ink is `seen`, both there and where the generator carries it, and
 * at so many it is `right`; `wrong` is where it is not, some of them. (An ink is told by its hue: azure, vermilion and jade are far from one another. Pale ink and white are left, and what is of none of these hues, as the line of a generator that is lit; and so is a place that is not of one ink all round.)
 */
export const inksMoved = async (pg, gen, by, n, reach) => {
  const at = await carriedPlaces(pg, gen, reach);
  if (!at) return { seen: 0, right: 0, wrong: [] };
  return pg.evaluate(({ at, by, n }) => {
    const box = document.getElementById('stage2').getBoundingClientRect(), s = window.orbiflow.shot(), w = s.w, h = s.data.length / 4 / w, kx = w / box.width, ky = h / box.height;
    const HUES = [205, 20, 145].slice(0, n), apart = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
    const pixel = (x, y) => { const i = 4 * (Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)))); return [s.data[i], s.data[i + 1], s.data[i + 2]]; };
    const inkOf = (c) => {
      const mx = Math.max(...c), d = mx - Math.min(...c);
      if (d < 70) return -1;
      const hue = 60 * (mx === c[0] ? (c[1] - c[2]) / d : mx === c[1] ? 2 + (c[2] - c[0]) / d : 4 + (c[0] - c[1]) / d), off = HUES.map((k) => apart((hue + 360) % 360, k));
      return Math.min(...off) < 26 ? off.indexOf(Math.min(...off)) : -1;
    };
    const inkAt = ([x, y]) => { const all = [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].map(([u, v]) => inkOf(pixel(x * kx + u, y * ky + v))); return all.every((k) => k === all[0]) ? all[0] : -1; };
    let seen = 0, right = 0;
    const wrong = [];
    for (const [p, q] of at) {
      const a = inkAt(p), b = inkAt(q);
      if (a < 0 || b < 0) continue;
      seen++;
      if (b === (a + by) % n) right++; else if (wrong.length < 4) wrong.push(`${p.map(Math.round)} ${pixel(p[0] * kx, p[1] * ky)} to ${q.map(Math.round)} ${pixel(q[0] * kx, q[1] * ky)}`);
    }
    return { seen, right, wrong };
  }, { at, by, n });
};
