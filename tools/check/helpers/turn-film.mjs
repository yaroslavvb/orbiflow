import { APPLE_MAX_RE } from '../../../src/device-profile.js';

// ---- The Jets under a time reversal ("Time + Color"; src/fluid-turn-gl.js), as the sections that read them open a view and wait until it is
// solved: the flow comes round, and the film of it, by which half of the jets catch what the others blow, is whole and in the wind.

/**
 * Is the page on one of Apple's largest cards, as his laptop's M5 Max is? The film is as fine there as it can ever be shown, from its first picture on, however near he looks (src/plan-film.js, filmAlways, since Mon 28 Dec 2026), and holds up to four times the memory
 * that it takes where it goes by the view: such a Mac shares 36 GB and more between its card and all else.
 */
export const isVast = (page) => page.evaluate(() => window.orbiflow.perf.tier().renderer).then((name) => APPLE_MAX_RE.test(name));

/** What the page says of the film, of its part in the wind, of the solve and of the jets. */
export const filmOf = (page) => page.evaluate(() => {
  const t = window.orbiflow.jetsTurn(), j = window.orbiflow.jets(), tc = window.orbiflow.tc();
  return {
    can: !!t.can, on: !!t.on, wanted: !!t.wanted, ready: !!t.ready, shown: t.shown || 0, kept: t.kept || 0, slots: t.slots || 0, bytes: t.bytes || 0, ink: t.inkRes || 0, problem: t.problem || '', stuck: !!t.stuck,
    left: t.solve.left, total: t.solve.total, armed: !!t.solve.armed, back: t.back, jets: t.jets, clock: j ? j.clock : 0, loop: tc.info.loopProblem || '', text: tc.text, index: tc.index,
    wind: t.wind || 0, far: t.far || 0, misses: t.misses || 0,
  };
});

export const jetsUp = (page) => page.waitForFunction(() => { const fl = window.orbiflow.fluid(), j = window.orbiflow.jets(); return fl && fl.ready && j && j.on && j.jets.length > 0; }, null, { timeout: 90000 }).then(() => true, () => false);

/**
 * The film is whole and shown. It is waited for by the solve's own steps and not by the clock: on a machine whose processor draws, or that is
 * busy, a solve takes minutes. Given up only where nothing of it has gone on for `patience` ms.
 */
export async function solvedFilm(page, patience = 120000) {
  let last = '', since = Date.now();
  while (Date.now() - since < patience) {
    const { done, at } = await page.evaluate(() => {
      const t = window.orbiflow.jetsTurn(), { left, armed } = t.solve;
      return { done: t.ready && t.shown >= 1 && left === 0 && !armed, at: [t.kept, t.shown, left, armed].join(' ') };
    });
    if (done) return true;
    if (at !== last) { last = at; since = Date.now(); }
    await page.waitForTimeout(100);
  }
  return false;
}

/**
 * The same for a stopped print, all of the solve's steps at once: with the page's own few to a frame a busy machine takes minutes over each view. Once a first picture has been drawn: by that the film knows how fine it is to be. Solved before any frame has asked it is
 * as fine as its class may have it (src/fluid-turn-gl.js, sidesOf), 315 MB for 22 on a strong desk where the page has 149, and so it was in one run of two on a busy machine on Fri 1 Jan 2027.
 */
export async function solvedAtOnce(page) {
  if (!(await jetsUp(page))) return false;
  await page.waitForFunction(() => window.orbiflow.jets().clock > 0, null, { timeout: 90000 }).catch(() => null);
  await page.evaluate(() => { const f = window.orbiflow; if (f.jetsTurn().wanted) { f.jetsTurn({ solve: true }); f.shot(); } });
  if (!(await solvedFilm(page))) return false;
  // (and until what a motion is drawn with is there, the flow standing meanwhile: the page brings it by itself after sixty pictures, src/fluid-gl-compile.js, bringOwed, and in the middle of a measure the picture would be drawn another way from there on)
  await page.evaluate(async () => { const f = window.orbiflow; for (let i = 0; i < 600 && f.fluid().owed > 0; i++) { f.shot(); if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0)); } });
  return true;
}
