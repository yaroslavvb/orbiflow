#!/usr/bin/env node
// eval-fleet.mjs — Standardized fleet evaluator for Orbiflow.
//
// Runs all 28 State-of-Jerk baseline scenarios + telemetry/sharpness/pop scenarios against
// a built bundle (--html) or live URL (--url), on Chrome (Playwright, --headed or headless Metal)
// or Mac Safari (--safari via /usr/bin/safaridriver + caffeinate).
//
// Automatically captures Chrome CDP traces (`--cdp-trace-dir <dir>`) for any Chrome scenario with
// skips > 0 or pops > 0 and extracts exact event slices around every skip timestamp.
//
// Usage:
//   node tools/perf/eval-fleet.mjs [--html docs/index.html | --url URL]
//     [--suite all|baseline|telemetry|sharpness] [--fail-on-error]
//     [--headed] [--safari] [--device-label "M5 Max Chrome"] [--compact]
//     [--vp 1280x960] [--filter <regex>] [--cdp-trace-dir /tmp/traces] [--out report.json]

import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../lib/playwright.mjs';
import { DEFAULT_TELEMETRY_API, buildAttendedHotspotTraces, fetchAttendedHotspots } from './traces.mjs';
import { scrubText } from './privacy.mjs';
import { extractBuildInfo } from './soj-schema.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const DEFAULT_HTML = path.join(REPO_ROOT, 'docs/index.html');
const SAFARI_BIN = '/usr/bin/safaridriver';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const round3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0);

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1));
  return sorted[idx];
}

function summarize(arr) {
  const clean = arr.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!clean.length) return { n: 0, p50: 0, p95: 0, max: 0 };
  const mid = clean.length & 1 ? clean[(clean.length - 1) >> 1] : 0.5 * (clean[(clean.length >> 1) - 1] + clean[clean.length >> 1]);
  return { n: clean.length, p50: round2(mid), p95: round2(pct(clean, 0.95)), max: round2(clean[clean.length - 1]) };
}

export const FLEET_SCENARIOS = [
  // ---- A. 28 State-of-Jerk Baseline Scenarios (exact match to 0d5a795e desktop suite) ----
  { id: 'jets-3333-play', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Play', hash: 'k=3333&print=jets', act: { kind: 'play', ms: 2500 } },
  { id: 'jets-3333-drag', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Drag / Swipe', hash: 'k=3333&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'jets-3333-rot', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Rotate + Coast', hash: 'k=3333&print=jets', act: { kind: 'rot', ms: 1400 } },
  { id: 'jets-3333-pinch', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Pinch Zoom', hash: 'k=3333&print=jets', act: { kind: 'pinch', ms: 1400, fromZ: 1, toZ: 2.6 } },
  { id: 'jets-3333-wheel', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Wheel Zoom', hash: 'k=3333&print=jets', act: { kind: 'wheel-pan', bursts: 3, dy: -900, ctrl: true } },
  { id: 'jets-3333-paint', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Disc · Brush Paint', hash: 'k=3333&print=jets', act: { kind: 'paint', ms: 1300 } },
  { id: 'jets-3333-uhp-drag', suite: 'baseline', part: 'Pattern · Jets', label: '3333 UHP · Drag', hash: 'k=3333&chart=uhp&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2', uhp: true } },
  { id: 'jets-3333-klein-drag', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Klein · Drag', hash: 'k=3333&chart=klein&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'jets-23i-rot', suite: 'baseline', part: 'Pattern · Jets', label: '23∞ Modular Cusp · Rotate', hash: 'k=23i&print=jets', act: { kind: 'rot', ms: 1400 } },
  { id: 'jets-3s3-pinch', suite: 'baseline', part: 'Pattern · Jets', label: '3*3 Plane · Pinch / Swipe', hash: 'k=3*3&print=jets', act: { kind: 'pinch', ms: 1400, fromZ: 1, toZ: 2.5 } },
  { id: 'jets-3dot-zoom', suite: 'baseline', part: 'Pattern · Jets', label: '3• Rosette · Pinch Zoom', hash: 'k=3.&print=jets', act: { kind: 'pinch', ms: 1400, fromZ: 1, toZ: 2.8 } },
  { id: 'jets-s432-drag', suite: 'baseline', part: 'Pattern · Jets', label: '*432 Globe · Drag / Flicks', hash: 'k=*432&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'jets-2s2-play', suite: 'baseline', part: 'Pattern · Jets', label: '2*2 Globe · Play', hash: 'k=2*2&print=jets', act: { kind: 'play', ms: 2500 } },
  { id: 'jets-3333-slider', suite: 'baseline', part: 'Pattern · Jets', label: '3333 Jets · Length Slider', hash: 'k=3333&p=01a.a23&c=1.0_0_1&print=jets&dec=1', act: { kind: 'slider', sel: '#cards input[id^="len"]', lo: 0.7, hi: 2.2, steps: 90 } },

  { id: 'voronoi-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Voronoi · Drag / Swipe', hash: 'k=3333&print=chain', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'voronoi-3333-pinch', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Voronoi · Pinch Zoom', hash: 'k=3333&print=chain', act: { kind: 'pinch', ms: 1200, fromZ: 1, toZ: 2.4 } },
  { id: 'voronoi-3333-uhp', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Voronoi · UHP Drag', hash: 'k=3333&chart=uhp&print=chain', act: { kind: 'drag', flings: 2, target: '#stage2', uhp: true } },
  { id: 'voronoi-oo-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: 'oo Genus-2 · Voronoi Drag', hash: 'k=oo&print=chain', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'kagome-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Kagome · Drag / Pan', hash: 'k=3333&print=kagome', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'kagome-3333-rot', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Kagome · Rotate + Coast', hash: 'k=3333&print=kagome', act: { kind: 'rot', ms: 1300 } },
  { id: 'kagome-3333-klein', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Kagome · Klein Drag', hash: 'k=3333&chart=klein&print=kagome', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'weave-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Weave · Drag / Swipe', hash: 'k=3333&print=weave', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'pebbles-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Pebbles · Drag / Pan', hash: 'k=3333&print=pebbles', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'commas-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Commas · Drag / Swipe', hash: 'k=3333&print=commas', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'ripples-3333-drag', suite: 'baseline', part: 'Pattern · Classic Prints', label: '3333 Ripples · Drag / Pan', hash: 'k=3333&print=ripples', act: { kind: 'drag', flings: 2, target: '#stage2' } },

  { id: 'surface-3333-drag', suite: 'baseline', part: '3D Surface', label: '3333 3D Surface · Drag / Turn', hash: 'k=3333&tab=surface', act: { kind: 'drag', flings: 2, target: '#stage3' } },
  { id: 'surface-3333-slider', suite: 'baseline', part: '3D Surface', label: '3333 Cut + Length Slider', hash: 'k=3333&p=01a.a23&c=1.0_0_1&tab=surface&dec=1', act: { kind: 'slider', sel: '#cards input[id^="len"]', lo: 0.7, hi: 2.2, steps: 60 } },
  { id: 'zip-3333-turn', suite: 'baseline', part: 'Zip-it-up', label: '3333 Zip-it-up · Step + Turn', hash: 'k=3333&tab=surface', act: { kind: 'zip', steps: 4 } },

  // ---- B. 14 Telemetry Hotspots, Sharpness & Pop Cases ----
  { id: 'tel-s532-wheel-burst', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '*532 Globe · Trackpad Wheel Bursts (#773–#777)', hash: 'k=*532&print=jets', vp: '1884x1408', act: { kind: 'wheel-burst', totalMs: 4200 } },
  { id: 'tel-3333-flick-catch', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '3333 Disc · Flick-Catch & Wheel (#768/#577)', hash: 'k=3333&p=01a.a23&c=2.63392_0_0&print=jets', act: { kind: 'flick-catch', cycles: 8 } },
  { id: 'tel-25i-klein-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '25∞ Klein · Drag + Paint (#433)', hash: 'k=25i&chart=klein&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-2s32-klein-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '2*32 Klein · Drag (#378)', hash: 'k=2*32&chart=klein&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-22i-ring-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '22∞ Ring · Drag + Play', hash: 'k=22i&print=jets', act: { kind: 'drag-and-play' } },
  { id: 'tel-442-riemann-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '442 Riemann · Drag (#697–#698)', hash: 'k=442&chart=riemann&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-3333-uhp-cold', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '3333 UHP · Cold Load + Drag (#568/#789)', hash: 'k=3333&chart=uhp&print=jets', cold: true, act: { kind: 'drag', flings: 2, target: '#stage2', uhp: true } },
  { id: 'tel-2s2-pebbles-drag', suite: 'telemetry', part: 'Pattern · Classic (Telemetry)', label: '2*2 Globe · Pebbles Drag', hash: 'k=2*2&print=pebbles', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'len-3333-short', suite: 'telemetry', part: 'Sliders (Worst Hotspot)', label: '3333 Chain · Fast Length Slider (#1 in 0d5a795e)', hash: 'k=3333&p=01a.a23&c=1.0_0_1&print=chain&dec=1', act: { kind: 'slider', sel: '#cards input[id^="len"]', lo: 0.65, hi: 1.85, steps: 140 } },
  { id: 'zoom-3333-1x-16x', suite: 'sharpness', part: 'Sharpness & Zoom', label: '3333 Disc · Zoom 1x -> 4x -> 16x', hash: 'k=3333&print=jets', act: { kind: 'zoom-ramp', stops: [1, 2, 4, 8, 12, 16] } },
  { id: 'zoom-s532-4x-drag', suite: 'sharpness', telemetry: true, part: 'Sharpness & Zoom', label: '*532 Globe · 4x Zoom + Drag', hash: 'k=*532&chart=globe&print=jets', act: { kind: 'zoom-drag', z: 4 } },
  { id: 'zoom-22x-pop', suite: 'sharpness', part: 'Sharpness & Zoom', label: '22× Plane · Zoom 1x -> 6x Pops', hash: 'k=22x&print=jets', act: { kind: 'zoom-ramp', stops: [1, 1.8, 2.8, 4.2, 6] } },
  { id: 'sharp-2s32-uhp', suite: 'sharpness', part: 'Sharpness & Zoom', label: '2*32 UHP · Upper-Viewport Sharpness + Pan', hash: 'k=2*32&chart=uhp&print=jets', act: { kind: 'slow-pan' } },
  { id: 'voronoi-442-4s2-switch', suite: 'sharpness', part: 'Pattern · Classic Prints', label: '442 -> 4*2 Voronoi Switch + Drag', hash: 'k=442&print=chain', act: { kind: 'switch-drag', next: '4*2' } },

  // ---- C. Live Telemetry Hotspots (Wheel Bursts, iPad/Mobile/Desktop Top Skips) ----
  // Edition 5 of The State of Jerk. A vertical wheel cannot exercise a horizontal frieze.
  { id: 'tel-2si-jets-left', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '2*∞ Strip · Scroll left', hash: 'k=2*i&print=jets', act: { kind: 'wheel-pan', dx: -12 } },
  { id: 'tel-23i-clocks-drag', suite: 'telemetry', part: 'Pattern · Clocks (Telemetry)', label: '23∞ Disc · Drag across the rim', hash: 'k=23i&print=clocks', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-3333-clocks-drag', suite: 'telemetry', part: 'Pattern · Clocks (Telemetry)', label: '3333 Disc · Swipe', hash: 'k=3333&print=clocks', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-24i-chain-wheel-step', suite: 'telemetry', part: 'Wheel & Pop Hotspots (Telemetry)', label: '24∞ Disc · Chain Stepped Mouse-Wheel', hash: 'k=24i&print=chain', act: { kind: 'wheel-stepped', steps: 14 } },
  { id: 'tel-24i-chain-wheel-burst', suite: 'telemetry', part: 'Wheel & Pop Hotspots (Telemetry)', label: '24∞ Disc · Chain Trackpad Wheel Bursts', hash: 'k=24i&print=chain', act: { kind: 'wheel-burst', totalMs: 3200 } },
  { id: 'tel-of-chain-wheel', suite: 'telemetry', part: 'Wheel & Pop Hotspots (Telemetry)', label: 'of Disc · Chain Stepped Wheel + Bursts', hash: 'k=of&print=chain', act: { kind: 'wheel-stepped-burst', totalMs: 3200 } },
  { id: 'tel-24i-pebbles-wheel', suite: 'telemetry', part: 'Wheel & Pop Hotspots (Telemetry)', label: '24∞ Disc · Pebbles Stepped Wheel + Bursts', hash: 'k=24i&print=pebbles', act: { kind: 'wheel-stepped-burst', totalMs: 3200 } },
  { id: 'tel-24i-jets-uhp', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '24∞ UHP · Jets Sharpness + Wheel/Drag', hash: 'k=24i&chart=uhp&print=jets', act: { kind: 'wheel-and-drag', uhp: true } },
  { id: 'tel-iif-jets-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '∞∞f Disc · Jets Drag (#1 7d skip hotspot)', hash: 'k=iif&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-s238-jets-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '*238 Disc · Jets Drag (#2 7d skip hotspot)', hash: 'k=*238&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-3333-chain-play', suite: 'telemetry', part: 'Pattern · Classic (Telemetry)', label: '3333 Disc · Chain Play (iPad hotspot)', hash: 'k=3333&print=chain', act: { kind: 'play', ms: 2500 } },
  { id: 'tel-s532-chain-play', suite: 'telemetry', part: 'Pattern · Classic (Telemetry)', label: '*532 Globe · Chain Play (iPad hotspot)', hash: 'k=*532&chart=globe&print=chain', act: { kind: 'play', ms: 2500 } },
  { id: 'tel-s432-pebbles-play', suite: 'telemetry', part: 'Pattern · Classic (Telemetry)', label: '*432 Globe · Pebbles Play (iPad hotspot)', hash: 'k=*432&chart=globe&print=pebbles', act: { kind: 'play', ms: 2500 } },
  { id: 'tel-s225-jets-drag', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '*225 Globe · Jets Drag (iPad hotspot)', hash: 'k=*225&chart=globe&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-24i-jets-klein', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '24∞ Klein · Jets Drag (iPad GPU hotspot)', hash: 'k=24i&chart=klein&print=jets', act: { kind: 'drag', flings: 2, target: '#stage2' } },
  { id: 'tel-2s2-jets-globe', suite: 'telemetry', part: 'Pattern · Jets (Telemetry)', label: '2*2 Globe · Jets Play', hash: 'k=2*2&chart=globe&print=jets', act: { kind: 'play', ms: 2500 } },

  // ---- D. Lab Parity & Overnight 4x Play Ghosting / Zoomed / Long Sweep (QUEUE #7 / 16:12) ----
  { id: 'lab-3333-jets-zoom', suite: 'overnight', telemetry: true, part: 'Lab Parity · Zoom & Viscosity', label: '3333 Disc · Jets Play (z=2.28)', hash: 'k=3333&print=jets&z=2.28', act: { kind: 'play', ms: 2500 } },
  { id: 'lab-4s2-jets-zoom', suite: 'overnight', telemetry: true, part: 'Lab Parity · Zoom & Viscosity', label: '4*2 Disc · Jets Play (z=2.28)', hash: 'k=4*2&print=jets&z=2.28', act: { kind: 'play', ms: 2500 } },
  { id: 'lab-3333-jets-deep-zoom', suite: 'overnight', telemetry: true, part: 'Lab Parity · Zoom & Viscosity', label: '3333 Disc · Jets Deep Zoom (z=27.7) Fling to Rest', hash: 'k=3333&print=jets&z=27.7', act: { kind: 'drag', flings: 2, restMs: 1400, target: '#stage2' } },
  { id: 'lab-2s2-clocks-zoom', suite: 'overnight', telemetry: true, part: 'Lab Parity · Zoom & Viscosity', label: '2*2 Globe · Clocks Play (z=2.28)', hash: 'k=2*2&chart=globe&print=clocks&z=2.28', act: { kind: 'play', ms: 2500 } },
  { id: 'lab-s532-waves-8x', suite: 'overnight', telemetry: true, part: 'Lab Parity · High-Speed Play', label: '*532 Globe · Waves 8x Play', hash: 'k=*532&chart=globe&print=waves&rate=8', act: { kind: 'play', ms: 2500, speed: 8 } },
  { id: 'lab-s532-waves-16x', suite: 'overnight', telemetry: true, part: 'Lab Parity · High-Speed Play', label: '*532 Globe · Waves 16x Play', hash: 'k=*532&chart=globe&print=waves&rate=16', act: { kind: 'play', ms: 2500, speed: 16 } },
  { id: 'lab-3333-fluid-visc-fling', suite: 'overnight', telemetry: true, part: 'Lab Parity · Zoom & Viscosity', label: '3333 Disc · Fluid Viscosity Drag to Rest', hash: 'k=3333&print=fluid&visc=0.45', act: { kind: 'drag', flings: 2, restMs: 1400, target: '#stage2' } },
  { id: 'ghost-s432-pebbles-4x', suite: 'overnight', telemetry: true, part: 'Overnight · 4x Play Ghosting', label: '*432 Globe · Pebbles 4x Play Ghosting', hash: 'k=*432&chart=globe&print=pebbles&rate=4', act: { kind: 'play', ms: 2500, speed: 4 } },
  { id: 'ghost-532-waves-4x', suite: 'overnight', telemetry: true, part: 'Overnight · 4x Play Ghosting', label: '532 Globe · Waves 4x Play Ghosting', hash: 'k=532&chart=globe&print=waves&rate=4', act: { kind: 'play', ms: 2500, speed: 4 } },
  { id: 'ghost-3333-clocks-4x', suite: 'overnight', telemetry: true, part: 'Overnight · 4x Play Ghosting', label: '3333 Disc · Clocks 4x Play Ghosting', hash: 'k=3333&print=clocks&rate=4', act: { kind: 'play', ms: 2500, speed: 4 } },
  { id: 'ghost-24i-uhp-chain-4x', suite: 'overnight', telemetry: true, part: 'Overnight · 4x Play Ghosting', label: '24∞ UHP · Chain 4x Play Ghosting', hash: 'k=24i&chart=uhp&print=chain&rate=4', act: { kind: 'play', ms: 2500, speed: 4 } },
  { id: 'ghost-s225-peirce-chain-4x', suite: 'overnight', telemetry: true, part: 'Overnight · 4x Play Ghosting', label: '*225 Peirce · Chain 4x Play Ghosting', hash: 'k=*225&chart=peirce&print=chain&rate=4', act: { kind: 'play', ms: 2500, speed: 4 } },
  { id: 'long-3333-jets-play-30s', suite: 'overnight', telemetry: true, long: true, part: 'Lab Parity · Long Sustained Play', label: '3333 Disc · Jets 30s Sustained Play', hash: 'k=3333&print=jets', act: { kind: 'play', ms: 30000 } },
  { id: 'long-s432-pebbles-play-30s', suite: 'overnight', telemetry: true, long: true, part: 'Lab Parity · Long Sustained Play', label: '*432 Globe · Pebbles 30s Sustained Play', hash: 'k=*432&chart=globe&print=pebbles', act: { kind: 'play', ms: 30000 } },
  { id: 'long-3333-fluid-60s-2win', suite: 'overnight', telemetry: true, long: true, twoWindows: true, part: 'Lab Parity · Long Flowing + Two Windows', label: '3333 Disc · Fluid 60s Flowing (Two Windows)', hash: 'k=3333&print=fluid&visc=0.45', twoWindowsHash: 'k=*532&chart=globe&print=waves&rate=4', act: { kind: 'play', ms: 60000 } },
];

function startServer(htmlPath) {
  const abs = path.resolve(htmlPath);
  const dir = path.dirname(abs);
  const baseName = path.basename(abs);
  const htmlBuf = fs.readFileSync(abs);
  const coi = {
    'Cache-Control': 'no-store',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/__blank.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...coi });
      res.end('<!doctype html><meta charset="utf-8"><title>blank</title><body></body>');
      return;
    }
    if (p === '/' || p === `/${baseName}` || p === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...coi });
      res.end(htmlBuf);
      return;
    }
    const target = path.resolve(dir, p.replace(/^\/+/, ''));
    if (target.startsWith(dir) && fs.existsSync(target) && fs.statSync(target).isFile()) {
      const mime = p.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime, ...coi });
      fs.createReadStream(target).pipe(res);
      return;
    }
    res.writeHead(404).end('Not found');
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ server: srv, baseUrl: `http://127.0.0.1:${srv.address().port}` }));
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.once('error', reject);
  });
}

// ---- Minimal W3C WebDriver Client for Mac Safari ----
class SafariSession {
  constructor() { this.proc = null; this.port = 0; this.sid = null; }
  get base() { return `http://127.0.0.1:${this.port}`; }
  async req(method, p, body) {
    const r = await fetch(`${this.base}${p}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || (j && j.value && j.value.error)) {
      throw new Error(`WebDriver ${method} ${p}: ${JSON.stringify(j && j.value ? j.value : j)}`);
    }
    return j.value;
  }
  async start(w, h) {
    this.port = await getFreePort();
    this.proc = spawn(SAFARI_BIN, ['-p', String(this.port)], { stdio: ['ignore', 'ignore', 'pipe'] });
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      try {
        const s = await fetch(`${this.base}/status`);
        if (s.ok && (await s.json()).value?.ready) break;
      } catch {}
      await sleep(100);
    }
    try { execFileSync('osascript', ['-e', 'tell application "Safari" to activate']); } catch {}
    const s = await this.req('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } });
    this.sid = s.sessionId;
    await this.req('POST', `/session/${this.sid}/timeouts`, { script: 60000, pageLoad: 60000 });
    await this.req('POST', `/session/${this.sid}/window/rect`, { x: 20, y: 40, width: w, height: h });
  }
  async goto(url) { return this.req('POST', `/session/${this.sid}/url`, { url }); }
  async evalSync(fnStr, ...args) {
    return this.req('POST', `/session/${this.sid}/execute/sync`, { script: `return (${fnStr}).apply(null, arguments);`, args });
  }
  async evalAsync(fnStr, ...args) {
    return this.req('POST', `/session/${this.sid}/execute/async`, {
      script: `const __done = arguments[arguments.length - 1]; Promise.resolve((${fnStr}).apply(null, Array.prototype.slice.call(arguments, 0, -1))).then(__done, e => __done({ __err: String(e) }));`,
      args,
    });
  }
  async actions(list) { return this.req('POST', `/session/${this.sid}/actions`, { actions: list }); }
  async close() {
    if (this.sid) try { await this.req('DELETE', `/session/${this.sid}`); } catch {}
    if (this.proc) try { this.proc.kill('SIGTERM'); } catch {}
  }
}

const IN_PAGE_INSTALL = `function () {
  if (window.__evalObs) return;
  const obs = { longTasks: [], errors: [], gls: [], bootColdStartHitches: 0, rAFGaps: [], prevRaf: 0 };
  const pushErr = (msg) => {
    const clean = String(msg || 'error').replace(/\\s+/g, ' ').trim().slice(0, 260);
    if (clean && !obs.errors.includes(clean)) obs.errors.push(clean);
  };
  obs.pushErr = pushErr;
  window.addEventListener('error', (e) => pushErr((e && e.message) || 'error'));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    pushErr((r && r.message) || r || 'rejection');
  });
  const origErr = console.error ? console.error.bind(console) : null;
  if (origErr) {
    console.error = function (...args) {
      try {
        const msg = args.map((a) => (typeof a === 'string' ? a : (a && a.message) ? a.message : String(a))).join(' ');
        if (msg) pushErr('console.error: ' + msg);
      } catch {}
      return origErr(...args);
    };
  }
  const origWarn = console.warn ? console.warn.bind(console) : null;
  if (origWarn) {
    console.warn = function (...args) {
      try {
        const msg = args.map((a) => (typeof a === 'string' ? a : (a && a.message) ? a.message : String(a))).join(' ');
        if (msg && /link failed|compile.*error|shader.*error|webgl.*error|INVALID_/i.test(msg)) {
          pushErr('console.warn: ' + msg);
        }
      } catch {}
      return origWarn(...args);
    };
  }
  const origGetCtx = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const ctx = origGetCtx.call(this, kind, ...args);
    if (ctx && /webgl/i.test(String(kind)) && !obs.gls.includes(ctx)) obs.gls.push(ctx);
    return ctx;
  };
  for (const Ctor of [typeof WebGL2RenderingContext !== 'undefined' ? WebGL2RenderingContext : null, typeof WebGLRenderingContext !== 'undefined' ? WebGLRenderingContext : null]) {
    if (!Ctor || !Ctor.prototype) continue;
    const origGetSP = Ctor.prototype.getShaderParameter;
    if (typeof origGetSP === 'function') {
      Ctor.prototype.getShaderParameter = function (shader, pname) {
        const val = origGetSP.call(this, shader, pname);
        if (pname === this.COMPILE_STATUS && val === false) {
          let info = '';
          try { info = this.getShaderInfoLog(shader) || ''; } catch {}
          pushErr('WebGL shader compile failed: ' + (info || 'COMPILE_STATUS=false'));
        }
        return val;
      };
    }
    const origGetPP = Ctor.prototype.getProgramParameter;
    if (typeof origGetPP === 'function') {
      Ctor.prototype.getProgramParameter = function (prog, pname) {
        const val = origGetPP.call(this, prog, pname);
        if (pname === this.LINK_STATUS && val === false) {
          let info = '';
          try { info = this.getProgramInfoLog(prog) || ''; } catch {}
          pushErr('WebGL program link failed: ' + (info || 'LINK_STATUS=false'));
        }
        return val;
      };
    }
  }
  try {
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) obs.longTasks.push({ start: Math.round(e.startTime), dur: Math.round(e.duration * 10) / 10, name: e.name });
    });
    po.observe({ entryTypes: ['longtask'] });
  } catch {}
  window.__evalObs = obs;
}`;

async function measureBlankRafLagChrome(page, blankUrl) {
  await page.goto(blankUrl, { waitUntil: 'load' });
  const lags = await page.evaluate(() => new Promise((res) => {
    const arr = [], ts = [];
    let n = 0;
    function tick(t) {
      ts.push(t);
      const lag = performance.now() - t;
      if (n > 2) arr.push(Math.max(0, lag));
      if (++n >= 65) {
        const dts = [];
        for (let i = 4; i < ts.length; i++) dts.push(ts[i] - ts[i - 1]);
        res({ arr, dts });
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }));
  return {
    lag: summarize(lags.arr),
    hz: lags.dts.length ? round2(1000 / summarize(lags.dts).p50) : 60,
  };
}

async function waitForAppReady(evalFn, cold) {
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    const ready = await evalFn(() => !!(window.orbiflow && window.orbiflow.state && window.orbiflow.sync && window.orbiflow.fidelity && window.orbiflow.perf));
    if (ready) break;
    await sleep(60);
  }
  await evalFn((isCold) => {
    if (window.orbiflow.skipLog && typeof window.orbiflow.skipLog.setPaused === 'function') {
      window.orbiflow.skipLog.setPaused(true);
    }
    if (isCold && window.__evalObs) {
      const fid0 = window.orbiflow.fidelity.get();
      const anoms = (fid0 && Array.isArray(fid0.anomalies)) ? fid0.anomalies : [];
      window.__evalObs.bootColdStartHitches = anoms.filter((a) => a && a.kind === 'cold-start-hitch').length;
    }
    window.orbiflow.sync.reset();
    window.orbiflow.fidelity.reset();
    window.orbiflow.perf.reset();
    if (window.orbiflow.skipLog && typeof window.orbiflow.skipLog.flush === 'function') {
      try { window.orbiflow.skipLog.flush('manual'); } catch {}
    }
  }, !!cold);
  await sleep(cold ? 60 : 700);
  await evalFn((isCold) => {
    if (isCold && window.__evalObs) {
      const fid1 = window.orbiflow.fidelity.get();
      const anoms = (fid1 && Array.isArray(fid1.anomalies)) ? fid1.anomalies : [];
      window.__evalObs.bootColdStartHitches += anoms.filter((a) => a && a.kind === 'cold-start-hitch').length;
    }
    window.orbiflow.sync.reset();
    window.orbiflow.fidelity.reset();
    window.orbiflow.perf.reset();
    if (window.orbiflow.skipLog && typeof window.orbiflow.skipLog.flush === 'function') {
      try { window.orbiflow.skipLog.flush('manual'); } catch {}
    }
    if (window.__evalObs) { window.__evalObs.longTasks.length = 0; }
  }, !!cold);
}

async function performChromeAction(page, cdp, sc) {
  const a = sc.act;
  const stageBox = async (sel) => {
    const r = await page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.left, y: b.top, w: b.width, h: b.height };
    }, sel);
    if (!r || r.w < 20) throw new Error(`Missing box for ${sel}`);
    return r;
  };
  const swipe = async (b, fx, fy, tx, ty, steps = 16, stepMs = 14) => {
    const x0 = b.x + b.w * fx, y0 = b.y + b.h * fy;
    const x1 = b.x + b.w * tx, y1 = b.y + b.h * ty;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x0), y: Math.round(y0) });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(x0), y: Math.round(y0), button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x0 + (x1 - x0) * u), y: Math.round(y0 + (y1 - y0) * u), button: 'left', buttons: 1 });
      await sleep(stepMs);
    }
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(x1), y: Math.round(y1), button: 'left', clickCount: 1 });
  };

  if (a.kind === 'play') {
    await page.evaluate((sp) => window.orbiflow.goOn(true, Infinity, sp || 0), a.speed || 0);
    await sleep(a.ms || 2500);
    await page.evaluate(() => window.orbiflow.goOn(false));
    await sleep(80);
  } else if (a.kind === 'drag') {
    const b = await stageBox(a.target || '#stage2');
    const y0 = a.uhp ? 0.42 : 0.56, y1 = a.uhp ? 0.34 : 0.36;
    const restMs = a.restMs || 1050;
    await swipe(b, 0.34, y0, 0.68, y1, 16, 12);
    await sleep(restMs);
    if ((a.flings || 2) > 1) {
      await swipe(b, 0.66, y1, 0.32, y0, 16, 12);
      await sleep(restMs);
    }
  } else if (a.kind === 'rot') {
    const b = await stageBox('#stage2');
    const cx = b.x + b.w * 0.5, cy = b.y + b.h * 0.5, r = Math.min(b.w, b.h) * 0.28;
    const steps = 32;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(cx + r), y: Math.round(cy), button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) {
      const ang = (i / steps) * 1.6;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(cx + r * Math.cos(ang)), y: Math.round(cy + r * Math.sin(ang)), button: 'left', buttons: 1 });
      await sleep(14);
    }
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(cx + r * Math.cos(1.6)), y: Math.round(cy + r * Math.sin(1.6)), button: 'left', clickCount: 1 });
    await sleep(a.ms ? Math.max(400, a.ms - steps * 14) : 900);
  } else if (a.kind === 'pinch') {
    const b = await stageBox('#stage2');
    const mx = Math.round(b.x + b.w * 0.5), my = Math.round(b.y + b.h * 0.5);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my });
    const steps = 36;
    for (let i = 1; i <= steps; i++) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: 0, deltaY: -45, modifiers: 2 });
      await sleep(22);
    }
    await sleep(450);
  } else if (a.kind === 'wheel-pan' || a.kind === 'wheel-burst' || a.kind === 'wheel-stepped' || a.kind === 'wheel-stepped-burst') {
    const b = await stageBox('#stage2');
    const mx = Math.round(b.x + b.w * 0.55), my = Math.round(b.y + b.h * 0.45);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my });
    if (a.kind === 'wheel-stepped' || a.kind === 'wheel-stepped-burst') {
      const steps = a.steps || 12;
      const half = Math.max(4, Math.floor(steps / 2));
      for (let k = 0; k < half; k++) {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: 0, deltaY: -120, modifiers: 0 });
        await sleep(70);
      }
      for (let k = 0; k < half; k++) {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: 0, deltaY: 120, modifiers: 0 });
        await sleep(70);
      }
      await sleep(180);
    }
    if (a.kind === 'wheel-burst' || a.kind === 'wheel-stepped-burst') {
      // Simulate real M5 MacBook Pro trackpad stream matching #773–#777
      const total = a.totalMs || (a.kind === 'wheel-stepped-burst' ? 2800 : 4200);
      const tStart = Date.now();
      let step = 0;
      while (Date.now() - tStart < total) {
        const phase = (Date.now() - tStart) % 1000;
        if (phase < 420) {
          const dy = ((step++ & 1) ? -140 : -220);
          const dx = (step % 3 === 0 ? -90 : 50);
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: dx, deltaY: dy, modifiers: 0 });
        }
        await sleep(16);
      }
      await sleep(300);
    } else if (a.kind === 'wheel-pan') {
      for (let burst = 0; burst < (a.bursts || 3); burst++) {
        for (let k = 0; k < 15; k++) {
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: a.dx ?? 0, deltaY: a.dx != null ? 0 : -60, modifiers: a.ctrl ? 2 : 0 });
          await sleep(16);
        }
        await sleep(280);
      }
    }
  } else if (a.kind === 'wheel-and-drag') {
    const b = await stageBox('#stage2');
    const mx = Math.round(b.x + b.w * 0.52), my = Math.round(b.y + b.h * 0.38);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my });
    for (let k = 0; k < 6; k++) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: 0, deltaY: -120, modifiers: 0 });
      await sleep(65);
    }
    const y0 = a.uhp ? 0.42 : 0.56, y1 = a.uhp ? 0.34 : 0.36;
    await swipe(b, 0.36, y0, 0.64, y1, 18, 14);
    await sleep(650);
    for (let k = 0; k < 4; k++) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mx, y: my, deltaX: 0, deltaY: 120, modifiers: 0 });
      await sleep(65);
    }
    await sleep(350);
  } else if (a.kind === 'paint') {
    await page.evaluate(() => window.orbiflow.setFluidMode('draw'));
    await sleep(80);
    const b = await stageBox('#stage2');
    await swipe(b, 0.35, 0.55, 0.65, 0.42, 24, 16);
    await sleep(200);
    await swipe(b, 0.62, 0.38, 0.36, 0.60, 24, 16);
    await sleep(250);
  } else if (a.kind === 'slider') {
    await page.evaluate(async (cfg) => {
      const el = document.querySelector(cfg.sel);
      if (!el) throw new Error('Slider missing: ' + cfg.sel);
      const lo = Math.max(Number(el.min), cfg.lo), hi = Math.min(Number(el.max), cfg.hi);
      const mid = 0.5 * (lo + hi), amp = 0.5 * (hi - lo);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      for (let i = 1; i <= cfg.steps; i++) {
        const v = mid + amp * Math.sin((i / cfg.steps) * Math.PI * 3);
        setter.call(el, String(v));
        el.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 16.67));
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, a);
    await sleep(150);
  } else if (a.kind === 'zip') {
    await page.evaluate(() => { const b = document.getElementById('zip-open'); if (b) b.click(); });
    await sleep(300);
    for (let i = 0; i < (a.steps || 4); i++) {
      await page.evaluate(() => window.orbiflow.zip && window.orbiflow.zip.go(1));
      await sleep(550);
    }
    const b = await stageBox('#stage3');
    await swipe(b, 0.35, 0.55, 0.65, 0.42, 16, 14);
    await sleep(450);
  } else if (a.kind === 'flick-catch') {
    const b = await stageBox('#stage2');
    for (let c = 0; c < (a.cycles || 8); c++) {
      await swipe(b, 0.35, 0.55, 0.62, 0.42, 8, 12);
      await sleep(110);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Math.round(b.x + b.w * 0.5), y: Math.round(b.y + b.h * 0.5), deltaX: -80, deltaY: -240, modifiers: 0 });
      await sleep(120);
    }
    await sleep(250);
  } else if (a.kind === 'drag-and-play') {
    const b = await stageBox('#stage2');
    await swipe(b, 0.36, 0.52, 0.68, 0.48, 18, 14);
    await sleep(600);
    await page.evaluate(() => window.orbiflow.goOn(true));
    await sleep(1200);
    await page.evaluate(() => window.orbiflow.goOn(false));
    await sleep(80);
  } else if (a.kind === 'zoom-ramp') {
    let cur = a.stops[0] || 1;
    for (const z of a.stops) {
      await page.evaluate(async ({ fromZ, targetZ }) => {
        for (let i = 1; i <= 12; i++) {
          window.orbiflow.setZoom(fromZ + ((targetZ - fromZ) * i) / 12, i < 12);
          await new Promise((r) => requestAnimationFrame(r));
        }
      }, { fromZ: cur, targetZ: z });
      cur = z;
      await sleep(350);
    }
    await sleep(400);
  } else if (a.kind === 'zoom-drag') {
    await page.evaluate((z) => window.orbiflow.setZoom(z), a.z);
    await sleep(650);
    const b = await stageBox('#stage2');
    await swipe(b, 0.36, 0.54, 0.64, 0.42, 22, 16);
    await sleep(500);
  } else if (a.kind === 'slow-pan') {
    await sleep(350);
    const b = await stageBox('#stage2');
    await swipe(b, 0.40, 0.30, 0.60, 0.25, 45, 22);
    await sleep(350);
  } else if (a.kind === 'switch-drag') {
    const b = await stageBox('#stage2');
    await swipe(b, 0.34, 0.54, 0.64, 0.38, 16, 12);
    await page.evaluate((next) => {
      const el = document.getElementById('custom-in');
      if (!el) return;
      el.value = next;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, a.next);
    await sleep(450);
    await swipe(b, 0.64, 0.40, 0.34, 0.58, 16, 12);
    await sleep(450);
  }
}

async function performSafariAction(safari, sc) {
  const a = sc.act;
  const stageBox = async (sel) => safari.evalSync((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.left, y: b.top, w: b.width, h: b.height };
  }, sel);

  const w3cDrag = async (b, fx, fy, tx, ty, steps = 14) => {
    const x0 = Math.round(b.x + b.w * fx), y0 = Math.round(b.y + b.h * fy);
    const x1 = Math.round(b.x + b.w * tx), y1 = Math.round(b.y + b.h * ty);
    const acts = [
      { type: 'pointerMove', duration: 0, x: x0, y: y0, origin: 'viewport' },
      { type: 'pointerDown', button: 0 },
    ];
    for (let i = 1; i <= steps; i++) {
      acts.push({ type: 'pointerMove', duration: 14, x: Math.round(x0 + (x1 - x0) * (i / steps)), y: Math.round(y0 + (y1 - y0) * (i / steps)), origin: 'viewport' });
    }
    acts.push({ type: 'pointerUp', button: 0 });
    await safari.actions([{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: acts }]);
  };

  if (a.kind === 'play') {
    await safari.evalSync((sp) => window.orbiflow.goOn(true, Infinity, sp || 0), a.speed || 0);
    await sleep(a.ms || 2500);
    await safari.evalSync(() => window.orbiflow.goOn(false));
    await sleep(80);
  } else if (a.kind === 'drag') {
    const b = await stageBox(a.target || '#stage2');
    const y0 = a.uhp ? 0.42 : 0.56, y1 = a.uhp ? 0.34 : 0.36;
    const restMs = a.restMs || 950;
    await w3cDrag(b, 0.34, y0, 0.68, y1, 16);
    await sleep(restMs);
    if ((a.flings || 2) > 1) {
      await w3cDrag(b, 0.66, y1, 0.32, y0, 16);
      await sleep(restMs);
    }
  } else if (a.kind === 'rot') {
    const b = await stageBox('#stage2');
    const cx = b.x + b.w * 0.5, cy = b.y + b.h * 0.5, r = Math.min(b.w, b.h) * 0.28;
    const acts = [
      { type: 'pointerMove', duration: 0, x: Math.round(cx + r), y: Math.round(cy), origin: 'viewport' },
      { type: 'pointerDown', button: 0 },
    ];
    for (let i = 1; i <= 28; i++) {
      const ang = (i / 28) * 1.6;
      acts.push({ type: 'pointerMove', duration: 14, x: Math.round(cx + r * Math.cos(ang)), y: Math.round(cy + r * Math.sin(ang)), origin: 'viewport' });
    }
    acts.push({ type: 'pointerUp', button: 0 });
    await safari.actions([{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: acts }]);
    await sleep(750);
  } else if (a.kind === 'pinch' || a.kind === 'zoom-ramp') {
    const stops = a.stops || [a.fromZ, (a.fromZ + a.toZ) * 0.5, a.toZ];
    await safari.evalAsync(async (zs) => {
      for (const tz of zs) {
        const cz = window.orbiflow.state().zoom || 1;
        for (let i = 1; i <= 12; i++) {
          window.orbiflow.setZoom(cz + ((tz - cz) * i) / 12);
          await new Promise((r) => setTimeout(r, 18));
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    }, stops);
    await sleep(300);
  } else if (a.kind === 'wheel-pan' || a.kind === 'wheel-burst' || a.kind === 'wheel-stepped' || a.kind === 'wheel-stepped-burst') {
    const b = await stageBox('#stage2');
    const mx = Math.round(b.x + b.w * 0.55), my = Math.round(b.y + b.h * 0.45);
    if (a.kind === 'wheel-stepped' || a.kind === 'wheel-stepped-burst') {
      const half = Math.max(4, Math.floor((a.steps || 12) / 2));
      for (let k = 0; k < half; k++) {
        await safari.actions([{ type: 'wheel', id: 'wheel', actions: [{ type: 'scroll', x: mx, y: my, deltaX: 0, deltaY: -120, duration: 0, origin: 'viewport' }] }]);
        await sleep(75);
      }
      for (let k = 0; k < half; k++) {
        await safari.actions([{ type: 'wheel', id: 'wheel', actions: [{ type: 'scroll', x: mx, y: my, deltaX: 0, deltaY: 120, duration: 0, origin: 'viewport' }] }]);
        await sleep(75);
      }
      await sleep(180);
    }
    if (a.kind === 'wheel-pan' || a.kind === 'wheel-burst' || a.kind === 'wheel-stepped-burst') {
      const ms = a.totalMs || 1800;
      const t0 = Date.now();
      let step = 0;
      while (Date.now() - t0 < ms) {
        const dy = a.dx != null ? 0 : (step++ & 1) ? -120 : -180;
        const dx = a.dx ?? ((a.kind === 'wheel-burst' || a.kind === 'wheel-stepped-burst') && step % 3 === 0 ? -70 : 0);
        await safari.actions([{ type: 'wheel', id: 'wheel', actions: [{ type: 'scroll', x: mx, y: my, deltaX: dx, deltaY: dy, duration: 16, origin: 'viewport' }] }]);
        await sleep(35);
      }
      await sleep(300);
    }
  } else if (a.kind === 'wheel-and-drag') {
    const b = await stageBox('#stage2');
    const mx = Math.round(b.x + b.w * 0.52), my = Math.round(b.y + b.h * 0.38);
    for (let k = 0; k < 5; k++) {
      await safari.actions([{ type: 'wheel', id: 'wheel', actions: [{ type: 'scroll', x: mx, y: my, deltaX: 0, deltaY: -120, duration: 0, origin: 'viewport' }] }]);
      await sleep(70);
    }
    const y0 = a.uhp ? 0.42 : 0.56, y1 = a.uhp ? 0.34 : 0.36;
    await w3cDrag(b, 0.36, y0, 0.64, y1, 16);
    await sleep(600);
  } else if (a.kind === 'paint') {
    await safari.evalSync(() => window.orbiflow.setFluidMode('draw'));
    const b = await stageBox('#stage2');
    await w3cDrag(b, 0.35, 0.55, 0.65, 0.42, 20);
    await sleep(250);
  } else if (a.kind === 'slider') {
    await safari.evalAsync(async (cfg) => {
      const el = document.querySelector(cfg.sel);
      if (!el) return;
      const lo = Math.max(Number(el.min), cfg.lo), hi = Math.min(Number(el.max), cfg.hi);
      const mid = 0.5 * (lo + hi), amp = 0.5 * (hi - lo);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      for (let i = 1; i <= cfg.steps; i++) {
        const v = mid + amp * Math.sin((i / cfg.steps) * Math.PI * 3);
        setter.call(el, String(v));
        el.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 17));
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, a);
    await sleep(150);
  } else if (a.kind === 'zip') {
    await safari.evalSync(() => { const b = document.getElementById('zip-open'); if (b) b.click(); });
    await sleep(250);
    for (let i = 0; i < (a.steps || 4); i++) {
      await safari.evalSync(() => window.orbiflow.zip && window.orbiflow.zip.go(1));
      await sleep(500);
    }
    const b = await stageBox('#stage3');
    await w3cDrag(b, 0.35, 0.55, 0.65, 0.42, 16);
    await sleep(400);
  } else if (a.kind === 'flick-catch') {
    const b = await stageBox('#stage2');
    for (let c = 0; c < 6; c++) {
      await w3cDrag(b, 0.35, 0.55, 0.62, 0.42, 8);
      await sleep(140);
    }
  } else if (a.kind === 'drag-and-play') {
    const b = await stageBox('#stage2');
    await w3cDrag(b, 0.36, 0.52, 0.68, 0.48, 16);
    await sleep(500);
    await safari.evalSync(() => window.orbiflow.goOn(true));
    await sleep(1100);
    await safari.evalSync(() => window.orbiflow.goOn(false));
    await sleep(80);
  } else if (a.kind === 'zoom-drag') {
    await safari.evalSync((z) => window.orbiflow.setZoom(z), a.z);
    await sleep(600);
    const b = await stageBox('#stage2');
    await w3cDrag(b, 0.36, 0.54, 0.64, 0.42, 18);
    await sleep(400);
  } else if (a.kind === 'slow-pan') {
    const b = await stageBox('#stage2');
    await w3cDrag(b, 0.40, 0.30, 0.60, 0.25, 35);
    await sleep(300);
  } else if (a.kind === 'switch-drag') {
    const b = await stageBox('#stage2');
    await w3cDrag(b, 0.34, 0.54, 0.64, 0.38, 14);
    await safari.evalSync((next) => {
      const el = document.getElementById('custom-in');
      if (!el) return;
      el.value = next;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, a.next);
    await sleep(450);
    await w3cDrag(b, 0.64, 0.40, 0.34, 0.58, 14);
    await sleep(400);
  }
}

async function collectState(evalFn) {
  return evalFn(() => {
    const fn = window.orbiflow;
    const sync = fn.sync.get();
    const fid = fn.fidelity.get();
    const fl = fn.fluid();
    const st = fn.state();
    const tier = fn.perf.tier ? fn.perf.tier() : {};
    const perfSum = fn.perf.summary(180);
    const ep = fn.skipLog && typeof fn.skipLog.flush === 'function'
      ? (() => { try { return fn.skipLog.flush('manual'); } catch { return null; } })()
      : null;
    const discGm = fn.disc && typeof fn.disc.getGpuMetrics === 'function'
      ? (() => { try { return fn.disc.getGpuMetrics(); } catch { return null; } })()
      : null;
    const stagesRaw = (perfSum && perfSum.stages) || {};
    const topStages = Object.entries(stagesRaw)
      .map(([name, v]) => ({ name, meanMs: +(v.mean || 0).toFixed(2), p95Ms: +(v.p95 || 0).toFixed(2), maxMs: +(v.max || 0).toFixed(2) }))
      .sort((a, b) => b.maxMs - a.maxMs)
      .slice(0, 6);
    const counts = (perfSum && perfSum.counts) || {};
    const causes = {};
    for (const ev of (sync.events || [])) {
      for (const k of (ev.kinds || ['late'])) causes[k] = (causes[k] || 0) + 1;
    }
    const popsByKind = {};
    for (const ev of (fid.events || [])) {
      const k = (ev && ev.kind) || 'unknown';
      popsByKind[k] = (popsByKind[k] || 0) + 1;
    }
    const rawAnomalies = Array.isArray(fid.anomalies) ? fid.anomalies : [];
    const anomaliesByKind = {};
    for (const a of rawAnomalies) {
      const k = (a && a.kind) || 'unknown';
      anomaliesByKind[k] = (anomaliesByKind[k] || 0) + 1;
    }
    const bootCold = (window.__evalObs && window.__evalObs.bootColdStartHitches) || 0;
    const coldStartHitches = (anomaliesByKind['cold-start-hitch'] || 0) + bootCold;
    if (bootCold > 0) anomaliesByKind['cold-start-hitch'] = coldStartHitches;
    const ghost = fid.ghost || {};
    const glErrors = [];
    const gls = (window.__evalObs && window.__evalObs.gls) || [];
    for (let i = 0; i < gls.length; i++) {
      const gl = gls[i];
      try {
        if (gl && !gl.isContextLost()) {
          const err = gl.getError();
          if (err && err !== gl.NO_ERROR) glErrors.push(`WebGL gl.getError(ctx=${i})=0x${err.toString(16)}`);
        }
      } catch {}
    }
    const rawErrors = ((window.__evalObs && window.__evalObs.errors) || []).concat(glErrors);
    const errors = [];
    for (const e of rawErrors) {
      if (e && !errors.includes(e)) errors.push(e);
    }
    const hoUsual = sync.handoverMs ? (sync.handoverMs.usual || 0) : 0;
    const hoWorst = sync.handoverMs ? (sync.handoverMs.worst || 0) : 0;
    const scrTot = perfSum && perfSum.scriptTotalMs && perfSum.scriptTotalMs.n > 0 ? perfSum.scriptTotalMs : null;
    const worstPpt = fid.worstPpt ? +fid.worstPpt.toFixed(3) : null;
    const gpuQueueMsMax = (ep && ep.gpuMetrics && Number.isFinite(ep.gpuMetrics.gpuQueueMsMax))
      ? +Number(ep.gpuMetrics.gpuQueueMsMax).toFixed(2)
      : (discGm && Number.isFinite(discGm.gpuQueueMsMax) ? +Number(discGm.gpuQueueMsMax).toFixed(2) : null);
    return {
      skips: sync.skips || 0,
      frames: sync.frames || 0,
      skipPct: sync.frames > 0 ? +(100 * (sync.skips || 0) / sync.frames).toFixed(2) : 0,
      causes,
      hoP50: +hoUsual.toFixed(2),
      hoMax: +hoWorst.toFixed(2),
      jsP50Ms: scrTot ? +Number(scrTot.p50 || 0).toFixed(2) : null,
      jsP95Ms: scrTot ? +Number(scrTot.p95 || 0).toFixed(2) : null,
      jsMaxMs: scrTot ? +Number(scrTot.max || 0).toFixed(2) : null,
      clockHz: +(sync.clockHz || 0).toFixed(1),
      by: sync.by || 'handover',
      slowN: (sync.slowFrames || []).length,
      slowNotes: (sync.slowFrames || []).slice(0, 4).map((x) => x.note || x.cause || ''),
      markFace: sync.mark ? sync.mark.face : '',
      skipEvents: (sync.events || []).slice(0, 8),
      pops: fid.pops || 0,
      popsByKind,
      popEvents: (fid.events || []).slice(0, 6),
      anomalies: rawAnomalies.slice(0, 16),
      anomaliesByKind,
      coldStartHitches,
      ghostFrames: ghost.ghostFrames || 0,
      ghostMax: ghost.maxScore ? +ghost.maxScore.toFixed(3) : 0,
      ghostGrade: ghost.grade || 'none',
      gpuReady: !!fid.gpuReady,
      chainGL: !!st.chainGL,
      fluidActive: !!st.fluidActive,
      isFluidPattern: /^(fluid|jets)$/.test(st.print || '') && st.main !== 'surface',
      fidGrade: fid.grade || 'sharp',
      blurry: fid.grade === 'blurry',
      fidPpt: fid.ppt ? +fid.ppt.toFixed(3) : null,
      fidWorstPpt: worstPpt,
      worstPpt,
      dyeRes: fid.dyeRes || fl.dyeRes || (ep && ep.dyeRes) || 0,
      childActive: !!(fid.childActive || fl.hypZoomActive || fl.sphereZoomActive),
      tier: tier.tier ?? 0,
      tierReason: tier.reason || '',
      quality: st.quality || 'high',
      gpuQueueMsMax,
      fboPassesP50: counts.fboPasses ? Math.round(counts.fboPasses.p50 || 0) : null,
      blurPassesMax: counts.blurPasses ? Math.round(counts.blurPasses.max || 0) : null,
      topStages,
      longTasks: (window.__evalObs && window.__evalObs.longTasks || []).slice(0, 8),
      errorCount: errors.length,
      errors,
      pageErrors: errors,
    };
  });
}

function mergeScenarioErrors(res, extraErrors = []) {
  const merged = [];
  for (const e of [...(res.errors || []), ...extraErrors]) {
    const clean = String(e || '').replace(/\s+/g, ' ').trim().slice(0, 260);
    if (clean && !merged.includes(clean)) merged.push(clean);
  }
  res.errors = merged;
  res.pageErrors = merged;
  res.errorCount = merged.length;
  return res;
}

function detectHostProfile(deviceLabel = '') {
  const cpus = os.cpus() || [];
  const cpuModel = (cpus[0] && cpus[0].model) || '';
  const arch = os.arch();
  const isIntel = /intel/i.test(cpuModel) || (/intel/i.test(deviceLabel) && !/apple/i.test(deviceLabel)) || (arch === 'x64' && !/apple|arm/i.test(cpuModel));
  return {
    cpuModel,
    arch,
    isIntel,
    hostTier: isIntel ? 'advisory' : 'primary',
    hostAdvisory: isIntel,
    hostNote: isIntel
      ? 'Intel host (advisory/low-priority; prioritize iPads, M4 Mini / Apple Silicon, and Android phones)'
      : 'Primary target host (Apple Silicon / non-Intel)',
    priorityTargets: ['iPad', 'M4 Mini / Apple Silicon', 'Android'],
  };
}

function summarizeCdpTrace(traceJson, skipEvents) {
  const evs = Array.isArray(traceJson.traceEvents) ? traceJson.traceEvents : [];
  const mainThread = evs.filter((e) => e.ph === 'X' && (e.dur || 0) >= 1500);
  if (!mainThread.length) return [];
  mainThread.sort((a, b) => (b.dur || 0) - (a.dur || 0));
  return mainThread.slice(0, 10).map((e) => ({
    name: e.name,
    cat: e.cat,
    durMs: round2((e.dur || 0) / 1000),
    tsMs: round2((e.ts || 0) / 1000),
  }));
}

function parseCli(argv) {
  const out = {
    html: DEFAULT_HTML,
    url: '',
    headed: false,
    safari: false,
    deviceLabel: '',
    vp: '1280x960',
    suite: 'all',
    filter: '',
    cdpTraceDir: '',
    out: '',
    failOnError: false,
    liveHotspots: null,
    liveHotspotsUrl: DEFAULT_TELEMETRY_API,
    includeLong: true,
    includeOvernight: true,
    compact: false,
    blockTelemetry: true,
    rawHost: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--html') out.html = argv[++i];
    else if (a === '--url') out.url = argv[++i];
    else if (a === '--headed') out.headed = true;
    else if (a === '--safari') out.safari = true;
    else if (a === '--device-label') out.deviceLabel = argv[++i];
    else if (a === '--vp') out.vp = argv[++i];
    else if (a === '--suite') out.suite = argv[++i] || 'all';
    else if (a === '--filter') out.filter = argv[++i];
    else if (a === '--cdp-trace-dir') out.cdpTraceDir = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--fail-on-error') out.failOnError = true;
    else if (a === '--compact') out.compact = true;
    else if (a === '--allow-telemetry') out.blockTelemetry = false;
    else if (a === '--raw-host') out.rawHost = true;
    else if (a === '--no-overnight') out.includeOvernight = false;
    else if (a === '--live-hotspots') {
      out.liveHotspots = true;
      if (argv[i + 1] && !argv[i + 1].startsWith('--')) out.liveHotspotsUrl = argv[++i];
    } else if (a === '--no-live-hotspots') {
      out.liveHotspots = false;
    } else if (a === '--no-long' || a === '--quick') {
      out.includeLong = false;
    }
  }
  return out;
}

function matchSuite(sc, suiteSpec) {
  if (!suiteSpec || suiteSpec === 'all') return true;
  const wanted = String(suiteSpec).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (wanted.includes('all')) return true;
  if (wanted.includes('soj')) {
    return ['baseline', 'telemetry', 'sharpness'].includes(String(sc.suite || '').toLowerCase());
  }
  if (wanted.includes(String(sc.suite || '').toLowerCase())) return true;
  if (wanted.includes('lab') && String(sc.suite || '').toLowerCase() === 'overnight') return true;
  if (wanted.includes('telemetry') && sc.telemetry === true) return true;
  return false;
}

/** Convert attended `?app=orbiflow` telemetry traces or raw episodes into eval-fleet scenario entries. */
function liveHotspotsToScenarios(items, { limit = 6 } = {}) {
  const existingHashes = new Set(FLEET_SCENARIOS.map((s) => s.hash));
  const arr = Array.isArray(items) ? items : [];
  const traces = arr.length && arr[0]?.liveHotspot && typeof arr[0]?.hash === 'string'
    ? arr
    : buildAttendedHotspotTraces(arr, { limit: limit * 2 });
  const out = [];
  for (const tr of traces) {
    if (!tr.hash || existingHashes.has(tr.hash)) continue;
    existingHashes.add(tr.hash);
    const isPlay = Array.isArray(tr.actions) && tr.actions.some((a) => a.kind === 'play');
    out.push({
      id: tr.id,
      suite: 'telemetry',
      telemetry: true,
      liveHotspot: true,
      part: 'Live Attended Hotspots (?app=orbiflow)',
      label: tr.label,
      hash: tr.hash,
      act: isPlay ? { kind: 'play', ms: 3000 } : { kind: 'drag', flings: 2, restMs: 1200, target: '#stage2' },
    });
    if (out.length >= limit) break;
  }
  return out;
}

function selectScenarios(opt, extraLiveScenarios = []) {
  const rx = opt.filter ? new RegExp(opt.filter, 'i') : null;
  const pool = [...FLEET_SCENARIOS, ...extraLiveScenarios];
  return pool.filter((s) => (
    matchSuite(s, opt.suite)
    && (opt.includeLong !== false || !s.long)
    && (opt.includeOvernight !== false || s.suite !== 'overnight')
    && (!rx || rx.test(s.id) || rx.test(s.label) || rx.test(s.part))
  ));
}

async function main() {
  const opt = parseCli(process.argv.slice(2));
  let srv = null;
  let baseUrl = opt.url;
  if (!baseUrl) {
    srv = await startServer(opt.html);
    baseUrl = `${srv.baseUrl}/index.html`;
  }
  const cleanBase = baseUrl.split('#')[0];
  const originUrl = new URL(cleanBase).origin;
  const wantLive = opt.liveHotspots !== null
    ? opt.liveHotspots
    : /\b(telemetry|overnight|lab)\b/i.test(String(opt.suite || ''));
  let liveScenarios = [];
  if (wantLive) {
    const hotspotTraces = await fetchAttendedHotspots({ api: opt.liveHotspotsUrl, window: '24h', limit: 6 });
    liveScenarios = liveHotspotsToScenarios(hotspotTraces, { limit: 6 });
    if (liveScenarios.length && !opt.compact) {
      console.log(`Pulled ${liveScenarios.length} live attended hotspot(s) from ?app=orbiflow`);
    }
  }
  const list = selectScenarios(opt, liveScenarios);
  const [defW, defH] = opt.vp.split('x').map(Number);

  if (opt.cdpTraceDir) fs.mkdirSync(opt.cdpTraceDir, { recursive: true });

  const results = [];
  let blankRaf = null;
  let telemetryPostsBlocked = 0;
  const loadAvgStart = os.loadavg().map(round2);
  let pageBuildId = opt.url ? null : extractBuildInfo({ htmlPath: opt.html }).buildId;

  if (opt.safari) {
    const safari = new SafariSession();
    try {
      await safari.start(defW || 1280, defH || 960);
      if (srv) {
        await safari.goto(`${originUrl}/__blank.html`);
        const bRes = await safari.evalAsync(() => new Promise((res) => {
          const arr = [], ts = [];
          let n = 0;
          const tick = (t) => {
            ts.push(t);
            if (n > 2) arr.push(Math.max(0, performance.now() - t));
            if (++n >= 65) {
              const s = arr.slice().sort((a, b) => a - b);
              const d = [];
              for (let i = 4; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
              d.sort((a, b) => a - b);
              res({ lagP50: s[Math.floor(s.length / 2)] || 0, lagMax: s[s.length - 1] || 0, hz: d.length ? Math.round(1000 / d[Math.floor(d.length / 2)]) : 60 });
              return;
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }));
        blankRaf = { lag: { p50: round2(bRes.lagP50), max: round2(bRes.lagMax) }, hz: bRes.hz };
      }
      for (let i = 0; i < list.length; i++) {
        const sc = list[i];
        await safari.goto(`${cleanBase}?s=${i}#${sc.hash}`);
        await safari.evalSync(IN_PAGE_INSTALL);
        await waitForAppReady((fn) => safari.evalSync(fn), !!sc.cold);
        if (!pageBuildId) {
          pageBuildId = await safari.evalSync(() => window.__ORBIFLOW_BUILD__ || window.__FN_BUILD__ || null).catch(() => null);
        }
        await performSafariAction(safari, sc);
        const res = mergeScenarioErrors(await collectState((fn) => safari.evalSync(fn)));
        results.push({ id: sc.id, suite: sc.suite, part: sc.part, label: sc.label, hash: sc.hash, ...res });
        const errTag = res.errorCount ? ` ERR=${res.errorCount}` : '';
        if (!opt.compact) {
          console.log(`[safari ${i + 1}/${list.length}] ${sc.id.padEnd(26)} skips=${res.skips}/${res.frames} pops=${res.pops} grade=${res.fidGrade}(${res.fidPpt}) ho=${res.hoP50}/${res.hoMax}${errTag}`);
        }
      }
    } finally {
      await safari.close();
      if (srv) srv.server.close();
    }
  } else {
    const { chromium } = await loadPlaywright();
    const browser = await chromium.launch({
      executablePath: resolveChromeBin(),
      headless: !opt.headed,
      args: [
        ...(opt.headed ? [] : ['--headless=new']),
        '--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist',
      ],
    });
    try {
      let curVpKey = `${defW}x${defH}`;
      const makeCtx = async (w, h) => {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: 'dark' });
        if (opt.blockTelemetry) {
          await ctx.route(/fn-telemetry\.mathornament\.workers\.dev|\/api\/ingest\b/i, (route) => {
            telemetryPostsBlocked++;
            return route.abort();
          });
        }
        const page = await ctx.newPage();
        const pwErrors = [];
        page.on('pageerror', (err) => {
          pwErrors.push(`pageerror: ${(err && (err.message || err)) || 'pageerror'}`);
        });
        page.on('console', (msg) => {
          const t = msg.type();
          const txt = msg.text();
          if (t === 'error') {
            pwErrors.push(`console.error: ${txt}`);
          } else if (t === 'warning' && /link failed|compile.*error|shader.*error|webgl.*error|INVALID_/i.test(txt)) {
            pwErrors.push(`console.warn: ${txt}`);
          }
        });
        await page.addInitScript(`(${IN_PAGE_INSTALL})()`);
        const cdp = await ctx.newCDPSession(page);
        return { ctx, page, cdp, pwErrors };
      };
      let { ctx, page, cdp, pwErrors } = await makeCtx(defW || 1280, defH || 960);
      if (srv) blankRaf = await measureBlankRafLagChrome(page, `${originUrl}/__blank.html`);

      for (let i = 0; i < list.length; i++) {
        const sc = list[i];
        const targetVp = sc.vp || opt.vp;
        if (targetVp !== curVpKey) {
          await ctx.close();
          const [nw, nh] = targetVp.split('x').map(Number);
          ({ ctx, page, cdp, pwErrors } = await makeCtx(nw, nh));
          curVpKey = targetVp;
        }
        pwErrors.length = 0;
        let companionPage = null;
        if (sc.twoWindows) {
          companionPage = await ctx.newPage();
          await companionPage.goto(`${cleanBase}?s=${i}w#${sc.twoWindowsHash || sc.hash}`, { waitUntil: 'load' });
          await companionPage.evaluate(() => window.orbiflow?.goOn?.(true, Infinity, 4)).catch(() => {});
        }
        await page.goto(`${cleanBase}?s=${i}#${sc.hash}`, { waitUntil: 'load' });
        await waitForAppReady((fn) => page.evaluate(fn), !!sc.cold);
        if (!pageBuildId) {
          pageBuildId = await page.evaluate(() => window.__ORBIFLOW_BUILD__ || window.__FN_BUILD__ || null).catch(() => null);
        }
        await performChromeAction(page, cdp, sc);
        const res = mergeScenarioErrors(await collectState((fn) => page.evaluate(fn)), pwErrors);
        if (companionPage) await companionPage.close().catch(() => {});
        let topCdpSlices = null;
        if (opt.cdpTraceDir && (res.skips > 0 || res.pops > 0)) {
          await page.goto(`${cleanBase}?s=${i}t#${sc.hash}`, { waitUntil: 'load' });
          await waitForAppReady((fn) => page.evaluate(fn), !!sc.cold);
          const chunks = [];
          const handler = (ev) => { if (Array.isArray(ev.value)) chunks.push(...ev.value); };
          cdp.on('Tracing.dataCollected', handler);
          await cdp.send('Tracing.start', { categories: 'devtools.timeline,v8,blink.user_timing,gpu' });
          await performChromeAction(page, cdp, sc);
          await new Promise((resolve) => {
            cdp.once('Tracing.tracingComplete', resolve);
            cdp.send('Tracing.end').catch(resolve);
          });
          cdp.off('Tracing.dataCollected', handler);
          const traceObj = { traceEvents: chunks };
          fs.writeFileSync(path.join(opt.cdpTraceDir, `${sc.id}.trace.json`), JSON.stringify(traceObj));
          topCdpSlices = summarizeCdpTrace(traceObj, res.skipEvents);
        }
        results.push({ id: sc.id, suite: sc.suite, part: sc.part, label: sc.label, hash: sc.hash, ...(topCdpSlices ? { topCdpSlices } : {}), ...res });
        const errTag = res.errorCount ? ` ERR=${res.errorCount}` : '';
        const ghostTag = (res.ghostFrames > 0 || res.ghostMax >= 0.4) ? ` ghost=${res.ghostFrames}(${res.ghostMax})` : '';
        if (!opt.compact) {
          console.log(`[chrome ${i + 1}/${list.length}] ${sc.id.padEnd(26)} skips=${res.skips}/${res.frames} pops=${res.pops} grade=${res.fidGrade}(${res.fidPpt}) tier=${res.tier} ho=${res.hoP50}/${res.hoMax}${ghostTag}${errTag}`);
        }
      }
      await ctx.close();
    } finally {
      await browser.close();
      if (srv) srv.server.close();
    }
  }

  const totSkips = results.reduce((s, r) => s + r.skips, 0);
  const totFrames = results.reduce((s, r) => s + r.frames, 0);
  const totPops = results.reduce((s, r) => s + r.pops, 0);
  const totErrors = results.reduce((s, r) => s + (r.errorCount || 0), 0);
  const errorCases = results.filter((r) => (r.errorCount || 0) > 0);
  const zeroSkipCases = results.filter((r) => r.skips === 0).length;
  const zeroPopCases = results.filter((r) => r.pops === 0).length;
  const zeroErrorCases = results.length - errorCases.length;
  const sharpCases = results.filter((r) => r.fidGrade === 'sharp').length;
  const blurryCases = results.filter((r) => r.blurry).length;
  const totGhostFrames = results.reduce((s, r) => s + (r.ghostFrames || 0), 0);
  const totColdStartHitches = results.reduce((s, r) => s + (r.coldStartHitches || 0), 0);
  const gpuReadyCases = results.filter((r) => r.gpuReady).length;

  // Classic chainGL pattern views intentionally omit fidelityGL (using sampleNonFluidFidelity / disc.chainGL instead);
  // only fluid pattern views (jets/fluid, not surface tab) require fidelityGL gpuReady=true.
  const fluidPatternCases = results.filter((r) => r.isFluidPattern || (/print=(jets|fluid)/.test(r.hash) && !/tab=surface/.test(r.hash)));
  const fluidPatternNoGpu = fluidPatternCases.filter((r) => !r.gpuReady);
  const classicPatternCases = results.filter((r) => /print=(chain|kagome|weave|pebbles|ripples)/.test(r.hash) && !/tab=surface/.test(r.hash));
  const classicPatternNoChainGl = classicPatternCases.filter((r) => !r.chainGL);

  const popsByKind = {};
  const anomaliesByKind = {};
  let maxWorstPpt = 0;
  let maxGpuQueueMs = 0;
  for (const r of results) {
    for (const [k, n] of Object.entries(r.popsByKind || {})) popsByKind[k] = (popsByKind[k] || 0) + n;
    for (const [k, n] of Object.entries(r.anomaliesByKind || {})) anomaliesByKind[k] = (anomaliesByKind[k] || 0) + n;
    if (Number.isFinite(r.worstPpt) && r.worstPpt > maxWorstPpt) maxWorstPpt = r.worstPpt;
    if (Number.isFinite(r.gpuQueueMsMax) && r.gpuQueueMsMax > maxGpuQueueMs) maxGpuQueueMs = r.gpuQueueMsMax;
  }

  const hostProfile = detectHostProfile(opt.deviceLabel || '');
  const safeCpuTag = (hostProfile.cpuModel || os.arch() || 'Desktop').replace(/\(R\)|\(TM\)|CPU\s*/gi, '').trim();
  const deviceLabel = opt.deviceLabel
    ? scrubText(opt.deviceLabel)
    : (opt.safari ? `${safeCpuTag} Safari` : `${safeCpuTag} Chrome`);

  const loadAvgEnd = os.loadavg().map(round2);
  const cpuCores = (os.cpus() || []).length || 1;
  const hostContentious = Math.max(loadAvgStart[0], loadAvgEnd[0]) > cpuCores * 2;

  const summary = {
    schema: 'orbiflow-eval-fleet/v2',
    ok: totErrors === 0,
    zeroErrorGatePass: totErrors === 0,
    buildId: pageBuildId || null,
    deviceLabel,
    host: opt.rawHost ? os.hostname() : 'local',
    ...hostProfile,
    cpuCores,
    loadAvgStart,
    loadAvgEnd,
    hostContentious,
    browser: opt.safari ? 'Safari' : 'Chrome',
    headed: opt.headed || opt.safari,
    viewport: opt.vp,
    suite: opt.suite,
    telemetryBlocked: opt.blockTelemetry,
    telemetryPostsBlocked,
    timestamp: new Date().toISOString(),
    blankRaf,
    totals: {
      cases: results.length,
      zeroSkipCases,
      zeroPopCases,
      zeroErrorCases,
      errorCases: errorCases.length,
      errors: totErrors,
      sharpCases,
      blurryCases,
      worstPpt: maxWorstPpt ? round3(maxWorstPpt) : null,
      gpuReadyCases,
      fluidPatternCases: fluidPatternCases.length,
      fluidGpuReadyCases: fluidPatternCases.length - fluidPatternNoGpu.length,
      classicChainGlCases: classicPatternCases.length - classicPatternNoChainGl.length,
      skips: totSkips,
      frames: totFrames,
      skipPct: totFrames > 0 ? round3((100 * totSkips) / totFrames) : 0,
      smoothPct: totFrames > 0 ? round3(100 - (100 * totSkips) / totFrames) : 100,
      pops: totPops,
      popsByKind,
      anomaliesByKind,
      ghostFrames: totGhostFrames,
      coldStartHitches: totColdStartHitches,
      gpuQueueMsMax: maxGpuQueueMs ? round2(maxGpuQueueMs) : null,
    },
    baseline28: (() => {
      const b = results.filter((r) => r.suite === 'baseline');
      const sk = b.reduce((s, r) => s + r.skips, 0), fr = b.reduce((s, r) => s + r.frames, 0);
      return { cases: b.length, zeroSkip: b.filter((r) => r.skips === 0).length, skips: sk, frames: fr, skipPct: fr > 0 ? round3((100 * sk) / fr) : 0 };
    })(),
    results,
  };

  if (opt.out) {
    fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
    fs.writeFileSync(path.resolve(opt.out), JSON.stringify(summary, null, 2));
  }

  if (opt.compact) {
    const topHotspots = results
      .filter((r) => r.skips > 0 || r.pops > 0 || r.ghostFrames > 0 || r.blurry || r.errorCount > 0)
      .sort((a, b) => ((b.errorCount || 0) * 1000 + b.skipPct * 10 + b.pops * 5) - ((a.errorCount || 0) * 1000 + a.skipPct * 10 + a.pops * 5))
      .slice(0, 8)
      .map((r) => ({ id: r.id, skips: r.skips, frames: r.frames, skipPct: r.skipPct, pops: r.pops, ghostFrames: r.ghostFrames, grade: r.fidGrade, hoMax: r.hoMax, errors: r.errorCount }));
    console.log(JSON.stringify({
      ok: summary.ok,
      buildId: summary.buildId,
      deviceLabel: summary.deviceLabel,
      browser: summary.browser,
      headed: summary.headed,
      suite: summary.suite,
      telemetryPostsBlocked,
      blankRaf: summary.blankRaf,
      totals: {
        cases: summary.totals.cases,
        zeroSkipCases,
        zeroPopCases,
        skips: totSkips,
        frames: totFrames,
        skipPct: summary.totals.skipPct,
        pops: totPops,
        ghostFrames: totGhostFrames,
        sharpCases,
        blurryCases,
        errors: totErrors,
      },
      baseline28: summary.baseline28,
      topHotspots,
      out: opt.out || null,
    }));
  } else {
    console.log(`\n=== SUMMARY (${summary.deviceLabel}${hostProfile.hostAdvisory ? ' [ADVISORY: Intel host]' : ''}) ===`);
    if (hostProfile.hostAdvisory) {
      console.log(`NOTE: ${hostProfile.hostNote}`);
    }
    console.log(`All ${summary.totals.cases}: zeroSkip=${zeroSkipCases}/${results.length}, skips=${totSkips}/${totFrames} (${summary.totals.skipPct}%), pops=${totPops}, sharp=${sharpCases}/${results.length}, blurry=${blurryCases}, errors=${totErrors}, fluidGpuReady=${summary.totals.fluidGpuReadyCases}/${summary.totals.fluidPatternCases}`);
    if (summary.baseline28.cases > 0) {
      console.log(`Baseline 28: zeroSkip=${summary.baseline28.zeroSkip}/${summary.baseline28.cases}, skips=${summary.baseline28.skips}/${summary.baseline28.frames} (${summary.baseline28.skipPct}%)`);
    }
    if (fluidPatternNoGpu.length) {
      console.warn(`WARN: gpuReady=false on ${fluidPatternNoGpu.length} fluid WebGL pattern scenario(s): ${fluidPatternNoGpu.map((r) => r.id).join(', ')}`);
    }
    if (classicPatternNoChainGl.length) {
      console.warn(`WARN: chainGL=false on ${classicPatternNoChainGl.length} classic WebGL pattern scenario(s): ${classicPatternNoChainGl.map((r) => r.id).join(', ')}`);
    }
    if (totErrors > 0) {
      console.error(`FAIL [zero-error-gate]: ${totErrors} JS/WebGL error(s) across ${errorCases.length} scenario(s):`);
      for (const r of errorCases) {
        console.error(`  - ${r.id} (${r.errorCount}): ${r.errors.slice(0, 3).join(' | ')}`);
      }
    }
    if (opt.out) {
      console.log(`Wrote JSON: ${opt.out}`);
    }
  }

  if (opt.failOnError && totErrors > 0) {
    process.exit(1);
  }
}

export {
  parseCli,
  matchSuite,
  selectScenarios,
  liveHotspotsToScenarios,
  fetchAttendedHotspots,
};

const isMain = (() => {
  try {
    return !!(process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)));
  } catch {
    return false;
  }
})();
if (isMain) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
