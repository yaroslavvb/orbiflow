// first-draws.mjs — watches a WebGL2 context, a real one or the unit tests' stand-in (test/_gl-mock.js), for the draws at which a
// driver has something to build: the first with a program into a kind of picture, laid over it in one way. (Its uniforms, sizes and
// textures change nothing of that.) For test/fluid-first-draws.test.js, and for the browser section, which hands it to the page as text.

/**
 * take(): what was drawn with for the first time since it was asked last: { prog, into (the formats of the target, with its depth where it has one, or 'canvas'), blend,
 * clipped, at (what `when()` said then) }.
 */
export function watchFirstDraws(gl, when = () => 0) {
  const seen = new Set(), ids = new Map(), formats = new Map(), targets = new Map();
  let prog = null, fbo = null, tex = null, blend = false, how = '', most = '', clipped = false, log = [];
  const idOf = (p) => { if (!ids.has(p)) ids.set(p, ids.size); return ids.get(p); };
  const over = (name, told) => { const was = gl[name]; gl[name] = (...a) => { const out = was?.apply(gl, a); told(...a); return out; }; };
  const drew = (mode) => {
    const into = fbo ? [...(targets.get(fbo) || new Map()).values()].map((t) => formats.get(t)).join('+') : 'canvas';
    const key = [idOf(prog), into, blend ? how + most : '', mode].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    log.push({ prog, into, blend, clipped, at: when() });
  };
  over('useProgram', (p) => { prog = p; });
  over('bindTexture', (_target, t) => { tex = t; });
  for (const name of ['texImage2D', 'texImage3D']) over(name, (_target, _level, internal) => { formats.set(tex, internal); });
  over('bindFramebuffer', (_target, f) => { fbo = f; });
  const attach = (at, t) => { if (!targets.has(fbo)) targets.set(fbo, new Map()); targets.get(fbo).set(at, t); };
  over('framebufferTexture2D', (_target, at, _kind, t) => attach(at, t));
  over('framebufferTextureLayer', (_target, at, t) => attach(at, t));
  formats.set('a depth', 'depth'); over('framebufferRenderbuffer', (_target, at, _kind, r) => attach(at, r ? 'a depth' : null));
  over('enable', (what) => { if (what === gl.BLEND) blend = true; if (what === gl.SCISSOR_TEST) clipped = true; });
  over('disable', (what) => { if (what === gl.BLEND) blend = false; if (what === gl.SCISSOR_TEST) clipped = false; });
  over('blendFunc', (a, b) => { how = a + ',' + b; });
  over('blendEquation', (e) => { most = e === gl.MAX ? 'max' : ''; });
  over('drawArrays', drew);
  return { take() { const out = log; log = []; return out; } };
}
