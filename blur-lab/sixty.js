// One sentence on why a page has fewer than 120 refreshes a second here, and what gives it more. Nothing at 100 or more.
// `best` is the highest rate that this screen has shown before (keep one for each screen.width x screen.height).
export function why({ hz, best = hz, framed = false, screen, ua, touches }) {
  if (hz >= 100) return '';
  const has = (name) => new RegExp(name).test(ua);
  const ios = has('iPad|iPhone') || (has('Macintosh') && touches > 1);
  if (ios && has('CriOS|FxiOS|EdgiOS')) {
    return framed ? 'Inside Spacesheep this page gets 60. Open it on its own for 120.' : 'The browser went back to 60. Press to load the page again at 120.';
  }
  if (hz <= 33) return 'This page is held to 30. Turn off Low Power Mode, or Energy Saver in Chrome.';
  if (ios) return 'Safari gives a page 60. For 120: Settings > Apps > Safari > Advanced > Feature Flags, turn off Prefer Page Rendering Updates near 60fps, then close Safari and open it again.';
  if (has('Android') && has('Chrome/')) return 'Chrome gives a page every second refresh here, and all of them in full screen or under a moving finger. Battery Saver holds the screen itself to 60.';
  if (has('Macintosh') && has('Firefox/')) return 'Firefox goes by the main display, whatever screen its window is on. Use Chrome for 120.';
  if (has('Macintosh') && !has('Chrome/')) return 'Safari gives a page 60. For 120: Safari > Settings > Advanced, tick Show features for web developers, then under Feature Flags untick Prefer Page Rendering Updates near 60fps, quit Safari and open it again.';
  if (best >= 100) return 'This screen gave 120 before. Unless its setting has changed, the pictures take too long here: make the window smaller.';
  // (a MacBook Pro's own panel is 1.54 or 1.55 times as wide as high, whatever its scaling, and an external one 1.6 or more)
  const own = has('Macintosh') && Math.abs(screen.width / screen.height - 1.545) < 0.02;
  if (own) return "The laptop's screen is set to 60 Hz. System Settings > Displays > Refresh rate > ProMotion gives 120.";
  return `This screen refreshes ${Math.round(hz)} times a second.` + (has('Macintosh') ? " Move the window to the laptop's own screen for 120." : '');
}
