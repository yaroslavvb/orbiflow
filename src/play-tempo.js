// play-tempo.js — how fast Play goes at each place of a round of legs (play-legs.js): so that each of them takes its very time at every speed, and the pace of one goes over softly into that of the next.
//
//   tempoOf(list, rate)       of the legs [{ way, time }…] at that speed: { list, pace, over }. pace: that of each of them, units a second at speed 1; over: seconds at speed 1, before its first place and after it, in which it goes over to that from the one before
//   tempoAt(tempo, k, left)   where so much is left of the way of the leg k: { pace, rest }, how fast it goes there, and how long it takes for what is left, at speed 1
//   wayLeft(tempo, k, rest)   the other way about: with so many seconds left of the leg, how much of its way is
//
// His note of Sun 27 Dec 2026, 20:27: "the time to get to it at speed one should be exactly one period". The next fives of ∗532 stand 63 and 117 degrees off by turns. Until Wed 30 Dec 2026 Play began to go over to the other pace as a five stood in the middle, and took
// 0.7 s for it at any speed. At speed 1 it made up for that until the flower at the end of the leg. At any other it had none to make up for it by, and at speed 4 the fives came 1.73 and 1.07 s apart, where each should have a fourth of the period, 1.5.
//
// Now half of the change comes before the center and half after it, and the paces of a round are chosen so that each leg has its way in its time all the same: a few equations with one answer. Which moment of a leg it is, the place says. So wherever a hand or another
// speed leaves the picture, it is known how fast it goes there. (A slide out of step with the print goes faster or slower than this by one factor: play-legs.js, keepStep.)

/** Legs whose paces differ by no more than this part of them are alike: nobody sees it. */
const ALIKE = 1e-4;
/** Seconds in which it goes over from one pace to another where the legs are long enough: at its quickest the pace changes then as it did until that day. On short ones it takes from the middle of the one leg to the middle of the next. */
const OVER = 1.05;
/** From 0 to 1, level at both ends; its sum over the first half, up to the part z of that; and over all of the half. */
const soft = (u) => u * u * (3 - 2 * u), sumTo = (z) => z ** 3 / 4 - z ** 4 / 16, HALF = 3 / 16;

export function tempoOf(list, rate = 1) {
  const n = list.length, own = list.map(({ way, time }) => way / time), before = (k) => (k + n - 1) % n, after = (k) => (k + 1) % n;
  if (Math.max(...own) < (1 + ALIKE) * Math.min(...own)) return { list, pace: own, over: own.map(() => 0) };
  const over = list.map(({ time }, k) => Math.min(time, list[before(k)].time, OVER * rate) / 2), pace = own.slice();
  // (what a leg has of its neighbors' paces at its two ends, it lacks between them. So each number hangs on the two beside it, by less than a quarter, and told in turn they are right to the last digit after a few rounds)
  for (let i = 0; i < 40; i++) for (let k = 0; k < n; k++) {
    const a = HALF * over[k], b = HALF * over[after(k)];
    pace[k] = (list[k].way - a * pace[before(k)] - b * pace[after(k)]) / (list[k].time - a - b);
  }
  return { list, pace, over };
}

/** The leg k: its own pace, whether it keeps that from end to end, and with so many seconds left of it how fast it goes, and how far it still has to. */
function legAt({ list, pace, over }, k) {
  const n = list.length, own = pace[k], { time } = list[k], ends = [{ near: over[k], more: pace[(k + n - 1) % n] - own }, { near: over[(k + 1) % n], more: pace[(k + 1) % n] - own }];
  const at = (rest) => ends.reduce((out, { near, more }, i) => {
    const far = i ? rest : time - rest, part = far < near ? (near - far) / near : 0;
    return { pace: out.pace + more * soft(part / 2), way: out.way + more * near * (i ? HALF - sumTo(part) : sumTo(part)) };
  }, { pace: own, way: own * rest });
  return { own, isEven: !ends.some(({ near, more }) => near && more), at };
}

export const wayLeft = (tempo, k, rest) => legAt(tempo, k).at(rest).way;

export function tempoAt(tempo, k, left) {
  const { way, time } = tempo.list[k], { own, isEven, at } = legAt(tempo, k), to = Math.min(way, Math.max(0, left));
  if (isEven) return { pace: own, rest: to / own };
  // (the less there is left of the time, the less of the way: from where they would be with one pace a few steps lead to it)
  let rest = (time * to) / way, now = at(rest);
  for (let i = 0; i < 12 && Math.abs(now.way - to) > 1e-12 * way; i++) { rest = Math.min(time, Math.max(0, rest + (to - now.way) / now.pace)); now = at(rest); }
  return { pace: now.pace, rest };
}
