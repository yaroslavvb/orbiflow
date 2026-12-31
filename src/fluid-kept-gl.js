// fluid-kept-gl.js — what the hand (fluid-hold-gl.js) and the film run backwards (fluid-turn-gl.js) keep on the card: pictures of the
// fluid, in banks by the grid they were made for, and programs that are waited for.

/**
 * The textures of the grids the fluid had last, two at the most, by name: a change of the quality goes from one grid to
 * the other and back, and each time made the whole ring anew (episode 13068: 44 framebuffers in one drag). `pool`: a
 * pool of lists (gl-utils.js, createLruPool).
 */
export function bankOf(pool, key) {
  const bank = pool.get(key) || [];
  pool.set(key, bank);                                     // (the last one asked for stands last)
  pool.trim(key);
  return bank;
}

/** Let the pictures of a list go: { tex, fbo } each, or nothing. */
export function freeTargets(gl, list) {
  for (const f of list) {
    try {
      if (f && f.tex) gl.deleteTexture(f.tex);
      if (f && f.fbo) gl.deleteFramebuffer(f.fbo);
    } catch { /* a lost context */ }
  }
}

/** How a picture of the piece is read past its sides: a torus begins again there, a strip does so along itself, and a piece of the disc and a ball's page end. */
export const wrapOf = (gl, { kind, frieze }) => (kind === 'E' ? [gl.REPEAT, frieze ? gl.CLAMP_TO_EDGE : gl.REPEAT] : gl.CLAMP_TO_EDGE);

/**
 * What sends single numbers and short rows of them to the uniforms of `gl`, but only where they are news: a place that has them already is told nothing, nor is one that a program does not have. For programs that are told the same in picture after picture, and two of them the same things: a picture of the film's
 * inks that is made in two goes sent the browser 140 calls more (Wed 30 Dec 2026). Whoever tells a place by this tells it by nothing else.
 */
export function onlyNews(gl) {
  const has = new WeakMap(), isKept = (at) => typeof at === 'object';      // (a stand-in card of the tests may give a name for a place: that is told every time)
  return Object.fromEntries(['uniform1i', 'uniform1f', 'uniform2f', 'uniform3f', 'uniform4f'].map((name) => [name, (at, ...v) => {
    if (at === null || at === undefined) return;
    if (isKept(at)) { const was = has.get(at); if (was && v.every((x, i) => x === was[i])) return; has.set(at, v); }
    gl[name](at, ...v);
  }]));
}

/** Programs by name. `make(name)` gives one, or null while the card is still making it; one that cannot be made is asked for once. */
export function waitedPrograms(make) {
  let progs = {};
  const failed = new Set();
  return {
    get(name) {
      if (progs[name] || failed.has(name)) return progs[name] || null;
      try { progs[name] = make(name) || null; } catch { failed.add(name); }
      return progs[name];
    },
    has: (name) => !!progs[name],
    /** Whether one that was asked for cannot be made; `names`: one of these. */
    failed: (names = null) => (names ? names.some((name) => failed.has(name)) : failed.size > 0),
    forget() { progs = {}; failed.clear(); },
  };
}
