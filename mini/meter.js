// What became of the pictures: an account of those that the screen missed, a witness
// who can see the screen, and a report of the visit.
import { witness } from './meter/screen.js';
import { account } from './meter/skips.js';
import { telemetry } from './meter/telemetry.js';
import { ahead, tolerance } from './timing.js';

export function meter(build, tell, env = globalThis) {
  const { record, close, episodes } = telemetry(build, env);
  const { drawn, handed, missed, rest, clear } = account(ahead, book, tolerance);
  const watched = witness(missed, env);
  // A picture that is judged, two or three after it was drawn.
  function book(picture) {
    picture.watched = watched(picture);
    record(picture);
    tell(picture);
  }
  // Judge the pictures that still wait, so that the report has them, and send it.
  function leave(reason) {
    rest();
    close(reason);
  }
  // Count the skips from zero, in an episode of its own.
  function recount() {
    leave('reset');
    clear();
  }
  return { drawn, handed, rest, leave, recount, episodes };
}
