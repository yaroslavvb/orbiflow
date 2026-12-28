import { section, ok, open, rest } from '../harness.mjs';
import { inertialHelpers } from '../helpers/inertial-helpers.mjs';

section('inertial scrolling: swipes and flick', async () => {
  const HIS = 'k=3333&p=01a.a23&c=2.63392_0_0&v=1_-1.5590779669_1.0163410078_1.0628051956';
  const W = (await open({ viewport: { width: 1440, height: 900 } }, HIS, true)).page;
  await rest(W); await W.waitForTimeout(600);
  const { play, fling, aside } = await inertialHelpers(W);
  const a = await play(fling(-40, -80));
  ok(a.frames > 60 && a.lost <= 6 && a.all < 3 && a.most < 0.5, 'on the state he sent: the first swipe on the page, strong and let go, runs on straight (it was turned 68 degrees on the way)', `(turned ${a.all.toFixed(2)} degrees on the way, ${a.most.toFixed(3)} in a frame at most, over ${a.frames} frames; ${a.lost} not followed)`);
  await aside();
  const b = await play(fling(0, -90));
  ok(b.frames > 60 && b.lost <= 6 && b.all < 1.5 && b.most < 0.3, 'a mouse drags the picture aside, and a strong swipe that follows runs on straight (it spun: 1500 degrees on the way, 67 in a frame)', `(turned ${b.all.toFixed(2)} degrees on the way, ${b.most.toFixed(3)} in a frame at most, over ${b.frames} frames; ${b.lost} not followed)`);
  const c = await play(fling(0, -90).slice(0, 36).concat(fling(-90, 0)));
  ok(c.frames > 60 && c.lost <= 8 && c.all < 4 && c.most < 1.5, 'a strong swipe, and one across it while it still runs: the picture turns the corner and is not swung round (1230 degrees on the way before)', `(turned ${c.all.toFixed(2)} degrees on the way, ${c.most.toFixed(3)} in a frame at most; ${c.lost} not followed)`);
  await aside();
  // (let go two thirds of the way to the rim: a run goes by the place where the finger let go since Thu 17 Dec 2026, ed3b80fc, and by the rim itself, where this one was let go until then, a px is thirty times as much of the picture as in the middle)
  const n = 9, ms = 1000 / 60, flick = [{ t: ['pointerdown', 0, 0, 0] }];
  for (let i = 1; i <= n; i++) flick.push({ t: ['pointermove', -22 * i, -20 * i, i * ms] });
  flick.push({ t: ['pointerup', -22 * n, -20 * n, (n + 0.5) * ms] });
  const d = await play(flick);
  ok(d.frames > 40 && d.lost <= 6 && d.moved > 4 && d.all < 1.5 && d.most < 0.3, 'a finger on the glass flicks the picture and lets it run: straight too (220 degrees on the way before)', `(turned ${d.all.toFixed(2)} degrees on the way, ${d.most.toFixed(3)} in a frame at most; it went ${d.moved.toFixed(2)}; ${d.lost} not followed)`);
  await W.context().close();
}, 19);
