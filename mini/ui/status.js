// The status line at the top of the toolbar, the fps and the skips. And the bar of a solve, in which
// nothing is counted.
import { el } from './elements.js';

export function status(recount) {
  const title = '* A browser can still lose pictures that came in time. Click to reset.';
  const line = el('button#meter', { title, onclick: recount });
  const task = 'Solving the time reversal…';
  const bar = el('div#solve.floating', { hidden: true, role: 'progressbar', ariaLabel: task }, task);

  // Only what is new, for every write paints the line again.
  function say(text, mood) {
    if (line.textContent !== text) line.textContent = text;
    if (line.dataset.state !== mood) line.dataset.state = mood;
  }
  // Every picture that the account has judged, two or three after it was drawn.
  // The mark is orange while a skip holds the fps down. The star is for what a
  // page cannot know, unless it hears from the screen.
  function report({ beat, fps, skips, watched }) {
    const rate = fps == null ? 'Idle' : fps + (watched ? ' fps' : ' fps*');
    const mood = fps == null ? 'idle' : fps < beat.drawHz ? 'slow' : 'ok';
    say(`${rate} · ${skips} ${skips === 1 ? 'skip' : 'skips'}`, mood);
  }
  // How much of a solve is done. Most prints need none.
  function solving(part = 1) {
    if (part === 1 && bar.hidden) return;
    if (bar.hidden) say('Solving', 'idle');
    bar.hidden = part === 1;
    bar.ariaValueNow = Math.round(100 * part);
    bar.style.setProperty('--part', 100 * part + '%');
  }
  return { line, bar, report, solving };
}
