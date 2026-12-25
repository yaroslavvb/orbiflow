// How fine the picture is, beside the screen. A graphics card that cannot keep up gets fewer
// pixels to draw, and the picture is softer but in time. It stays so until there is another
// view, for a picture that goes soft and sharp by turns is worse than either.
//
// Such a card loses pictures, and its usual time for one is long. When only some take long, it
// is busy with another program, and fewer pixels would not help. Without a timer we know its
// time in whole refreshes.
const memory = 60; // pictures
const bearable = 6; // lost ones among them, for every browser loses some
const least = 0.5;

export function fineness() {
  let fine = 1;
  let last = [];

  function judge({ lost, work, beat }) {
    const ms = work.ms || (work.busy - beat.refresh) * beat.nominalMs || 0;
    last = [...last, { lost, part: ms / (1000 * beat.dt) }].slice(-memory);
    // Of the time that there is for a picture. The first half of the memory decides nothing.
    const usual = last.map(({ part }) => part).sort((a, b) => a - b)[memory / 2];
    if (!(usual > 0.6) || last.filter((picture) => picture.lost).length <= bearable) return;
    // The browser needs the card as well, so leave it half of the time.
    fine = Math.max(least, fine * Math.sqrt(0.5 / usual));
    last = [];
  }
  function anew() {
    fine = 1;
    last = [];
  }
  return { judge, anew, fine: () => fine };
}
