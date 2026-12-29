// governor-softer.js — when the picture of a card that is late gets a step softer, and when it gets a step of it back.
//
// The ladder has the steps of a softer picture first (src/plan-late.js, SOFTER: its pixels, then its ink), and after the last
// of them the levels, as far as the card's class goes. What a step changes is the governor's (governor.js); how far one look at
// the skip meter leaves a card behind is the plan's (lateness). Here is the time that it takes, one word a look, twice a second:
//
//   'softer'    the card has been late again and again: the next step of a softer picture
//   'lower'     it is late at the last of them too: the next level
//   'higher'    all has been on time for long: a level that its lateness had cost, back
//   'sharper'   and then the steps, one at a time
//   'settling'  a step was taken just now: this look says nothing, and the window begins again
//   ''          it stays as it is
//
// "Regarding the question yes to all" (Fri 25 Dec 2026, about 14:20: may the iPad go softer when its graphics card cannot keep
// up?), and "I don't want to have these sharp transitions between qualities while I'm looking at the picture" (Mon 7 Dec, 21:55).
// So no step is one that the eye sees, a second lies between two at the least, and a step back that was too much is taken back
// and not tried again for twice as long: a picture never goes to and fro.

const FEW = 0.03;            // of the pictures: so many may be lost, by whatever it is, while a picture is given a step back

/** The ladder of one governor. `C`: its constants (GOVERNOR_CONSTANTS). */
export function createSofter(C) {
  // How far behind the card is (at 1 something is done), and the looks since all has been on time; so many of them it takes for a
  // step back (`wait`); when the one was given that is on trial (Infinity: none is); and whether a step was taken since the look
  // before.
  let behind = 0, onTime = 0, wait = C.SHARPER_LOOKS, backAt = Infinity, isSettling = false;
  // Whether the steps were of any use: the most that was lost for every picture drawn as one of them was taken, and the looks since
  // the last one. Where they were not, that all of it is given back; from when on it is tried again, and that it is not time yet.
  let lostBefore = 0, looksSince = 0, isInVain = false, timesInVain = 0, againFrom = -Infinity, isPutOff = false;

  const ladder = {
    steps: 0,                                        // how many steps softer the picture is
    levels: 0,                                       // how many levels the card's lateness has cost beside them
    why: '',                                         // the last word's reason: 'card-late', 'card-on-time', or 'no-better' where all was in vain
    isLate: () => behind > 0,
    /** The card is late, and the picture has not been tried yet with all the steps there are. */
    isTrying: (canSoften) => behind > 0 && !isPutOff && (canSoften || (ladder.steps > 0 && looksSince <= C.TRIAL_LOOKS)),
    look, rested, newView, reset,
    /** What was late before does not count as much as what is late now (a window that begins again). */
    eased() { behind = Math.min(behind, 0.5); },
  };

  function reset() {
    ladder.steps = ladder.levels = 0;
    behind = onTime = lostBefore = looksSince = timesInVain = 0;
    isSettling = isInVain = isPutOff = false;
    backAt = Infinity; againFrom = -Infinity; wait = C.SHARPER_LOOKS;
  }

  /**
   * One look. `late`: how far it leaves the card behind (plan-late.js, lateness), null while the pattern is not in sight, for then
   * the pictures are another pane's; `lost`, `drawn`: the pictures of the window; `canSoften`, `canLower`: whether there is a step
   * more, and a level.
   */
  function look(ts, { late, lost, drawn, canSoften, canLower }) {
    if (isSettling) { isSettling = false; return 'settling'; }
    if (late === null) return '';
    // (a step back has stood: the card has cooled, or what else it had to do is over, and the next may come sooner)
    if (ts - backAt >= C.SHARPER_STOOD_MS) { wait = Math.max(Math.min(C.SHARPER_LOOKS, wait), wait >> 1); backAt = Infinity; }
    looksSince++;
    isPutOff = ts < againFrom;
    behind = Math.min(1, Math.max(0, behind + late));
    // (what is lost by something that nobody could name counts here: a picture is not made sharper while the hand sees it falter)
    onTime = behind >= 0.5 ? 0 : onTime + (behind === 0 && lost <= FEW * (lost + drawn) ? 1 : 0);
    const isJudged = !canSoften && ladder.steps > 0 && looksSince === C.TRIAL_LOOKS;
    if (isInVain || (isJudged && isNoBetter(lost, drawn))) return giveAllBack(ts);
    if (behind >= 1 && !isPutOff) {
      if (canSoften) return goDown(ts, 'softer', lost / Math.max(1, drawn));
      // (the last step is given four seconds to show what it is worth)
      if (canLower && looksSince > C.TRIAL_LOOKS) return goDown(ts, 'lower');
    }
    return onTime >= wait ? goUp(ts) : '';
  }

  /**
   * A step down. The next comes when the card is late twice more, a second later at the soonest. Where a step back is on trial it was
   * too much.
   */
  function goDown(ts, word, share = 0) {
    wait = Math.max(C.SHARPER_LOOKS, backAt < Infinity ? Math.min(C.SHARPER_MOST, 2 * wait) : wait);
    backAt = Infinity;
    if (word === 'lower') ladder.levels++; else { lostBefore = ladder.steps++ ? Math.max(lostBefore, share) : share; }
    return settle(word, 'card-late');
  }
  /** A step up: what was taken last comes back first. It is on trial then, as after a step down: late twice more, and it is taken back. */
  function goUp(ts) {
    if (!ladder.steps && !ladder.levels) return '';
    backAt = ts;
    return settle(takeBack(), 'card-on-time');
  }
  function takeBack() {
    if (ladder.levels) { ladder.levels--; return 'higher'; }
    ladder.steps--;
    return 'sharper';
  }
  function settle(word, why) {
    behind = C.STEP_LEFT; onTime = 0; looksSince = 0; isSettling = true;
    ladder.why = why;
    return word;
  }

  /**
   * As many pictures are lost as before the steps: they are late for something else than their pixels (their corners, say). (Before
   * any of them, not the first alone: a device that goes on getting warmer loses more at the last step than it did when whole.)
   */
  const isNoBetter = (lost, drawn) => lostBefore > 0 && lost > C.TRIAL_LEFT * lostBefore * drawn;
  // All of it comes back then, a step a look, and nobody tries again for a while, for a longer one each time.
  function giveAllBack(ts) {
    isInVain = ladder.steps + ladder.levels > 1;
    behind = onTime = 0;
    ladder.why = 'no-better';
    if (!isInVain) againFrom = ts + Math.min(C.SHARPER_MOST * C.SAMPLE_INTERVAL_MS, C.LATE_WAIT_MS * 2 ** timesInVain++);
    return takeBack();
  }

  /** Nobody has drawn for some minutes, and a card that was warm has cooled: what it could not do before is tried anew, and soon. */
  function rested() {
    wait = C.SHARPER_RESTED; backAt = Infinity; againFrom = -Infinity;
    behind = 0;
  }
  /** Another view is up: whole, where nobody can see it change. If the card is late with it too, that shows in half the time. */
  function newView() {
    const wasLate = ladder.steps + ladder.levels > 0;
    reset();
    if (wasLate) behind = 0.5;
  }

  return ladder;
}
