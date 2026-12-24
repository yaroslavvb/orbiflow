// Why a page has fewer than 120 refreshes a second here, and what would give it more. And what to know of a MacBook.

/**
 * A sentence or two, and what a key beside them can do: 'load' the page anew, go 'full' screen or 'open' it on its own.
 * Nothing where all is well. `best` is the highest rate that this screen has shown before.
 */
export function why({ hz, best = hz, framed = false, screen, ua, touches }) {
  const has = (name) => new RegExp(name).test(ua);
  const it = (says, act) => ({ says, act });
  const mac = has('Macintosh') && !(touches > 1);
  // A MacBook Pro's own panel is 1.54 or 1.55 times as wide as high, whatever its scaling, and an external one 1.6 or more.
  const own = mac && Math.abs(screen.width / screen.height - 1.545) < 0.02;
  if (hz >= 100) return own ? it("This screen's pixels are slow and blur what moves. A and B look more alike here than the numbers say. An iPad Pro M4 or a phone shows more.") : null;
  if (hz <= 33) return it('This page is held to 30. Turn off Low Power Mode, or Energy Saver in Chrome.');
  const ios = has('iPad|iPhone') || (has('Macintosh') && touches > 1);
  if (ios && has('CriOS|FxiOS|EdgiOS')) {
    if (framed) return it('Inside Spacesheep this page gets 60. On its own it can have 120.', 'open');
    return it('The browser gives this tab 60. Another load brings 120, unless the pictures take too long here.', 'load');
  }
  if (has('Android') && has('Chrome/')) return it('Chrome gives a page every second refresh here. It gives all of them in full screen, with Smooth Display on.', 'full');
  if (best >= 100) return it('This screen gave 120 before. Unless its setting has changed, the pictures take too long here: make the window smaller.');
  if (ios) return it('Safari gives a page 60. For 120: Settings > Apps > Safari > Advanced > Feature Flags, turn off Prefer Page Rendering Updates near 60fps, then close Safari and open it again.');
  if (mac && has('Firefox/')) return it('Firefox goes by the main display, whatever screen its window is on. Use Chrome for 120.');
  if (own && !has('Chrome/')) return it('Safari gives a page 60. For 120: Safari > Settings > Advanced, tick Show features for web developers, then under Feature Flags untick Prefer Page Rendering Updates near 60fps, quit Safari and open it again.');
  if (own) return it("The laptop's screen is set to 60 Hz. System Settings > Displays > Refresh rate > ProMotion gives 120.");
  return it(`This screen refreshes ${Math.round(hz)} times a second.` + (mac ? " Move the window to the laptop's own screen for 120." : ''));
}
