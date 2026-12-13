// "Time + Color": what a press does to the picture that is there. His note of Fri 11 Dec 2026, 10:30, on adding offsets:
// "find a way to make it so that visually there is no change"; and since his note of 22:46 that day the surfaces with a
// cusp or a funnel take an assignment too, on pieces that may have a middle of their own (fluid-domain.js, openDomainH).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFluidLoop } from '../src/fluid-loop.js';
import { foldPoint, picToDomMatrix, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { makeModel, shift, settle } from '../src/model.js';
import { mul, tx, rot, apply } from '../src/hyp.js';
import { resetFlags } from '../src/flags.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';

/** A WebGL2 context that draws nothing: every call answers, and a 3 x 3 matrix given to a shader is told to `heard(name, rows)`. */
function fakePage(heard) {
  let id = 1;
  const names = new Map(), known = {
    getExtension: () => ({}), getParameter: () => 16384, getError: () => 0, isContextLost: () => false,
    getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '', getUniformBlockIndex: () => 0,
    shaderSource: (s, src) => { s.uniforms = [...src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[[^\]]+\])?\s*;/g)].map((m) => m[1]); },
    attachShader: (p, s) => { p.uniforms = [...new Set([...(p.uniforms || []), ...(s.uniforms || [])])]; },
    getProgramParameter: (p, what) => (what === gl.ACTIVE_UNIFORMS ? (p.uniforms || []).length : true),
    getActiveUniform: (p, i) => ({ name: p.uniforms[i] }), getUniformLocation: (p, name) => ({ name }),
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    uniformMatrix3fv: (at, _t, M) => { if (at) heard(at.name, [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]); },
  };
  const gl = new Proxy(known, {
    get(t, k) {
      if (k in t || typeof k !== 'string') return t[k];
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) { if (!names.has(k)) names.set(k, 0x4000 + names.size); return names.get(k); }
      return k.startsWith('create') ? () => ({ id: id++ }) : () => {};
    },
  });
  const canvas = { style: {}, width: 0, height: 0, setAttribute() {}, getAttribute() {}, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? gl : null) };
  const before = globalThis.document, overlay = { parentElement: { insertBefore() {} }, setAttribute() {} };
  globalThis.document = { createElement: () => canvas };
  return { overlay, restore() { if (before === undefined) delete globalThis.document; else globalThis.document = before; } };
}

test('at a press the ink goes into the new piece of surface through the picture, whatever middle that piece has and whichever copy the view stands on', () => {
  // (it was handed over in the pieces' own coordinates: a frame after a press on fff or o∞ the whole picture was another
  // one, and on any hyperbolic surface once the view had gone over to another copy)
  let R = null;
  const page = fakePage((name, M) => { if (name === 'uRemapM') R = M; });
  const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / (1 + a[2]);
  try {
    resetFlags(); tcSetRetryMs(0);
    let middles = 0, presses = 0;
    for (const [sig, ...texts] of [['23i', 't2.0.1', 't3.1.0', 'c3.1.0', ''], ['*23i', 't2.1.0.0', ''], ['fff', 't2.1.0', 't2.0.1', ''], ['oi', 't2.1.0', 't2.0.1', ''], ['of', 't2.1.0', ''], ['iii', 't3.1.1', 't2.1.0', ''], ['3333', 't3.1.1.1', 't3.1.2.0', '']]) {
      const m = makeModel(sig);
      tcClear();
      const loop = createFluidLoop({
        canvas: page.overlay, getModel: () => m, getPrintKind: () => 'jets', getChartKind: () => 'disc', getUhpAngle: () => 0,
        isDark: () => true, isShown2: () => true, isDecomposing: () => false, request: () => {},
        getDisc: () => ({ rect: () => ({ width: 800, height: 600 }), stop: () => {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
      });
      loop.applyOnLoad();
      for (const [i, text] of texts.entries()) {
        // (the view goes a way between two presses, over the edge of a copy or two)
        for (let k = 0; k < 12; k++) { shift(m, mul(rot(0.1 + 0.3 * i), tx(0.3))); settle(m); picToDomMatrix(m, loop.getDomain()); }
        const was = loop.getDomain(), O = picToDomMatrix(m, was).M, label = `${sig} ${text || 'off'}`;
        if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) }); else tcClear();
        R = null;
        loop.ensureDomain(true);
        const d = loop.getDomain(), N = picToDomMatrix(m, d).M;
        assert.ok(d !== was && !!d.tc === !!text && R, `${label}: the piece is made, and the ink is brought over`);
        if (d.mid || was.mid) middles++;
        presses++;
        for (let k = 0; k < 9; k++) {
          const r = 0.2 * k, a = 2.4 * k, p = [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)];
          // (where the old piece had this place of the picture, and where the new one's is looked up in the old one; on an
          // edge of the piece the two may lie across a wall from one another)
          const had = foldPoint(was, apply(O, p), 400).q, gets = foldPoint(was, apply(R, apply(N, p)), 400).q;
          assert.ok([had, ...was.walls.map((w) => apply(w.gInv, had))].some((q) => apart(q, gets) < 2e-3), `${label}: the ink ${r.toFixed(1)} from the middle of the picture stays where it is (${apart(had, gets).toFixed(3)} off)`);
        }
      }
    }
    assert.ok(middles >= 5 && presses >= 16, `pieces with a middle of their own were met (${middles} of ${presses} presses)`);
  } finally {
    tcClear(); resetFlags(); page.restore();
  }
});
