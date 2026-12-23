// The status line at the top of the toolbar: the fps, the skips and, for whoever asks,
// what the last picture took. And the bar of a solve, in which nothing is counted.
import { el } from './elements.js';

const ms = (x) => (x ? x.toFixed(1) : '?') + ' ms';
const explain = ({ beat, taken, work, exposure, watched, unseen }) =>
  [
    `One skip is one picture left out, and the rate is ${beat.drawHz} less those of the last second.`,
    `The last picture took the graphics card ${ms(work.ms)} of ${ms(1000 * beat.dt)}, came to the browser`,
    `${ms(taken.ms)} into a frame and has a blur of ${exposure.pixels.toFixed(1)} px.`,
    watched
      ? `The screen is watched too, and left out ${unseen} that came in time.`
      : '* The screen can still leave out one that came in time, above all on a Mac with two of them.',
    'Click to reset.',
  ].join(' ');

export function status(recount) {
  let latest;
  const tell = () => latest && (line.title = explain(latest));
  const line = el('button#meter.muted', {
    onpointerenter: tell,
    onfocus: tell,
    onmousedown: (event) => event.preventDefault(), // the keyboard stays with the picture
    onclick: recount,
  });
  const progress = el('progress', { value: 1 });
  const solve = el('label#solve.floating', { hidden: true }, 'Solving the time reversal…', progress);

  function say(text, mood) {
    if (line.textContent !== text) line.textContent = text;
    if (line.dataset.state !== mood) line.dataset.state = mood;
  }
  // Every picture that the account has judged, two or three after it was drawn.
  // The mark is orange while a skip holds the fps down. The star is for what a
  // page cannot know, unless it hears from the screen.
  function report(picture) {
    latest = picture;
    const { beat, fps, skips, watched } = picture;
    const rate = fps == null ? 'Idle' : fps + (watched ? ' fps' : ' fps*');
    const mood = fps == null ? 'idle' : fps < beat.drawHz ? 'slow' : 'ok';
    say(`${rate} · ${skips} ${skips === 1 ? 'skip' : 'skips'}`, mood);
  }
  // How much of a solve is done. Most prints need none.
  function solving(part = 1) {
    if (part === progress.value) return;
    if (progress.value === 1) say('Solving', 'idle');
    progress.value = part;
    solve.hidden = part === 1;
  }
  return { line, solve, report, solving };
}
