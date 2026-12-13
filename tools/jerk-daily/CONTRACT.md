# Contract between the parts (read this before changing any of them)

Node 20+ ES modules, no npm dependencies (Playwright only inside `lib/lab/*` and `lab/*`, loaded lazily, and only on the
mini or the laptop, never on the Intel). Every function that touches the network, a child process or the clock takes
it as an argument (`fetchImpl`, `spawnImpl`, `now`) so tests run offline. Tests: from `tools/jerk-daily`,
`node --test --test-concurrency=2 'test/*.test.mjs'` (from Node 21 on, a bare folder such as `test/` is loaded as a
module and fails with MODULE_NOT_FOUND). Orbiflow's own `npm test` (`node --test` at the root) runs them too.

**This repository is public.** Fixtures are synthetic: serials like `SERIAL-TEST-123`, UDIDs of zeros, the host
`example-host`, IPs from 192.0.2.0/24, made-up sentences for notes, no session ids, no email, no home folder. Private
values come only from `config.private`, which `loadConfig` reads from `~/.config/jerk-daily.json`.
`test/no-private.test.mjs` holds every file of the repository to that, and `lib/publish.mjs` holds the page to it
before every publish (both below).

**His devices.** A part that acts on a device (the laptop's own screen, a phone) runs only:
- the commit he approved (`labApproved` in the private file; `lib/lab/approval.mjs` `approvalCheck`, read by
  `lib/night.mjs` and again by `lib/lab/devices.mjs` `runLab`);
- from the night (`--night`, mode `night`) or on demand (`--now --device`, mode `now`, on his own message): a
  `runLab` call that names neither is refused (`NO_MODE_WHY`);
- on a device that had its attended first run (`attended/<device>.json`);
- after gates that only read, and fail closed: an answer that cannot be read means no.

No part changes a setting, wakes or unlocks a device, starts adb's server, lists his tabs, or puts an input event on a
phone. The device code is `DEVICE_PATHSPEC` in `lib/lab/approval.mjs`: this folder apart from `test/`, `fixtures/`,
`README.md`, `CONTRACT.md` and the mini's own lab files (`lab/mini-lab.sh`, `lab/mini-result.mjs`, `lab/play4x.mjs`),
plus `tools/sync-android.mjs` and the files it imports, and the page's files a device run loads into its own process
(`tools/lib/devices.mjs`, `src/signature.js`, `src/kinds.js`; `test/night.test.mjs` fails when a device run loads a
file outside the list). A change to any of it runs on no device until he approves it again.

A "day" is his day: `config.day.startHour` (03:00) to 03:00 next morning in `config.day.tz` (America/Los_Angeles).
`dayBounds(date, config) -> {fromMs, toMs}` lives in `lib/day.mjs` (shared; handles DST by computing the zone offset
for that date with Intl, never a fixed -08:00). A "night" (v3) is keyed by the local date of `ts + 12 h`, the morning
after: 00:20, 01:15 and 04:45 are one night (`lib/night.mjs` `nightKey`).

Paths: `config.data` (with `~` expanded, `config.dataDir`) is the data root. `days/<date>/` holds one day's files;
`store/` holds the raw rows; `nights/<key>/` the night's files, `attended/` the attended first runs, `now/` the
on-demand runs, and `STOP`, when it exists, stops every job.

The sections below are the contract as written for v2's stage one and stage two, with what v3 changes marked **v3**
(DESIGN-v3: the move into Orbiflow, and the overnight lab of his voice note of Fri 11 Dec 2026, 16:12). "As built in
v2" at the end records where v2's code went beyond the contract. The code and its tests are the reference.

DESIGN-v2, DESIGN-v3 and `findings/*.md` are the build briefs and studies, kept outside this repository because they
hold serials and host names; what a reader needs from them is said here and in `README.md`.

## lib/day.mjs
- `dayBounds(date, config) -> {fromMs, toMs}`; `dayOf(ms, config) -> 'YYYY-MM-DD'`; `pacific(ms, config) -> 'YYYY-MM-DD HH:MM'`;
  `addDays(date, n)`; `zonedMs`.
- `expandHome(p) -> string`; `loadConfig(path?, privatePath?) -> config` (reads config.json; sets `config.private`
  from `privatePath`, by default `~/.config/jerk-daily.json`, when present, else `{}`; `privatePath` null reads no
  private file; and sets `config.dataDir`).
- `TITLE`: "Orbiflow: the state of jerk, daily" (the page's `<title>` and h1, sheep's `--title`, the fix prompts).

## lib/pages.mjs (v3: Orbiflow and the old page)
The pages the dashboard scores, from `config.app.pages` (the headline page first) and `config.app.split`. Every other
part reads a page through this module, never `config.app.pageUrl`, `config.app.repoDir` or `config.repo` directly.
- Page: `{key, name, short, apps, repo, repoDir, builtPage, pageUrl, spaceUrl, spaceOrigin, since, sinceMs, frozen}`,
  frozen objects. `pagesOf(config)`, `primaryPage(config)`, `pageByKey(config, key)`. `config.repo` (run.mjs `--repo`)
  stands in for the headline page's `repo`. A config without `app.pages` (v2's shape) is one page, key `page`.
- `splitOf(config) -> 'page'|'one'`. `countedApps(config)`: the union of the pages' `apps` (a `pageView` carries the
  whole config's union as `app.countedApps`); `appCounted(app, config)`.
- `pageView(config, key)`: a config that describes that page alone (`app.pages` holds it only; `repo` taken off), what
  lib/builds.mjs, lib/live.mjs and lib/recheck.mjs read for one page.
- `pageOfEpisode(ep, config, owners?) -> key | 'unknown'`, in this order: the collector's `page` is the headline page's
  app; the app is the headline page's; the build is a commit of a page's repository (`owners`: Map(buildKey -> key));
  the origin is a page's `spaceOrigin` (slim keeps the key as `og`, never the origin); before the headline page's
  `since` (the second page); else `unknown`. With split `one`, every episode is the headline page's.
- `async buildOwners({config, builds, spawnImpl, resolveIdsImpl}) -> {owners, warnings}`: one `cat-file --batch-check`
  per repository, the headline page's first, only the ids still unplaced going on; a repository that cannot answer adds
  a warning.
- `classifyEpisodes(episodes, config, owners?) -> census` sets `ep.pageKey`; the census `{<key>: n, unknown: n}` counts
  episodes of a counted app. `censusWords(census)`: "pages: orbiflow 412, old 1288, unknown 0" (the telemetry step's
  run.log line).
- `addressOn(page, url)`: the page's address at a state hash.

## lib/store.mjs (stage two)
A local, append-only store of the worker's raw export rows, so that a run reads its day and the days before it from
disk, not from the worker, whose daily read budget other sessions share.
- `syncStore({config, fetchImpl, now, sinceMs?, log?}) -> {fetched, pages, skipped: null|string, readShare, cursorTs}`.
  - It first reads the budget: `/api/usage` (one row, cached 30 s), else `/api/health`.
  - Above `config.telemetry.maxReadShare` (0.9) it asks for at most `config.telemetry.pagesPastShare` pages (8; 0:
    none). When more are left it stops there, answers `skipped: 'read budget at N%'` with the `pages` and rows it took,
    and leaves the cursor as the last complete pass left it.
  - When neither endpoint answers, the budget is unknown and counts as spent: it fetches nothing and answers
    `skipped: 'read budget unknown (…)'`.
  - It pages newest first, with no offset, from the newest stored row less `overlapMin` (15). It goes back to
    `sinceMs` when the store does not reach that far.
- `readRange({config, fromMs, toMs, map?}) -> rows` (each id once; `map` slims as it reads).
- `seedStore({config, file}) -> {added, skipped, cursorTs}` (JSONL of raw rows, or the export's JSON).
- `storeStatus(config) -> {firstTs, lastTs, rows}`; `readCursor(config)`.
- Layout: `store/<date>.jsonl` (filed under his day) and `store/cursor.json` `{lastTs, idsAtLastTs, coveredFrom,
  syncedAt}`. Rows are kept as the export gives them, less `SCRUBBED_FIELDS` (`clientIp`, `clientLocation`,
  `device.ip`, `device.loc`, `device.location`).

## lib/telemetry.mjs
- `async fetchDay({date, config, fetchImpl}) -> rawEpisodes[]`: GET `${base}/api/export?format=json&window=all&sort=ts&bucketFrom=<fromMs>&bucketTo=<upper>&limit=<pageSize>`.
  - Header: `User-Agent: config.telemetry.userAgent`; Cloudflare refuses some default agents.
  - `sort=ts` answers newest first, so each next page asks for rows older than the last page's oldest plus 1 ms
    (`nextUpper`), with no offset. Rows are deduped by `id`.
  - It retries 3 times with backoff on 5xx or network errors, and throws with the status on 4xx.
- `slim(raw, config) -> SlimEpisode` and `deviceKey(raw, config) -> 'm5'|'mini'|'ipad'|'pixel10'|'pixel9'|'other'`
  (first device in `config.devices` whose `match.dev` regex matches the label and, if `match.vpAny` is set, one of the
  viewport's two numbers is in the list).
- `viewKey(ep) -> string`: `"<sig> · <print> · <chart>"`, missing parts left out (`"23∞ · chain · disc"`).
- `annotateAttended(slimEpisodes, config) -> the same array`, with `ep.attended` and `ep.hand` set.
  - Attended means a hand action in the episode, or in an episode of the same page session that ended less than 60
    seconds before it (`ATTENDED_WINDOW_MS`), and the page watched when it flushed.
  - Annotate a day together with the minute before it.
  - Each device’s `attendedQuality` holds `gradedEpisodes`, `blurryEpisodes` and `softEpisodes` on its scored basis.
    Use the worst known grade per attended episode with frames. Missing grades contribute to none of these counts.
- `basisOf(ep) -> 'handover'|'shown'`: how the page counted the episode's skips.
- `hostClass(ep) -> 'pages'|'spacesheep'|'other'`:
  - from `ep.host` (`github-pages`, `spacesheep`) or the page address;
  - `github.io` is pages; `spacesheep.dev` or `*.spacesheep.app` is spacesheep.
  - `HOSTS` lists the three.
- `aggregate(slimEpisodes, config, {date}) -> Agg` (below). Which skips count is decided here, in one function
  `countedSkips(ep)` with a comment saying why. Episodes the page marks as not shown to him, hidden tabs, and other
  artifacts are reported apart, never silently dropped.

SlimEpisode: `{id, ts, pt, dur, dev, devId, devKey, app, host, build, sig, print, chart, view, zoom, mode, act, acts,
frames, skips, counted, pops, popKinds, by, hz, drawHz, skipBy, causes, hoMax, delayMax, fid, fidGrade, ghost, ghostGrade,
anom, reason, focused, url, vp, hidden, sleep, tailSkips, sess, framed, playing}`, plus `attended` and `hand` once
annotated.
- `counted` is the skips that count.
- `url` is the page's state hash only, as the telemetry has it.
- `sess` is a hash of the session id, never the raw id.

Agg: `{date, episodes, builds: {<build>: episodes}, devices: {<devKey>: DeviceAgg}, views: [ViewAgg], excluded: {<why>: {episodes, skips, frames, label, devices}}, totals}`.

DeviceAgg, the score:
- `per1k`: counted skips per 1000 frames over the device's **attended** episodes on its `basis`; null with no attended
  frames.
- `basis`: `handover` or `shown`, the one with the most attended frames that day.
- `attended` and `unattended`: `{episodes, frames, skips, per1k}` each, on that basis.
- `smoothPct`: the share of attended episodes with no counted skip.
- `attendedSplit`: `{hand, play, other}`.
- `otherBasis`: the episodes counted on the other basis, apart, or null.
- `worstViews`, and `buildsBySkips` `[{build, episodes, frames, skips, per1k}]` (most counted skips first): over the
  attended episodes.
- `otherWindow`: `{share, per1kWith, per1kAlone, attended: {…}}`, how much was drawn while another window of the page
  also drew.
- `byHost`: `{pages, spacesheep, other}`, each `{episodes, frames, skips, per1k, topBuild: {build, share}|null}`, over the
  same attended episodes, and `sameBuild` `[{build, pages, spacesheep}]` for each build that drew at least
  `config.hostSplit.minFrames` attended frames on both hosts. The score stays `per1k`, over both hosts.

DeviceAgg, everything counted (whoever watched, on either basis): `episodes`, `frames`, `skips`, `allPer1k` (stage
one's `per1k`), `pops`, `popsPer1k`, `culprits`, `causes`, `apart`, `allSkips`, `hosts`, `builds`, `buildStats`,
`seenAs`, `firstSeen`, `lastSeen`, `firstTs`, `lastTs`, `lastBuild`.

ViewAgg: `{view, frames, perDevice: {<devKey>: {episodes, frames, skips, per1k, pops, popsPer1k, url, basis, unattended}}}`.
- Each cell holds the device's attended episodes on its basis.
- Views are ranked by attended frames, top `config.views.top`.
- A view needs `config.views.minFrames` attended frames on one configured device.

## lib/baselines.mjs (stage two)
- `computeBaselines(slimEpisodes7d, config) -> {<devKey>: {<motion>: {p50, p75, n}}}`, over attended episodes of the
  7 days **ending with** the day judged (they agree with the perf lens on 47 of 48 complaints; the 7 days before agree
  on 44).
- `motionOf(ep) -> 'drag'|'play'|'ambient'|'wheel'|'pinch'|'switch'|'surface'|'paint'|'slider'|'unfold'|'lifecycle'`.
- `caughtJerk(episodesInWindow, devKey, baselines, {slow, config}?) -> {caught: 'yes'|'partly'|'no', why}`:
  - *yes*: a jerk anomaly, or an episode standing out over its motion's 75th percentile on that device;
  - *partly*: counted skips at the device's usual rate;
  - *no*: none.

## lib/notes.mjs
- `async readNotes({date, config, spawnImpl}) -> RawNote[]`:
  - runs `<recentCheckins> --date <date> --json --max-bytes 0`, and the same for the next date;
  - keeps clips inside the day, as `{id, ts (ms), pt, text}`;
  - cleans the text as the making-of's `collect.clean_note` does (`[a|b]` → `a`, `∅` dropped, spaces folded).
- `isPageNote(note, episodes, config) -> boolean`: the note names the page, OR it uses the page's vocabulary
  (`NOTE_VOCAB`) while an episode of his overlaps `[t - beforeMin, t + afterMin]` (he had the page open).
  - Dictation spells the page's name many ways: the making-of's `NOTE_NAME`, plus the successor app's name.
- `classify(text) -> {category: 'jerk'|'visual'|'ui'|'math'|'feature'|'other', symptoms, deviceHint, viewHint, meterMissedClaim, …}`
  by rules (dictation garbles: "star" = ∗, "infinity" = ∞, "Finchel Nielsen" = the page).
- `async joinNotesFull({notes, episodes, history, config, spawnImpl, builds, baselines, visualBaselines, caughtJerk, fetch}) -> Note[]`
  (non-enumerable `warnings`). `history` is the 7 days of slim episodes before; `builds` is resolveBuilds' answer when
  the run has it.
- `joinNotes(notes, slim, config, {baselines, visualBaselines, builds, caughtJerk})`; `visualBaselines(slim, config)`.

Note: `{id, ts, pt, text, category, symptoms, hints, devKey, view, viewParts, url, build, buildLag, episodes: [ids],
caught: 'yes'|'partly'|'no'|'no-telemetry', why, meterMissedClaim, detectorBug}`.

**v3: ghosts** (DESIGN-v3 §7). The ghost family is v2's, with no new kind; what changes is what counts as a firing.
- An episode's ghost frames come from the page's mark ("N ghosts"), differenced within each session; any drop counts as
  a restart (`faceGhostCount`, `withGhosts`). Its rate is ghost frames per 1000 frames (`ghostPer1k`); an episode of
  fewer than `MIN_GHOST_FRAMES` (60) frames gives none.
- A firing of the ghost family is that rate, plus one for each ghosting anomaly kind the episode carries.
  `visualBaselines` counts the device's ordinary windows the same way, so its 75th percentile is of the same quantity.
- A ghost grade alone counts only for the note's nearest episode on the view he named, on a device that grades fewer
  than 10% of its 7-day episodes moderate or worse, and gives `partly` at most.
- `MISSED` also reads the meter as the subject ("the ghosts didn't show it", "the ghost count didn't show it").
- A note filed as `feature` with `asks-for-a-test` is a request: neither caught nor missed.
- `ghostSummary(slimEpisodes, config, {pageKey}) -> per device`: the ghosts column of the Devices tiles.
- `telemetryBlock(note, slimEpisodes, config)`: the note's REQUESTS-style block, made by Orbiflow's
  `tools/lib/notes-telemetry.mjs` (`summarize`, `formatNote`) from the local store; the fix queue carries it.

## lib/builds.mjs, lib/live.mjs, lib/recheck.mjs (stage two)
- `resolveBuilds({config, builds, spawnImpl, fetch?}) -> {<build>: {sha, short, commitTs, onMain, state, rebasedAs, commitsBehind, pageCommitsBehind, hoursBehind, subject, known, repoName?}}`.
  - `state` is `on-main`, `rebased`, `off-main` or `unknown`.
  - Non-enumerable fields: `head`, `warnings`, `graph`, `pageCommits` (the window's commits touching the headline
    page's `repoDir`; null when it names none, as Orbiflow's whole repository is its page), `otherHeads`,
    `otherGraphs`, `otherPages`.
  - `repoOf(config)` is the headline page's repository (`app.pages.orbiflow.repo`, the jobs' own clone; `--repo`
    stands in for it); `otherReposOf(config)` the other pages' (`[{key, name: short, repo, repoDir}]`). A build the
    headline page's repository does not know is looked up in each other page's in order (`pageView`). Found there, it
    is that repository's answer plus `repoName` (the page's short name), judged against that repository's main. A
    repository that cannot answer adds a warning (`"<name>: …"`) and leaves its builds unknown.
  - Git is read-only: one `git fetch origin main` per process and repository; a frozen page's repository at most once
    in his day (`<data root>/fetched.json`). A dry run passes `fetch: false`.
- `recordsBuild(subject, sha, parents?)`: the commit that records a build's bundles: "build: … bundles (<id>)",
  Orbiflow's "Stamp built Orbiflow release artifacts (<id>)", or that stamp with no id on top of the build.
- `lagBetween(resolved, build, newest) -> {commitsBehind, pageCommitsBehind, hoursBehind, basis: 'page'|'all'} | null`:
  what the newest holds and the build lacks; the hours run from the oldest such commit touching the page (all commits
  when no page folder is named) to the newest's commit.
- `inUseTable({resolved, episodes, staleHours, isLive, isAttended, devKeys}) -> {staleHours, timeline: {<repo>: [{ts, build}]}, pairs: {<build>: {<newest>: lag}}, devices: {<devKey>: {frames, staleFrames, judgedFrames, stale}}, rows: {<devKey>: {<build>: {lastTs, lag}}}}`:
  the newest live build at every moment (live = run from the copies he opens), and each attended episode judged
  against it at its own time. JSON: it goes into `builds.json` as `inUse` and needs no git afterwards.
- `lagAtFrom(table, resolved, ts, build) -> {commitsBehind, pageCommitsBehind, hoursBehind, basis, newest, stale} | null`.
- `mainHead({config, spawnImpl}) -> {sha, short, commitTs, subject}` (non-enumerable `warning`).
- `liveCopies({config, fetchImpl, spawnImpl, builds}) -> [{where: 'pages'|'spacesheep', url, build, buildTs, onMain, behindMain, pageBehindMain, known, error}]`.
  - Pages is read with an HTTP range request.
  - The spacesheep copy is read with `sheep read <space> --full`, which only reads.
- `recheckQueue({config, notes, episodes, spawnImpl, now}) -> [{noteId, noteTs, text, devKey, view, sig, print, fixCommit, fixTs, liveTs, status: 'waiting'|'re-seen'|'reopened', reSeenTs, link, reopenedBy, seeable}]`.
  - It takes the last 14 days of notes and slim episodes.
  - A fix is the first commit on main whose message cites the note. A note the message leaves open (a sentence that
    says "not built", "left to …") stays open in the whole message, even where a later line names its time again.
  - `seeable` is false for a live fix still waiting whose view no episode of the window names, on any device: only his
    look can close it. `stats.unseeable` counts them; the headline's count leaves them out.
  - `liveTs` is the first episode, on any device, whose build holds the fix; null means not live yet.
  - `link` drops `device=` and `skiplog=`.
  - Non-enumerable `stats` gives the counts, `unplaceable` and `not-live`.

## lib/lab/*.mjs
- `pickCells({episodes, notes, previous, config, date}) -> [{cell, cls, sig, print, chart, action, canonical, realUrl, devices: {<devKey>: {frames, skips, per1k}}, notes, why, cleanNights}]`
  (`lib/lab/cells.mjs`; class · print · chart · action).
- `async runLab({target, date, config, now, spawnImpl, cells, store}) -> LabResult` (the module is given `signal` and a
  spawnImpl wrapped by `abortable`: past the kind's limit every call it has going is killed and none starts after):
  `{target, machine, ranAt, build, reached, why, scenarios: [{id, view, act, frames, skips, costP50Ms, costP95Ms, pops, errors, note}], checks?, load?}`.
  - `reached: false` with `why` (locked, absent, in use, busy, held, timeout, not configured, on demand only) is shown
    gray, never as zero.
- `async gates({target, config, spawnImpl, now, store}) -> {pass, why, facts}`: every gate only reads.
- The kinds (`labKind`):
  - `mini`: the nightly lab;
  - `m5` and `pixel9`: the gated device runs, at most once per device per his day;
  - `ipad` and `pixel10`: on demand, which answers `ON_DEMAND_WHY`.

  **v3, after the reviews:** the device runs are the night's and on demand only. `routeOf` refuses a call that names
  no mode (`NO_MODE_WHY`), and `lib/lab/devices.mjs` `runLab` checks, in this order: the mode (`night` or `now`), the
  private values (`configMissing`), the `STOP` file (`STOP_WHY`), `approvalCheck` on `repoOf(config)`, the attended
  rule, then the gates. v2's once a day (`measuredToday`) is gone: the night counts its own runs, and a run on demand is
  his.

**v3** (DESIGN-v3 §4, §5, §6, §8):
- **Cells carry their pace.** `cellKey` ends in the action at its pace, `play@4` for |rate| ≥ 4 (`FAST`), else
  `play@1`; the exact rate is kept. `canonicalAddress` writes `rate=<r>&play=1` for a Play cell. `withPace(hash, rate)`,
  `paceOf`, `rateOf`, `isPlaying`.
- **The night's cells** (`playCells`, `playCellsFor(play, target, {n})`): the views his notes named (a jerk note, or a
  visual one with the `ghosting` symptom, at its nearest episode's stored address, after `safeHash`), then the views he
  used most in the last 7 days (`usedCells`: the top 3, plus each device's top one), with `rate=4&play=1` set unless the
  address was playing at its own rate. Named cells come first on every device. The laptop takes at most 6, a phone 3,
  the mini all of them before the rotation. Every address passes `safeHash`: no `skiplog`, `device`, `sync`, `repro`,
  `api` or `coi`.
- **The switches.** `labs.<device>` in the private file, `"night"`, `"on-demand"` or `"off"` (`lib/night.mjs`
  `labSwitchOf`, read fail-closed): by default the laptop and the Pixel 9 at night, the Pixel 10 on demand, the iPad off.
  `"night"` for the iPad is refused.
- **The devices** (`lib/lab/devices.mjs`, `lab/m5-run.mjs`, the phones' runner `lab/android-run.mjs`, `lab/parse.mjs`):
  - the page under test is `git show origin/main:docs/index.html` and `docs/orbiflow-coi-sw.js`; the suite run on a
    phone, `tools/sync-android.mjs` and what it imports, is read at `HEAD`, the approved commit;
  - the laptop's gates gain the lid (`AppleClamshellState`), `pmset -g assertions` (refused when a process other than
    `caffeinate` holds `PreventUserIdleDisplaySleep`, or `coreaudiod` holds an audio assertion; the lab's own Chrome
    left out by its pid) and v2's quiet gate (no episode from it in 15 minutes); its run uses his Google Chrome with a
    temporary profile, Play at ×4 for 20 s a cell, and its watcher also stops on the lid, AC lost and those assertions;
  - a phone's gates are one function by device key (`gatesAndroid(key)`): v2's, plus one `deviceLocked=` line, AC, stay
    awake, no `adb … install`, and nothing playing (`dumpsys media_session` state 3, a `dumpsys audio` player
    `started`). Its run only watches (`--do watch`, no input event), and its 2 s loop also reads the battery, the media,
    `ps` with the busy rules and adb's lists: AC lost or media is `stoppedBy: 'you'`, another tool is
    `stoppedBy: 'another-tool'`;
  - `patchSyncAndroid` also makes the injected `S.start` throw "telemetry was on" unless the page's endpoint is empty,
    and returns `ok: false` when an anchor is missing. It turns the suite's touch (`page.send('Input.dispatch…`) and
    swipe (``shAsync(`input swipe …``) calls into a throw ("jerk-daily: watch only"; `touches`, `swipes`), and puts
    `READY_STANDIN`, a read-only check of the run's own serial, in place of main's import of
    `tools/perf/bench-android.mjs` (`readies`). `RISKY` is read after the patch. `shippedSuite(files, patchedSrc)`:
    the patched suite and what it still imports (their closure), each refused when it holds anything `RISKY`;
  - each run has a folder of its own on the laptop, `runFolder(target, now, pid)` (`m5-<run>`, `android-<key>-<run>`),
    made only when it is not there (`BUSY_DIR_WHY`); the busy rules also see another lab run (`m5-run.mjs`,
    `android-run.mjs`) and a browser with a lab run's profile; `removableDir` and the clean-up match those names only;
  - adb's server is never started: the phone's gate reads `@server` first (`ADB_SERVER_UP`) and refuses without one
    (`ADB_SERVER_WHY`), and android-run refuses before any adb call;
  - `blankCollector(files, config)` takes the collector's address (`telemetry.base`) out of the phone's page copy, and
    refuses a copy that still names it;
  - `watchStop` polls `<data>/STOP` every `lab.stopPollMs` (10 s) while a runner's ssh is open, then
    `pkill -TERM -f '<folder>/<runner>'` on the laptop; the result carries `stopFile: true`;
  - android-run removes only its own adb entries (`ownEntries`: the two forwards and the reverse it made), names any
    other new entry in `errors` ("left: another tool's …"), gives `closeLeft`'s fetch a 5 s timeout, and has a last
    resort at its cap plus 60 s (`lastResort`: its own entries and its folder, exit 3);
  - m5-run's watcher and start also read screen sharing (`screensharingd`, an established connection on port 5900:
    his stop) and the panel's power state (`framebufferOn`: asleep at the start is a refusal, during the run a stop
    that is not his), and its result records `playwright`, the version of the Playwright it loaded;
  - `firstRunOf` looks in `attended/` and `nights/` as well as `days/`;
  - every scenario records `telemetry: {endpoint: '', paused: true}`, and in a Playwright context `posts` (the
    collector's ingest path is answered inside the browser; one post drops the scenario).
  - each row of `scenarios` carries what `lib/score.mjs` `play4xPanel` reads: `cell` (`cellKey`, the mini's key, so
    one row of the panel holds one view on every machine), `view`, `source` (`named`, `used`, or `default`, `cells`,
    `hash`), `hash`, `rate`, `named` `{time, noteId, devKey}`, `rank`, the counts (`frames`, `skips`, `pops`,
    `ghostFrames`, `shutterCoveredPct`, `ghostGrade`, and `costP50Ms` on the laptop), `status` in the mini's words
    (`measured`, `dropped`, `stopped`, `failed`, `not counted`) and `why`, with `act: 'play'`. `named` and `rank`
    never go to the device (`forRunner`); the devices run no rotation cells.
- **The mini** (`lib/lab/mini.mjs`, `lab/mini-lab.sh`, `lab/mini-result.mjs`): a clone of its own at
  `~/work/orbiflow-jerk-daily/orbiflow`, detached at `origin/main`, no build; clocks-sweep and play4x, then
  stepped-cost, then `tools/ratchet.mjs --jobs 4` for main's health; its result is the night's `lab-mini.json`
  (`schema` `jerk-daily/mini-lab/v2`). `runLab` takes `{night, play}` beside v2's arguments (`lib/lab/index.mjs`
  forwards both to the mini); `knobs(config)` turns `lab.mini` into the script's flags (numbers, `loadMax`, `steps`,
  `play4x.{frames, maxCases, profile, rotation}`, and `clocksOnly` for clocks-sweep's `--only`, plain words only).

## lib/night.mjs (v3)
The night's rules (DESIGN-v3 §3, §4, §8, §11). run.mjs owns the command line and the lock; this file decides.
- **Time.** `nightKey(ms, config)` (the local date of `ts + 12 h`), `nightDay(key)`, `inWindow(ms, config)` ([01:00,
  05:30) by default, `NIGHT_DEFAULTS`, `config.lab.night` may set each), `deviceFits(ms, config)` (now plus the
  devices' 25-minute limit is no later than the window's end, read at each device's own start), `windowWords`.
- **Budget.** `capMinOf(config, key)` (`lab.<key>.capMin`, else `CAP_DEFAULTS`: the laptop 12, a phone 6) and
  `countedMinOf` (the cap plus `slackMin`, 2): 30 minutes of device time a night.
- **Switches.** `labSwitchOf(config, key) -> {mode, why}`, `nightTargets(config)`, `LAB_DEFAULTS`, `NOW_DEVICES`
  (`m5`, `pixel9`, `pixel10`); the mini answers `MINI_NOW_WHY`, the iPad `IPAD_WHY` or `IPAD_NOW_WHY`.
- **Files.** `nightDir`, `stopFile`, `attendedFile`; `stopped(dataRoot)`, `stopWords`; `readNight`, `writeNight`,
  `writeLab`, `readNightLab`, `recordMini`, `nightLabs(dataRoot, date, config)` (the night after his day `date`, for
  the daily page). A `night.json` that does not parse throws: no device runs on a record that cannot be read.
- **The approved commit** (`lib/lab/approval.mjs`, which imports only node's own modules; re-exported here).
  `DEVICE_PATHSPEC`, `inDevicePathspec(rel)`, `SUITE`, `suiteImports(repo, rev)`, `devicePaths({repo, revs})`;
  `approvalCheck({repo, sha}) -> {ok, why, sha, short, files, head}` (`git diff --quiet <labApproved> HEAD -- <device
  paths>`; no `labApproved`, a value that is not a commit id, or a diff, refuses every device with the sha in the
  words); `mainDiffers` (the page's "main has moved on" line); `approvalDiff({repo, from, to})` (`--approve-lab`'s
  print); `writeApproval(privateFile, sha, nowMs)` (keeps every other key; only `--approve-lab --yes`).
- **The attended rule.** `attendedOk(dataRoot, key)`, `attendedVerdict(result, {key, config})` (reached, every cell a
  result, a context of the run's own or the approved own profile, every named tab closed), `writeAttended`,
  `ATTENDED_WHY`.
- **The self-test.** `runSelfTest({repo, node, files, timeoutMs})`: `SELFTEST_FILES` with `--test-concurrency=1`, once
  a night for the checked-out commit (`nights/<key>/selftest.json`); a failure, or a change it leaves in the checkout,
  refuses every device (`SELFTEST_WHY`).
- **Signs of him.** `judgeEpisodes({episodes, config, nowMs, firstStartAt, runs, quietMin, echoMin, handFreeEndsNight})`:
  an episode with a hand action from any device since the night's first device start ends the night; one without
  refuses its own device only ("an Orbiflow page is open and sending on …"); the lab's echo (no hand action, the device
  it ran on, inside that run's window plus `echoMin`) is ignored. `stopKind(result)`: `'you'` ends the night,
  `'another-tool'` that device's night. `isRun(result)`: a refused gate is not a run.
- **The runs.** `nightRound(o) -> {code, key, round, ran, refused, wouldRun, skipped}`: one round, the rules in the
  order of the file's head (the approved commit, the attended run, the hold, the 05:30 fit, the budget, the self-test,
  the store's reach, the signs of him, then `runLab`). A laptop at rest is left alone for the rest of the night
  (`laptopRestOf(key, why)`: the display asleep rests the laptop's own run, no answer rests every device;
  `laptopRestWords`). `nowRun(o)`: the same rules, on his own message only, never counted toward the night; outside
  the window it needs `attended` (`OUTSIDE_WINDOW_WHY`), and a hand action on any device in the last 15 minutes
  refuses it without `attended`; a passing `attended` run writes `attended/<key>.json`. A dry run reads everything and
  writes nothing.

## lab/play4x.mjs (v3)
Play at ×4 in headless Chrome, read on the page's own meters (DESIGN-v3 §6c, §7, §8).
- `node play4x.mjs --repo <orbiflow> --spec cases.json --rotation --night <key> --out play4x.json`: the night on the
  mini, the given cells first, then the rotation. `--device <id> --hash '<h>' [--rate 4] [--frames 150]`: one address
  at one of his screens, the size from Orbiflow's `tools/lib/devices.mjs`; an iPad id says that it is Chromium at the
  iPad's size. `--size-of <id>`, `--plan --night <key> --prints a,b,c` (no browser).
- Each case: a fresh context, the page on 127.0.0.1 loaded without `play=1`, the endpoint read as `''` and the log
  paused, the pace set with `orbiflow.path.set({rate})` and Play started with `orbiflow.goOn(true)`, the meters reset,
  then `FRAMES` (150) frames: the top line's ghosts, the meter's record (moving frames, `shutterCoveredPct`, the worst
  step and grade), pops, `blurInfo().blurActive`, `perf.summary()`. One post to the collector's ingest path drops the
  case.
- The rotation (`planRotation`): `ceil(prints / NIGHTS)` prints of `orbiflow.state().prints` a night, each in every
  chart of its kind from the page's own chart lists, one catalogue surface of each kind a night; statuses `measured`,
  `not offered`, `replaced by the page`, `failed` (with the reason). No list of prints or charts is held here.
- Output: JSON (`SCHEMA` `jerk-daily/play4x/v1`), written again after every case, and one line per case. Exit 0; 1
  when a case failed (more than `GHOSTS_OK` (2) ghosts, a pop, Play that did not start, an error, telemetry); 2 for a
  wrong call or no browser. Imported as Playwright (`PLAYWRIGHT_MJS`), it answers the ingest path in every context
  another tool opens.

## lib/score.mjs
- `score({date, agg, notes, labs, history, config, now, builds, head, live, recheck, cells, inUse}) -> Summary`. The
  stage-two inputs are optional; one left out (null) is said on the page as not computed, never as nothing found.
  `inUse` is lib/builds.mjs's `inUseTable`: given, the stale share per device, each tile row's stale tag (at the
  build's last use on the device) and each note's lag (`useLag`, at its time) are judged against the newest live build
  then; without it, against main's head (`lagOf`).
- `withUse(lag, use)` lays a lag at the time of use over `lagOf`'s answer (`ref: 'newest'`); `lagWords` then says
  "N page commits / H h behind the newest build then". Another page's build says whose: the page's `short`, then
  "main's head" or how far behind its own main.
- `fixQueue(summary, config) -> FixItem[]`: `{rank, title, devKey, view, evidence, prompt}`. The `prompt` is a
  paste-ready instruction for an agent session: what, where, the exact page address, the evidence, how to verify on
  the device, and a link back to the note it answers.
- `rollHistory(history, summary) -> history` (keep 60 days). The aggregate, summary and history day carry
  `attendedWindowMs`. Live trends and regressions compare days with the same window. Unstamped attended
  days used five minutes. Older results remain in the daily table.

Summary: `{date, generatedAt, episodes, builds, devices: {<devKey>: DeviceSummary}, views, notes, blindSpots, regressions, fixQueue, excluded, pages, labs, labPrev, recheck, live, main, cells, requests, play4x, leak, telemetry, run}` (v3 adds `pages`, `requests`, `play4x` and `leak`).
- `builds`: `{live, tested, resolved, staleHours, stale: {<devKey>: share}, offMain, staleNotes, staleRef: 'newest'|'main'}`.
- `notes`: `{count, byCategory, caught, missed, detector, items: Note[]}`.
- `main`: `{head, failing, total, prevFailing, prevDate, change, newFailures, fixed, failingNames, build, ranAt, machine, measured, why, ratchet}`;
  `ratchet` (v3, `ratchetOfLab`) is the mini's ratchet verdict, or `{ran: false, why}`, or null (see "As built in v3").
- `telemetry`: `{syncedAt, newestTs, complete, through, store}`: how far the store reached.
- `run`: how each step went (`steps`, `failures`, `publish`, `store`, `mode`).

DeviceSummary: `{label, short, target, live: DeviceAgg|null, lab: LabResult|null, verdict, why, trend, per1k, frames, skips, scope, source, basis, attended, unattended, otherWindow, buildsBySkips, byHost, pageRows, offMain, labMode, labCost, ghosts}`
(v3: `ghosts` `{per1k, read, ghostFrames, frames, grade, gradedShare, target, verdict}` or null; `pageRows`, the other
pages' rows).
- `scope` is `attended`, or `all` for a stage-one DeviceAgg, labelled "every episode".
- `source` is `live` or `lab`.
- `basis` is the skip basis: `handover`, `shown` or `mixed`.

Verdict rule per device:
- *gray*: no live data and no lab result;
- *green*: `per1k` ≤ `target.greenPer1k`, and no note of the day on that device says jerk;
- *red*: `per1k` > `target.redPer1k`, or a jerk note on that device was missed by the instruments;
- *amber*: otherwise.

`why` says which rule fired, in words.

History: `{days: [{date, scope, devices: {<devKey>: {per1k, frames, verdict, scope, source, basis}}, notes: {count, missed}, views, main?: {failing, total, build, names}, labs?: {<target>: {build, costs: {<scenario>: {p50, p95}}}}, recheck?}]}`.

**v3** (DESIGN-v3 §7, §10):
- **Ghosts.** `ghostTargetOf(config, key)` (`devices[].ghostTarget` `[green, red]`, else `GHOST_TARGETS`: the laptop
  `[0, 2]`, the others `[5, 20]`, provisional, his to set), `ghostBand`.
- **The night.** `play4xPanel(night, config)`: rows the cells (named first, with the note's time; then the most used;
  then the rotation), columns `PLAY4X_COLUMNS` (`m5`, `pixel9`, `pixel10`, `mini`); a cell has ghost frames out of
  frames, pops, skips (never the mini's), the shutter's share and ms per frame; a device not reached has its gate's
  words and what he could set (`labNeeds`). `nightRuns(night, config)`; `leakCheck({episodes, runs, firstStart})`: an
  episode since the night's first lab start from a host other than GitHub Pages or spacesheep is a leak; one from the
  device that ran, inside its run's window, is listed, not flagged.
- **The fix queue's prompts point at Orbiflow.** The note first (his words and time), its `REQUESTS.md` entry
  (`requestsIndex`, `requestFor`) or the instruction to write one with its telemetry block first, the block itself,
  Orbiflow's address of his view. Every path is `toolPath(dir, …)` (`node tools/…`). **No prompt sends a session to
  his devices:** a phone only through `run.mjs --now --device <key> --hash`, or `lab/play4x.mjs --device pixel-9|pixel-10
  --hash` on the mini; the iPad by a replay at `--device ipad-chrome` on the mini, said to be Chromium; the laptop
  headless on the mini only; no prompt names `bench-ios`, `bench-safari`, `bench-android`, `--headed`, `--safari`,
  `sync-vs-screen` or `sync-android`. `RULES` says: never run a tool on his devices yourself; the lab's on-demand run is
  the one way, and it refuses while he is using the device. The build step names Orbiflow's ratchet and the
  `Checks:` and `Answers:` lines.
- **The summary's v3 shapes**, as a real day has them: `play4x` `{key, columns: [{key, label, short, headless, reached,
  ran, why, needs, ranAt, build, stoppedBy, cells}], rows: [{key, view, hash, rate, source, named, used, cells:
  {<devKey>: {frames, ghostFrames, ghostPer1k, pops, skips, shutterPct, msPerFrame, grade, status, why?, errors}}}],
  sweep: {line, fails, ran, why?}, approval?, selftest?, ended?}`; `leak` `{firstStart, checked, leaks, listed, ok,
  through}` or null; `views[i].perDevice[k].ghost`, the tiles' `ghosts` shape; `requests`, the REQUESTS.md index
  `[{date, hm, rangeTo, heading, slug, spoken}]`; a note's `telemetry` (its block) and `request: true` (a note that
  asks for a test to be built: neither caught nor missed), which `notes.requests` counts.

## lib/page.mjs
- `renderPage({summary, history, config}) -> html`: one self-contained file.
  - Inline CSS and SVG, data inline, no external loads (spacesheep's CSP is default-src 'self').
  - Light and dark (prefers-color-scheme), readable at 390 px.
  - House style: every section has `data-ss-id`, border radius ≤ 8 px, no cards with a coloured stripe on one side,
    colour never the only carrier of meaning (each verdict also in words).
- The sections, in order: `devices`, `recheck`, `noticed`, `fixes`, `builds`, `main`, `cells`, `views`, `lab`,
  `trend`, `unseen` (v3: `play4x` after `devices`).
- `headline(summary) -> string`: one line for other pages to quote.

- **v3:** the Devices tiles gain a ghosts column beside the skips, and the night's line for each device (what ran, or
  the first gate that refused it, in words, and what he could set); Views × devices shows skips and ghosts; a "Play at
  4x" panel shows the night (`play4xPanel`), with clocks-sweep's last line and FAIL lines, the leak check ("lab copies
  sent nothing tonight", or the leaking ids in red) and, when main's device code moved on since the approved commit,
  a line that says so; Main's health is the ratchet's. The page writes no home folder, serial or private host name:
  the publish refuses one (below).

## lib/publish.mjs
- `publish(outFile, config, {dryRun, spawnImpl, headline, privateValues, home}) -> {published, dryRun, action:
  'create'|'update'|null, command, ifNew, url, sha, tier, why, output, scan: {keys, skipped}, refused?: 'private',
  leaks?: [{where, line, key}]}`.
  1. **The scan, before anything runs, a dry run included.** `privateNeedles(privateValues ?? config.private, {home,
     page: true})` over the page and the words sent with it (`publishLeaks`). A hit returns `refused: 'private'` with the
     leaks (file:line and key path, never the value) and spawns nothing, not even `sheep info`. `scan` names the keys
     looked for and those skipped as too short.
  2. `sheep info <space> --json --max-bytes 0`. When it cannot tell, nothing is sent.
  3. An update, only to a space `sheep info` says is private: `--space <space> --private --as-rendered --name
     '<headline>' --background` (`--background` unless `config.publish.background` is false). On an update `--private`
     is the tier sheep expects, so sheep re-checks the live tier itself and sends nothing if it differs.
  4. The first time: `--new --slug <space> --title … --private --as-rendered --name …`, never background.
  - `--private` is on every publish: a `config.publish.tier` other than `private` is refused. Never `--scrub-ok`:
    `refusedArgv(argv)` checks every publish command before it is spawned and allows only `--new --private
    --as-rendered --background --json` and `--slug --title --description --emoji --name --space` with a value that does
    not start with `-`. `commands()` throws on a space that starts with `-`, and strips leading dashes from the words.
- The scan's parts, shared with `test/no-private.test.mjs`:
  - `privateNeedles(priv, {home, min, page}) -> {needles: [{key, kind: 'literal'|'pattern', value|re}], skipped: [{key,
    why}]}`: the values of `hosts.*`, `devices.*.adbSerial`, `devices.*.udid` and `refuse[]` (patterns, flags `giu`; one
    that does not compile is looked for as written; one that matches the empty string is skipped) that are at least
    `MIN_PRIVATE_LEN` (6) characters long, `hostSplit.study.url` (not for the page, which may link it), the home folder,
    and any other home folder a path of the private file names. Keys that start with `_` are comments.
  - `scanText(text, needles) -> [{line, key}]`; `scanBuffer(buf, needles)` (a NUL in the first 8 KB: binary, searched
    as latin1); `scanFiles(root, files, needles, {allow}) -> {hits: [{file, line, key, allowed}], scanned}` (regular
    files only, symlinks skipped).
  - `KNOWN_LEAKS`, `allowedLeak(file, key)`: the leaks the scan excuses, each for one key in one file; none since
    Sat 12 Dec 2026 (until then the iPad UDIDs of `tools/perf/bench-ios.mjs` and `tools/perf/bench-safari.mjs`).
    Nothing under `OWN_TREE` (`tools/jerk-daily/`) is ever allowed.
  - `leakWords(leaks)`: "index.html:12 devices.pixel9.adbSerial, …".

## run.mjs
`node run.mjs [--date YYYY-MM-DD] [--steps store,telemetry,builds,notes,live,recheck,cells,lab,score,page,publish] [--dry-run] [--no-publish] [--fixtures DIR] [--data DIR] [--config FILE] [--repo DIR] [--seed FILE]`

**v3, the modes** (`MODES`): the daily run (06:05; its lab step reads the night's files, copies them into the day's
folder, and runs nothing on a machine); `--mini-lab` (00:20; `MINI_LAB_STEPS`: store, telemetry, builds, notes, cells,
then the mini's lab into `nights/<key>/`; no page); `--night` (a round, `lib/night.mjs` `nightRound`; a held
`run.lock` exits 0 and writes nothing); `--now --device <key> [--hash H] [--attended]` (`nowRun`); `--approve-lab
[--sha SHA] [--yes]` (prints `approvalDiff`; writes `labApproved` only with `--yes`). v2's `--devices-only` and
`--if-idle` are refused as gone. A call with any dependency injected reads no private file unless `deps.privatePath`
names one.

The publish step: a refused or failed publish (`!res.published`) is a failed step with `res.why`, a dry run's leak
included; a clean dry run says what it would run.

It writes:
- `days/<date>/{telemetry.jsonl, agg.json, baselines.json, ghosts.json, builds.json, notes.json, live.json, recheck.json, cells.json, lab-<target>.json, leak.json, summary.json, fix-queue.md}`;
- `history.json`, `cells.json` (the carried cells), `sync.json`, `store/`;
- v3: `nights/<key>/{night.json, lab-<device>.json, lab-mini.json, selftest.json}`, `attended/<device>.json`,
  `now/<YYYY-MM-DDTHHMM>-<device>.json`;
- `days/<date>/index.html` (the day's page, as last rendered), `out/index.html` and `out/headline.txt`;
- and it appends to `run.log` (a dry `--night` or `--now` does not: it writes nothing at all).

The default date is yesterday's day if run before 12:00, else today's day so far.

## launchd/ (v3)
Three agents on the Intel, rendered by `launchd/install.sh` from templates that hold no home path (`@HOME@`, `@REPO@`,
`@NODE@`, `@DATA@`): `com.yaroslavvb.orbiflow-jerk-daily-mini` (00:20, `run-job.sh mini-lab`),
`com.yaroslavvb.orbiflow-jerk-daily-night` (01:15, 01:45 … 04:45, `run-job.sh night`) and
`com.yaroslavvb.orbiflow-jerk-daily` (06:05, `run-job.sh daily`); nice 10, low-priority IO, not run at load, logs to
the data root's `run.log`.
- The agents run `@DATA@/bin/run-job.sh`, the copy `install.sh --load` made from `origin/main`, with `JD_REPO=@REPO@`
  in their environment: no checkout rewrites the script that picks the night's commit.
- `run-job.sh <mode>` works in `JD_REPO` (else the checkout it sits in), which must be the jobs' own clone (marked
  `git config jerkdaily.jobs true`, not a linked worktree), and never pulls: the `STOP` file → exit 0; `git status
  --porcelain` not empty → "the jobs' clone has changes: not run", exit 0; the data root's `run.lock`, taken before
  anything changes in the clone (held by a live run → exit 0); `git fetch -q origin` (a failure goes on with the last
  fetched `origin/main`); `night` checks out `labApproved` detached (none: "no approved lab commit: no device round",
  exit 0), `mini-lab` and `daily` check out `origin/main` detached; then `node tools/jerk-daily/run.mjs` with
  `--mini-lab`, `--night`, or, for `daily`, `--date` his last whole day. Its body is a function called on its last
  line, since a checkout may rewrite the file bash is reading. It commits nothing.
- `install.sh` clones Orbiflow into `~/git/orbiflow-jerk-daily` when the folder is missing, and stops on anything but a
  clean clone of it (`JD_CLONE`, for the tests, is refused unless the folder is named `orbiflow-jerk-daily` or
  `JD_TEST=1`); it stages `origin/main`'s `run-job.sh` and the rendered agents in `<data>/launchd/`, which launchd never
  reads, and lints them. Only `--load` copies `run-job.sh` to `<data>/bin/`, the agents to `~/Library/LaunchAgents/`,
  and runs `launchctl bootstrap`. `uninstall.sh` boots out the three and removes their files, staged and installed,
  and leaves the clone and the data.

## test/no-private.test.mjs (v3)
The private-value check (DESIGN-v3 §9). It reads `~/.config/jerk-daily.json` and skips where there is none (run it on
the Intel). It lists every file of the repository (`git ls-files --cached --others --exclude-standard`, so a new file
counts before its first commit), scans each with `lib/publish.mjs`'s `privateNeedles` and `scanFiles`, and fails on
any hit that `KNOWN_LEAKS` does not allow, naming file:line and the key path only. Its other tests run the same scan
and the publish's refusals on synthetic values.

## As built in v3 (integration, Fri 11 Dec 2026)
What the integration wired between the v3 parts, beyond what each part's section says.
- **telemetry → notes.** `slim` keeps the top line as `face` (the store's `markFace`), `start` (`episodeStartTs`) and
  `canvasPx`. `withGhosts` differences `face`'s "N ghosts" within a session; `telemetryBlock` reads `start`, `canvasPx`
  and `zoom`.
- **run.mjs, the telemetry step.** Also `ghostSummary` over the 7 days to the day's end, of the headline page's
  episodes (`pageKey` = `primaryPage(config).key`), into `days/<date>/ghosts.json` `{date, days: 7, page, ghosts}`; the
  score step reads it (or this run's).
- **run.mjs, the cells step.** Also `playCells({episodes: the 7 days to the day's end plus the note pad, notes, config,
  date, toMs})`, kept as `play` beside `cells` in `days/<date>/cells.json` and in the root `cells.json` (not in a dry
  run). Its line: "Play at x4: N named, M most used[, K named notes without an address]". The mini reads it through
  `playOf`, the devices through `playCellsFor(play, target)`.
- **run.mjs, `--mini-lab`.** A night the mini has measured already (`nights/<key>/lab-mini.json` with `reached: true`)
  is kept: no run, and `recordMini` never writes its "measured already" answer over it. `runLab` gets `night: key` and
  the cells step's `play`.
- **run.mjs, the daily lab step.** For each target: the night after the day (`nights/<date+1>/lab-<target>.json`) when
  it reached; else his day's newest on-demand run that reached it (`now/`, marked `onDemand: true`); else what the
  day's folder holds when v3 made it (`isV3Lab`: a lab with `night`, or `onDemand`; v2's results of the old page are
  never kept); else the night's refusal; else a hold written for the day (kept in its file, shown after `gapWords`
  when no night ran); else `gapWords`. Then the leak
  check (`leakOf`): null without a night; `{ok: null, …}` when no lab copy started; null when the store does not reach
  the night's first lab start; else `leakCheck` over the store's rows from that start to the earlier of the store's
  reach and 06:00 of the night's date, with `through` (how far it read). Kept in `days/<date>/leak.json`, not in a dry
  run.
- **run.mjs, the score step.** `score({…, night, ghosts, leak, requests})`: `requests` is `REQUESTS.md` at
  `origin/main` of the headline page's checkout (`git show`), null without git.
- **run.log.** A dry `--night` or `--now` prints its lines and appends nothing.
- **lib/score.mjs.** `ratchetOfLab(r)`: `{ran: true, complete, whole, sectionsRan, sectionsListed, total, failed,
  freshCount, fresh: [{section, what}] (60 at most), known, mendedCount, goneCount, flakyOnce (a count), baseline:
  {count, at, build}, partialFresh, why}`, `{ran: false, why}`, or null; read from the mini's `checks.ratchet`, else its
  `ratchet`. A mini that ran but gave no count says its `checks.why`. `labNeeds` gains `jobs` ("no night round ran (the
  jobs did not run: …)"), read before `in-use`, whose `/asleep/` would take the Intel's sleep for the device's.
- **lib/page.mjs.** Main's health: the ratchet's whole run is the lede; its new failures by name, what passes now, or
  why it judged nothing; the headline's "main N failing, K new". A lab run he asked for says so ("lab (on demand): …",
  "on demand, not the night's"). The leak line says how far it read. The masker writes any home folder
  (a Mac's under Users, a Linux box's under home) as `~`, besides the private values.
- **lib/day.mjs.** `parsePrivate(file)`: a private file that does not parse throws with its name (home as `~`) and
  line, never its text.
- **lib/night.mjs.** `DEVICE_PATHSPEC` (in `lib/lab/approval.mjs` since the reviews) also leaves out `lab/mini-lab.sh`, `lab/mini-result.mjs` and `lab/play4x.mjs`
  (only the mini runs them; no device module imports them; `lib/lab/mini.mjs` stays in, since `lib/lab/devices.mjs`
  imports it). The switches and their words (`LAB_DEFAULTS`, `IPAD_WHY`, `IPAD_NOW_WHY`, `ON_DEMAND_NIGHT_WHY`,
  `labSwitchOf`) come from `lib/lab/index.mjs`, one source. `SELFTEST_FILES` stays android, lab and night: the mini's
  tests are left out, so that a fault in a file only the mini runs cannot refuse every device's night. The words speak
  to him ("until you approve one", "with you there", "your decision 10"). `gapWords(config, key, night)`: a
  `night.json` with no round in it (the mini's alone: `recordMini` writes it at 00:20) is the jobs' gap, "no night
  round ran (the jobs did not run: …)", like no night at all; "no night round reached it" only after a round ran. The
  integration's smoke run found it: the page had said "no night round reached it" and set nothing.
- **lib/score.mjs `play4xPanel`.** Two named scenarios of one cell from two notes (`named.noteId`) keep a row each,
  both keyed by the cell; a scenario with no note lines up by cell, and a device's two addresses of one cell are still
  added together (mini.md item 6).
- **config.json.** v2's `lab.mini.publishFirstAfterMin` is gone (the mini is a job of its own at 00:20, and the page at
  06:05 reads its file); `lab._deviceRuns` and `lab._nightly` say what the switches do now.
- **fixtures/day.** Every row has a `markFace` with a running ghost count per session (`make.mjs` `faceOf`, drawn
  without `rand()`, so every other value stayed): the afternoon's severe chain sitting on the Pixel 10 (played, not
  attended, so not counted) and its evening Jets, dragged, with ghosts on 6 % of its frames.

## As built in v2, stage one (integration, Fri 11 Dec 2026)
- **telemetry**:
  - `countedSkips(ep, config) -> {counted, apart: {<why>: skips}, whole: <why>|null}`, with the reasons in
    `EXCLUDED_WHY` (`other-app`, `local`, `asleep`, `hiding`). An unfocused episode counts.
  - Pass the date to `aggregate`, or an empty day comes back with `date: null`.
  - A device with no counted episode is absent, and rates are null with no frames.
  - `focused` is null when unknown. A page holds at most 1000 rows, the worker's cap.
- **notes**: `joinNotes` applies `isPageNote` itself. Joins:
  - an episode's span counts by its last `config.notes.maxSpanMin` minutes (10; 0 or null for all of it);
  - only his devices speak for a note (config.devices, plus label regexes in the optional `config.notes.hisDev`);
  - a device he named that sent nothing keeps the note, as `no-telemetry`.

  A joined note's `view` spells the mirror as the telemetry does (`*`); a `no-telemetry` note's view is his dictated
  hint, with `∗`.
- **score**: `score({..., now})`.
  - A FixItem's `evidence` is a list of strings, and it also carries `kind`, `also`, `noteIds`, `episodes`, `url`,
    `address` and `build`.
  - An optional `config.score` overrides the thresholds.
  - `fixQueueMarkdown(summary)` writes fix-queue.md.
- **page**: before rendering, every string of the day's data has sheep's refusal words elided (`maskRefused`), so the
  publish step is not refused for a word in a note.
  - sheep's NDA mark is a private host name: its pattern goes in `~/.config/jerk-daily.json` as
    `"refuse": ["<regex>"]` (`config.private.refuse`), never in this repository.
  - A data step that failed (`summary.run.failures`) shows at the top, in the headline, in the section it would have
    filled, and under "What it could not see today".
- **config**: the device patterns are anchored (`^macOS .*· M5 Max$`, `^Pixel 10 Pro XL\b`, `^Pixel 9 Pro XL\b`),
  because other people's M5, M5 Pro, Pixel 10 Pro and Pixel 9 Pro open the public page too.

## As built in v2, stage two (integration, Fri 11 Dec 2026)

### run.mjs

**The steps, in order:** store → telemetry → builds → notes → live → recheck → cells → lab → score → page → publish.
- **telemetry** reads the store (no network): the 14 days before the day to 15 minutes after it, slimmed as they are
  read and marked attended in one pass (a day the store does not hold is read from its `telemetry.jsonl`). It
  writes:
  - `telemetry.jsonl`: the day's episodes, already marked, so notes and recheck use the same flags;
  - `agg.json`;
  - `baselines.json`: the 7 days ending with the day.
- **telemetry** also places every episode of the window on its page (lib/pages.mjs, git's `cat-file` once per page's
  repository; none in a fixture run) and says the census in run.log (`pages: orbiflow N, old M, unknown K`). With
  split `page`, `agg.json` has the headline page's devices and views, and `agg.pages` = `{split, head, census, rows}`:
  `rows.<key>.devices.<devKey>` the other page's attended rate by host, `rows.<key>.recent.<devKey>` its last episode
  in the 7 days to the day's end (the tile shows a row while it has one).
- **builds** resolves every build of the day and of the re-check window, plus main's head, and the other pages'
  builds through their own repositories. It writes `builds.json` with `head`, `otherHeads`, `resolved`, `warnings` and `inUse` (the
  in-use table; live = an episode whose host is Pages or spacesheep). **live** reuses that answer.
- **notes** gets the 7 days before as `history`, and the day's builds.
- **recheck** gets 14 days of notes and episodes: one queue per page (`pageView`), each with that page's own episodes
  (all of them with split `one`), merged by `mergeQueues` (a note kept once, the first page's item).
- **cells** writes `days/<date>/cells.json` and the carried `cells.json` at the root. A dry run writes no root file.

**Modes.**
- *daily*: every step asked for. The lab is `mini` only (when `config.lab.nightly` is not false).
- *devices-only* (v2; gone in v3, where the device runs are the night's and on demand):
  1. It syncs the store about once an hour (`SYNC_EVERY_MIN`, due 5 min early by `SYNC_SLACK_MIN`, so the run on the hour
     finds the last hour's sync due). `sync.json` records each attempt.
  2. Without `--date`, it makes again the last full day whose store or telemetry step had failed, once the store
     reaches the end of that day (*repair*).
  3. It runs the lab for `m5` and `pixel9`, each at most once per his day, gates first (when `config.lab.deviceRuns`
     is not false).
  4. It re-scores, re-renders and republishes only when one was newly measured.
- `--if-idle` reads the idle check from the store, never from the worker.

**The mini's lab and the page.** When the mini's lab is not done `config.lab.mini.publishFirstAfterMin` (30) minutes
after it started, the page goes out without it. It goes out again when the lab ends.

**Failures.**
- A store sync that fails or is skipped is a failed step, but the telemetry is still read from the store. The page
  says how far the store reaches (`summary.telemetry`).
- A re-run whose data step fails (telemetry, builds, notes, live, recheck, cells), on a day whose earlier summary did
  not have that failure, keeps that summary, fix queue and history entry. Nothing is re-scored or republished.

**Flags:** `--repo DIR` (the headline page's builds from another checkout), `--seed FILE` (import a saved export into
the store first).

### The parts
- **store**: raw rows are stored, less the scrubbed address fields: about 15 to 20 MB a day. The worker's budget day
  is UTC, resetting at 16:00 Pacific.
- **telemetry**:
  - `per1k` changed meaning: it is the attended rate, and stage one's rate is `allPer1k`.
  - DeviceAgg's `basis` is the skip basis; the summary's `source` says live or lab.
  - `byHost` counts episodes with host `local` in no host, since they are set apart as a whole.
  - slim keeps `fidGrade`, the top bar's grade, which the notes' visual check reads.
- **notes**:
  - A note in which he says the meter missed what he saw is always `no`, never `partly`, and is marked `detectorBug`.
    A claim needs a word about the meter.
  - Caught rules: a jerk against the device's 7-day baselines (`caughtJerk`); a visual complaint against each detector
    family's base rate on that device, and the top bar's grade.
  - The device for a note: one he was there for first, then the device of the view he named, then the nearest.
- **builds**:
  - A build of a session's branch that main holds under another sha is `rebased`. It counts as main's code: it can be
    stale, but never "not on main".
  - The commit that records a build's own bundles is not counted as behind.
  - Orbiflow (its own repository since Fri 11 Dec 2026; app `cut` until `161e072`, `orbiflow` since) reports to the
    same telemetry as the old page: 5 of 11 Dec's 15 builds, 16.6% of the attended frames from 12:06. v3 makes it the
    headline page, and the old page the other one (`app.pages`).
  - Stale is judged at the time of use (the in-use table): on 11 Dec, 4% of the M5's use and 0% of the iPad's, and 1
    note, where main's evening head said 83%, 83% and 31 notes.
- **recheck**:
  - *reopened* is stricter than "a later note names the view". It needs the same device and view, the same category,
    and two distinctive words in common. On 27 Nov – 11 Dec this gave 0 reopens; the loose rule gave 14, all about
    other matters.
  - The headline's "fixes wait for your look" counts only fixes with a `liveTs` (`recheckCounts`). The page shows the
    rest as "not live yet" (`recheckNotLive`).
- **cells**:
  - The ranking is the sum of attended-skip shares plus 4 × the cell's share of the day's jerk and visual notes, so on a
    quiet day one note outranks a hot cell.
  - Carried cells stay until they run clean.
  - The root `cells.json` may hold a `seed` (the coverage lens's top 24 of 11 Dec), which `cellsForDevice` merges in.
- **lab**:
  - *The mini.* Its result is `costOnly` and `headless`; its scenarios have null `frames`, `skips` and `pops`, and
    `costP50Ms` is the script p50 plus the GPU p50 (`stepped-cost.mjs`).
    - `checks`: `{failing, total, passed, unjudged, failingNames, prevFailing, prevFailingNames, prevDate, newFailing, fixed, sections, unplaced, complete, timedOut, seconds, why}`.
    - `load`: `{first, before, after, waitedMin, stillHigh}`.
    - It runs in a sparse worktree of its own (`lab/mini-lab.sh`). The time limit is 52 minutes, including a load wait
      of up to 15 and `check.mjs` capped at 25. (In v3: the lab's own clone, no build, and the ratchet's whole run
      capped at 25 in place of `check.mjs`; see `lib/lab/*.mjs`, "The mini".)
  - *The M5 and the Pixel 9.* `gatesM5` and `gatesPixel9` always run the busy check (`busyM5`, `busyPixel9`; in v3
    `gatesAndroid(key)` and `busyAndroid(key)`, the old names kept as aliases), with the reading in `facts.busy`.
    A hit gives `busy: another run is using it (<names, no paths>)`.
    - The first M5 run ever is a smoke run (`config.lab.m5.firstRun`: 3 cells, short holds); its result carries `smoke`.
    - A lab file with `reached: false` and a `held` object (written by hand, as on 11 Dec while another session tested
      both devices) holds that device for the day: a devices-only run leaves it alone, whatever the gates say.
- **score**: the per-device `byHost` passes through to the summary. History rows keep the scope, source and basis,
  main's failing count and names, lab costs per trace, and re-check counts.
- **page**:
  - Each device tile shows its two hosts side by side when both drew at least `config.hostSplit.minFrames` (600)
    attended frames, with the link `hostSplit.study` of the private file (when spacesheep is the higher; until the
    fixes after review it was `config.hostSplit.study`), and says whether the two hosts ran the same build.
  - Long lists fold: the re-check queue keeps open what was reopened and the 8 newest live fixes waiting; notes no
    instrument measures fold under their count; cells past the 12th fold; notes on old builds are listed without
    his words again. On 10 Dec this took the page from 61,824 to 26,559 px at 390 px wide.
  - "Builds and copies" names each live copy's host.
  - The re-check section says 14 days.
- **publish**: an update passes `--background` (a scheduled refresh does not move the space in his Recent list; his
  rule of 25 Oct 2026). `config.publish.background: false` turns it off.
- **config**: the targets are M5 0/2, mini 1/5, iPad 2/5, Pixel 10 10/15, Pixel 9 5/8. Other keys:
  - `telemetry.maxReadShare` 0.9, `telemetry.pagesPastShare` 8;
  - `lab.nightly` and `lab.deviceRuns` (switches);
  - `lab.mini` `{traceCount, repeats, jobs, publishFirstAfterMin}`, `lab.m5` `{cells, capMin, idleMin, firstRun}` and
    `lab.pixel9` `{capMin, idleMin, quietMin}`;
  - `hostSplit`, `score` `{staleHours, offMainShare}` and `repo`.

  The private config must name `m5.node`: there is no default path.

## As built in v2, after review (Fri 11 Dec 2026)
Two reviews (safety, correctness) of stage two; what changed:
- **recheck**: a note a fix commit leaves open stays open in the whole message (`citationsOf`'s `openKeys`). A live fix
  whose view no episode names is `seeable: false` and counted apart (`recheckUnseeable`), never in the headline. Re-runs
  after the fixes: 10 Dec "fixes wait for your look" 27 → 25 (one open note dropped, one item now "cannot be re-seen")
  and re-seen 27 → 26; 11 Dec 38 → 36 and re-seen 30 → 29 (that run also had 10 new items of the afternoon, not live
  yet).
- **telemetry**: an episode's span is its drawing time (`drawingMs`: a span over 10 min that drew under a frame a second
  counts frames/60 s), for the left-running hours and the other-window overlap. The attended rule is unchanged
  (DESIGN-v2 §8, his call); its comments now give the measured numbers.
- **notes**: `noisy` counts toward a visual fault only next to a rendering word; a note that asks for a test to be
  built (a nightly, a harness) and names faults only in the sentences that ask to test, check or look for them is a
  feature request (symptom `asks-for-a-test`): 2 of 976 notes change, both such asks, among them 11 Dec 16:12.
- **page**: the tile's other-window line describes the attended frames; nothing measured shows "–", never 0; the
  host-split study link comes from the private file and shows only when spacesheep's rate is the higher.
- **score**: a device's 7-day median, and its regression's, leaves out a live day of under a minute of watched drawing
  (`score.trendMinFrames`, 3600 frames; `views.minFrames`, 600, kept the Pixel 9's 952-frame Tue 8 Dec); a device that
  sent episodes with no frame says so.
- **store**: an unknown budget is a skip.
- **lab**: the Pixel 9's gate counts any episode in 15 min and stays shut when the store does not reach over them
  (`recentTelemetry`; `--if-idle` likewise); once a day also looks in yesterday's folder; the busy rules live in
  `lab/parse.mjs` and the runners apply them on the spot; `m5-run.mjs` refuses off the laptop (`refused`), needs the
  full idle at its start and re-reads the console before launch; `pixel9-run.mjs` (in v3 `lab/android-run.mjs`)
  refuses on existing adb entries, streams getevent and the front app, and always closes what it named; the patched
  suite opens its tabs in a browser
  context of its own (`jerkCreateFactory`), never runs `adb devices`, and RISKY is longer; results are masked whole
  (`maskDeep`, whole-word `mask`, `hostSecrets`, `pathForms`); the mini lab copies node_modules (APFS clones) and keeps
  its temporary files in `/tmp/jd-lab.*`; the devices' limit is 25 min, with an abort signal.
- **publish**: always private (see lib/publish.mjs above).
- **run.mjs**: `privatePathFor(deps)`: with any dependency injected, no private file is read unless `deps.privatePath`
  names one; the stale-use table reads `config.score.staleHours`; the devices job's sync is due after 55 min
  (`SYNC_SLACK_MIN`): with a device run only on a store synced within 15 min, the run on the hour must sync, where a
  strict 60 min fell to every 90 min.
- **Private config, new optional keys**: `m5.model`, `hostSplit.study` `{url, label}`, `approvals.pixel9OwnProfile`.
