import { section, errors, ok } from '../harness.mjs';
import { evenPace, pageOn } from '../helpers/even-pace.mjs';

// Seen by the lead in the telemetry of Mon 28 Dec 2026, 15:25 to 15:41, no note of his: he looked at the Jets of 2∗2, stereographic at 1.52, with no hand on them, and the page counted a jump in up to 50 of a thousand pictures. A
// zoomed picture has a window of finer ink over its middle. On a ball it reaches as far as 85 degrees from there, and in that view it has a quarter of the picture whole and an eighth in part. The ball's own ink, which has all
// the rest, was taken to be hidden by it, and went on in every second picture, or in every fifth while the card was late: the middle flowed at sixty pictures a second and all about it stood and leapt, at 30 or 12.
//
// The measure (even-pace.mjs): how much each small square of the picture changes from one frame to the next, and whether that is about the same in the frame after, or the square stands and leaps by turns. The list: every chart of the ball, and one far in, without colours, with
// an offset in time and with a reversal, on a card that is late and one in time, on his laptop, an iPad and two phones, of which one begins at quality level 1; and the windows of the two planes beside them, where the piece has always gone on
// with its window.
//
// Since Wed 30 Dec 2026 the stereographic map opens 1.54 times as large, Peirce's square 1.21 times, and a link tells their zoom by the size of before (src/sphere-chart.js, openingZ). So his view is as good as that map opens now, and the window
// comes farther in. The list has it there: as near beyond the opening as his view was on that day (NEARER), and as he had it, with no window (NONE).
//
// And since Thu 31 Dec 2026 a ball has its window only where that is the finer of its two inks: from twice on the globe and from two and a half to three and a half times on the flat maps in his laptop's window, from three and from three and a half to five on an iPad; on
// Peirce's square, whose own ink has 512 texels to a quarter of a turn on a desk, from 1.35. There it lies over a half of the picture, on the others over all of it. So the views of the list stand where there is one, and some of them where there is none (NONE). On his laptop's card, one of Apple's largest, that
// square has 768 texels since Fri 1 Jan 2027, and its window comes at 3.5 times as on the other maps (dyeFaceRes, src/plan-fluid-sphere.js): so the list has it there near by and with no window, and with its window over a half on an M4 (SMALLER).
const HIS = 'k=2*2&chart=stereo&print=jets&v=0.20426_-0.8230866_0.4417041_0.2927521&z=1.522&marks=0', NEARER = HIS.replace('z=1.522', 'z=2.342'), FINER = HIS.replace('z=1.522', 'z=5'), LATE = 14, IN_TIME = 5, NONE = false, SMALLER = { card: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)' };
const OF = (chart, z, sig, more = '') => `k=${sig}&chart=${chart}&print=jets&v=0.20426_-0.8230866_0.4417041_0.2927521&z=${z}&marks=0${more}`;

async function evenOn(views, what) {
  const err0 = errors.length, bad = [], said = [];
  for (const [name, id, hash, ms, level = 0, finer = true, other = {}] of views) {
    const { ctx, page } = await pageOn(id, hash, { ms, ...other }), r = await evenPace(page, { lead: hash === HIS || hash === NEARER ? 100 : 0 }).finally(() => ctx.close());
    const line = `${name}, ${id}, a card ${ms === LATE ? 'that is late' : 'in time'}, level ${r.level}: ${(100 * r.stands).toFixed(2)} % of what changes stands and leaps, ${r.pops} pops; ${r.moves.toFixed(1)} of 255 a frame over ${(100 * r.part).toFixed(0)} % of the picture`;
    said.push(line);
    // (on the build before 63 % in his view on a late card, with 6 pops in 121 pictures, and 67 on one in time; 42 in Peirce's square, 38 on Mercator's strip, 34 on Lambert's disc, 31 on Lee's triangle, 7 on the hemisphere, 5 on the globe
    //  four times nearer, and 0.7 on the globe at 1.6, where the window leaves but a rim. 58 at the iPad's size, 46 and 39 on the two phones, 51 with an offset. Now 0.05 at the most, and on the two planes 0.02, as it was)
    if (!(r.window === finer && r.part > 0.05 && r.stands < 0.003 && r.pops === 0 && r.level === level && (id !== 'laptop' || r.hot === (ms === LATE)))) bad.push(`${line}${r.window === finer ? '' : `; it has ${r.window ? 'a' : 'no'} window`}${r.level !== level || (id === 'laptop' && r.hot !== (ms === LATE)) ? '; the page takes the card for another' : ''}`);
  }
  ok(bad.length === 0, what, bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}

section('The Jets of a zoomed ball go on in every picture beside its window of finer ink as they do in it, in his view of 2∗2 of Mon 28 Dec 2026 and on every chart', () => evenOn([
  ['his view', 'laptop', HIS, LATE, 0, NONE], ['nearer in his view', 'laptop', NEARER, IN_TIME, 0, NONE], ['his view as near as the window comes', 'laptop', FINER, LATE], ['his view as near as the window comes', 'laptop', FINER, IN_TIME],
  ['Peirce\'s square, an M4', 'laptop', OF('peirce', 2.2, '432'), LATE, 0, true, SMALLER], ['Peirce\'s square, an M4', 'laptop', OF('peirce', 2.2, '432'), IN_TIME, 0, true, SMALLER], ['Peirce\'s square', 'laptop', OF('peirce', 2.2, '432'), IN_TIME, 0, NONE], ['Peirce\'s square', 'laptop', OF('peirce', 5, '432'), LATE],
  ['Mercator\'s strip', 'laptop', OF('mercator', 6, '*532'), IN_TIME], ['Lee\'s triangle', 'laptop', OF('lee', 6, '332'), LATE],
  ['the hemisphere', 'laptop', OF('projdisc', 3.6, '*222'), IN_TIME], ['Lambert\'s disc', 'laptop', OF('lambert', 4.2, '532'), LATE], ['the globe', 'laptop', OF('globe', 2.3, '432'), IN_TIME], ['the globe', 'laptop', OF('globe', 4, '432'), LATE],
], 'with nobody\'s hand on it every part of the picture changes from each frame to the next by about as much as in the frame before, and the page counts no pop'), 60);

section('The Jets go on in every picture beside a window of finer ink: a ball on a tablet and on a phone, with an offset in time and with a reversal, and the two planes', () => evenOn([
  ['nearer in his view', 'ipad-chrome', NEARER, LATE, 0, NONE], ['the globe', 'ipad-chrome', OF('globe', 3.4, '432'), LATE], ['nearer in his view', 'pixel-10', NEARER, IN_TIME, 1], ['nearer in his view', 'pixel-9', NEARER, IN_TIME],
  ['432 with an offset', 'laptop', OF('stereo', 5, '432', '&tc=t4.1.0'), LATE], ['432 with a reversal', 'laptop', OF('stereo', 5, '432', '&tc=t2.r0.0'), LATE],
  ['3333, its disc', 'laptop', 'k=3333&chart=disc&print=jets&z=2&marks=0', LATE], ['2222, the plane', 'laptop', 'k=2222&chart=plane&print=jets&z=2&marks=0', LATE],
], 'every part of the picture changes from each frame to the next by about as much as in the frame before, and the page counts no pop'), 50);

// The same with no window, since Thu 31 Dec 2026: on a phone's card, and on a weak one's, every second step of a ball was put off from level 1 on, at rest too. The Pixel 10 is never above that, so the ink of every ball stood still in one picture of two on his main phone, on all seven
// maps, and went two steps in the next, beside planes that went on in each.
const BARE = (sig, chart, more = '') => `k=${sig}&chart=${chart}&print=jets&marks=0${more}`;
section('On a phone the Jets of a ball go on in every picture in each of its maps, on the Pixel 10 and at the Pixel 9\'s second level, as they do on the plane and on the disc', () => evenOn([
  ['432, the globe', 'pixel-10', BARE('432', 'globe'), IN_TIME, 1, NONE], ['2∗2, stereographic', 'pixel-10', BARE('2*2', 'stereo'), IN_TIME, 1, NONE], ['∗532, Peirce\'s square', 'pixel-10', BARE('*532', 'peirce'), IN_TIME, 1, NONE],
  ['∗532, Mercator\'s strip', 'pixel-10', BARE('*532', 'mercator'), IN_TIME, 1, NONE], ['332, Lee\'s triangle', 'pixel-10', BARE('332', 'lee'), IN_TIME, 1, NONE], ['532, Lambert\'s disc', 'pixel-10', BARE('532', 'lambert'), IN_TIME, 1, NONE],
  ['∗222, the hemisphere', 'pixel-10', BARE('*222', 'projdisc'), IN_TIME, 1, NONE], ['432 with an offset', 'pixel-10', BARE('432', 'globe', '&tc=t4.1.0'), IN_TIME, 1, NONE], ['432, the globe', 'pixel-9', BARE('432', 'globe', '&tier=1'), IN_TIME, 1, NONE],
  ['2222, the plane', 'pixel-10', BARE('2222', 'plane'), IN_TIME, 1, NONE], ['3333, its disc', 'pixel-10', BARE('3333', 'disc'), IN_TIME, 1, NONE],
], 'with nobody\'s hand on it every part of the picture changes from each frame to the next by about as much as in the frame before, and the page counts no pop'), 40);
