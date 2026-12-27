// Lane E's proof: every lever of ../src/plan-fluid-parts.js against its old lines (./legacy/plan-fluid-parts.mjs), which
// are git's at df5c945: the cut, the grid over every device row (the dressed ones too: a factory given the phone's flag
// and no touch makes a phone that is no touch device), and the watch on what each reads. The steps: the head of
// tools/lib/plan-proof.mjs. And the one function that moved whole, computeBloomMipSizes: its text is git's, and the
// engine it left exports it again.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as plan from '../src/plan-fluid-parts.js';
import * as legacy from './legacy/plan-fluid-parts.mjs';
import { DEVICE_ROWS } from '../src/device-profile.js';
import { computeBloomMipSizes as bloomEngineExport } from '../src/fluid-bloom-gl.js';
import { proveLevers, DRESSED_ROWS, blocksOf, cutOf, repoOf, hasCommit } from '../tools/lib/plan-proof.mjs';

// The spoilings of the plan that change nothing (node tools/plan-mutate.mjs src/plan-fluid-parts.js), each by its id,
// with the reason a reader can check.
export const CHANGES_NOTHING = {
  // hypZoomFrameNext: the deep rest's second test of the zoom never decides (the lever's `odd` says so).
  'hypZoomFrameNext: 2.0 -> 1.9 #2': 'where stillFrames >= 8 the first test held in this very call (else the count is 0 there), and it asks zoom >= 2.0: so zoom >= 1.9 holds as well',
};

// bloomSingleMip intentionally diverged from df5c945 for n-1217-120125 (tablets keep at least a 2-level tent
// pyramid when fast instead of dropping to 1 unblurred coarse mip), and on Wed 23 Dec 2026 (the motion has no say in it:
// the glow is the same in motion and at rest); test/legacy/plan-fluid-parts.mjs stays untouched at df5c945 for cut
// verification while proveLevers checks the updated tablet/phone rule here.
function bloomSingleMipUpdated({ isPhone, isTouch, levels, fast, mips }) {
  const baseLevels = Number.isFinite(levels) ? Math.max(1, Math.min(4, Math.round(levels))) : 4;
  const singleMip = Boolean(fast) && (isPhone || !isTouch);
  const activeLevels = singleMip ? 1 : (fast ? Math.min(2, baseLevels) : baseLevels);
  const startIdx = (mips[0].w > 640 || mips[0].h > 640) ? 1 : 0;
  const endIdx = Math.min(4, startIdx + activeLevels);
  return { baseLevels, singleMip, activeLevels, startIdx, endIdx };
}

// hypZoomDyeRes intentionally diverged from df5c945 on Sun 27 Dec 2026, for the ink of the log-radial disc and of the band: at a
// low zoom on a strong desk a window has what it needs to be sharp (`wantRes`) where that is more than the 1536; and the band's own,
// which is as coarse all over (`even`), is held to that and no more to 1280 on a piece of twelve walls or more. With neither told,
// every cell is the old lines'. `atRest` asks the same of a window that is not there yet: a tablet's in its deep rest from a zoom
// of 2 on, and between 1.45 and 1.60 the 1536, or what it needs.
function hypZoomDyeResUpdated(asked) {
  const { highWall, even, zoom, wantRes, atRest, dyeOnly, BASE_DYE_RES } = asked;
  const cell = atRest ? { ...asked, deepRest1024: zoom >= 2 && !highWall && !dyeOnly, DYE_RES: Math.min(BASE_DYE_RES, Math.max(1536, wantRes)) } : asked;
  if (highWall && !even) return legacy.hypZoomDyeRes(cell);
  const at = (z) => legacy.hypZoomDyeRes({ ...cell, highWall: false, zoom: z });
  return highWall || zoom < 1.45 ? Math.max(at(1), Math.min(at(2), wantRes)) : at(zoom);
}

proveLevers(test, {
  plan,
  legacy: { ...legacy, bloomSingleMip: bloomSingleMipUpdated, hypZoomDyeRes: hypZoomDyeResUpdated },
  planFile: new URL('../src/plan-fluid-parts.js', import.meta.url),
  legacyFile: new URL('./legacy/plan-fluid-parts.mjs', import.meta.url),
  rows: [...DEVICE_ROWS, ...DRESSED_ROWS],
  free: {},
});

// The first line and the end of computeBloomMipSizes as they stand at BASE (src/fluid-bloom-gl.js:118 and 138, set
// against git below where git has BASE). Its body, 119-137, is the legacy file's block of bloomMips, which the cut test
// holds to git's lines. So without git too (tools/plan-mutate.mjs runs this test in a copy that has none), the plan's
// function is held to the old one sign for sign: every spoiling of it fails here.
const BLOOM_HEAD = 'export function computeBloomMipSizes(wPx, hPx, isPhone = false, isTouch = false) {';
const BLOOM_END = '}';

test('plan-fluid-parts.js: computeBloomMipSizes moved whole: its old lines (src/fluid-bloom-gl.js:118-138 at df5c945) sign for sign, exported again by that file', (t) => {
  assert.equal(bloomEngineExport, plan.computeBloomMipSizes, 'src/fluid-bloom-gl.js exports the plan\'s computeBloomMipSizes');
  const planFile = fileURLToPath(new URL('../src/plan-fluid-parts.js', import.meta.url));
  const legacyFile = fileURLToPath(new URL('./legacy/plan-fluid-parts.mjs', import.meta.url));
  const body = blocksOf(fs.readFileSync(legacyFile, 'utf8')).find((b) => b.name === 'bloomMips' && b.spec === 'src/fluid-bloom-gl.js:119-137');
  assert.ok(body, 'the legacy file holds computeBloomMipSizes\'s body, src/fluid-bloom-gl.js:119-137, in bloomMips');
  assert.ok(fs.readFileSync(planFile, 'utf8').includes(`\n${BLOOM_HEAD}\n${body.text}\n${BLOOM_END}\n`), 'the plan holds computeBloomMipSizes as it stood: its first line, the old body, its end');
  const repo = process.env.PLAN_PROOF_NO_GIT ? '' : repoOf(planFile);
  if (!repo || !hasCommit(repo, plan.BASE)) {
    t.diagnostic(`ITS FIRST LINE AND ITS END WERE NOT SET AGAINST GIT: ${repo ? `git has no commit ${plan.BASE} here` : 'no git repository around this tree'}`);
    return;
  }
  const [whole] = cutOf(repo, plan.BASE, 'src/fluid-bloom-gl.js:115-138');
  assert.ok(fs.readFileSync(planFile, 'utf8').includes(`\n${whole}\n`), 'the plan holds the 24 lines of computeBloomMipSizes, its comment with them, as git has them at BASE');
  const [head, end] = cutOf(repo, plan.BASE, 'src/fluid-bloom-gl.js:118,138');
  assert.deepEqual([head, end], [BLOOM_HEAD, BLOOM_END], 'the first line and the end written here are git\'s');
});

test('plan-fluid-parts.js: bloomSingleMip keeps 2-level pyramid on tablets under a fast pass while allowing single-mip on phones/desktop fast', () => {
  const tabletMips = plan.computeBloomMipSizes(2752, 1788, false, true);
  const tabletRow = DEVICE_ROWS.find((r) => !r.view.isPhone && r.view.isTouch && r.view.gpuClass === 'tablet_high');
  assert.ok(tabletRow, 'DEVICE_ROWS includes tablet_high');
  const out = {};
  for (const fast of [false, true]) {
    const r = plan.bloomSingleMip(tabletRow.view, { levels: 2, fast, mips: tabletMips }, out);
    assert.equal(r.singleMip, false, `tablet fast=${fast} never drops to single unblurred mip`);
    assert.equal(r.activeLevels, 2);
    assert.equal(r.startIdx, 0);
    assert.equal(r.endIdx, 2);
  }
  const phoneRow = DEVICE_ROWS.find((r) => r.view.isPhone);
  const phoneMips = plan.computeBloomMipSizes(842, 842, true, true);
  const rPhone = plan.bloomSingleMip(phoneRow.view, { levels: 2, fast: true, mips: phoneMips }, out);
  assert.equal(rPhone.singleMip, true);
  assert.equal(rPhone.activeLevels, 1);
});
