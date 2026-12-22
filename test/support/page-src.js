// page-src.js — the page's own source as one text: src/page.js and the files that its parts were moved to, for a test
// that reads a line of it wherever the line stands, and whoever holds what it calls. A part's lines stand two spaces in,
// within its factory, and are given back at the margin; and what is another part's is given back by its own name:
// `parts.charts.setChart('band')` as `setChart('band')`, and of a part that is a thing in itself `parts.disc.draw(o)` as
// `disc.draw(o)`.
import fs from 'node:fs';

/** The files that hold what was page.js's own (a part that always had a file is read by its name). */
export const PAGE_PARTS = [
  'src/page-about.js', 'src/page-ask.js', 'src/page-boot.js', 'src/page-camera.js', 'src/page-charts.js',
  'src/page-copies.js', 'src/page-cuts.js', 'src/page-disc.js', 'src/page-dom.js', 'src/page-figures.js',
  'src/page-fluid.js', 'src/page-guests.js', 'src/page-layout.js', 'src/page-load.js', 'src/page-meters.js',
  'src/page-pick.js', 'src/page-places.js', 'src/page-play.js', 'src/page-popups.js', 'src/page-print.js',
  'src/page-stage.js', 'src/page-surface-views.js', 'src/page-theme.js', 'src/page-time-color.js', 'src/page-url.js',
  'src/page-view-card.js', 'src/page-words.js',
  // (what was page-fidelity.js's own: its pins are read with the page's)
  'src/frame-travel.js', 'src/gpu-report.js', 'src/page-governor.js', 'src/page-report.js', 'src/page-sleep.js',
  'src/page-telemetry.js', 'src/pattern-ghost.js', 'src/pattern-quality.js', 'src/paused-stars.js',
  'src/raf-gate.js', 'src/scene-meters.js', 'src/scene-sample.js', 'src/surface-ghost.js', 'src/surface-guest.js',
  'src/surface-quality.js', 'src/waves-probe.js',
];

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

const byOwnName = (text) => text.replace(/\bparts\.(disc|fluid|stage|pane|play|surfaceViews)\b/g, '$1').replace(/\bparts\.(?:\w+\??\.)?(?=\w)/g, '');

export const pageSrc = () => byOwnName([read('src/page.js'), ...PAGE_PARTS.map((file) => read(file).replace(/^ {2}/gm, ''))].join('\n'));

/** The files of the page's keys, lists and cards, in the order they stood in when they were one (page-ui-input.js). */
export const UI_PARTS = [
  'src/key-note.js', 'src/page-chrome.js', 'src/sig-cost.js', 'src/sig-pad-ui.js', 'src/page-sig-field.js',
  'src/page-catalog.js', 'src/famous-warm.js', 'src/print-menu-place.js', 'src/page-print-menu.js',
  'src/print-settings.js', 'src/tc-key.js', 'src/print-apply.js', 'src/page-pops.js', 'src/page-pen.js',
  'src/page-ui-input.js', 'src/page-bar-keys.js', 'src/page-keyboard.js',
];

export const uiSrc = () => UI_PARTS.map(read).join('\n');

/** The files that hold what was page-loop.js's own. */
export const LOOP_PARTS = [
  'src/page-answers.js', 'src/page-bare-fluid.js', 'src/page-collars.js', 'src/page-draw2.js',
  'src/page-draw2-plane.js', 'src/page-draw2-sphere.js', 'src/page-draw3.js', 'src/page-edge-band.js',
  'src/page-fluid-step.js', 'src/page-lod.js', 'src/page-motion.js', 'src/page-play-exposure.js', 'src/page-shot.js',
  'src/page-tiler.js',
];

export const loopSrc = () => ['src/page-loop.js', ...LOOP_PARTS].map(read).join('\n');

/** The files of Time + Color's card, in the order they stood in when they were one (tc-ui.js). */
export const TC_PARTS = [
  'src/tc-marks.js', 'src/tc-open.js', 'src/tc-look.js', 'src/tc-panel.js', 'src/tc-edit.js', 'src/tc-hover.js',
  'src/tc-stand.js', 'src/tc-ui.js',
];

export const tcSrc = () => TC_PARTS.map(read).join('\n');
