// page-src.js — the page's own source as one text: src/page.js and the files that its parts were moved to, for a test
// that reads a line of it wherever the line stands. A part's lines stand two spaces in, within its factory, and are
// given back at the margin.
import fs from 'node:fs';

/** The files that hold what was page.js's own (a part that always had a file is read by its name). */
export const PAGE_PARTS = [
  'src/page-about.js', 'src/page-ask.js', 'src/page-boot.js', 'src/page-camera.js', 'src/page-charts.js',
  'src/page-copies.js', 'src/page-cuts.js', 'src/page-figures.js', 'src/page-guests.js', 'src/page-layout.js',
  'src/page-load.js', 'src/page-pick.js', 'src/page-places.js', 'src/page-print.js', 'src/page-theme.js',
  'src/page-time-color.js', 'src/page-url.js', 'src/page-view-card.js', 'src/page-words.js',
];

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

export const pageSrc = () => [read('src/page.js'), ...PAGE_PARTS.map((file) => read(file).replace(/^ {2}/gm, ''))].join('\n');

/** The files of the page's keys, lists and cards, in the order they stood in when they were one (page-ui-input.js). */
export const UI_PARTS = [
  'src/key-note.js', 'src/page-chrome.js', 'src/page-sig-field.js', 'src/page-catalog.js', 'src/page-print-menu.js',
  'src/page-pops.js', 'src/page-pen.js', 'src/page-ui-input.js',
];

export const uiSrc = () => UI_PARTS.map(read).join('\n');
