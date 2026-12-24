// A film of the last tick of a fluid, for a symmetry in time. A page should do what the
// next one did a tick ago, so its flow is held to the film. And where a crossing turns
// time round, a copy has to run backwards. A fluid that loses its motion and its ink
// cannot, but the film can. The clocks of two copies that run opposite ways have a
// constant sum, so what one has to show now, the other showed before.
import { PERIOD, pictureHz } from '../../clock.js';
import { clamp, mod, range } from '../../math.js';
import { most, touch } from './atlas.js';

// A step in seconds, and two times in steps: the period of the clock, and how long a
// flow settles before its film is repeated for good. After two periods its first repeat
// would show, so let a solve go on past it.
export const dt = 1 / pictureHz;
const period = pictureHz * PERIOD;
export const solve = 2.2 * period;

export const filmGLSL = `
  uniform sampler2D past, inkBefore, inkAfter, flowBefore, flowAfter, depth;
  uniform vec2 gaps; // from the moment on film to the shots before and after it, in seconds
  // The sum of the two clocks, how much of the later shot that moment has, and how
  // much of the film shows yet.
  uniform float sum, share, shown, pull;
  // Small differences grow in a fluid, so keep pulling the flow of a page toward
  // that of the next one a tick ago.
  vec2 hold(vec2 p) {
    vec2 clock = clockAt(p), next = address(fract(p*side),clock+vec2(clock.y/divisions,0.),0);
    return mix(flow(p),read(past,next).xy,pull);
  }
  vec2 partner(vec2 p, int ink) {
    vec2 clock = clockAt(p);
    return address(fract(p*side),vec2(clock.x+clock.y*sum,-clock.y),ink);
  }
  // The wind changes from shot to shot, and a fast jet would have two heads if
  // each went by its own. Take the wind that blows at x of the way between them.
  vec2 drift(vec2 p, float x, float seconds) {
    return mix(drift(flowBefore,p,seconds),drift(flowAfter,p,seconds),x);
  }
  // What the shot at that end has of the ink at p. Carry it to the moment, for a
  // plain mixture of two shots would show each thread of ink twice.
  vec4 shot(sampler2D ink, vec2 p, float end, float gap) {
    vec2 at = floor(p*side), to = p+drift(p+.5*drift(p,share,gap),.5*(share+end),gap);
    return read(ink,(at+clamp(to*side-at,.002,.998))/side);
  }
  float apart(vec4 a, vec4 b) { return pow(dot(a-b,a-b),2.); }
  // Ink comes out of a nozzle and not from behind it. There the two shots are far
  // apart once they are carried, and alike as they stand. So let them stand.
  vec4 filmAt(vec2 p) {
    p = partner(p,inkAt(p));
    vec4 before = shot(inkBefore,p,0.,gaps.x), after = shot(inkAfter,p,1.,gaps.y);
    vec4 was = read(inkBefore,p), will = read(inkAfter,p);
    float moved = apart(before,after),
      still = moved/(moved+apart(was,will)+.03*apart(before+after,was+will)+1e-4);
    return mix(mix(before,was,still),mix(after,will,still),share);
  }
  // Behind a mirror that turns time the fluid itself goes as the film does,
  // backwards. So a jet that blows at it meets its own image and goes on, and
  // strews no ink there. Give the change that this takes.
  vec2 behind(vec2 p) {
    vec2 q = partner(p,0), film = mix(read(flowBefore,q).xy,read(flowAfter,q).xy,share);
    return smoothstep(0.,.2,-read(depth,flowUV(p)).r)*(-film-flow(p));
  }
  // At a wall that turns time the two sides agree only twice in a period. So
  // each is exposed twice, with its own ink and with that of the other side,
  // which lies below and fades with the depth. On the wall neither is on top.
  vec4 expose(vec2 p) {
    float deep = read(depth,flowUV(p)).r, other = 1.-smoothstep(0.,.95,abs(deep));
    vec4 ink = read(dye,p);
    if (deep > .95) return ink;
    vec4 film = shown*filmAt(p);
    return mix(film+other*ink*(1.-film.a),ink+other*film*(1.-ink.a),clamp(.5+3.*deep,0.,1.));
  }`;

// The film keeps the last tick of the clock. A whole number of shots fills it, to
// bring each back on time. Where time turns round they have the ink too, in at most
// 40 million texels, or 12 on a touch screen, and two more enclose the moment that is
// shown.
export function filmOf(scene, tc, sheets, flowField) {
  const { turned, first, divisions, planes, sideOf, sheet, write } = sheets;
  const tick = period / divisions;
  const perTick = Math.round(tick / ((turned ? 1 / 6 : 1 / 10) / dt));
  const perPeriod = perTick * divisions;
  const shots = turned ? perTick + 2 : perTick;
  const [columns, rows] = sideOf(planes);
  const texels = Math.min(most, Math.sqrt(((touch ? 12e6 : 40e6) / shots) * (columns / rows)));
  const inkField = turned && sheet(columns * Math.floor(texels / columns), planes, 'SRGB8_ALPHA8');
  const film = range(shots).map(() => ({ flow: flowField(), ink: turned && inkField() }));
  const shot = (i) => film[mod(i, shots)];
  const newest = (step) => Math.floor((step * perPeriod) / period);
  const stepOf = (i) => Math.ceil((i * period) / perPeriod);

  // Take a shot of the flow when one is due, and give its ink to be filled. At each
  // pull the flow toward that of a tick ago. After a solve take that one as it is, and
  // the picture comes round for good. First the flow has to forget its start from
  // rest, or it would halt at that moment of every period.
  let taken = -1;
  function shoot(steps, velocity, scratch) {
    if (newest(steps) <= taken) return;
    const next = shot(++taken);
    const past = shot(taken - perTick).flow;
    const pull = taken <= (turned ? 1.5 : 1) * perTick ? 0 : turned && steps > solve ? 1 : 0.25;
    write(scratch, 'hold(p)', { velocity, past, pull });
    for (const field of [velocity, next.flow]) write(field, 'flow(p)', { velocity: scratch });
    return next.ink;
  }
  if (!turned) return { shoot };

  // How deep a place lies among copies that run one way. The directions of the
  // pages, 1 and -1, spread into each other like heat, over most of a cell. The
  // center of some cells is very near a wall, so ask the second one as well.
  function depths() {
    const [one, two = one] = scene.walls.map((w) => w.distance).sort((a, b) => a - b);
    const reach = 48 * Math.max(one, two / 2);
    const width = (scene.span[0] + scene.span[1]) / 2;
    const field = sheet(64 * sideOf(1)[0], 1);
    const still = { retain: 1, divergence: field() };
    let [depth, next] = [field(), field()];
    write(depth, 'clockAt(p).y');
    for (let left = (reach / width) ** 2; left > 0; left--) {
      write(next, 'sweeps(p)', { ...still, pressure: depth });
      [depth, next] = [next, depth];
    }
    return depth;
  }
  const depth = depths();
  const mirrored = scene.walls.every(({ what }, i) => what.type === 'mirror' || tc.shifts[i][2] > 0);

  // A copy that runs backwards shows now what one that runs forwards showed then. The
  // sum of the two steps is known up to whole ticks. Take the latest that leaves a shot on
  // both sides of then, which can lie between two steps. A hair more keeps rounding from
  // taking the one before.
  function moment(now) {
    const lowest = (period * first) / tc.m;
    const highest = 2 * now - period / perPeriod;
    const sum = lowest + tick * Math.floor((highest - lowest) / tick + 1e-9);
    const then = sum - now;
    const i = newest(Math.floor(then + 1e-6));
    const [before, after] = [shot(i), shot(i + 1)];
    const gaps = [i, i + 1].map((n) => (stepOf(n) - then) * dt);
    return {
      sum: mod(sum / period, 1),
      // Until the film is full it would flash. It fades in after that.
      shown: clamp((4 * now) / period - 4, 0, 1),
      gaps,
      share: gaps[0] / (gaps[0] - gaps[1]),
      inkBefore: before.ink,
      flowBefore: before.flow,
      inkAfter: after.ink,
      flowAfter: after.flow,
      depth,
    };
  }
  // The ink of the film never goes back into the fluid. It would be filmed again
  // there, and leave one more stripe in every period.
  const expose = (steps, picture, dye) => write(picture, 'expose(p)', { ...moment(steps), dye });
  return { shoot, expose, behind: (steps) => mirrored && moment(steps) };
}
