// fluid-paint-light.js — what a stroke of the pencil gives off beside its ink (fluid-paint.js): the shine it leaves on the picture
// for a moment, and the sparks it throws.

import { SPARK_EMITTERS } from './fluid-gl.js';
import { BRUSH_SLOTS } from './stroke-round.js';
import { untwistRgb } from './color-sym.js';
import { readRealNow } from './perf.js';
import { sparkShare, sparkTint } from './paint-pick.js';
import { brushSparksOff } from './plan-fluid-loop.js';

/** The shine of a loop's strokes, one for each pointer. */
export function createPaintShine({ deps, fluidGL }) {
  const paintShines = new Map();
  let shineListDirty = false;       // (the engine was handed some, and is to be told when there are none)
  const discSize = () => {
    const r = deps.getDisc && deps.getDisc()?.rect();
    return { W: r && r.width > 0 ? r.width : 1, H: r && r.height > 0 ? r.height : 1 };
  };
  /** The engine is handed the shines as they stand at `now`, each by its age. */
  const sync = (now) => {
    if (typeof fluidGL.setPaintShine !== 'function' || (paintShines.size === 0 && !shineListDirty)) return;
    const out = [], { W, H } = discSize();
    for (const [pid, s] of paintShines) {
      const age = (now - s.t) * 0.001, strength = s.strength * Math.exp(-age / 0.16);
      if (!(age >= 0 && age <= 0.45) || !(s.lx >= 0 && s.lx <= W && s.ly >= 0 && s.ly <= H) || strength < 0.04) {
        paintShines.delete(pid);
      } else {
        out.push({ u: s.lx / W, v: 1 - s.ly / H, radUv: s.radUv, strength, r: s.rgb[0], g: s.rgb[1], b: s.rgb[2] });
      }
    }
    shineListDirty = out.length > 0;
    fluidGL.setPaintShine(out);
  };
  /**
   * The pointer `pid` shines at (lx, ly) of the picture, CSS px, in this ink; a tap brighter than a stroke, and a dim ink as much less as its
   * sparks are ("the paint should take the color … and intensity of the thing I initially hit", Mon 7 Dec 2026). The light is nearly white:
   * as strong on a dim ink as on a bright one, it made that stroke a pale one under the pencil.
   */
  const note = (pid, lx, ly, rgb, isTap = false) => {
    if (!Array.isArray(rgb) || !Number.isFinite(lx) || !Number.isFinite(ly)) return;
    const { W, H } = discSize();
    paintShines.set(pid, { lx, ly, rgb, radUv: Math.max(0.025, Math.min(0.085, 22 / Math.max(120, Math.min(W, H)))), strength: (isTap ? 1.25 : 1.05) * sparkShare(rgb), t: readRealNow() });
    shineListDirty = true;
  };
  /** Is one still to go out? It does by the clock, in a frame that is drawn (sync). */
  const isOn = () => paintShines.size > 0;
  return { sync, note, isOn };
}

/** The sparks of a loop's strokes. `loop` is the loop's record (fluid-loop-state.js), `strokeRound` the strokes that come again. */
export function createBrushSparks({ deps, loop, strokeRound, devLoop }) {
  // (what the page is told: the tint of the last ones, and how many the engine was asked for)
  let paintSpark = null, paintSparked = 0;

  // Attach directional/radial sparkles to interactive user brush strokes in both Fluid and Jets Draw modes
  // (Hi-Q 2026-12-05 15:35). Respects Tier-2 sparkOff and uses the last 4 emitter slots reserved from Jets.
  const brushIn = { hasTier: false, tier: undefined };
  function attach(splats, rgb, entry, pointerId, isTap) {
    paintSpark = null;
    if (!splats || !splats.length || (entry && entry.dark)) return;
    brushIn.hasTier = !!deps.getTier; brushIn.tier = deps.getTier ? deps.getTier() : undefined;
    if (brushSparksOff(devLoop, brushIn)) return;
    const onLight = !!(deps.isDark && !deps.isDark());
    const w = 0.72;
    // (a stroke whose ink was taken from the picture throws sparks as bright as that ink: paint-pick.js, sparkTint)
    const tint = entry && entry.ink ? sparkTint(entry.ink, !onLight) : onLight
      ? [rgb[0] * 0.75, rgb[1] * 0.75, rgb[2] * 0.75]
      : [rgb[0] + (1 - rgb[0]) * w, rgb[1] + (1 - rgb[1]) * w, rgb[2] + (1 - rgb[2]) * w];
    const slot0 = Math.max(0, SPARK_EMITTERS - BRUSH_SLOTS);
    const slot = Math.max(0, SPARK_EMITTERS - BRUSH_SLOTS + (Math.abs(pointerId | 0) & (BRUSH_SLOTS - 1)));
    const pk = splats[splats.length - 1];
    if (!pk || pk.kind === 'S') return;
    const colorSym = loop.fluidDomain && loop.fluidDomain.colorSym;
    // (a colour symmetry: the sparks are kept as the fluid's home triangle shows them, as the stroke's ink is)
    const laid = pk.symPerm && colorSym && colorSym.basis ? untwistRgb(tint, pk.symPerm, colorSym.basis) : tint;
    let spd = 0;
    if (pk.kind === 'E' && pk.v) spd = Math.hypot(pk.v[0], pk.v[1]);
    else if (pk.kind === 'H' && pk.copies && pk.copies[0] && pk.copies[0].v) {
      spd = Math.hypot(pk.copies[0].v[0], pk.copies[0].v[1]);
    }
    const r = pk.radius || (loop.fluidDomain && loop.fluidDomain.splatRadius) || 0.12;
    const count = isTap ? 5 : Math.max(2, Math.min(6, Math.round(1.1 + splats.length * 0.65 + spd * 0.3)));
    pk.sparks = count;
    paintSparked += count;
    pk.sparkFrom = slot;
    pk.sparkTint = laid;
    // (a copy in another colour throws its sparks from another of the pencil's emitters: stroke-round.js)
    strokeRound.hand(slot - slot0, laid, loop.jetClock);
    paintSpark = tint;
    pk.sparkSize = Math.max(0.006, Math.min(0.024, 0.20 * r));
    if (isTap) {
      pk.sparkRadial = 1;
      pk.sparkRho = 0.38 * r;
      pk.sparkKick = Math.min(1.1, 4.5 * r);
      pk.sparkSpread = Math.PI;
    } else {
      pk.sparkRho = 0.55 * r;
      pk.sparkKick = Math.min(3.4, 0.38 * spd + 3.0 * r);
      pk.sparkSpread = 0.65;
    }
  }

  return { attach, told: () => ({ spark: paintSpark ? Array.from(paintSpark) : null, sparked: paintSparked }) };
}
