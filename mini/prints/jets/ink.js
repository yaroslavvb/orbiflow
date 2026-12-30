// Ink that stays sharp. Ink that goes from sheet to sheet at every step gets softer each time, and
// its thin threads are lost. So one sheet is kept for a sixth of a second, with the winds since then,
// and the ink of now is found by a walk back to it. Where time turns round, the ink that is going to
// be caught is found by a walk ahead.
import { clamp, mod, range } from '../../math.js';
import { touch } from './atlas.js';
import { reach } from './time.js';

// The sheet of ink follows the view, with a texel to a pixel, across a page and up. It gives way to a
// coarser one only when that is enough by a margin. Its size counts the texels along the longer side.
// How many a sheet can have at most is up to atlas.js.
const sizes = [640, 800, 1024, 1280, 1600, 2048, 2560, 3200, 4096, 5120];
export function inkSize(side, pixels, present) {
  const least = side > 1 ? 1024 : 640;
  const fit = (texels) => sizes.find((size) => size >= Math.max(texels, least)) ?? sizes.at(-1);
  return clamp(present, fit(side * pixels), fit(1.25 * side * pixels));
}

export const inkGLSL = `
  uniform vec2 clocks; // for the two walks
  uniform float dawn; // how much of the ink to come shows yet
  uniform float show; // one for a picture, and zero for the sheets that others are made from
  // A picture leaves out thin ink, or old threads would lie about like a cloth. That of large nozzles
  // fades away.
  vec4 finish(vec4 ink) { return show == 0. ? ink : mix(smoothstep(.12,.4,ink.a),1.,ball())*ink; }
  // Two inks never share a place. Ink fades with its age, so the one of which more shows is nearer in
  // time to its own jet, and has the place. Nothing round about has a say in that. Where the kind that is
  // stronger there had a start, pieces of thin old threads came and went from picture to picture.
  vec4 meet(vec2 p) {
    vec4 ink = finish(laid(p,clocks.x)), other = finish(dawn*coming(p,clocks.y));
    float lead = ink.a-other.a, soft = clamp(fwidth(lead),.03,.15);
    return mix(other,ink,smoothstep(-soft,soft,lead));
  }`;

// Ink that flows on. Each picture is drawn from the sheet that is kept, and one is kept in its place
// before the walk gets too long. A sheet gets another size when it is next drawn on.
export function flowing({ pass, inkSheet, winds }, size) {
  const laid = pass('finish(past[0]>0. ? laid(p,0.) : read(kept,p))');
  let [dye, kept] = range(2).map(() => inkSheet({ size, mipmaps: true }));
  let since = 0;
  function draw(now, size, show) {
    dye = inkSheet({ size, mipmaps: true }, dye);
    laid(dye, { kept, show, ...winds.around(now, since) });
    return dye;
  }
  return {
    show: (now, size) => draw(now, size, 1),
    keep(now, size) {
      draw(now, size, 0);
      [dye, kept, since] = [kept, dye, now];
      return kept;
    },
  };
}

// Ink on film. While a view is solved every sheet that is kept goes on a reel, which holds a
// tick of the clock in 40 million texels, or 24 on a touch screen. From then on a picture is
// two walks, back to one of them and ahead to the one that has the ink of the mirrored moment.
export function filmed({ clocks, span, shape: [columns, rows], ...context }) {
  const { pass, inkSheet, winds } = context;
  const { tick, ahead, sum, mirror } = clocks;
  const pause = clocks.momentOf(clocks.lasts); // from one sheet to the next
  const count = Math.ceil(tick / pause);
  const long = Math.max(...span) / Math.min(...span);
  const size = Math.sqrt(((touch ? 24e6 : 40e6) / count) * (columns / rows) * long);
  // Eight bits do for a look, but they would never let the last of an ink fade.
  const sheet = () => inkSheet({ size, format: 'SRGB8_ALPHA8' });
  const reel = range(count).map((i) => ({ sheet: sheet(), time: (i + 1 - count) * pause }));
  const [copy, meet] = ['read(kept,p)', 'meet(p)'].map(pass);
  const ink = flowing(context, size);
  let dye;
  // The newest sheet from which a walk leads to a moment, on whatever tick: how long the way
  // is, and how far the clocks of its pages are ahead. No way is less than the least.
  function last(moment, least) {
    const wayFrom = ({ time }) => mod(moment - time, tick);
    const shot = reel.findLast((shot) => wayFrom(shot) >= least && wayFrom(shot) < reach + 1e-6);
    const way = wayFrom(shot);
    return { ...shot, way, ahead: ahead(Math.round((moment - way - shot.time) / tick)) };
  }
  return {
    keep(now) {
      reel.push({ ...reel.shift(), time: now });
      copy(reel.at(-1).sheet, { kept: ink.keep(now, size) });
    },
    // So much of the picture lies over the last one.
    show(now, size, weight) {
      const old = dye;
      dye = inkSheet({ size, mipmaps: true }, dye);
      // Without a least way ahead a picture would now and then be a copy of two sheets, and softer.
      const [kept, later] = [last(now, 0), last(mirror - now, 1e-6)];
      const clocks = [kept.ahead, sum(later.ahead)];
      // The film has the mirrored moment for good after a tick. Then its ink fades in.
      const dawn = clamp((4 * now) / tick - 4, 0, 1);
      const inks = { kept: kept.sheet, later: later.sheet, clocks, dawn, show: 1 };
      const walks = winds.around(now, now - kept.way, now + later.way);
      meet(dye, { ...inks, ...walks, weight: dye.texture === old?.texture ? weight : 1 });
      return dye;
    },
  };
}
