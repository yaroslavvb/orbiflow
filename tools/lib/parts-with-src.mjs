// parts-with-src.mjs — what the src/ of a commit is taken out with, by the tools that hold two trees beside each other (page-tape, pane-tape, plan-tape).
import { execFileSync } from 'node:child_process';

/** src/ and package.json, and the collector's own files where the commit has them: src/ reads a few of those (src/vsync.js since Tue 29 Dec 2026), and a tree without them does not load. */
export function partsWithSrc(repo, commit) {
  const has = execFileSync('git', ['-C', repo, 'ls-tree', '--name-only', commit, 'collector/src'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  return ['src', 'package.json', ...(has ? ['collector/src'] : [])];
}
