// fields-gl.js — draws the Waves (fields.js): every pixel on its own (pixel-print.js), from the field that is worked out on the surface's own piece beside it (field-gl.js).
//
// A pixel is a point of the picture. The shader finds that point of the surface in the chart that is up (pixel-place.js), brings it home into the piece over the walls it lies beyond, keeping count of what they cost,
// reads the fields there, softly, and turns them as that copy has them: by its part of the period, over where its time runs backwards, each as the color that it is there. Then the film's own phase, and the
// look of the equation (field-look.js). So the law of "Time + Color" holds in every copy, however the field came out, and the picture is as fine at any zoom as the waves are smooth.

import { invIso, mul3, toColMajor3 } from './gl-math.js';
import { FIELD_FS, FIELD_INKS } from './field-shaders.js';
import { createField } from './field-gl.js';
import { evenTone } from './fields.js';
import { tcLocate, tcViewInto } from './tc-kernel.js';
import { picToPieceRaw } from './fluid-domain.js';
import { createPixelPrint } from './pixel-print.js';

/** The textures that the picture reads stand on these units: the shutter's own stands on the first. */
const UNIT = 1;

/**
 * Which kind of copy the piece lies in as the picture has it (picToDom), under an assignment on a hyperbolic surface: there the picture is told from the tile in its middle, and the view stands on a copy of its own
 * (tc-kernel.js, tcViewInto). By the piece's own point, which no wall goes through. On a flat surface and a ball the picture is told from the piece itself.
 */
function kindOf({ tc, piece, model }, { M }) {
  if (!tc || piece.kind !== 'H') return 0;
  const T = tcViewInto(tc, picToPieceRaw(model, tc.base), model.st), g = mul3(T, invIso('H', M));
  return tcLocate(tc, [g[2], g[5], g[8]]).vi;
}

function fieldOn(gl) {
  const field = createField(gl), tones = new Float32Array(3 * FIELD_INKS), mat = new Float32Array(9);
  return {
    rows: [], bind() {},
    wants: field.wants, take: field.have, isForming: field.isForming, told: field.told, read: field.read,
    before({ set, whole, goesOn, runs, sec, gpuClass }) { field.take(set); field.step({ whole, goesOn, runs, sec, gpuClass }); },
    tell(u, { set, picToDom, clock = 0, dark = true }) {
      const { piece: P, inks, look, wave, period, extra } = set, phase = 2 * Math.PI * ((clock / period) % 1);
      field.bind(u, UNIT);
      gl.uniform1i(u.uLook, look); gl.uniform1f(u.uWave, wave); gl.uniform2f(u.uPhase, Math.cos(phase), Math.sin(phase));
      gl.uniform3fv(u.uEven, evenTone(set, dark)); gl.uniform1f(u.uPiece, P.size);
      gl.uniform1i(u.uInks, set.K); gl.uniform1i(u.uWays, set.seen); gl.uniform1i(u.uUsed, set.used); gl.uniform1i(u.uFrom, kindOf(set, picToDom));
      for (let i = 0; i < FIELD_INKS; i++) tones.set(inks[i % inks.length].a, 3 * i);
      gl.uniform3fv(u.uTone, tones);
      gl.uniform1f(u.uGoldless, set.K > 3 ? 1 : 0); gl.uniform2f(u.uExtra, extra?.[0] ?? 0, extra?.[1] ?? 0);
      if (P.kind === 'E') { gl.uniform2f(u.uMiddle, -P.In[2], -P.In[5]); gl.uniform3f(u.uRim, P.rim?.x ?? 0, P.rim?.y ?? 0, P.rim?.r ?? 0); }
      if (P.kind === 'S') { gl.uniform3fv(u.uOwn, P.own); gl.uniformMatrix3fv(u.uIntoPiece, false, toColMajor3(P.In, mat)); }
      return { count: set.K };
    },
  };
}

/**
 * How many pixels a picture may have, by the card's class: as many as it is good for, and fewer where each of them reads many fields, for a pixel costs as four fields do, and each field again. The first is about what the Jets have on such a
 * card (plan-fluid.js, resolveMaxRenderArea), but for a tablet, whose whole screen it is: a net of light and a ring have thin lines, and a picture that is laid out larger than it was drawn has none. By the second an M4 has 7 ms of it
 * at the most, whatever the assignment (an M5 Max: .35 ms for four megapixels, and .08 for each field; Thu 31 Dec 2026).
 */
const MOST = { desktop_high: [12e6, 84e6], tablet_high: [5.7e6, 44e6], desktop_igpu: [1.65e6, 14e6], mobile_mid: [1.6e6, 14e6], mobile_low: [1.2e6, 9e6] };
export function mostPixels(gpuClass, fields) { const [all, work] = MOST[gpuClass] ?? MOST.mobile_mid; return Math.min(all, work / (4 + fields)); }
const fieldsOf = (bits) => { let n = 0; for (let b = bits; b; b &= b - 1) n++; return n; };

const WAVES = {
  context: 'fields', css: 'fields-gl', label: 'fields-gl', word: 'waves', title: 'The Waves',
  sources: FIELD_FS, takes: (set) => !!set.fields, ground: ({ set }) => set.piece, part: fieldOn, most: ({ gpuClass, set }) => (gpuClass ? mostPixels(gpuClass, fieldsOf(set.used)) : null), told: (part) => part?.told() ?? {},
};
/** The Waves' own renderer (pixel-print.js). */
export const createFieldsGL = (overlayCanvas, opts = {}) => createPixelPrint(overlayCanvas, opts, WAVES);
