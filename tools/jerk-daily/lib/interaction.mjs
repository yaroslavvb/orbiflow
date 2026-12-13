// Shared by the daily report and the collector. Keep this module free of Node and device dependencies.
const str = (v) => v == null ? '' : String(v);

export function compareIds(a, b) {
  const na = Number(a), nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

/**
 * The page's acts that are not his hand on it: no act ('' : older builds, or nothing done), the flow left running
 * (`ambient`), Play running (`play`, `play-gen`: the act stays `play` for every episode of a Play, so the press cannot
 * be told from the running), and the page's own lifecycle (`idle-sleep`, `idle-wake`, `tab-return`,
 * `tab-return-reload`, `load`, `view`). Every other act is a hand action: dragging, turning, zooming, painting, the
 * wheel, a slider, and clicks on the page's controls (print menu, catalog, tabs, info, full screen, a dead click),
 * since any of them says he is at the page. An act the page adds later counts as a hand action until listed here.
 * The perf lens (findings/perf-jerk.md §4, scripts/perf/23_m5.py) used the same list for the primary act; this also
 * reads the episode's whole `acts` list: on the export of 6–11 Dec 2026, 143 of the 10,675 episodes of his devices
 * have a hand action only there (a drag during Play, a print switch during the flow).
 */
export const NOT_HAND = new Set(['', 'ambient', 'play', 'play-gen', 'idle-sleep', 'idle-wake', 'tab-return', 'tab-return-reload', 'load', 'view']);

/** How long a hand action keeps a page session attended: under a minute from its episode's end. */
export const ATTENDED_WINDOW_MS = 60 * 1000;

export const isHandAct = (act) => !NOT_HAND.has(str(act).trim());

/** The episode itself holds a hand action (its primary act, or any act in its list). */
export function hasHand(ep) {
  if (isHandAct(ep?.act)) return true;
  return Array.isArray(ep?.acts) && ep.acts.some((a) => isHandAct(a));
}

/**
 * The page was in front of him when it flushed, as far as the flush can tell: its window focused; or focus unknown
 * (builds before Mon 8 Dec sent no `ui`: 54 % of the export's rows); or framed in spacesheep (the page reports
 * unfocused whenever the focus is in the frame's parent, the spacesheep page around it); or flushed because the page
 * was being hidden (the focus it reports is the switch away; its frames were drawn while it was on screen, and the
 * skips of its last second are set apart as `hiding` anyway). What is left out is a page that kept drawing, visible
 * and unfocused, while another window or app had the focus. It is NOT mostly a second window of the page: by drawing
 * time (drawingMs), of the M5's episodes left out within 5 minutes of a hand action none of Thu 10 Dec's 35 (86,895
 * frames) drew beside another page session, 6 of Wed 9 Dec's 27 did and 5 of Fri 11 Dec's 14 (to 12:10); the page sat
 * on a display while he worked in another app, and whether he watched it then cannot be told. Measured on the export
 * of 6–11 Dec 2026, among episodes within 5 minutes of a hand action: left out, the M5's 83 episodes (171,273 frames at
 * 1.07 skips per 1000), 2 on the Pixel 10, none on the iPad or the Pixel 9; kept by the last rule (unfocused because
 * being hidden), the Pixel 10's 70 episodes (18,690 frames at 25.2, its usual rate: watched until he switched apps),
 * the M5's 53 (1.3) and the iPad's 10 (2.0). The rule drops hand episodes too (the M5's 9 of Thu 10 Dec, 6,685 frames)
 * and it moves the M5's score: 13.1 on Thu 10 Dec, 12.3 if every hand episode counted, 7.3 with no focus test. It is
 * DESIGN-v2 §8's rule; whether an unfocused page he had just touched counts is his call (review of Fri 11 Dec 2026).
 */
export function watched(ep) {
  if (ep?.sleep || ep?.reason === 'idle-sleep') return false;
  if (ep?.focused !== false) return true;
  if (ep?.framed) return true;
  return !!ep?.hidden || ep?.reason === 'hidden' || ep?.reason === 'pagehide';
}

/** The key that groups a page session's episodes: `sess`, else the raw session id, else the device. */
export function sessionKey(ep) {
  return str(ep?.sess) || str(ep?.sessionId ?? ep?.session) || `dev:${str(ep?.devId) || str(ep?.devKey) || str(ep?.dev)}`;
}

/**
 * Sets `ep.attended` (and `ep.hand`, the episode's own hand action) on every episode and returns the same array.
 * Attended: a hand action in the episode, or in an episode of the same page session that ended less than
 * ATTENDED_WINDOW_MS before this one ended; and the page watched() when it flushed. Order does not matter (episodes
 * are walked by ts). Pass the minute before a day as well when annotating a day, then keep the day's: a session's
 * hand action at 02:59:40 makes its 03:00:20 episode attended.
 *
 * Why the score counts attended episodes only (export of 6–11 Dec 2026, counted skips per 1000 frames, attended by
 * the former 5-minute window against the rest):
 *  - The M5 on Thu 10 Dec: attended 13.10 (1,177 skips in 89,854 frames), unattended 1.25 (142 in 113,317), both
 *    together 6.49. Of the unattended, 86,895 frames (at 1.37) were drawn within 5 minutes of a hand action but
 *    unfocused: the page drawing on a display while another app had the focus (none of it beside another window of the
 *    page; see watched()), so whether he watched cannot be told. Its hand episodes alone ran at 10.65
 *    (830 in 77,952) and its unfocused ones at 1.14 (142 in 124,635). Over the five days 63 % of the M5's counted
 *    skips (19,621 of 31,070) came from episodes nobody attended, most of them on Tue 8 Dec (19,373: ∞∞f left flowing
 *    at zoom 27 while he worked in another window).
 *  - The Pixel 9 was left playing for hours: 93 % of its frames (1,149,393 of 1,238,345) were unattended, at 4.78,
 *    while attended it ran at 14.01. All frames together read 5.44, which ranked it the best device.
 *  - The iPad: attended 12.55 against 13.59 all together; it is rarely unfocused, so the rule changes little there.
 * The window: 3 minutes instead of 5 lowers attended frames by 2–25 % per device (Pixel 10 2 %, M5 7 %, iPad 13 %,
 * Pixel 9 25 %) and moves the rates by 0.3 to 3.4 per 1000 (the coverage lens used 180 s). A long Play he watched
 * without touching counts as unattended: the page cannot tell watching from leaving (findings/coverage.md §6).
 */
export function annotateAttended(slimEpisodes, config = null, { windowMs = ATTENDED_WINDOW_MS } = {}) {
  const list = Array.isArray(slimEpisodes) ? slimEpisodes : [];
  const order = [];
  for (let i = 0; i < list.length; i++) if (list[i] && typeof list[i] === 'object') order.push(i);
  const tsOf = (e) => (Number.isFinite(Number(e.ts)) ? Number(e.ts) : -Infinity);
  order.sort((a, b) => (tsOf(list[a]) - tsOf(list[b])) || compareIds(list[a].id, list[b].id));
  const lastHand = new Map();
  for (const i of order) {
    const ep = list[i];
    const key = JSON.stringify([ep.devId || ep.devKey || ep.dev || '', ep.app || 'cut', sessionKey(ep)]);
    const ts = tsOf(ep);
    const hand = hasHand(ep);
    ep.hand = hand;
    if (hand && Number.isFinite(ts)) lastHand.set(key, ts);
    const lh = lastHand.get(key);
    const recent = hand || (lh !== undefined && Number.isFinite(ts) && ts - lh < windowMs);
    ep.attended = Boolean(recent && watched(ep));
  }
  return list;
}


// Sharpness is an episode grade. Missing grades and zero-frame flushes provide no evidence.
export const newQuality = () => ({ gradedEpisodes: 0, softEpisodes: 0, blurryEpisodes: 0 });
export function addGrade(quality, grade) {
  if (grade === 'blurry') quality.blurryEpisodes++;
  else if (grade === 'soft') quality.softEpisodes++;
  else if (grade !== 'sharp') return;
  quality.gradedEpisodes++;
}
