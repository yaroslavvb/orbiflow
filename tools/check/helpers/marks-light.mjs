import { stepped } from './stepped.mjs';

// ---- The light that the marks of the group add to a picture that moves, beside what they add to it at rest: one hand over one
// picture, twice, with the marks and without, and what lies between the two is theirs. A count of ink cannot ask for them, since the
// print under them has ink of its own: the section of 12 Dec 2026 on the Scrolls in Safari took any, and went on passing for the six
// days that the marks lay out of sight (his note of Wed 23 Dec 2026, 12:51: "the generators disappear while I'm turning").

/** A page read frame by frame (stepped.mjs) on which one hand goes one way twice: an event's own time, which a throw's speed is read from, is the page's too. */
export const steppedForMarks = (hash, device) => stepped(hash, device, [() => { Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: () => window.__step.now() }); }]);

/**
 * `hash`: the view, with no word of the marks. `hand`: 'turn', a throw and its glide; 'wheel', two fingers for 24 frames; 'play'.
 * { rest: the light at rest (a ten-thousandth of white over the picture; below nothing by day, where the marks are dark), low, high:
 *   the least and the most of it in the frames that follow, one in three of them read, as a share of that; moving: in how many frames
 *   the picture moved; apart: in how many the two pictures did not stand alike; pops, vanished: what the page counted of the picture
 *   with the marks; hidden: the frames in which it says that the marks were covered }
 * (Read at every pixel of the screen: two by two brought down to one, a thin line on a dark ground is told with less light than it
 * has, and the same line in a blur is not.)
 * `strip`: on the ring of a frieze, what lies on its strip alone. The marks bring a tint of the ground beyond the strip with them, which
 * has a hundred times the light of the marks themselves: with the marks gone from the picture the whole of it still had 0.99 of theirs.
 */
export const marksLight = (page, hash, hand, { strip = false } = {}) => page.evaluate(async ([hash, hand, strip]) => {
  const f = window.orbiflow, S = window.__step, D = window.__drive, c2 = document.getElementById('c2');
  const onStrip = (w) => {
    const { euclidGeom: G } = f.paintView(), k = devicePixelRatio, edge = Math.exp(1 / G.ringKappa);
    return (i) => { const r = Math.hypot((i % w) + 0.5 - k * G.cx, Math.floor(i / w) + 0.5 - k * G.cy); return r > (k * G.ringMid) / edge && r < k * G.ringMid * edge; };
  };
  const light = () => { const { w, o } = window.__ink.grab(devicePixelRatio), counts = strip ? onStrip(w) : () => true; let sum = 0; for (let i = 0; i < o.length; i += 3) if (counts(i / 3)) sum += 0.2126 * o[i] + 0.7152 * o[i + 1] + 0.0722 * o[i + 2]; return (3e4 * sum) / o.length; };
  const at = () => { const { view, peircePan } = f.model().st; return [...view, ...(peircePan || [])].map((x) => x.toFixed(6)).join(); };
  const wheel = () => { const r = c2.getBoundingClientRect(); c2.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, deltaX: 28, deltaY: 12, deltaMode: 0 })); };
  const frame = { turn: (i) => D.turn(i), wheel: (i) => S.frame(i < 24 ? wheel : null), play: (i) => S.frame(i === 0 || i === 36 ? () => f.goOn(i === 0) : null) }[hand];
  const pass = async (on) => {
    location.hash = `${hash}&marks=${on}`;
    await S.breathe(); await S.frames(70); await S.breathe();
    // (the Clocks fill, and a drawing's wheels turn, by themselves: held at one time, what changes is the hand's and the marks')
    const { print } = f.state();
    if (print === 'clocks') f.clocks(1.5);
    if (print === 'draw') f.draw(0.5);
    await S.frames(30); await S.breathe();
    f.fidelity.reset();
    const out = [{ light: light(), at: at() }];
    for (let i = 0; i < 40; i++) { await frame(i); await S.breathe(4); out.push({ light: i % 3 === 1 ? light() : null, at: at() }); }
    await S.frames(20); await S.breathe();
    return { out, fid: f.fidelity.get() };
  };
  const { out: withThem, fid } = await pass(1), { out: without } = await pass(0);
  const rest = withThem[0].light - without[0].light, share = withThem.flatMap((p, i) => (i && p.light !== null ? [(p.light - without[i].light) / rest] : []));
  return {
    rest: +rest.toFixed(2), low: +Math.min(...share).toFixed(2), high: +Math.max(...share).toFixed(2), moving: withThem.filter((p, i) => i > 0 && p.at !== withThem[i - 1].at).length, apart: withThem.filter((p, i) => p.at !== without[i].at).length,
    pops: fid.events.map((e) => `${e.kind}${e.channel ? ' of ' + e.channel : ''}`), vanished: fid.anomalies.filter((a) => /vanished|blank/.test(a.kind)).length, hidden: fid.ghost.generatorMarks?.hidden || 0,
  };
}, [hash, hand, strip]);

/**
 * Whether the marks stay as the picture moves: about as much light as at rest in every frame that was read, and nothing counted.
 * (The views that ask here have 0.8 of it at the least. Where the shutter takes the marks from a smaller copy, and does not lift them
 * by night, clocks-shutter-gl.js's copyLift, most of them had 0.58 to 0.69 with lines of 1.1 px.)
 */
export const marksStay = (r) => Math.abs(r.rest) > 0.1 && r.moving >= 12 && r.apart === 0 && r.low >= 0.75 && r.high <= 1.4 && r.pops.length === 0 && r.vanished === 0 && r.hidden === 0;
/** What a line of the check says of it. */
export const marksSay = (name, r) => `${name}: ${r.low} to ${r.high} of their light at rest (${r.rest}) in ${r.moving} moving frames${r.apart ? `, THE TWO PICTURES APART in ${r.apart}` : ''}${r.pops.length ? `, pops: ${r.pops.join(', ')}` : ''}${r.vanished ? `, vanished ${r.vanished}` : ''}${r.hidden ? `, hidden ${r.hidden}` : ''}`;
