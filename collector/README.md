# Orbiflow Telemetry Collector & Dashboard

Moved here on Sat 12 Dec 2026, at his word ("yes, [the telemetry] collector should move to Orbiflow"), from
[`animated-groups-fable`, `standalone/fenchel-nielsen-telemetry`](https://github.com/yaroslavvb/animated-groups-fable/tree/4ee71834/standalone/fenchel-nielsen-telemetry)
at `4ee71834`, which has its history until then. The Worker, its address, its database and its keys did not change. The
frozen Fenchel–Nielsen page still reports to it (`app: 'cut'`).

Cloudflare Worker + D1 backend for Orbiflow operations and frame-skip telemetry (`fn-telemetry`).

**Three pages report here.** The frozen Fenchel–Nielsen page of `animated-groups-fable` sends `app: 'cut'` (its simplified page
`'simple'`). Orbiflow, the same page in a repository of its own since Fri 11 Dec 2026
([yaroslavvb/orbiflow](https://github.com/yaroslavvb/orbiflow)), sends `app: 'orbiflow'`, from GitHub Pages and from
its Spacesheep space. Every address and every replay command the collector writes goes by the page that sent the
episode (`pageOf`, `buildReproUrls`, `reproCliFor` in `src/stats-episodes.js`): an Orbiflow episode links to
`https://yaroslavvb.github.io/orbiflow/` and `https://spacesheep.dev/@yaroslavvb/orbiflow` and replays with
`node tools/repro-episode.mjs <id>` in that repository. His words that day: *"the telemetry links to the old
[Fenchel] Nielsen page that should be linking to the OrbiFlow page"*, then *"Yes, the report Orbiflow has a page of
its own, so the collector can link to it."* Orbiflow's builds of its first day still said `'cut'`; from its own
space they are told by the space's origin, from GitHub Pages they cannot be. `?app=orbiflow` (or `cut`) filters
every list, and the dashboard has a Page filter. The API keeps answering with the visitor's address and place: his
decision of the same day (*"The API should keep addresses and locations"*).

**Orbiflow Mini** ([`mini/`](../mini/)) reports as `app: 'orbiflow-mini'`. It sent `'orbiflow-minimal-slow'` until Tue
22 Dec 2026, and a tab that is still open from before goes on doing so. `?app=orbiflow-mini` finds both, and every
address leads to the page where it is now.

## Layout

- `wrangler.jsonc` — Cloudflare Worker + D1 (`DB`) + Static Assets (`public/`) configuration
- `schema.sql` — D1 schema (`devices` and `episodes` tables + query indexes)
- `src/worker.js` — HTTP API router, CORS handling, D1 ingest/query/export/delete handlers
- `src/stats.js` — payload normalization, UA/device auto-naming, summary aggregations, repro URL/markdown builders
- `public/` — self-contained telemetry dashboard (`index.html`)
- `test/worker.test.js` — unit & integration tests running against `node:sqlite` via a D1-compatible adapter

## API Endpoints

- `GET /api/health` — DB health and total episode/device counts
- `POST /api/ingest`, `POST /log` — ingest single episode or `{ episodes: [...] }` (`skips >= 0`, max 64 KB, `text/plain` or `application/json`)
- `GET /api/summary` — KPIs, timeline buckets, `byCombo`, `byAction`, `byPrint`, `byOrbifold`, `devices`, and `sessions` (`window=1h|24h|7d|30d|all`, `device`, `host`, `app`, `sig`, `print`, `chart`, `action`, `onlySkips`, `bucketFrom`, `bucketTo`)
- `GET /api/episodes`, `GET /reports` — paginated/filtered episode list (`sort=ts|skips|delay`, `limit`, `offset`, `session`)
- `GET /api/episodes/:id` — full episode details, `reproUrls` (GitHub Pages & Spacesheep), `reproSteps`, or `?format=md` agent repro brief
- `GET /api/export` — export filtered telemetry as `?format=json|csv|md`
- `GET /agent.json`, `GET /api/agent` — self-describing machine-readable report for AI performance agents (`schemaVersion`, `service.endpoints`, `kpis`, `devices`, `breakdowns`, `hotspots`, `worstEpisodes`, `recentSkippedEpisodes` with full traces/culprits/repro URLs; supports `?deviceMatch=Pixel`, `?window=24h`, `?sig=`, `?print=`, `?top=`, `?recent=`)
- `GET /agent.md`, `GET /llms.txt` — compact Markdown summary pointing to `/agent.json` and exact CLI repro commands
- `PATCH /api/devices/:deviceId` — set or clear `{ alias }` (preserved across future ingests); takes the key (below)
- `DELETE /api/episodes?confirm=1` — delete all or filtered (`id`, `device`, `deviceName`, `beforeTs`) episodes and prune orphaned devices; takes the key (below)


## Open a recording

Use [the dashboard](https://fn-telemetry.mathornament.workers.dev/) with
`?episode=105` to open episode 105 in the inspector. Supply one positive
decimal ID. The inspector loads the recording directly, even if it falls
outside the current list. Use `app`, `buildId`, `around` (Unix milliseconds)
and `padSec` alongside it to set the list shown when the inspector closes.
Invalid or repeated IDs leave the dashboard on the list.

## When the collector is busy

Both POST routes expose `Retry-After` to the page. A 2xx response acknowledges
this batch. A delay on that response applies to the next batch. A 429 or 503
asks the page to retain this batch and try again in 30–45 seconds. The page
can wait longer after repeated failures. Going online only cancels the local
network delay. Returning to a hidden tab starts any missing retry timer.

- Each Worker instance admits up to 16 concurrent posts before reading any
  more bodies. The count expires a slot after 30 seconds in case a client went
  away. D1 reporting overload pauses new posts there for ten seconds. These
  are local safeguards. Other instances can still send work to the database.
- The existing daily accounting write returns the running totals. When
  either writes or requests reach 80% of our daily target, successful posts
  ask the page to wait 30 seconds. At 95% they ask for 60. At these levels
  the collector also groups accounting writes. A background update can take
  effect on the following post. The estimate resets at UTC midnight. Our
  daily targets are one thirtieth of the monthly amounts included for
  [D1 writes](https://developers.cloudflare.com/d1/platform/pricing/) and
  [Worker requests](https://developers.cloudflare.com/workers/platform/pricing/).
  They guide pacing and do not enforce a spending limit.
- Device totals, each sealed report and its normalized gestures share a
  [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch).
  A failed swipe write rolls back that batch. Retries match the device,
  timestamp and seal. Legacy reports without a seal still save gestures in a
  second step. No random sampling is requested. The page holds up to 16
  pending reports and saves up to 32 KiB locally by default. A long outage
  can still lose older reports or shorten detail.

The “ingest pressure” tests run 100 visitors against one Worker handler and
an in-memory SQLite database. They check deferral, simultaneous retries and
rollback. They measure neither production capacity nor latency. Never aim
the simulation at the live service.

## Which count of pops

`pops` is a count by a rule, and `popRule` beside it says which (`popRuleOf` in `src/stats-episodes.js`). The page sends the field since
Thu 24 Dec 2026.

- **4**, since Sat 26 Dec 2026: the pictures that step out of their own motion, and each picture of a flow (the Fluid, the Jets) is held
  against the one before it, where that one stands. Ink of the pencil's that comes in is no pop.
- **3**, until then: the same, but a flow's pictures were compared eight together on a computer and twenty-four on a phone. So a wave of ink
  that crossed the window was a pop, and a leap among quick pictures was none. Of 1,695 steps put into recordings of the Jets and the Fluid
  on purpose it finds 762 and rule 4 finds 1,459, and with nothing put in, in 29,036 pictures, it counts 80 pops and rule 4 none. In a quick
  zoom out it counted figures as new that had stood there all along.
- **2**, the builds of Thu 24 Dec 2026 alone: as 3, and with them the finger that catches a flick of a fluid's print, which stops the
  picture within one of its steps. 16 of the 22 pops of an evening on a phone were such catches.
- **1**, an episode without the field: whatever had changed over some pictures, which is mostly the motion itself, and uneven steps of
  the camera with them. Over the same 224 recorded scenes rule 1 counts 321 pops and rule 2 counts 13. Most of what fell away was a false alarm.

They are different units. Never add them or set one beside the other. A tab that was opened before goes on sending rule 1 for days.
Orbiflow Mini counts no pops, and has no rule (`null`).

| Answer | What it says |
|---|---|
| `/api/episodes/<id>`, `/api/episodes` (full, `compact=1`), `/reports`, `/api/export` | `popRule` as the page sent it, and in `diagnostics` of a full episode. Absent is rule 1. The CSV writes the 1 out |
| the lists of `/agent.json` | `metrics.popRule`, the same way. `worstPoppedEpisodes`, like `sort=pops`, ranks both rules together: ask for one `buildId` to see one alone |
| `/api/summary`, `/agent.json`: every row that adds pops (`byBuildId`, `byCombo`, `hotspots`, `byPrint`, `byAction`, `byOrbifold`, `byHz`, `devices`) | `popRule`: 1, 2, 3, 4, or `mixed` where the row holds more than one. A build has one |
| `kpis` of both | `popRule`, and `popRules` with each rule's own `episodes`, `frames`, `pops`, `popRatePer1kFrames`, `firstTs` and `lastTs` |
| `/api/swipes`, `/api/swipes/corpus` | `popRule` on a swipe that has a pop, on a view and on the report |
| `/agent.md`, `/api/export?format=md`, the dashboard | each rule's own count in place of the sum, its rule beside every other count, and one sentence where a table or the timeline holds both |

Five answers add or tell pops and say nothing of the rule, since it would cost a second reading of `diagnostics_json`:

- `timeline`: a rule's count begins at `kpis.popRules[<rule>].firstTs`;
- `availableBuilds` and `sessions[].steps`: one build, one episode each, and `byBuildId` has its rule;
- `devices` where one device is asked for: `kpis` has its rule;
- the `pops` of `/api/health`: every pop that was ever sent.

The rule itself costs next to nothing: it stands in `diagnostics_json`, which the summary's one scan has decoded already, and a swipe
asks its episode for it only when it has a pop.

## Find a detector event

Choose **Detector** on the dashboard. Episode, summary, export and agent queries accept
`popKind=scrolls-copies` and `anomalyKind=viewport-clip`. Each matches an exact kind
in its own retained samples. Supplying both selects episodes with both kinds.
Each matching episode appears once and keeps its other events. Near misses are
excluded from pop searches. To include pops that have lost every sample, use
`onlyPops=1` without a kind filter.

Both Markdown briefs give up to ten recent episodes per category, even with zero
skips. The same incident can appear in both categories. Total events can exceed
retained counts in `popCauses` or `anomalyKinds`. Look for `transportTrim` and
`droppedComparisons` when judging missing evidence. `pan-drift` measures camera
error. `surface-alias-risk` is a warning about sampling.

**Issues** (`onlyIssues=1`) also finds a positive jagged cut count, a completed
crop with aliasing risk, a soft or blurry grade in either grade field, or a
ghost score of at least 0.40. It also finds missing generator draw commands
when a motion sample explicitly reports them in a window with draws. A sample
whose drawing status is unknown cannot establish absence. Commands alone
cannot establish what appeared on the screen. A repeat can fall inside the
alert cooldown.
The inspector shows the reading even then. Its image section marks coverage
unknown when all values match the logger's pre-sample defaults. A missing
blank-probe count cannot establish a clean screen.

The agent JSON keeps `recentIssueEpisodes` chronological. A separate list,
`recentVisualEpisodes`, and the **Visual measurements** section of both
Markdown reports keep up to ten examples with no skips, pops, alerts or
window blank readings, subject to the agent's `recent` limit. Checked surface
warnings and missing generator draws come first, then grade and ghost warnings, newest first within each
group. Use the paged Issues list for the whole set. These measurements do
not add to the event totals or create matches for `anomalyKind`. Replay
selection gives a quiet warning priority over small timing differences.
A short `hidden` or `pagehide` report with no new draws may still contain a
completed outline check, a held picture, co-presentation, a gap in timestamps,
a counter completion or a late start. These readings survive even when the
client omits the action label. A pending timestamp alone does not qualify.
A gap in coverage or a completed clean check does not create an alert.

When an `edge-color-band` alert includes them, the inspector shows the edge,
the span that reversed color, the excess over the interior, the fraction of
foreground affected and the distance traveled. Distances are in CSS pixels.

### Was the picture sampled?

`imageSamples` counts completed spatial reads in this episode since the last
view reset. `imageSource` identifies the latest read as a canvas grid
(`canvas`) or GPU statistics (`gpu`). The scalar values, including brightness,
fractions and sharpness, describe that last image. They are not averages
over all the reads. A GPU batch can provide a single reading for many draws.

| Count | How to read the image fields |
| --- | --- |
| Positive | A measured value can be zero. |
| Zero | No new sample. Episode and agent JSON return nulls. The CSV leaves image values empty. |
| Absent | Legacy or incomplete record. An available snapshot may be older than this episode. |

The blank detector can skip a sample. Neither its probe count nor the number
of pop comparisons establishes that the current picture was sampled. Run
`node tools/telemetry-hosts.mjs --require-image` from the repository root to
check coverage on the outgoing messages from both live hosts. The browser
answers the POST locally.

For Clocks and Scrolls, `copies` counts visible copies that changed in either
direction. `gained` and `lost` give the split and `px` is the largest radius in
CSS pixels. Earlier reports may lack the split. In the episode diagnostics,
`copyChecks` counts attempted comparisons and `unalignedChecks` counts the
subset that could not establish a match. Those comparisons cannot rule out
a jump and do not add to the pop count. `visibleCopyChecks` counts aligned
comparisons with at least one eligible visible centre from either walk.
This includes a last copy that disappeared. An aligned comparison of
offscreen copies alone leaves this count unchanged. Older recordings that
lack this count have unknown visibility. The visible layout can change even when
the set of copies is reused. `layoutChecks` counts comparable layout pairs.
`figureChecks` counts eligible centre checks in both directions after edge,
size and speed exclusions. These can be zero. Missing fields mean unknown.

The replay command flags high load on the recorded device or on the machine
running the replay separately in `runs[].timingCautions`. Check the pressure
sample and its age before interpreting a rise in skips. Input parity describes
the recording, independent of host load. Overlapping contacts replayed one
after another and Cut highlights recovered from an address are partial.

`diagnostics.visiblePanes` records what was visible during the episode.
Full and compact reads expose it as `visiblePanes`. Values are `pattern`,
`surface`, `both`, `mixed`, `covered` or `unknown`. The last three cannot
confirm which pane showed a fault. A missing value marks an older recording.
Use this reading before trying to infer visibility from the selected tab,
the address or the screen width. The episode's own viewport (`vp`) and pixel
ratio (`dpr`) take precedence over the device's most recent measurements.

`diagnostics.inputToHandoffMs` and `diagnostics.inputToShownMs` report
the longest recorded input waits for handoff and browser presentation.
Each can come from a different input. The same keys in `diagnostics.firstDraw`
belong to the first interaction. Full and compact responses expose the
two episode fields and the first pair under `firstDraw`. When an older
client omitted a peak, the first observation can be the only available
reading. An explicit null stays unknown. Records collected before this
change can have the first observation in both places. These clocks alone
cannot tell when a picture reached the physical display.

One camera change may arrive after the input report closed. For a Pattern
wheel pan, wheel zoom or Play start in the same view, `cameraResponse`
on the receiving report records the earlier kind and total `actualMs`
through camera submission. For the wheel, `ms` is the part spent waiting
for dispatch when known. A receiving report can also have its own
`playSubmitMs`, the longest Play start measured within that report.
Only the latter describes a local start. Keep the earlier response out
of replay and action counts. The receiving report's CPU sample describes
only its own time window.

`surfaceView` names the visible drawing. Cut, Zip and Unfold put the figure in front
while the address can still store a different `sv` selection. A `surface-view`
boundary belongs to the drawing that just ended. Older episodes can contain
multiple drawings. A missing value leaves the drawing unknown.

Sphere Jets report the spacing of the displayed dye separately from the nominal
render grid. In a full episode, `fidelity.dyeFootprintCssPx` is the latest estimate
and `peakDyeFootprintCssPx` is the largest estimate sampled in this episode.
Both use CSS pixels per texel. Each estimate takes the larger of the centre and
the visible grid's 95th percentile, accounting for the cube face, projection and
the opacity of any overlaid zoom texture. The bar uses the worse of the existing
grade and this estimate. Above 1.45 CSS px it flags softness and above 1.95 blur,
with 0.05 CSS px of hysteresis on recovery. These are sampling estimates. Motion
and image contrast can also soften an image. Missing values mean unmeasured.

Compact episodes expose both footprint fields at the top level. They also keep
`regionPpt` and `peakRegionPpt` from the full episode's `fidelity` object.
Those fields measure backing pixels per dye texel by region. Peaks can occur
on different frames. A large spacing alone cannot establish visible blur.

For Jets and Fluid on the upper half-plane, `fidelity.uhpFold` records the
worst edge sample among `views` sampled frames. On each side the CPU checks
`n` sites. The counts `left` and `right` say how many sites needed more
than `limit` reflections. The total `unknown` counts unresolved sites across
both sides. `periodPx` is the horizontal period in CSS pixels used for that
frame, or zero for direct folding. Compact rows expose `uhpFold` at the top
level. The agent keeps these values in `metrics.uhpFold`.

When a frame was drawn and Pattern was visible, a positive left or right
count appears in Issues, including episodes without a skip or pop. Unknown
sites alone do not create a warning. A missing sample says nothing about
coverage. This geometry estimate cannot confirm missing ink on the screen.

When a positive pop total exceeds the length of the stored event array,
`popsOmitted` reports the difference even on a compact read. An unnamed
event still occupies a slot. Missing or malformed arrays supply no estimate.

In a pop sample the sign of a brightness, sharpness or colour difference matters.
The peak over the episode is a magnitude. `headingJump` marks a reversal and
`freezeJump` a catch-up. A `visual-stall` describes the camera during steady Play.
It does not establish how many frames reached the display.

A sealed episode is retried under its device, timestamp and exact seal ID.
Distinct seals are kept even when alerts match. Only legacy idle bursts with the same
measurements inside 45 seconds can coalesce. The 45 seconds applies to capture and receipt.
When `diagnostics.transportTrim` is present, the report exceeded a recording, delivery or
persistence limit. With `reason: "capture"`, `traceDropped` counts steps omitted by the
recorder before serialization. Any later size trim adds those omissions to its own count.
When a single episode exceeds the 64 KiB request limit or cannot fit in the
32 KiB outbox after JSON escaping, the page budgets whole observations across
anomalies, pops, input traces, swipes and skips before filling in repeats.
A shared outbox can reserve half its space for the previous reports.
The reduced metadata retains the skip meter, device and load context, zoom
range, timing samples and visual probe counts when they fit. A missing
reading is unknown. The in-memory retry keeps its original request body.
The original counters remain valid but a replay may be partial. Full JSON carries
the episode's `fidelity.ghostFrames`, `ghostSamples` and any `ghostLostDetail` flag.
Zero samples or lost detail cannot establish a clean interval.

After the Dec 19 ghost meter revision (Hub #444), `ghostFrames`, `ghostMax`,
the grade and ghost anomalies require evidence of missing or incomplete motion
blur. Earlier builds also counted predicted double images from sample spacing
or shutter shape alone. Compare like builds. `ghostShutterFrames` counts moving
frames with a multi-sample shutter, including partial exposures and frames
where a separate overlay stayed sharp. It cannot prove that the whole picture
was covered. The browser cannot confirm what reached the physical display.

## Highlighted cut bands

`diagnostics.cutBands` describes one settled mesh sample. Compact reads expose
it as `cutBands`. `checked` counts visible ball-to-neck joins with three or more
resolvable sectors. `jagged` counts joins with at least three teeth reaching
half a device pixel. `handleEnds` and `jaggedEnds` are the handle subset.
`selection` holds the one or two address tokens highlighted at that sample,
including leading zeros. A null selection means the mesh could not be
matched to the current selection. Older samples omit the field. The final
address may show a different selection. A generic overlap warning alone
cannot confirm a fault at the end of a particular handle.
Builds from Thu 24 Dec 2026 on cut the page's own closed shape, which has no
such joins. There the same counts are of the inside edge of each highlighted
cuff in the mesh (`src/cut-band-edge.js`). A tooth lies nine tenths of a device
pixel or more off the smooth line along the edge, and more on a wide band.
`maxPx` is the peak projected overlap in CSS pixels, or how far off that line. Repeated samples never add
to the number of bands. A missing sample tells us nothing about smoothness.
The detector does not check the outer edge, waist, antialiasing or every pixel.

## Skip timing around Play

For an episode with skips and a Play start, `diagnostics.playBoundary`
records the first start in milliseconds from the episode start (`atMs`),
the episode skip count (`total`) and the number of skip units timestamped
strictly earlier (`before`). Compact reads expose it as `playBoundary`.
The page counts all groups before sampling event detail. A tie is on the
Play side. If the account reset, a timestamp was unusable or the group
charges failed to sum to the episode total, `before` is null. A single
group can span the boundary. These timings cannot establish a cause.

## Long draw gaps

An episode with frames and a positive `verySlowFrames` count enters Issues
and the slow totals. With zero skips it also enters the agent's recent
slow list. If that count is absent, the collector requires a slow frame
and a worst interval longer than two target draw periods. Explicit zero
blocks this inference. Missing draw rates stay unknown on new records.
Older records can contain a default 60 Hz. Display refresh rates never
substitute for the draw clock.

`longDrawGapEpisodes` counts qualifying episodes even if the `draw-gap`
sample was trimmed. The detector filter finds retained samples only.
Draw timing alone cannot establish skipped or delayed presentations.

## Motion inside Jets

In the episode inspector, **Jets motion** separates camera input, solver time
and movement in the picture. Version 1 of `diagnostics.jetMotion` also appears
as `jetMotion` on compact rows. The print can be slow even at a steady 60 Hz.

- `frames` and `wallMs` cover the active print. `clockMs` and `childClockMs`
  count only intervals with an observed parent or zoom solver clock. Divide
  each simulated time by its own observed time. An absent clock has no rate.
  `steps` and `childSteps` count advances of the respective dye fields,
  including one advance for a predictor and its correction together.
  `simMs` and `childSimMs` use the time sent to advection after cadence
  holds and catch-up limits. A held interval contributes observed time
  but no advance. The zoom total is confined to draws with a contributing
  zoom layer. The clocks do not show which pixels changed.
- The page compares 16 patches from the scene texture about 100 ms apart
  while the camera is still. At least three patches must match. `travelPx`
  sums median distances. Multiply by 1000 and divide by `observedMs` for
  CSS pixels per second. The samples themselves stay on the device.
- To compare different pane sizes, `travelPct` sums each matched distance
  as a percentage of that pair's shorter CSS edge. Multiply by 1000 and
  divide by the same `observedMs`. The matched edges span `minShortPx` to
  `maxShortPx`. A resize, solver switch or change of zoom layer breaks a
  pair. Older episodes cannot recover this scale from the final viewport.
  This measures distance relative to a length, independent of any choice
  of target speed or starting view.
- `dyeRequests` counts attempts and `dyeReads` counts results returned by
  capture, including unpaired samples. A busy GPU queue, an interrupted
  pair or a pending read can leave a gap. The counts alone cannot tell why.
- Check the coverage. Flat regions, ambiguous matches and travel beyond the
  search range can leave too few usable patches. `unmatchedPairs` counts
  those comparisons. Only a matched pair can show a measured standstill.
  Compare similar views, viscosity and zoom before judging the speed.
- An optional group of eight fields describes adjacent rendered scenes
  sampled before bloom. `pictureHeld` counts exact RGB matches among
  `picturePairs` valid comparisons. `pictureMaxRun` counts consecutive
  held intervals in the longest run. `pictureUnclear` counts excluded
  comparisons with too little detail. Observed changes per second are
  `1000 × (picturePairs − pictureHeld) / pictureMs`, using only the elapsed
  time of valid pairs. Apply the same calculation to `pictureFixedPairs`,
  `pictureFixedHeld` and `pictureFixedMs` while the camera was still.
  Missing or zero pairs give no rate. Matching samples can miss motion
  elsewhere. Display FPS and freezes need separate evidence.
- A complete sequence with at least four held intervals in eight and
  at least one change produces a low-severity `sampled-scene-repeat`
  observation. It enters recent issues even with zero skips. `zeroFrac`
  and `streak` describe that sequence. The totals cover the whole episode.
  The logger reports it at most once per episode. A flat or completely
  static sequence alone leaves the observation unset.
- `pictureDeltaRuns` counts fixed-camera bursts with eight changing pairs
  and a longest interval at most 1.25× the shortest. For each draw the
  page averages absolute changes in 8-bit RGB channels. `pictureDeltaMedian`
  and `pictureDeltaPeak` describe the first burst to trigger a pulse, or
  the burst with the largest peak minus median if none triggered, in RGB
  levels per draw. A peak of at least one level and at least
  four times its median triggers one low-severity `sampled-scene-pulse`
  per episode. Uneven updates leave visibility and cause unresolved.

## During use

The dashboard and the agent brief lead with `kpis.interaction`. The existing totals and tables keep every
matching episode. The collector applies the selected filters first. An episode qualifies if it contains input
or ends less than 60 seconds after an input episode on the same device, app and session. Without a session ID,
episodes on the same device and app share a window. An episode's end time approximates the time of the input.
Play and ambient activity alone never renew the minute. An unfocused page qualifies only when framed or being
hidden. Missing focus counts as before. Sleeping pages are excluded.

`skipRatePer1kFrames` uses the selected episodes' reported skips and frames. `blurryPct` uses the worst
reported grade per episode with frames and a known grade. Soft episodes are listed separately. Rates are null
when their denominator is zero. In exports, `fidGradeReported: false` distinguishes a missing grade from
the legacy JSON default of “sharp”. Old exports without this distinction cannot be corrected from JSON alone.
The daily report uses the same interaction rule, carries the previous minute
across the day boundary, and keeps its device-specific skip basis and exclusions.

## Device and load

Open an episode in the Operations Log to see **Device & load**. The browser can report a count of logical
cores and a coarse estimate of memory in GiB. Its CPU pressure readings are states, never percentages.
An episode with an observed `serious` or `critical` peak is marked **confounded**. Compare it with the
same view under lighter load before assigning a cause. Orbiflow itself can contribute to the pressure.

The foreground timer checks scheduling once per second. A callback 50 ms or more past its due time counts as
late. The page also reports its own long tasks where the browser supports that measurement. Neither signal
establishes high CPU pressure. Missing, stale, pending, blocked, unsupported and failed pressure readings
all count as unknown. A visible episode may carry a recent CPU reading across a view change for up to five
seconds even when there is no new update.

`diagnostics.loadContext` (version 1) is optional on full episodes and JSON exports. Both full and compact
episode lists expose `loadContext` on the episode itself. `kpis.cpuPressure` counts `observedEpisodes`,
`unknownEpisodes`, `confoundedEpisodes` and `confoundedSkips` across the selection. Confounded episodes
are a subset of observed episodes. Their skips remain in all raw totals. These counts reuse the session
query. No additional table or device identifier is needed.

Pressure is of the whole machine: one busy core of 18 is `nominal`. Where the helper of `tools/frame-truth` runs on a Mac,
`loadContext` also has `compositor` and `compositorMax`, how much of a core macOS's own compositor had: the mean of the
episode and its highest two seconds, to the hundredth, 0 to 10 (since 29 Dec 2026). A compositor with too much to do leaves
out pictures that the page handed over in time, and those are the `displayExternal` skips. From .6 on it counts as busy
(`COMPOSITOR_BUSY` in `src/load-context.js`, with its reason). `kpis.macCompositor` counts, among the episodes with skips,
`toldEpisodes`, `busyEpisodes`, `busySkips` and `busyScreenSkips`. All of these skips remain in every total. An episode's
Markdown and the agents' list of recent skipped episodes give the share beside the skips that are the screen's own. An
episode without the two fields says nothing of the Mac.

### Hitches and skip counter updates across recordings

Both episode responses return `markFace` from `episodes.mark_face`. It describes
the calculated rate and counts at capture. When the bar was visible and had a
paint, `ui.paintedLine` holds the last reading submitted to its canvas. These
can differ while a paint is pending. The dashboard shows both when they differ.

A hitch is one affected draw. Its first measured loss counts once, even if the
display later reports the same draw or several pictures were lost. Until Fri 1
Jan 2027 a late start in WebKit was one too, also where its picture had come in
time, and a picture was late there by Chrome's limit. So never set the hitches
and the skips of an iPad, an iPhone or Safari from a build before that day
beside those of a later one. `webkitBegunLate` goes by the old limit in both.
Use `hitches` in compact and full responses for the episode total. Missing means
unknown on older builds. Neither the sum nor the maximum of `skips` and
`webkitBegunLate` reconstructs the overlap.

`ui.hitches` is cumulative since reset. `ui.paintedHitches` is the last submitted
number when visible. The existing `skipMeter.account` and `skipMeter.canvas`
measure skipped pictures at capture and at paint. They can differ from hitches.
The same `ui` object in `diagnostics_json` keeps `screenHz`, `pageTimingOnly`,
`screenSkips`, `lateStarts` when measured, `sharpnessGrade`, `quality` and
`ghostFrames` since reset. Treat absent readings as unknown. Use the episode
counters for totals across recordings. A late start may also be a skip.

The visible bar can submit a changed count after a recording ends. In an uninterrupted
view, `skipMeter.pendingFromEarlier` marks a pending wait that began in an earlier
recording. When the canvas receives the update, `skipMeter.carriedWaitMs` gives the
whole wait in milliseconds from the first unsubmitted change, even if no new scene
frame was drawn. This submission is separate from `writes` and `maxWaitMs`, which
cover updates begun and submitted in the same recording. It cannot establish when
the screen changed or which gesture or CPU load caused the wait. A view change,
hidden page or counter reset cancels an unfinished wait. Older recordings lack
these optional fields.

### GPU estimates

GPU hotspots open the recording with the largest of the measured p95 and
the queue delay. A tie goes to the latest recording, then the higher id.
Other peaks in that row can come from different recordings. Timer values
in aggregates are nullable. A measured zero stays zero. An unsupported
timer or an explicit `gpuTimerSamples: 0` supplies no timing measurement,
even when the raw recording retains a running p95 hint. Older recordings
without a count retain their numeric timer readings. Queue measurements
and in-flight counts remain independent. The agent brief marks high CPU
pressure on slow recordings with zero skips as well as on skipped frames.

The optional `gpuMetrics.gpuOverWallResults` counts GPU timer readings that
exceeded the elapsed time from starting the query to reading its result
by more than 1 ms. The page keeps these readings in the timer statistics
and excludes them when estimating skips. A missing count is unknown.

The list, inspector and Markdown label GPU estimates. In JSON, `gpuEstimatedSkips` is
the number of skips attributed to the GPU in both `causes` and `skipBreakdown`. Each
breakdown must account for every skip. When every skip qualifies, `gpuAttributedOnly`
is true. This applies to handover timing without browser presentation measurements.
An even submission grid cannot establish that all frames reached the screen. A missing
flag leaves the question open. CPU pressure is independent of this label and the skip
totals include these estimates. The server derives the flag on read for older builds too.

In a full episode, `skipEvents[].rafLagMs` runs from the browser's refresh
timestamp to entry into the first drawing callback. Subtract it from the
same event's `handedMs` to get the delay from callback to handover, including
other work on the same refresh. The pair follows the longest handover when
events merge. Missing or invalid splits remain unknown. Neither interval
identifies the process responsible for a stall.

In a full episode, `skipEvents[].gpuQueueMs` is the age of the oldest pending GPU
fence at the delay. `gpuMs` is a separate timer reading. `gpuMsSource` says when it
was obtained. `event` comes from the delay record, `frame` from the latest reading
available when the logger learned of it, and `snapshot` from closing the episode.
Only the first identifies the event's own timer reading. A later snapshot cannot
establish the cause of a delay. Unavailable readings are omitted. Older rows
can have a timer without provenance, including zero for a missing reading.

### Whose a loss was, and what no count of skips holds

An episode with `diagnostics.causeRule` 2 (the page's builds from January 2027 on) lays its
losses in `skipBreakdown` by what held the late picture's own frames: the one that it was
drawn in and the one that took it over, and of the two the one that came later. `cpuJs` is a
loss where the page's own work, a draw or its queue, held that frame for half of the time that
it was late by, or more. A draw that was over as the next frame was due has held nothing up,
however long it was. Else `gpuBackpressure` is one where the card's line was longer than usual
there by half a picture's time, where the card itself says that it was late, or where the
frame had waited for it. Where neither is known the loss is `unknown`: something else had that
machine, or the picture was handed over in time and shown late. So is every one in the last
second before an Android phone put the page away, for it slows a page down before it says so:
its `cause` begins `as the page was put away`. An episode without the field gave `cpuJs` every
loss that had a slow frame within two frames of it: never set the buckets of the two side by
side. The reports that span both add them up. An event whose script or frame began late says
in its `cause` what held it, `overlap with prior draw … ms, queue … ms`: the picture before
it, and the page's own queue. Its `jsMs` is all of the page's own work for the late picture,
in time or not (until then it was that of the picture in which the loss was told), so it can
be long where the loss is not the script's.

These are in `diagnostics` too, and in no count of skips. `missedPictures` are those of
a print that goes on by itself that nobody asked for: its pane stood in a sixtieth of a
second, and nothing said why. In an episode that has that number `coveredPictures` has also
the beats of a covered window that came free again, which had been in `lostPictures` (three
and more on end, with the page and the card idle, no focus, and no hand for a minute): compare
a build of before with a newer one by the two added up. `pressMs` and `pressToPictureMs` are
the longest press of a tab, of a key of the bar or of a surface in the catalog: the click's
own time in the page, where the browser tells it (Event Timing, from 16 ms on), and the
time from the press to the first picture drawn after it in the pane then in front.

A collector of before these fields takes such an episode and drops them (`missedPictures`
stands in the notes all the same), and this one takes an episode without them as it did. So
the collector goes out first, or what is stored in between has the new buckets and no word
of their rule.

## Drag timing and hidden exits on compact reads

`/api/episodes?compact=1` derives the same drag readings as the daily archive.
It uses the existing stored traces, with no new client field or extra query.

- `dragInputs` lists mouse, pen or touch when a drag moved or had a measured
  response. A simple click or an explicitly cancelled contact does not qualify.
  Older rows may have lost the cancellation flag at ingest.
- `dragSubmitMs` holds the longest wait per pointer type to submit the first
  changed pattern frame. `dragDispatchMs` holds the part before dispatch from
  that same observation when known. Older zeroes can mean a missing start.
  Submission leaves actual display time unknown.
- `dragResponseOnlyMs` and `dragResponseOnlyDispatchMs` describe responses
  without fresh movement in that recording. A gesture may cross a report boundary.
- A positive `tailSkips` sums listed skip charges in the final second of an
  episode that ended hidden or closed. The total `skips` stays intact.
  Keep real zero timestamps. A missing time cannot establish an exit skip.
  A capped event log can undercount this subset.

Compact responses omit the raw trace and skip events. The note reader keeps
these summaries and the selected recording's load context together. Only a
measured serious or critical CPU peak raises the load warning. A stall alone
cannot say how busy the system was or which application was responsible.

## Frame clock and clipping evidence

Compact reads also retain two bounded measurements from the existing
event lists. They use the same query as the drag and exit summaries.

- `frameClock` gives the number of retained frame clock runs and how
  many have draw timing. A run can cover multiple skips. The sum is
  present only when all retained runs have weights. The peak keeps
  the longest counted gap with that run's own draw interval, target,
  refresh divisor and observed callback, when known. A cadence gap
  without clock evidence does not qualify. No event array is returned.
- `viewportClips` combines clipping measurements from the pop and
  anomaly lists. It keeps pane, edge, source, direction and measured
  CSS offsets. A sample in both lists counts once. No position in
  either list establishes which edge was affected.

## Wheel and trackpad timing

Wheel and zoom traces separate a gap between callbacks from the delay
before an event reaches the page. For the longest gap between callbacks
(`maxGapMs`), `gapAtMs` marks the end relative to the gesture start. Add
the trace's `t` to compare it with a pop or skip in the episode.
`gapEventMs` is the distance between those same two browser timestamps.
`gapDispatchMs` is how long the later event waited until the page handled it.
The recorder takes these measurements before merging path samples. Missing
or incompatible timestamps leave both fields unknown. Neither a long wait
nor a long event interval proves that another application was responsible.

`firstEventDrawMs` and `lastEventDrawMs` run from the first and last
dispatches to their respective draws. When the first draw consumes several
events, `firstDrawLastEventMs` starts at the latest of those dispatches.
Missing draws remain null. For the first movement, `ms` measures the wait
for dispatch and `actualMs` runs through submission of a changed camera
frame. Without a usable event clock, the latter starts at dispatch. None
of these times measures presentation on the display.

A drag on the Surface (`surface-drag`) turns the figure and has neither
time. Where Unfold has laid the surface open flat, a hand slides the
picture instead (his word of Thu 24 Dec 2026; in an older build it moved
nothing there): only then does the step carry `ms` and `actualMs`. Of two
fingers there the second one's step has them, without a `touchPair`. An event
that moves nothing there, as the end of a swipe that has turned the figure,
has neither. Ghosts, pops, `ghostStepPx`, `panDrift` and `releaseTurn` of such
an episode are of the picture that slides, not of the hidden Pattern. A
release direction change there raises no alert: that asks for a visible Pattern.

Compact reads return `wheelTiming` when the trace has a usable wheel or zoom
batch. Each entry groups batches by pane (`target`) and motion (`route`).
It retains batch and event counts and the timing of the largest callback gap
with the event interval and dispatch wait from that same pair when known.
Start and draw measurements can come from other batches. They cannot be
added to that gap. The Worker and daily reader use the same extraction on
stored traces. Compact responses leave out coordinates, deltas and paths.

## Pan drift

The episode inspector shows the largest distance in CSS pixels from the requested position to the
projected gesture anchor after input filtering. Δx and Δy give the signed offset at that step.
Frame skips and image quality are measured separately. A measured zero, an episode with only excluded
steps (such as camera constraints or unavailable projections), and an older episode with unknown
coverage are distinct. `flagged` counts emitted `pan-drift` alerts.

Full episodes store `diagnostics.panDrift` (version 1). Both full and compact reads expose `panDrift`.
A full wheel or zoom trace may include `wheelPath` triples of elapsed milliseconds and signed x and y
deltas in the original `deltaMode` units. `wheelTruncated` means intermediate events were combined
or the path was omitted. The step totals remain available for replay.

## Release direction

Full episodes keep `diagnostics.releaseTurn` (version 1). Full and compact
reads expose `releaseTurn`. Each sample compares projected camera movement
before and after a drag begins coasting, or across the start of a wheel
tail. A wheel tail cannot establish when the fingers lifted. `samples`
counts measured transitions and `flagged` counts turns of at least 45°.
The largest turn retains `source`, `at` (center or rim), `angleDeg`, and
the two distances `beforePx` and `afterPx` in CSS pixels. Missing readings
are unknown. A flagged sample with Pattern visible and frames drawn reaches
Issues even with zero skips. It adds no event and cannot verify what the
screen displayed.

For Jets and Fluid on the ring, full episodes keep `diagnostics.ringWrap`
(version 1). Both full and compact reads expose `ringWrap` when Pattern was
visible (`pattern` or `both`) and frames were drawn. The assignment closes
when the number of base `copies` around a turn is a multiple of the Time +
Color `period`. A mismatch says how many of the `colors` change places
(`moved`) and the time offset (`shift` out of `steps`). Geometry alone
cannot show a visible seam.

The probe checks the join at six o’clock before bloom. Across `probes`
sampled frames, `jumps` counts color steps in `rows` usable rows. A frame
counts toward `hits` when it has at least eight usable rows and a run of
at least four jumps. Two such frames qualify for Issues even when the
assignment closes. The measurement adds no event or blank frame. A missing
reading or zero usable rows leaves the visible result unknown.

## Infinity on Riemann’s sphere

Wallpaper prints on the Riemann chart can report `diagnostics.riemannPole`
(version 1). Full and compact reads expose `riemannPole` when Pattern was
visible (`pattern` or `both`). A still can carry a measured result even
with zero animation frames. An absent reading leaves coverage unknown.

Of `probes` completed checks, `holes` counts possible gaps at infinity.
Two or more qualify for Issues. A single suspect reading remains available
for review. Weave and Kagome may also report `finite`, the number of
checks where the renderer used a finite patch of lines at infinity.
One such check qualifies for Issues even with detail at the pole. For
example, `{"v":1,"probes":3,"holes":0,"finite":1,"radius":43,"inner":97,"outer":171}`
reports a finite patch in one of three checks. Omit `finite` unless it is
a positive integer no greater than `probes`.

The most suspicious sample supplies the core `radius` in CSS
pixels and the peak-to-peak color ranges (`inner` at the pole, `outer` in
the surrounding ring), each from 0 to 255. A flat patch at infinity can
also occur naturally. Inspect the replay. These measurements store no
image and add no skip, pop, blank frame or anomaly.

## Unfold seams

An Unfold episode can carry `diagnostics.unfoldSeams` (version 1). Both
full and compact reads expose `unfoldSeams`. Unfold has its own canvas,
so it may report while both regular panes are covered. A still can have
`frames: 0` on the animation clock and positive renderer checks. Retain
that evidence even on a short exit. A missing frame count never qualifies.

`checks` counts inspected frames. All other observations describe one
selected frame. Phase 1 opens the sheet, 2 shows the flat domain and 3
tiles it. Divide `at` by ten to get the slider position as a percentage
in that frame. The final URL can show a different position.

`expected` counts the projected strokes checked in that frame. The
inspection samples copy edges, so it cannot certify every seam. `missing`
counts strokes absent from the submitted lines and `faint` counts lines
with low width, opacity or estimated contrast against the paper. Either
can qualify the visit for Issues even with zero skips. The collector adds
no pop, anomaly or stray-ink alert.

Of `sampled` sites on submitted strokes, `weak` counts spots where the
rendered line barely stands out. The probe compares it with the paper
on both sides of an interior seam. At a free edge it compares opaque
ink to the paper inside the sheet, ignoring the change to transparent
canvas. Occlusion can also
hide a seam. Low contrast alone is inconclusive and zero sites means
contrast was unmeasured. The collector keeps counts only.

## What a read costs

D1 counts rows scanned, including rows a query filters out. The
[paid plan](https://developers.cloudflare.com/d1/platform/pricing/) includes 25 billion
reads per month. Orbiflow's daily target is 833,333,333 reads. The counter for that
target turns over at 00:00 UTC. `/api/usage` gives today's counts and their share of
the daily targets. The dashboard labels the monthly allowances separately. Its
storage bar tracks the [capacity of one database](https://developers.cloudflare.com/d1/platform/limits/).

Keep reads efficient even when the monthly allowance has plenty of room.

- **One bound on each side of `ts`** (`tightestRange` in `src/stats-episodes.js`). With the window's start and the
  bucket's start both in the `WHERE`, SQLite opened the index at the window's and read the whole week: 13,051 rows to
  find the 4 of a nine-minute stretch, and 5 with the one bound.
- **A count only when the page is full**, or past the end (`handleEpisodesList`): a page that is not full says how many
  there are. And that count is carried forward from the last one (`src/kept-count.js`): the rows added since, less the
  ones the window has left behind. The latest 50 of the week cost 13,211 rows, and 122 now.
- **A build's episodes have an index of their own** (`idx_episodes_build_ts`, migration 007).
- **The agents' reports** (`/agent.json`, `/agent.md`) and `/api/health` keep for five minutes: a report reads 250,000
  rows, the health page 23,000. `/api/usage` has the day's reads for a few.
- **The week's summary is still 200,000 rows** each time it is made again (its parts, measured: the details of the top
  views 81,000, the kinds of anomaly 38,000, the sessions, the timeline and the roll-up 26,000 each). One pass instead
  of five over the details was tried, and read more (91,000): the items of a JSON list count as rows too.
- So ask for a narrow stretch (`bucketFrom` and `bucketTo`, or `around` with `padSec`), or for a build.

## What may reach this database

His word, Sun 13 Dec 2026, 16:05, typed under this dashboard answering "D1 DB is overloaded": *"the cloudflare database
should only be used for user events, not for automated tests."* The class: the database holds what people did on the
page, and nothing a machine drove.

**Who made the episode.** A new episode carries `producer`. A normal visit says `human`, even when the visitor leaves
Play running. WebDriver and a replay say `agent`. An explicit `lab=budget` run says `lab`. A tab opened for a machine
run ignores saved endpoints and outboxes, even with `skiplog=`. Starting a replay through the page API first closes
the visitor's window. That tab stays local for the replay and subsequent actions until reload.

Both ingest paths refuse the entire submission if a supplied mark on the envelope, an episode or its diagnostics
is anything other than `human`. Older unmarked visits keep their missing mark on export and remain eligible.
The daily report also excludes marked runs from matching notes, establishing attendance and scoring a visit.
These marks describe what a run declared. A tool hiding WebDriver or driving a real phone without a lab mark
can still look like a visitor. Keep the launch protections and the local copies without an endpoint.

**A page that plays in Node.** A tool can run a page's modules without a browser, under a stand-in for the window. No door
stands before the collector there. On Thu 24 Dec 2026, 15:47 to 16:41 PT, a probe of Orbiflow Mini did so under the live
address with a stand-in for `sendBeacon` and none for `fetch`: 146 visits of build `x`, 525,829 pictures and none lost,
marked `human`. Leave them out of any count. Mini sends nothing from Node since Fri 25 Dec 2026 (`mini/meter/delivery.js`).
A stand-in for the full app gets no live address, and a `fetch` of its own.

**How many skips.** Each episode's primary causes, cause counts and dashboard breakdown describe the same skips.
Sum each map separately. A short count leaves the difference unknown. When a map claims too many, the whole map
is ambiguous and all its skips are unknown. We do this before grouping, including on reads of old rows. An older
page's explicit screen charge can stand in for a missing breakdown. A cadence warning alone adds no skip. Dashboard
shares use total skips, including unknown, as their denominator. The daily report uses its own counted skips after
exclusions and includes all their shares.

**How it is kept so.** The page reports by itself only from a live host (`yaroslavvb.github.io`, Spacesheep) in a
browser that does not say it is driven, or where its address (`skiplog=`) or its storage names an endpoint
(`src/skip-log-capture.js`). A driven browser is kept from the collector where it is launched.
`tools/lib/playwright.mjs` is the one door (`loadPlaywright()`): Chromium comes out of it with `--host-resolver-rules`
giving `fn-telemetry.mathornament.workers.dev` and a version's name (`*-fn-telemetry…`) no address, each also with its
final dot, which holds for a beacon as a page closes, a worker and a service worker; WebKit and Firefox with a route on
every context. A launch may name `collector: 'answered'` (every request to the collector answered inside the browser
with an empty OK), and otherwise it is refused; a browser launched elsewhere (`connectOverCDP`, or a Selenium hub that
`SELENIUM_REMOTE_URL` or Playwright's test hook names), any option of Playwright's test hooks (`__testHook…`), a server
a launch opens (`launchServer`) or a browser the door launched opens for other clients (`bind`, by a WebSocket or a
socket's path) and a debugging port (`--remote-debugging-port` or `-address`), where a client of a tool's own makes
contexts the door never hands out, a proxy (at launch, in a context, in a context the debugging
protocol makes, or the one Playwright puts before a context for client certificates: each looks the name up itself),
`--host-rules`, an `EXCLUDE` among a launch's own rules, an extension (it can set a proxy, and its settings stand above
every switch), an `ignoreDefaultArgs` that would take the door's own arguments off (any value but a list, or a list
naming its rule, `--no-proxy-server` or `--disable-extensions`) and Playwright's `_android` and `_electron` are
refused, each switch in either spelling Chromium takes (`-proxy-server` is `--proxy-server` to it); a session of the
debugging protocol the door hands out also refuses a command sent inside another and the protocol handed to a page, the
ways past its check of each command; a kept profile is launched with `--no-proxy-server`, which stands above the proxy
its own preferences may name. A tool's own route on what the door hands out may read a request to the collector, answer
it or refuse it, but not send it on: its `continue()` is the launch's way and its `route.fetch()` is refused, and so
are another request's sent on to an address of the collector's (its own, or its request's, which the tool's own
`fallback({ url })` may have moved); a context's request API, which its pages share, refuses an address of the
collector against the context's `baseURL` (`ctx.request.fetch(route.request())`, Playwright's way before
`route.fetch()`, took a page's post on from Node). Both guarded fetch APIs return the first response to the caller.
They set `maxRedirects` to zero even when a tool asks to follow redirects, so Node cannot follow a redirect to an
unchecked destination. Send any follow-up through the guarded API as well. A browser's `browserType()` is the guarded type. What the door
judges it reads once and hands Playwright as it read it (a getter or a `String` that answers otherwise the second time
took a post past its check), and a list it judges that is no list (`args`, client certificates) or an address it reads
as anything but text it refuses (one read one way by the door and another by Playwright took a post past it). What a
tool sends from Node by its own means (Node's `fetch`, Playwright's own
`request.newContext()`, like `curl`) is not a driven browser's and is not held there. The WebKit view
(`tools/lib/webkit.mjs`) lets a page reach every address that begins with a host it is given and nothing else, and is
given no host that names the collector or that the collector's name begins with. `test/collector-guard.test.js` sweeps
every file of `tools/`, `test/` and `collector/test/` but data, documents and pictures (TypeScript, Python, Swift, a
zsh script, a script with no extension, a package's scripts and a launchd job among them; a file's comments taken out a
line at a time) and fails on a file whose text shows a way around those doors, unless it is named there with its
reason: Playwright or another driver of browsers taken by its package or a path of it, its command line, its Docker
image or Python's import (Puppeteer, Selenium and WebDriver's drivers, Lighthouse and its CI, sitespeed.io among them),
a browser launched, attached or bound for other clients, a Chrome started by hand, his own browser opened by the system
(`open`, `xdg-open`, NSWorkspace, Python's `webbrowser`, the npm package `open`, `$BROWSER`, with its braces where no
template of JavaScript's can have written it) or told by AppleScript or JavaScript for Automation, the Simulator's
Safari, or a device (adb, `devicectl`, Safari's driver). It sees what a file's text shows and no more: a program, a
browser or a host named at run time, and a driver or a way of opening a browser that is not among its signs, are not
seen. It holds the doors in a real Chromium (and Playwright's WebKit) against a stand-in collector.

**Who drives a browser or a device, and can an episode of the run reach the collector** (swept Sun 13 Dec 2026):

| Tool | The page it loads | Says it is driven | Endpoint, profile | Reaches the collector |
|---|---|---|---|---|
| Through `loadPlaywright()`, 33 files on Sun 13 Dec 2026: `tools/check.mjs` (the browser checks), `golden-frames.mjs` (with its own block too: every request not to its origin aborted), `contact-sheet.mjs`, `clocks-sweep.mjs`, the other stills and sweeps of `tools/`, `tools/perf/bench-desktop`, `stepped-cost`, `frame-passes`, `ghosting-metric`, `jets-fidelity-audit`, `motion-naturalness`, `eval-fleet` (Chromium), `swipe-corpus`, `verify-telemetry-pops`, `play-all-views-gate`, `perceptual-audit`, `repro-episode`, `telemetry-hosts`, `collector/test/dashboard.test.js` | a copy served on 127.0.0.1; with `--url` or `--live` some take a live host | yes (Playwright sets it) | none: fresh contexts, no `skiplog=` | no: a request to it fails in the browser, whatever the address says |
| `tools/telemetry-hosts.mjs` | both live hosts, as a visitor | no: hidden on purpose, to see that the page reports by itself | the page's own | no: `collector: 'answered'`; its route reads the post, the rule stops what a route misses |
| `tools/repro-episode.mjs` | 127.0.0.1, or `--live` | yes | the address carries `repro=<id>&api=<collector>` | no; its page's read of the episode it replays (Node read it first and hands it over) is refused too |
| WebKit view: `contact-sheet.mjs --engine webkit`, `tools/webkit-sweep.mjs` | the page's host only; everything else blocked | yes (set by the view) | a store that is not kept | no |
| `tools/sync-android.mjs` (device code) | his phone's Chrome, over adb and its debugging protocol; the page from this machine through `adb reverse`, `127.0.0.1:8771` | **no** (a real Chrome) | his own profile, kept | Loopback ignores stored destinations. Never use a live host or give the page an endpoint. |
| `tools/perf/bench-android.mjs` (device code) | as above, `127.0.0.1:8769`; no `--url` | no | his own profile, kept | Loopback ignores stored destinations. |
| `tools/perf/bench-ios.mjs` | his iPad's Safari or Chrome by `devicectl`; this machine's address, a port of the run's own | no | his own profile | only through an endpoint stored for that address and port; the log is paused before each scenario |
| `tools/perf/bench-safari.mjs`, `eval-fleet.mjs --safari` | Safari through `safaridriver`, a local port (`eval-fleet` takes `--url` too) | yes | the driver's own session | no |
| The night (`tools/jerk-daily`): `lab/m5-run.mjs` (his Chrome on the laptop), `lab/android-run.mjs` with the patched suite (his phone), `lab/play4x.mjs` (the mini) | 127.0.0.1 | yes on the laptop and the mini; no on the phone | a fresh profile or a browser context of the run's own (else the address's storage cleared); measured only when the page's endpoint reads `''`; the ingest path answered and every post counted | no |
| `tools/perf/with-phone.mjs`, `tools/perf/preflight.mjs` | none | | | no |
| `tools/page-twin.mjs` | the built page, at its live address among others, on a stand-in for the browser in Node | no, in the walks of a visitor | the page's own | no: every way out of the page is a line of the log and nothing is sent (`test/page-twin.test.js` has a real server that hears nothing) |

**Who reads it** (from Node, not from a browser; left as they are: whether agents may read it is his to decide,
`DESIGN_PRINCIPLES.md`):

| Tool | It asks | How wide |
|---|---|---|
| `tools/notes-telemetry.mjs` (`tools/lib/notes-telemetry.mjs`) | `/api/episodes?bucketFrom&bucketTo&compact=1&limit=200` | four minutes around each note |
| `tools/repro-episode.mjs` | `/api/episodes/<id>` | one episode |
| `tools/dead-presses.mjs` | `/api/episodes?app=orbiflow&window=24h&limit=200` (or `buildId=`) | a day, or a build |
| `tools/perceptual-audit.mjs --telemetry` | `/api/episodes?limit=200` | the newest 200 of the week |
| `tools/telemetry-hosts.mjs --read` | `/api/episodes?app=orbiflow&host=…&buildId=…&compact=1&limit=50&fresh=<now>` | a build, once for each host, the cache passed by |
| `npm run eval:telemetry` (`eval-fleet.mjs --suite telemetry`, `overnight`, `lab`, `--live-hotspots`: `fetchAttendedHotspots` in `tools/perf/traces.mjs`) | `/api/episodes?app=orbiflow&window=24h&compact=1&limit=200` | a day |
| `tools/perf/swipe-corpus.mjs --live` | `/api/swipes/corpus` | the swipe corpus |
| `tools/perf/preflight.mjs --telemetry-budget` | `/api/usage` | one row |
| the morning's sync of the night's job (`tools/jerk-daily/lib/store.mjs`) | `/api/usage`, then `/api/export` page by page from its cursor (`/api/health` if `/api/usage` does not answer) | a day: one to four pages, at most about 8,000 rows |
| the morning page's fix queue (`tools/jerk-daily/lib/score.mjs`, `ON_MINI`): its prompts send an agent to run `node tools/repro-episode.mjs <id>` on the mini | `/api/episodes/<id>`, through `repro-episode` | one episode for each prompt an agent follows |
| by hand (`AGENTS.md`) | `/agent.md`, `/agent.json`, `/api/summary` | the week: 200,000 rows and more when made afresh |

## Keys

Deleting records and renaming a device take a key, sent as `X-Telemetry-Key: <key>` or `Authorization: Bearer <key>`;
without it the answer is 401 and nothing changes. The dashboard asks for it the first time it is needed and keeps it in
that browser. The Worker holds only its SHA-256, the secret `WRITE_KEY_SHA256`; with no such secret these calls are shut.
Reporting (`POST /api/ingest`) and reading take no key. The dashboard's password is a separate secret,
`DASHBOARD_PASS_SHA256`.

`bash scripts/new-secret.sh write-key` and `bash scripts/new-secret.sh password` each make a new one, keep it in this
Mac's login Keychain (`orbiflow-telemetry-write-key`, `orbiflow-telemetry`), print it nowhere, and set the secret;
`--dry-run` tries every step that stays on the Mac.

## Frame timing

`stood.probe` reports the timestamp policy at flush. The browser may lack support
(`unavailable`), have reporting disabled (`off`), collect diagnostics only (`diagnostic`)
or enable pairing (`counted`). Missing values on older builds stay unknown. Only measured
pairs demonstrate coverage. Contradictory counts never become holds by clipping them to fit.

On browsers with trusted presentation timestamps, `stood.presentation` gives the number of adjacent
pairs measured after startup, elapsed time summed over those pairs, hold and loss counts, longest hold,
and the first 12 events with draw time relative to episode start, measured separation and time due.
`gaps` and `missing` describe missing reports inside a stretch. `pending` describes timestamps still
outstanding when the episode closed. No pair across a gap contributes a hold. Long freezes retain
their separate anomaly. An old `stood.by` histogram has no time order.

When two or more events have continuous browser timing between them, `spacing.intervals`
counts the intervals between successive holds or losses. `within1s` counts those lasting
at most 1,000 ms and `maxMs` gives the longest. These use presentation timestamps across
the full window, even beyond the first 12 examples. A rest, missing time, reversal or
freeze ends the run. No claim is made about time before the first event or after the
last one. A missing streak closed by rest is a gap, even with no further eligible pair.

Two short holds can use one skip. Never add the timing counts to skip totals. Episode 17894, for
instance, has 7.5 picture periods lost, 8 skips and 11 late runs. On a new episode the timing plot
also shows where the holds fell. An episode with a measured hold or co-presented pair reaches the
issue list even when its skip increment is zero. A missing timestamp alone does not prove a fault.

## Local Testing

```bash
cd collector
npm test
```

## When D1 is busy

The dashboard shows recent operations first and requests the summary next.
Swipe analysis waits for a click. Repeated changes of filter are combined.
Each result stays with its own filters. A busy response keeps matching results
visible with a warning and delays the next attempt.

The default rolling week reuses complete 12-hour UTC blocks in
`cache_snapshots`. The count and highest episode id, the aggregate SQL and
a digest of each block guard reuse. Missing or invalid blocks are rebuilt
one at a time. Partial blocks, sessions, individual episodes and filtered
queries still use live rows. No table migration or change to ingest is needed.

On overload, a read can return a matching answer under two hours old with
`X-Telemetry-Stale: 1` and `Cache-Control: no-store`. Without one it returns
503. Respect `Retry-After` even on stale 200 responses. Each isolate pauses
expensive scans for 15 seconds. When investigating, check query time with
Wrangler D1 Insights before requesting another summary.

## Deployment (Coordinator)

1. Provision D1 (`wrangler d1 create fn-telemetry-db`) and set `database_id` in `wrangler.jsonc`.
2. Initialize schema (`npm run db:init`).
3. Deploy Worker + Assets (`npm run deploy`). Deploy only a tree that holds `origin/main`: the live Worker is
   whatever tree was deployed last, so a deploy from an older tree takes away what `main` had gained since (the
   links to Orbiflow, for one). `curl -s https://fn-telemetry.mathornament.workers.dev/agent.json | grep -c
   orbiflowGithubPages` says 1 while they are there.

## Two kinds of visible movement

A switch of the Time + Color tabs records `diagnostics.tcTabs` on a full
episode and `tcTabs` on compact reads. Each complete switch compares both
buttons with their own replacements, removing the card's scroll reset.
`checked` counts pairs of layouts, `jumps` counts switches with over 1 CSS px
of vertical movement, and `maxPx` is the largest absolute shift. A
`tc-tab-jump` observation keeps the signed shift. No canvas frame is required.

Zoomed Jets can also report `jetMotion.fringe`. A burst of nine pre-bloom
pictures inspects 256 tiles per picture in the unused alpha lane of the
existing RGB readback. Each tile uses 16 × 16 actual scene texels, alternating
scan direction between pictures. A pair must rise by at least 8 luminance
levels out of 255 above both neighbours after subtracting the difference
within the pair. At least three lines must show such a ridge on the even
grid, and at least twice the odd count plus two. `patches` counts tiles,
`ridges` counts qualifying tiles, and `peak` is their maximum contrast.
Two qualifying tiles raise one `sampled-scene-fringe` alert per episode.
A bright detail can be intentional. The sample covers part of the scene
before bloom, so a zero cannot clear the entire picture. A missing burst
has no reading. Neither measurement adds frame skips or pops.

Zoomed Jets can also report `jetMotion.bands` for wide contours before
bloom. Each sampled picture contributes 16 profiles. Their length is
the shorter scene dimension, capped at 1024 texels. Within each group
of four parallel profiles, neighbours are eight scene texels apart.
`profiles` counts all sampled profiles and `matched`
counts those showing repeated contours. `longestSpanPx` measures how far
those contours align across adjacent profiles, from 0 to 24 scene pixels
in steps of eight. An isolated match has zero span. Only these three
numbers reach the collector. A measured zero describes the samples alone.
An absent reading leaves coverage unknown. The flow itself can produce
wide contours, so this evidence has no alert or score and leaves the
two-pixel ridge detector unchanged.

Dark Glow Jets on the hyperbolic disc can report `jetMotion.ground`. Each
burst samples 120 interior points in each of nine pre-bloom pictures.
`raised` counts bursts where at least eight pictures had bright ink and a
15th-percentile luma of at least 22/255. `peak` is the highest such
percentile across all pictures. `moving` counts bursts with camera motion,
`raisedMoving` the raised subset. Two raised bursts trigger one
`sampled-scene-raised-ground` warning per episode. Dense dye can also
raise the reading. Missing coverage stays unknown, and only counts and
peak luma leave the browser.
