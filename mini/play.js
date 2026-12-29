// Play moves the view along its path, beside the hand. It gathers its pace softly, goes on under the hand,
// and comes onto another way without a leap. The course of a pose is the view from the copy of the path that
// it follows, see play/course.js. A pose is loose when a hand has moved the view since.
import { exactRate } from './clock.js';
import { I3, ORIGIN, TAU, apply, bearingOf, compose, mul, placeOf, rotation } from './math.js';
import { courseOf, fence, headingOf, lapse, leading, rollOf, speedOf } from './play/course.js';
import { pace, rise } from './play/pace.js';
import { dialOf, wayAt } from './play/ways.js';

export function player(state, eye) {
  const gait = pace();
  let way; // −1 while it goes back along the path
  let followed; // the path that the course is on, or null until there is one
  let onto; // how it leads the view onto a way of the dial: that `path`, its `age` and where on it `from`, in seconds
  // Begin anew where the view stands.
  function begin() {
    way = 1;
    followed = null;
    gait.clear();
  }
  begin();

  // Where the picture goes in the middle of the view, or null if it only turns there. After
  // the hand the path may be that of another copy.
  function bearing() {
    const pose = eye.pose();
    const course = followed === state.path && !pose.loose ? pose.course : courseOf(state, pose);
    const [x, y] = placeOf(headingOf(state, course)(0.001 * way));
    return Math.hypot(x, y) < 1e-8 ? null : bearingOf([-x, -y]);
  }

  // On the ball that a plane lies on it is the ball that goes, and the view of the plane stays.
  function roll(view, course, dt, turns) {
    const { G } = state.chart.ball;
    onto = null;
    const along = rollOf(state, { ...view, course }, view.radius);
    const [before, after] = gait.step(G, dt, dt * exactRate(state.rate), along, turns);
    return (p, t) => ({ ...p, course, ball: G.fix(compose(p.ball, before(t), after(t))) });
  }
  function slide(course, dt, turns) {
    const { G } = state.scene;
    // What is left of another way moves the view off the line, as a hand does.
    const [then, now] = onto ? [onto.age, (onto.age += dt)].map((age) => rise(age / 3)) : [1];
    if (then === 1) onto = null;
    const lead = onto ? leading(state, course, onto.from, (now - then) / (1 - then)) : () => I3;
    const seconds = (dt * exactRate(state.rate) * way) / lapse(state, way);
    const [before, after] = gait.step(G, dt, seconds, headingOf(state, course), turns);
    return (p, t) => {
      const [M, N] = [before(t), lead(t)];
      return { ...p, matrix: compose(p.matrix, M, after(t), N), course: G.fix(compose(course, M, N)) };
    };
  }
  // Take the step to the next picture. The hand carries the line along, and when it has gone another copy of the
  // path may lie nearer.
  function step(dt, navigating) {
    if (!state.playing) return gait.clear();
    const [last, view] = [eye.pose(), eye.view()];
    const lost = followed !== state.path || (last.loose && !navigating);
    if (last.loose || onto?.path !== state.path) onto = null;
    const course = lost && !onto ? courseOf(state, view) : view.course;
    const go = state.chart.under ? roll(view, course, dt, lost) : slide(course, dt, lost);
    const end = eye.edit((p, t) => ({ ...go(p, t), loose: p.loose && !lost }), 'play', fence);
    followed = end && state.path;
    if (!end) {
      way = -way;
      return gait.clear();
    }
    // Rounding grows on the way, so take the line anew at every wall.
    if (end.copy !== last.copy && !end.loose && !onto) end.course = courseOf(state, end, Infinity);
  }

  const courseOn = ({ frame }) => mul(state.scene.G.inverse(frame), eye.pose().matrix);
  // Follow one of the ways of the dial. Within a second Play leads the view to the center where that begins. But a
  // view that was on a line through this center keeps its time, so that flowers go on to bloom in the middle.
  function join(next) {
    const { path, playing, scene } = state;
    const { G } = scene;
    const course = courseOn(next);
    const [x, y] = apply(rotation(((180 - bearing()) * TAU) / 360), placeOf(course));
    const speed = speedOf(G, path);
    const seconds = (Math.sign(x) * G.dist(ORIGIN, placeOf(course))) / speed;
    const lasts = (path) => lapse({ ...state, path }, way);
    const from = playing && speed && Math.abs(y) < 1e-2 ? (seconds * lasts(path)) / lasts(next) : 0;
    onto = { path: next, age: 0, from };
    eye.follow(course);
  }
  // A link tells such a way by its angle alone. It is the one on whose line the view stands.
  const wayHere = () => wayAt(state, eye.pose());
  const resume = (way) => eye.follow(courseOn(way));
  const ways = () => dialOf(state, eye.pose());
  return { begin, step, bearing, ways, join, wayHere, resume };
}
