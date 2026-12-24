// The keyboard. It stays with the picture, whichever key the mouse presses.
import { neighbor } from '../mini/ui/elements.js';
import { most, speeds, within } from './settings.js';

/** `lab` is what main.js joins, `keys` those on the picture. */
export function keyboard({ state, used, change, find }, { play, toggle }) {
  document.addEventListener('mousedown', (e) => {
    window.focus(); // a page in a frame gets no keys before that
    if (!e.target.closest('button')) return;
    e.preventDefault();
    document.activeElement?.blur();
  });
  const nudge = (by) => {
    const { side } = state;
    const blur = within(Math.round(10 * (used[side].blur + by)) / 10, [0, most.blur]);
    change({ [side]: { ...state[side], blur } });
  };
  // (A hand can have left it beyond the ends of the slider.)
  const faster = (by) => change({ speed: within(state.speed * 2 ** by, [Math.min(state.speed, speeds[0]), Math.max(state.speed, speeds[1])]) });
  const arrows = { ArrowUp: () => nudge(0.1), ArrowDown: () => nudge(-0.1), ArrowRight: () => faster(0.25), ArrowLeft: () => faster(-0.25) };
  const letters = {
    Space: play,
    KeyA: () => change({ view: 'a', side: 'a' }),
    KeyB: () => change({ view: 'b', side: 'b' }),
    KeyS: () => change({ view: 'both' }),
    KeyD: () => change({ dot: state.dot === 'moves' ? 'stays' : 'moves' }),
    KeyE: () => change({ eye: !state.eye }),
    Escape: () => (state.eye ? change({ eye: false }) : toggle(false)),
  };
  addEventListener('keydown', (e) => {
    const next = e.target.closest?.('[role=radiogroup]') && neighbor(e);
    if (next) {
      next.focus();
      next.click();
      return e.preventDefault();
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const on = e.target.closest?.('button, a') ?? e.target.closest?.('input');
    if (state.trial) {
      if (e.code === 'Escape') find.stop();
      else if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat && !on) find.press();
      else return;
      return e.preventDefault();
    }
    const act = arrows[e.code] ?? (e.repeat ? null : letters[e.code]);
    // A key with the focus has the space bar, and a slider the arrows.
    if (!act || (on && arrows[e.code]) || (e.code === 'Space' && on?.type !== 'range' && on)) return;
    act();
    e.preventDefault();
  });
}
