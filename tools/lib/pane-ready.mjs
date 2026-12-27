// pane-ready.mjs — has the pane the picture that a tool is about to time, and is it the picture that the tool says it is?
//
// Since Wed 23 Dec 2026 a painter's programs are made ahead of the picture that needs them, in the card's own time, and the pane
// stands without them meanwhile (src/programs-ahead.js, src/first-draw.js). A tool that turns the page's clock itself is through
// with its frames before they are there: from the night of Fri 25 Dec on the ruler (tools/perf/stepped-cost.mjs) timed a pane with
// no Jets in it, 0.1 ms of the card for 8 to 10, and his morning page called that a gain of 9.6 ms. And nine traces named no print
// in their address, and had timed another than they said for two weeks. So whoever times frames, or counts them, asks here first, and gives no
// number for a pane that has no picture, or another one. (test/pane-ready.test.js has the list of all that turn the page's clock.)
//
// The first two run in the page, and go there as text (`paneReadyScript`): they use nothing from outside themselves. So does cardAtOnce.

/** What the pane's picture still waits for, in words. None: it is there, with all that it is drawn with. */
export function paneLacks() {
  const o = window.orbiflow, s = o?.state?.();
  if (!s) return ['the page itself'];
  return [o.fluid?.().awaited && 'the first picture of its fluid', s.figureWaits && 'the programs of its figure', o.shaders?.().active && 'programs that are being made'].filter(Boolean);
}

/**
 * On, a frame at a time, on a clock that a tool turns, until the pane has its picture. At rest until nothing has been in the making for more
 * than a second: what one press can bring is made one thing after another, each once nothing has been drawn for so long (src/page-copies.js).
 *   frame()       one frame of that clock
 *   breathe(ms)   so much of the machine's own time, by which the card goes, and the browser's other threads
 *   real()        that time
 * → { lacks, frames }: `lacks` says what was still missing when `limitMs` of the machine's time were over; none, and the picture is there.
 */
export async function untilPictured({ frame, breathe, real, limitMs = 30000, still = 75 }) {
  const until = real() + limitMs;
  for (let frames = 0, quiet = 0; ; frames++) {
    const lacks = window.__paneLacks();
    quiet = lacks.length ? 0 : quiet + 1;
    if (quiet > (window.orbiflow?.state().moving ? 4 : still)) return { lacks, frames };
    if (real() > until) return { lacks: lacks.length ? lacks : ['a rest: it goes on making programs'], frames };
    await frame();
    if (lacks.length) await breathe(4);
  }
}

/** Both of them for a page: window.__paneLacks and window.__untilPictured. */
export const paneReadyScript = `window.__paneLacks = ${paneLacks};\nwindow.__untilPictured = ${untilPictured};\n`;

/**
 * A card that answers at once, for a tool that sets pictures side by side and times none of them: it does not say that it makes programs beside the page,
 * so each is there when it is asked for, after as many frames in every pass and on every machine (golden.mjs and stepped-page.mjs have the same in their
 * clocks). Given to a page before its own scripts.
 */
export function cardAtOnce() {
  for (const G of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!G) continue;
    const ext = G.prototype.getExtension;
    G.prototype.getExtension = function (name) { return /parallel_shader_compile/.test(String(name)) ? null : ext.call(this, name); };
  }
}

const sameName = (sig) => String(sig).replace(/i/g, '∞').replace(/x/g, '×').replace(/∗/g, '*').replace(/\.$/, '•');
/**
 * Why a pane is not to be timed as what a tool calls it, or ''. `asked`: { sig, print, chart, tab }, what of these the tool says of it; `is`: { sig, print, chart, main }
 * as orbiflow.state() has them, and `lacks`, what its picture still waits for.
 */
export function pictureFault(asked, is) {
  if (is.lacks?.length) return `no picture to time: the pane still waits for ${is.lacks.join(' and ')}`;
  const off = [['surface', asked.sig && sameName(asked.sig), sameName(is.sig)], ['print', asked.print, is.print], ['chart', asked.chart, is.chart], ['tab', asked.tab, is.main]]
    .filter(([, want, has]) => want && want !== has).map(([what, want, has]) => `the ${what} ${has}, not ${want}`);
  return off.length ? `the page shows ${off.join(' and ')}` : '';
}

/** So much of a pane is painted at the least, where there is a picture in it. (Sun 27 Dec 2026, at the laptop's size: 53 traces 9.5 % and more, half of them over 20; a pane of the Jets with its marks and its disc's edge alone, 4.3 %.) */
export const LEAST_PAINTED = 0.065;
/** How much of a picture ({ rgba }, as lib/png.mjs decodes it) is another colour than most of it: more than 12 of 255 away from the ground in one of the three. */
export function paintedShare({ rgba }) {
  const seen = new Map(), step = 4 * Math.max(1, Math.floor(rgba.length / 4 / 200000));   // (some 200,000 of its points)
  for (let i = 0; i < rgba.length; i += step) { const k = (rgba[i] >> 2) << 12 | (rgba[i + 1] >> 2) << 6 | rgba[i + 2] >> 2; seen.set(k, (seen.get(k) || 0) + 1); }
  const [most] = [...seen].reduce((a, b) => (b[1] > a[1] ? b : a)), ground = [most >> 12, most >> 6 & 63, most & 63].map((v) => 4 * v + 2);
  let n = 0, painted = 0;
  for (let i = 0; i < rgba.length; i += step, n++) if (Math.max(...ground.map((g, c) => Math.abs(rgba[i + c] - g))) > 12) painted++;
  return painted / n;
}
