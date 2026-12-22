// Give the controller and the synthetic contacts the same clock. A slow
// frame on the test machine must not turn a fling into a stationary lift.
export function clock() {
  let now = 1000;
  const pending = [];
  // Without this the page draws in a task after the frame, and draw() below
  // would return before it.
  Object.defineProperty(window, 'scheduler', { value: undefined });
  performance.now = () => now;
  window.requestAnimationFrame = fn => pending.push(fn);
  window.draw = (n = 1) => {
    while (n-- > 0) {
      now += 1000 / 60;
      for (const fn of pending.splice(0)) fn(now);
    }
    return minimal.frame();
  };
}
