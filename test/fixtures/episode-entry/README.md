# The episode, pinned (`test/episode-entry.test.js`)

What the logger (`src/skip-log.js`, with `src/skip-log-format.js` and the transport of `src/skip-log-capture.js`)
handed its transport and kept in storage, run on the stand-in clock, page and transport of
`test/episode-entry.test.js`. First written at 8688030 (its `src/` is f80c90a's), Sun 13 Dec 2026.

Updated Wed 16 Dec for Hub #267 using the logger from `aa24ea5c`. The
test now advances performance.now with the timers on both hosts. The sent
bodies gain the solver settings from `27272881` at the top level and in
diagnostics. Sent and stored latency is zero because the stand-in supplies
no presentation receipt for this episode (`a0ea38ac`). No other fields changed.

Updated Tue 15 Dec for Hub #222 from `5f60a55`. Only the stored histories
changed. They now keep the measured visual details, counter and load context
across reloads. Both sent files matched the originals byte for byte.

Updated Tue 15 Dec for Hub #172. Per-skip `fboAlloc` records measured allocation separately from resize.
Only work observed at a skip contributes to its attribution. Episode totals and a snapshot at the end
cannot supply missing details of an earlier frame.

Updated Tue 15 Dec for Hub #215 from `dc09f62`. Shutter coverage stays unknown
without a measurement (`7fe552a`). A clock gap before the draw cannot be
explained by a shader compiled during that draw (`2c8e1f0`). Wheel traces
retain event spacing, dispatch spacing and the time of the gap (`c9e8c49`).
The host scripts, counts and ordering are unchanged.

| File | What it holds |
|---|---|
| `page.sent.jsonl` | every body sent by a host wired as `src/page-telemetry.js` wires the logger, one a line, as sent: 17 bodies, the 16 episodes and the third again (as a retry sends it) |
| `page.stored.json` | that host's list in storage at the end (`orbiflow.skipLog.v1`, each entry as `compactReportForStorage` keeps it) |
| `bare.sent.jsonl` | the same for a host with none of the page's windows, cursor, GPU pipe, window or document, whose transport sends in batches (`{"episodes":[...]}`): 9 bodies, 14 episodes |
| `bare.stored.json` | that host's list in storage at the end |

The test compares the strings whole: byte for byte, keys in order. When one differs it names the body, its episodes,
and the first key that is out of order or the first value that differs.

These are what main does, not what it ought to do: a lane of the refactor (spec-meters, E1 and E2) is held to them
as they are, and never writes them again. `EPISODE_PIN_WRITE=1 node --test test/episode-entry.test.js` rewrites them
from the tree it runs in: that is for a change of the episode itself, made on purpose (a new field), with its reason
in the commit.
