// _links-beside.js — imported by a test whose graphics card links beside its line, as a Mac's does: the page saw that on an earlier visit
// (src/card-programs.js), so it makes ahead what no picture needs yet. What it makes on a card that links in its line, as a phone's does, and on one
// that it has never met: test/first-second.test.js and card-programs.test.js. Such a card has so many hands, and each test one of its own: a program that the last one's
// was still at when it ended takes none of them.
import { beforeEach } from 'node:test';
import { theLinks } from '../src/card-programs.js';

const { begin } = theLinks, left = new Set();
theLinks.begin = (gl, prog, ...texts) => { left.add(prog); return begin(gl, prog, ...texts); };
beforeEach(() => { for (const prog of left) theLinks.end(prog); left.clear(); });

const kept = JSON.stringify({ browser: globalThis.navigator?.userAgent || '', met: ['beside'] });
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (key) => (key === 'orbiflow.card' ? kept : null), setItem() {} }, configurable: true, writable: true });
