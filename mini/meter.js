// What became of the pictures: an account of those that the screen missed, a witness
// who can see the screen, and a report of the visit.
import { witness } from './meter/screen.js';
import { account } from './meter/skips.js';
import { telemetry } from './meter/telemetry.js';
import { ahead, tolerance } from './timing.js';

export function meter(build, tell) {
  const { record, close: send, episodes } = telemetry(build);
  function book(picture) {
    picture.watched = watched(picture.beat.div, picture.active);
    record(picture);
    tell(picture);
  }
  const { drawn, handed, missed, rest, clear } = account(ahead, book, tolerance);
  const { listen, watched } = witness(missed);
  // Judge the pictures that still wait, so that the report has them, and send it.
  function close(reason) {
    rest();
    send(reason);
  }
  return { drawn, handed, rest, clear, close, listen, episodes };
}
