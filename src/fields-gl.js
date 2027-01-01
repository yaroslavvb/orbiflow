// fields-gl.js — draws the Waves (fields.js): every pixel on its own (pixel-print.js), from the field that is worked out on the surface's own piece beside it (field-gl.js).
//
// A pixel is a point of the picture. The shader finds that point of the surface in the chart that is up (pixel-place.js), brings it home into the piece over the walls it lies beyond, keeping count of what they cost,
// reads the fields there, softly, and turns them as that copy has them: by its part of the period, over where its time runs backwards, each as the color that it is there. Then the film's own phase, and the
// look of the equation (field-look.js). So the law of "Time + Color" holds in every copy, however the field came out, and the picture is as fine at any zoom as the waves are smooth.

import { invIso, mul3, toColMajor3 } from './gl-math.js';
import { bindUbo, createGlBuffer } from './gl-utils.js';
import { FIELD_FS, FIELD_INKS } from './field-shaders.js';
import { createField } from './field-gl.js';
import { wallFours } from './field-piece.js';
import { evenTone, manyOf } from './fields.js';
import { tcLocate, tcViewInto } from './tc-kernel.js';
import { picToPieceRaw } from './fluid-domain.js';
import { wavesPixels, wavesSteps } from './plan-waves.js';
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
  const field = createField(gl), tones = new Float32Array(3 * FIELD_INKS), beats = new Float32Array(2 * FIELD_INKS), mat = new Float32Array(9), fours = createGlBuffer(gl, gl.UNIFORM_BUFFER, wallFours({ walls: [] }).byteLength);
  let foursOf = null;
  return {
    rows: [fours], bind({ prog, blocks }) { bindUbo(gl, prog, 'FourBlock', 1, blocks); },
    wants: field.wants, take: field.have, isForming: field.isForming, told: field.told, read: field.read,
    before({ set, whole, goesOn, runs, sec, dev }) { field.take(set); field.step({ whole, goesOn, runs, sec, room: wavesSteps(dev) }); },
    tell(u, { set, picToDom, clock = 0, dark = true }) {
      const { piece: P, inks, look, wave, period, extra } = set, phase = 2 * Math.PI * ((clock / period) % 1);
      field.bind(u, UNIT);
      if (foursOf !== P) { foursOf = P; gl.bindBuffer(gl.UNIFORM_BUFFER, fours); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallFours(P)); gl.bindBuffer(gl.UNIFORM_BUFFER, null); }
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, fours);
      gl.uniform1i(u.uLook, look); gl.uniform1f(u.uWave, wave); gl.uniform2f(u.uPhase, Math.cos(phase), Math.sin(phase));
      gl.uniform3fv(u.uEven, evenTone(set, dark)); gl.uniform1f(u.uPiece, P.size);
      gl.uniform1i(u.uInks, set.K); gl.uniform1i(u.uWays, set.seen); gl.uniform1i(u.uBacks, set.seen / set.sides); gl.uniform1i(u.uUsed, set.used); gl.uniform1i(u.uFrom, kindOf(set, picToDom));
      for (let i = 0; i < FIELD_INKS; i++) { tones.set(inks[i % inks.length].a, 3 * i); beats.set([Math.cos((2 * Math.PI * i) / P.beats), -Math.sin((2 * Math.PI * i) / P.beats)], 2 * i); }
      gl.uniform3fv(u.uTone, tones); gl.uniform2fv(u.uBeats, beats); gl.uniform3i(u.uFamilies, set.families, P.beats, P.step);
      gl.uniform1f(u.uGoldless, P.of > 3 ? 1 : 0); gl.uniform2f(u.uExtra, extra?.[0] ?? 0, extra?.[1] ?? 0);
      if (P.kind === 'E') { gl.uniform2f(u.uMiddle, P.at[0], P.at[1]); gl.uniform2f(u.uAxes, Math.cos(P.turn), Math.sin(P.turn)); gl.uniform3f(u.uRim, P.rim?.x ?? 0, P.rim?.y ?? 0, P.rim?.r ?? 0); }
      if (P.kind === 'S') gl.uniformMatrix3fv(u.uIntoPiece, false, toColMajor3(P.In, mat));
      return { count: set.K };
    },
  };
}

/**
 * How many fields a pixel reads: the bits of `used`. Where a beat moves the colors on the Pool tells the light of each of them for every beat, and from the third on that is as much as a third of a field more: with eight colors over mirrors four
 * waters were as dear as twelve.
 */
const costOf = ({ used, look, piece: { beats } }) => manyOf(used) * (look === 4 ? 1 + 0.35 * Math.max(0, beats - 2) : 1);

const WAVES = {
  context: 'fields', css: 'fields-gl', label: 'fields-gl', word: 'waves', title: 'The Waves',
  sources: FIELD_FS, takes: (set) => !!set.fields, ground: ({ set }) => set.piece, part: fieldOn, most: ({ dev, set }) => wavesPixels(dev, costOf(set)), told: (part) => part?.told() ?? {},
};
/** The Waves' own renderer (pixel-print.js). */
export const createFieldsGL = (overlayCanvas, opts = {}) => createPixelPrint(overlayCanvas, opts, WAVES);
