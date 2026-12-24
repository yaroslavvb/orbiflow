// Finds the least blur that hides the ghosts from one pair of eyes.
//
// The blur shrinks until they press, because there are ghosts, and then grows until they press again, because the
// ghosts are gone. Half way between the two is what they need at this speed. A hand is late both times, and that
// cancels.
const pace = 1 / 3; // frames of blur in a second
const patience = 1.5; // seconds at an end of the scale, after which the answer is that end
const unready = 0.3; // seconds of a question in which a press still belongs to the one before

/** `begin` sets the speed of a round, and `done` gets the points [speed, blur], or nothing when they stop before. */
export function finder(speeds, { begin, done, side }) {
  const trial = { side, blur: 2, up: false, round: 0, rounds: speeds.length };
  const points = [];
  let before; // the time of the last frame
  let seen; // the blur at which there were ghosts
  let asked, waited; // seconds since the question, and at an end of the scale
  let over = false;

  function next() {
    if (trial.round === speeds.length) return end(points);
    Object.assign(trial, { round: trial.round + 1, up: false, blur: 2 });
    asked = waited = 0;
    begin(speeds[trial.round - 1]);
  }
  function answer() {
    if (trial.up) {
      points.push([speeds[trial.round - 1], (seen + trial.blur) / 2]);
      return next();
    }
    [seen, trial.up] = [trial.blur, true];
    asked = waited = 0;
  }
  function press() {
    if (!over && asked >= unready) answer();
  }
  /** Go on to the time of a frame. */
  function step(now) {
    if (over) return;
    const dt = Math.min(0.1, (now - (before ?? now)) / 1000);
    before = now;
    asked += dt;
    trial.blur = Math.max(0, Math.min(2, trial.blur + (trial.up ? dt : -dt) * pace));
    waited = trial.blur === (trial.up ? 2 : 0) ? waited + dt : 0;
    if (waited < patience) return;
    // No ghosts without any blur, or some with all of it.
    [seen, trial.up] = [trial.blur, true];
    answer();
  }
  function end(found) {
    over = true;
    done(found);
  }
  next();
  return { trial, press, step, stop: () => over || end(null) };
}
