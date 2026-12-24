// Why a page has fewer than 120 refreshes a second here, and what would give it more. And what to know of a MacBook.

/**
 * A sentence or two, and what a key beside them can do: 'load' the page anew, go 'full' screen or 'open' it on its own.
 * Nothing where all is well. `best` is the highest rate that this screen has shown before.
 */
export function why({ hz, best = hz, framed = false, screen, ua, touches }) {
  const has = (name) => new RegExp(name).test(ua);
  const it = (says, act) => ({ says, act });
  const mac = has('Macintosh') && (!(touches > 1) || has('Chrome/|Firefox/')); // an iPad says so too, but in Safari
  // A MacBook's own panel is 1.52 to 1.55 times as wide as high, whatever its scaling, and an external one 1.6 or more. Up
  // to 1.535 it is an OLED, with fast pixels.
  const shape = screen.width / screen.height;
  const own = mac && shape > 1.515 && shape < 1.56;
  if (hz >= 100) return own && shape > 1.535 ? it("This screen's pixels are slow and blur what moves. A and B look more alike here than the numbers say. An iPad Pro M4 or a phone shows more.") : null;
  if (hz <= 33) return it('This page is held to 30. Turn off Low Power Mode, or Energy Saver in Chrome.');
  const ios = has('iPad|iPhone') || (has('Macintosh') && !mac);
  if (ios && has('CriOS|FxiOS|EdgiOS')) {
    if (framed) return it('Inside Spacesheep this page gets 60. On its own it can have 120.', 'open');
    return it('The browser gives this tab 60. With ProMotion another load brings 120, unless the pictures take too long here.', 'load');
  }
  if (has('Android') && has('Chrome/') && hz < 80) return it('On a 120 Hz phone Chrome gives a page every second refresh. In full screen it should give all of them, with Smooth Display on.', 'full');
  if (best >= 100) return it('This screen gave 120 before. Unless its setting has changed, the pictures take too long here: make the window smaller.');
  if (ios) return it('Safari gives a page 60. For 120, on a device with ProMotion: Settings > Apps > Safari > Advanced > Feature Flags, turn off Prefer Page Rendering Updates near 60fps, then close Safari and open it again.');
  if (mac && has('Firefox/')) return it('Firefox goes by the main display, whatever screen its window is on. Use Chrome for 120.');
  if (own && !has('Chrome/')) return it('Safari gives a page 60. For 120, on a MacBook Pro: Safari > Settings > Advanced, tick Show features for web developers, then under Feature Flags untick Prefer Page Rendering Updates near 60fps, quit Safari and open it again.');
  if (own) return it("The laptop's screen runs at 60 Hz. On a MacBook Pro, System Settings > Displays > Refresh rate > ProMotion gives 120.");
  return it(`This screen refreshes ${Math.round(hz)} times a second.` + (mac ? " A MacBook Pro's own screen can do 120." : ''));
}
