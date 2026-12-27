// flow-pops.test.js: what the meter counts of the pictures of a flow, shown to it on a card in plain Node (test/support/meter-card.js).
// Found in the pass over the full app of 24 to 26 Dec 2026 (Hub #570). The Jets far inside a zoom counted a pop where nothing leaps: their
// ink goes across the window there in half a dozen pictures, and the meter took eight of them together, or twenty-four on a phone, and held
// them against the eight before and after. For the same reason it missed a leap among quick pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFidelityTracker } from '../src/fidelity.js';
import { createFidelityGL } from '../src/fidelity-gl.js';
import { softEnd } from '../src/exposure.js';
import { createSceneSample } from '../src/scene-sample.js';
import { meterCard, smallPicture } from './support/meter-card.js';

const PICTURE_MS = 1000 / 60, smooth = (t) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/** `n` pictures of a flow, the i-th as light(i, u, v) says. */
const film = (n, light) => Array.from({ length: n }, (_, i) => smallPicture((u, v) => light(i, u, v)));
/**
 * A film told to the meter as the page does it (src/scene-sample.js): `together` of its pictures go in one transfer, each looked at or, on a
 * phone, one of a third of the transfers. `told(i)`: what is told of picture i beside that (null: it never came). → [kind, picture] of each pop, or
 * the names of what else was `odd`, and how many looks at the picture's sharpness there were. `late`: so many times the card is asked for a transfer before it is through. `now(i)`: when picture i is told, ms.
 */
function counted(pictures, { together = 8, phone = together > 8, told = () => ({}), odd = false, late = 0, now: clock = (i) => 1000 + i * PICTURE_MS } = {}) {
  let now = 1000, asked = 0; const card = meterCard();
  card.clientWaitSync = () => (asked++ % (late + 1) < late ? card.TIMEOUT_EXPIRED : card.CONDITION_SATISFIED);
  const meter = createFidelityTracker({ nowFn: () => now, spatialStats: true, log: 100 });
  assert.ok(meter.attachGL(card, {}));
  for (let i = 0; i < pictures.length; i++) {
    const own = told(i); now = clock(i);
    if (!own) continue;
    meter.sampleMetrics({ ppt: 1, simPpt: 1, source: 'fluid-h' });
    meter.sampleFrame({ picture: pictures[i] }, 1200, 800, {
      t: now, deferReadback: true, maxBatchFrames: together, lookEach: !phone, skipStats: phone && Math.floor(i / together) % 3 > 0,
      moving: true, speedPx: 4, wayPx: 0, flowPx: 0, shiftUv: [0, 0], zoomRatio: 1, warpZoom: 1, rotRad: 0, aspect: 1.5, discMask: [0, 0, 0], ...own,
    });
    meter.pollReadback(now, {}); meter.pops();
  }
  now += 1000; meter.pollReadback(now, { flush: true }); for (let k = 0; k <= late; k++) meter.pollReadback(now);
  return odd ? [meter.get().anomalies.map((a) => a.kind), meter.get({ episode: true }).imageSamples] : meter.get().events.map((e) => [e.kind, Math.round((e.t - 1000) / PICTURE_MS)]);
}

/** The same film in the rhythm of a computer and in that of a phone: both have to count these. */
const counts = (pictures, pops, what, more = {}) => { for (const together of [8, 24]) assert.deepEqual(counted(pictures, { ...more, together }), pops, `${what}, ${together} together`); };

/** Dark ink, and from picture `from` on light ink that comes over the window from the left, a fifth of it a picture. */
const front = (from) => (i, u) => 0.08 + 0.6 * smooth((0.2 * (i - from) - u) / 0.45 + 0.5);

test('the ink that goes across the window in half a dozen pictures is no pop, eight together or twenty-four', () => {
  // (now it comes as a transfer begins, and now in the middle of one)
  for (const from of [40, 45]) counts(film(90, front(from)), [], `from picture ${from} on`);
  counts(film(90, (i, u) => 0.4 + 0.3 * Math.sin(6 * u - 0.6 * i)), [], 'one after another');
});

test('a picture that leaps is a pop, and it is told of the very picture that leapt', () => {
  for (const at of [41, 60]) {
    // (the ink has stood behind, and is all at once where it belongs)
    counts(film(90, (i, u) => (i < at ? 0.1 : 0.45) + 0.05 * smooth(u + 0.01 * i)), [['visual-jump', at]], `at picture ${at}`);
  }
});

test('a leap among quick pictures is found, and so is one picture that is another one for itself alone', () => {
  // the ink goes on all the time, now quicker and now slower: at its quickest a picture changes by more than the leap
  const gone = (i) => 0.35 * i + 3 * Math.sin(i / 7), flows = (way) => (i, u, v) => 0.4 + 0.25 * Math.sin(5 * u + 3 * v - way(i));
  counts(film(110, flows(gone)), [], 'it flows');
  counts(film(110, flows((i) => gone(i) + (i < 66 ? 0 : 0.6))), [['visual-jump', 66]], 'it leaps');
  counts(film(110, flows((i) => gone(i) - (i === 66 ? 0.6 : 0))), [['visual-jump', 66]], 'it falls back for one picture');
});

test('a picture that comes late shows the way and the time of two or three, and is no pop', () => {
  const late = (i) => i % 11 === 5 || i % 29 === 7 || i % 29 === 8, pace = (i, px) => px * (1 + (late(i - 1) ? 1 + (late(i - 2) ? 1 : 0) : 0));
  const pictures = film(110, (i, u, v) => 0.4 + 0.25 * Math.sin(5 * u + 3 * v - 0.5 * i));
  counts(pictures, [], 'the flow alone goes on', { told: (i) => (late(i) ? null : {}) });
  counts(pictures, [], 'under a hand', { told: (i) => (late(i) ? null : { speedPx: pace(i, 14), wayPx: pace(i, 14), flowPx: pace(i, 14), shuttering: true }) });
});

test('where the page was held up the picture after the late one has the lost time in it, as the page tells, and is no pop; the same step in a picture of the usual time is one', () => {
  // (the late picture shows a step like any other, for the browser had begun it in time. The next one comes 2 ms after it, and the flow goes on by the six pictures that were lost. The zoom of 432 under load, Sat 26 Dec 2026: five and six pops
  // in twelve seconds at rest, each of them such a picture)
  const held = [40, 63], at = [0], times = [1000]; for (let i = 1; i < 90; i++) { at.push(at[i - 1] + (held.includes(i - 1) ? 1.1 : 0.3)); times.push(times[i - 1] + (held.includes(i) ? 7 * PICTURE_MS : held.includes(i - 1) ? 2 : PICTURE_MS)); }
  const pictures = film(90, (i, u, v) => 0.4 + 0.25 * Math.sin(5 * u + 3 * v - at[i])), when = (i) => ({ t: times[i], dtMs: held.includes(i - 1) ? 6 * PICTURE_MS : PICTURE_MS });
  counts(pictures, [], 'the lost time is told', { told: when, now: (i) => times[i] });
  for (const together of [8, 24]) assert.equal(counted(pictures, { together, told: (i) => ({ ...when(i), dtMs: PICTURE_MS }), now: (i) => times[i] }).length, 2, `the same of themselves, ${together} together`);
  // (nor its light, which goes on evenly by a seventieth of white in each picture, up and down again, and by three times that there)
  const gone = [0]; for (let i = 1; i < 90; i++) gone.push(gone[i - 1] + (held.includes(i - 1) ? 3 : 1));
  const breathes = film(90, (i, u, v) => 0.3 + 0.15 * Math.abs(((gone[i] / 10) % 2) - 1) + 0.12 * Math.sin(5 * u + 3 * v)), three = (i) => ({ ...when(i), dtMs: held.includes(i - 1) ? 3 * PICTURE_MS : PICTURE_MS });
  counts(breathes, [], 'the light goes on evenly', { told: three, now: (i) => times[i] });
  // (but a leap in that very picture is one: the page tells it a tenth of a second, and the fluid goes on by a twentieth at the most)
  const leapt = film(90, (i, u, v) => 0.4 + 0.25 * Math.sin(5 * u + 3 * v - 0.3 * gone[i] - (i > 63 ? 1.25 : 0)));
  assert.deepEqual(counted(leapt, { told: when, now: (i) => times[i] }).map(([kind]) => kind), ['visual-jump'], 'a leap with the lost time');
});

/**
 * What the page draws and tells of stripes under a hand that goes ways[i] px in picture i: each picture is the mean of the way that its shutter was open for (src/exposure.js), and where a hand has just
 * stopped, of the last step still, for two pictures more and shorter each time (src/fluid-shutter.js). → { pictures, told }
 *   lit   [wide, apart, light]: bright lines on a black ground in place of the stripes, in values as a screen stores them: smeared to ten times its width a line is a tenth as light, and a third as bright
 */
function rubbed(ways, { stripes = [[0.026, 0.12], [0.052, 0.1], [0.08, 0.08]], lit = null } = {}) {
  const at = [0], shots = ways.map((way, i) => { if (i) at.push(at[i - 1] + way); return { way, open: 0, over: 0 }; }), soft = (x) => (Math.abs(x) > 1e-9 ? Math.sin(x) / x : 1);
  shots.forEach((s, i) => {
    const was = shots[i - 1];
    if (Math.abs(s.way) >= 0.5) { s.over = s.way; s.open = 1 + softEnd(Math.abs(s.way), 2, was && was.way * s.way > 0 ? Math.abs(was.way) : 0, 800); }
    else if (was && Math.abs(was.over) >= 4 && (was.held ?? 0) < 2) { s.held = (was.held ?? 0) + 1; s.over = was.over; s.open = (s.held === 1 ? 0.85 : 0.6 / 0.85) * was.open; }
  });
  // (so much of the first x px the lines have)
  const upTo = (x) => { const n = Math.floor(x / lit[1]); return n * lit[0] + Math.min(lit[0], x - n * lit[1]); };
  const pictures = film(ways.length, (i, u) => {
    const { over, open } = shots[i], end = Math.max(0, open - 1) * over, box = Math.min(1, open) * over;
    if (lit) { const long = Math.max(12, Math.abs(open * over)), x = 1200 * u - at[i] + (open * over) / 2 - long / 2; return (0.01 + (lit[2] * (upTo(x + long) - upTo(x))) / long) ** (1 / 2.2); }
    return stripes.reduce((l, [k, a]) => l + a * soft((k * box) / 2) * soft((k * end) / 2) * Math.sin(k * (1200 * u - at[i] + (open * over) / 2)), 0.42);
  });
  const told = (i) => { const px = Math.abs(ways[i]); return { speedPx: Math.max(4, px), wayPx: px, flowPx: px, shiftUv: [ways[i] / 1200, 0], shuttering: shots[i].open > 0, exposed: shots[i].open }; };
  return { pictures, told };
}

test('a hand that rubs the picture to and fro brakes before it turns, and none of it is a pop: a picture stands in the middle of the way that its shutter was open for', () => {
  const half = [1, 12, 20, 34, 41, 40, 38, 26, 18, 12], still = Array(20).fill(0), ways = [...still, ...[1, -1, 1, -1, 1, -1].flatMap((d) => half.map((px) => d * px)), ...still];
  counts(rubbed(ways).pictures, [], 'to and fro', { told: rubbed(ways).told });
  // (an uneven hand, 40 px a picture more or less, that turns back at once)
  let s = 7; const by = () => { s = (s * 1103515245 + 12345) % 2147483648; return 40 * (1 + 0.35 * (2 * (s / 2147483648) - 1)); }, uneven = [...still, ...Array.from({ length: 60 }, (_, i) => (Math.floor(i / 15) % 2 ? -by() : by())), ...still];
  counts(rubbed(uneven).pictures, [], 'unevenly', { told: rubbed(uneven).told });
  // (a brake by a third within one picture, from 45 px to 30: what was smeared over 90 px is over 60, and has finer lines)
  const brake = rubbed([...still, ...Array(25).fill(45), 30, 2, -6, -12, -20, ...Array(15).fill(-30), ...still], { stripes: [[0.09, 0.24]] });
  counts(brake.pictures, [], 'braked by a third', { told: brake.told });
  // (and one that all but stands at the turn is exposed over its own step of 0.7 px, not over the one before it)
  const creeps = rubbed([...still, ...Array(20).fill(19), 0.7, -9, -14, -17, ...Array(15).fill(-19), ...still], { stripes: [[0.05, 0.36]] });
  counts(creeps.pictures, [], 'all but at rest at the turn', { told: creeps.told });
  // (round a corner, as quick after it as before: what stood smeared across its lines goes along them now, and is sharp)
  const along = rubbed([...still, ...Array(25).fill(28)], { stripes: [[0.12, 0.2]] }), up = film(1, (i, u) => 0.42 + 0.2 * Math.sin(0.12 * (1200 * u - 25 * 28 + 28)))[0], turned = (i) => ({ ...along.told(44), shiftUv: [0, 28 / 800] });
  counts([...along.pictures, ...Array(30).fill(up)], [], 'round a corner', { told: (i) => (i < 45 ? along.told(i) : turned(i)) });
});

test('a finger that stops a quick picture and holds it is no pop: it is exposed over its last step for two pictures more', () => {
  const ways = [...Array(20).fill(0), ...Array(25).fill(32), ...Array(25).fill(0)], { pictures, told } = rubbed(ways), bold = rubbed(ways, { stripes: [[0.045, 0.38]] });
  counts(pictures, [], 'it stops', { told }); counts(bold.pictures, [], 'over bold stripes', { told: bold.told });
  // (and the light that comes with the finger, a seventh of white, is one, on a phone too, which looks at both of the two)
  const lit = pictures.map((p, i) => (i < 45 ? p : p.map((v, k) => (k % 4 ? v : Math.min(255, v + 35)))));
  counts(lit, [['luma-pop', 45]], 'the light comes with it', { told });
  // (at a hundred px a picture the last of the two is smeared wide, though it stands as the sharp one after it does. A turn of Riemann's sphere under the Jets that stops dead was counted so, late on Sat 26 Dec 2026)
  for (const px of [60, 100, 150]) for (const [name, stripes] of [['broad stripes', [[0.02, 0.4]]], ['finer ones', [[0.045, 0.4]]], ['of every breadth', undefined]]) {
    const quick = rubbed([...Array(20).fill(0), ...Array(20).fill(px), ...Array(30).fill(0)], { stripes });
    counts(quick.pictures, [], `${name}, at ${px} px a picture`, { told: quick.told });
  }
  // (and bright lines are darker at once as the smear goes: that is the shutter's, by how far it was open for and not by how far the picture went)
  for (const px of [100, 150]) for (const lit of [[24, 150, 0.5], [24, 150, 1], [40, 300, 1]]) {
    const quick = rubbed([...Array(20).fill(0), ...Array(20).fill(px), ...Array(30).fill(0)], { lit });
    counts(quick.pictures, [], `lines of ${lit} at ${px} px a picture`, { told: quick.told });
    // (and it is as strict as ever as soon as the pictures beside that one are through: five on they go out by a quarter)
    const gone = quick.pictures.map((p, i) => (i < 47 ? p : p.map((v, k) => (k % 4 ? v : (3 * v) >> 2))));
    assert.deepEqual(counted(gone, { told: quick.told }).map(([, i]) => i), [47], `lines of ${lit} that go out by a quarter soon after a stop from ${px} px a picture`);
  }
  // (nor as a stroke over 3333's Jets runs to the rim of the disc, where one picture goes 6,000 px, and stops there: by its own way, which is none, the held picture could tell nothing by the one before it. The light and the ways as recorded)
  const far = [106, 110, 121, 143, 225, 455, 729, 6089], lights = [0.1106, 0.1103, 0.11, 0.1102, 0.1116, 0.1172, 0.1309, 0.1598, 0.1718, 0.1622], from = 30;
  const rim = film(70, (i, u, v) => (i < from ? 0.1106 : lights[i - from] ?? 0.0756) * (1 + 0.5 * Math.sin(5 * u + 3 * v))), over = (i) => {
    const px = i < from ? 106 : far[i - from] ?? 0, held = { [from + far.length]: 1.7, [from + far.length + 1]: 1.2 }[i] ?? 0;
    return { speedPx: held ? 10 : Math.max(4, px), wayPx: px, flowPx: px, shiftUv: [Math.min(0.3, px / 1200), 0], shuttering: px > 0 || held > 0, exposed: held || (px ? 1.8 : 0) };
  };
  counts(rim, [], 'over the rim', { told: over });
});

test('a zoom that goes by steps, with pictures between them that stand, has no pop in it, and one step alone is one', () => {
  // (the picture is another one after each step, as finer lines come into it, and has the same light)
  const stepped = (every, n) => (i, u, v) => 0.4 + 0.3 * Math.sin(2 * Math.PI * (u + v) - 1.4 * Math.min(n, Math.floor(i / every)));
  const told = (every, n) => (i) => (i % every || i / every > n || !i ? {} : { speedPx: 54, wayPx: 54, flowPx: 6, zooming: true });
  for (const every of [3, 5]) counts(film(90, stepped(every, 99)), [], `a step in each ${every}th picture`, { told: told(every, 99) });
  counts(film(90, stepped(45, 1)), [['visual-jump', 45]], 'one step', { told: told(45, 1) });
});

test('the first picture of a hand that sets out, and the one in which a finger stops a slow run, are no pops: its blur comes and goes', () => {
  // stripes that stand sharp, and are soft along the way of a hand that goes 14 px a picture. The pace that a flow is told with runs out by and by.
  const goes = (i) => i > 30 && i <= 60, pictures = film(90, (i, u) => 0.4 + 0.3 * (goes(i) ? 0.45 : 1) * Math.sin(50 * u - 0.58 * Math.max(0, Math.min(i, 60) - 30)));
  const told = (i) => ({ speedPx: goes(i) ? 14 : i > 60 ? Math.max(4, 12 * 0.8 ** (i - 61)) : 4, wayPx: goes(i) ? 14 : 0, flowPx: goes(i) ? 14 : 0, shiftUv: goes(i) ? [0.0116, 0] : [0, 0], shuttering: goes(i) });
  for (const isUhPlane of [false, true]) counts(pictures, [], isUhPlane ? 'the half-plane' : 'a disc', { told: (i) => ({ ...told(i), isUhPlane }) });
  // (nor where the page changes the quality as the hand sets out, for which there is a stricter measure)
  counts(pictures, [], 'with a change of the quality', { told: (i) => ({ ...told(i), ...(i === 31 && { causeHint: 'tier-change', flushReadback: true }) }) });
});

test('the light that comes with the blur of a slow hand is its shutter\'s, and no pop: a picture that stands sharp had none open, whatever pace the flow has at rest; the same light of itself is one, and so is a step of it on the way', () => {
  // (the light and the ways as recorded, of the Jets on Riemann's sphere, Sun 27 Dec 2026: a tenth more in the first picture of a hand that goes 2.6 px)
  const ways = [2.63, 1.79, 1.43, 0.97, 1.5, 1.02, 1.7, 1.15], lights = [0.2849, 0.2824, 0.2778, 0.2765, 0.28, 0.2797, 0.2846, 0.2844], from = 40;
  const slow = (dim = () => 1) => film(100, (i, u, v) => dim(i) * (i < from ? 0.26 : lights[i - from] ?? 0.2844) * (1 + 0.5 * Math.sin(5 * u + 3 * v)));
  const under = (i) => { const px = i < from ? 0 : ways[i - from] ?? 1.4; return { wayPx: px, flowPx: px, shuttering: px > 0, exposed: px > 0 ? 1 : 0 }; };
  counts(slow(), [], 'a slow hand sets out', { told: under });
  assert.deepEqual(counted(slow()), [['luma-pop', from]], 'as much light of itself');
  // (soon after it set out a step went untold, for the false pop was a moment ago)
  for (const at of [from + 4, 70]) assert.deepEqual(counted(slow((i) => (i < at ? 1 : 0.85)), { told: under }).map(([, i]) => i), [at], `a step of the light on the way, in picture ${at}`);
  // (and so is one picture of the way that is drawn sharp, and darker by as much as the blur had brought)
  assert.ok(counted(slow((i) => (i === 70 ? 0.88 : 1)), { told: (i) => ({ ...under(i), ...(i === 70 && { shuttering: false, exposed: 0 }) }) }).some(([, i]) => i === 70), 'one sharp picture among smeared ones');
});

test('ink of the pencil that comes in between two pictures is no pop, and the same light of itself is one', () => {
  const dab = (i, u, v) => 0.3 + (i >= 40 && Math.hypot(1.5 * (u - 0.37), v - 0.37) < 0.085 ? 0.65 : 0);
  counts(film(80, dab), [], 'a dab', { told: (i) => ({ inkLaid: i < 40 ? 3 : 4 }) });
  assert.ok(counted(film(80, dab)).some(([kind, at]) => kind === 'visual-jump' && at === 40), 'of itself');
  // (as of 80 pieces the mean light goes up by a twentieth of white within one picture)
  const wash = (i) => 0.3 + (i >= 40 ? 0.06 : 0);
  counts(film(80, wash), [], 'a wash', { told: (i) => ({ inkLaid: i < 40 ? 0 : 80 }) });
  assert.deepEqual(counted(film(80, wash)).map(([, at]) => at), [40], 'as much light of itself');
  // a picture of the stroke that no ink came into is held against its like, as any other; and one that goes black is a pop though ink comes in
  const leaps = (i, u, v) => dab(i, u, v) + (i >= 50 ? 0.2 : 0), stroke = (i) => ({ inkLaid: i < 40 ? 0 : i < 60 ? Math.floor(i / 4) : 15 });
  assert.deepEqual(counted(film(90, leaps), { told: (i) => stroke(i === 50 ? 49 : i) }).map(([, at]) => at), [50], 'a leap between two pieces of ink');
  assert.deepEqual(counted(film(80, (i, u, v) => (i === 44 ? 0 : 0.3 + 0.2 * Math.sin(9 * u + 5 * v))), { told: (i) => ({ inkLaid: i }) }), [['blank-pop', 44]], 'black');
});

test('ink that comes in while the picture is zoomed is no finer detail that leaps, and two black pictures are no blank screen in a pair of looks of a phone either', () => {
  const fine = (i, u) => 0.3 + (i >= 40 ? 0.22 : 0.04) * Math.sin(150 * u);
  counts(film(80, fine), [], 'fine lines of ink', { told: (i) => ({ inkLaid: i < 40 ? 0 : 1, zooming: true }) });
  assert.deepEqual(counted(film(80, fine), { told: () => ({ zooming: true }) }).map(([, at]) => at), [40], 'the same of themselves');
  // (what lasts for some looks is counted in looks that lie a twelfth of a second apart. The two that a phone takes of a pair lie next to each other, and are for a step of the light
  // alone: by them the Jets at rest on the Pixel 10 were called blurry)
  const gone = film(120, (i, u, v) => (i === 85 || i === 86 ? 0 : 0.3 + 0.2 * Math.sin(9 * u + 5 * v))), stops = (i) => ({ shuttering: i < 86, exposed: i < 86 ? 1 : 0, speedPx: i < 86 ? 14 : 4, wayPx: i < 86 ? 14 : 0 });
  for (const [together, looks] of [[8, 119], [24, 1]]) assert.deepEqual(counted(gone, { together, told: stops, odd: true }), [[], looks], `${together} together`);
});

test('a picture that is shown twice under a quick hand is a pop, though the next one changes as much again', () => {
  // (the hand goes evenly, 26 px a picture; picture 50 is 49 once more)
  const ways = [...Array(12).fill(0), ...Array(70).fill(26), ...Array(12).fill(0)], { pictures, told } = rubbed(ways);
  counts(pictures, [], 'evenly', { told });
  // (in the middle of the way, and as soon as one picture has gone as this one does: then the two after both tell)
  for (const at of [50, 15]) counts(pictures.map((p, i) => (i === at ? pictures[at - 1] : p)), [['visual-jump', at]], `${at} shown twice`, { told });
});

test('a picture that goes further changes by more, and the first ones of a hand that has set out have none before them to be held against', () => {
  // the flow's own change goes with the pace that it is told with: one picture goes 26 px, and the ones beside it 14
  const at = [0], pace = (i) => (i === 50 ? 26 : 14); for (let i = 1; i < 90; i++) at.push(at[i - 1] + 0.0214 * pace(i));
  const flow = film(90, (i, u, v) => 0.4 + 0.25 * Math.sin(5 * u + 3 * v - at[i]));
  counts(flow, [], 'one that goes further', { told: (i) => ({ speedPx: pace(i), wayPx: pace(i) }) });
  counts(flow, [['visual-jump', 50]], 'the same change at an even pace', { told: () => ({ speedPx: 14, wayPx: 14 }) });
  // a hand sets out at 31: its first picture is the least smeared, and changes by the most
  const goes = (i) => i > 30, phase = [0]; for (let i = 1; i < 80; i++) phase.push(phase[i - 1] + (i < 31 ? 0 : i < 33 ? 0.62 : 0.3));
  counts(film(80, (i, u, v) => 0.4 + 0.25 * Math.sin(5 * u + 3 * v - phase[i])), [], 'it sets out', { told: (i) => ({ speedPx: goes(i) ? 26 : 4, wayPx: goes(i) ? 26 : 0, shuttering: goes(i), exposed: goes(i) ? 2 : 0 }) });
});

test('in the quickest Play far in a zoom a picture has little to do with the one before it: few of the figures that cross the window in two pictures are told as pops, and few of the dark places between them', () => {
  // six films of figures on a dark ground, unevenly apart, that go by at `px` a picture, and in each a gap as long as the window. (Found as the last of the pass was read, Sat 26 Dec 2026, Hub #570: 27 pops in these six before each measure
  // was believed the less the further a picture goes)
  const passing = (seed, px) => { let s = seed; const by = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }, at = [], dark = 50 * (px / 1200); for (let x = -1; x < 90 * (px / 1200) + 2; x += 0.45 + 0.9 * by()) at.push([x, 0.2 + 0.6 * by(), 0.3 + 0.4 * by()]); return at.filter(([x]) => x < dark - 0.2 || x > dark + 1.2); };
  const told = (px) => () => ({ speedPx: px, wayPx: px, flowPx: px, shiftUv: [px / 1200, 0], shuttering: true, exposed: 1, isDeep: true }), px = 520; let far = 0, near = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const all = passing(11 * seed, px), pictures = film(90, (i, u, v) => all.reduce((l, [x, y, a]) => { const d = Math.hypot((x - (i * px) / 1200 - u) / 0.28, (y - v) / 0.42); return l + (d < 1 ? a * (1 - d * d) : 0); }, 0.01));
    far += counted(pictures, { told: told(px) }).length; near += counted(pictures, { told: told(14) }).length;
  }
  assert.ok(far <= 10 && near > 25, `${far} pops as the picture goes ${px} px at a time, and ${near} in the same pictures under a hand that goes 14`);
});

test('a computer looks at each picture of a transfer, and so a small step of the light is told of its own; and a phone waits for the pictures of the next transfer', () => {
  // (a thirtieth of white, which is less than two pictures may differ by)
  const { length } = Array(90), step = film(length, (i, u, v) => 0.4 + 0.2 * Math.sin(5 * u + 3 * v) + (i >= 44 ? 0.032 : 0));
  assert.deepEqual(counted(step), [['luma-pop', 44]]);
  // the flow goes on four times as quick from the last picture of a transfer on: the page asks at each picture, and the two after that one come 24 pictures later, when the card is through
  const at = [0]; for (let i = 1; i < 120; i++) at.push(at[i - 1] + (i < 48 ? 0.15 : 0.6));
  assert.deepEqual(counted(film(120, (i, u, v) => 0.4 + 0.25 * Math.sin(5 * u + 3 * v - at[i])), { together: 24, late: 3 }), []);
});

test('a light that comes up over eight pictures that were not looked at is no pop', () => {
  assert.deepEqual(counted(film(80, (i) => 0.3 + 0.12 * smooth((i - 40) / 8)), { told: (i) => ({ skipStats: i >= 40 && i < 48 }) }), []);
});

test('a hand that turns back within one picture, or is much slower at once, is no pop: each picture stands in the middle of its own way', () => {
  for (const [name, way] of [['back', (i) => (i < 45 ? 28 : -28)], ['to and fro', (i) => (Math.floor(i / 15) % 2 ? -28 : 28)], ['let go at two thirds of the pace', (i) => (i < 45 ? 84 : 50)]]) {
    const at = [0]; for (let i = 1; i < 90; i++) at.push(at[i - 1] + way(i));
    const pictures = film(90, (i, u) => 0.4 + 0.2 * Math.sin(50 * (u - (at[i] - way(i) / 2) / 1200)));
    for (const isUhPlane of [false, true]) {
      counts(pictures, [], `${name}, ${isUhPlane ? 'the half-plane' : 'a disc'}`, { told: (i) => ({ speedPx: Math.abs(way(i)), wayPx: Math.abs(way(i)), flowPx: Math.abs(way(i)), shiftUv: [way(i) / 1200, 0], shuttering: true, isUhPlane }) });
    }
  }
});

test('what the page tells of a picture: how far the camera went by itself, how long its shutter was open, the ink that was laid, a deep view; and a computer looks at each one', () => {
  for (const phone of [false, true]) {
    const said = [], fidelity = { hasValidSpatial: () => true, pboKicks: () => 1, hasPendingReadback: () => false, sampleFrame: (tex, w, h, o) => said.push(o) };
    const scene = createSceneSample({ meter: { fidelity, scheduleFidelityReadback() {} }, paintMode: () => false, isMobileFidelityDevice: () => phone, fluidMotion: (fluid) => fluid.motion });
    const picture = (t, more) => scene.frame({
      t, dtMs: PICTURE_MS, dtSec: PICTURE_MS / 1000, disc: { moving: () => true, holding: () => false }, fstate: { didMove: true, fluidRunning: true, fluidShutNow: true }, box: { width: 1200, height: 800 },
      camMotion: { shiftUv: [0, 0], rotRad: 0, discMask: [0, 0, 0], speedPx: 3, flowPx: 3, zoomRatio: 1, warpZoom: 1 }, fm: { wPx: 1200, hPx: 800 }, sceneTex: {}, slidingNow: false, pausedNow: false,
      hadQualityTransition: false, playCtrl: { getPlay: () => null }, lodGov: { velEma: 2 }, print: { kind: 'jets' }, activeDraw: true, isDeep: true, fluid: { inkLaid: () => 7, motion: { flowTaps: { n2: 4, steps: 1.8, coveredSteps: 1.5 } } }, ...more,
    });
    // (and without a shutter the painter's last word of one counts for nothing)
    picture(1000); picture(1016.7, { isDeep: false, fluid: { motion: { shut: { taps: 5 } } } }); picture(1033.4, { fluid: { motion: { flowTaps: { n2: 4, steps: 2 } } }, fstate: { didMove: true, fluidRunning: true } });
    assert.deepEqual(said.map((o) => [o.lookEach, o.wayPx, o.speedPx > o.wayPx, o.exposed, o.inkLaid, o.isDeep]), [[!phone, 3, true, 1.5, 7, true], [!phone, 3, true, 1, 0, false], [!phone, 3, true, 0, 0, true]], phone ? 'a phone' : 'a computer');
    // (at rest a phone reads a picture now and then, and those between are not read. One that changes its quality comes up to a second after the last that was, and is held against none; under a hand it is, against the one before it)
    said.length = 0; const rests = { disc: { moving: () => false, holding: () => false }, fstate: { didMove: false, fluidRunning: true, fluidShutNow: false } };
    picture(1050, rests); picture(1066.7, rests); picture(1083.4, { ...rests, hadQualityTransition: true }); picture(1100, {}); picture(1116.7, { hadQualityTransition: true });
    assert.deepEqual(said.slice(-3).map((o) => Boolean(o.skipCompare)), [phone, false, false], phone ? 'a phone at rest, and under a hand' : 'a computer at rest, and under a hand');
  }
});
