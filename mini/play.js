// Play moves the view along its path, beside the hand. It gathers its pace softly, goes on under the hand,
// and comes onto another way without a leap. The course of a pose is the view from the copy of the path that
// it follows, see play/course.js. A pose is loose when a hand has moved the view since.
import { exactRate } from './clock.js';
import { ORIGIN, TAU, apply, bearingOf, compose, degrees, dot, mul, placeOf, rotation } from './math.js';
import { times, velocityOf } from './math.js';
import { courseAlong, courseOf, fence, headingOf, lapse } from './play/course.js';
import { leading, rollOf, speedOf, wayOf } from './play/course.js';
import { pace, rise } from './play/pace.js';
import { dialOf, wayAt } from './play/ways.js';

export function player(state, eye) {
  const gait = pace();
  let sense; // 1, or −1 while it goes back along the path
  let lost; // until the view is on the course of a copy of that
  let onto; // how it leads the view onto a way of the dial: that `path`, its `age` and where on it `from`, in seconds
  // The view from a path, on its first copy.
  const courseOn = ({ frame }) => mul(state.scene.G.inverse(frame), eye.pose().matrix);
  // The course of the view as it stands. After the hand the path may be that of another copy.
  function courseNow() {
    const pose = eye.pose();
    return lost || pose.loose ? courseOf(state, pose) : pose.course;
  }
  // Set out forward, but on the line that nobody chose the way that takes the picture to the left.
  function setOut() {
    const [x] = velocityOf(headingOf(state, courseNow()));
    sense = state.path.toLeft && x < -1e-6 ? -1 : 1;
  }
  // Take up the path that was just chosen, and of its copies the one that goes the way of a link. Tell whether one does.
  function take(way) {
    const { path } = state;
    if (onto?.path !== path) onto = null;
    const told = way && courseAlong(state, eye.pose(), way);
    if (path.frame) eye.onCourse(told ?? courseOn(path));
    lost = !told;
    if (told) sense = Math.sign(dot(wayOf(state, told), way));
    else setOut();
    return !!told;
  }
  // Begin anew where the view was put.
  function begin() {
    onto = null;
    gait.clear();
    take();
  }

  // Where the picture goes in the middle of the view, or null if it only turns there.
  function bearing() {
    const [x, y] = times(-sense, velocityOf(headingOf(state, courseNow())));
    return Math.hypot(x, y) < 1e-5 ? null : bearingOf([x, y]);
  }

  // On the ball that a plane lies on it is the ball that goes, and the view of the plane stays.
  function roll(view, course, dt, turns) {
    const { G } = state.chart.ball;
    onto = null;
    const along = rollOf(state, { ...view, course }, view.radius);
    const [go, left] = gait.step(G, dt, exactRate(state.rate) * sense, along, turns);
    return (p, t) => ({ ...p, course, ball: G.fix(compose(p.ball, go(t), left(t))) });
  }
  function slide(course, dt, turns) {
    const { G } = state.scene;
    // What is left of another way moves the view off the line, as a hand does, once the step along that is made.
    const [then, now] = onto ? [onto.age, (onto.age += dt)].map((age) => rise(age / 3)) : [1];
    if (then === 1) onto = null;
    const lead = onto ? leading(state, course, onto.from, (now - then) / (1 - then)) : undefined;
    const rate = (exactRate(state.rate) * sense) / lapse(state, sense);
    const [go, beside] = gait.step(G, dt, rate, headingOf(state, course), turns, lead);
    return (p, t) => {
      const off = beside(t);
      return { ...p, matrix: compose(p.matrix, go(t), off), course: G.fix(mul(course, off)) };
    };
  }
  // Take the step to the next picture. The hand carries the line along, and when it has gone another copy of the
  // path may lie nearer.
  function step(dt, navigating) {
    if (!state.playing) return gait.clear();
    const [last, view] = [eye.pose(), eye.view()];
    const anew = lost || (last.loose && !navigating);
    if (last.loose) onto = null;
    const course = anew && !onto ? courseOf(state, view) : view.course;
    const go = state.chart.under ? roll(view, course, dt, anew) : slide(course, dt, anew);
    // Round a cusp it goes at any height.
    const furthest = state.path.what?.type === 'limit' ? undefined : fence;
    const end = eye.edit((p, t) => ({ ...go(p, t), loose: p.loose && !anew }), 'play', furthest);
    lost = !end;
    if (!end) {
      sense = -sense;
      return gait.clear();
    }
    // Rounding grows on the way, so take the line anew at every wall.
    if (end.copy !== last.copy && !end.loose && !onto) end.course = courseOf(state, end, Infinity);
  }

  // Follow one of the ways of the dial. Within a second Play leads the view to the center where that begins. But a
  // view that was on a line through this center keeps its time, so that flowers go on to bloom in the middle.
  function join(next) {
    const { G } = state.scene;
    const place = placeOf(courseOn(next));
    const [x, y] = apply(rotation(((180 - bearing()) * TAU) / 360), place);
    const speed = speedOf(G, state.path);
    const seconds = (Math.sign(x) * G.dist(ORIGIN, place)) / speed;
    const longer = lapse(state, sense) / lapse({ ...state, path: next }, 1);
    const from = state.playing && speed && Math.abs(y) < 1e-2 ? seconds * longer : 0;
    onto = { path: next, age: 0, from };
  }
  // Where the picture goes on the copy of its path that Play is on, for a link that tells the view by this pose.
  function wayNow({ course } = eye.pose()) {
    const { loose } = eye.pose();
    if (state.playing && !(lost || loose || onto)) return times(sense, wayOf(state, course));
  }
  // The direction for a link. A hand that turns the view turns the ways of the dial with it.
  const dirNow = () => (state.path.angle == null ? state.dir : String(degrees(bearing() + 1e-6)));
  // A link tells such a way by its angle alone. It is the one on whose line the view stands.
  const wayHere = () => wayAt(state, eye.pose());
  const ways = () => dialOf(state, eye.pose());
  return { begin, take, setOut, step, bearing, ways, join, wayNow, dirNow, wayHere };
}
