// Ink that stays sharp. Ink that goes from sheet to sheet at every step gets softer each time, and
// its thin threads are lost. So one sheet is kept for a sixth of a second, with the winds since then,
// and the ink of now is found by a walk back to it. Where time turns round, the ink that is going to
// be caught is found by a walk ahead.
import { clamp, mod, range } from '../../math.js';
import { touch } from './atlas.js';
import { reach } from './walk.js';

// The sheet of ink follows the view, with a texel to a pixel, across a page and up. It gives way to a
// coarser one only when that is enough by a margin. Its size counts the texels along the longer side.
// How many a sheet can have at most is up to atlas.js.
const sizes = [640, 800, 1024, 1280, 1600, 2048, 2560, 3200, 4096, 5120];
export function inkSize({ side, pixels, present }) {
  const least = side > 1 ? 1024 : 640;
  const fit = (texels) => sizes.find((size) => size >= Math.max(texels, least)) ?? sizes.at(-1);
  return clamp(present, fit(side * pixels), fit(1.25 * side * pixels));
}

export const inkGLSL = `
  uniform vec2 clocks; // for the two walks
  uniform float dawn; // how much of the ink to come shows yet
  // How much of an ink a picture shows. Thin ink ends, or old threads would lie about like a cloth.
  float visible(vec4 ink) { return smoothstep(.2,.6,ink.a); }
  // Two inks never share a place. Ink fades with its age, so the stronger one is nearer in
  // time to its own jet, and has the place. The one that is stronger round about has a start,
  // or threads of the two would cross. What is not visible takes no place from the other.
  // A small sheet has the squares of both, spread twice. It comes from the same program, for two
  // of that size would take long to build.
  uniform sampler2D strong;
  uniform float show; // one for a picture, and zero for the sheets that others are made from
  vec4 spread(vec2 p) {
    vec2 a = 1.5*(dx+dy), b = 1.5*(dx-dy);
    return .25*(read(strong,p+a)+read(strong,p-a)+read(strong,p+b)+read(strong,p-b));
  }
  // What a picture has over the fluid. Sheets still hang in the air.
  vec4 finish(vec2 p, vec4 ink) {
    if (show == 0.) return ink;
    float shows = 1.;
    vec4 hangs = lay(listAt(p),p,p,-SLIT,0.,seconds,0.,shows);
    return hangs+shows*visible(ink)*ink;
  }
  vec4 meet(vec2 p) {
    vec4 ink = laid(p,clocks.x), other = dawn*coming(p,clocks.y);
    float a = visible(ink), b = visible(other);
    if (show == 0.) return vec4(a*a,b*b,0.,1.);
    vec2 about = sqrt(read(strong,p).xy);
    float lead = a-b+4.*(about.x-about.y), soft = clamp(fwidth(lead),.03,.15);
    return mix(other,ink,smoothstep(-soft,soft,lead));
  }`;

// Ink that flows on. Each picture is drawn from the sheet that is kept, and one is kept in its place
// before the walk gets too long. A sheet gets another size when it is next drawn on.
export function flowing({ scene, run, pass, inkSheet, winds }, size) {
  const laid = pass('finish(p,past[0]>0. ? laid(p,0.) : read(kept,p))');
  let [dye, kept] = range(2).map(() => inkSheet({ size, mipmaps: true }));
  let since = 0;
  function draw(now, size, show) {
    dye = inkSheet({ size, mipmaps: true }, dye);
    const inputs = { dye, kept, show, ...winds.around(now, since) };
    run('ink', { scene, pass, ...inputs }, ({ dye, ...inputs }) => laid(dye, inputs));
    return dye;
  }
  return {
    show: (now, size) => draw(now, size, 1),
    keep(now, size) {
      draw(now, size, 0);
      [dye, kept, since] = [kept, dye, now];
      return kept;
    },
    release: () => [dye, kept].forEach((sheet) => sheet.release()),
  };
}

// Ink on film. While a view is solved every sheet that is kept goes on a reel, which holds a
// tick of the clock in 40 million texels, or 12 on a touch screen. From then on a picture is
// two walks, back to one of them and ahead to the one that has the ink of the mirrored moment.
// A pause is the time from one sheet to the next, in stretches as all moments here.
export function filmed({ film, pause, shape: [columns, rows], ...context }) {
  const { scene, run, pass, inkSheet, winds } = context;
  const count = Math.ceil(film.tick / pause);
  const long = Math.max(...scene.span) / Math.min(...scene.span);
  const size = Math.sqrt(((touch ? 12e6 : 40e6) / count) * (columns / rows) * long);
  // Eight bits do for a look, but they would never let the last of an ink fade.
  const sheet = () => inkSheet({ size, format: 'SRGB8_ALPHA8' });
  const reel = range(count).map((i) => ({ sheet: sheet(), time: (i + 1 - count) * pause }));
  const [copy, meet, spread] = ['read(kept,p)', 'finish(p,meet(p))', 'spread(p)'].map(pass);
  const [strong, spare] = range(2).map(() => inkSheet({ size: 64 * columns, format: 'RG16F' }));
  const ink = flowing(context, size);
  let dye;
  // The newest sheet from which a walk leads to a moment, on whatever tick: how long the way
  // is, and how far the clocks of its pages are ahead. No way is less than the least.
  function last(moment, least) {
    const wayFrom = ({ time }) => mod(moment - time, film.tick);
    const shot = reel.findLast((shot) => wayFrom(shot) >= least && wayFrom(shot) < reach + 1e-6);
    const way = wayFrom(shot);
    return { ...shot, way, ahead: film.ahead(Math.round((moment - way - shot.time) / film.tick)) };
  }
  return {
    keep(now) {
      reel.push({ ...reel.shift(), time: now });
      copy(reel.at(-1).sheet, { kept: ink.keep(now, size) });
    },
    release: ink.release,
    show(now, size) {
      dye = inkSheet({ size, mipmaps: true }, dye);
      // Without a least way ahead a picture would now and then be a copy of two sheets, and softer.
      const [kept, later] = [last(now, 0), last(film.mirror - now, 1e-6)];
      const clocks = [kept.ahead, film.sum(later.ahead)];
      // The film has the mirrored moment for good after a tick. Then its ink fades in.
      const dawn = clamp((4 * now) / film.tick - 4, 0, 1);
      const walks = winds.around(now, now - kept.way, now + later.way);
      const inputs = { dye, kept: kept.sheet, later: later.sheet, clocks, dawn, ...walks };
      run('ink', { scene, pass, ...inputs }, ({ dye, ...inputs }) => {
        meet(strong, { ...inputs, strong: spare, show: 0 });
        spread(spare, { strong });
        spread(strong, { strong: spare });
        meet(dye, { ...inputs, strong, show: 1 });
      });
      return dye;
    },
  };
}
