// play-state.js — what Play keeps from one frame to the next: the ride it is on, the path it was given, and what it
// remembers of its last stop. The controller (play-controller.js) makes it once and hands it to its parts as `state`.

import { PATH0 } from './play-path.js';

/** The slide that goes; null where Play is off or waits, and where it only makes a turn. */
export const goingSlide = (state) => (state.play && state.play.kind === 'go' ? state.play : null);

/** The slide that Play has, one that waits too (`held`): null as well where that one's line is not chosen yet. */
export const slideOf = (state) => goingSlide(state) || (state.held ? state.held.q : null);

export function createPlayState() {
  return Object.seal({
    play: null,                             // the ride that goes, or null: a slide (kind 'go'), or one turn about a point or round a cusp ('turn', 'round')
    // Play while the pattern is out of sight waits. Its control is sticky: his notes of Fri 4 Dec 2026, 18:04 ("if I
    // start the play animation, that control should be sticky ... even, switching to different [orbifolds], should not
    // turn it off"), and Sun 6 Dec 2026, 18:40 ("the play should continue playing even if I interact with it"). Until
    // Sat 12 Dec 2026 the first frame drawn without the pattern stopped it for good: a look at the Surface and back, and
    // Play was off, though nobody had stopped it; and so was a bad orbifold between two surfaces (its picture is a
    // diagram, with nothing to slide). Now the slide is set aside as it stands, { q, until, speed }, and taken up from
    // there: the same line, the same pace, the same place. `q` is null where the slide it would go on with is not made
    // yet (the surface or the chart changed meanwhile, an address opened on the Surface): its line is chosen when the
    // pattern is there. While it waits nothing moves, so nothing that reads `play` (the loop, the meters, the telemetry)
    // sees a motion; the key and the address, which say what was asked for, say that Play is on (isOn).
    held: null,
    path: PATH0,                            // Play's path, { rate, dir }: how fast, and along what: an angle on the screen, a way of the surface, or null, the page's own choice (play-path.js)
    told: null,                             // which copy of the path's line an address told, { way, isItself }, for the ride that sets out on it: play-told.js; isItself: that very line, whatever the path means
    isPressed: false,                       // the path's angle is a dot of the dial that has just been pressed: the line that is taken next leads the picture over to its way (play-onto.js)
    chosen: { dir: null, isPressed: false },   // the path's `dir` as he chose it, and was it a dot of the dial, or an address's: a hand's turn gives the path the angle that Play goes at since (play-carry.js, leaveView), until the view is brought home
    lastPlayHeading: null,                  // which way the last slide went, for the record of headings that flip: { viewKey, viewSigAtStop, dirDeg, hadDrag }
    lastStoppedLine: null,                  // the line a slide stopped on, for the next press, and for the dial meanwhile: { dir, viewKey, at, line }, at: how the picture stood (play-view.js, standsAt)
    stoppedWay: null,                       // the way that a ball was on, or was still led over to, as Play stopped by an angle; for the next press, and for the dial meanwhile: { dir, at, line }, at: how the ball stood (standNow, play-ball.js)
    pendingStop: null,                      // what a stop outside a frame has left to do: it is done before the next thing Play does (flushPendingStop)
  });
}
