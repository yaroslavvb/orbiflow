#!/usr/bin/env node
// lag-check.mjs — the figure "lag" (code/figs/lag-core.js) against the app's own src/tc-turn.js, read from this
// worktree: the constants, every, slots, need and the solve's steps for 16 periods; turnLag and turnTimes over six
// periods, ten offsets and 601 moments; turnBracket on rings filled by the replay of keep(); then the figure's own
// numbers (42 places, 6.567 s of film, the solve's 1,150 steps, the replay from an empty ring, the fade's weight).
//
//   node docs/reports/time-reversal/code/lag-check.mjs     (under a second; exit 1 on any failure)
import { compareWithApp, selfCheck } from './figs/lag-core.js';

const t0 = Date.now();
const app = await compareWithApp();
for (const l of app.lines) console.log(l);
console.log(`${app.ok ? 'ok  ' : 'FAIL'} the copies against src/tc-turn.js: ${app.cases} cases, largest difference ${app.worst}`);
const own = selfCheck(); // its lines are among compareWithApp's, above
const ok = app.ok && own.ok;
console.log(`\n${ok ? 'all ok' : 'FAILED'} (${Date.now() - t0} ms)`);
process.exit(ok ? 0 : 1);
